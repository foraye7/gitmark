# GitMark 发布到 GitHub 全流程（新手版）

> 目标：把你本地这份 GitMark 源码上传成一个公开仓库 `foraye7/gitmark`，并把 v1.252 的安装包发布成 **Release**，让别人可以直接下载。
> 现状：**这套流程已经跑完了一遍**，仓库 https://github.com/foraye7/gitmark 、Release v1.252、附件 `GitMark-Edge-v1.252.zip` 都已上线。下面是可复用的完整步骤。
> 全程只需要 **Edge 浏览器**，会用一点点可选工具 GitHub Desktop。不需要记 git 命令。

> **本地已经准备好了**：项目已经是一个 git 仓库（3 次提交 + `v1.250`/`v1.251`/`v1.252` 三个标签），
> remote 指向 `https://github.com/foraye7/gitmark`，`.gitignore` 已排除 `dist/`、`node_modules/`、截图缓存。
> 仓库已建好并推送完成（https://github.com/foraye7/gitmark），下文步骤作为**可复用的操作手册**保留。
> 本教程既适用于"网页手动上传"，也适用于"让我直接推送"。

目录
1. [上传前准备](#一上传前准备)
2. [在网页上新建仓库](#二在网页上新建仓库)
3. [上传项目文件](#三上传项目文件)
4. [装修仓库首页](#四装修仓库首页)
5. [发布 Releases 安装包](#五发布-releases-安装包)
6. [以后怎么发新版本](#六以后怎么发新版本)
7. [常见问题](#七常见问题)
8. [本教程配图位置一览](#八本教程配图位置一览)
9. [日常维护：自己改文字、换图片](#九日常维护自己改文字换图片)

---

## 一、上传前准备

### 1. 确认要传什么、不传什么

项目根目录：`D:\WorkBuddy工作空间存储路径\spaces\2026_12_09_19-32-06\tabmark`

| 内容 | 是否上传 | 说明 |
| --- | --- | --- |
| `src/` `images/` `_locales/` `tools/` | ✅ 上传 | 扩展本体（源码 + 图标 + 9 国语言 + 打包脚本） |
| `manifest.json`、`README.md`、`安装说明-Edge.txt`、`package.json` | ✅ 上传 | 根目录必需文件 |
| `docs/screenshots/` | ✅ 上传 | 介绍用的 12 张截图，README 会直接引用 |
| `test/` | ✅ 上传（可选） | 自动化测试脚本，展示工程质量；不传也不影响安装 |
| `dist/` | ❌ 不上传 | 里面是 3.3MB 的安装包，走 **Releases** 发布，不要塞进仓库 |
| `test/shots/`、`test/.favicon-cache/` | ❌ 不上传 | 截图中间产物、图标缓存，已被 `.gitignore` 忽略 |
| `node_modules/` | ❌ 不上传 | 依赖包，别人 `npm install` 自己装 |

项目里已经有 `.gitignore`，把上面这些"不上传"的目录挡住了。当前仓库实际会推送 **144 个文件 / 9.79MB**，远低于 GitHub 限制（单文件 100MB、仓库建议 1GB 内）。

实际会被上传的目录结构（`git ls-files` 的真实结果）：

```
gitmark/
├── manifest.json              ← 扩展清单，必须在这一层
├── README.md                  ← 首页介绍（中英双语）
├── 安装说明-Edge.txt
├── package.json / package-lock.json
├── .gitignore
├── src/          27 个文件     ← 页面、脚本、样式
├── images/       72 个文件     ← 图标、壁纸、搜索引擎 logo
├── _locales/      9 个文件     ← 9 种语言包
├── tools/         2 个文件     ← 打包脚本
├── test/         12 个文件     ← 自动化测试
└── docs/         15 个文件     ← 发布教程、版本说明、12 张官方截图
```

> 注意：`dist/`（安装包）**不在**这个列表里 —— 它走第 5 节的 Releases 发布。

> 为什么要分开放？仓库里放源码（方便别人看、改、提 issue），安装包放 Releases（方便普通人下载）。这是开源项目的通行做法，也是你以后每次发版最省事的方式。

### 2. 检查 `manifest.json` 里的版本号

打开 `manifest.json`，确认这一行是：

```json
"version": "1.252",
```

后面打 Release 的标签名（tag）要和它对上，别人下载才知道是哪个版本。

### 3. 找到你的安装包

`dist\GitMark-Edge-v1.252-拖拽安装.zip`（约 3.3MB）——第 5 步发布 Release 时要上传它。

![GitMark 主界面](screenshots/01-hero.png)

*▲ 配图 1：这就是你即将发布的 GitMark。仓库首页展示的第一张图就用这张 1920×1080 的主视觉。*

---

## 二、在网页上新建仓库

1. 用 Edge 打开 <https://github.com>，确认右上角是你的头像（已登录 `foraye7`）。
2. 右上角 **`+`** → **New repository**。
3. 按下表填写：

| 字段 | 填什么 |
| --- | --- |
| **Owner** | `foraye7` |
| **Repository name** | `gitmark`（全小写，不要空格） |
| **Description** | `基于书签的新标签页扩展（Alanrk/TabMark-Bookmark-New-Tab 二创）· A bookmark-powered new tab page for Edge & Chrome` |
| **Public / Private** | 选 **Public**（想让别人看到、想当作品集就选公开） |
| **Add a README file** | **不要勾**（我们本地已经有 README，勾了会多出一个空文件） |
| **Add .gitignore / license** | 都选 **None**（`.gitignore` 我们本地已有；许可证见第七节说明） |

4. 点绿色 **Create repository**。

创建成功后，页面会显示一个"空仓库引导页"，上面有一行小字 **`uploading an existing file`**——下一步就从这里进去。

> 记下仓库地址：`https://github.com/foraye7/gitmark`

---

## 三、上传项目文件

两条路，选一条即可。

### 路线 A：网页拖拽（最快，不用装任何东西）

GitHub 网页一次拖拽建议 **不超过 100 个文件**，我们有 140 个，所以分 **两批**：

**第一批（扩展本体 + 文档）：**

1. 在仓库首页点 **`uploading an existing file`**（或 Add file → Upload files）。
2. 打开资源管理器，进入 `tabmark` 文件夹，**只选中**这几项：`_locales`、`docs`、`images`、`src`、`tools`、`manifest.json`、`README.md`、`package.json`、`package-lock.json`、`安装说明-Edge.txt`、`.gitignore`。
3. 把它们**拖进**网页中间的虚线框。等待进度条跑完（图标较多，约 1~2 分钟）。
4. 在下方 **Commit changes** 输入框写：`feat: GitMark v1.252 首个公开版本`
5. 点 **Commit changes**。

**第二批（测试脚本，可选）：**

1. 回到仓库首页 → **Add file** → **Upload files**。
2. 选中 `test` 文件夹拖进去（会自动排除已被 `.gitignore` 忽略的 `shots/`、`.favicon-cache/`）。
3. Commit 信息写：`test: 补充自动化测试`
4. 点 **Commit changes**。

> ⚠️ 拖拽时一定要**拖文件夹本身**，不要只拖文件夹里的文件，否则 GitHub 会把所有文件平铺到根目录，扩展就装不上了。

### 路线 B：GitHub Desktop（更稳，以后更新也方便）

1. 打开 <https://desktop.github.com/> 下载安装 GitHub Desktop，用 Edge 里同一个账号登录（Sign in with browser）。
2. 菜单 **File → Add local repository**，选择 `tabmark` 文件夹。
3. 若提示这不是仓库，点 **create a repository**，它会自动读取 `.gitignore` 并忽略 `dist/` 等目录。
4. 左侧 **Summary** 填 `feat: GitMark v1.252 首个公开版本`，点 **Commit to main**。
5. 点上方 **Publish repository**，**取消勾选** "Keep this code private"，仓库名填 `gitmark` → 发布。

> 以后每次改完代码，Desktop 里会自动列出改动文件，写一句说明 → Commit → **Push origin**，比网页拖拽快得多。

### 路线 C：一条命令推送（当前项目的状态，最省事）

因为本地已经是完整的 git 仓库，建好空仓库后只需两条命令（也可以直接让我执行）：

```bash
git push -u origin main     # 推送代码（144 个文件）
git push origin v1.252      # 推送版本标签，Release 里就能直接选到这个 tag
```

推送时 Edge 会弹一次 GitHub 授权页（Git Credential Manager），点 **Authorize** / 允许即可，之后本机就记住凭据了。

> 注意：仓库一定要先建好（哪怕是个空仓库），`git push` 才会成功；仓库不存在时 GitHub 会返回 404。

---

## 四、装修仓库首页

上传完成后，仓库首页会自动渲染你写好的 `README.md`（中英双语 + 截图）。再补三处门面：

1. **About 区域**（首页右侧齿轮 ⚙）
   - Description：`基于书签的新标签页扩展 · TabMark 二次开发`
   - Website：可留空，或填你的说明文档链接
   - **Topics** 依次添加：`browser-extension`、`new-tab-page`、`bookmarks`、`edge-extension`、`chrome-extension`、`manifest-v3`、`javascript`
2. **Social preview**（同一齿轮面板里的 `Social preview`）
   - 上传 `docs/screenshots/01-hero.png`。GitHub 会裁成 1280×640 的分享卡，别人在微信/推特发链接时显示的就是这张图。
3. **确认图片能显示**：打开首页往下拉，看 README 里的截图是否正常渲染。若显示成破图，多半是路径写错——README 里必须用相对路径 `docs/screenshots/01-hero.png`。

![侧栏书签搜索](screenshots/02-sidebar-search.png)

*▲ 配图 2：README「界面预览」里的第二张图，用来说明侧栏书签搜索——按标题、网址、文件夹路径实时匹配，结果按文件夹分组。*

![空白处右键新建书签](screenshots/04-new-bookmark-menu.png)

*▲ 配图 3：README「我在上游基础上新增的功能」表格的配图，重点展示你新增的「新建书签」入口（上游只有"新建文件夹"）。*

---

## 五、发布 Releases 安装包

这一步就是"发布版本"，别人从这里下载能直接用的 zip。

1. 进入仓库页面，右侧栏点 **Releases**（或直接访问 `https://github.com/foraye7/gitmark/releases`）。
2. 点绿色按钮 **Draft a new release**。
3. 按下面填写：

| 字段 | 填什么 |
| --- | --- |
| **Choose a tag** | 输入 `v1.252`，然后点下方弹出的 **Create new tag: v1.252 on publish** |
| **Target** | `main`（默认就是） |
| **Release title** | `GitMark v1.252` |
| **Describe this release** | 见下方模板 |
| **Attach binaries** | 拖入 `dist\GitMark-Edge-v1.252-拖拽安装.zip`（建议先改名为纯英文 `GitMark-Edge-v1.252.zip`，原因见下方提示） |
| **Set as the latest release** | ✅ 勾上 |
| **Pre-release** | 不勾 |

> **⚠️ 文件名小坑**：GitHub 会丢弃附件名里的中文，`GitMark-Edge-v1.252-拖拽安装.zip` 上传后会变成
> `GitMark-Edge-v1.252-.zip`（中间硬生生少了一段，很难看）。上传前把文件名改成纯英文
> `GitMark-Edge-v1.252.zip` 再拖进去，就没有这个问题。本仓库 v1.252 的附件已经按这个规则处理。

4. 点 **Publish release**。

**Describe this release 可以直接复制这段（内容也存成了 `docs/release-notes-v1.252.md`，打开复制即可）：**

```markdown
GitMark v1.252

## 本次变更
- 关于页重写简介：GitMark是基于 Alanrk/TabMark-Bookmark-New-Tab 二创的一个简洁、高效的书签管理扩展，帮助您更好地组织和访问您的网络收藏。
- 关于页简介下方新增「项目地址：https://github.com/foraye7/gitmark」，点击直接跳转到项目主页
- 9 种语言包同步更新该简介与「项目地址」标签

## 沿用 v1.251 的功能
- 空白处右键「新建书签」，自动补全 https:// 并校验网址
- 外观设置可删除已上传的本地壁纸
- GitMark 品牌与橙红主题色 #f2542d，关于页显示当前版本号
- 侧栏书签搜索：标题 / 网址 / 文件夹路径模糊匹配

## 安装
下载下方 `GitMark-Edge-v1.252-拖拽安装.zip` → 解压 → 打开 `edge://extensions/` → 开启开发人员模式 → 把解压出的文件夹拖进页面。
```

发布成功后，Releases 页面会出现：

- 标题 `GitMark v1.252` + 标签 `v1.252`
- 下面有 **Assets** 区，里面就是你的 zip（带下载次数统计）
- README 里的 `[Releases](../../releases)` 链接现在能点进去了

![设置 · 关于（显示版本号）](screenshots/09-settings-about.png)

*▲ 配图 4：Release 说明里建议配这张「关于」页截图——它显示的版本号 1.252 和 Release 的 tag 一致，用户下载后可以自己核对装的是不是这个版本。*

> 小技巧：Release 附件支持**后续追加**。以后新版发布时，如果 旧版的包要修，直接在旧 Release 点 **Edit** 补传即可，不用重发版本。

---

## 六、以后怎么发新版本

假设你改完代码，版本升到 `1.253`：

1. 改 `manifest.json` 的 `"version": "1.253"`；
2. 重新打包：`python tools\package-edge.py`（会在 `dist\` 下生成 `GitMark-Edge-v1.253\` 和对应 zip，**旧版本不会被删**）；
3. 更新 `README.md` 里的版本号与截图（如果界面有变化）；
4. 提交代码：桌面版 → Commit → Push；或网页拖拽改动的文件；
5. **新建一个 Release**：tag 填 `v1.253`，上传新的 zip，说明写清这版改了什么。

> 也可以一条命令搞定（仓库里带了脚本，会读 `manifest.json` 的版本号、`docs/release-notes-v<版本>.md` 的说明、`dist/` 里的 zip）：
> ```bash
> python tools/package-edge.py       # 打包
> node   tools/create-release.mjs    # 建 Release + 上传附件
> ```
> 脚本会把附件名转成纯英文（`GitMark-Edge-v1.253.zip`），避免中文被 GitHub 丢弃。

> 你的规则是"新版本新建、不删旧版本"，这套流程天然满足：本地 `dist\` 保留所有历史包，GitHub 上每个 Release 也各自留档，用户想回退随时能下到旧版。

---

## 七、常见问题

**Q1：拖拽上传时报 "Yowza, that's a big file" / 卡住不动？**
网页上传单文件上限 25MB，单次建议 ≤100 个文件。我们的最大文件是 0.8MB 的截图，分两批拖就没事。真遇到大批量，改用 GitHub Desktop。

**Q2：装扩展时报 "Manifest file is missing or unreadable"？**
上传时目录层级被拍平了。正确结构是仓库根目录下**直接**有 `manifest.json`；如果它跑到了 `tabmark/manifest.json`，说明拖错了文件夹层级。

**Q3：README 里的截图不显示？**
路径必须相对于 README 所在位置：`docs/screenshots/01-hero.png`。文件名区分大小写，`01-Hero.png` 会 404。

**Q4：要不要把 `dist/` 的 zip 也提交进仓库？**
不建议。3.3MB 的二进制会一直留在 git 历史里，越攒越大。用 Releases 托管安装包，仓库只留源码。

**Q5：许可证（LICENSE）怎么办？**
上游仓库页面没有标注许可证文件。公开分发前请先确认上游的许可条款：如果上游是 MIT，就在本仓库加一个 MIT `LICENSE` 并保留 Alanrk 的版权行；如果上游没有许可证，严格来说默认保留所有权利，需要联系原作者确认后再分发。README 里已经写明"本项目为二次开发、保留原作者署名"。

**Q6：二次开发会不会被认为抄袭？**
不会，前提是写清楚来源。本项目的 README 开头就标注了「基于 Alanrk/TabMark-Bookmark-New-Tab 二次开发」，并把二创的 3 个新功能单独列成表（侧栏书签搜索 / 空白处右键新建书签 / 本地壁纸可删除）。这既是诚实，也是你作品的价值所在。

**Q7：想改成自己的仓库名/作者名？**
`README.md` 里的 `@foraye7`、`foraye7/gitmark` 是占位，替换成你的即可；`manifest.json` 的 `name` 也可以再改。

---

## 八、本教程配图位置一览

| 位置 | 图片 | 说明文字（可直接用） |
| --- | --- | --- |
| 第一节 准备 | `docs/screenshots/01-hero.png` | GitMark 主界面：打开新标签页就是你选定的书签文件夹 |
| 第四节 装修仓库 | `docs/screenshots/02-sidebar-search.png` | 侧栏书签搜索：按标题 / 网址 / 文件夹路径实时匹配，结果分组 |
| 第四节 装修仓库 | `docs/screenshots/04-new-bookmark-menu.png` | 空白处右键即可新建书签或书签文件夹（GitMark 新增） |
| 第五节 Releases | `docs/screenshots/09-settings-about.png` | 关于页显示当前版本号，与 Release 标签一一对应 |
| Release 说明（可选） | `docs/screenshots/05-new-bookmark-dialog.png` | 新建书签弹窗：填标题和网址，自动补全 https:// |
| Release 说明（可选） | `docs/screenshots/07-move-to-folder.png` | 跨文件夹移动：可搜索的文件夹树 |
| Release 说明（可选） | `docs/screenshots/08-settings-appearance.png` | 外观设置：本地壁纸可删除 |

> 其他可用图：`03-sidebar-search-empty.png`（搜索空状态）、`06-bookmark-context-menu.png`（书签右键菜单）、`10-settings-donate.png`（赞赏页）、`hero-alt-light.png` / `hero-alt-sunset.png`（两个备用主视觉）。

---

## 九、日常维护：自己改文字、换图片

### 1. 改 README 里的文字（纯网页操作，30 秒）

1. 打开 <https://github.com/foraye7/gitmark>
2. 页面下半部分的 README 区域，右上角有一个 **铅笔图标 ✏️**，点它进入编辑
3. 直接改文字 → 右上角 **Commit changes…** → 弹窗里写一句说明（例如 `docs: 更新赞助说明`）→ **Commit changes**
4. 刷新页面就能看到效果

> 中文版和英文版都在同一个 `README.md` 里，改的时候注意别只改一半。

### 2. 换二维码图片（同名覆盖最省事）

**推荐做法：文件名保持不变，直接覆盖**

1. 仓库首页 → **Add file** → **Upload files**
2. 把新图**命名为和原来一样**（`wechat-official-account.png` / `wechat-donate.png`），拖进 `docs/support/` 目录
3. GitHub 会提示同名文件将被替换 → **Commit changes**

因为 README 里写的是固定路径 `docs/support/wechat-official-account.png`，只要文件名不变，换图后立即生效，**不用改 README 一个字**。

**用新文件名的话**，上传后还要改 README 里这一行：

```html
<img src="docs/support/wechat-official-account.png" width="620" alt="微信公众号：牛马工具社">
```

把 `src="..."` 换成新文件名即可（路径是**相对仓库根目录**，区分大小写，`Wechat.png` 和 `wechat.png` 是两个文件）。

### 3. 图片规格建议

| 用途 | 建议宽度 | 建议大小 | 说明 |
| --- | --- | --- | --- |
| 公众号横幅 | 620~1280 px | < 300 KB | 长条形，太大会拖慢 README 加载 |
| 赞赏码 / 二维码 | 300~600 px | < 200 KB | **不要过度压缩**，二维码糊了扫不出来 |
| 截图 | 1200~1920 px | < 800 KB | 用 PNG；JPEG 会让界面文字发虚 |

### 4. 两个「wechat-donate.png」别搞混

| 路径 | 作用 | 改了之后要做什么 |
| --- | --- | --- |
| `docs/support/wechat-donate.png` | **只影响 GitHub README** 里显示的赞赏码 | 直接提交即可生效 |
| `images/wechat-donate.png` | **影响扩展「设置 → 赞赏」页面**里显示的赞赏码 | 要重新打包 + 发新版本，用户更新扩展后才看得到 |

### 5. 本地改完再推上去（适合一次改多处）

```bash
# 改完文件后
git add -A
git commit -m "docs: 更新支持与赞赏"
git push
```

或者用 GitHub Desktop：改文件 → 左侧看到变更 → 写说明 → **Commit** → **Push origin**。

### 6. 改了东西要不要升版本号？

| 改了什么 | 要不要升版本 / 重新打包 |
| --- | --- |
| README、教程、截图（`docs/` 下的一切） | ❌ 不用。直接 commit + push 就行 |
| 扩展的界面、功能、图标（`src/`、`images/`、`_locales/`、`manifest.json`） | ✅ 要。改 `manifest.json` 的 `version` → `python tools/package-edge.py` → 发新 Release |

> 判断口诀：**只改"看的说明"就不用动版本；改了"装的东西"就必须升版本并重新打包。**
