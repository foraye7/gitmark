// GitMark v1.253 新增功能验证：文件夹填充色 / 时钟日期 / 推荐站点拖拽与文字图标 / 2 排布局
// 运行：node test/v1253.test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9431;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-v253-'));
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
    new Promise((_, rej) => setTimeout(() => rej(new Error('evaluate 超时: ' + expression.slice(0, 80))), 25000))
  ]);
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 900));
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

  // ---------- 0. 播种：文件夹 + 历史记录（用于推荐站点） ----------
  await evaluate(`(async () => {
    const kids = await chrome.bookmarks.getChildren('1');
    if (!kids.some(k => k.title === 'TINT测试夹')) {
      const f = await chrome.bookmarks.create({ parentId: '1', title: 'TINT测试夹' });
      await chrome.bookmarks.create({ parentId: f.id, title: '测试书签', url: 'https://example.com/' });
    }
    for (const u of ['https://github.com/', 'https://www.figma.com/', 'https://juejin.cn/',
                     'https://sspai.com/', 'https://www.zhihu.com/', 'https://www.notion.so/',
                     'https://developer.mozilla.org/', 'https://cn.vuejs.org/', 'https://vitejs.dev/',
                     'https://tailwindcss.com/', 'https://unsplash.com/', 'https://www.bilibili.com/',
                     'https://www.douban.com/', 'https://www.zhihu.com/']) {
      await chrome.history.addUrl({ url: u });
    }
    await new Promise(r => chrome.storage.sync.set({ quickLinksLayout: '2x10' }, r));
    return true;
  })()`);
  await send('Page.reload');
  await sleep(3200);

  // ---------- 1. 文件夹填充色 ----------
  const tint = await evaluate(`(async () => {
    const out = {};
    try { if (typeof updateBookmarksDisplay === 'function') updateBookmarksDisplay('1'); } catch (e) {}
    await new Promise(r => setTimeout(r, 900));
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-folder')]
      .find(c => c.dataset.title === 'TINT测试夹');
    out.cardFound = !!card;
    if (!card) return out;
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 20), clientY: Math.round(r.top + 10) }));
    await new Promise(x => setTimeout(x, 500));
    const menus = [...document.querySelectorAll('.bookmark-folder-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const item = menu && [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('填充色'));
    out.hasMarkItem = !!item;
    if (!item) return out;
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 600));
    const palette = document.getElementById('tm-folder-palette');
    out.paletteOpened = !!palette;
    out.swatchCount = palette ? palette.querySelectorAll('.tm-folder-color-swatch').length : 0;
    out.hasCustomPicker = !!(palette && palette.querySelector('input[type="color"]'));
    const swatch = palette && palette.querySelectorAll('.tm-folder-color-swatch')[3];
    if (!swatch) return out;
    swatch.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 900));

    const live = document.querySelector('#bookmarks-list .bookmark-folder[data-id="' + card.dataset.id + '"]');
    const stored = await chrome.storage.sync.get({ folderDisplayColors: {} });
    const sidebarLi = document.querySelector('#categories-list li[data-id="' + card.dataset.id + '"]');
    out.stored = !!(stored.folderDisplayColors || {})[card.dataset.id];
    out.tinted = !!live && live.classList.contains('tm-folder-tinted');
    out.textColor = live ? getComputedStyle(live).color : '';
    out.bg = live ? getComputedStyle(live).backgroundImage : '';
    out.sidebarUntouched = !!sidebarLi && !sidebarLi.classList.contains('tm-folder-tinted');
    return out;
  })()`);
  check('文件夹右键有「标注填充色」并打开调色浮层',
    tint.hasMarkItem === true && tint.paletteOpened === true && tint.swatchCount === 15 && tint.hasCustomPicker === true, tint);
  check('选色后主页卡片填充、文字变白、写入本地存储',
    tint.stored === true && tint.tinted === true && tint.textColor === 'rgb(255, 255, 255)'
      && /gradient/.test(tint.bg || ''), tint);
  check('侧边栏文件夹不受填充色影响', tint.sidebarUntouched === true, tint);

  // ---------- 1b. 回归：右键菜单文案不出现 undefined ----------
  const menuText = await evaluate(`(async () => {
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-folder')]
      .find(c => c.dataset.title === 'TINT测试夹');
    if (!card) return { error: 'no-card' };
    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 20), clientY: Math.round(r.top + 10) }));
    await new Promise(x => setTimeout(x, 480));
    const menus = [...document.querySelectorAll('.bookmark-folder-context-menu')].filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const item = menu && [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('填充色'));
    const out = {
      text: item ? item.textContent.trim() : '',
      hasUndefined: menu ? /undefined/.test(menu.textContent) : false,
      svgNodes: item ? item.querySelectorAll('svg').length : 0
    };
    document.querySelectorAll('.custom-context-menu').forEach(m => { m.style.display = 'none'; });
    return out;
  })()`);
  check('文件夹右键菜单文案正常（无 undefined，图标已渲染）',
    menuText.text.includes('标注填充色') && menuText.hasUndefined === false && menuText.svgNodes >= 1, menuText);

  // ---------- 2. 时钟与日期 ----------
  const clock = await evaluate(`(async () => {
    const out = {};
    const set = (id, v) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.checked = v;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    document.querySelector('.settings-icon a').click();
    await new Promise(r => setTimeout(r, 500));
    document.querySelector('[data-tab="layout"]').click();
    await new Promise(r => setTimeout(r, 400));
    out.controls = ['show-current-time','time-format-select','show-month-day','show-weekday','show-lunar-date']
      .filter(id => !!document.getElementById(id)).length;
    set('show-current-time', true);
    const fmt = document.getElementById('time-format-select');
    fmt.value = '24';
    fmt.dispatchEvent(new Event('change', { bubbles: true }));
    set('show-month-day', true);
    set('show-weekday', true);
    set('show-lunar-date', true);
    await new Promise(r => setTimeout(r, 700));
    const box = document.getElementById('date-time-display');
    out.time = (box.querySelector('.dt-time') || {}).textContent || '';
    out.meta = (box.querySelector('.dt-meta') || {}).innerText || '';
    out.aboveGreeting = (() => {
      const c = document.querySelector('.welcome-search-container');
      if (!c) return false;
      const kids = [...c.children];
      return kids.indexOf(box) >= 0 && kids.indexOf(box) < kids.indexOf(document.getElementById('welcome-message'));
    })();
    // 关掉
    set('show-current-time', false);
    set('show-month-day', false);
    set('show-weekday', false);
    set('show-lunar-date', false);
    await new Promise(r => setTimeout(r, 600));
    out.emptyAfterOff = box.innerHTML.trim() === '';
    return out;
  })()`);
  check('布局设置含时间/日期全部选项', clock.controls === 5, clock);
  check('打开后显示时间与日期（含星期、农历），且位于欢迎语上方',
    /^\d{2}:\d{2}$/.test(clock.time || '') && /月/.test(clock.meta || '')
      && /星期/.test(clock.meta || '') && /农历/.test(clock.meta || '') && clock.aboveGreeting === true, clock);
  check('全部关闭后时钟模块不显示', clock.emptyAfterOff === true, clock);

  // ---------- 2b. 回归：推荐网站布局只在「网站推荐」面板显示 ----------
  const tabScope = await evaluate(`(async () => {
    document.querySelector('.settings-icon a').click();
    await new Promise(r => setTimeout(r, 600));
    const select = document.getElementById('quick-links-layout');
    const visible = (el) => !!el && el.offsetParent !== null && getComputedStyle(el).display !== 'none';
    const tabs = [...document.querySelectorAll('.settings-tab-button')];
    const leaks = [];
    for (const btn of tabs) {
      const name = btn.dataset.tab;
      if (name === 'quick-links') continue;
      btn.click();
      await new Promise(r => setTimeout(r, 220));
      if (visible(select)) leaks.push(name);
    }
    const qlBtn = tabs.find(b => b.dataset.tab === 'quick-links');
    if (qlBtn) { qlBtn.click(); await new Promise(r => setTimeout(r, 220)); }
    const out = { leaks, visibleInQuickLinks: visible(document.getElementById('quick-links-layout')) };
    document.querySelector('.settings-sidebar-close')?.click();
    await new Promise(r => setTimeout(r, 300));
    return out;
  })()`);
  check('推荐网站布局只在「网站推荐」设置里出现',
    tabScope.leaks.length === 0 && tabScope.visibleInQuickLinks === true, tabScope);


  // ---------- 3. 推荐站点：2 排 / 文字图标 / 拖拽换位 ----------
  await evaluate(`(async () => { document.querySelector('.settings-sidebar-close')?.click(); document.getElementById('settings-sidebar')?.classList.remove('open'); return true; })()`);
  await sleep(600);

  const ql = await evaluate(`(async () => {
    const out = {};
    const container = document.getElementById('quick-links');
    if (!container) return { error: 'no-container' };
    // 以「写入设置 -> 存储监听触发重渲染」的方式确定性地切到 2 排布局
    // 写入并读回确认（headless 下 sync 存储偶发丢写，最多重试 6 次）
    for (let i = 0; i < 6; i++) {
      await new Promise(r => chrome.storage.sync.set({ quickLinksLayout: '2x10' }, r));
      await new Promise(r => setTimeout(r, 350));
      const v = (await chrome.storage.sync.get({ quickLinksLayout: 'none' })).quickLinksLayout;
      if (v === '2x10') break;
    }
    await new Promise(r => setTimeout(r, 2200));
    const items = [...container.querySelectorAll('.quick-link-item-container')];
    out.count = items.length;
    out.twoRows = container.classList.contains('tm-ql-two-rows');
    out.storedLayout = (await chrome.storage.sync.get({ quickLinksLayout: 'unset' })).quickLinksLayout;
    out.qlSetting = document.getElementById('quick-links-layout') ? document.getElementById('quick-links-layout').value : 'no-el';
    out.cols = getComputedStyle(container).gridTemplateColumns.split(' ').length;
    out.letterIcons = container.querySelectorAll('.tm-letter-favicon:not([hidden])').length;
    // 强制让第一个站点的图标加载失败，验证文字图标兜底（真实环境下 favicon 取不到时走同一分支）
    const firstItem = items[0];
    if (firstItem) {
      const img = firstItem.querySelector('img.tm-quick-favicon');
      const letter = firstItem.querySelector('.tm-letter-favicon');
      if (img && letter) {
        img.dispatchEvent(new Event('error'));
        out.fallbackHidden = letter.hidden;
        out.fallbackText = letter.textContent;
        out.fallbackBg = letter.style.background;
        out.fallbackFont = letter.style.fontSize;
      }
    }

    // 拖拽：把第 1 个拖到第 3 个之后
    if (items.length >= 3) {
      const first = items[0], third = items[2];
      const dt = new DataTransfer();
      dt.setData('text/plain', first.dataset.url);
      first.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      third.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      third.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await new Promise(r => setTimeout(r, 800));
      const order = (await chrome.storage.sync.get({ quickLinkOrder: [] })).quickLinkOrder;
      out.orderSaved = Array.isArray(order) && order.length === items.length;
      out.firstNow = container.querySelector('.quick-link-item-container')?.dataset.url || '';
      out.order = order;
    }
    return out;
  })()`);
  check('推荐站点按 2 排 10 列渲染（无多余空占位）',
    ql.twoRows === true && ql.cols === 10 && ql.count >= 11 && ql.count <= 20, ql);
  check('图标加载失败时用网站名文字填充（含自适应字号与底色）',
    ql.fallbackHidden === false && (ql.fallbackText || '').length >= 1
      && /hsl|rgb/.test(ql.fallbackBg || '') && /px$/.test(ql.fallbackFont || ''), ql);
  check('推荐站点可拖拽交换位置并保存顺序', ql.orderSaved === true, ql);

  // ---------- 4. 滚轮切换（已有功能，确认可用） ----------
  const wheel = await evaluate(`(async () => {
    const all = await chrome.bookmarks.getChildren('1');
    const f1 = all.find(k => k.title === 'TINT测试夹');
    if (!f1) return { error: 'no-folder-1' };
    let f2 = all.find(k => k.title === 'WHEEL测试夹');
    if (!f2) f2 = await chrome.bookmarks.create({ parentId: '1', title: 'WHEEL测试夹' });
    const payload = {
      enableWheelSwitching: true,
      defaultFolders: { items: [
        { id: f1.id, title: f1.title, order: 0 },
        { id: f2.id, title: f2.title, order: 1 }
      ] }
    };
    let confirmed = false;
    for (let i = 0; i < 6 && !confirmed; i++) {
      await new Promise(r => chrome.storage.sync.set(payload, r));
      await new Promise(r => setTimeout(r, 300));
      const got = await chrome.storage.sync.get(['enableWheelSwitching', 'defaultFolders']);
      confirmed = got.enableWheelSwitching === true
        && ((got.defaultFolders || {}).items || []).length === 2;
    }
    return { ok: confirmed, f1: f1.id, f2: f2.id };
  })()`);
  await send('Page.reload');
  await sleep(3400);
  const wheelResult = await evaluate(`(async () => {
    const out = {};
    const main = document.querySelector('main');
    const list = document.getElementById('bookmarks-list');
    // 等默认文件夹的 tab 渲染出来再滚
    for (let i = 0; i < 40 && !document.querySelector('.folder-tab.active'); i++) {
      await new Promise(r => setTimeout(r, 150));
    }
    const activeBefore = document.querySelector('.folder-tab.active');
    out.before = activeBefore ? activeBefore.dataset.folderId : null;
    out.listBefore = list.dataset.parentId;
    main.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
    // 轮询等待切换完成
    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 150));
      const cur = document.querySelector('.folder-tab.active');
      if (cur && cur.dataset.folderId !== out.before) break;
    }
    const activeAfter = document.querySelector('.folder-tab.active');
    out.after = activeAfter ? activeAfter.dataset.folderId : null;
    out.listAfter = list.dataset.parentId;
    return out;
  })()`);
  check('滚轮切换：设置 2 个默认文件夹后可在其间循环',
    wheel.ok === true && wheelResult.before && wheelResult.after && wheelResult.before !== wheelResult.after, { wheel, wheelResult });

  console.log(`\n${results.length - results.filter(r => !r.ok).length}/${results.length} 通过`);
  return results.every((r) => r.ok);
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
