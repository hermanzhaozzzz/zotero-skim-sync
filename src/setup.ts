export function setupMessage(
  enabled: boolean | null,
  zh: boolean,
): string | null {
  if (enabled === true) return null;

  if (zh) {
    const reason =
      enabled === false
        ? "Skim 尚未开启笔记备份。"
        : "多次检查后仍无法确认 Skim 的笔记备份设置。请检查 /Applications/Skim.app 是否可用。";
    return [
      reason,
      "打开 Skim → 设置…（旧版为“偏好设置…”或“选项…”）→ 一般，勾选“自动保存 Skim 笔记的备份”。",
      "Skim Sync 会继续检查。确认备份已开启后，将自动同步已保存的 .skim 文件。",
      "插件不会修改 Skim 设置。",
    ].join("\n\n");
  }

  const reason =
    enabled === false
      ? "Skim notes backups are turned off."
      : "Could not verify the Skim backup setting after several attempts. Check that /Applications/Skim.app is available.";
  return [
    reason,
    "Open Skim → Settings… (Preferences… in older versions) → General and select “Automatically save Skim notes backups”.",
    "Skim Sync will keep checking and automatically sync saved .skim files once it confirms backups are enabled.",
    "Skim Sync leaves your settings unchanged.",
  ].join("\n\n");
}

// Shared across Zotero windows for the lifetime of this plugin instance.
let prompted = false;

export function promptSetup(
  enabled: boolean | null,
  zh: boolean,
  show: (msg: string) => void,
): void {
  if (prompted) return;
  const message = setupMessage(enabled, zh);
  if (message === null) return;
  // A modal dialog can process another window's startup events before it returns.
  prompted = true;
  show(message);
}
