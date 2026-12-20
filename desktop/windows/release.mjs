import { execFileSync } from "node:child_process";
import { readdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve, join } from "node:path";

export function pack(out, version, cache) {
  const dir = dirname(out);
  const name = "LLM-Valley-" + version + "-Windows-x64";
  const compiler = process.env.MAKENSIS || join(cache,"nsis","makensis.exe");
  if (!existsSync(compiler)) throw Error("Set MAKENSIS to the path of NSIS 3 makensis.exe");
  const lines = [];
  function inventory(path) {
    for (const item of readdirSync(join(out,path),{withFileTypes:true})) {
      const rel = join(path,item.name);
      if (/^(test-profile|Smoke\.exe|game\\(config\.json|logs|saves|assets\\(wardrobe|scene-snapshots)))(\\|$)/i.test(rel))
        throw Error("Private or test files: " + rel);
      if (item.isDirectory()) inventory(rel);
      lines.push((item.isDirectory() ? "RMDir" : "Delete") + ' "$INSTDIR\\' + rel.replaceAll("$","$$$$") + '"');
    }
  }
  inventory("");
  writeFileSync(join(dir,"remove.nsh"),"\ufeff"+lines.join("\r\n"));
  execFileSync("tar.exe",["-acf",join(dir,name+"-Portable.zip"),"-C",dir,"LLM-Valley"]);
  execFileSync(compiler,["/V2","/INPUTCHARSET","UTF8","/DVER="+version,"/DROOT="+dir,"/DICON="+join(cache,"valley.ico"),
    "/DOUTPUT="+join(dir,name+"-Setup.exe"),resolve("desktop/windows/setup.nsi")],{stdio:"inherit"});
}
