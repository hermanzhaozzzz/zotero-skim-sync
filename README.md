# <img src="addon/content/icons/skim-sync-128.png" width="48" height="48" alt=""> Skim Sync

Keep native [Skim](https://skim-app.sourceforge.io/) notes with your papers on macOS. Save normally in Skim. The plugin registers the notes as a stored attachment under the same Zotero item. Zotero handles transfers using your [existing file sync](https://www.zotero.org/support/sync).

[Download Skim Sync for macOS](https://github.com/hermanzhaozzzz/zotero-skim-sync/releases/latest/download/skim-sync.xpi) · [中文说明](#中文说明) · [Testing](TESTING.md) · [Release notes](CHANGELOG.md)

## Install on each Mac

1. Use Zotero 10.0.11 or later in the 10.0.x series with personal library file syncing enabled. Install Skim in `/Applications/Skim.app`. Choose Skim as your PDF reader in Zotero.
2. In Skim settings, open **General** and enable **Automatically save Skim notes backups**. The plugin checks this setting without changing it. If a read fails, it pauses note processing and retries twice before showing a warning. It resumes automatically once backups are confirmed.
3. In Zotero, open **Tools → Plugins**, choose **Install Plugin From File…** from the gear menu, and select `skim-sync.xpi`.
4. Open a paper, add a note and save in Skim. When the other Mac receives the attachment, the plugin restores the notes to the matching PDF if safe.

Zotero checks for updates using its built-in plugin manager. To check manually, choose **Tools → Plugins → ⚙ → Check for Updates**. This checks all installed plugins.

macOS may ask if Zotero can control Skim. The plugin checks which documents are open to protect in-progress edits. If it cannot tell whether a document is open, it defers restoration. Review access under **System Settings → Privacy & Security → Automation**.

## What changes

- The plugin discovers saved `.skim` backups, including existing ones in the personal library. It handles stored PDFs attached to regular items. Group libraries, linked files, standalone PDFs and embedded PDF comments are outside its scope.
- The first saved backup creates a **Skim Notes** attachment. Later saves update the same attachment. Zotero still prioritizes PDFs when opening the parent item. Keep the plugin-managed attachment's filename intact.
- A note file is paired by PDF attachment key and PDF content identifier. Changes are compared against the last common copy. The plugin restores the companion `.skim` file and Skim extended attributes, keeping PDF bytes intact.
- Local recovery copies and the last common version live in `skimsync/<PDF attachment key>/` in the Zotero profile. These files can contain private notes. History takes additional space and is retained until you remove it.
- The plugin uses Zotero's file transfers, including its download API for missing note attachments. There is no separate account, network service or shutdown hook.

## Limits

Save your work in Skim. Text still in an editor cannot be sent. Quitting Zotero, losing connectivity or shutting down before a sync completes can delay delivery. If the PDF is open on the receiving Mac, the plugin defers changes until it is closed.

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

首次运行会发现个人文库中已有的笔记，给每个有笔记的 PDF 增加一个独立附件。后续保存复用同一附件。另一台收到更新后会恢复同名文件和 Skim 原生批注属性，保持 PDF 正文不变。

已在 Skim 1.7.20 和配套的 skimnotes 2.10.4 上验证。安装插件无需 Node.js、Python 或其他 Zotero 插件。只支持普通文献下由 Zotero 管理的 PDF。两台同时修改、PDF 被替换或匹配不唯一时，插件保留不同版本。Zotero 配置目录下的 `skimsync/<PDF 附件编号>/` 留有本机历史副本，含笔记内容。插件不拦截退出或关机，不能保证关闭电脑前云端已收到最新批注。

## License and credits

[AGPL-3.0-or-later](LICENSE). Build configuration, manifest and bootstrap adapted from [windingwind/zotero-plugin-template](https://github.com/windingwind/zotero-plugin-template/tree/b21f5b1b53387dff4ec6c3ec84c5f3740ffd453f), which follows Zotero's [Make It Red](https://github.com/zotero/make-it-red) example. Skim Sync uses the installed Skim application's `skimnotes` utility. Skim and Zotero are separate projects.

The Skim Sync icon adapts the original Skim icon by Kim Does. See the [Skim copyright and license notice](addon/Skim-LICENSE.txt) included in the plugin.
