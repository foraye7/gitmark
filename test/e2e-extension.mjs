// 在真实的 Edge 扩展环境中做端到端验证：
//   1) 造两个文件夹 + 两个"未分类"书签
//   2) 右键书签 -> "移动到指定文件夹" -> 选中文件夹 -> 确认，检查书签真的被移动
//   3) 用鼠标拖拽把另一个书签拖到侧边栏文件夹，检查书签真的被移动
// 运行：node test/e2e-extension.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9411;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-edge-'));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const edge = spawn(edgePath, [
  '--headless=new',
  '--window-size=1440,900', // 大于 1024px 才会显示侧边栏（见 output.css 的响应式规则）
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-features=msEdgeSyncConfirmationDialog',
  `--user-data-dir=${profileDir}`,
  `--load-extension=${extensionPath}`,
  `--disable-extensions-except=${extensionPath}`,
  `--remote-debugging-port=${port}`,
  'about:blank'
], { stdio: 'ignore' });

let ws;
let msgId = 0;
const pending = new Map();

function send(method, params = {}) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`timeout: ${method}`));
      }
    }, 20000);
  });
}

async function evaluate(expression) {
  const res = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true
  });
  const payload = res.result || {};
  if (payload.exceptionDetails) {
    throw new Error('页面执行异常: ' + JSON.stringify(payload.exceptionDetails).slice(0, 800));
  }
  return payload.result ? payload.result.value : undefined;
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
}

async function main() {
  // 等待调试端口
  let pageTarget = null;
  for (let i = 0; i < 40 && !pageTarget; i++) {
    await sleep(500);
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
      pageTarget = list.find(t => t.type === 'page');
    } catch { /* 还没起来 */ }
  }
  if (!pageTarget) throw new Error('调试端口未就绪');

  // 找出扩展 id（新标签页的 favicon 指向扩展）
  let extId = null;
  for (let i = 0; i < 20 && !extId; i++) {
    await sleep(500);
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
      for (const t of list) {
        const m = (t.faviconUrl || '').match(/^chrome-extension:\/\/([a-p]{32})\//);
        if (m) { extId = m[1]; break; }
      }
    } catch { /* ignore */ }
    if (!extId) {
      // 兜底：直接列出全部目标里的扩展 url
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()).catch(() => []);
      for (const t of list) {
        const m = (t.url || '').match(/^chrome-extension:\/\/([a-p]{32})\//);
        if (m) { extId = m[1]; break; }
      }
    }
  }
  if (!extId) throw new Error('未取到扩展 id');
  console.log('扩展 id:', extId);

  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve } = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
    }
  };

  await send('Runtime.enable');
  await send('Page.enable');

  const pageUrl = `chrome-extension://${extId}/src/index.html`;
  await send('Page.navigate', { url: pageUrl });
  await sleep(2500);

  // 1. 造数据
  const seed = await evaluate(`(async () => {
    const stamp = Date.now().toString().slice(-5);
    const tool = await chrome.bookmarks.create({ parentId: '1', title: '工具' + stamp });
    const nas  = await chrome.bookmarks.create({ parentId: '1', title: 'NAS' + stamp });
    // 侧边栏只显示"非空"的文件夹，给两个文件夹各塞一个子书签，保证它们出现在侧边栏
    await chrome.bookmarks.create({ parentId: tool.id, title: '占位A', url: 'https://a.example/' + stamp });
    await chrome.bookmarks.create({ parentId: nas.id, title: '占位B', url: 'https://b.example/' + stamp });
    const bm1  = await chrome.bookmarks.create({ parentId: '1', title: '右键测试' + stamp, url: 'https://example.com/' + stamp });
    const bm2  = await chrome.bookmarks.create({ parentId: '1', title: '拖拽测试' + stamp, url: 'https://example.org/' + stamp });
    return { stamp, toolId: tool.id, nasId: nas.id, bm1: bm1.id, bm2: bm2.id };
  })()`);
  check('准备测试数据（2 个文件夹 + 2 个未分类书签）', !!seed && !!seed.bm1, seed);

  // 重新加载，让新数据出现在界面上
  await send('Page.reload');
  await sleep(2500);

  // 2. 右键 -> 移动到指定文件夹
  const ctx = await evaluate(`(async () => {
    const out = {};
    const cards = [...document.querySelectorAll('#bookmarks-list .bookmark-card')];
    out.cardCount = cards.length;
    const card = cards.find(c => c.dataset.id === '${seed.bm1}');
    if (!card) return { error: 'card-not-found', titles: cards.map(c => c.dataset.title) };

    const rect = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, clientX: rect.left + 20, clientY: rect.top + 10
    }));
    await new Promise(r => setTimeout(r, 150));

    const menu = document.querySelector('.custom-context-menu');
    out.menuVisible = !!menu && menu.style.display === 'block';
    const item = menu && menu.querySelector('.tm-menu-item-move');
    out.itemText = item ? item.textContent.trim() : null;
    if (!item) return { error: 'no-move-item', out };

    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 400));

    const dialog = document.getElementById('move-folder-dialog');
    out.dialogOpen = !!dialog && getComputedStyle(dialog).display !== 'none';
    const rows = [...document.querySelectorAll('#move-folder-list .tm-folder-row')];
    out.rowCount = rows.length;
    const target = rows.find(r => r.dataset.id === '${seed.nasId}');
    out.hasTargetRow = !!target;
    if (!target) return { error: 'no-target-row', out, titles: rows.map(r => r.dataset.title) };

    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 80));
    const confirmBtn = document.getElementById('move-folder-confirm');
    out.confirmEnabled = !!confirmBtn && !confirmBtn.disabled;
    confirmBtn.click();
    await new Promise(r => setTimeout(r, 500));

    out.dialogClosed = getComputedStyle(dialog).display === 'none';
    const node = (await chrome.bookmarks.get('${seed.bm1}'))[0];
    const parent = node ? (await chrome.bookmarks.get(node.parentId))[0] : null;
    out.realParentId = node ? node.parentId : null;
    out.realParentTitle = parent ? parent.title : null;
    return out;
  })()`);

  check('右键菜单出现"移动到指定文件夹"', ctx && ctx.itemText && ctx.itemText.length > 0, ctx);
  check('弹窗打开展示文件夹树', ctx && ctx.dialogOpen && ctx.rowCount > 2, ctx);
  check('选中文件夹后可确认', ctx && ctx.confirmEnabled === true, ctx);
  check('确认后书签真的进入了目标文件夹', ctx && ctx.realParentId === seed.nasId, ctx);
  check('移动后弹窗自动关闭', ctx && ctx.dialogClosed === true, ctx);

  // 3. 拖拽到侧边栏文件夹
  const dragRes = await evaluate(`(async () => {
    const out = {};
    const card = [...document.querySelectorAll('#bookmarks-list .bookmark-card')]
      .find(c => c.dataset.id === '${seed.bm2}');
    if (!card) return { error: 'card-not-found' };
    const sidebarLi = document.querySelector('#categories-list li.folder-item[data-id="${seed.toolId}"]');
    if (!sidebarLi) return { error: 'folder-not-found', folders: [...document.querySelectorAll('#categories-list li.folder-item')].map(x => x.dataset.title) };

    // 展开侧边栏（默认是收起的：容器负 margin + aside 宽度 0）
    const container = document.getElementById('sidebar-container');
    container.classList.remove('collapsed');
    const asideEl = container.querySelector('aside');
    if (asideEl) {
      asideEl.classList.remove('collapsed');
      asideEl.style.display = 'block'; // 收起时页面脚本可能把它设为 display:none
    }
    // 子文件夹默认是折叠的（display:none），这里全部展开后才能拿到真实坐标
    document.querySelectorAll('#categories-list ul').forEach(ul => { ul.style.display = 'block'; });
    await new Promise(r => setTimeout(r, 500));

    const a = card.getBoundingClientRect();
    const b = sidebarLi.getBoundingClientRect();
    const from = { x: Math.round(a.left + a.width / 2), y: Math.round(a.top + a.height / 2) };
    const to = { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) };
    out.from = from; out.to = to;
    const aside = document.querySelector('#sidebar-container aside');
    out.diag = {
      liCount: document.querySelectorAll('#categories-list li.folder-item').length,
      liRect: { w: Math.round(b.width), h: Math.round(b.height), l: Math.round(b.left), t: Math.round(b.top) },
      asideStyle: aside ? { display: getComputedStyle(aside).display, width: getComputedStyle(aside).width, cls: aside.className } : null,
      containerStyle: { ml: getComputedStyle(container).marginLeft, display: getComputedStyle(container).display },
      innerWidth: window.innerWidth
    };

    card.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, clientX: from.x, clientY: from.y, button: 0, buttons: 1, pointerType: 'mouse'
    }));
    for (let i = 1; i <= 10; i++) {
      const x = Math.round(from.x + (to.x - from.x) * i / 10);
      const y = Math.round(from.y + (to.y - from.y) * i / 10);
      document.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'mouse'
      }));
    }
    out.hovered = !!document.querySelector('.tm-drop-hover');
    out.ghost = !!document.querySelector('.tm-drag-ghost');
    document.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, cancelable: true, clientX: to.x, clientY: to.y, button: 0, pointerType: 'mouse'
    }));
    await new Promise(r => setTimeout(r, 600));

    const node = (await chrome.bookmarks.get('${seed.bm2}'))[0];
    out.realParentId = node ? node.parentId : null;
    out.expected = '${seed.toolId}';
    out.leftovers = document.querySelectorAll('.tm-drag-ghost, .tm-drop-hover').length;
    return out;
  })()`);

  check('拖拽时源卡片有影子、目标文件夹高亮',
    dragRes && dragRes.ghost === true && dragRes.hovered === true, dragRes);
  check('拖到侧边栏文件夹后书签真的被移动',
    dragRes && dragRes.realParentId === seed.toolId, dragRes);
  check('拖拽结束后没有残留元素', dragRes && dragRes.leftovers === 0, dragRes);

  // 4. 外部新建文件夹后自动同步（模拟在 Edge 书签管理器里新建）
  //    注意：整个过程不刷新页面，只靠 chrome.bookmarks 事件
  const syncRes = await evaluate(`(async () => {
    const out = { stamp: '${seed.stamp}' };
    const name = '外部新建' + out.stamp;
    out.name = name;

    const iw = window.innerWidth;
    const asideEl = document.querySelector('#sidebar-container aside');
    out.sidebarVisible = !!asideEl && getComputedStyle(asideEl).display !== 'none';
    out.innerWidth = iw;

    const created = await chrome.bookmarks.create({ parentId: '1', title: name });
    out.createdId = created.id;
    // 等去抖 150ms + 渲染
    await new Promise(r => setTimeout(r, 900));

    const li = document.querySelector('#categories-list li.folder-item[data-id="' + created.id + '"]');
    out.sidebarHasNewFolder = !!li;
    out.sidebarTitle = li ? li.dataset.title : null;
    // 空文件夹也应该出现在侧边栏（之前的逻辑会把它过滤掉）
    out.isLeaf = !created.children;
    return out;
  })()`);

  check('侧边栏可见（用于同步断言）', syncRes && syncRes.sidebarVisible === true, syncRes);
  check('Edge 中新建的空文件夹会自动出现在侧边栏（无需刷新）',
    syncRes && syncRes.sidebarHasNewFolder === true, syncRes);
  check('侧边栏标题与书签真实标题一致',
    syncRes && syncRes.sidebarTitle === syncRes.name, syncRes);

  // 5. 侧边栏空白处右键 -> 新建书签文件夹
  const sidebarNew = await evaluate(`(async () => {
    const out = { stamp: '${seed.stamp}' };
    const name = '侧边栏新建' + out.stamp;
    out.name = name;

    const list = document.getElementById('categories-list');
    const r = list.getBoundingClientRect();
    list.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 10), clientY: Math.round(r.bottom - 6)
    }));
    await new Promise(r2 => setTimeout(r2, 120));

    const menu = document.querySelector('.tm-empty-space-menu');
    out.menuShown = !!menu;
    out.menuText = menu ? menu.textContent.trim() : null;
    if (!menu) return out;

    [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('新建书签文件夹')).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r2 => setTimeout(r2, 250));

    const dialog = document.getElementById('tm-new-folder-dialog');
    out.dialogOpen = !!dialog && getComputedStyle(dialog).display !== 'none';
    out.hint = (document.getElementById('tm-new-folder-hint') || {}).textContent || '';
    if (!dialog) return out;

    const input = document.getElementById('tm-new-folder-name');
    input.value = name;
    document.getElementById('tm-new-folder-confirm').click();
    await new Promise(r2 => setTimeout(r2, 900));

    out.dialogClosed = getComputedStyle(dialog).display === 'none';

    // 真的写进 Edge 书签了吗
    const rootChildren = await chrome.bookmarks.getChildren('1');
    const found = rootChildren.find(n => n.title === name);
    out.written = !!found;
    out.writtenId = found ? found.id : null;
    out.writtenParent = found ? found.parentId : null;

    // 界面上是否同步出现
    const li = found
      ? document.querySelector('#categories-list li.folder-item[data-id="' + found.id + '"]')
      : null;
    out.sidebarHasNewFolder = !!li;
    out.cleanupId = found ? found.id : null;
    return out;
  })()`);

  check('左侧栏空白处右键弹出"新建书签文件夹"菜单',
    sidebarNew && sidebarNew.menuShown === true && (sidebarNew.menuText || '').length > 0, sidebarNew);
  check('点击后打开新建文件夹弹窗并显示创建位置',
    sidebarNew && sidebarNew.dialogOpen === true && (sidebarNew.hint || '').length > 0, sidebarNew);
  check('新建的文件夹真的写入 Edge 书签根目录',
    sidebarNew && sidebarNew.written === true && sidebarNew.writtenParent === '1', sidebarNew);
  check('新建后侧边栏立刻同步显示该文件夹',
    sidebarNew && sidebarNew.sidebarHasNewFolder === true, sidebarNew);
  check('新建完成后弹窗自动关闭',
    sidebarNew && sidebarNew.dialogClosed === true, sidebarNew);

  // 6. 主区域空白处右键 -> 新建书签文件夹（建在当前浏览的文件夹里）
  const contentNew = await evaluate(`(async () => {
    const out = { stamp: '${seed.stamp}' };
    const name = '主区新建' + out.stamp;
    out.name = name;

    const list = document.getElementById('bookmarks-list');
    out.parentId = list ? list.dataset.parentId : null;

    const zone = document.querySelector('.bookmarks-container') || list;
    const r = zone.getBoundingClientRect();
    zone.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(r.left + r.width - 8), clientY: Math.round(r.top + r.height - 8)
    }));
    await new Promise(r2 => setTimeout(r2, 120));

    const menu = document.querySelector('.tm-empty-space-menu');
    out.menuShown = !!menu;
    if (!menu) return out;

    [...menu.querySelectorAll('.custom-context-menu-item')].find(i => i.textContent.includes('新建书签文件夹')).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r2 => setTimeout(r2, 250));

    const input = document.getElementById('tm-new-folder-name');
    out.dialogOpen = !!input && getComputedStyle(document.getElementById('tm-new-folder-dialog')).display !== 'none';
    input.value = name;
    document.getElementById('tm-new-folder-confirm').click();
    await new Promise(r2 => setTimeout(r2, 900));

    const children = await chrome.bookmarks.getChildren(out.parentId);
    const found = children.find(n => n.title === name);
    out.written = !!found;
    out.writtenId = found ? found.id : null;
    out.writtenParent = found ? found.parentId : null;
    out.cleanupId = found ? found.id : null;
    return out;
  })()`);

  check('主界面空白处右键也能弹出新建菜单', contentNew && contentNew.menuShown === true, contentNew);
  check('主界面新建的文件夹落在当前浏览的文件夹内',
    contentNew && contentNew.written === true && contentNew.writtenParent === contentNew.parentId, contentNew);

  // 7. 清理测试数据
  await evaluate(`(async () => {
    const ids = ['${seed.bm1}', '${seed.bm2}', '${seed.toolId}', '${seed.nasId}',
      '${(syncRes && syncRes.createdId) || ''}',
      '${(sidebarNew && sidebarNew.cleanupId) || ''}',
      '${(contentNew && contentNew.cleanupId) || ''}'].filter(Boolean);
    for (const id of ids) {
      try { await chrome.bookmarks.removeTree(id); } catch (e) {}
    }
    return true;
  })()`).catch(() => {});
}

try {
  await main();
} catch (error) {
  console.error('E2E 运行失败:', error.message);
  results.push({ name: 'E2E 运行', ok: false, detail: error.message });
} finally {
  try { ws && ws.close(); } catch { /* ignore */ }
  edge.kill();
  await sleep(400);
  const failed = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} 通过`);
  process.exit(failed ? 1 : 0);
}
