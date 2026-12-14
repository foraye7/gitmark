// v1.255 视觉验收（临时脚本）
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ext = process.env.TM_EXT_PATH || path.resolve('.');
const port = 9477;
const outDir = path.resolve('test/shots/qa255');
fs.mkdirSync(outDir, { recursive: true });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-qa255-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [
  '--headless=new', '--window-size=1280,720', '--disable-gpu', '--no-first-run', '--disable-sync',
  '--no-default-browser-check', `--user-data-dir=${profile}`, `--load-extension=${ext}`,
  `--disable-extensions-except=${ext}`, `--remote-debugging-port=${port}`, 'about:blank'
], { stdio: 'ignore' });

let ws; let seq = 0; const pend = new Map();
const send = (m, p = {}) => new Promise((res) => { const id = ++seq; pend.set(id, res); ws.send(JSON.stringify({ id, method: m, params: p })); });
const ev = async (expr) => {
  const r = await Promise.race([
    send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('evaluate 超时')), 20000))
  ]);
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result?.result?.value;
};
const shot = async (name) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, name), Buffer.from(r.result.data, 'base64'));
  console.log('saved', name);
};

const SITES = ['github.com','www.figma.com','juejin.cn','sspai.com','www.zhihu.com','www.notion.so',
  'developer.mozilla.org','cn.vuejs.org','vitejs.dev','tailwindcss.com','unsplash.com','www.bilibili.com',
  'www.douban.com','www.zhihu.com'];

const cacheDir = path.resolve('test/.favicon-cache');
const favMap = {};
if (fs.existsSync(cacheDir)) {
  for (const f of fs.readdirSync(cacheDir)) {
    if (!f.endsWith('.bin')) continue;
    const host = f.replace(/\.bin$/, '');
    favMap[host] = 'data:image/png;base64,' + fs.readFileSync(path.join(cacheDir, f)).toString('base64');
  }
}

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
  const l0 = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  ws = new WebSocket(l0.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false });
  await send('Page.navigate', { url: `chrome-extension://${extId}/src/index.html` });
  await sleep(3200);

  const seeded = await ev(`(async () => {
    const kids = await chrome.bookmarks.getChildren('1');
    if (kids.length) return JSON.stringify({ skip: true });
    const mk = (p, t, u) => chrome.bookmarks.create({ parentId: p, title: t, ...(u ? { url: u } : {}) });
    const f1 = await mk('1', '开发文档');
    for (const [t, u] of [['GitHub', 'https://github.com/'], ['MDN Web Docs', 'https://developer.mozilla.org/'], ['Vue 3 文档', 'https://cn.vuejs.org/']]) await mk(f1.id, t, u);
    const f2 = await mk('1', '设计资源');
    for (const [t, u] of [['Figma', 'https://www.figma.com/'], ['Dribbble', 'https://dribbble.com/']]) await mk(f2.id, t, u);
    await mk('1', 'AI 工具');
    await mk('1', '掘金社区', 'https://juejin.cn/');
    await mk('1', '少数派', 'https://sspai.com/');
    for (const h of ${JSON.stringify(SITES)}) await chrome.history.addUrl({ url: 'https://' + h + '/' });
    return JSON.stringify({ f1: f1.id, f2: f2.id });
  })()`);
  const ids = JSON.parse(seeded);

  await ev(`(async () => {
    const set = (o) => new Promise(r => chrome.storage.sync.set(o, r));
    await set({
      showCurrentTime: true, timeFormat24: true, showMonthDay: true, showWeekday: true, showLunarDate: true,
      folderTintEnabled: true, quickLinksLayout: '2x10',
      folderDisplayColors: { ${JSON.stringify(ids.f1 || '')}: '#f2542d', ${JSON.stringify(ids.f2 || '')}: '#4f46e5' }
    });
    return true;
  })()`);
  await send('Page.reload');
  await sleep(3400);

  // 注入演示图标并修正站名（历史标题是 URL）
  await ev(`(() => {
    const FAV = ${JSON.stringify(favMap)};
    const NAMES = { 'github.com':'GitHub','figma.com':'Figma','juejin.cn':'掘金','sspai.com':'少数派','zhihu.com':'知乎',
      'notion.so':'Notion','developer.mozilla.org':'MDN','cn.vuejs.org':'Vue 3','vitejs.dev':'Vite','tailwindcss.com':'Tailwind',
      'unsplash.com':'Unsplash','bilibili.com':'哔哩哔哩','douban.com':'豆瓣' };
    document.querySelectorAll('.quick-link-item-container').forEach(item => {
      let host = '';
      try { host = new URL(item.dataset.url).hostname.replace(/^www\\./, ''); } catch (e) {}
      const label = item.querySelector(':scope > span');
      if (label && NAMES[host]) label.textContent = NAMES[host];
      const img = item.querySelector('img.tm-quick-favicon');
      const letter = item.querySelector('.tm-letter-favicon');
      const src = FAV[host] || FAV['www.' + host];
      if (img && src) { img.style.display = ''; if (letter) letter.hidden = true; img.src = src; }
    });
    return true;
  })()`);
  await sleep(1400);
  await shot('01-main.png');

  // 文件夹右键 → 填充色浮层
  await ev(`(async () => {
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-folder')].find(c => c.dataset.title === 'AI 工具');
    if (!card) return false;
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: Math.round(r.left + 30), clientY: Math.round(r.top + 12) }));
    await new Promise(x => setTimeout(x, 500));
    const menus = [...document.querySelectorAll('.bookmark-folder-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    window.__tintItem = menu && [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('填充色'));
    return true;
  })()`);
  await sleep(300);
  await shot('02a-folder-menu.png');
  await ev(`(async () => {
    const item = window.__tintItem;
    const menus = [...document.querySelectorAll('.bookmark-folder-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    if (item) { item.dispatchEvent(new MouseEvent('click', { bubbles: true })); await new Promise(x => setTimeout(x, 500)); }
    return true;
  })()`);
  await sleep(400);
  await shot('02-palette.png');

  // 布局设置底部
  await ev(`(async () => {
    document.getElementById('tm-folder-palette')?.remove();
    document.querySelector('.settings-icon a').click();
    await new Promise(r => setTimeout(r, 600));
    document.querySelector('[data-tab="layout"]').click();
    await new Promise(r => setTimeout(r, 500));
    return true;
  })()`);
  for (let i = 0; i < 4; i++) {
    await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 900, y: 500, deltaX: 0, deltaY: 420, modifiers: 0 });
    await sleep(220);
  }
  await sleep(500);
  await shot('03-layout-settings.png');

  // 切到「赞赏」tab，确认没有推荐布局漏出
  await ev(`(async () => {
    const btn = document.querySelector('.settings-tab-button[data-tab="donate"]') || [...document.querySelectorAll('.settings-tab-button')].pop();
    btn.click();
    await new Promise(r => setTimeout(r, 500));
    return true;
  })()`);
  await sleep(400);
  await shot('04-donate-tab.png');

  console.log('done');
} catch (e) {
  console.error('QA 失败:', e.message);
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(300);
  process.exit(0);
}
