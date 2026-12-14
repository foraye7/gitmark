// v1.255/v1.256 新增 4 项功能的 README 配图（真实渲染 1280x720@1.5）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9441;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-feat-'));
const outDir = path.resolve(import.meta.dirname, 'shots', 'features');
const favCache = path.resolve(import.meta.dirname, '.favicon-cache');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(edgePath, [
  '--headless=new', '--window-size=1280,720', '--disable-gpu', '--no-first-run',
  '--no-default-browser-check', '--disable-features=msEdgeSyncConfirmationDialog',
  `--user-data-dir=${profileDir}`, `--load-extension=${extensionPath}`,
  `--disable-extensions-except=${extensionPath}`, `--remote-debugging-port=${port}`, 'about:blank'
], { stdio: 'ignore' });

let ws; let seq = 0; const pend = new Map();
const send = (m, p = {}) => new Promise((res) => { const id = ++seq; pend.set(id, res); ws.send(JSON.stringify({ id, method: m, params: p })); });
const evaluate = async (expr) => {
  const r = await Promise.race([
    send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('evaluate 超时: ' + expr.slice(0, 60))), 25000))
  ]);
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
};
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(r.result.data, 'base64'));
  console.log('saved', name);
};

const DEMO = [
  { title: '开发文档', items: [['GitHub', 'https://github.com/'], ['MDN Web Docs', 'https://developer.mozilla.org/'],
    ['Vue 3 文档', 'https://cn.vuejs.org/'], ['Vite', 'https://vitejs.dev/']] },
  { title: '设计资源', items: [['Figma', 'https://www.figma.com/'], ['Unsplash', 'https://unsplash.com/']] },
  { title: 'AI 工具', items: [['DeepSeek', 'https://chat.deepseek.com/']] },
];
const HISTORY = ['github.com', 'www.figma.com', 'juejin.cn', 'sspai.com', 'www.zhihu.com', 'www.notion.so',
  'developer.mozilla.org', 'cn.vuejs.org', 'vitejs.dev', 'tailwindcss.com', 'unsplash.com', 'www.bilibili.com',
  'www.douban.com'];
const NAMES = { 'github.com': 'GitHub', 'figma.com': 'Figma', 'juejin.cn': '掘金', 'sspai.com': '少数派',
  'zhihu.com': '知乎', 'notion.so': 'Notion', 'developer.mozilla.org': 'MDN', 'cn.vuejs.org': 'Vue 3',
  'vitejs.dev': 'Vite', 'tailwindcss.com': 'Tailwind', 'unsplash.com': 'Unsplash', 'bilibili.com': '哔哩哔哩',
  'douban.com': '豆瓣' };

try {
  let extId = null;
  for (let i = 0; i < 24 && !extId; i++) {
    await sleep(500);
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    for (const t of list) {
      const m = (t.faviconUrl || '').match(/^chrome-extension:\/\/([a-p]{32})\//);
      if (m) { extId = m[1]; break; }
    }
  }
  if (!extId) throw new Error('未取到扩展 id');
  const l0 = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  ws = new WebSocket(l0.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.navigate', { url: `chrome-extension://${extId}/src/index.html` });
  await sleep(3200);

  const seed = await evaluate(`(async () => {
    const existing = await chrome.bookmarks.getChildren('1');
    if (existing.length) throw new Error('配置目录非空，已中止');
    const out = [];
    for (const folder of ${JSON.stringify(DEMO)}) {
      const nf = await chrome.bookmarks.create({ parentId: '1', title: folder.title });
      out.push({ title: folder.title, id: nf.id });
      for (const [title, url] of folder.items) {
        await chrome.bookmarks.create({ parentId: nf.id, title, url });
      }
    }
    await chrome.bookmarks.create({ parentId: '1', title: '掘金社区', url: 'https://juejin.cn/' });
    await chrome.bookmarks.create({ parentId: '1', title: '少数派', url: 'https://sspai.com/' });
    for (const h of ${JSON.stringify(HISTORY)}) await chrome.history.addUrl({ url: 'https://' + h + '/' });
    return out;
  })()`);
  console.log('演示数据:', JSON.stringify(seed));

  await evaluate(`(async () => {
    const payload = {
      showCurrentTime: true, timeFormat24: true, showMonthDay: true, showWeekday: true, showLunarDate: true,
      quickLinksLayout: '2x10',
      folderTintEnabled: true,
      folderDisplayColors: { ${JSON.stringify(seed[0].id)}: '#f2542d', ${JSON.stringify(seed[1].id)}: '#4f46e5' }
    };
    for (let i = 0; i < 6; i++) {
      await new Promise(r => chrome.storage.sync.set(payload, r));
      await new Promise(r => setTimeout(r, 300));
      const got = await chrome.storage.sync.get(['quickLinksLayout', 'folderDisplayColors']);
      if (got.quickLinksLayout === '2x10' && Object.keys(got.folderDisplayColors || {}).length === 2) break;
    }
    return true;
  })()`);
  await send('Page.reload');
  await sleep(3400);

  // 图标 + 站名 + 页面准备
  const favicons = {};
  if (fs.existsSync(favCache)) {
    for (const f of fs.readdirSync(favCache)) {
      if (!f.endsWith('.bin')) continue;
      const host = f.replace(/\.bin$/, '');
      const typePath = path.join(favCache, host + '.type');
      const type = fs.existsSync(typePath) ? fs.readFileSync(typePath, 'utf8').trim() : 'image/png';
      favicons[host] = `data:${type};base64,${fs.readFileSync(path.join(favCache, f)).toString('base64')}`;
    }
  }
  await evaluate(`(() => {
    const FAV = ${JSON.stringify(favicons)};
    const NAMES = ${JSON.stringify(NAMES)};
    window.__tmFav = function () {
      document.querySelectorAll('.bookmark-card').forEach((card) => {
        const img = card.querySelector('img');
        if (!img) return;
        let host = '';
        try { host = new URL(card.getAttribute('href')).hostname.replace(/^www\\./, ''); } catch (e) {}
        const data = FAV[host];
        if (!data) return;
        img.onload = null; img.onerror = null;
        img.style.objectFit = 'contain';
        img.src = data;
      });
      document.querySelectorAll('.quick-link-item-container').forEach((item) => {
        let host = '';
        try { host = new URL(item.dataset.url).hostname.replace(/^www\\./, ''); } catch (e) {}
        const label = item.querySelector(':scope > span');
        if (label && NAMES[host]) label.textContent = NAMES[host];
        const img = item.querySelector('img.tm-quick-favicon');
        const letter = item.querySelector('.tm-letter-favicon');
        const src = FAV[host] || FAV['www.' + host];
        if (img && src) { img.style.display = ''; if (letter) letter.hidden = true; img.src = src; }
      });
    };
    window.__tmPrepare = function () {
      const c = document.getElementById('sidebar-container');
      if (c) {
        c.classList.remove('collapsed');
        const a = c.querySelector('aside');
        if (a) { a.classList.remove('collapsed'); a.style.display = ''; }
      }
      const tip = document.querySelector('.settings-update-tip');
      if (tip) tip.style.display = 'none';
      const toast = document.querySelector('#tm-toast, .tm-toast');
      if (toast) toast.style.display = 'none';
      window.__tmFav();
    };
    return true;
  })()`);
  await evaluate('window.__tmPrepare(); true');
  await sleep(1200);
  await evaluate('window.__tmFav(); true');
  await sleep(600);

  // 1) 主界面：时钟 + 两排推荐 + 已填充文件夹
  await shot('01-main.png');

  // 2) 文件夹右键 -> 标注填充色（浮层）
  await evaluate(`(async () => {
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-folder')].find(c => c.dataset.title === 'AI 工具');
    if (!card) return false;
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 30), clientY: Math.round(r.top + 14) }));
    await new Promise(x => setTimeout(x, 500));
    const menus = [...document.querySelectorAll('.bookmark-folder-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const item = menu && [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('填充色'));
    if (item) { item.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    await new Promise(x => setTimeout(x, 600));
    return true;
  })()`);
  await sleep(400);
  await shot('02-folder-tint.png');

  // 3) 设置 -> 网站推荐（布局选项）
  await evaluate(`(async () => {
    document.getElementById('tm-folder-palette')?.remove();
    document.querySelectorAll('.custom-context-menu').forEach(m => { m.style.display = 'none'; });
    document.querySelector('.settings-icon a').click();
    await new Promise(r => setTimeout(r, 700));
    document.querySelector('.settings-tab-button[data-tab="quick-links"]').click();
    await new Promise(r => setTimeout(r, 600));
    return true;
  })()`);
  await sleep(500);
  await shot('03-quicklinks-settings.png');

  // 4) 设置 -> 布局设置（时钟 / 填充色开关）
  await evaluate(`(async () => {
    document.querySelector('.settings-tab-button[data-tab="layout"]').click();
    await new Promise(r => setTimeout(r, 500));
    const box = document.querySelector('#layout-settings');
    if (box) box.scrollTop = 0;
    return true;
  })()`);
  await sleep(400);
  for (let i = 0; i < 5; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 500, deltaX: 0, deltaY: 420, modifiers: 0 });
    await sleep(220);
  }
  await sleep(500);
  await shot('04-layout-settings.png');

  console.log('done ->', outDir);
} catch (e) {
  console.error('截图失败:', e.message);
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(300);
  process.exit(0);
}
