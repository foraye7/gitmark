// 轻量级逻辑测试：验证"移动到指定文件夹"的核心逻辑（不依赖真实浏览器）
// 运行：node test/move-core.test.mjs
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import assert from 'node:assert';

const root = import.meta.dirname;
const coreCode = fs.readFileSync(path.join(root, '..', 'src', 'script.js'), 'utf8');
const startMark = '/* ---------- chrome.bookmarks Promise 封装 ---------- */';
const endMark = '/* ---------- 拖拽：初始化 ---------- */';
const core = coreCode.slice(coreCode.indexOf(startMark), coreCode.indexOf(endMark));

// ---- 伪造书签树 ----
function makeBookmarks() {
  const nodes = {
    '1': { id: '1', title: '收藏夹', parentId: '0', index: 0, children: ['10', '20', '30', '101'] },
    '2': { id: '2', title: '其他书签', parentId: '0', index: 1, children: [] },
    '10': { id: '10', title: '未分类书签A', parentId: '1', index: 0, url: 'https://a.com' },
    '20': { id: '20', title: '工具', parentId: '1', index: 1 },
    '30': { id: '30', title: '素材', parentId: '1', index: 2 },
    '31': { id: '31', title: '素材子夹', parentId: '30', index: 0 },
    '101': { id: '101', title: '未分类书签B', parentId: '1', index: 3, url: 'https://b.com' }
  };
  return nodes;
}

function createEnv() {
  const nodes = makeBookmarks();
  const calls = { move: [], moved: [], display: [], toast: [] };

  const chrome = {
    runtime: { lastError: null },
    i18n: {
      getMessage(key, subs) {
        const map = {
          moveToFolderSuccess: (s) => `moved ${s[0]} -> ${s[1]}`,
          bookmarkAlreadyInFolder: () => 'already',
          cannotMoveFolderIntoItself: () => 'cycle',
          moveToFolderFailed: () => 'failed'
        };
        const fn = map[key];
        if (!fn) return '';
        return typeof fn === 'function' ? fn(subs || []) : fn;
      }
    },
    bookmarks: {
      get(id, cb) {
        const node = nodes[id];
        if (!node) {
          chrome.runtime.lastError = { message: 'not found' };
          cb && cb([]);
          chrome.runtime.lastError = null;
          return;
        }
        cb && cb([{ ...node }]);
      },
      getChildren(id, cb) {
        const children = (nodes[id]?.children || []).map(cid => ({ ...nodes[cid] }));
        cb && cb(children);
      },
      move(id, info, cb) {
        calls.move.push({ id, info });
        const node = nodes[id];
        if (info.parentId && nodes[info.parentId] && !nodes[info.parentId].children) {
          nodes[info.parentId].children = [];
        }
        if (info.parentId) {
          const oldParent = nodes[node.parentId];
          oldParent.children = oldParent.children.filter(c => c !== id);
          if (!nodes[info.parentId].children) nodes[info.parentId].children = [];
          nodes[info.parentId].children.splice(info.index, 0, id);
          node.parentId = info.parentId;
        }
        calls.moved.push({ id, info, childrenAfter: nodes[info.parentId || node.parentId].children.slice() });
        cb && cb({ ...node, index: info.index });
      }
    }
  };

  const context = {
    chrome,
    $state: { nodes, calls },
    getLocalizedMessage: (key) => `[${key}]`,
    Utilities: { showToast: (msg) => calls.toast.push(msg) },
    bookmarksCache: { delete() {}, data: new Map() },
    updateBookmarksDisplay: async (parentId) => { calls.display.push(parentId); },
    // [侧栏书签搜索] moveBookmarkToFolder 会看这两个状态，sandbox 里补上默认值
    tmSearchActive: false,
    tmSearchQuery: '',
    tmRunBookmarkSearch: async () => {},
    document: {
      getElementById: () => ({ dataset: { parentId: '1' } })
    },
    console
  };
  vm.createContext(context);
  vm.runInContext(core, context);
  return context;
}

const tests = [];
function test(name, fn) { tests.push([name, fn]); }

test('未分类书签移动到文件夹：move 带上 parentId 与末尾索引', async () => {
  const env = createEnv();
  const ok = await env.moveBookmarkToFolder('101', '20', '工具');
  assert.strictEqual(ok, true);
  const call = JSON.parse(JSON.stringify(env.$state.calls.move[0]));
  assert.deepStrictEqual(call, { id: '101', info: { parentId: '20', index: 0 } });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(env.$state.calls.moved[0].childrenAfter)), ['101']);
  assert.strictEqual(env.$state.nodes['101'].parentId, '20');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(env.$state.calls.display)), ['1'], '应刷新原来所在的文件夹');
  assert.match(env.$state.calls.toast[0], /moved 未分类书签B -> 工具/);
});

test('已在该文件夹时不做任何移动', async () => {
  const env = createEnv();
  const ok = await env.moveBookmarkToFolder('101', '1', '收藏夹');
  assert.strictEqual(ok, false);
  assert.strictEqual(env.$state.calls.move.length, 0);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(env.$state.calls.toast)), ['[bookmarkAlreadyInFolder]']);
});

test('文件夹不能移动到自己的子文件夹', async () => {
  const env = createEnv();
  await assert.rejects(() => env.moveBookmarkToFolder('30', '31', '素材子夹'), /cannotMoveFolderIntoItself/);
  assert.strictEqual(env.$state.calls.move.length, 0);
});

test('目标文件夹 id 为空时抛错', async () => {
  const env = createEnv();
  await assert.rejects(() => env.moveBookmarkToFolder('101', '', ''));
});

test('拖到列表中的位置：计算插入下标（3 列网格）', async () => {
  const rects = {
    a: { left: 0, top: 0, width: 100, height: 40 },
    b: { left: 110, top: 0, width: 100, height: 40 },
    c: { left: 220, top: 0, width: 100, height: 40 },
    d: { left: 0, top: 50, width: 100, height: 40 }
  };
  const el = (k) => ({ dataset: { id: k }, getBoundingClientRect: () => rects[k] });
  const cards = [el('a'), el('b'), el('c'), el('d')];
  const dragged = el('z'); // 拖拽中的卡片不在列表里

  const env = createEnv();
  vm.runInContext(fs.readFileSync(path.join(root, '..', 'src', 'script.js'), 'utf8')
    .match(/function computeBookmarkDropIndex[\s\S]*?\n\}\n/)[0], env);

  // 指针在 b 的左半边 -> 插到 b 之前（下标 1）
  assert.strictEqual(env.computeBookmarkDropIndex(cards, dragged, 120, 20), 1);
  // 指针在 b 的右半边 -> 插到 b 之后（下标 2）
  assert.strictEqual(env.computeBookmarkDropIndex(cards, dragged, 200, 20), 2);
  // 指针在最左下角 -> 插到 a 之前（下标 0）
  assert.strictEqual(env.computeBookmarkDropIndex(cards, dragged, 1, 1), 0);
  // 指针在 d 的右半边 -> 末尾（下标 4）
  assert.strictEqual(env.computeBookmarkDropIndex(cards, dragged, 95, 70), 4);
});

let failed = 0;
for (const [name, fn] of tests) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`  ✗ ${name}\n    ${error.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} 通过`);
process.exit(failed ? 1 : 0);
