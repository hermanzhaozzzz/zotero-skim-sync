export function setupMessage(
  enabled: boolean | null,
  zh: boolean,
): string | null {
  if (enabled === true) return null;

  if (zh) {
    const reason =
      enabled === false
        ? "Skim 尚未开启笔记备份。"
        : "无法确认 Skim 的笔记备份设置。请检查 /Applications/Skim.app，或将 Skim 安装到该位置。";
    return [
      reason,
      "打开 Skim → 设置…（旧版为“偏好设置…”或“选项…”）→ 一般，勾选“自动保存 Skim 笔记的备份”。",
      "开启后，在 Skim 中照常保存，Skim Sync 会自动检测 .skim 文件。",
      "Skim Sync 不会代你修改设置。关闭此提示不会执行其他操作。",
    ].join("\n\n");
  }

  const reason =
    enabled === false
      ? "Skim notes backups are turned off."
      : "Could not verify the Skim backup setting. Check /Applications/Skim.app or install Skim there.";
  return [
    reason,
    "Open Skim → Settings… (Preferences… in older versions) → General and select “Automatically save Skim notes backups”.",
    "Save as usual in Skim. Skim Sync will automatically detect the .skim file.",
    "Skim Sync leaves your settings unchanged. Dismissing this message takes no further action.",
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
