// GitMark 官方介绍截图（真实渲染 + 演示书签数据 + 真实站点图标）
// 输出到 test/shots/official/
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = Number(process.env.TM_PORT || 9436);
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-official-'));
const outDir = path.resolve(import.meta.dirname, 'shots', 'official');
const favCache = path.resolve(import.meta.dirname, '.favicon-cache');
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(favCache, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SCALE = 1.5;   // 1280x720 * 1.5 = 1920x1080
const VW = 1280;
const VH = 720;

// ---------------------------------------------------------------- 演示数据
const DEMO = [
  {
    title: '开发文档',
    items: [
      ['GitHub', 'https://github.com/'],
      ['MDN Web Docs', 'https://developer.mozilla.org/'],
      ['React 官方文档', 'https://react.dev/'],
      ['Vue 3 文档', 'https://cn.vuejs.org/'],
      ['Vite 构建工具', 'https://vitejs.dev/'],
      ['Tailwind CSS', 'https://tailwindcss.com/'],
      ['TypeScript 手册', 'https://www.typescriptlang.org/docs/'],
      ['Node.js API', 'https://nodejs.org/api/'],
      ['Git 官方文档', 'https://git-scm.com/doc'],
      ['Vercel 部署', 'https://vercel.com/'],
      ['Next.js 文档', 'https://nextjs.org/docs'],
      ['Svelte 文档', 'https://svelte.dev/docs'],
    ]
  },
  {
    title: '设计资源',
    items: [
      ['Figma', 'https://www.figma.com/'],
      ['Dribbble', 'https://dribbble.com/'],
      ['Behance', 'https://www.behance.net/'],
      ['Iconify 图标集', 'https://icon-sets.iconify.design/'],
      ['Google Fonts', 'https://fonts.google.com/'],
      ['Unsplash 图库', 'https://unsplash.com/']
    ]
  },
  {
    title: 'AI 工具',
    items: [
      ['ChatGPT', 'https://chatgpt.com/'],
      ['Claude', 'https://claude.ai/'],
      ['DeepSeek', 'https://chat.deepseek.com/'],
      ['Kimi', 'https://kimi.moonshot.cn/']
    ]
  },
  {
    title: '效率与资讯',
    items: [
      ['Notion', 'https://www.notion.so/'],
      ['少数派', 'https://sspai.com/'],
      ['掘金', 'https://juejin.cn/'],
      ['知乎', 'https://www.zhihu.com/'],
      ['哔哩哔哩', 'https://www.bilibili.com/']
    ]
  }
];

const hostOf = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
};
const allHosts = [...new Set(DEMO.flatMap((f) => f.items.map(([, u]) => hostOf(u))))].filter(Boolean);

// ------------------------------------------------- 真实站点图标（带本地缓存）
async function fetchFavicon(host) {
  const file = path.join(favCache, `${host}.bin`);
  const meta = path.join(favCache, `${host}.type`);
  if (fs.existsSync(file) && fs.existsSync(meta)) {
    return `data:${fs.readFileSync(meta, 'utf8').trim()};base64,${fs.readFileSync(file).toString('base64')}`;
  }
  const candidates = [
    `https://favicon.im/${host}?larger=true`,
    `https://${host}/favicon.ico`,
    `https://favicon.im/${host}`
  ];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(9000), redirect: 'follow' });
      if (!res.ok) continue;
      const type = (res.headers.get('content-type') || '').split(';')[0].trim();
      if (!/^image\//.test(type)) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 200) continue;
      fs.writeFileSync(file, buf);
      fs.writeFileSync(meta, type);
      return `data:${type};base64,${buf.toString('base64')}`;
    } catch { /* 继续尝试下一个源 */ }
  }
  return null;
}

const favicons = {};
await Promise.all(allHosts.map(async (h) => {
  const d = await fetchFavicon(h);
  if (d) favicons[h] = d;
}));
console.log(`图标就绪 ${Object.keys(favicons).length}/${allHosts.length}`);

// ---------------------------------------------------------------- 启动浏览器
const edge = spawn(edgePath, [
  '--headless=new', `--window-size=${VW},${VH}`, '--hide-scrollbars', '--disable-gpu', '--no-first-run',
  '--no-default-browser-check', '--disable-features=msEdgeSyncConfirmationDialog',
  // 截图专用配置：禁止账户同步，避免拉到真实书签、也避免任何写操作影响账号数据
  '--disable-sync', '--no-service-autorun', '--disable-background-networking',
  `--user-data-dir=${profileDir}`, `--load-extension=${extensionPath}`,
  `--disable-extensions-except=${extensionPath}`, `--remote-debugging-port=${port}`, 'about:blank'
], { stdio: 'ignore' });

let ws; let seq = 0; const pend = new Map();
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++seq; pend.set(id, resolve); ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 600));
  return res.result?.result?.value;
};
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(r.result.data, 'base64'));
  console.log('saved', name);
};

try {
  let extId = null;
  for (let i = 0; i < 24 && !extId; i++) {
    await sleep(500);
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    for (const t of list) {
      const m = (t.faviconUrl || '').match(/^chrome-extension:\/\/([a-p]{32})\//)
        || (t.url || '').match(/^chrome-extension:\/\/([a-p]{32})\/src\/background\.js/);
      if (m) { extId = m[1]; break; }
    }
  }
  if (!extId) throw new Error('未能获取扩展 ID');
  let target = null;
  for (let i = 0; i < 24 && !target; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    target = list.find((t) => t.type === 'page' && (t.url === 'edge://newtab/' || t.url === 'about:blank'));
    if (!target) await sleep(500);
  }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: VW, height: VH, deviceScaleFactor: SCALE, mobile: false
  });
  await send('Page.navigate', { url: `chrome-extension://${extId}/src/index.html` });
  await sleep(3200);

  // ------------------------------------------------------------ 播种演示书签
  // 安全约束：只允许在「全新空配置」里写入演示数据；一旦发现已有真实书签就中止，
  // 绝不对用户数据做任何删除操作。
  const seed = await evaluate(`(async () => {
    const demo = ${JSON.stringify(DEMO)};
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    // 书签栏根节点固定为 '1'，全新配置下应为空；等 API 就绪
    let existing = null;
    for (let i = 0; i < 20; i++) {
      existing = await chrome.bookmarks.getChildren('1').catch(() => null);
      if (existing) break;
      await sleep(400);
    }
    if (!existing) throw new Error('书签 API 未就绪');
    if (existing.length) {
      throw new Error('配置目录非空（含 ' + existing.length + ' 项已存在书签），已中止写入，不做任何删除');
    }
    const out = [];
    for (const folder of demo) {
      const nf = await chrome.bookmarks.create({ parentId: '1', title: folder.title });
      out.push({ title: folder.title, id: nf.id });
      for (const [title, url] of folder.items) {
        await chrome.bookmarks.create({ parentId: nf.id, title, url });
      }
    }
    // 根目录下留几条「未分类」书签，用于演示未分类归档
    for (const [title, url] of [['GitHub Trending', 'https://github.com/trending'], ['掘金社区', 'https://juejin.cn/'], ['V2EX', 'https://www.v2ex.com/']]) {
      await chrome.bookmarks.create({ parentId: '1', title, url });
    }
    return out;
  })()`);
  console.log('书签目录:', JSON.stringify(seed));

  await send('Page.reload');
  await sleep(3200);

  // ------------------------------------- 页面内注入真实图标 + 通用准备函数
  const installHelpers = () => evaluate(`(() => {
    const MAP = ${JSON.stringify(favicons)};
    window.__tmFav = function () {
      document.querySelectorAll('.bookmark-card').forEach((card) => {
        const img = card.querySelector('img');
        if (!img || img.dataset.tmFav) return;
        let host = '';
        try { host = new URL(card.getAttribute('href')).hostname.replace(/^www\\./, ''); } catch (e) {}
        const data = MAP[host];
        if (!data) return;
        img.dataset.tmFav = '1';
        img.onload = null;
        img.onerror = null;
        img.style.objectFit = 'contain';
        img.src = data;
      });
    };
    window.__tmPrepare = function () {
      const c = document.getElementById('sidebar-container');
      c.classList.remove('collapsed');
      const a = c.querySelector('aside');
      if (a) { a.classList.remove('collapsed'); a.style.display = ''; }
      const tip = document.querySelector('.settings-update-tip');
      if (tip) tip.style.display = 'none';
      const toast = document.querySelector('#tm-toast, .tm-toast');
      if (toast) toast.style.display = 'none';
      window.__tmFav();
    };
    return true;
  })()`);
  await installHelpers();

  // 点击侧栏某个文件夹（按名称）
  const openFolder = async (title) => {
    const ok = await evaluate(`(async () => {
      window.__tmPrepare();
      const tab = [...document.querySelectorAll('#categories-list li')]
        .find(t => (t.dataset.title || '').trim() === ${JSON.stringify(title)});
      if (!tab) return false;
      tab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await new Promise(r => setTimeout(r, 900));
      window.__tmFav();
      return true;
    })()`);
    if (!ok) console.warn('未找到侧栏文件夹:', title);
    await sleep(500);
    await evaluate('window.__tmFav(); true');
    await sleep(250);
  };

  // ---------------------- 未分类书签（根目录）右键「移动到指定文件夹」
  await evaluate(`(async () => {
    window.__tmPrepare();
    const rootTab = [...document.querySelectorAll('#categories-list li')]
      .find(li => (li.dataset.title || '').trim() === '收藏夹栏');
    if (rootTab) {
      rootTab.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      // 点击会折叠子列表，这里强制展开，保持侧栏文件夹树可见
      const sub = rootTab.nextElementSibling;
      if (sub && sub.tagName === 'UL') sub.style.display = 'block';
    } else if (typeof updateBookmarksDisplay === 'function') {
      updateBookmarksDisplay('1');
    }
    await new Promise(r => setTimeout(r, 900));
    window.__tmFav();
    return true;
  })()`);
  await sleep(500);
  await evaluate(`(async () => {
    const card = [...document.querySelectorAll('.bookmark-card')]
      .find(c => (c.dataset.title || '') === '掘金社区');
    if (!card) return false;
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + r.width * 0.55), clientY: Math.round(r.top + r.height * 0.7) }));
    await new Promise(x => setTimeout(x, 450));
    return true;
  })()`);
  await shot('11-unclassified-move-menu.png');

  // 关闭菜单，回到文件夹视图再拍主视觉
  await evaluate(`(() => {
    document.querySelectorAll('.custom-context-menu').forEach(m => { m.style.display = 'none'; });
    return true;
  })()`);
  await sleep(200);

  // -------------------------------------------------------------- 1) 主视觉
  const heroVariants = [
    { file: 'hero-a-clean.png', wallpaper: null },
    { file: 'hero-b-sunset.png', wallpaper: 7 },
    { file: 'hero-c-cream.png', wallpaper: 10 }
  ];
  for (const v of heroVariants) {
    if (v.wallpaper) {
      await evaluate(`(() => {
        localStorage.setItem('originalWallpaper', '../images/wallpapers/wallpaper-${v.wallpaper}.jpg');
        localStorage.removeItem('useDefaultBackground');
        return true;
      })()`);
      await send('Page.reload');
      await sleep(3200);
      await installHelpers();
    } else {
      await evaluate(`(() => {
        localStorage.removeItem('originalWallpaper');
        localStorage.setItem('useDefaultBackground', 'true');
        localStorage.setItem('selectedBackground', 'gradient-background-7');
        return true;
      })()`);
      await send('Page.reload');
      await sleep(3200);
      await installHelpers();
    }
    await openFolder('开发文档');
    await sleep(600);
    await evaluate('window.__tmFav(); true');
    await sleep(350);
    await shot(v.file);
  }

  // -------------------------------------------------- 2) 侧栏书签搜索（结果）
  await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = '设计';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 800));
    window.__tmFav();
    return true;
  })()`);
  await shot('02-search.png');

  // 搜索空状态
  await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = '不存在的书签xyz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 700));
    return true;
  })()`);
  await shot('03-search-empty.png');

  // 清空搜索，回到文件夹视图
  await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 700));
    return true;
  })()`);

  // ------------------------------------------- 3) 空白处右键：新建书签菜单
  await evaluate(`(async () => {
    window.__tmPrepare();
    // 该张图临时隐藏底部年进度条，让右键菜单落在干净的空白区
    const yp = document.getElementById('year-progress');
    if (yp) yp.style.visibility = 'hidden';
    // 点击书签面板内的空白留白区（卡片下方），避免遮挡卡片与底部进度条
    const cont = document.querySelector('.bookmarks-container');
    const cards = [...cont.querySelectorAll('.card')];
    const maxBottom = Math.max(...cards.map(c => c.getBoundingClientRect().bottom));
    const r = cont.getBoundingClientRect();
    const x = Math.round(r.left + 40);
    const y = Math.round(Math.min(maxBottom + 34, r.bottom - 6));
    cont.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
    await new Promise(x => setTimeout(x, 400));
    return true;
  })()`);
  await shot('04-empty-menu.png');

  // --------------------------------------------- 4) 新建书签弹窗（已填写）
  await evaluate(`(async () => {
    const menu = document.querySelector('.tm-empty-space-menu');
    const item = [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.trim().startsWith('新建书签') && !i.textContent.includes('文件夹'));
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 500));
    document.getElementById('tm-new-bookmark-title').value = 'GitMark 使用文档';
    document.getElementById('tm-new-bookmark-url').value = 'https://github.com/gitmark/gitmark';
    return true;
  })()`);
  await shot('05-new-bookmark.png');

  // ------------------------------- 4.5) 书签右键菜单：跨文件夹移动
  await evaluate(`(async () => {
    const dlg = document.getElementById('tm-new-bookmark-dialog');
    if (dlg) dlg.style.display = 'none';
    const card = [...document.querySelectorAll('.bookmark-card')].find(c => (c.dataset.title || '') === 'GitHub');
    if (!card) return false;
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + r.width * 0.62), clientY: Math.round(r.top + r.height * 0.7) }));
    await new Promise(x => setTimeout(x, 450));
    return true;
  })()`);
  await shot('06-move-menu.png');

  // 文件夹选择器（可搜索的文件夹树）
  await evaluate(`(async () => {
    const menus = [...document.querySelectorAll('.custom-context-menu')]
      .filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const item = menu && [...menu.querySelectorAll('.custom-context-menu-item')]
      .find(i => i.textContent.includes('移动到指定文件夹'));
    if (!item) return { ok: false, menus: menus.length };
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 700));
    return { ok: true };
  })()`);
  await sleep(400);
  await shot('07-move-picker.png');

  // ------------------------------------ 5) 设置-外观（含本地壁纸删除按钮）
  const uploadBytes = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'images', 'wallpapers', 'wallpaper-2.jpg'));
  const uploadDataUrl = `data:image/jpeg;base64,${uploadBytes.toString('base64')}`;
  await evaluate(`(async () => {
    const dlg = document.getElementById('tm-new-bookmark-dialog');
    if (dlg) dlg.style.display = 'none';
    localStorage.setItem('userWallpapers', JSON.stringify([
      { url: ${JSON.stringify(uploadDataUrl)}, title: '我的壁纸', timestamp: Date.now() }
    ]));
    return true;
  })()`);
  await send('Page.reload');
  await sleep(3400);
  await installHelpers();
  const appearanceReady = await evaluate(`(async () => {
    window.__tmPrepare();
    document.querySelector('.settings-icon a').click();
    await new Promise(x => setTimeout(x, 800));
    document.querySelector('[data-tab="appearance"]').click();
    await new Promise(x => setTimeout(x, 800));
    const tile = [...document.querySelectorAll('.wallpaper-option')].find(o => o.querySelector('.uploaded-wallpaper-badge'));
    if (!tile) return { ok: false, reason: '未找到本地壁纸卡片' };
    const btn = tile.querySelector('.uploaded-wallpaper-delete');
    if (btn) {
      btn.style.opacity = '1';
      btn.style.display = 'inline-flex';
    }
    tile.scrollIntoView({ block: 'center' });
    const cs = getComputedStyle(tile);
    return { ok: true, hasButton: !!btn, total: document.querySelectorAll('.wallpaper-option').length,
      bg: (tile.style.backgroundImage || '').slice(0, 48),
      bgLen: (tile.style.backgroundImage || '').length,
      filter: cs.filter, opacity: cs.opacity,
      rect: JSON.stringify(tile.getBoundingClientRect()) };
  })()`);
  console.log('外观页:', JSON.stringify(appearanceReady));
  await sleep(600);
  await shot('08-appearance.png');

  // ----------------------------------------------------------- 6) 关于页
  await evaluate(`(async () => {
    document.querySelector('[data-tab="about"]').click();
    await new Promise(x => setTimeout(x, 500));
    return true;
  })()`);
  await shot('09-about.png');

  // ----------------------------------------------------------- 7) 赞赏页
  await evaluate(`(async () => {
    document.querySelector('[data-tab="donate"]').click();
    await new Promise(x => setTimeout(x, 500));
    return true;
  })()`);
  await shot('10-donate.png');

  // 主视觉定稿：奶油色壁纸版（另两个变体作为备选保留）
  fs.copyFileSync(path.join(outDir, 'hero-c-cream.png'), path.join(outDir, '01-hero.png'));

  console.log('done ->', outDir);
} catch (e) {
  console.error('截图失败:', e.message);
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(300);
  process.exit(0);
}
