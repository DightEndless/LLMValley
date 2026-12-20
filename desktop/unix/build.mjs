import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { buildIcon } from "../windows/icon.mjs";

const stage = resolve("tmp/unix-" + Date.now());
const game = join(stage, "game");
mkdirSync(game, {recursive:true});
const {version} = JSON.parse(readFileSync("package.json"));
writeFileSync(join(stage,"package.json"), JSON.stringify({
  name:"llm-valley", productName:"LLM Valley", version, main:"main.cjs"
}));
for(const file of ["main.cjs","profile.cjs","splash.html"])cpSync(join("desktop/unix",file),join(stage,file));
buildIcon(stage);
for (const path of ["src","client","data","assets","package.json","LICENSE"]) {
  cpSync(path, join(game,path), {recursive:true, filter:file =>
    !/^(src\/verify|assets\/(wardrobe|scene-snapshots))$|\.test\.ts$/.test(file.replaceAll("\\","/"))});
}
const {packages} = JSON.parse(readFileSync("package-lock.json"));
for (const [name,p] of Object.entries(packages)) {
  if (!name || p.dev || (p.os && !p.os.includes(process.platform)) ||
      (p.cpu && !p.cpu.includes(process.arch)) || (p.libc && !p.libc.includes("glibc"))) continue;
  if (JSON.parse(readFileSync(join(name,"package.json"))).version !== p.version) throw Error("Run npm ci: "+name);
  cpSync(name,join(game,name),{recursive:true});
}
cpSync(process.execPath,join(game,process.platform==="win32"?"node.exe":"node"));
console.log(stage);
if (process.argv.includes("--stage")) process.exit(0);
if (!["linux","darwin"].includes(process.platform)) throw Error("Build on Linux or macOS");
const {packager} = await import("@electron/packager");
execFileSync("curl",["-fsSL","https://raw.githubusercontent.com/nodejs/node/"+process.version+"/LICENSE","-o",join(game,"Node-LICENSE.txt")]);
let icon;
if (process.platform==="darwin") {
  const set = stage+".iconset";
  mkdirSync(set);
  for (const n of [16,32,128,256,512]) for (const scale of [1,2]) {
    execFileSync("sips",["-Z",String(n*scale),join(stage,"sprout.png"),"--out",
      join(set,"icon_"+n+"x"+n+(scale===2?"@2x":"")+".png")]);
  }
  icon=stage+".icns";
  execFileSync("iconutil",["-c","icns",set,"-o",icon]);
}
const [dir]=await packager({dir:stage,name:"LLM-Valley",out:"tmp/native",icon,
  appBundleId:"org.llmvalley.desktop",electronVersion:"45.7.0",prune:false,asar:false,
  ignore:()=>false,overwrite:true});
if (process.platform==="darwin") execFileSync("codesign",["--force","--deep","--sign","-",join(dir,"LLM-Valley.app")]);
