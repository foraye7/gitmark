/**
 * 一键发布 Release（可复用）：
 *   python tools/package-edge.py     # 先打包出 dist/GitMark-Edge-v<版本>/
 *   node   tools/create-release.mjs   # 再建 Release 并上传 zip
 *
 * 依赖：本机 git 已保存 GitHub 凭据（git push 能成功即可，脚本会向凭据助手取 token）
 * 约定：版本号取 manifest.json；说明取 docs/release-notes-v<版本>.md；
 *       附件取 dist/GitMark-Edge-v<版本>-拖拽安装.zip，上传时改名为纯英文
 *       （GitHub 会丢弃附件名里的中文）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const pkg = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
const version = pkg.version;
const tag = `v${version}`;
const repo = 'foraye7/gitmark';

const notesPath = path.resolve(`docs/release-notes-${tag}.md`);
const assetPath = path.resolve(`dist/GitMark-Edge-${tag}-拖拽安装.zip`);
const assetName = `GitMark-Edge-${tag}.zip`;

for (const [p, label] of [[notesPath, 'Release 说明'], [assetPath, '安装包']]) {
  if (!fs.existsSync(p)) {
    console.error(`找不到${label}：${p}\n请先准备文件，或运行 python tools/package-edge.py`);
    process.exit(1);
  }
}

const raw = execFileSync('git', ['credential', 'fill'], {
  input: 'protocol=https\nhost=github.com\n\n',
  encoding: 'utf8'
});
const tokenLine = raw.split('\n').find((l) => l.startsWith('password='));
if (!tokenLine) {
  console.error('本机没有可用的 GitHub 凭据，请先手动 git push 一次完成授权');
  process.exit(2);
}
const token = tokenLine.slice('password='.length).trim();
const H = {
  Authorization: `token ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'gitmark-release-script'
};

// 已存在同名 Release 时先删除，保证可重复执行
const existing = await (
  await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, { headers: H })
).json();
if (existing && existing.id) {
  await fetch(`https://api.github.com/repos/${repo}/releases/${existing.id}`, { method: 'DELETE', headers: H });
  console.log('已删除同名旧 Release:', tag);
}

const created = await fetch(`https://api.github.com/repos/${repo}/releases`, {
  method: 'POST',
  headers: { ...H, 'Content-Type': 'application/json' },
  body: JSON.stringify({
    tag_name: tag,
    name: `GitMark ${tag}`,
    body: fs.readFileSync(notesPath, 'utf8'),
    draft: false,
    prerelease: false,
    make_latest: 'true'
  })
});
const rel = await created.json();
if (!created.ok) {
  console.error('创建 Release 失败:', created.status, rel.message, JSON.stringify(rel.errors || ''));
  process.exit(3);
}
console.log('Release 已创建:', rel.html_url);

const data = fs.readFileSync(assetPath);
const up = await fetch(
  `https://uploads.github.com/repos/${repo}/releases/${rel.id}/assets?name=${encodeURIComponent(assetName)}`,
  {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/zip', 'Content-Length': String(data.length) },
    body: data
  }
);
const asset = await up.json();
if (!up.ok) {
  console.error('上传附件失败:', up.status, asset.message);
  process.exit(4);
}
console.log(`附件：${asset.name} (${(asset.size / 1048576).toFixed(2)} MB)`);
console.log('下载地址:', asset.browser_download_url);
