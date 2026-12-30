type Snapshot = {
  local: string | null;
  stored: string | null;
  base: string | null;
  registered: boolean;
};

type Decision =
  "idle" | "create" | "publish" | "restore" | "adopt" | "conflict" | "pending";

/** Compare a fresh pair of fingerprints against the last confirmed common value. */
export function decide({
  local,
  stored,
  base,
  registered,
}: Snapshot): Decision {
  if (!registered) {
    // A previously tracked attachment may have been deleted or its creation undone.
    if (base !== null || stored !== null) return "conflict";
    return local === null ? "idle" : "create";
  }

  // Zotero can have attachment metadata before the file is downloaded.
  if (stored === null) return "pending";
  if (local === stored) return local === base ? "idle" : "adopt";
  if (local === null) return base === null ? "restore" : "conflict";

  if (local === base) return "restore";
  if (stored === base) return "publish";
  return "conflict";
}
