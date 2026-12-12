// 生成拖拽功能的隔离测试页（不依赖扩展环境，只测拖拽/落点/移动调用）
// 用法：node test/build-harness.mjs && 用无头 Edge 打开生成的 harness.html
import fs from 'node:fs';
import path from 'node:path';

const dir = import.meta.dirname;
const src = fs.readFileSync(path.join(dir, '..', 'src', 'script.js'), 'utf8');

const startMark = '/* ---------- chrome.bookmarks Promise 封装 ---------- */';
const endMark = '/* ---------- 右键"移动到指定文件夹"弹窗 ---------- */';
const dragCode = src.slice(src.indexOf(startMark), src.indexOf(endMark));

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>GitMark 拖拽测试</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 16px; }
  #bookmarks-list { display: grid; grid-template-columns: repeat(3, 190px); gap: 16px; width: 620px; }
  .card { display: block; height: 48px; background: #eee; border-radius: 8px; padding: 6px; box-sizing: border-box; }
  .bookmark-folder { background: #f4f4f5; }
  #categories-list { list-style: none; padding: 0; margin: 0 0 24px; }
  #categories-list li { padding: 8px 12px; width: 160px; background: #f9fafb; border-radius: 8px; margin-bottom: 6px; cursor: pointer; }
  .card.tm-drag-source { opacity: .35; }
  .tm-drag-ghost { position: fixed; pointer-events: none; }
  .tm-drop-hover { outline: 2px dashed #10b981; }
</style>
</head>
<body>
<ul id="categories-list">
  <li class="folder-item" data-id="20" data-title="工具"><span>工具</span></li>
  <li class="folder-item" data-id="30" data-title="素材"><span>素材</span></li>
</ul>

<div class="bookmarks-container">
  <div id="bookmarks-list" data-parent-id="1">
    <a class="bookmark-card card" data-id="101" data-parent-id="1" data-title="未分类A" href="#">未分类A</a>
    <a class="bookmark-card card" data-id="102" data-parent-id="1" data-title="未分类B" href="#">未分类B</a>
    <a class="bookmark-card card" data-id="103" data-parent-id="1" data-title="未分类C" href="#">未分类C</a>
    <a class="bookmark-card card" data-id="104" data-parent-id="1" data-title="未分类D" href="#">未分类D</a>
    <div class="bookmark-folder card" data-id="30" data-parent-id="1" data-title="素材">素材（网格内文件夹）</div>
  </div>
</div>

<pre id="results">running…</pre>

<script>
// ---------- 桩：模拟扩展环境 ----------
const TM_DRAG_THRESHOLD = 6;
let tmDragState = null, tmDragDropTarget = null, tmDragBound = false;
let tmMoveTarget = null, tmMoveTargetParentId = null, tmPickerSelected = null;
let suppressClickUntil = 0;
window.log = { move: [], reorder: [], display: [], toast: [] };
window.getLocalizedMessage = (k) => '[' + k + ']';
window.Utilities = { showToast: (m) => log.toast.push(m) };
window.bookmarksCache = { delete() {}, data: new Map() };
window.updateBookmarksDisplay = async (pid) => { log.display.push(pid); };
window.showMovingFeedback = () => {};
window.hideMovingFeedback = () => {};
window.showSuccessFeedback = () => {};
window.showErrorFeedback = () => {};
window.highlightBookmark = () => {};
window.syncBookmarkOrder = () => {};
window.moveBookmark = (id, parent, index) => { log.reorder.push({ id, parent, index }); return Promise.resolve(); };

window.chrome = {
  runtime: { lastError: null },
  i18n: { getMessage: (k, subs) => k + ':' + (subs || []).join('|') },
  bookmarks: {
    get(id, cb) {
      const known = { '101': '1', '102': '1', '103': '1', '104': '1', '30': '1' };
      cb && cb([{ id, title: 'x', parentId: known[id] || '1', url: id === '30' ? undefined : 'https://x' }]);
    },
    getChildren(id, cb) { cb && cb([]); },
    move(id, info, cb) {
      log.move.push({ id, info });
      cb && cb({ id, index: info.index, parentId: info.parentId });
    }
  }
};
</script>

<script>
${dragCode}
</script>

<script>
// ---------- 端到端拖拽模拟 ----------
function center(el) {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
}

function drag(fromEl, toEl, steps = 8) {
  const a = center(fromEl);
  const b = toEl ? center(toEl) : a;
  fromEl.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, cancelable: true, clientX: a.x, clientY: a.y, button: 0, buttons: 1, pointerType: 'mouse'
  }));
  for (let i = 1; i <= steps; i++) {
    const x = Math.round(a.x + (b.x - a.x) * i / steps);
    const y = Math.round(a.y + (b.y - a.y) * i / steps);
    document.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'mouse'
    }));
  }
  document.dispatchEvent(new PointerEvent('pointerup', {
    bubbles: true, cancelable: true, clientX: b.x, clientY: b.y, button: 0, pointerType: 'mouse'
  }));
  return { from: a, to: b };
}

const results = [];
function check(name, condition, detail) {
  results.push((condition ? '✓ ' : '✗ ') + name + (condition || !detail ? '' : '  → ' + detail));
}

const tick = () => new Promise(r => setTimeout(r, 30));

window.addEventListener('error', (e) => {
  document.getElementById('results').textContent = '脚本错误: ' + e.message;
});

(async () => {
  try {
  initializeBookmarkDragDrop();

  // 1. 未分类书签 -> 侧边栏文件夹
  drag(document.querySelector('[data-id="101"]'), document.querySelector('#categories-list li[data-id="20"]'));
  await tick();
  const move1 = window.log.move[0];
  check('拖到侧边栏文件夹写入 parentId', !!move1 && move1.info && move1.info.parentId === '20',
    JSON.stringify(move1));

  // 2. 未分类书签 -> 网格里的文件夹卡片
  window.log.move.length = 0;
  drag(document.querySelector('[data-id="102"]'), document.querySelector('.bookmark-folder[data-id="30"]'));
  await tick();
  const move2 = window.log.move[0];
  check('拖到网格文件夹卡片写入 parentId', !!move2 && move2.info && move2.info.parentId === '30',
    JSON.stringify(move2));

  // 3. 列表内拖动 -> 只调整顺序
  window.log.move.length = 0;
  window.log.reorder.length = 0;
  const third = document.querySelector('[data-id="103"]');
  drag(third, document.querySelector('[data-id="101"]'));
  await tick();
  check('列表内拖动走排序逻辑', window.log.reorder.length === 1 && window.log.move.length === 0,
    JSON.stringify({ reorder: window.log.reorder, move: window.log.move }));

  // 4. 不能拖到自己身上
  window.log.move.length = 0;
  drag(document.querySelector('[data-id="104"]'), document.querySelector('[data-id="104"]'));
  await tick();
  check('拖到自己身上不触发移动', window.log.move.length === 0, JSON.stringify(window.log.move));

  // 5. 拖拽结束清理干净
  check('拖拽影子与高亮已清理',
    document.querySelectorAll('.tm-drag-ghost').length === 0 &&
    document.querySelectorAll('.tm-drop-hover').length === 0 &&
    !document.body.classList.contains('tm-dragging'));

  // 6. 拖拽后短暂屏蔽点击
  check('拖拽后屏蔽同位点击', suppressClickUntil > Date.now() - 1000);

  // 7. 成功提示
  check('移动成功后给出 toast 提示', window.log.toast.length > 0, JSON.stringify(window.log.toast));

  document.getElementById('results').textContent = results.join('\\n');
  document.title = 'DONE ' + results.filter(r => r.startsWith('✓')).length + '/' + results.length;
  } catch (err) {
    document.getElementById('results').textContent = '异常: ' + (err && err.stack || err);
  }
})();
</script>
</body>
</html>
`;

fs.writeFileSync(path.join(dir, 'harness.html'), html, 'utf8');
console.log('harness.html generated');
