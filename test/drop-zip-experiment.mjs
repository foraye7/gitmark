// 实验：模拟"把 zip 拖进 edge://extensions"，比较 flat（manifest 在根）与嵌套文件夹两种结构
// 运行：node test/drop-zip-experiment.mjs <zip路径> [zip路径2 ...]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const edgePath = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const zips = process.argv.slice(2);

async function trial(zipPath, tag) {
  const port = 9500 + Math.floor(Math.random() * 300);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), `tm-drop-${tag}-`));

  // 预置"开发人员模式"已开启
  fs.mkdirSync(profile, { recursive: true });
  fs.writeFileSync(path.join(profile, 'Preferences'), JSON.stringify({
    extensions: { ui: { developer_mode: true } }
  }), 'utf8');

  const edge = spawn(edgePath, [
    '--window-size=1200,800', '--window-position=60,60', '--disable-gpu', '--no-first-run',
    '--no-default-browser-check', '--disable-features=msEdgeSyncConfirmationDialog',
    `--user-data-dir=${profile}`,
    `--remote-debugging-port=${port}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let ws, msgId = 0;
  const pending = new Map();
  const send = (method, params = {}) => {
    const id = ++msgId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout ' + method)); } }, 15000);
    });
  };

  try {
    let target = null;
    for (let i = 0; i < 30 && !target; i++) {
      await sleep(400);
      try {
        const list = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
        target = list.find(t => t.type === 'page');
      } catch { /* wait */ }
    }
    if (!target) throw new Error('no page target');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id).resolve(m); pending.delete(m.id); }
    };
    await send('Runtime.enable');
    await send('Page.enable');
    try { await send('Input.setInterceptDrags', { enabled: true }); } catch (e) { console.log('intercept 不可用:', e.message); }
    await send('Page.navigate', { url: 'edge://extensions/' });
    await sleep(2000);

    const href = await send('Runtime.evaluate', { expression: 'location.href', returnByValue: true });
    const url = href.result?.result?.value;
    console.log(`[${tag}] 当前页:`, url);
    if (!String(url).includes('extensions')) {
      return { tag, ok: false, reason: 'not-on-extensions-page:' + url };
    }

    // 页面里有没有"开发人员模式"开关
    const dev = await send('Runtime.evaluate', {
      expression: `(async () => {
        const before = await chrome.developerPrivate.getExtensionsInfo({ includeDisabled: true, includeTerminated: true });
        const mgr = document.querySelector('extensions-manager');
        return {
          bodyLen: document.body ? document.body.innerText.length : 0,
          hasMgr: !!mgr,
          mgrShadow: !!(mgr && mgr.shadowRoot),
          htmlLen: document.documentElement.outerHTML.length,
          count: before.length,
          names: before.map(e => e.name + (e.location === 'UNPACKED' ? '(unpacked)' : ''))
        };
      })()`,
      awaitPromise: true, returnByValue: true
    });
    console.log(`[${tag}] 页面探测:`, JSON.stringify(dev.result?.result?.value).slice(0, 300));

    // 模拟拖入 zip
    const data = {
      items: [{ mimeType: 'application/zip', data: '', title: path.basename(zipPath) }],
      files: [zipPath],
      dragOperationsMask: 1
    };
    await send('Input.dispatchDragEvent', { type: 'dragEnter', x: 640, y: 400, data });
    await send('Input.dispatchDragEvent', { type: 'dragOver', x: 640, y: 400, data });
    await sleep(400);
    await send('Input.dispatchDragEvent', { type: 'drop', x: 640, y: 400, data });
    await sleep(3000);

    const after = await send('Runtime.evaluate', {
      expression: `(async () => {
        const list = await chrome.developerPrivate.getExtensionsInfo({ includeDisabled: true, includeTerminated: true });
        return list.map(e => e.name + ' | ' + e.location + ' | ' + e.id);
      })()`,
      awaitPromise: true, returnByValue: true
    });
    const names = after.result?.result?.value || [];
    return { tag, installedCount: names.length, names };
  } catch (e) {
    return { tag, ok: false, reason: e.message };
  } finally {
    try { ws && ws.close(); } catch {}
    edge.kill();
    await sleep(300);
  }
}

for (const zip of zips) {
  const tag = path.basename(zip).slice(0, 24);
  const r = await trial(zip, tag);
  console.log('结果:', JSON.stringify(r, null, 2));
  console.log('----------------------------------------');
}
process.exit(0);
