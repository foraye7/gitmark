// 截取：侧栏搜索框 / 搜索结果 / 空状态
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9422;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ss-'));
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });

  for (let attempt = 0; attempt < 3; attempt++) {
    await send('Page.navigate', { url: `chrome-extension://${extId}/src/index.html` });
    await sleep(2200);
    const href = await evaluate('location.href').catch(() => null);
    if (href && href.startsWith('chrome-extension://')) break;
  }
  await sleep(1200);

  // 造演示数据（已有就跳过）
  await evaluate(`(async () => {
    const root = await chrome.bookmarks.getChildren('1');
    if (root.some(b => b.title === '工具演示')) return true;
    const f1 = await chrome.bookmarks.create({ parentId: '1', title: '工具演示' });
    const f2 = await chrome.bookmarks.create({ parentId: f1.id, title: '前端文档' });
    await chrome.bookmarks.create({ parentId: f2.id, title: 'React 官方文档', url: 'https://react.dev/' });
    await chrome.bookmarks.create({ parentId: f2.id, title: 'Vue 3 文档', url: 'https://cn.vuejs.org/' });
    await chrome.bookmarks.create({ parentId: f1.id, title: 'MDN Web Docs', url: 'https://developer.mozilla.org/' });
    const f3 = await chrome.bookmarks.create({ parentId: '1', title: 'NAS' });
    await chrome.bookmarks.create({ parentId: f3.id, title: '群晖 DSM 管理', url: 'http://192.168.1.8:5000/' });
    await chrome.bookmarks.create({ parentId: '1', title: '百度一下', url: 'https://www.baidu.com/' });
    return true;
  })()`);
  await send('Page.reload');
  await sleep(2800);

  await evaluate(`(async () => {
    const c = document.getElementById('sidebar-container');
    const a = c.querySelector('aside');
    c.classList.remove('collapsed');
    if (a) { a.classList.remove('collapsed'); a.style.display = ''; }
    const tip = document.querySelector('.settings-update-tip');
    if (tip) tip.style.display = 'none';
    await new Promise(r => setTimeout(r, 400));
    return true;
  })()`);

  // A. 焦点态的搜索框
  await evaluate(`(async () => {
    document.getElementById('sidebar-search-input').focus();
    await new Promise(r => setTimeout(r, 250));
    return true;
  })()`);
  const shotA = await send('Page.captureScreenshot', {
    format: 'png',
    clip: { x: 0, y: 0, width: 300, height: 420, scale: 2 },
    captureBeyondViewport: true
  });
  fs.writeFileSync(path.join(outDir, '07-search-box.png'), Buffer.from(shotA.result.data, 'base64'));

  // B. 搜索结果
  await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = 'react';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 600));
    return true;
  })()`);
  const shotB = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '08-search-results.png'), Buffer.from(shotB.result.data, 'base64'));

  // C. 空状态
  await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = '不存在的书签xyz';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 600));
    return true;
  })()`);
  const shotC = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '09-search-empty.png'), Buffer.from(shotC.result.data, 'base64'));

  // D. 多文件夹分组 + 匹配文件夹
  await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = '工具';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 600));
    return true;
  })()`);
  const shotD = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '10-search-groups.png'), Buffer.from(shotD.result.data, 'base64'));

  // E. 暗色模式下的搜索结果
  await evaluate(`(async () => {
    document.documentElement.setAttribute('data-theme', 'dark');
    const input = document.getElementById('sidebar-search-input');
    input.value = '工具';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 700));
    return true;
  })()`);
  const shotE = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(outDir, '11-search-dark.png'), Buffer.from(shotE.result.data, 'base64'));

  console.log('截图已保存: 07-search-box.png / 08-search-results.png / 09-search-empty.png / 10-search-groups.png / 11-search-dark.png');
} catch (e) {
  console.error('截图失败:', e.message);
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(300);
  process.exit(0);
}
