// Pack the preview into a local file; no game server, network or save access.
import {readFileSync, writeFileSync, mkdirSync, readdirSync} from 'node:fs';
import {posix, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const read = path => readFileSync(path,'utf8');
const imports = {};
function include(file) {
  if (file in imports) return file;
  imports[file] = '';
  let code = read('../'+file);
  if (file.endsWith('.ts')) code = ts.transpile(code,{target:ts.ScriptTarget.ESNext,module:ts.ModuleKind.ESNext});
  code = code.replace(/from\s*["'](\.[^"']+)["']/g, (_,path) =>
    'from "'+include(posix.join(posix.dirname(file),path))+'"');
  imports[file] = 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
  return file;
}
include('appearance-authoring-kit/studio.js');
const packs = readdirSync('parts').filter(f=>f.endsWith('.json')).map(f=>JSON.parse(read('parts/'+f)));
const html = read('studio.html').replace('<!--modules-->',()=>
  '<script type="importmap">'+JSON.stringify({imports})+'</script>'+
  '<script type="application/json" id="parts">'+JSON.stringify(packs).replaceAll('<','\\u003c')+'</script>'+
  '<script type="module">import "appearance-authoring-kit/studio.js"</script>');
mkdirSync('../tmp',{recursive:true});
writeFileSync('../tmp/wardrobe.html',html);
console.log(resolve('../tmp/wardrobe.html'));
