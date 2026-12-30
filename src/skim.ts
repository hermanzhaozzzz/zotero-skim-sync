declare const ChromeUtils: { importESModule(uri: string): any };

const tool = "/Applications/Skim.app/Contents/SharedSupport/skimnotes";
const domain = "net.sourceforge.skim-app.skim";
const decoder = new TextDecoder();
const maxBytes = 64 * 1024 * 1024;

type Pipe = { read(): Promise<ArrayBuffer> };
type Result = { code: number; out: Uint8Array; err: string };

async function drain(pipe: Pipe, limit: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const part = new Uint8Array(await pipe.read());
    if (!part.length) break;
    size += part.length;
    if (size > limit) throw new Error("Skim Sync subprocess output too large");
    parts.push(part);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// No shell, no inherited stderr, and no document data in error messages.
async function run(
  command: string,
  args: string[],
  input?: Uint8Array,
): Promise<Result> {
  const { Subprocess } = ChromeUtils.importESModule(
    "resource://gre/modules/Subprocess.sys.mjs",
  );
  const timers = ChromeUtils.importESModule(
    "resource://gre/modules/Timer.sys.mjs",
  );
  const proc = await Subprocess.call({
    command,
    arguments: args,
    stderr: "pipe",
  });
  const timer = timers.setTimeout(() => {
    void proc.kill().catch(() => {});
  }, 30_000);
  try {
    const send = async () => {
      // Firefox transfers ownership of the backing buffer to its IO worker.
      if (input) await proc.stdin.write(new Uint8Array(input).buffer);
      await proc.stdin.close();
    };
    const [out, err, status] = await Promise.all([
      drain(proc.stdout, maxBytes),
      drain(proc.stderr, 65536),
      proc.wait(),
      send(),
    ]);
    return { code: status.exitCode, out, err: decoder.decode(err).trim() };
  } catch (error) {
    await proc.kill().catch(() => {});
    throw error;
  } finally {
    timers.clearTimeout(timer);
  }
}

function check(result: Result, operation: string): Uint8Array {
  if (result.code !== 0 || result.err) {
    throw new Error(`Skim Sync: ${operation} failed (exit ${result.code})`);
  }
  return result.out;
}

function requirePDF(pdf: string): void {
  if (!pdf.startsWith("/") || pdf.includes("\0") || !/\.pdf$/i.test(pdf)) {
    throw new Error("Expected an absolute PDF path");
  }
}

export async function readNative(pdf: string): Promise<Uint8Array | null> {
  requirePDF(pdf);
  const bytes = check(await run(tool, ["get", pdf, "-"]), "reading notes");
  if (bytes.length) return bytes;

  // A broken set of attributes can also yield no data. Keep orphan fragments
  // and both the legacy and #S attributes out of the empty-document path.
  const names = check(
    await run("/usr/bin/xattr", [pdf]),
    "checking attributes",
  );
  if (/skim[-_]app|skimnotes/i.test(decoder.decode(names))) {
    throw new Error("Skim attributes present but notes could not be read");
  }
  return null;
}

export async function validNotes(data: Uint8Array): Promise<boolean> {
  if (!data.length || data.length > maxBytes) return false;
  try {
    // Even a note without text (e.g. a circle) has a type and a page heading.
    const { code, out, err } = await run(
      tool,
      ["format", "text", "-", "-"],
      data,
    );
    return (
      code === 0 &&
      !err &&
      /^\* (?!\(null\))[^,\r\n]+, page [1-9]\d*\r?\n/.test(
        decoder.decode(out.subarray(0, 256)),
      )
    );
  } catch {
    return false;
  }
}

// Address the existing PID, never launch an app by name. File reference URLs
// compare identity even for aliases, different Unicode spellings and symlinks.
const documentCheck = `
function run(argv) {
  ObjC.import("AppKit");
  function reference(path) {
    const url = $.NSURL.fileURLWithPath(path).URLByResolvingSymlinksInPath.fileReferenceURL;
    const ref = ObjC.unwrap(url.absoluteString);
    if (!ref) throw Error("Cannot resolve document");
    return ref;
  }
  const pid = Number(argv[0]);
  const process = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);
  if (ObjC.unwrap(process.bundleIdentifier) !== argv[2]) return "unknown";
  const app = Application(pid);
  if (!app.running()) return "unknown";
  const target = reference(argv[1]);
  const docs = app.documents();
  for (const doc of docs) {
    const file = doc.file();
    if (!file || reference(String(file)) === target) return "busy";
  }
  return "closed";
}`;

export async function canWrite(pdf: string): Promise<boolean> {
  try {
    requirePDF(pdf);
    const status = await run("/usr/bin/pgrep", ["-x", "Skim"]);
    if (status.err) return false;
    if (status.code === 1 && !status.out.length) return true;
    const pid = decoder.decode(status.out).trim();
    if (status.code !== 0 || !/^[1-9]\d*$/.test(pid)) return false;

    const result = await run("/usr/bin/osascript", [
      "-l",
      "JavaScript",
      "-e",
      documentCheck,
      pid,
      pdf,
      domain,
    ]);
    return (
      !result.err &&
      result.code === 0 &&
      decoder.decode(result.out).trim() === "closed"
    );
  } catch {
    return false;
  }
}

export async function writeNative(
  pdf: string,
  data: Uint8Array,
): Promise<void> {
  requirePDF(pdf);
  if (!(await validNotes(data))) throw new Error("Invalid or empty Skim notes");
  // The caller checks the common version, backs up and verifies the result.
  check(await run(tool, ["set", "-s", pdf, "-"], data), "writing notes");
}

export async function backupEnabled(): Promise<boolean | null> {
  try {
    const installed = await run("/bin/test", ["-x", tool]);
    if (installed.code !== 0 || installed.err) return null;
    const pref = await run("/usr/bin/defaults", [
      "read",
      domain,
      "SKAutoSaveSkimNotes",
    ]);
    if (pref.code !== 0) {
      return /could not find (key|domain)|does not exist/i.test(pref.err)
        ? false
        : null;
    }
    if (pref.err) return null;
    const flag = decoder.decode(pref.out).trim();
    if (/^(1|true|yes)$/i.test(flag)) return true;
    if (/^(0|false|no)$/i.test(flag)) return false;
    return null;
  } catch {
    return null;
  }
}
