#!/usr/bin/env python3
"""在 git 无法直连 github.com 时，用 GitHub REST API 推送提交并发布 Release。

用法：
  python tools/publish-via-api.py --repo foraye7/gitmark --base 32b4072 --head HEAD \
      --notes docs/release-notes-v1.256.md --asset dist/GitMark-Edge-v1.256.zip --tag v1.256
"""
import argparse
import base64
import json
import os
import subprocess
import sys
import urllib.request
import urllib.error
import urllib.parse

API = 'https://api.github.com'
UPLOADS = 'https://uploads.github.com'


def token():
    out = subprocess.run(['git', 'credential', 'fill'], input='protocol=https\nhost=github.com\n\n',
                         capture_output=True, text=True, check=True).stdout
    for line in out.splitlines():
        if line.startswith('password='):
            return line.split('=', 1)[1]
    raise SystemExit('未取到 GitHub 凭证')


TOKEN = token()


def req(method, url, data=None, raw=None, ctype='application/json'):
    body = raw if raw is not None else (json.dumps(data).encode() if data is not None else None)
    r = urllib.request.Request(url, data=body, method=method)
    r.add_header('Authorization', f'Bearer {TOKEN}')
    r.add_header('Accept', 'application/vnd.github+json')
    r.add_header('X-GitHub-Api-Version', '2022-11-28')
    if body is not None:
        r.add_header('Content-Type', ctype)
    try:
        with urllib.request.urlopen(r, timeout=120) as resp:
            txt = resp.read()
            return json.loads(txt) if txt else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode('utf-8', 'replace')[:500]
        raise SystemExit(f'{method} {url} -> {e.code}\n{detail}')


def git(*args):
    return subprocess.run(['git', *args], capture_output=True, text=True, check=True).stdout.strip()


def changed_files(base):
    out = git('-c', 'core.quotepath=false', 'diff', '--name-status', base, 'HEAD')
    files, deleted = [], []
    for line in out.splitlines():
        parts = line.split('\t')
        if len(parts) < 2:
            continue
        status, path = parts[0][0], parts[-1]
        if status == 'D':
            deleted.append(path)
        else:
            files.append(path)
    return files, deleted


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', required=True)
    ap.add_argument('--base', default='origin/main')
    ap.add_argument('--notes')
    ap.add_argument('--asset')
    ap.add_argument('--tag')
    ap.add_argument('--commit-only', action='store_true', help='只推送提交，不建 Release')
    ap.add_argument('--message', default=None)
    ap.add_argument('--asset-name', default=None)
    args = ap.parse_args()

    ref = req('GET', f'{API}/repos/{args.repo}/git/ref/heads/main')
    base_sha = ref['object']['sha']
    print('远端 main:', base_sha)
    if git('rev-parse', args.base) != base_sha:
        print(f'⚠ 本地 {args.base} ({git("rev-parse", args.base)}) 与远端不一致，继续但请核对')
    base_commit = req('GET', f'{API}/repos/{args.repo}/git/commits/{base_sha}')
    base_tree = base_commit['tree']['sha']

    files, deleted = changed_files(args.base)
    print(f'待推送文件 {len(files)} 个，删除 {len(deleted)} 个')
    if deleted:
        print('⚠ 存在删除，本脚本默认不处理删除:', deleted)

    tree_entries = []
    for path in files:
        with open(path, 'rb') as fh:
            content = base64.b64encode(fh.read()).decode()
        blob = req('POST', f'{API}/repos/{args.repo}/git/blobs',
                   {'content': content, 'encoding': 'base64'})
        tree_entries.append({'path': path.replace(os.sep, '/'), 'mode': '100644',
                             'type': 'blob', 'sha': blob['sha']})
        print('  blob', path, blob['sha'][:8])

    tree = req('POST', f'{API}/repos/{args.repo}/git/trees',
               {'base_tree': base_tree, 'tree': tree_entries})
    print('tree:', tree['sha'])

    default_msg = f'release: v1.256\n\n- 在 v1.252 基线上新增 4 项功能（v1.255）\n- 修复右键菜单 undefined 与设置串页（v1.256）\n'
    commit = req('POST', f'{API}/repos/{args.repo}/git/commits',
                {'message': args.message or default_msg, 'tree': tree['sha'], 'parents': [base_sha]})
    print('commit:', commit['sha'])

    req('PATCH', f'{API}/repos/{args.repo}/git/refs/heads/main',
        {'sha': commit['sha'], 'force': False})
    print('main 已更新')

    if args.commit_only:
        print('仅提交模式，跳过 Release')
        return

    body = open(args.notes, encoding='utf-8').read()
    rel = req('POST', f'{API}/repos/{args.repo}/releases', {
        'tag_name': args.tag,
        'target_commitish': commit['sha'],
        'name': f'GitMark {args.tag}',
        'body': body,
        'draft': False,
        'prerelease': False,
    })
    print('release:', rel['html_url'])

    name = args.asset_name or os.path.basename(args.asset)
    with open(args.asset, 'rb') as fh:
        raw = fh.read()
    asset = req('POST', f'{UPLOADS}/repos/{args.repo}/releases/{rel["id"]}/assets?name={urllib.parse.quote(name)}',
                raw=raw, ctype='application/zip')
    print('asset:', asset.get('browser_download_url'), asset.get('size'))


if __name__ == '__main__':
    main()
