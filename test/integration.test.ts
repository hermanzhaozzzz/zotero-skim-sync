import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import test from "node:test";
import { syncOne } from "../src/sync.ts";

const encode = (s: string) => new TextEncoder().encode(s);
const v1 = encode("first"),
  v2 = encode("second"),
  v3 = encode("third");
const document = "a".repeat(32);
const name = `Skim-PAPER222-${document}.skim`;
const side = "/storage/PAPER222/paper.skim";
const stored = "/storage/NOTE2222/" + name;

function stream(bytes = new Uint8Array()) {
  let sent = false;
  return {
    read() {
      if (sent) return new ArrayBuffer(0);
      sent = true;
      return bytes.slice().buffer;
    },
  };
}

// Only the independent attachment is transferred between machines. Each has
// its own simulated PDF attributes, sidecar, Zotero items and profile journal.
function machine() {
  let cache: { filename: string; md5: string; mtime: number } | undefined;
  const files = new Map<string, Uint8Array>();
  const dirs = new Set([
    "/profile",
    "/storage",
    "/storage/PAPER222",
    "/storage/NOTE2222",
  ]);
  const writes: string[] = [];
  let native = new Uint8Array();
  let download: Uint8Array | undefined;
  const attachment = (id: number, key: string, filename: string) => ({
    id,
    key,
    parentID: 1,
    libraryID: 1,
    attachmentFilename: filename,
    getFilePath: () => "/storage/" + key + "/" + filename,
    isStoredFileAttachment: () => true,
    isAttachment: () => true,
    attachmentSyncState: 2,
    attachmentSyncedModificationTime: 0,
    version: 1,
    synced: true,
  });
  const items = new Map<number, ReturnType<typeof attachment>>();
  const pdf = {
    ...attachment(2, "PAPER222", "paper.pdf"),
    attachmentContentType: "application/pdf",
    attachmentHash: Promise.resolve(document),
    parentItem: {
      isRegularItem: () => true,
      getAttachments: () => [...items.keys()],
    },
  };
  const note = { ...attachment(3, "NOTE2222", name), attachmentSyncedHash: "" };
  items.set(pdf.id, pdf);
  files.set(pdf.getFilePath(), encode("%PDF"));
  function put(path: string, bytes: Uint8Array) {
    assert.notEqual(path, pdf.getFilePath());
    writes.push(path);
    files.set(path, bytes.slice());
  }
  const Subprocess = {
    call({
      command,
      arguments: args,
    }: {
      command: string;
      arguments: string[];
    }) {
      const op = command.endsWith("/skimnotes")
        ? args[0]
        : posix.basename(command);
      assert.ok(["get", "set", "format", "pgrep", "xattr"].includes(op));
      const out =
        op === "get"
          ? native
          : op === "format"
            ? encode("* Text, page 1\n")
            : undefined;
      return {
        stdout: stream(out),
        stderr: stream(),
        wait: () => ({ exitCode: op === "pgrep" ? 1 : 0 }),
        stdin: {
          close() {},
          write(input: ArrayBuffer) {
            if (op !== "set") return;
            assert.deepEqual(args, ["set", "-s", pdf.getFilePath(), "-"]);
            writes.push("attributes");
            native = new Uint8Array(input.slice(0));
          },
        },
      };
    },
  };
  const mocks = {
    __fixture__: null,
    ChromeUtils: {
      importESModule: () => ({ Subprocess, setTimeout, clearTimeout }),
    },
    PathUtils: {
      join: posix.join,
      parent: posix.dirname,
      filename: posix.basename,
    },
    Services: { uuid: { generateUUID: () => writes.length } },
    Components: {
      interfaces: {},
      classes: {
        "@mozilla.org/security/hash;1": {
          createInstance() {
            const hash = createHash("md5");
            return {
              init() {},
              update: (data: Uint8Array) => hash.update(data),
              finish: () => hash.digest().toString("latin1"),
            };
          },
        },
      },
    },
    IOUtils: {
      exists: (p: string) => files.has(p) || dirs.has(p),
      getChildren: (p: string) =>
        [...files.keys()].filter((f) => posix.dirname(f) === p),
      stat: (p: string) => ({ size: files.get(p)!.length, lastModified: 1 }),
      makeDirectory: (p: string) => dirs.add(p),
      read: (p: string) => files.get(p)!.slice(),
      write: put,
      readJSON: (p: string) =>
        JSON.parse(new TextDecoder().decode(files.get(p))),
      writeJSON: (p: string, value: unknown) =>
        put(p, encode(JSON.stringify(value))),
    },
    Zotero: {
      Libraries: { userLibraryID: 1 },
      Profile: { dir: "/profile" },
      Prefs: { get: () => true },
      File: {
        pathToFile: (p: string) => ({
          isFile: () => files.has(p),
          isDirectory: () => dirs.has(p),
          isSymlink: () => false,
          parent: { isSymlink: () => false },
        }),
      },
      Items: { get: (ids: number[]) => ids.map((id) => items.get(id)) },
      Attachments: {
        getStorageDirectory: ({ key }: { key: string }) => ({
          path: "/storage/" + key,
        }),
        importFromFile(opts: {
          file: string;
          fileBaseName: string;
          parentItemID: number;
          moveFile: boolean;
        }) {
          assert.equal(opts.parentItemID, pdf.parentID);
          assert.equal(opts.moveFile, false);
          assert.equal(opts.fileBaseName + ".skim", name);
          assert.equal(items.has(note.id), false);
          items.set(note.id, note);
          put(stored, files.get(opts.file)!);
          return note;
        },
      },
      Sync: {
        Data: { Local: { getCacheObject: async () => ({ data: cache }) } },
        Runner: {
          syncInProgress: false,
          downloadFile(item: unknown) {
            assert.equal(item, note);
            put(stored, download!);
            note.attachmentSyncState = 2;
          },
        },
        Storage: {
          Local: {
            SYNC_STATE_IN_SYNC: 2,
            SYNC_STATE_TO_UPLOAD: 0,
            SYNC_STATE_TO_DOWNLOAD: 1,
            getEnabledForLibrary: () => true,
            checkForUpdatedFiles: (lib: number, ids: number[]) =>
              writes.push(`check:${lib}:${ids}`),
          },
        },
      },
      Notifier: {
        trigger: (event: string, kind: string, ids: number[]) =>
          writes.push(`${event}:${kind}:${ids}`),
      },
    },
  };
  return {
    files,
    note,
    writes,
    get native() {
      return native;
    },
    edit(bytes: Uint8Array) {
      native = bytes.slice();
      files.set(side, bytes.slice());
    },
    stale(bytes: Uint8Array) {
      note.id = 9;
      items.set(note.id, note);
      files.set(stored, v1);
      note.attachmentSyncedHash = createHash("md5").update(v1).digest("hex");
      cache = {
        filename: name,
        md5: createHash("md5").update(bytes).digest("hex"),
        mtime: 4200,
      };
      download = bytes.slice();
    },
    receive(bytes: Uint8Array) {
      items.set(note.id, note);
      download = bytes.slice();
      note.attachmentSyncState = 1;
    },
    async run() {
      Object.assign(globalThis, mocks);
      try {
        return await syncOne(pdf, () => false);
      } finally {
        for (const key of Object.keys(mocks))
          Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

test("create once, defer ambiguous mtimes, then publish only the independent attachment", async (t) => {
  const now = 1_800_000_000_750;
  t.mock.method(Date, "now", () => now);
  const a = machine();
  a.edit(v1);
  assert.equal(await a.run(), "create");
  assert.deepEqual(a.files.get(stored), v1);
  a.writes.length = 0;
  assert.equal(await a.run(), "idle");
  assert.equal(a.writes.length, 0);

  a.edit(v2);
  for (const offset of [500, 3_600_500]) {
    a.note.attachmentSyncedModificationTime = now - offset;
    assert.equal(await a.run(), "pending");
    assert.deepEqual(a.files.get(stored), v1);
  }
  // Pending may journal the new bytes, but cannot advance the common baseline.
  assert.ok(
    a.writes.every(
      (path) => path.startsWith("/profile/") && path.endsWith(".skim"),
    ),
  );
  a.writes.length = 0;
  a.note.attachmentSyncedModificationTime = now - 2000;
  assert.equal(await a.run(), "publish");
  assert.deepEqual(a.files.get(stored), v2);
  assert.deepEqual(a.writes.slice(0, 3), [
    stored,
    "check:1:3",
    "modify:item:3",
  ]);
  a.writes.length = 0;
  assert.equal(await a.run(), "idle");
  assert.equal(a.writes.length, 0);
});

test("a second machine restores on demand, returns an edit and preserves concurrent changes", async () => {
  const a = machine(),
    b = machine();
  a.edit(v1);
  assert.equal(await a.run(), "create");
  b.receive(a.files.get(stored)!);
  assert.equal(await b.run(), "pending");
  assert.equal(b.files.has(side), false);
  assert.equal(await b.run(), "restore");
  assert.deepEqual(b.files.get(side), v1);
  assert.deepEqual(b.native, v1);
  b.writes.length = 0;
  assert.equal(await b.run(), "idle");
  assert.equal(b.writes.length, 0);

  b.edit(v2);
  assert.equal(await b.run(), "publish");
  a.files.set(stored, b.files.get(stored)!.slice());
  assert.equal(await a.run(), "restore");
  assert.deepEqual(a.native, v2);
  assert.deepEqual(a.files.get(side), v2);

  a.edit(v3);
  b.edit(v1);
  assert.equal(await b.run(), "publish");
  a.files.set(stored, b.files.get(stored)!.slice());
  a.writes.length = 0;
  assert.equal(await a.run(), "conflict");
  assert.equal(a.writes.length, 0);
  assert.deepEqual(a.files.get(stored), v1);
  assert.deepEqual(a.files.get(side), v3);
  assert.deepEqual(a.native, v3);
});

test("initial PDF ZIP includes the same sidecar but no native attributes", async () => {
  const a = machine();
  a.receive(v1);
  a.note.attachmentSyncState = 2;
  a.files.set(stored, v1);
  a.files.set(side, v1);
  assert.equal(await a.run(), "restore");
  assert.deepEqual(a.native, v1);
  assert.equal(a.writes.includes(side), false);
  assert.equal(a.writes.includes(stored), false);
});

test("ambiguous sidecars cannot replace native notes or create an attachment", async () => {
  const a = machine();
  a.edit(v1);
  a.files.set("/storage/PAPER222/old.skim", v2);
  assert.equal(await a.run(), "conflict");
  assert.deepEqual(a.writes, []);
  assert.deepEqual(a.native, v1);
});

test("a stale backup is never exported over new native annotations", async () => {
  const a = machine();
  a.edit(v2);
  a.files.set(side, v1);
  assert.equal(await a.run(), "conflict");
  assert.deepEqual(a.writes, []);
  assert.deepEqual(a.native, v2);
});

test("stale metadata never restores older bytes to a PDF or overwrites untracked edits", async () => {
  const b = machine();
  b.stale(v2);
  b.files.set(stored, v3);
  assert.equal(await b.run(), "pending");
  assert.equal(b.writes.length, 0);
  assert.deepEqual(b.files.get(stored), v3);
  b.files.set(stored, v1);
  b.files.set("/storage/NOTE2222/foreign.txt", v1);
  assert.equal(await b.run(), "pending");
  assert.equal(b.writes.length, 0);
  b.files.delete("/storage/NOTE2222/foreign.txt");
  assert.equal(await b.run(), "pending");
  assert.ok(!b.writes.includes("attributes"));
  assert.deepEqual(b.files.get(stored), v2);
  assert.ok(!b.files.has(side));
});
