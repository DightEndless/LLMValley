// Standalone Windows window lab. Use the SDK cached by build.mjs.
import { cpSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname, relative } from "node:path";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL("../../",import.meta.url)));
const out=resolve(process.argv[2] || "tmp/companion"), sdk=resolve("tmp/windows-sdk");
mkdirSync(out,{recursive:true});
const visited=new Set();
function emit(file) {
  if(visited.has(file)) return;
  visited.add(file);
  const dest=resolve(out,"web",relative(process.cwd(),file).replace(/\.ts$/, ".js"));
  mkdirSync(dirname(dest),{recursive:true});
  if(!file.endsWith(".ts")) return copyFileSync(file,dest);
  const js=stripTypeScriptTypes(readFileSync(file,"utf8"),{mode:"transform"});
  writeFileSync(dest,js.replace(/(from\s*["']|import\s*["'])(\.\.?\/[^"']+\.(?:ts|js))(["'])/g,
    (_,prefix,path,end)=>{
      emit(resolve(dirname(file),path));
      return prefix+path.replace(/\.ts$/, ".js")+end;
    }));
}
emit(resolve("desktop/windows/companion.ts"));
// WebView2 serves only web/, not the game server's asset directory.
// Use the per-entry path instead of Node 24's native recursive copy on Windows.
cpSync("assets/items",resolve(out,"web/assets/items"),{recursive:true,filter:()=>true});
writeFileSync(resolve(out,"web/index.html"),`<meta charset=utf-8><script>onerror=m=>chrome.webview.postMessage(String(m))</script><script type=module src="/desktop/windows/companion.js"></script>`);
if(process.argv[2]) process.exit(0);
const refs=["Core","WinForms"].map(name=>"Microsoft.Web.WebView2."+name+".dll");
for(const dll of refs) copyFileSync(resolve(sdk,"lib/net462",dll),resolve(out,dll));
copyFileSync(resolve(sdk,"runtimes/win-x64/native/WebView2Loader.dll"),resolve(out,"WebView2Loader.dll"));
execFileSync(resolve(process.env.WINDIR,"Microsoft.NET/Framework64/v4.0.30319/csc.exe"),[
  "/define:PET_ONLY","/nologo","/codepage:65001","/target:winexe","/platform:x64","/optimize+",
  "/win32icon:"+resolve(sdk,"valley.ico"),"/out:"+resolve(out,"Companion.exe"),
  ...refs.map(r=>"/r:"+resolve(out,r)), resolve("desktop/windows/Companion.cs"),resolve("desktop/windows/PetChat.cs")
],{stdio:"inherit"});
