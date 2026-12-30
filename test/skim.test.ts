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
