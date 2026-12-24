import zipfile,json,pathlib,sys
P=pathlib.Path
t=P('tmp/android')
preview='valley-preview' in sys.argv
sys.path.insert(0,str(t/'python'))
if not preview:
 import lief
 resvg=lief.parse(str(t/'package/resvgjs.android-arm64.node'))
 resvg.add_library('libnode.so')
 resvg.write(str(t/'libresvg.so'))
with zipfile.ZipFile(t/'game.zip','w',zipfile.ZIP_DEFLATED,2) as z:
 for root in ['src','client','assets','data']:
  for p in P(root).rglob('*'):
   if preview and p.as_posix()=='client/index.html':
    html=p.read_text(encoding='utf8')
    setup=P('android/preview/page.js').read_text(encoding='utf8')
    z.writestr('client/index.html',html.replace('</head>',f'<script>{setup}</script></head>'))
    continue
   if p.is_file() and p.parts[1] not in ('verify','wardrobe','scene-snapshots') and not p.name.endswith('.test.ts'): z.write(p)
 for n,v in json.loads(P('package-lock.json').read_text(encoding='utf8'))['packages'].items():
  if preview and n=='node_modules/@resvg/resvg-js':
   z.writestr(n+'/package.json',json.dumps({'name':'@resvg/resvg-js','main':'render.mjs','type':'module'}))
   z.write('android/preview/render.mjs',n+'/render.mjs')
   for file in ['index_bg.wasm','index.mjs']:
    z.write(t/'wasm/package'/file,n+'/'+file)
   continue
  if not n or v.get('dev') or 'os' in v:continue
  for p in P(n).rglob('*'):
   if p.is_file() and 'node_modules' not in p.relative_to(n).parts:z.write(p)
 z.write('package.json')
 z.write('LICENSE')
 if preview:z.write('android/preview/engine.mjs','engine.mjs')
 else:z.write('android/probe.mjs','probe.mjs')
 if not preview:z.writestr('node_modules/@resvg/resvg-js/resvgjs.android-arm64.node',b'')
with zipfile.ZipFile(t/'base.apk','a',zipfile.ZIP_DEFLATED,2) as z:
 z.write(t/'game.zip','assets/game.zip',zipfile.ZIP_STORED)
 if preview:
  splash=P('desktop/unix/splash.html').read_text(encoding='utf8').replace('game/assets/brand/','').replace('<style>', '''<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
@media (orientation:portrait){
 body canvas{width:171.43vh;left:calc(50% - 85.715vh)}
 body img{width:86%;left:7%;top:43%}
 body footer{top:61%}
}
@media (orientation:landscape){body img{width:min(56vw,96vh);left:calc(50% - min(28vw,48vh))}}
''')
  z.writestr('assets/start.html',splash)
  z.write('assets/brand/llm-valley-logo-v1.png','assets/llm-valley-logo-v1.png')
 z.write(t/'classes.dex','classes.dex')
 if preview:z.write('android/ZXing-LICENSE.txt','assets/ZXing-LICENSE.txt')
 for name,path in [('c++_shared','libc++_shared.so'),('node','libnode.so'),('jnidispatch','jni/arm64-v8a/libjnidispatch.so'),('resvg','libresvg.so')]:
  if preview and name=='resvg':continue
  z.write(t/path,'lib/arm64-v8a/lib'+name+'.so')
