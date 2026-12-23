// v1.257 验证：全新安装默认推荐网站 + 书签右键「添加到推荐网站」（默认第一位）+ 去重/移除
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9491;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-v257-'));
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
  const res = await Promise.race([
    send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }),
    new Promise((_, rej) => setTimeout(() => rej(new Error('evaluate 超时: ' + expression.slice(0, 60))), 25000))
  ]);
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 700));
  return res.result?.result?.value;
};
const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
}
const readLinks = () => evaluate(`(() => {
  const items = [...document.querySelectorAll('#quick-links .quick-link-item-container')];
  return JSON.stringify(items.map(el => {
    const img = el.querySelector('img.tm-quick-favicon');
    return {
      url: el.dataset.url,
      name: (el.querySelector(':scope > span') || {}).textContent || '',
      imgSrc: img ? img.getAttribute('src') : '',
      imgClass: img ? img.className : '',
      imgLoaded: !!(img && img.complete && img.naturalWidth > 0)
    };
  }));
})()`);

async function main() {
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
  let target = null;
  for (let i = 0; i < 24 && !target; i++) {
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    target = list.find((t) => t.type === 'page');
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

  // ---------- 1. 全新安装：默认推荐网站排在前面 ----------
  await sleep(800);
  const fresh = JSON.parse(await readLinks());
  const stored = await evaluate(`chrome.storage.sync.get(['tmCustomQuickLinks','tmQuickLinksSeeded','quickLinkOrder']).then(o => JSON.stringify({
    custom: (o.tmCustomQuickLinks || []).map(x => x.name + '|' + x.url), 
    icons: (o.tmCustomQuickLinks || []).map(x => x.icon || ''),
    seeded: o.tmQuickLinksSeeded === true
  }))`);
  const st = JSON.parse(stored);
  check('全新安装默认推荐：第 1 个是 牛马工具社（https://nmtool.top）',
    fresh[0] && /nmtool\.top\/?$/.test(fresh[0].url) && fresh[0].name === '牛马工具社' && /^https:\/\/nmtool\.top\/?$/.test(fresh[0].url), fresh.slice(0, 2));
  check('全新安装默认推荐：第 2 个是 Loomy AI工作搭子（https://loomy.cgref.cn/nmtool）',
    fresh[1] && fresh[1].url === 'https://loomy.cgref.cn/nmtool' && fresh[1].name === 'Loomy AI工作搭子', fresh.slice(0, 2));
  check('默认推荐写入存储且只播种一次（tmQuickLinksSeeded=true）',
    st.seeded === true && st.custom.length === 2 && st.custom[0] === '牛马工具社|https://nmtool.top' && st.custom[1] === 'Loomy AI工作搭子|https://loomy.cgref.cn/nmtool', st);
  check('默认推荐第 1 个带内置牛马头像（存储 icon + 铺满圆形渲染）',
    st.icons && st.icons[0] === 'images/nmtool-avatar.png' && st.icons[1] === ''
      && fresh[0] && /\/images\/nmtool-avatar\.png$/.test(fresh[0].imgSrc || '')
      && /tm-custom-logo/.test(fresh[0].imgClass || '') && fresh[0].imgLoaded === true, { icons: st.icons, first: fresh[0] });

  // ---------- 2. 右键书签 → 添加到推荐网站 ----------
  await evaluate(`(async () => {
    const kids = await chrome.bookmarks.getChildren('1');
    if (!kids.some(k => k.title === '测试书签站')) {
      await chrome.bookmarks.create({ parentId: '1', title: '测试书签站', url: 'https://example.org/hello' });
    }
    try { if (typeof updateBookmarksDisplay === 'function') updateBookmarksDisplay('1'); } catch (e) {}
    await new Promise(r => setTimeout(r, 900));
    return true;
  })()`);

  const addResult = await evaluate(`(async () => {
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-card')]
      .find(c => (c.dataset.title || '') === '测试书签站');
    if (!card) return JSON.stringify({ error: 'no-card' });
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 20), clientY: Math.round(r.top + 10) }));
    await new Promise(x => setTimeout(x, 450));
    const menus = [...document.querySelectorAll('.custom-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const labels = menu ? [...menu.querySelectorAll('.custom-context-menu-item')].map(i => i.textContent.trim()) : [];
    const item = menu && [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('添加到推荐网站'));
    if (!item) return JSON.stringify({ labels });
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 900));
    const items = [...document.querySelectorAll('#quick-links .quick-link-item-container')];
    const got = await chrome.storage.sync.get(['tmCustomQuickLinks', 'quickLinkOrder']);
    return JSON.stringify({
      labels,
      firstUrl: items[0] ? items[0].dataset.url : '',
      firstName: items[0] ? (items[0].querySelector(':scope > span') || {}).textContent : '',
      count: items.length,
      customFirst: (got.tmCustomQuickLinks || [])[0] || null,
      orderFirst: (got.quickLinkOrder || [])[0] || ''
    });
  })()`);
  const added = JSON.parse(addResult);
  check('书签右键菜单有「添加到推荐网站」',
    Array.isArray(added.labels) && added.labels.some(t => t.includes('添加到推荐网站')), added);
  check('添加后站点排到推荐网站第一位（默认第一个位置）',
    added.firstUrl === 'https://example.org/hello' && added.firstName === '测试书签站'
      && added.customFirst && added.customFirst.name === '测试书签站' && added.orderFirst === 'https://example.org/hello', added);

  // 再点一次：不应出现重复项
  const again = await evaluate(`(async () => {
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-card')]
      .find(c => (c.dataset.title || '') === '测试书签站');
    if (!card) return JSON.stringify({ error: 'no-card' });
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 20), clientY: Math.round(r.top + 10) }));
    await new Promise(x => setTimeout(x, 400));
    const menus = [...document.querySelectorAll('.custom-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const item = menu && [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('添加到推荐网站'));
    if (item) item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 900));
    const urls = [...document.querySelectorAll('#quick-links .quick-link-item-container')].map(el => el.dataset.url);
    const got = await chrome.storage.sync.get(['tmCustomQuickLinks']);
    return JSON.stringify({
      sameCount: urls.filter(u => u === 'https://example.org/hello').length,
      firstUrl: urls[0] || '',
      customLen: (got.tmCustomQuickLinks || []).length
    });
  })()`);
  const againR = JSON.parse(again);
  check('重复添加不会产生重复项，且仍在第一位',
    againR.sameCount === 1 && againR.firstUrl === 'https://example.org/hello' && againR.customLen === 3, againR);

  // ---------- 3. 右键推荐网站 → 删除（自定义站点直接从推荐里移除） ----------
  const removed = await evaluate(`(async () => {
    const first = document.querySelector('#quick-links .quick-link-item-container');
    if (!first) return JSON.stringify({ error: 'no-ql' });
    const r = first.getBoundingClientRect();
    first.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 10), clientY: Math.round(r.top + 10) }));
    await new Promise(x => setTimeout(x, 450));
    const menus = [...document.querySelectorAll('.custom-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const del = menu && [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('删除'));
    if (!del) return JSON.stringify({ error: 'no-del-item', items: menu ? menu.innerText : '' });
    del.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 400));
    const confirmBtn = document.getElementById('confirm-delete-button');
    if (!confirmBtn) return JSON.stringify({ error: 'no-confirm' });
    confirmBtn.click();
    await new Promise(x => setTimeout(x, 1000));
    const urls = [...document.querySelectorAll('#quick-links .quick-link-item-container')].map(el => el.dataset.url);
    const got = await chrome.storage.sync.get(['tmCustomQuickLinks']);
    return JSON.stringify({ urls, custom: (got.tmCustomQuickLinks || []).map(x => x.url) });
  })()`);
  const rem = JSON.parse(removed);
  check('右键推荐网站「删除」可从推荐里移除（不拉黑域名）',
    !rem.error && !rem.urls.includes('https://example.org/hello') && !rem.custom.includes('https://example.org/hello')
      && rem.custom.length === 2, rem);

  // ---------- 4. 老用户（已有推荐痕迹）升级后不会再塞默认站点 ----------
  await evaluate(`(async () => {
    await new Promise(r => chrome.storage.sync.set({
      tmQuickLinksSeeded: true,
      tmCustomQuickLinks: [],
      quickLinkOrder: []
    }, r));
    return true;
  })()`);
  await send('Page.reload');
  await sleep(3200);
  const oldUser = JSON.parse(await readLinks());
  check('已存在标记（老用户）时不注入默认推荐网站',
    !oldUser.some(x => /nmtool\.top/.test(x.url) || /loomy\.cgref\.cn/.test(x.url)), oldUser.slice(0, 3));

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  return failed === 0;
}

let ok = false;
try {
  ok = await main();
} catch (e) {
  console.error('验证脚本失败:', e.message);
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(300);
  process.exit(ok ? 0 : 1);
}
