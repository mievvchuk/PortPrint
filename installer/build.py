"""Build a self-contained x64 Windows installer on Linux or Windows."""
import base64
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request
import time
import zipfile

root = Path(__file__).resolve().parents[1]
os.chdir(root)
npm = shutil.which('npm.cmd' if os.name == 'nt' else 'npm')
target = dict(os.environ, GOOS='windows', GOARCH='amd64', CGO_ENABLED='0')
version = '24.22.3'
integrity = 'aqVwIzdna4CA6EcE1gE9waFVuXn4zbRtKjI9BbXvw0vXxHV3Fbs4TKIP5dK3nwmifhfZMarisx+qNWgGYouaMA=='
run = subprocess.check_call
run([npm, 'run', 'build'])
with tempfile.TemporaryDirectory() as tmp:
    stage = Path(tmp)
    for f in ['package.json', 'package-lock.json']:
        shutil.copy(f, stage)
    run([npm, 'ci', '--omit=dev', '--ignore-scripts', '--os=win32', '--cpu=x64',
         '--no-audit', '--no-fund'], cwd=stage)
    modules = stage / 'node_modules'
    for native in ['@img/sharp-win32-x64','@napi-rs/canvas-win32-x64-msvc']:
        if not list((modules / native).rglob('*.node')):
            raise RuntimeError('Missing native library: ' + native)
    for package in ['react','react-dom','lucide-react']:
        folder = modules / package
        for path in list(folder.iterdir()):
            if path.name.lower().startswith('license'):
                continue
            if path.is_dir():
                shutil.rmtree(path)
            else:
                path.unlink()
    run([npm, 'pack', 'node-win-x64@'+version, '--silent'], cwd=stage)
    archive = next(stage.glob('*.tgz'))
    if hashlib.sha512(archive.read_bytes()).digest() != base64.b64decode(integrity):
        raise RuntimeError('Node runtime integrity mismatch')
    with tarfile.open(archive) as tar:
        with (stage / 'node.exe').open('wb') as exe:
            shutil.copyfileobj(tar.extractfile('package/bin/node.exe'), exe)
    archive.unlink()
    for attempt in range(4):
        try:
            urllib.request.urlretrieve('https://raw.githubusercontent.com/nodejs/node/v'+version+'/LICENSE',
                                       stage / 'NODE-LICENSE.txt')
            break
        except OSError:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)
    run(['go','build','-trimpath','-ldflags=-H windowsgui -s -w','-o',str(stage / 'portprint.exe'),'.'],
        cwd='bot', env=target)
    for folder in ['server','scripts','dist']:
        shutil.copytree(folder, stage / folder)
    for src in Path('installer').glob('*.ps1'):
        if src.name.startswith("test-"):
            continue
        (stage / src.name).write_text(src.read_text(encoding='utf-8-sig'),encoding='utf-8-sig')
    with zipfile.ZipFile('installer/payload.zip','w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
        for file in sorted(stage.rglob('*')):
            if file.is_file():
                z.write(file, file.relative_to(stage))
run(['go','build','-trimpath','-ldflags=-s -w','-o','PortPrint-Setup.exe',
     'installer/setup.go'],env=target)
