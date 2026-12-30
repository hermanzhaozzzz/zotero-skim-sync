import { validNotes } from "./skim.ts";

export const pathJoin = (...parts: string[]): string =>
  PathUtils.join(...parts);
export function storagePath(item: any): string | null {
  const path = item.getFilePath();
  if (!path || !item.isStoredFileAttachment()) return null;
  const dir = Zotero.Attachments.getStorageDirectory(item).path;
  if (PathUtils.parent(path) !== dir || PathUtils.filename(dir) !== item.key)
    return null;
  return path;
}

export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

// Same change identifier Zotero uses for stored attachments. Compare the actual
// data as well before replacing an existing file.
export function id(bytes: Uint8Array | null): string | null {
  if (!bytes) return null;
  const h = Components.classes["@mozilla.org/security/hash;1"].createInstance(
    Components.interfaces.nsICryptoHash,
  );
  h.init(h.MD5);
  h.update(bytes, bytes.length);
  return Array.from(h.finish(false) as string, (c) =>
    c.charCodeAt(0).toString(16).padStart(2, "0"),
  ).join("");
}

export function equal(a: Uint8Array | null, b: Uint8Array | null): boolean {
  if (a === b) return true;
  return !!(a && b && a.length === b.length && a.every((n, i) => n === b[i]));
}

export async function safe(path: string, folder = false): Promise<void> {
  const f = Zotero.File.pathToFile(path);
  ensure(
    !f.isSymlink() && (folder ? f.isDirectory() : f.isFile()),
    "Unexpected link or file type",
  );
  ensure(!f.parent.isSymlink(), "Refusing linked directory");
}

export async function read(path: string): Promise<Uint8Array | null> {
  if (!(await IOUtils.exists(path))) {
    // nsIFile.isSymlink() throws on a missing path. A dangling directory
    // entry can still exist even though its target cannot be resolved.
    await safe(PathUtils.parent(path), true);
    const entries = await IOUtils.getChildren(PathUtils.parent(path));
    ensure(!entries.includes(path), "Unresolved directory entry");
    return null;
  }
  await safe(path);
  const meta = await IOUtils.stat(path);
  ensure(
    meta.size > 0 && meta.size <= 64 * 1024 * 1024,
    "Invalid note file size",
  );
  const data = new Uint8Array(await IOUtils.read(path));
  const end = await IOUtils.stat(path);
  ensure(
    meta.size === end.size &&
      end.size === data.length &&
      end.lastModified === meta.lastModified,
    "File changed while reading",
  );
  return data;
}

export async function replace(
  path: string,
  old: Uint8Array | null,
  next: Uint8Array,
) {
  ensure(
    /\.skim$/i.test(path) && next.length > 0 && next.length <= 64 * 1024 * 1024,
    "Invalid notes destination or length",
  );
  const before = await read(path);
  ensure(equal(before, old), "Note file changed before write");
  if (equal(old, next)) return;
  // The destination directory is local. Exclusive creation for new files,
  // same-directory temporary file for an atomic replacement.
  if (old) {
    const tmpPath =
      path + ".skimsync-" + Services.uuid.generateUUID().toString() + ".tmp";
    await IOUtils.write(path, next.slice(), {
      tmpPath,
      mode: "overwrite",
      flush: true,
    });
  } else {
    await IOUtils.write(path, next.slice(), { mode: "create", flush: true });
  }
  ensure(equal(await read(path), next), "Note file readback mismatch");
}

export function stateDirectory(pdf: any): string {
  return pathJoin(__fixture__?.dir ?? Zotero.Profile.dir, "skimsync", pdf.key);
}

export interface Base {
  attachment: string;
  document: string;
  value: string;
}
export async function getBase(dir: string): Promise<Base | null> {
  const path = pathJoin(dir, "base.json");
  if (!(await IOUtils.exists(path))) return null;
  await safe(dir, true);
  await safe(path);
  const b = await IOUtils.readJSON(path);
  ensure(
    /^[A-Z0-9]{8}$/.test(b.attachment) &&
      /^[a-f0-9]{32}$/.test(b.document) &&
      /^[a-f0-9]{32}$/.test(b.value),
    "Invalid local sync state",
  );
  return b;
}

async function init(dir: string) {
  const root = PathUtils.parent(dir);
  for (const d of [root, dir]) {
    await IOUtils.makeDirectory(d, {
      permissions: 0o700,
      ignoreExisting: true,
    });
    await safe(d, true);
  }
}

export async function remember(dir: string, base: Base) {
  await init(dir);
  const path = pathJoin(dir, "base.json");
  if (await IOUtils.exists(path)) await safe(path);
  await IOUtils.writeJSON(path, base, {
    tmpPath: path + "." + Services.uuid.generateUUID().toString() + ".tmp",
    flush: true,
  });
}

export async function backup(dir: string, notes: Uint8Array) {
  await init(dir);
  const path = pathJoin(dir, id(notes) + ".skim");
  if (await IOUtils.exists(path)) {
    ensure(equal(await read(path), notes), "Local history is inconsistent");
  } else {
    await replace(path, null, notes);
  }
  return path;
}

export async function validated(data: Uint8Array) {
  ensure(await validNotes(data), "Invalid Skim note data");
  return data;
}
