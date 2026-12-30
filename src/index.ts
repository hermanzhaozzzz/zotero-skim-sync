import { backupEnabled } from "./skim.ts";
import { promptSetup } from "./setup.ts";
import { inScope, locate, managedKey, syncOne } from "./sync.ts";
import { storagePath } from "./files.ts";

const zh = String(Zotero.locale).startsWith("zh");
const active = new Set<number>();
const done = new Map<number, string>();
const warned = new Set<number>();
let stopped = false;
let timer: any;
let observer: string | undefined;
let job: Promise<void> | null = null;
let discover = true;
let lastScan = 0;
const setupRetryDelays = [3_000, 9_000];
let nextSetup = 0;
let setupRetries = 0;
const status = {
  ready: false,
  fixture: !!__fixture__,
  backup: null as boolean | null,
  last: "starting",
  error: "",
  counts: {} as Record<string, number>,
};

function enqueue(item: any) {
  if (stopped || !item?.isAttachment?.()) return;
  if (__fixture__ && item.parentItem?.key !== __fixture__.parent) return;
  if (item.isStoredFileAttachment()) {
    const key = managedKey(item.attachmentFilename);
    const pdf = key
      ? Zotero.Items.getByLibraryAndKey(item.libraryID, key)
      : item;
    if (inScope(pdf)) active.add(pdf.id);
  }
}

function notify(event: string, type: string, ids: number[]) {
  if (stopped) return;
  if (type === "item" && !["add", "modify"].includes(event)) return;
  if (type === "file" && !["open", "download"].includes(event)) return;
  for (const key of ids ?? []) {
    try {
      enqueue(Zotero.Items.get(key));
    } catch {
      /* item removed mid-event */
    }
  }
}

async function setup() {
  if (!Zotero.isMac) return;
  status.backup = await backupEnabled();
  if (stopped) return;

  // Let the existing scan loop retry inconclusive reads. While the setting
  // is unknown the scan below must not touch any notes.
  if (status.backup === null && setupRetries < setupRetryDelays.length) {
    nextSetup = Date.now() + setupRetryDelays[setupRetries++];
    return;
  }
  if (status.backup !== null) setupRetries = 0;
  nextSetup = Date.now() + 60_000;
  if (!__fixture__) {
    promptSetup(status.backup, zh, (message) =>
      Services.prompt.alert(Zotero.getMainWindow(), "Skim Sync", message),
    );
  }
}

async function findPDFs() {
  discover = false;
  lastScan = Date.now();
  const lib = Zotero.Libraries.userLibraryID;
  if (__fixture__) {
    enqueue(await Zotero.Items.getByLibraryAndKeyAsync(lib, __fixture__.pdf));
    return;
  }
  const all = await Zotero.Items.getAll(lib, false, false);
  for (const item of all) {
    if (stopped) return;
    if (!inScope(item)) continue;
    try {
      const pdf = storagePath(item);
      if (!pdf) continue;
      const siblings = Zotero.Items.get(item.parentItem.getAttachments());
      if (
        siblings.some(
          (a: any) =>
            a.isStoredFileAttachment() &&
            managedKey(a.attachmentFilename) === item.key,
        ) ||
        (await IOUtils.exists(pdf.replace(/\.pdf$/i, ".skim")))
      )
        active.add(item.id);
      else if (!done.has(item.id) && (await IOUtils.exists(pdf))) {
        // A pre-existing Skim backup may retain a paper's old name.
        const loc = await locate(item);
        if (loc?.has) active.add(item.id);
        else done.set(item.id, "empty");
      }
    } catch {
      /* retry inaccessible items on the next scan */
    }
  }
}

async function stamp(item: any): Promise<string> {
  const loc = await locate(item);
  if (!loc) return "missing";
  const { path, side, matches, extra } = loc;
  const files = [path, side, ...matches.map(storagePath)];
  const parts: any[] = [
    extra,
    matches.map((x: any) => [
      x.key,
      x.version,
      x.attachmentSyncState,
      x.attachmentSyncedHash,
    ]),
  ];
  for (const p of files) {
    if (p && (await IOUtils.exists(p))) {
      const s = await IOUtils.stat(p);
      parts.push([p, s.size, s.lastModified]);
    } else parts.push(null);
  }
  return JSON.stringify(parts);
}

function failure(e: unknown) {
  // The test UI can inspect errors without emitting paths to an external log.
  status.error = String(e).slice(0, 220);
  if (__fixture__)
    status.error += " " + String((e as any)?.stack ?? "").slice(0, 220);
  Zotero.debug("Skim Sync: " + status.error, 2);
}

async function processPDF(item: any) {
  if (!inScope(item)) return;
  const before = await stamp(item);
  if (done.get(item.id) === before) return;
  if (stopped || Zotero.Sync.Runner.syncInProgress) return;
  const action = await syncOne(item, () => stopped);
  status.last = action;
  status.error = "";
  status.counts[action] = (status.counts[action] ?? 0) + 1;
  if (action === "pending" || action === "busy") return;
  if (before === (await stamp(item))) done.set(item.id, before);
  if (action === "conflict" && !warned.has(item.id) && !stopped) {
    warned.add(item.id);
    if (!__fixture__) {
      const message = zh
        ? "本机与附件的笔记版本无法安全对齐，已保留双方内容。请检查此 PDF 的 Skim 笔记。"
        : "Skim Sync kept both versions. Check the notes for this PDF before editing further.";
      const info = new Zotero.ProgressWindow();
      info.changeHeadline("Skim Sync · " + item.key);
      info.addDescription(message);
      info.show();
      info.startCloseTimer(10000);
    }
  }
}

async function scan() {
  if (stopped || !Zotero.isMac || Zotero.Sync.Runner.syncInProgress) return;
  if (Date.now() >= nextSetup) await setup();
  if (
    !status.backup ||
    stopped ||
    !Zotero.Sync.Storage.Local.getEnabledForLibrary(
      Zotero.Libraries.userLibraryID,
    )
  )
    return;
  if (discover || Date.now() - lastScan > 180000) await findPDFs();
  for (const n of Array.from(active)) {
    if (stopped || Zotero.Sync.Runner.syncInProgress) return;
    try {
      const item = Zotero.Items.get(n);
      if (!inScope(item)) {
        active.delete(n);
        done.delete(n);
        continue;
      }
      await processPDF(item);
    } catch (e) {
      failure(e);
    }
  }
}

function wake() {
  if (stopped || job) return;
  job = scan()
    .catch(failure)
    .finally(() => {
      job = null;
      if (!stopped) timer = setTimeout(wake, 3000);
    });
}

async function start() {
  await Zotero.initializationPromise;
  if (stopped || observer || !Zotero.isMac) return;
  observer = Zotero.Notifier.registerObserver(
    { notify },
    ["item", "file"],
    "skim-sync",
  );
  status.ready = true;
  // Return from startup before waiting for the main window's initial sync.
  void Promise.all([
    Zotero.startupSyncPromise,
    Zotero.Libraries.get(Zotero.Libraries.userLibraryID).waitForDataLoad(
      "item",
    ),
  ])
    .then(wake)
    .catch(failure);
}
async function stop() {
  stopped = true;
  if (timer) clearTimeout(timer);
  if (observer) Zotero.Notifier.unregisterObserver(observer);
  if (job) await job;
  active.clear();
  done.clear();
  status.ready = false;
}
Zotero.SkimSync = { start, stop, status };
