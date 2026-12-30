# <img src="addon/content/icons/skim-sync-128.png" width="48" height="48" alt=""> Skim Sync

Keep native [Skim](https://skim-app.sourceforge.io/) notes with your papers on macOS. Save normally in Skim. The plugin registers the notes as a stored attachment under the same Zotero item. Zotero handles transfers using your [existing file sync](https://www.zotero.org/support/sync).

[Download Skim Sync for macOS](https://github.com/hermanzhaozzzz/zotero-skim-sync/releases/latest/download/skim-sync.xpi) · [How it works](#how-notes-sync-between-macs) · [中文说明](#中文说明) · [Testing](TESTING.md) · [Release notes](CHANGELOG.md)

## Install on each Mac

1. Use Zotero 10.0.11 or later in the 10.0.x series with personal library file syncing enabled. Install Skim in `/Applications/Skim.app`. Choose Skim as your PDF reader in Zotero.
2. In Skim settings, open **General** and enable **Automatically save Skim notes backups**. The plugin checks this setting without changing it. If a read fails, it pauses note processing and retries twice before showing a warning. It resumes automatically once backups are confirmed.
3. In Zotero, open **Tools → Plugins**, choose **Install Plugin From File…** from the gear menu, and select `skim-sync.xpi`.
4. Open a paper, add a note and save in Skim. When the other Mac receives the attachment, the plugin restores the notes to the matching PDF if safe.

Zotero checks for updates using its built-in plugin manager. To check manually, choose **Tools → Plugins → ⚙ → Check for Updates**. This checks all installed plugins.

macOS may ask if Zotero can control Skim. The plugin checks which documents are open to protect in-progress edits. If it cannot tell whether a document is open, it defers restoration. Review access under **System Settings → Privacy & Security → Automation**.

## How notes sync between Macs

Run Zotero on both Macs with automatic sync and file syncing enabled. Double-click a paper in Zotero as usual and save your notes in Skim.

1. **Save in Skim.** When you first save an annotation in `paper.pdf`, Skim creates `paper.skim` beside it. Simply opening the PDF creates no notes attachment.
2. **Skim Sync adds one attachment.** Saving a file beside the PDF does not register it with Zotero. Skim Sync detects the backup and adds a copy called **Skim Notes** under the same item. Later saves update that attachment.
3. **Zotero transfers it.** Zotero schedules the transfer just as it does for a PDF, using your existing [file sync settings](https://www.zotero.org/support/sync) (Zotero Storage or WebDAV). There can be a delay between saving and uploading.
4. **Skim Sync restores the notes on your other Mac.** Once the matching PDF and notes are both available locally, the plugin restores `paper.skim` and Skim’s native annotations without changing the PDF contents. If the PDF is already open in Skim, close it and let the plugin restore the notes before reopening it.

### What does the sync icon mean?

The circular arrow in the upper-right corner of Zotero spins during a regular library sync. Local checks and note restoration do not trigger it. An on-demand attachment download may also happen without the icon spinning.

**The icon shows activity for the whole library.** When it stops, a particular note may still be waiting to upload or to appear on the other Mac. To confirm a transfer, open the paper in Skim on the receiving Mac and look for your latest annotation.

## Supported files and local copies

- The plugin discovers saved `.skim` backups, including existing ones in the personal library. It handles stored PDFs attached to regular items. Group libraries, linked files, standalone PDFs and embedded PDF comments are outside its scope.
- The plugin matches each notes attachment to the PDF by its Zotero attachment key and file contents. It compares both copies with the last common version. Keep the plugin-managed attachment’s filename intact.
- Local recovery copies and the last common version live in `skimsync/<PDF attachment key>/` in the Zotero profile. These files can contain private notes. History takes additional space and is retained until you remove it.
- The plugin uses Zotero's download API for missing note attachments. There is no separate account, network service or shutdown hook.

## Limits

Save your work in Skim. Text still in an editor cannot be sent. Quitting Zotero, losing connectivity or shutting down before a sync completes can delay delivery. If the plugin cannot confirm that the PDF is closed in Skim, it waits before restoring annotations.

If both copies diverge, the PDF changes or several candidates match, the plugin keeps the ambiguous files intact. Review both copies and the local history before resolving a conflict. Zotero may also display its own file conflicts. Deleting a note file does not ask the plugin to delete the other copy.

## Build

Development requires npm and Node.js (22.18+ on 22.x, 24.11+ on 24.x, or 26+). CI uses Node 24. Normal installation only needs the XPI, Zotero and Skim. The tested Skim version is 1.7.20 with the bundled skimnotes 2.10.4. Compatibility with older Skim versions has not been established.

```sh
npm ci
npm run check
```

Install `.scaffold/build/skim-sync.xpi`. See [TESTING.md](TESTING.md) for synthetic tests and the restricted test build.

## 中文说明

[下载 macOS 安装包](https://github.com/hermanzhaozzzz/zotero-skim-sync/releases/latest/download/skim-sync.xpi)，每台 Mac 安装一次。Zotero 负责文献和附件同步，Skim 负责阅读和批注。

1. 使用 Zotero 10.0.11 及以上的 10.0.x 版本，开启个人文库文件同步。将 Skim 安装到 `/Applications/Skim.app`，在 Zotero 中选它作为 PDF 阅读器。
2. 在 Skim「设置 → 一般」勾选「自动保存 Skim 笔记的备份」。插件确认未开启时会提示。暂时读不到设置时会暂停处理笔记，重试两次仍无法确认才提示。插件会继续检查，确认已开启后自动恢复，不会改动设置。
3. 在 Zotero「工具 → 插件」的齿轮菜单里选择从文件安装，选中 `skim-sync.xpi`。以后照常双击文献，在 Skim 里批注、保存。
4. 若 macOS 询问是否允许 Zotero 控制 Skim，这项权限用于确认目标 PDF 是否正在编辑。无法确认文档已关闭时，插件会暂缓回写。可在「系统设置 → 隐私与安全性 → 自动化」查看权限。

插件通过 Zotero 自带的插件管理器检查更新。也可在「工具 → 插件 → 齿轮 → 检查更新」中手动检查所有已安装的插件。

### 笔记如何在两台 Mac 之间同步

两台 Mac 上都运行 Zotero，开启自动同步和个人文库文件同步后，照常双击文献打开 PDF，在 Skim 里保存批注即可。

1. **在 Skim 保存。** 第一次给 `paper.pdf` 添加批注并保存时，Skim 会在旁边生成 `paper.skim`。只打开 PDF 阅读不会生成笔记附件。
2. **插件添加一个附件。** 即使 `paper.skim` 已经在 Zotero 的 `storage` 目录里，Zotero 也不会自动把它登记为附件。Skim Sync 发现备份后，会在同一条文献下添加一个 **Skim Notes** 附件。后续保存会更新同一个附件。
3. **Zotero 负责传输。** 笔记和 PDF 使用相同的[文件同步设置](https://www.zotero.org/support/sync)，通过 Zotero Storage 或 WebDAV 传输。从保存到开始上传可能有一段延迟。
4. **在另一台 Mac 继续阅读。** 匹配的 PDF 和笔记附件都下载到本机后，插件会恢复 `paper.skim` 和 Skim 原生批注，保持 PDF 正文不变。如果这份 PDF 已在 Skim 中打开，插件会等你关闭它再恢复。恢复后重新打开即可看到批注。

### 右上角的同步图标什么时候会转？

Zotero 进行常规同步时，右上角的圆形箭头会旋转。插件在本机检查或恢复笔记时不会触发旋转。Zotero 按需下载单个附件时，图标也可能不转。

**图标显示的是整个文库的同步活动。** 箭头停止旋转时，刚保存的批注可能还在等待上传或恢复。要确认最新批注已传过去，可以在另一台 Mac 上用 Skim 打开这份 PDF 查看。

### 支持范围与注意事项

插件也会发现个人文库中已有的 `.skim` 备份。请保留插件生成的笔记附件文件名。退出 Zotero 或关机前若同步尚未完成，传输可能延至下次启动。

已在 Skim 1.7.20 和配套的 skimnotes 2.10.4 上验证。安装插件无需 Node.js、Python 或其他 Zotero 插件。只支持普通文献下由 Zotero 管理的 PDF。两台同时修改、PDF 被替换或匹配不唯一时，插件保留不同版本。Zotero 配置目录下的 `skimsync/<PDF 附件编号>/` 留有本机历史副本，含笔记内容。

## License and credits

[AGPL-3.0-or-later](LICENSE). Build configuration, manifest and bootstrap adapted from [windingwind/zotero-plugin-template](https://github.com/windingwind/zotero-plugin-template/tree/b21f5b1b53387dff4ec6c3ec84c5f3740ffd453f), which follows Zotero's [Make It Red](https://github.com/zotero/make-it-red) example. Skim Sync uses the installed Skim application's `skimnotes` utility. Skim and Zotero are separate projects.

The Skim Sync icon adapts the original Skim icon by Kim Does. See the [Skim copyright and license notice](addon/Skim-LICENSE.txt) included in the plugin.
