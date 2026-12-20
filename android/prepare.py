"""Prepare ARM64 probe dependencies; run at repository root with ANDROID_NDK_HOME set."""
from pathlib import Path
from urllib.request import urlretrieve
import os, shutil, subprocess, tarfile, zipfile

out=Path('tmp/android')
out.mkdir(parents=True,exist_ok=True)
def fetch(name,url):
    path=out/name
    if not path.exists():
        temp=path.with_suffix('.part')
        urlretrieve(url,temp)
        temp.replace(path)
    return path

def extract(archive,name,dest):
    with zipfile.ZipFile(archive) as z, z.open(name) as src, dest.open('wb') as f:
        shutil.copyfileobj(src,f)

if not (out/'libnode.so').exists():
    archive=fetch('node-24.22.1-0.zip','https://github.com/fogtape/nodejs-mobile/releases/download/v24.22.1-0/nodejs-mobile-android-24.22.1-0.zip')
    extract(archive,'bin/arm64-v8a/libnode.so',out/'libnode.so')
if not (out/'libc++_shared.so').exists():
    shutil.copyfile(Path(os.environ['ANDROID_NDK_HOME'])/'toolchains/llvm/prebuilt/windows-x86_64/sysroot/usr/lib/aarch64-linux-android/libc++_shared.so',out/'libc++_shared.so')
aar=fetch('jna.aar','https://repo.maven.apache.org/maven2/net/java/dev/jna/jna/5.17.0/jna-5.17.0.aar')
for name in ['classes.jar','jni/arm64-v8a/libjnidispatch.so']:
    (out/name).parent.mkdir(exist_ok=True,parents=True)
    extract(aar,name,out/name)
resvg=fetch('resvg.tgz','https://registry.npmjs.org/@resvg/resvg-js-android-arm64/-/resvg-js-android-arm64-2.6.2.tgz')
with tarfile.open(resvg) as tar:
    tar.extract('package/resvgjs.android-arm64.node',out,filter='data')
if not (out/'python/lief').exists():
    import sys
    subprocess.run([sys.executable,'-m','pip','install','--target',str(out/'python'),'lief==1.0.0'],check=True)

wasm=fetch('wasm.tgz','https://registry.npmjs.org/@resvg/resvg-wasm/-/resvg-wasm-2.6.2.tgz')
with tarfile.open(wasm) as tar:
    for name in ['package/index.mjs','package/index_bg.wasm']:
        tar.extract(name,out/'wasm',filter='data')
