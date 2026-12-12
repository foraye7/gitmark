<div align="center">

<img src="images/gitmark-icon.png" width="72" alt="GitMark" />

# GitMark

**把你的浏览器收藏夹，变成一张干净、好看、能一眼找到东西的新标签页。**

基于开源项目 [Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab) 二次开发

`版本 1.252` · `Edge / Chrome` · `Manifest V3`

[中文](#中文) · [English](#english)

</div>

---

![GitMark 主界面](docs/screenshots/01-hero.png)

## 中文

### 这是什么

GitMark 是一个**浏览器新标签页扩展**：它不复刻任何云端书签服务，而是直接读取你浏览器里**已有的收藏夹**，把选定的书签文件夹铺成新标签页的主界面。打开新标签页，就是你最常用的那批网站——不用再翻收藏夹菜单。

它和普通"书签主页"的区别在于：书签本身还在浏览器里（原生 `chrome.bookmarks`），GitMark 只是换了一个更好用的呈现方式。你在浏览器书签管理器里增删改，GitMark 会立刻同步。

### 与上游项目的关系（二次开发声明）

GitMark **不是从零开始的项目**。它的基础来自 **Alanrk/TabMark-Bookmark-New-Tab**——一个同样基于书签的新标签页扩展，书签即主页、侧边栏文件夹树、拖拽排序、多引擎搜索、悬浮球这些核心能力都来自上游。

我在上游 v1.245 的基础上做了**品牌重构 + 功能增删**，形成现在这个独立仓库 GitMark（当前 v1.252）：换了整套品牌标识与配色，补上了两处长期缺失的交互（新建书签、删除壁纸），删掉了不需要的模块，并把所有官方链接收敛到这个仓库。

> 上游项目：<https://github.com/Alanrk/TabMark-Bookmark-New-Tab>
> 上游作者：Alanrk。感谢原作者把这样一套成熟的书签新标签页开源出来。

### 我在上游基础上改了什么

| # | 改动 | 类型 | 说明 |
|---|---|---|---|
| 1 | **空白处右键可新建书签** | ➕ 新增 | 原来右键空白只能「新建书签文件夹」，现在菜单有两项：新建书签 / 新建书签文件夹。填标题+网址即可写入浏览器原生书签，自动补全 `https://` 并做 URL 校验，创建后自动展开所在文件夹并高亮新书签 |
| 2 | **可删除已上传的本地壁纸** | ➕ 新增 | 外观设置里每张上传的壁纸右上角多了删除按钮，删除后同步清理本地存储；若删的正是当前壁纸，自动回落到默认背景 |
| 3 | **欢迎语默认名称改为 GitMark** | 🔧 修改 | 首次安装时问候语显示「GitMark」，并兼容迁移老用户的旧名称设置 |
| 4 | **全程序 TabMark → GitMark** | 🔧 修改 | 界面文案、图标标题、manifest 名称与 9 种语言包（en / zh_CN / zh_TW / zh_HK / de / es / fr / ja / ko）全部替换 |
| 5 | **赞赏页重做** | 🔧 修改 | 换成新的微信赞赏码；「查看赞赏列表」指向新的文档地址；文案中的 TabMark 改为 GitMark |
| 6 | **关于页重做** | 🔧 修改 | 换成 GitMark 品牌、显示**当前版本号**（从 manifest 实时读取），并移除了上游的 Twitter、邮箱、反馈建议与官网信息 |
| 7 | **整套 Logo + 主题色** | 🎨 重构 | 全新 GitMark 图标（侧栏、About、扩展图标 16/48/128、favicon 全替换）；原先的**绿色功能色**统一改为 Logo 的橙红 `#f2542d`（含 Tailwind `emerald` 类、悬停态、深色模式变体），背景渐变等主题底色保持原样 |
| 8 | **删除「书签整理」功能** | ➖ 移除 | 移除设置里的书签整理标签页及其脚本 `bookmark-cleanup.js`，界面更干净 |

### 界面预览

| 侧栏书签搜索 | 空白处右键新建书签 |
| --- | --- |
| ![侧栏书签搜索](docs/screenshots/02-sidebar-search.png) | ![新建书签](docs/screenshots/04-new-bookmark-menu.png) |

在侧栏搜索框输入关键词，会按**书签标题 / 网址 / 所在文件夹**实时模糊匹配，多关键词按 AND 组合；结果按所属文件夹分组，回车可直接打开第一条。

| 新建书签弹窗 | 跨文件夹移动 |
| --- | --- |
| ![新建书签弹窗](docs/screenshots/05-new-bookmark-dialog.png) | ![移动到指定文件夹](docs/screenshots/07-move-to-folder.png) |

右键任意书签可以「移动到指定文件夹」，弹出的文件夹树支持搜索，不用来回切换侧栏。

| 设置 · 外观（本地壁纸可删除） | 设置 · 关于（显示版本号） |
| --- | --- |
| ![外观设置](docs/screenshots/08-settings-appearance.png) | ![关于](docs/screenshots/09-settings-about.png) |

更多截图：[搜索空状态](docs/screenshots/03-sidebar-search-empty.png)、[书签右键菜单](docs/screenshots/06-bookmark-context-menu.png)、[赞赏页](docs/screenshots/10-settings-donate.png)。

### 功能一览

**继承自上游：**
- **书签即主页**：选择常用书签文件夹作为新标签页内容，支持拖拽排序与侧边栏文件夹树
- **实时同步**：浏览器书签管理器里的新建 / 改名 / 删除 / 移动，页面立刻更新
- **跨文件夹移动**：右键「移动到指定文件夹」，或把书签直接拖到侧栏 / 文件夹卡片上
- **多引擎搜索**：可切换搜索引擎，支持历史记录与书签建议、`Ctrl/Cmd + Enter` 一键对比搜索、选中文字快捷搜索
- **快捷入口**：历史记录、下载、密码管理、扩展管理、设置
- **自定义外观**：纯色背景、10 张预设壁纸、必应每日壁纸、本地上传壁纸、暗色模式
- **悬浮球**：在任意网页快速访问搜索与默认书签

**GitMark 新增 / 增强：**
- 空白处右键**直接新建书签**（不必再跳浏览器管理器）
- 侧栏**书签搜索**（标题 / 网址 / 文件夹路径，分组结果 + 空状态）
- 本地壁纸**可删除**
- 全新品牌与橙红主题色

### 安装（开发者模式）

1. 到 [Releases](../../releases) 下载最新 `GitMark-Edge-v1.252-拖拽安装.zip` 并解压；
2. 打开 `edge://extensions/`（Chrome 为 `chrome://extensions/`），开启「开发人员模式」；
3. 把解压出来的、**直接包含 `manifest.json`** 的那个文件夹拖进扩展页面；或点「加载解压缩的扩展」选择它；
4. 新建标签页即可使用。

> 每次发版都会生成新的版本目录与压缩包，旧版本不删除，方便随时回退对比。

### 版本历史

| 版本 | 变更 |
|---|---|
| **1.252** | 关于页重写简介（写明是上游二创），并在下方新增可点击的「项目地址：https://github.com/foraye7/gitmark」 |
| 1.251 | 全项目品牌信息清理：界面文案、manifest、语言包、安装说明中不再包含上游项目名与旧仓库地址；manifest 补充 `author` 与 `homepage_url` |
| 1.250 | 首个 GitMark 版本：新增「新建书签」与「删除本地壁纸」，重构品牌与橙红主题色，移除「书签整理」 |

> 每次发版（版本历史见上表）都会生成新的版本目录与压缩包，旧版本不删除，方便随时回退对比。

### 版本

当前版本 **1.252**（以 `manifest.json` 为准），上游基线 v1.245。

### 致谢与许可

- 上游项目：[Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab)，本项目在其基础上二次开发，保留原作者署名。
- 上游仓库页面未标注具体许可证文件；若要公开分发或商用，请先确认上游的许可证要求，并在本仓库补一个匹配的 `LICENSE`。
- 本项目中的品牌标识、新增文案与新增功能由 GitMark 维护者（[@foraye7](https://github.com/foraye7)）完成。

---

## English

### What is GitMark

GitMark is a **new tab page extension** for Edge and Chrome. It doesn't ask you to migrate your bookmarks to some cloud service — it reads the bookmarks **already in your browser** and turns one of your bookmark folders into your new tab page. Every new tab opens straight onto the sites you actually use.

Powered by the native `chrome.bookmarks` API, GitMark stays in sync with your browser: add, rename, move or delete a bookmark in the browser's bookmark manager and the page updates immediately.

### Relationship to the upstream project

GitMark is **not a from-scratch project**. It is a **derivative work based on [Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab)**. The core capabilities — bookmarks-as-homepage, sidebar folder tree, drag & drop ordering, multi-engine search, the floating ball — all come from the upstream project.

Starting from upstream v1.245, I rebuilt the branding and adjusted the feature set to create this independent repository, GitMark (currently v1.252): a full brand identity and accent colour, two long-missing interactions (create bookmark, delete wallpaper), removal of a module I didn't need, and all official links consolidated here.

> Upstream: <https://github.com/Alanrk/TabMark-Bookmark-New-Tab> — thanks to Alanrk for open-sourcing such a mature bookmark new tab page.

### What I changed on top of upstream

| # | Change | Type | Details |
|---|---|---|---|
| 1 | **Create bookmark from the empty area** | ➕ New | The right-click menu on blank space used to offer only "New folder". It now offers both *New bookmark* and *New folder*. Title + URL is enough; `https://` is auto-prefixed, the URL is validated, and the new bookmark is highlighted in its folder |
| 2 | **Delete an uploaded wallpaper** | ➕ New | Every uploaded wallpaper tile now has a delete button. Deleting also clears local storage, and if it was the active wallpaper the page falls back to the default background |
| 3 | **Default greeting name → GitMark** | 🔧 Changed | Fresh installs greet you as "GitMark"; existing local settings are migrated |
| 4 | **TabMark → GitMark everywhere** | 🔧 Changed | UI strings, page title, manifest name and all 9 locale packs (en / zh_CN / zh_TW / zh_HK / de / es / fr / ja / ko) |
| 5 | **New donate page** | 🔧 Changed | New WeChat QR code, new "view supporters" document link, GitMark copy |
| 6 | **New About page** | 🔧 Changed | GitMark branding, shows the **current version** read from the manifest, and the upstream Twitter / email / feedback / website links were removed |
| 7 | **New logo set + accent colour** | 🎨 Rebrand | New GitMark icon across sidebar, About page, extension icons (16/48/128) and favicon. The green accent of functional blocks is now the logo's orange-red `#f2542d` (including Tailwind `emerald` classes, hover states and dark-mode variants); background gradients are untouched |
| 8 | **Removed the "bookmark cleanup" feature** | ➖ Removed | Its settings tab and `bookmark-cleanup.js` were deleted |

### Screenshots

| Sidebar bookmark search | Right-click on empty area |
| --- | --- |
| ![Sidebar search](docs/screenshots/02-sidebar-search.png) | ![New bookmark menu](docs/screenshots/04-new-bookmark-menu.png) |

Search matches **title, URL and folder path** as you type, combines multiple keywords with AND, groups results by folder, and opens the first hit on Enter.

| New bookmark dialog | Move across folders |
| --- | --- |
| ![New bookmark dialog](docs/screenshots/05-new-bookmark-dialog.png) | ![Move to folder](docs/screenshots/07-move-to-folder.png) |

Right-click any bookmark and pick *Move to folder* — the folder tree is searchable, so you never have to switch back and forth in the sidebar.

| Appearance (local wallpapers deletable) | About (version shown) |
| --- | --- |
| ![Appearance settings](docs/screenshots/08-settings-appearance.png) | ![About](docs/screenshots/09-settings-about.png) |

More: [empty search state](docs/screenshots/03-sidebar-search-empty.png), [bookmark context menu](docs/screenshots/06-bookmark-context-menu.png), [donate page](docs/screenshots/10-settings-donate.png).

### Installation (developer mode)

1. Download and unzip the latest `GitMark-Edge-v1.252-拖拽安装.zip` from [Releases](../../releases);
2. Open `edge://extensions/` (or `chrome://extensions/`) and enable **Developer mode**;
3. Drag the unzipped folder that **directly contains `manifest.json`** into the page, or click *Load unpacked* and select it;
4. Open a new tab.

> Every release produces a new versioned folder and zip; older local versions are kept for easy rollback.

### Version

**1.252**, upstream baseline v1.245. See `manifest.json`.

### Credits & license

- Upstream: [Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab). This project is a derivative work and keeps the original author's attribution.
- The upstream repository does not display a license file on its page. Before redistributing commercially, please confirm the upstream license terms and add a matching `LICENSE` to this repository.
- Brand identity, new copy and new features in this repository are by [@foraye7](https://github.com/foraye7).
