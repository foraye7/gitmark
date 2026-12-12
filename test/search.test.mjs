// 侧栏书签搜索验证：模糊匹配（标题 / 网址 / 目录路径）、实时过滤、空状态、清空恢复
// 运行：node test/search.test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9421;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-search-'));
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
  if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 900));
  return res.result?.result?.value;
};

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok: !!ok });
  console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : '  → ' + JSON.stringify(detail)}`);
}

// 在页面里输入的通用片段
const typeQuery = (q) => `(async () => {
  const input = document.getElementById('sidebar-search-input');
  input.value = ${JSON.stringify(q)};
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise(r => setTimeout(r, 400));
  return {
    cards: [...document.querySelectorAll('#bookmarks-list .bookmark-card')].map(c => c.dataset.title),
    folders: [...document.querySelectorAll('#bookmarks-list .bookmark-folder')].map(c => c.dataset.title),
    summary: (document.getElementById('folder-name') || {}).textContent || '',
    empty: !!document.querySelector('.tm-search-empty'),
    emptyTitle: (document.querySelector('.tm-search-empty-title') || {}).textContent || '',
    parentId: document.getElementById('bookmarks-list').dataset.parentId,
    hasValue: document.getElementById('sidebar-search').classList.contains('has-value')
  };
})()`;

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

  // 造数据：两级文件夹 + 分散的书签
  const seed = await evaluate(`(async () => {
    const stamp = Date.now().toString().slice(-5);
    const tool = await chrome.bookmarks.create({ parentId: '1', title: '工具' + stamp });
    const front = await chrome.bookmarks.create({ parentId: tool.id, title: '前端' + stamp });
    await chrome.bookmarks.create({ parentId: front.id, title: 'React 官方文档 ' + stamp, url: 'https://react.dev/' + stamp });
    await chrome.bookmarks.create({ parentId: front.id, title: 'Vue 文档 ' + stamp, url: 'https://cn.vuejs.org/' + stamp });
    const nas = await chrome.bookmarks.create({ parentId: '1', title: 'NAS' + stamp });
    await chrome.bookmarks.create({ parentId: nas.id, title: '群晖 DSM ' + stamp, url: 'http://192.168.1.8:5000/' + stamp });
    await chrome.bookmarks.create({ parentId: '1', title: '百度一下 ' + stamp, url: 'https://www.baidu.com/' + stamp });
    return { stamp, toolId: tool.id, frontId: front.id, nasId: nas.id };
  })()`);

  await send('Page.reload');
  await sleep(2800);
  await evaluate(`(async () => {
    const c = document.getElementById('sidebar-container');
    c.classList.remove('collapsed');
    const a = c.querySelector('aside');
    if (a) { a.classList.remove('collapsed'); a.style.display = ''; }
    await new Promise(r => setTimeout(r, 300));
    return true;
  })()`);

  // 1. 搜索框是否存在、位置是否在 logo 与文件夹列表之间
  const layout = await evaluate(`(() => {
    const box = document.getElementById('sidebar-search');
    const logo = document.getElementById('sidebar-logo');
    const list = document.getElementById('categories-list');
    if (!box) return { error: 'no-search-box' };
    const b = box.getBoundingClientRect();
    const l = logo.getBoundingClientRect();
    const c = list.getBoundingClientRect();
    const input = document.getElementById('sidebar-search-input');
    return {
      betweenLogoAndList: b.top >= l.bottom - 1 && b.bottom <= c.top + 1,
      width: Math.round(b.width),
      rightGap: Math.round(c.right - b.right),
      inputRightGap: Math.round(input.getBoundingClientRect().right - b.right),
      sidebarWidth: Math.round(document.querySelector('aside.custom-width').getBoundingClientRect().width),
      height: Math.round(b.height),
      placeholder: input.getAttribute('placeholder'),
      inputValue: input.value
    };
  })()`);
  check('侧栏出现书签搜索框', !layout.error && layout.width > 100, layout);
  check('搜索框位置在 logo 与文件夹列表之间', layout.betweenLogoAndList === true, layout);
  check('搜索框与文件夹列表左右对齐（宽度贴合侧栏内容区）',
    Math.abs(layout.rightGap) <= 2 && Math.abs(layout.inputRightGap) <= 2, layout);
  check('占位文字已本地化', (layout.placeholder || '').includes('搜索'), layout.placeholder);

  // 2. 按标题模糊搜索
  const byTitle = await evaluate(typeQuery('react'));
  check('按标题关键词过滤出唯一结果',
    byTitle.cards.length === 1 && byTitle.cards[0].startsWith('React'), byTitle.cards);
  check('结果摘要显示关键词与数量',
    byTitle.summary.includes('react') && byTitle.summary.includes('1'), byTitle.summary);

  // 3. 按网址搜索（含端口号）
  const byUrl = await evaluate(typeQuery('5000'));
  check('按网址片段也能命中',
    byUrl.cards.length === 1 && byUrl.cards[0].startsWith('群晖'), byUrl.cards);

  // 4. 模糊（子序列）匹配
  const bySub = await evaluate(typeQuery('rct'));
  check('模糊子序列匹配（rct → React）',
    bySub.cards.some((t) => t.startsWith('React')), bySub.cards);

  // 5. 多关键词 AND + 目录路径匹配
  const byPath = await evaluate(typeQuery('前端 vue'));
  check('多关键词 AND 且能命中目录名（前端 vue）',
    byPath.cards.length === 1 && byPath.cards[0].startsWith('Vue'), byPath.cards);

  // 6. 匹配文件夹
  const byFolder = await evaluate(typeQuery('NAS'));
  check('文件夹名命中时出现文件夹卡片',
    byFolder.folders.some((t) => t.startsWith('NAS')), byFolder.folders);

  // 7. 无结果 -> 空状态
  const noHit = await evaluate(typeQuery('zzzz-不存在-9999'));
  check('无匹配时显示空状态', noHit.empty === true, noHit);
  check('空状态有明确提示文案', (noHit.emptyTitle || '').length > 0, noHit.emptyTitle);
  check('无匹配时不显示任何卡片', noHit.cards.length === 0, noHit.cards);

  // 8. 清空恢复
  const restored = await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    const before = document.getElementById('bookmarks-list').dataset.parentId;
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    return {
      cards: [...document.querySelectorAll('#bookmarks-list .bookmark-card')].map(c => c.dataset.title),
      folders: [...document.querySelectorAll('#bookmarks-list .bookmark-folder')].map(c => c.dataset.title),
      empty: !!document.querySelector('.tm-search-empty'),
      summary: (document.getElementById('folder-name') || {}).textContent || '',
      parentId: document.getElementById('bookmarks-list').dataset.parentId,
      parentBefore: before,
      hasValue: document.getElementById('sidebar-search').classList.contains('has-value'),
      clearBtnVisible: getComputedStyle(document.getElementById('sidebar-search-clear')).display !== 'none'
    };
  })()`);
  check('清空关键词后恢复显示全部书签', !restored.empty && restored.cards.length >= 1, restored);
  check('清空后搜索摘要被移除（恢复面包屑）',
    !restored.summary.includes('搜索'), restored.summary);
  check('清空后当前文件夹未被打乱', restored.parentId === restored.parentBefore, restored);
  check('清空后清除按钮隐藏', restored.clearBtnVisible === false, restored);

  // 9. 点清除按钮也能恢复 + 实时性（不刷新页面）
  const clearBtn = await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = 'baidu';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 350));
    const during = document.querySelectorAll('#bookmarks-list .bookmark-card').length;
    const clearVisible = getComputedStyle(document.getElementById('sidebar-search-clear')).display !== 'none';
    document.getElementById('sidebar-search-clear').click();
    await new Promise(r => setTimeout(r, 450));
    return {
      during,
      clearVisible,
      afterValue: input.value,
      afterEmpty: !!document.querySelector('.tm-search-empty'),
      hydrated: location.href.includes('index.html')
    };
  })()`);
  check('输入过程中出现清除按钮', clearBtn.clearVisible === true, clearBtn);
  check('点清除按钮清空关键词并恢复列表',
    clearBtn.afterValue === '' && clearBtn.afterEmpty === false && clearBtn.hydrated === true, clearBtn);

  // 10. 搜索结果卡片沿用原样式
  const style = await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    input.value = 'react';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
    const card = document.querySelector('#bookmarks-list .bookmark-card');
    if (!card) return { error: 'no-card' };
    const cs = getComputedStyle(card);
    return {
      className: card.className,
      hasFavicon: !!card.querySelector('.favicon img'),
      borderRadius: cs.borderRadius,
      parentIdUnchanged: document.getElementById('bookmarks-list').dataset.parentId
    };
  })()`);
  check('结果卡片沿用原有卡片样式（class + favicon）',
    style.className.includes('bookmark-card') && style.className.includes('card') && style.hasFavicon === true, style);

  // 清理
  await evaluate(`(async () => {
    const input = document.getElementById('sidebar-search-input');
    if (input) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
    await new Promise(r => setTimeout(r, 200));
    for (const id of ['${seed.toolId}', '${seed.nasId}']) {
      try { await chrome.bookmarks.removeTree(id); } catch (e) {}
    }
    const kids = await chrome.bookmarks.getChildren('1');
    for (const k of kids) {
      if (k.title && k.title.startsWith('百度一下')) { try { await chrome.bookmarks.remove(k.id); } catch (e) {} }
    }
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
