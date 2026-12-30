# Changelog

## [0.1.1](https://github.com/hermanzhaozzzz/zotero-skim-sync/releases/tag/v0.1.1) · 2026-12-30

<img src="https://raw.githubusercontent.com/hermanzhaozzzz/zotero-skim-sync/v0.1.1/addon/content/icons/skim-sync-128.png" width="64" height="64" alt="Skim Sync">

Skim Sync now has its own icon in Zotero’s Plugins window. It pairs Skim’s yellow notepad and glasses with a red Z. Sync behavior, permissions and requirements are unchanged.

**[Download skim-sync.xpi](https://github.com/hermanzhaozzzz/zotero-skim-sync/releases/download/v0.1.1/skim-sync.xpi)** · [Installation guide](https://github.com/hermanzhaozzzz/zotero-skim-sync#install-on-each-mac) · [Icon credits](https://github.com/hermanzhaozzzz/zotero-skim-sync/blob/v0.1.1/addon/Skim-LICENSE.txt)

- Requires macOS, Zotero 10.0.11 or later in the 10.0.x series, and Skim installed in `/Applications/Skim.app` with its bundled `skimnotes`. Tested with Skim 1.7.20.
- Enable file syncing for your personal library and automatic Skim notes backups. Install the plugin on each Mac. No additional plugins or runtime dependencies are required.

### 中文说明

Zotero 插件列表里的 Skim Sync 现在用黄色便签、眼镜和红色 Z 作为图标。同步方式、权限和版本要求均未改变。

适用于 macOS、Zotero 10.0.11 及以上的 10.0.x 版本和 Skim（已测试 1.7.20）。在每台 Mac 上安装本页的 `skim-sync.xpi`，开启 Zotero 个人文库文件同步，并在 Skim「设置 → 一般」中勾选「自动保存 Skim 笔记的备份」。详见[中文安装说明](https://github.com/hermanzhaozzzz/zotero-skim-sync#中文说明)。

## [0.1.0](https://github.com/hermanzhaozzzz/zotero-skim-sync/releases/tag/v0.1.0) · 2026-12-30

Skim Sync adds native Skim notes to the same Zotero item as your PDF. Save normally in Skim. Zotero handles the transfer to your other Mac. The plugin checks the PDF identity, keeps local recovery copies and defers updates to open documents.

### Install on both Macs

1. Download **[skim-sync.xpi](https://github.com/hermanzhaozzzz/zotero-skim-sync/releases/download/v0.1.0/skim-sync.xpi)** from this release.
2. In Zotero, open **Tools → Plugins → ⚙ → Install Plugin From File…**.
3. In Skim, enable **Settings → General → Automatically save Skim notes backups**. The plugin prompts if the setting is missing or disabled.

| Requirement | Supported setup |
| --- | --- |
| Platform | macOS, tested on Apple silicon and Intel |
| Zotero | 10.0.11 through 10.0.x, tested on 10.0.11 |
| Skim | Installed at `/Applications/Skim.app` with its bundled `skimnotes` utility. Tested with Skim 1.7.20 and skimnotes 2.10.4 |
| Storage | Personal library, stored PDF attachments and file sync enabled. Two-Mac tests used WebDAV |
| Other runtime dependencies | No additional Zotero plugins, Python, Node.js or background service |

### Before you use it

The plugin discovers existing Skim backups as well as new ones. It adds a separate note attachment for each eligible PDF. macOS may ask for permission for Zotero to control Skim so the plugin can check which documents are open. If both Macs edit independently, review the preserved versions before resolving a conflict. Sync timing, file transfers and shutdown behavior follow Zotero. Work that has not been saved or uploaded can still be pending when you quit.

The two-Mac test used a restricted plugin build, a synthetic PDF and Skim's native command-line tool to simulate saved annotations. Five annotations made the round trip with the original PDF content unchanged. The automated suite also covers missing downloads, stale file versions and conflicting edits.

### 中文说明

在两台 Mac 上分别安装本页的 `skim-sync.xpi`，使用 Zotero 10.0.11 及以上的 10.0.x 版本，开启个人库文件同步。Skim 安装在「应用程序」目录。打开「Skim → 设置 → 一般 → 自动保存 Skim 笔记的备份」，未开启时插件会提示。

插件会发现已有的笔记，并给有笔记的 PDF 增加一个独立的 Skim Notes 附件。macOS 可能请求自动化权限，用于检查文档是否打开。正在编辑时暂缓写回，两边都改过时保留各自版本。传输和退出行为遵循 Zotero。详细说明见 [README](https://github.com/hermanzhaozzzz/zotero-skim-sync#中文说明)。
