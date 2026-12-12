// GitMark v1.250 界面截图
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9425;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-gmshot-'));
const outDir = path.resolve(import.meta.dirname, 'shots');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(edgePath, [
  '--headless=new', '--window-size=1440,900', '--hide-scrollbars', '--disable-gpu', '--no-first-run',
  '--no-default-browser-check', '--disable-features=msEdgeSyncConfirmationDialog',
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
  const r = await send('Page.captureScreenshot', { format: 'png' });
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `chrome-extension://${extId}/src/index.html` });
  await sleep(3200);

  await evaluate(`(async () => {
    const c = document.getElementById('sidebar-container');
    c.classList.remove('collapsed');
    const a = c.querySelector('aside');
    if (a) { a.classList.remove('collapsed'); a.style.display = ''; }
    const tip = document.querySelector('.settings-update-tip');
    if (tip) tip.style.display = 'none';
    return true;
  })()`);
  await sleep(300);
  await shot('12-gitmark-main.png');

  // 空白区右键菜单两项
  await evaluate(`(async () => {
    const z = document.querySelector('.bookmarks-container');
    const r = z.getBoundingClientRect();
    z.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.right - 10), clientY: Math.round(r.bottom - 10) }));
    await new Promise(x => setTimeout(x, 250));
    return true;
  })()`);
  await shot('13-gitmark-empty-menu.png');

  // 新建书签弹窗
  await evaluate(`(async () => {
    const menu = document.querySelector('.tm-empty-space-menu');
    const item = [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('新建书签'));
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 400));
    document.getElementById('tm-new-bookmark-title').value = 'GitMark 官网';
    document.getElementById('tm-new-bookmark-url').value = 'https://gitmark.example/';
    return true;
  })()`);
  await shot('14-gitmark-new-bookmark.png');

  await evaluate(`(async () => {
    document.getElementById('tm-new-bookmark-dialog').style.display = 'none';
    document.querySelector('.settings-icon a').click();
    await new Promise(x => setTimeout(x, 600));
    return true;
  })()`);
  await shot('15-gitmark-settings.png');

  // 关于页
  await evaluate(`(async () => {
    document.querySelector('[data-tab="about"]').click();
    await new Promise(x => setTimeout(x, 400));
    return true;
  })()`);
  await shot('16-gitmark-about.png');

  // 赞赏页
  await evaluate(`(async () => {
    document.querySelector('[data-tab="donate"]').click();
    await new Promise(x => setTimeout(x, 400));
    return true;
  })()`);
  await shot('17-gitmark-donate.png');

  // 本地壁纸删除按钮
  await evaluate(`(async () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
    localStorage.setItem('userWallpapers', JSON.stringify([{ url: dataUrl, title: '自定义壁纸', timestamp: Date.now() }]));
    return true;
  })()`);
  await send('Page.reload');
  await sleep(3000);
  await evaluate(`(async () => {
    document.querySelector('.settings-icon a').click();
    await new Promise(x => setTimeout(x, 500));
    document.querySelector('[data-tab="appearance"]')?.click();
    await new Promise(x => setTimeout(x, 400));
    const tile = [...document.querySelectorAll('.wallpaper-option')].find(o => o.querySelector('.uploaded-wallpaper-badge'));
    if (tile) {
      const btn = tile.querySelector('.uploaded-wallpaper-delete');
      if (btn) btn.style.opacity = '1';
      tile.scrollIntoView({ block: 'center' });
    }
    return true;
  })()`);
  await shot('18-gitmark-wallpaper-delete.png');

  console.log('done');
} catch (e) {
  console.error('截图失败:', e.message);
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(300);
  process.exit(0);
}
