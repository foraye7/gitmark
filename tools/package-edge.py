"""打包 Edge 可拖拽安装的扩展：
1) 生成 dist/GitMark-Edge-v<ver>/  目录（manifest.json 在这一层）
2) 生成 dist/GitMark-Edge-v<ver>-拖拽安装.zip —— 扁平结构，manifest.json 在 zip 根目录
   这样解压出来只有一个文件夹，里面直接就是 manifest.json（Edge 才不会报 manifest 缺失）

用法：python tools/package-edge.py
"""
import json
import os
import shutil
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, 'dist')

with open(os.path.join(ROOT, 'manifest.json'), encoding='utf-8') as f:
    version = json.load(f)['version']

name = f'GitMark-Edge-v{version}'
out_dir = os.path.join(DIST, name)
zip_path = os.path.join(DIST, f'{name}-拖拽安装.zip')

INCLUDE_DIRS = ['_locales', 'images', 'src']
INCLUDE_FILES = ['manifest.json', '安装说明-Edge.txt']
SKIP_DIR_NAMES = {'__pycache__', '.git'}


def should_skip(name):
    return name in SKIP_DIR_NAMES or name.endswith('.pyc')


# 保留历史版本：只覆盖同名目录/压缩包，不删除其它版本
os.makedirs(out_dir, exist_ok=True)
print(f'保留 dist 里的旧版本产物；本版输出到：{name}')

for d in INCLUDE_DIRS:
    src = os.path.join(ROOT, d)
    dst = os.path.join(out_dir, d)
    if os.path.isdir(dst):
        shutil.rmtree(dst)
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns(*SKIP_DIR_NAMES, '*.pyc'))

for f in INCLUDE_FILES:
    src = os.path.join(ROOT, f)
    if os.path.isfile(src):
        shutil.copy2(src, os.path.join(out_dir, f))

# 扁平 zip：arcname 相对 out_dir，manifest.json 落在根
if os.path.exists(zip_path):
    os.remove(zip_path)

count = 0
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for base, dirs, files in os.walk(out_dir):
        dirs[:] = [d for d in dirs if not should_skip(d)]
        for fn in files:
            if should_skip(fn):
                continue
            full = os.path.join(base, fn)
            rel = os.path.relpath(full, out_dir).replace(os.sep, '/')
            info = zipfile.ZipInfo.from_file(full, rel)
            # 中文文件名：置 UTF-8 标志位，Windows 资源管理器/Edge 才不会乱码
            info.flag_bits |= 0x800
            info.compress_type = zipfile.ZIP_DEFLATED
            with open(full, 'rb') as fh:
                zf.writestr(info, fh.read())
            count += 1

with zipfile.ZipFile(zip_path) as zf:
    roots = sorted({n.split('/')[0] for n in zf.namelist()})
    has_manifest = 'manifest.json' in zf.namelist()

print(f'目录：{out_dir}')
print(f'压缩包：{zip_path}')
print(f'文件数：{count}')
print(f'zip 根层：{roots}')
print(f'manifest.json 在 zip 根目录：{has_manifest}')
print(f'大小：{os.path.getsize(zip_path) / 1024 / 1024:.2f} MB')
