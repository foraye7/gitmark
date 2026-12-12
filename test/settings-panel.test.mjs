// 设置面板验证：滑入动画走合成层（transform），打开时不再触发布局抖动，
// 并且图标按钮尺寸已放大。
// 运行：node test/settings-panel.test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9418;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-set-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const edge = spawn(edgePath, [
  '--headless=new', '--window-size=1440,900', '--disable-gpu', '--no-first-run',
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

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
}

async function main() {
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
  if (!extId) throw new Error('未取到扩展 id');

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
  await sleep(3000);

  // 造足够多的书签，让页面出现纵向滚动条（复现"滚动条消失导致整页重排"的场景）
  await evaluate(`(async () => {
    const stamp = Date.now().toString().slice(-5);
    window.__tmTestFolder = (await chrome.bookmarks.create({ parentId: '1', title: '滚动测试' + stamp })).id;
    for (let i = 0; i < 60; i++) {
      await chrome.bookmarks.create({ parentId: window.__tmTestFolder, title: '填充' + i, url: 'https://fill.example/' + i });
    }
    return true;
  })()`);
  await send('Page.reload');
  await sleep(2800);

  // 切到有 60 个书签的文件夹，把页面撑高
  await evaluate(`(async () => {
    const id = window.__tmTestFolder;
    document.querySelector('#categories-list li.folder-item[data-id="' + id + '"]')?.click();
    await new Promise(r => setTimeout(r, 800));
    return document.documentElement.scrollHeight;
  })()`);

  const diag = await evaluate(`(async () => {
    const out = {};
    const panel = document.getElementById('settings-sidebar');
    const icon = document.querySelector('.settings-icon a');

    const cs = getComputedStyle(panel);
    out.transition = cs.transitionProperty;
    out.transformWhenClosed = cs.transform;
    out.willChange = cs.willChange;

    // 图标尺寸
    const linkA = document.querySelector('.links-icons a');
    const linkBox = linkA.getBoundingClientRect();
    const setBox = icon.getBoundingClientRect();
    out.linkSize = { w: Math.round(linkBox.width), h: Math.round(linkBox.height) };
    out.settingsSize = { w: Math.round(setBox.width), h: Math.round(setBox.height) };
    const glyph = linkA.querySelector('.material-icons, svg');
    out.glyphSize = glyph ? Math.round(glyph.getBoundingClientRect().width) : null;
    const railBox = document.querySelector('.links-icons').getBoundingClientRect();
    const setRailBox = document.querySelector('.settings-icon').getBoundingClientRect();
    out.gapBetweenGroups = Math.round(setRailBox.top - railBox.bottom);
    out.railWidth = Math.round(railBox.width);

    // 打开前记录页面宽度（应当有滚动条）
    out.scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    out.gridWidthBefore = Math.round(document.querySelector('.bookmarks-container')?.getBoundingClientRect().width || 0);

    const t0 = performance.now();
    icon.click();
    out.clickCost = +(performance.now() - t0).toFixed(2);
    out.bodyPaddingRight = document.body.style.paddingRight;
    out.bodyOverflow = document.body.style.overflow;
    out.gridWidthAfterLock = Math.round(document.querySelector('.bookmarks-container')?.getBoundingClientRect().width || 0);

    await new Promise(r => setTimeout(r, 500));
    out.transformWhenOpen = getComputedStyle(panel).transform;
    out.rightWhenOpen = getComputedStyle(panel).right;
    out.gridWidthWhileOpen = Math.round(document.querySelector('.bookmarks-container')?.getBoundingClientRect().width || 0);
    out.panelRect = (() => { const r = panel.getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width) }; })();

    // 关闭
    document.querySelector('.settings-sidebar-close').click();
    await new Promise(r => setTimeout(r, 500));
    out.bodyOverflowAfterClose = document.body.style.overflow;
    out.bodyPaddingAfterClose = document.body.style.paddingRight;
    out.transformAfterClose = getComputedStyle(panel).transform;
    return out;
  })()`);

  check('滑入动画改用 transform（不再动画 right）',
    String(diag.transition).includes('transform') && !String(diag.transition).includes('right'), diag);
  check('面板默认被 transform 移出视口',
    diag.transformWhenClosed !== 'none' && !diag.transformWhenClosed.includes(', 0, 0)'), diag);
  check('面板已提升为合成层（will-change: transform）',
    String(diag.willChange).includes('transform'), diag);
  check('图标按钮已放大到 34px（原 28px）',
    diag.linkSize && diag.linkSize.w >= 33 && diag.linkSize.h >= 33, diag.linkSize);
  check('设置按钮同样放大到 34px',
    diag.settingsSize && diag.settingsSize.w >= 33 && diag.settingsSize.h >= 33, diag.settingsSize);
  check('图标字形放大到 21px 左右',
    diag.glyphSize && diag.glyphSize >= 19, diag.glyphSize);
  check('放大后两组按钮之间仍有间距（不重叠）',
    diag.gapBetweenGroups >= 12, diag.gapBetweenGroups);
  check('打开后面板真的滑到 right: 0',
    diag.rightWhenOpen === '0px' && diag.panelRect.left < 1440, diag);
  check('打开时补偿了滚动条宽度（页面内容不再横向跳动）',
    diag.scrollbarWidth === 0 || Math.abs(diag.gridWidthBefore - diag.gridWidthWhileOpen) <= 2, diag);
  check('点击处理本身很轻（<8ms）', diag.clickCost < 8, diag.clickCost);
  check('关闭后滚动锁与补偿都被清掉',
    diag.bodyOverflowAfterClose === '' && diag.bodyPaddingAfterClose === '', diag);
  check('关闭后面板重新移出视口',
    diag.transformAfterClose !== 'none', diag.transformAfterClose);

  // 清理测试数据
  await evaluate(`(async () => {
    try { await chrome.bookmarks.removeTree(window.__tmTestFolder); } catch (e) {}
    return true;
  })()`).catch(() => {});
}

try {
  await main();
} catch (e) {
  console.error('验证脚本失败:', e.message);
  results.push({ name: '运行', ok: false });
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(400);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
}
