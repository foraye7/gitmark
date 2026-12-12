// 截图辅助：打开真实的扩展页面，截取主界面和"移动到指定文件夹"弹窗，便于目视检查样式
// 运行：node test/screenshot.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9412;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-shot-'));
const outDir = path.resolve(import.meta.dirname, 'shots');
fs.mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const edge = spawn(edgePath, [
  '--headless=new',
  '--window-size=1440,900',
  '--hide-scrollbars',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  `--user-data-dir=${profileDir}`,
  `--load-extension=${extensionPath}`,
  `--disable-extensions-except=${extensionPath}`,
  `--remote-debugging-port=${port}`,
  'about:blank'
], { stdio: 'ignore' });

let ws, msgId = 0;
const pending = new Map();
function send(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout ' + method)); } }, 20000);
  });
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 500));
  return res.result?.result?.value;
}

async function main() {
  let target = null;
  for (let i = 0; i < 40 && !target; i++) {
    await sleep(500);
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
      target = list.find(t => t.type === 'page');
    } catch { /* wait */ }
  }
  // 取扩展 id：优先用新标签页 favicon（一定属于本扩展），
  // 再退到 background service worker 的 /src/background.js 路径。
  // 注意不能直接扫所有 target 的 url，Edge 自带扩展（如 WebRTC Internals）也匹配 chrome-extension://<id>/
  let extId = null;
  for (let i = 0; i < 20 && !extId; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => []);
    for (const t of list) {
      let m = (t.faviconUrl || '').match(/^chrome-extension:\/\/([a-p]{32})\//);
      if (m) { extId = m[1]; break; }
      m = (t.url || '').match(/^chrome-extension:\/\/([a-p]{32})\/src\/background\.js/);
      if (m) { extId = m[1]; break; }
    }
    if (!extId) await sleep(500);
  }
  if (!extId) throw new Error('未取到扩展 id');
  console.log('扩展 id:', extId);

  // 必须挑"新标签页/扩展页"这个 target：从 edge://sync-confirmation-dialog 这类页面
  // 导航到 chrome-extension:// 会被拒绝（ERR_FILE_NOT_FOUND）。启动初期可能还没出现，
  // 所以要重试等待。
  let better = null;
  for (let i = 0; i < 30 && !better; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => []);
    better = list.find(t => t.type === 'page' &&
      (t.url === 'edge://newtab/' || t.url === 'about:blank' || (t.faviconUrl || '').includes(extId)));
    if (!better) await sleep(500);
  }
  if (better) {
    target = better;
  } else {
    console.log('警告：未找到可导航的 target，沿用默认');
  }
  console.log('使用 target:', target && target.url);

  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id).resolve(msg); pending.delete(msg.id); }
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  const pageUrl = `chrome-extension://${extId}/src/index.html`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const nav = await send('Page.navigate', { url: pageUrl });
    if (nav.result && nav.result.errorText) console.log('navigate error:', nav.result.errorText);
    await sleep(2000);
    const href = await evaluate('location.href').catch(() => null);
    console.log('当前页面:', href);
    if (href && href.startsWith('chrome-extension://')) break;
  }
  await sleep(1200);

  // 造点演示数据
  await evaluate(`(async () => {
    const exists = (await chrome.bookmarks.getChildren('1')).some(b => b.title === '工具演示');
    if (exists) return true;
    const f1 = await chrome.bookmarks.create({ parentId: '1', title: '工具演示' });
    const f2 = await chrome.bookmarks.create({ parentId: '1', title: '素材演示' });
    await chrome.bookmarks.create({ parentId: f1.id, title: '占位', url: 'https://a.example/' });
    for (const [t, u] of [['未分类书签一', 'https://a.example/1'], ['未分类书签二', 'https://a.example/2'], ['未分类书签三', 'https://a.example/3']]) {
      await chrome.bookmarks.create({ parentId: '1', title: t, url: u });
    }
    return true;
  })()`);

  await send('Page.reload');
  await sleep(2800);

  // 展开侧边栏
  await evaluate(`(async () => {
    const c = document.getElementById('sidebar-container');
    const a = c.querySelector('aside');
    c.classList.remove('collapsed');
    if (a) { a.classList.remove('collapsed'); a.style.display = ''; }
    document.querySelectorAll('#categories-list ul').forEach(u => { u.style.display = 'block'; });
    await new Promise(r => setTimeout(r, 400));
    return true;
  })()`);

  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '01-main.png'), Buffer.from(shot1.result.data, 'base64'));

  // 打开"移动到指定文件夹"弹窗
  const opened = await evaluate(`(async () => {
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-card')]
      .find(c => c.dataset.title && c.dataset.title.startsWith('未分类书签'));
    if (!card) return 'no-card';
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10 }));
    await new Promise(rr => setTimeout(rr, 200));
    const menu = document.querySelector('.custom-context-menu');
    const item = menu && menu.querySelector('.tm-menu-item-move');
    if (!item) return 'no-item';
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(rr => setTimeout(rr, 500));
    const rows = [...document.querySelectorAll('#move-folder-list .tm-folder-row')];
    const target = rows.find(x => x.dataset.title === '素材演示');
    if (target) target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(rr => setTimeout(rr, 150));
    return 'ok:' + rows.length;
  })()`);
  console.log('弹窗状态:', opened);

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '02-move-dialog.png'), Buffer.from(shot2.result.data, 'base64'));

  // 关掉弹窗，截空白处右键菜单
  await evaluate(`(async () => {
    const d = document.getElementById('move-folder-dialog');
    if (d) d.style.display = 'none';
    document.querySelectorAll('.custom-context-menu').forEach(m => (m.style.display = 'none'));
    const list = document.getElementById('categories-list');
    const r = list.getBoundingClientRect();
    list.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 12), clientY: Math.round(r.bottom - 8) }));
    await new Promise(rr => setTimeout(rr, 250));
    return !!document.querySelector('.tm-empty-space-menu');
  })()`);

  const shot3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '03-empty-menu.png'), Buffer.from(shot3.result.data, 'base64'));

  // 打开"新建书签文件夹"弹窗
  const newFolderState = await evaluate(`(async () => {
    const menu = document.querySelector('.tm-empty-space-menu');
    if (!menu) return 'no-menu';
    [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('新建书签文件夹')).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(rr => setTimeout(rr, 300));
    const d = document.getElementById('tm-new-folder-dialog');
    const input = document.getElementById('tm-new-folder-name');
    if (input) input.value = '技术文档';
    return { open: !!d && getComputedStyle(d).display !== 'none',
             hint: (document.getElementById('tm-new-folder-hint') || {}).textContent || '' };
  })()`);
  console.log('新建弹窗状态:', JSON.stringify(newFolderState));

  const shot4 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '04-new-folder-dialog.png'), Buffer.from(shot4.result.data, 'base64'));

  // 关掉弹窗 / 菜单，截设置面板
  const settingsState = await evaluate(`(async () => {
    const d = document.getElementById('tm-new-folder-dialog');
    if (d) d.style.display = 'none';
    document.querySelectorAll('.custom-context-menu').forEach(m => (m.style.display = 'none'));
    document.querySelector('.settings-icon a').click();
    await new Promise(r => setTimeout(r, 700));
    const panel = document.getElementById('settings-sidebar');
    return {
      open: panel.classList.contains('open'),
      transform: getComputedStyle(panel).transform,
      bodyOverflow: document.body.style.overflow
    };
  })()`);
  console.log('设置面板状态:', JSON.stringify(settingsState));

  const shot5 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '05-settings-panel.png'), Buffer.from(shot5.result.data, 'base64'));
  console.log('截图已保存到 test/shots/');
}

try {
  await main();
} catch (e) {
  console.error('截图失败:', e.message);
} finally {
  try { ws && ws.close(); } catch {}
  edge.kill();
  await sleep(300);
  process.exit(0);
}
