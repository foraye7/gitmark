<div align="center">

<img src="images/gitmark-icon.png" width="72" alt="GitMark" />

# GitMark

**把浏览器收藏夹，变成一张干净、能一眼找到东西的新标签页。**

[Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab) 的二创项目 · `版本 1.257` · `Edge / Chrome` · `Manifest V3`

[中文](#中文) · [English](#english)

</div>

***

![GitMark 主界面](docs/screenshots/01-hero.png)

## 中文

### 一、这是什么

GitMark 是一个**浏览器新标签页扩展**。它不要求你把书签搬到任何云端服务，而是直接读取浏览器里**已有的收藏夹**，把某个书签文件夹铺成新标签页的主界面：打开新标签页，就是你最常用的那批网站。

书签数据始终留在浏览器原生书签里（`chrome.bookmarks`），GitMark 只负责换一种更好用的呈现方式——你在浏览器书签管理器里增删改，页面立刻跟着变。

### 二、来源：Alanrk/TabMark-Bookmark-New-Tab 的二创

GitMark 是基于 **Alanrk/TabMark-Bookmark-New-Tab** 的二次开发（二创）项目。上游提供了整套成熟的「书签即主页」骨架——文件夹树、拖拽排序、右键菜单、多引擎搜索、悬浮球等；我在上游 v1.245 的基础上做加法：**新增了三项上游没有的功能**，其余是对上游能力的使用与打磨。

> 上游仓库：<https://github.com/Alanrk/TabMark-Bookmark-New-Tab>
> 感谢原作者 Alanrk 把这样一套完整的新标签页实现开源出来。

### 三、上游原有能力（GitMark 完整继承）

这些是上游项目本来的核心功能，GitMark 全部保留并可直接使用：

| 能力                   | 说明                                                                           |
| -------------------- | ---------------------------------------------------------------------------- |
| **书签即主页**            | 指定任意书签文件夹作为新标签页内容；侧边栏以树状结构展示全部文件夹，支持多级展开                                     |
| **拖拽排序**             | 拖动书签调整顺序，或直接拖到侧栏文件夹 / 文件夹卡片上完成归档                                             |
| **跨文件夹移动**           | 右键书签选「移动到指定文件夹」，或把书签拖到目标文件夹上                                                 |
| **与浏览器实时同步**         | 在浏览器书签管理器里新建、改名、删除、移动，页面立刻同步；新建的空文件夹也会马上出现在侧栏                                |
| **书签右键菜单**           | 新标签页打开 / 新窗口 / 无痕窗口、编辑、移动到指定文件夹、删除、**复制链接**、**生成二维码**、**一键打开该文件夹内全部书签**      |
| **侧边栏书签（Alt/⌘ + B）** | 任意网页唤起浏览器侧边栏，快速访问书签与搜索                                                       |
| **多引擎搜索**            | 可切换 Google / Bing / 百度 / 豆包 / Kimi / 秘塔 / felo / ChatGPT 等搜索引擎；支持历史记录与书签搜索建议 |
| **对比搜索**             | 搜索框内 `Ctrl/⌘ + Enter` 一键在所有搜索引擎中并行搜索同一关键词，横向对比结果                             |
| **划词搜索**             | 网页中选中文字后，用侧栏或快捷键（`Alt + 1~7` 指定引擎，`Ctrl/⌘ + Enter` 全部引擎）直接搜索                 |
| **悬浮球**              | 任意网页右上角悬浮球，展开搜索入口与默认书签                                                       |
| **自定义外观**            | 纯色背景、10 张预设壁纸、必应每日壁纸、本地上传壁纸、暗色模式                                             |
| **浏览器快捷入口**          | 历史记录、下载、密码管理、扩展管理、设置                                                         |
| **网站推荐**             | 设置中可管理快捷链接推荐位                                                                |

### 四、GitMark 新增的功能

只列真正新增的能力，不含改名、换配色这类界面调整。

#### 1. 侧栏书签搜索

上游只能按文件夹逐层翻找书签；GitMark 在侧栏顶部加了一个搜索框，输入即筛。

* 匹配范围：**书签标题 + 网址 + 备注/标签 + 所在文件夹路径**，支持模糊匹配与子序列（例如 `rct` 可命中 `React`）

* 多关键词按 **AND** 组合（`git doc` 同时命中两个词）

* 结果**按所属文件夹分组**展示，并额外给出「匹配的文件夹」入口，可一键跳进去

* 顶部实时显示统计：`共 N 个书签、M 个文件夹`

* 回车直接打开第一条结果；无结果时给出明确空状态与「清除搜索」按钮；清空关键词立即恢复完整列表

![侧栏书签搜索](docs/screenshots/02-sidebar-search.png)

*按「设计」搜到 6 个书签，并单独列出匹配的文件夹「设计资源」。*

#### 2. 空白处右键「新建文件夹」+「新建书签」

上游右键空白区没有「新建书签文件夹」和「新建书签」功能，想加一条书签必须离开页面去浏览器书签管理器。GitMark 把它补齐了：

* 空白处右键菜单变为两项：**新建书签** / 新建书签文件夹

* 弹窗只需填标题 + 网址，**没写协议自动补** **`https://`**，并用 `new URL()` 做合法性校验，非法地址直接拦下

* 写入的是**浏览器原生书签**，不是扩展自己的数据；创建后自动展开所在文件夹并高亮新书签，弹窗自动关闭

| 空白处右键菜单                                              | 新建书签弹窗                                                 |
| ---------------------------------------------------- | ------------------------------------------------------ |
| ![新建书签入口](docs/screenshots/04-new-bookmark-menu.png) | ![新建书签弹窗](docs/screenshots/05-new-bookmark-dialog.png) |

#### 3. 已上传壁纸可删除（上游只能加不能删）

上游允许本地上传壁纸，但传上去就没有入口删掉，只能等它被新壁纸挤掉。GitMark 补上了删除：

* 每张上传的壁纸缩略图右上角出现**删除按钮**（悬停显示，触屏/键盘可聚焦触发）

* 删除同时清理本地存储与界面列表；如果删的正是**当前正在使用的壁纸**，自动回落到默认背景，不会白屏

![外观设置：本地壁纸可删除](docs/screenshots/08-settings-appearance.png)

*「本地图片」缩略图右上角的垃圾桶就是新增的删除入口。*

#### 4. 未分类书签也能直接归档（拖拽 / 右键菜单）

直接放在收藏夹栏根目录、没有归入任何文件夹的书签（「未分类」），现在不用再打开浏览器书签管理器整理，两种方式都能就地归档：

* **右键菜单**：右键未分类书签 → **移动到指定文件夹…** → 在弹窗里搜索或点选目标文件夹。当前所在位置会标上「当前」，避免原地移动

* **拖拽**：把未分类书签拖到**文件夹卡片**上，或拖到**侧栏的文件夹**上，松手即归档；拖动全程有「移动到指定文件夹…：目标名」的跟随提示

* 两种方式都写入**浏览器原生书签**，完成后书签立即从原列表消失并出现在目标文件夹里，原文件夹与新文件夹的视图同时刷新

![未分类书签右键移动到指定文件夹](docs/screenshots/11-unclassified-move-menu.png)

*根目录下的未分类书签（GitHub Trending / V2EX）右键即可「移动到指定文件夹」。*

| 拖到文件夹卡片                                                      | 拖到侧栏文件夹                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| ![拖到文件夹卡片](docs/screenshots/12-unclassified-drag-folder.png) | ![拖到侧栏文件夹](docs/screenshots/13-unclassified-drag-sidebar.png) |

#### 5. 文件夹填充色（只在主页显示，不改真实书签）

主页文件夹卡片右键 →「标注填充色」，弹出取色浮层：**15 个预设色 + 自定义取色 + 一键清除**。标注后卡片文字与图标自动转白，带同色渐变与投影；只作用于主界面显示层，**不写入浏览器书签**，侧边栏文件夹颜色不变。设置 → 布局设置可整体关闭。

![文件夹填充色：取色浮层与已填充的文件夹](docs/screenshots/15-folder-tint.png)

*「开发文档」橙红、「设计资源」靛蓝，都只在主页生效。*

#### 6. 时钟与日期（可选，在欢迎语上方）

默认关闭，在设置 → 布局设置里逐项打开：显示当前时间、时间制式（24 / 12 小时）、显示月-日、显示星期、显示农历月日。两行式排版：大号时间 + `12月14日 · 星期一 · 农历十一月初六`，12 小时制的 AM/PM 以小号上标显示；农历由浏览器内置中国农历日历计算。

![时钟与日期](docs/screenshots/14-clock-date.png)

![布局设置里的时间日期开关](docs/screenshots/17-layout-settings.png)

#### 7. 网站推荐：拖动排序 + 图标自动兜底

* 每个推荐网站可用鼠标**拖动交换位置**，顺序会记住

* 图标优先取站点真实 favicon；取不到时自动用**网站名文字**填充（中文前 2 字、英文首字母），字号随字数自适应，底色按名称生成，保证白字清晰

* 图标 56px 白色圆底 + 30px 站点图标，标签单行省略；并过滤浏览器内部页面，不再出现「新标签页」这类噪声

![网站推荐：两排图标与文字兜底](docs/screenshots/16-quicklinks.png)

#### 8. 推荐布局可选 2 排（每排 10 个）

设置 → 网站推荐 →「推荐网站布局」：1 排（10 个）/ 2 排（每排 10 个）。选 2 排时最多展示 20 个站点，按 10 列网格排布；站点不足会自动收拢居中，不留空占位。

![推荐网站布局设置](docs/screenshots/18-quicklinks-layout.png)

#### 9. 书签右键「添加到推荐网站」

在收藏夹里右键任意书签 →「添加到推荐网站」，该站点会立刻出现在搜索框下方的推荐网站区，并**默认排在第一个位置**。手动添加的站点不会因为历史记录变化被挤掉；重复添加同一书签不会产生重复项；在推荐网站上右键 →「删除」可从推荐里移除，右键「编辑」可改名改址。

![书签右键菜单：添加到推荐网站](docs/screenshots/19-add-to-quicklinks-menu.png)

![添加后位于推荐网站第一位](docs/screenshots/20-added-to-first.png)

### 五、安装（开发者模式）

1. 到 [Releases](../../releases) 下载最新 `GitMark-Edge-v1.257.zip` 并解压（本地打包产物名为 `GitMark-Edge-v1.257-拖拽安装.zip`，内容相同）；
2. 打开 `edge://extensions/`（Chrome 为 `chrome://extensions/`），开启「开发人员模式」；
3. 把解压出来的、**直接包含** **`manifest.json`** 的那个文件夹拖进扩展页面；或点「加载解压缩的扩展」选择它；
4. 新建标签页即可使用。

> 每次发版都会生成新的版本目录与压缩包，旧版本不删除，方便随时回退对比。

###

### 六、支持与赞赏

**微信公众号**

欢迎关注我的微信公众号，分享好用的开源工具、实用软件、干货教程、资源素材等。

<p align="center">
  <img src="docs/support/wechat-official-account.png" width="620" alt="微信公众号：牛马工具社">
</p>

**赞赏**

如果你觉得这个项目对你有帮助，可以请我喝杯咖啡\~

<p align="center">
  <img src="docs/support/wechat-donate.png" width="300" alt="微信赞赏码">
</p>

邮箱：<sunday7@88.com>

### 七、致谢与许可

* 上游：[Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab)，本项目为其二创，保留原作者署名。

* 上游仓库页面未标注具体许可证文件；公开分发或商用前请确认上游许可条款，并在本仓库补一个匹配的 `LICENSE`。

* 本项目新增功能与品牌资产由 [@foraye7](https://github.com/foraye7) 完成。

***

## English

### What is GitMark

GitMark is a **new tab page extension** for Edge and Chrome. Instead of asking you to move bookmarks into a cloud service, it reads the bookmarks **already in your browser** and turns one folder into your new tab page — every new tab opens straight onto the sites you actually use.

Bookmarks stay in the browser's native store (`chrome.bookmarks`); GitMark only changes how they are presented. Add, rename, move or delete anything in the browser's bookmark manager and the page follows immediately.

### Origin: a derivative work of Alanrk/TabMark-Bookmark-New-Tab

GitMark is a **secondary development (二创) based on** **[Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab)**. The upstream project provides the whole "bookmarks as homepage" skeleton — folder tree, drag & drop, context menus, multi-engine search, floating ball. Starting from upstream v1.245, I **added three features upstream does not have**, and otherwise kept and refined what was already there.

> Upstream: <https://github.com/Alanrk/TabMark-Bookmark-New-Tab> — thanks to Alanrk for open-sourcing such a complete new tab page.

### Capabilities inherited from upstream

| Capability                        | Details                                                                                                                                     |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Bookmarks as homepage**         | Pick any bookmark folder as the new tab content; the sidebar shows the whole folder tree with multi-level expansion                         |
| **Drag & drop**                   | Reorder bookmarks, or drop one onto a sidebar folder / folder card to file it                                                               |
| **Move across folders**           | Right-click → *Move to folder*, or drag the bookmark onto the target folder                                                                 |
| **Live sync with the browser**    | Create, rename, move or delete bookmarks in the browser's manager and the page updates instantly; empty new folders show up right away      |
| **Bookmark context menu**         | Open in tab / window / incognito, edit, move to folder, delete, **copy link**, **generate QR code**, **open every bookmark in that folder** |
| **Sidebar bookmarks (Alt/⌘ + B)** | Open the browser side panel on any page for bookmarks and search                                                                            |
| **Multi-engine search**           | Google / Bing / Baidu / Doubao / Kimi / Metaso / felo / ChatGPT, with history and bookmark suggestions                                      |
| **Comparison search**             | `Ctrl/⌘ + Enter` in the search box queries every engine at once for side-by-side results                                                    |
| **Selection search**              | Select text on any page, then use the sidebar or shortcuts (`Alt + 1–7` for one engine, `Ctrl/⌘ + Enter` for all)                           |
| **Floating ball**                 | A floating entry on any page with search shortcuts and default bookmarks                                                                    |
| **Appearance**                    | Solid colours, 10 preset wallpapers, Bing daily wallpaper, local uploads, dark mode                                                         |
| **Browser shortcuts**             | History, downloads, passwords, extensions, settings                                                                                         |
| **Site recommendations**          | Manageable quick-link suggestions in settings                                                                                               |

### Features added by GitMark

Only genuine new capabilities — no renames or colour changes below.

#### 1. Sidebar bookmark search *(not in upstream)*

Upstream only lets you browse folder by folder. GitMark adds a search box at the top of the sidebar.

* Matches **title + URL + notes/tags + folder path**, fuzzy, with subsequence matching (`rct` finds `React`)

* Multiple keywords combined with **AND**

* Results **grouped by folder**, plus a separate "matched folders" row you can jump into

* Live count: `N bookmarks, M folders`

* <kbd>Enter</kbd> opens the first hit; a clear empty state with a reset button when nothing matches; clearing the box restores the full list

![Sidebar search](docs/screenshots/02-sidebar-search.png)

#### 2. Create a bookmark from the empty area *(upstream only creates folders)*

Upstream's blank-area context menu offers only "New folder", so adding a bookmark means leaving the page. GitMark completes it:

* Two menu items now: **New bookmark** / New folder

* Title + URL only; **`https://`** **is auto-prefixed** and the URL is validated with `new URL()` — invalid input is rejected

* Writes a **native browser bookmark**; the folder expands and the new bookmark is highlighted afterwards

| Blank-area menu                                                 | New bookmark dialog                                                 |
| --------------------------------------------------------------- | ------------------------------------------------------------------- |
| ![New bookmark menu](docs/screenshots/04-new-bookmark-menu.png) | ![New bookmark dialog](docs/screenshots/05-new-bookmark-dialog.png) |

#### 3. Delete an uploaded wallpaper *(upstream can only add)*

Upstream lets you upload a local wallpaper but gives you no way to remove it. GitMark adds deletion:

* A **delete button** on every uploaded wallpaper tile (shown on hover, focusable via keyboard)

* Removing it clears both local storage and the list; if it was the **active wallpaper**, the page falls back to the default background

![Appearance settings](docs/screenshots/08-settings-appearance.png)

#### 4. Archive unclassified bookmarks in place *(drag & drop / context menu)*

Bookmarks that sit directly under the bookmarks bar (i.e. not in any folder) no longer need a trip to the browser's bookmark manager:

* **Context menu**: right-click the bookmark → **Move to folder…** → search or pick a folder. Your current location is tagged so you don't move it onto itself

* **Drag & drop**: drag it onto a **folder card**, or onto a **folder in the sidebar**; a "Move to folder…: target" tooltip follows the drag

* Both paths write a **native browser bookmark**; the bookmark leaves the current list and shows up in the target folder immediately

![Move an unclassified bookmark](docs/screenshots/11-unclassified-move-menu.png)

| Drop on a folder card                                                    | Drop on a sidebar folder                                                     |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| ![Drop on folder card](docs/screenshots/12-unclassified-drag-folder.png) | ![Drop on sidebar folder](docs/screenshots/13-unclassified-drag-sidebar.png) |

#### 5. Folder fill colour *(display only, bookmarks untouched)*

Right-click a folder card → **Mark with colour**: a palette with **15 presets + a custom colour picker + clear**. The card's text and icon turn white, with a matching gradient and shadow. It is a display layer only — **nothing is written back to bookmarks**, and sidebar folders keep their normal look. Can be switched off in Settings → Layout.

![Folder fill colour](docs/screenshots/15-folder-tint.png)

#### 6. Optional clock and date *(above the greeting)*

Off by default. Enable any combination in Settings → Layout: current time, 24/12-hour format, month-day, weekday, Chinese lunar date. Two-line layout: large time + `Dec 14 · Monday · lunar date`; the lunar date comes from the browser's built-in Chinese calendar.

![Clock and date](docs/screenshots/14-clock-date.png)

![Time and date switches](docs/screenshots/17-layout-settings.png)

#### 7. Quick links: drag to reorder + automatic icon fallback

* Drag any shortcut to swap positions; the order is remembered

* Real site favicons are used when available; otherwise the site name is rendered as a text avatar (first 2 CJK chars, or initials), with an auto-sized, auto-coloured badge so white text stays readable

* 56px white circle + 30px icon, single-line truncated labels; internal browser pages are filtered out, so "new tab" no longer shows up

![Quick links](docs/screenshots/16-quicklinks.png)

#### 8. Quick-links layout: 1 row or 2 rows of 10

Settings → Quick links → **Layout**: 1 row (10 items) / 2 rows (10 per row). In 2-row mode up to 20 sites are shown on a 10-column grid; with fewer sites the grid centres itself instead of leaving empty placeholders.

![Quick links layout setting](docs/screenshots/18-quicklinks-layout.png)

#### 9. Right-click a bookmark → *Add to Quick Links*

Right-click any bookmark → **Add to Quick Links**: the site shows up immediately in the quick-links area under the search box and lands in the **first position**. Manually added sites are not pushed out by history changes; adding the same bookmark again won't create a duplicate; right-click a quick link → *Delete* to remove it from the list, or *Edit* to rename / change its URL.

![Bookmark context menu: Add to Quick Links](docs/screenshots/19-add-to-quicklinks-menu.png)

![Added site in the first position](docs/screenshots/20-added-to-first.png)

### Installation (developer mode)

1. Download and unzip the latest `GitMark-Edge-v1.257.zip` from [Releases](../../releases);
2. Open `edge://extensions/` (or `chrome://extensions/`) and enable **Developer mode**;
3. Drag the unzipped folder that **directly contains** **`manifest.json`** into the page, or click *Load unpacked*;
4. Open a new tab.

### Version

**1.257**, upstream baseline v1.245. See `manifest.json`.

### Support & donation

**WeChat Official Account**

Follow my WeChat official account for open-source tools, handy software, tutorials and resource packs.

<p align="center">
  <img src="docs/support/wechat-official-account.png" width="620" alt="WeChat official account">
</p>

**Donation**

If this project has helped you, you can buy me a coffee.

<p align="center">
  <img src="docs/support/wechat-donate.png" width="300" alt="WeChat donation QR code">
</p>

Email: <sunday7@88.com>

### Credits & license

* Upstream: [Alanrk/TabMark-Bookmark-New-Tab](https://github.com/Alanrk/TabMark-Bookmark-New-Tab). This is a derivative work and keeps the original author's attribution.

* The upstream repository does not display a license file. Please confirm the upstream license terms before redistributing, and add a matching `LICENSE` here.

* New features and brand assets by [@foraye7](https://github.com/foraye7).
