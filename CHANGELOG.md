# Changelog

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
