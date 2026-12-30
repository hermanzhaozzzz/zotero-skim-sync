import { decide } from "./decision.ts";
import { readNative, canWrite, writeNative } from "./skim.ts";
import {
  read,
  replace,
  safe,
  stateDirectory,
  backup,
  remember,
  getBase,
  id,
  equal,
  ensure,
  validated,
  storagePath,
} from "./files.ts";

const managed = /^Skim-([A-Z0-9]{8})-([a-f0-9]{32})\.skim$/;
export const managedKey = (name: string) => managed.exec(name)?.[1];
export const inScope = (pdf: any) => {
  if (
    !pdf ||
    !pdf.isAttachment?.() ||
    !pdf.isStoredFileAttachment() ||
    pdf.libraryID !== Zotero.Libraries.userLibraryID ||
    pdf.deleted ||
    pdf.attachmentContentType !== "application/pdf" ||
    !pdf.parentID
  )
    return false;
  const parent = pdf.parentItem;
  if (!parent || parent.deleted || !parent.isRegularItem()) return false;
  return (
    !__fixture__ ||
    (pdf.key === __fixture__.pdf &&
      parent.key === __fixture__.parent &&
      parent.getField("title") === __fixture__.title &&
      pdf.attachmentFilename === "SkimSync-Test.pdf")
  );
};

function siblings(pdf: any) {
  return Zotero.Items.get(pdf.parentItem.getAttachments()).filter(
    (item: any) =>
      item.id !== pdf.id &&
      item.isStoredFileAttachment() &&
      managedKey(item.attachmentFilename) === pdf.key,
  );
}

function verifyReady(pdf: any, stopped: () => boolean) {
  ensure(
    !stopped() && inScope(pdf) && !Zotero.Sync.Runner.syncInProgress,
    "A sync or shutdown started. Retrying later",
  );
}

function readyForLocalEdits(note: any) {
  const state = Zotero.Sync.Storage.Local;
  return [state.SYNC_STATE_IN_SYNC, state.SYNC_STATE_TO_UPLOAD].includes(
    note.attachmentSyncState,
  );
}

export async function locate(pdf: any) {
  const path = storagePath(pdf);
  if (!path || !/\.pdf$/i.test(path) || !(await IOUtils.exists(path)))
    return null;
  await safe(path);
  const side = path.replace(/\.pdf$/i, ".skim");
  const matches = siblings(pdf);
  const sidecars = (await IOUtils.getChildren(PathUtils.parent(path))).filter(
    (p: string) => !PathUtils.filename(p).startsWith(".") && /\.skim$/i.test(p),
  );
  const original = sidecars.includes(side) ? side : (sidecars[0] ?? side);
  return {
    path,
    side: original,
    matches,
    extra: sidecars.length > 1,
    has: sidecars.length > 0,
  };
}

// On-demand mode can deliver an attachment item before its file. Use exactly
// Zotero's normal download entry point, only when its own directory is empty.
const requested = new Map<number, number>();
async function fetchMissing(
  pdf: any,
  note: any,
  storedPath: string,
  stopped: () => boolean,
) {
  if (
    !Zotero.Prefs.get("sync.storage.enabled") ||
    !Zotero.Prefs.get("sync.autoSync") ||
    !note.synced ||
    note.version <= 0 ||
    !Zotero.Sync.Storage.Local.getEnabledForLibrary(note.libraryID) ||
    ![
      Zotero.Sync.Storage.Local.SYNC_STATE_IN_SYNC,
      Zotero.Sync.Storage.Local.SYNC_STATE_TO_DOWNLOAD,
    ].includes(note.attachmentSyncState)
  )
    return;
  if (Date.now() - (requested.get(note.id) ?? 0) < 60000) return;
  const repo = PathUtils.parent(storedPath);
  if (await IOUtils.exists(repo)) {
    await safe(repo, true);
    if ((await IOUtils.getChildren(repo)).length) return;
  } else {
    const parent = PathUtils.parent(repo);
    await safe(parent, true);
    if ((await IOUtils.getChildren(parent)).includes(repo)) return;
  }
  ensure(
    note.attachmentFilename ===
      "Skim-" + pdf.key + "-" + (await pdf.attachmentHash) + ".skim",
    "Remote notes belong to a different PDF",
  );
  if (await IOUtils.exists(storedPath)) return;
  verifyReady(pdf, stopped);
  requested.set(note.id, Date.now());
  await Zotero.Sync.Runner.downloadFile(note);
}

// A WebDAV provider can return an older copy briefly even after item
// metadata has arrived. Compare Zotero's own cached item revision with
// the bytes it downloaded. Never replace locally modified stored files.
async function stale(
  pdf: any,
  note: any,
  path: string,
  stored: Uint8Array,
  dir: string,
  stopped: () => boolean,
): Promise<boolean> {
  const sync = Zotero.Sync;
  const expected = note.attachmentSyncedHash;
  if (
    !expected ||
    !note.version ||
    note.attachmentSyncState !== sync.Storage.Local.SYNC_STATE_IN_SYNC
  )
    return false;
  const cache = await sync.Data.Local.getCacheObject(
    "item",
    note.libraryID,
    note.key,
    note.version,
  );
  const cloud = cache?.data;
  if (!cloud?.md5 || cloud.md5 === expected) return false;
  if (
    id(stored) !== expected ||
    cloud.filename !== note.attachmentFilename ||
    cloud.mtime <= note.attachmentSyncedModificationTime ||
    !Zotero.Prefs.get("sync.autoSync") ||
    !sync.Storage.Local.getEnabledForLibrary(note.libraryID)
  )
    return true;
  if (Date.now() - (requested.get(note.id) ?? 0) < 60000) return true;
  if (
    note.attachmentFilename !==
    "Skim-" + pdf.key + "-" + (await pdf.attachmentHash) + ".skim"
  )
    return true;
  const folder = PathUtils.parent(path);
  // Zotero re-creates the target directory on download. Only the generated
  // notes attachment, never the PDF or a folder with extra files, is eligible.
  await safe(folder, true);
  const entries = await IOUtils.getChildren(folder);
  if (entries.length !== 1 || entries[0] !== path) return true;
  await backup(dir, await validated(stored));
  const revision = note.version;
  if (
    !equal(await read(path), stored) ||
    note.version !== revision ||
    note.attachmentSyncedHash !== expected ||
    storagePath(note) !== path ||
    note.attachmentSyncState !== sync.Storage.Local.SYNC_STATE_IN_SYNC
  )
    return true;
  verifyReady(pdf, stopped);
  requested.set(note.id, Date.now());
  await sync.Runner.downloadFile(note);
  return true;
}

// Neither Zotero timestamps nor the order of the incoming events decide which copy wins.
export async function syncOne(pdf: any, stopped: () => boolean) {
  if (!inScope(pdf)) return "ignored";
  const loc = await locate(pdf);
  if (!loc || !readyForLocalEdits(pdf)) return "pending";
  const { path, side, matches, extra, has } = loc;
  if (matches.length > 1 || extra) return "conflict";
  const note = matches[0];
  if (!note && !has) return "idle";
  const dir = stateDirectory(pdf);
  const base = await getBase(dir);
  if (base && base.attachment !== note?.key) return "conflict";
  const storedPath = note && storagePath(note);
  if (note && !storedPath) return "conflict";
  if (note && !(await IOUtils.exists(storedPath))) {
    await fetchMissing(pdf, note, storedPath, stopped);
    return "pending";
  }
  if (note && !readyForLocalEdits(note)) return "pending";
  const stored = storedPath ? await read(storedPath) : null;
  if (note && !stored) return "pending";
  if (stored && (await stale(pdf, note, storedPath, stored, dir, stopped)))
    return "pending";
  const local = await read(side);
  const localID = id(local);
  const storedID = id(stored);
  let action = decide({
    local: localID,
    stored: storedID,
    base: base?.value ?? null,
    registered: !!note,
  });
  if (action === "conflict" || action === "pending" || action === "idle")
    return action;
  const native = await readNative(path);
  // Sometimes an initial WebDAV PDF ZIP also contains the old .skim file.
  // If both independent copies agree, populate the missing native attributes.
  if (action === "adopt" && !base && !native && local && equal(local, stored))
    action = "restore";
  if (
    native &&
    !equal(native, local) &&
    !(local === null && equal(native, stored))
  )
    return "conflict";
  if (
    side !== path.replace(/\.pdf$/i, ".skim") &&
    (!native || !equal(native, local))
  )
    return "conflict";
  const document = await pdf.attachmentHash;
  ensure(/^[a-f0-9]{32}$/.test(document), "Cannot identify the PDF");
  if (base && base.document !== document) return "conflict";
  const stem = "Skim-" + pdf.key + "-" + document;
  if (note && note.attachmentFilename !== stem + ".skim") return "conflict";
  const next = await validated((action === "restore" ? stored : local)!);
  if (action === "restore" && !(await canWrite(path))) return "busy";

  // This journal is private to this profile. Preserve the incoming and outgoing
  // data before changing either attachment or the editable Skim attributes.
  const snapshot = await backup(dir, next);
  if (local && !equal(local, next)) await backup(dir, local);
  if (stored && !equal(stored, next)) await backup(dir, stored);
  async function stillCurrent() {
    const now = await locate(pdf);
    ensure(
      now &&
        !now.extra &&
        now.side === side &&
        now.path === path &&
        now.matches.length === matches.length &&
        now.matches[0]?.key === note?.key &&
        (!note ||
          (readyForLocalEdits(note) && storagePath(note) === storedPath)) &&
        equal(await read(side), local) &&
        (!storedPath || equal(await read(storedPath), stored)) &&
        readyForLocalEdits(pdf) &&
        (await pdf.attachmentHash) === document,
      "Attachment changed during sync",
    );
    verifyReady(pdf, stopped);
  }

  let item = note;
  if (action === "create") {
    await stillCurrent();
    item = await Zotero.Attachments.importFromFile({
      file: snapshot,
      title: "Skim Notes · " + pdf.key,
      fileBaseName: stem,
      parentItemID: pdf.parentID,
      contentType: "application/octet-stream",
      moveFile: false,
    });
  } else if (action === "publish") {
    // Zotero treats mtimes in the same second and exactly one hour apart as equal.
    const oldTime = note.attachmentSyncedModificationTime;
    const difference = Math.abs(
      Math.floor(Date.now() / 1000) - Math.floor(oldTime / 1000),
    );
    if (oldTime && (difference === 0 || difference === 3600)) return "pending";
    await stillCurrent();
    await replace(storedPath, stored, next);
    await Zotero.Sync.Storage.Local.checkForUpdatedFiles(note.libraryID, [
      note.id,
    ]);
    // Use Zotero's existing edit listener. Never press Sync, force an upload,
    // overwrite remote state or schedule our own network sync timer.
    await Zotero.Notifier.trigger("modify", "item", [note.id], {});
  } else if (action === "restore") {
    await stillCurrent();
    if (!(await canWrite(path))) return "busy";
    ensure(
      equal(await readNative(path), native),
      "Native notes changed during sync",
    );
    verifyReady(pdf, stopped);
    if (!equal(native, next)) await writeNative(path, next);
    ensure(equal(await readNative(path), next), "Native readback mismatch");
    await replace(side, local, next);
  }
  const target = storagePath(item);
  ensure(
    item.parentID === pdf.parentID &&
      item.attachmentFilename === stem + ".skim" &&
      target &&
      equal(await read(target), next) &&
      equal(await read(side), next) &&
      (await pdf.attachmentHash) === document,
    "Attachment verification failed",
  );
  await remember(dir, { attachment: item.key, document, value: id(next)! });
  return action;
}
