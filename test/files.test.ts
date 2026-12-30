import assert from "node:assert/strict";
import { posix } from "node:path";
import test, { type TestContext } from "node:test";
import { read, replace, safe } from "../src/files.ts";

const dir = "/storage/ABCD1234";
const pdf = dir + "/论文.pdf";
const note = dir + "/论文.skim";
const original = Uint8Array.of(0, 1, 255);
const revised = Uint8Array.of(0, 2, 255);
type Options = { mode: string; flush: boolean; tmpPath?: string };

function memory(t: TestContext, initial?: Uint8Array) {
  const pdfBytes = Uint8Array.of(37, 80, 68, 70);
  const files = new Map([[pdf, pdfBytes.slice()]]);
  if (initial) files.set(note, initial.slice());
  const folders = new Set(["/", "/storage", dir]);
  const links = new Set<string>();
  const writes: { path: string; options: Options }[] = [];
  const fs = {
    files,
    links,
    writes,
    reads: 0,
    missingLinkChecks: 0,
    uuids: 0,
    modified: 1,
    size: undefined as number | undefined,
    onRead: () => {},
    beforeWrite: () => {},
    afterWrite: () => {},
  };
  const exists = (path: string) => files.has(path) || folders.has(path);
  const isSymlink = (path: string) => {
    if (!exists(path)) {
      fs.missingLinkChecks++;
      throw new Error("NS_ERROR_FILE_NOT_FOUND");
    }
    return links.has(path);
  };
  const mocks = {
    PathUtils: {
      parent: posix.dirname,
      filename: posix.basename,
      join: posix.join,
    },
    Services: { uuid: { generateUUID: () => `{mock-${++fs.uuids}}` } },
    Zotero: {
      File: {
        pathToFile: (path: string) => ({
          isSymlink: () => isSymlink(path),
          isFile: () => files.has(path),
          isDirectory: () => folders.has(path),
          parent: { isSymlink: () => isSymlink(posix.dirname(path)) },
        }),
      },
    },
    IOUtils: {
      exists,
      getChildren: (path: string) =>
        [...files.keys(), ...links].filter(
          (entry) => posix.dirname(entry) === path,
        ),
      stat: (path: string) => ({
        size: fs.size ?? files.get(path)!.length,
        lastModified: fs.modified,
      }),
      read(path: string) {
        fs.reads++;
        fs.onRead();
        return files.get(path)!.slice();
      },
      write(path: string, data: Uint8Array, options: Options) {
        writes.push({ path, options });
        fs.beforeWrite();
        if (options.mode === "create" && exists(path))
          throw new Error("File exists");
        files.set(path, data.slice());
        fs.modified++;
        fs.afterWrite();
      },
    },
  };
  Object.assign(globalThis, mocks);
  t.after(() => {
    for (const name of Object.keys(mocks))
      Reflect.deleteProperty(globalThis, name);
    assert.deepEqual(files.get(pdf), pdfBytes);
    assert.ok(
      writes.every((w) => w.path === note && w.options.tmpPath !== pdf),
    );
  });
  return fs;
}

test("safe checks file type and rejects links in the target or its parent", async (t) => {
  const fs = memory(t, original);
  await safe(note);
  await safe(dir, true);
  await assert.rejects(safe(dir));
  await assert.rejects(safe(note, true));
  fs.links.add(note);
  await assert.rejects(read(note));
  fs.links.clear();
  fs.links.add(dir);
  await assert.rejects(read(note));
  assert.equal(fs.reads, 0);
});

test("a missing note bypasses nsIFile.isSymlink but a dangling entry blocks creation", async (t) => {
  const fs = memory(t);
  assert.equal(await read(note), null);
  fs.links.add(note);
  await assert.rejects(
    replace(note, null, revised),
    /Unresolved directory entry/,
  );
  assert.equal(fs.missingLinkChecks, 0);
  assert.equal(fs.writes.length, 0);
});

test("do not create a missing note through a linked directory", async (t) => {
  const fs = memory(t);
  fs.links.add(dir);
  await assert.rejects(replace(note, null, revised));
  assert.equal(fs.writes.length, 0);
});

test("empty and oversized notes are rejected before reading bytes", async (t) => {
  const fs = memory(t, new Uint8Array());
  await assert.rejects(read(note), /size/);
  fs.size = 64 * 1024 * 1024 + 1;
  await assert.rejects(read(note), /size/);
  assert.equal(fs.reads, 0);
});

test("reject a changed timestamp, a same-timestamp resize and a short read", async (t) => {
  const fs = memory(t, original);
  fs.onRead = () => {
    fs.modified++;
  };
  await assert.rejects(read(note), /changed while reading/);
  fs.onRead = () => {
    fs.files.set(note, original.slice(1));
  };
  await assert.rejects(read(note), /changed while reading/);
  fs.onRead = () => {};
  fs.size = original.length;
  await assert.rejects(read(note), /changed while reading/);
});

test("first save uses exclusive creation without a temporary path and verifies the bytes", async (t) => {
  const fs = memory(t);
  await replace(note, null, original);
  assert.deepEqual(fs.writes, [
    { path: note, options: { mode: "create", flush: true } },
  ]);
  assert.deepEqual(fs.files.get(note), original);
  assert.equal(fs.uuids, 0);
  assert.equal(fs.reads, 1);
});

test("an intervening creator keeps its file", async (t) => {
  const fs = memory(t);
  fs.beforeWrite = () => {
    fs.files.set(note, original.slice());
  };
  await assert.rejects(replace(note, null, revised), /File exists/);
  assert.deepEqual(fs.files.get(note), original);
});

test("compare before even a no-op and never allocate a temporary path for stale data", async (t) => {
  const fs = memory(t, original);
  await replace(note, original.slice(), original.slice());
  await assert.rejects(replace(note, null, revised), /changed before write/);
  await assert.rejects(replace(note, revised, revised), /changed before write/);
  await assert.rejects(
    replace(note, revised, original),
    /changed before write/,
  );
  fs.files.delete(note);
  await assert.rejects(
    replace(note, original, revised),
    /changed before write/,
  );
  assert.equal(fs.writes.length, 0);
  assert.equal(fs.uuids, 0);
});

test("replacements use distinct temporary paths beside the note and flush each write", async (t) => {
  const fs = memory(t, original);
  await replace(note, original.slice(), revised);
  assert.deepEqual(fs.files.get(note), revised);
  await replace(note, revised, original);
  assert.equal(fs.writes.length, 2);
  const paths = new Set<string>();
  for (const { options } of fs.writes) {
    assert.equal(options.mode, "overwrite");
    assert.equal(options.flush, true);
    assert.ok(options.tmpPath);
    assert.ok(options.tmpPath.startsWith(note + ".skimsync-"));
    assert.equal(posix.dirname(options.tmpPath), dir);
    paths.add(options.tmpPath);
  }
  assert.equal(paths.size, 2);
});

test("readback catches silent same-length corruption on create and overwrite", async (t) => {
  const fs = memory(t);
  fs.afterWrite = () => {
    fs.files.set(note, original.slice());
  };
  await assert.rejects(replace(note, null, revised), /readback mismatch/);
  await assert.rejects(replace(note, original, revised), /readback mismatch/);
});

test("even a matching previous value cannot authorize writing a PDF or empty data", async (t) => {
  const fs = memory(t, original);
  await assert.rejects(replace(pdf, fs.files.get(pdf)!.slice(), revised));
  await assert.rejects(replace(note, original, new Uint8Array()));
  assert.deepEqual(fs.files.get(note), original);
  assert.equal(fs.writes.length, 0);
  assert.equal(fs.uuids, 0);
});
