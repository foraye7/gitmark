// GitMark v1.250 改动验证：品牌/主题色/新建书签/删除本地壁纸/关于页/书签整理移除
// 运行：node test/gitmark.test.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const extensionPath = process.env.TM_EXT_PATH || path.resolve(import.meta.dirname, '..');
const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const port = 9424;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-gm-'));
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
  await sleep(3200);

  // 1. 品牌 / 欢迎语 / logo / 版本
  const brand = await evaluate(`(() => {
    const manifest = chrome.runtime.getManifest();
    const title = document.getElementById('logo-title');
    const sidebarLogo = document.getElementById('logo-image');
    const bodyText = document.body.innerText;
    return {
      manifestName: manifest.name,
      version: manifest.version,
      sidebarTitle: title ? title.textContent : null,
      sidebarLogoSrc: sidebarLogo ? sidebarLogo.getAttribute('src') : null,
      welcome: (document.getElementById('welcome-message') || {}).textContent || '',
      hasUpstreamWord: new RegExp('tab' + 'mark', 'i').test(bodyText),
      storedName: localStorage.getItem('userName')
    };
  })()`);
  check('manifest 名称改为 GitMark', brand.manifestName && brand.manifestName.includes('GitMark'), brand.manifestName);
  check('manifest 版本为 1.252', brand.version === '1.252', brand.version);
  check('侧栏标题改为 GitMark', brand.sidebarTitle === 'GitMark', brand.sidebarTitle);
  check('侧栏 logo 换成提供的 GitMark 图标', (brand.sidebarLogoSrc || '').includes('gitmark-icon'), brand.sidebarLogoSrc);
  check('欢迎语默认称呼为 GitMark', brand.welcome.includes('GitMark'), brand.welcome);
  check('页面可见文案中不再出现上游品牌词', brand.hasUpstreamWord === false, brand.hasUpstreamWord);

  // 2. 主题色：打开设置，读选中 Tab 的背景色（logo 橙红 #f2542d -> rgb(242,84,45)）
  const theme = await evaluate(`(async () => {
    document.querySelector('.settings-icon a').click();
    await new Promise(r => setTimeout(r, 600));
    const activeTab = document.querySelector('.settings-tab-button.active');
    const panel = document.getElementById('settings-sidebar');
    return {
      panelOpen: panel.classList.contains('open'),
      activeTabBg: activeTab ? getComputedStyle(activeTab).backgroundColor : null,
      activeTabText: activeTab ? activeTab.textContent.trim() : null,
      primaryVar: getComputedStyle(document.documentElement).getPropertyValue('--primary-color').trim()
    };
  })()`);
  check('设置面板可打开', theme.panelOpen === true, theme);
  check('选中的设置 Tab 改为 logo 橙红色',
    theme.activeTabBg === 'rgb(242, 84, 45)', theme.activeTabBg);
  check('主题色变量已切换为橙红', theme.primaryVar.toLowerCase() === '#f2542d', theme.primaryVar);

  // 3. 关于 / 赞赏 / 书签整理
  const about = await evaluate(`(async () => {
    document.querySelector('[data-tab="about"]').click();
    await new Promise(r => setTimeout(r, 300));
    const aboutContent = document.getElementById('about-settings');
    const logo = aboutContent.querySelector('.about-logo');
    const donate = document.getElementById('donate-settings');
    return {
      versionText: (aboutContent.querySelector('.about-version') || {}).textContent || '',
      logoImg: logo ? logo.getAttribute('src') : null,
      links: aboutContent.querySelectorAll('a').length,
      hasTwitterText: /twitter/i.test(aboutContent.innerText),
      hasEmail: /@/.test(aboutContent.innerText) || !!aboutContent.querySelector('a[href^="mailto:"]'),
      hasOfficial: /official|官网/i.test(aboutContent.innerText),
      donateHref: (donate.querySelector('.donate-list-button') || {}).href || '',
      qrcodeSrc: (donate.querySelector('.donate-qrcode') || {}).getAttribute('src') || '',
      descriptionText: (aboutContent.querySelector('.about-description') || {}).textContent || '',
      projectLink: (() => {
        const a = aboutContent.querySelector('.about-project-link');
        return a ? { href: a.getAttribute('href'), target: a.getAttribute('target'), text: a.textContent.trim() } : null;
      })(),
      hasCleanupTab: !!document.querySelector('[data-tab="bookmark-management"]')
    };
  })()`);
  check('关于页版本号正确显示', /1\.252/.test(about.versionText), about.versionText);
  check('关于页 logo 换成完整 GitMark 字标', (about.logoImg || '').includes('gitmark-logo'), about.logoImg);
  check('关于页删除了 Twitter/邮箱/反馈/官网等外链',
    !about.hasTwitterText && !about.hasEmail && !about.hasOfficial, about);
  check('关于页只保留项目地址一个链接', about.links === 1, about.links);
  check('项目地址指向 foraye7/gitmark 并在新窗口打开',
    !!about.projectLink
      && about.projectLink.href === 'https://github.com/foraye7/gitmark'
      && about.projectLink.target === '_blank',
    about.projectLink);
  check('关于页简介写明是上游二创',
    /二创/.test(about.descriptionText || '') && /Alanrk\/TabMark-Bookmark-New-Tab/.test(about.descriptionText || ''),
    (about.descriptionText || '').slice(0, 40));
  check('赞赏列表链接改为 kdocs',
    about.donateHref === 'https://www.kdocs.cn/l/cfZiFhoPf3nu', about.donateHref);
  check('赞赏二维码图片已替换', (about.qrcodeSrc || '').includes('wechat-donate'), about.qrcodeSrc);
  check('设置中的书签整理入口已删除', about.hasCleanupTab === false, about.hasCleanupTab);

  // 4. 空白区域右键 -> 新建书签 / 新建书签文件夹 两项
  const emptyMenu = await evaluate(`(async () => {
    // 关掉设置
    document.getElementById('settings-sidebar').classList.remove('open');
    window.alert = () => {}; // 防止壁纸删除提示阻塞
    const zone = document.querySelector('.bookmarks-container');
    const r = zone.getBoundingClientRect();
    zone.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(r.right - 10), clientY: Math.round(r.bottom - 10)
    }));
    await new Promise(r2 => setTimeout(r2, 200));
    const menu = document.querySelector('.tm-empty-space-menu');
    return {
      shown: !!menu,
      items: menu ? [...menu.querySelectorAll('.custom-context-menu-item')].map(i => i.textContent.trim()) : []
    };
  })()`);
  check('空白区右键菜单同时有两项', emptyMenu.shown === true && emptyMenu.items.length === 2, emptyMenu);
  check('菜单包含「新建书签」', emptyMenu.items.some(t => t.includes('新建书签') && !t.includes('文件夹')), emptyMenu.items);
  check('菜单保留「新建书签文件夹」', emptyMenu.items.some(t => t.includes('新建书签文件夹')), emptyMenu.items);

  // 5. 新建书签 -> 真写进浏览器书签
  const created = await evaluate(`(async () => {
    const stamp = Date.now().toString().slice(-6);
    const menu = document.querySelector('.tm-empty-space-menu');
    const item = [...menu.querySelectorAll('.custom-context-menu-item')]
      .find(i => i.textContent.trim() === chrome.i18n.getMessage('newBookmark'));
    if (!item) return { error: 'no-item' };
    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(r => setTimeout(r, 250));

    const dialog = document.getElementById('tm-new-bookmark-dialog');
    const opened = !!dialog && getComputedStyle(dialog).display !== 'none';
    const hint = (document.getElementById('tm-new-bookmark-hint') || {}).textContent || '';
    const title = 'GM书签' + stamp;
    document.getElementById('tm-new-bookmark-title').value = title;
    // 故意不写 https://，验证自动补协议
    document.getElementById('tm-new-bookmark-url').value = 'example.com/gm/' + stamp;
    document.getElementById('tm-new-bookmark-confirm').click();
    await new Promise(r => setTimeout(r, 900));

    const children = await chrome.bookmarks.getChildren('1');
    const node = children.find(n => n.title === title);
    return {
      opened, hint, title,
      written: !!node,
      url: node ? node.url : null,
      closed: dialog ? getComputedStyle(dialog).display === 'none' : false,
      createdId: node ? node.id : null
    };
  })()`);
  check('点击「新建书签」打开弹窗', created.opened === true, created);
  check('弹窗提示创建位置', (created.hint || '').length > 0, created.hint);
  check('书签真的写入 Edge 书签', created.written === true, created);
  check('网址自动补 https://', (created.url || '').startsWith('https://example.com/'), created.url);
  check('创建后弹窗关闭', created.closed === true, created.closed);

  // 6. 本地壁纸删除
  const wallpaper = await evaluate(`(async () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';
    localStorage.setItem('userWallpapers', JSON.stringify([{ url: dataUrl, title: '自定义壁纸', timestamp: Date.now() }]));
    return true;
  })()`);
  await send('Page.reload');
  await sleep(3000);

  const wallpaperResult = await evaluate(`(async () => {
    window.alert = () => {};
    document.querySelector('.settings-icon a').click();
    await new Promise(r => setTimeout(r, 500));
    document.querySelector('[data-tab="appearance"]')?.click();
    await new Promise(r => setTimeout(r, 400));

    const uploaded = [...document.querySelectorAll('.wallpaper-option')]
      .find(o => o.querySelector('.uploaded-wallpaper-badge'));
    const out = {
      uploadTileFound: !!uploaded,
      deleteButtonFound: !!uploaded && !!uploaded.querySelector('.uploaded-wallpaper-delete'),
      storageBefore: JSON.parse(localStorage.getItem('userWallpapers') || '[]').length
    };
    if (!out.deleteButtonFound) return out;
    uploaded.querySelector('.uploaded-wallpaper-delete').click();
    await new Promise(r => setTimeout(r, 500));
    out.storageAfter = JSON.parse(localStorage.getItem('userWallpapers') || '[]').length;
    out.tileAfter = [...document.querySelectorAll('.wallpaper-option')]
      .some(o => o.querySelector('.uploaded-wallpaper-badge'));
    return out;
  })()`);
  check('上传的壁纸显示为带删除按钮的缩略图',
    wallpaperResult.uploadTileFound === true && wallpaperResult.deleteButtonFound === true, wallpaperResult);
  check('删除后本地存储中的壁纸被清除',
    wallpaperResult.storageAfter === 0, wallpaperResult);
  check('删除后界面上的壁纸缩略图消失',
    wallpaperResult.tileAfter === false, wallpaperResult);

  // 5. 根目录「未分类」书签：右键「移动到指定文件夹」可用
  const seeded = await evaluate(`(async () => {
    const kids = await chrome.bookmarks.getChildren('1');
    if (!kids.some(k => k.title === '未分类测试目标')) {
      await chrome.bookmarks.create({ parentId: '1', title: '未分类测试目标' });
    }
    if (!kids.some(k => k.title === '未分类测试书签')) {
      await chrome.bookmarks.create({ parentId: '1', title: '未分类测试书签', url: 'https://example.com/unclassified' });
    }
    // 不整页刷新：直接把视图切到根目录并重渲染，避免 reload 打断 CDP 会话
    if (typeof updateBookmarksDisplay === 'function') await updateBookmarksDisplay('1');
    await new Promise(r => setTimeout(r, 900));
    return document.querySelectorAll('.bookmark-card').length;
  })()`);
  console.log('根目录卡片数:', seeded);

  const unclassified = await evaluate(`(async () => {
    const out = {};
    const card = [...document.querySelectorAll('.bookmark-card')]
      .find(c => (c.dataset.title || '') === '未分类测试书签');
    out.cardAtRoot = !!card && card.dataset.parentId === '1';
    if (!card) return out;

    const r = card.getBoundingClientRect();
    card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 30), clientY: Math.round(r.top + 10) }));
    await new Promise(x => setTimeout(x, 350));

    const menus = [...document.querySelectorAll('.custom-context-menu')]
      .filter(m => getComputedStyle(m).display !== 'none');
    const menu = menus[menus.length - 1];
    const item = menu && [...menu.querySelectorAll('.custom-context-menu-item')]
      .find(i => i.textContent.includes('移动到指定文件夹'));
    out.hasMoveItem = !!item;
    if (!item) return out;

    item.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 700));
    const rows = [...document.querySelectorAll('#move-folder-list .tm-folder-row')];
    out.pickerRows = rows.length;
    const target = rows.find(r2 => r2.dataset.title === '未分类测试目标');
    out.targetFound = !!target;
    if (!target) return out;

    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await new Promise(x => setTimeout(x, 200));
    const btn = document.getElementById('move-folder-confirm');
    out.confirmEnabled = !!btn && !btn.disabled;
    if (btn && !btn.disabled) btn.click();
    await new Promise(x => setTimeout(x, 1200));

    const nodes = await chrome.bookmarks.search('未分类测试书签');
    const targetFolder = (await chrome.bookmarks.search('未分类测试目标'))[0];
    out.movedParent = nodes[0] && nodes[0].parentId;
    out.expectedParent = targetFolder && targetFolder.id;
    out.cardGone = ![...document.querySelectorAll('.bookmark-card')]
      .some(c => (c.dataset.title || '') === '未分类测试书签');
    return out;
  })()`);
  check('根目录未分类书签可通过右键菜单移动',
    unclassified.cardAtRoot === true && unclassified.hasMoveItem === true
      && unclassified.targetFound === true && unclassified.confirmEnabled === true, unclassified);
  check('移动后写入浏览器书签并落到目标文件夹',
    !!unclassified.movedParent && unclassified.movedParent === unclassified.expectedParent, unclassified);
  check('移动后原列表中的卡片消失', unclassified.cardGone === true, unclassified);

  // 清理新建的书签
  await evaluate(`(async () => {
    const kids = await chrome.bookmarks.getChildren('1');
    for (const k of kids) {
      if (k.title && k.title.startsWith('GM书签')) { try { await chrome.bookmarks.remove(k.id); } catch (e) {} }
    }
    localStorage.removeItem('userWallpapers');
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
