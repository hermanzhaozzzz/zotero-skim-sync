import assert from "node:assert/strict";
import test from "node:test";
import {
  backupEnabled,
  canWrite,
  readNative,
  validNotes,
  writeNative,
} from "../src/skim.ts";

const pdf = '/example/论文\'s "test".pdf';
const notes = Uint8Array.of(0, 1, 255, 128, 111);
const heading = "* Text, page 1\n\nSample\n";
type Reply = { out?: string | Uint8Array; err?: string; code?: number };
type Invocation = { command: string; arguments: string[]; input?: Uint8Array };

// Reproduce Gecko's chunked reads and ownership transfer without opening any files.
function simulate(...responses: Reply[]) {
  const calls: Invocation[] = [];
  function stream(data: string | Uint8Array = "") {
    const bytes =
      typeof data === "string" ? new TextEncoder().encode(data) : data;
    let index = 0;
    return { read: async () => bytes.slice(index, ++index).buffer };
  }
  const Subprocess = {
    async call(call: Invocation) {
      calls.push(call);
      const reply = responses.shift();
      if (!reply) throw new Error("Unexpected subprocess");
      return {
        stdin: {
          async write(data: ArrayBuffer) {
            call.input = new Uint8Array(
              structuredClone(data, { transfer: [data] }),
            );
          },
          async close() {},
        },
        stdout: stream(reply.out),
        stderr: stream(reply.err),
        wait: async () => ({ exitCode: reply.code ?? 0 }),
        kill: async () => {},
      };
    },
  };
  Object.assign(globalThis, {
    ChromeUtils: {
      importESModule: (uri: string) =>
        uri.endsWith("/Subprocess.sys.mjs")
          ? { Subprocess }
          : { setTimeout, clearTimeout },
    },
  });
  return calls;
}

test("native reads preserve raw bytes and pass paths as one argument", async () => {
  const calls = simulate({ out: notes });
  assert.deepEqual(await readNative(pdf), notes);
  assert.deepEqual(calls[0].arguments, ["get", pdf, "-"]);
  await assert.rejects(readNative("relative.pdf"));
});

test("an empty native read needs a clean attribute check", async () => {
  simulate({}, { out: "com.apple.quarantine\n" });
  assert.equal(await readNative(pdf), null);
  for (const name of [
    "net_sourceforge_skim-app_notes#S",
    "net_sourceforge_skim-app_abcd-1",
  ]) {
    simulate({}, { out: name });
    await assert.rejects(readNative(pdf));
  }
  simulate({}, { code: 1 });
  await assert.rejects(readNative(pdf));
  simulate({ code: 1 });
  await assert.rejects(readNative(pdf));
  simulate({ out: notes, err: "missing fragment" });
  await assert.rejects(readNative(pdf));
});

test("never write empty or undecodable notes, even on zero exit", async () => {
  const calls = simulate({}, { code: 1 }, { out: "* (null), page 1\n" });
  assert.equal(await validNotes(new Uint8Array()), false);
  assert.equal(await validNotes(notes), false);
  assert.equal(await validNotes(notes), false);
  await assert.rejects(writeNative(pdf, notes));
  assert.ok(calls.every((call) => call.arguments[0] === "format"));
});

test("native write does not detach the caller's buffer", async () => {
  const calls = simulate({ out: heading }, {});
  const bytes = notes.slice();
  await writeNative(pdf, bytes);
  assert.deepEqual(bytes, notes);
  assert.deepEqual(calls[1].arguments, ["set", "-s", pdf, "-"]);
  assert.deepEqual(calls[1].input, notes);
});

test("check document only when exactly one Skim process exists", async () => {
  const stopped = simulate({ code: 1 });
  assert.equal(await canWrite(pdf), true);
  assert.equal(stopped.length, 1);
  for (const pid of ["12\n13", "unknown"]) {
    simulate({ out: pid });
    assert.equal(await canWrite(pdf), false);
  }
  for (const response of [
    { out: "busy" },
    { code: 1 },
    { err: "automation denied" },
  ]) {
    simulate({ out: "12\n" }, response);
    assert.equal(await canWrite(pdf), false);
  }
  const calls = simulate({ out: "12\n" }, { out: "closed\n" });
  assert.equal(await canWrite(pdf), true);
  assert.equal(calls[1].arguments.at(-2), pdf);
  assert.ok(!calls[1].arguments[3].includes(pdf));
});

test("distinguish missing backup preference from unavailable Skim", async () => {
  simulate(
    {},
    { out: "1\n" },
    {},
    { out: "0\n" },
    {},
    { code: 1, err: "Could not find key" },
    { code: 1 },
    {},
    { code: 1, err: "permission denied" },
  );
  for (const expected of [true, false, false, null, null]) {
    assert.equal(await backupEnabled(), expected);
  }
});

test("startup retries unknown settings before prompting and resumes after recovery", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1_000_000 });
  const messages: string[] = [];
  let checks = 0;
  const replies: Reply[] = [
    { code: 1 }, // First tool check fails.
    {},
    { code: 1, err: "permission denied" }, // First retry cannot read defaults.
    {},
    { out: "1\n" }, // The second retry succeeds.
    { code: 1 },
    { code: 1 },
    { code: 1 }, // Later, a persistent failure.
    { code: 1 }, // Still unavailable one minute later.
    {},
    { out: "1\n" },
    { code: 1 }, // Stop while another retry is pending.
  ];
  const calls = simulate(...replies);
  const host = {
    isMac: true,
    locale: "en-US",
    initializationPromise: Promise.resolve(),
    startupSyncPromise: Promise.resolve(),
    getMainWindow: () => ({}),
    Notifier: {
      registerObserver: () => "test",
      unregisterObserver() {},
    },
    Libraries: {
      userLibraryID: 1,
      get: () => ({ waitForDataLoad: async () => {} }),
    },
    Items: { getAll: async () => [] },
    Sync: {
      Runner: { syncInProgress: false },
      Storage: {
        Local: {
          getEnabledForLibrary: () => {
            checks++;
            return true;
          },
        },
      },
    },
  };
  Object.assign(globalThis, {
    __fixture__: null,
    Zotero: host,
    Services: {
      prompt: {
        alert: (_window: unknown, _title: string, message: string) =>
          messages.push(message),
      },
    },
  });
  await import("../src/index.ts");
  const plugin = Zotero.SkimSync;
  t.after(async () => {
    await plugin.stop();
    for (const key of ["__fixture__", "Zotero", "Services", "ChromeUtils"]) {
      Reflect.deleteProperty(globalThis, key);
    }
  });
  const advance = async (seconds: number) => {
    for (let i = 0; i < seconds; i += 3) {
      t.mock.timers.tick(3000);
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    assert.equal(plugin.status.error, "");
  };
  await plugin.start();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.deepEqual(messages, []);
  await advance(3);
  assert.equal(calls.length, 3);
  await advance(6);
  assert.equal(calls.length, 3);
  assert.equal(checks, 0);
  assert.deepEqual(messages, []);
  await advance(3);
  assert.equal(plugin.status.backup, true);
  assert.equal(checks, 1);
  assert.deepEqual(messages, []);
  await advance(60);
  assert.equal(plugin.status.backup, null);
  const paused = checks;
  await advance(9);
  assert.deepEqual(messages, []);
  await advance(3);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /Could not verify/);
  await advance(60);
  assert.equal(messages.length, 1);
  assert.equal(checks, paused);
  await advance(60);
  assert.equal(plugin.status.backup, true);
  assert.ok(checks > paused);
  assert.equal(messages.length, 1);
  await advance(60);
  assert.equal(plugin.status.backup, null);
  assert.equal(calls.length, replies.length);
  await plugin.stop();
  await advance(60);
  assert.equal(plugin.status.ready, false);
  assert.equal(calls.length, replies.length);
  assert.equal(messages.length, 1);
});
