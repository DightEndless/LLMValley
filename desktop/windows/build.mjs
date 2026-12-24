import { buildIcon } from "./icon.mjs";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../../", import.meta.url)));
if (process.platform !== "win32" || process.arch !== "x64" || Number(process.versions.node.split(".")[0]) < 24)
  throw Error("Build with Windows x64 Node 24+");
const run = (exe, args) => execFileSync(exe, args, { stdio: "inherit" });
const cache = resolve("tmp/windows-sdk");
const out = resolve("tmp/windows-" + Date.now(), "LLM-Valley");
const game = join(out, "game");
mkdirSync(cache, { recursive: true });
mkdirSync(game, { recursive: true });
function download(name, url) {
  const path = join(cache, name);
  if (!existsSync(path)) run("curl.exe", ["-fSsL", "--remove-on-error", url, "-o", path]);
  return path;
}
const sdk = "1.0.3537.50";
const archive = download("webview-" + sdk + ".zip", "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/" + sdk + "/microsoft.web.webview2." + sdk + ".nupkg");
run("tar.exe", ["-xf", archive, "-C", cache, "lib/net462", "runtimes/win-x64/native", "LICENSE.txt"]);
for (const lib of ["Core","WinForms"]) {
  const dll = "Microsoft.Web.WebView2." + lib + ".dll";
  copyFileSync(join(cache, "lib/net462", dll), join(out, dll));
}
copyFileSync(join(cache, "runtimes/win-x64/native/WebView2Loader.dll"), join(out, "WebView2Loader.dll"));
copyFileSync(join(cache, "LICENSE.txt"), join(out, "WebView2-LICENSE.txt"));
copyFileSync(download("node-" + process.version + ".txt", "https://raw.githubusercontent.com/nodejs/node/" + process.version + "/LICENSE"), join(game, "Node-LICENSE.txt"));
copyFileSync(process.execPath, join(game, "node.exe"));
for (const path of ["src", "client", "data", "assets", "package.json", "LICENSE"]) {
  cpSync(path, join(game, path), { recursive: true, filter: file =>
    !/^(src\/verify|assets\/(wardrobe|scene-snapshots))$|\.test\.ts$/.test(file.replaceAll("\\", "/")) });
}
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
for (const [name, pkg] of Object.entries(lock.packages)) {
  if (!name || pkg.dev || (pkg.os && !pkg.os.includes("win32")) || (pkg.cpu && !pkg.cpu.includes("x64"))) continue;
  if (JSON.parse(readFileSync(join(name, "package.json"))).version !== pkg.version) throw Error("Run npm ci first: " + name);
  // Nested packages have their own lock entries and platform filters.
  cpSync(name, join(game, name), { recursive: true, filter: file => basename(file) !== "node_modules" });
}
buildIcon(cache);
const { version } = JSON.parse(readFileSync("package.json"));
if (!/^\d+\.\d+\.\d+$/.test(version) ||
    !readFileSync("client/modules/ui/title-screen.ts","utf8").includes('TITLE_VERSION = "' + version + '"'))
  throw Error("Align package.json and TITLE_VERSION before packaging");
const repo = process.env.VALLEY_RELEASE_REPO || "";
if (repo && !/^[\w-]+\/[\w.-]+$/.test(repo)) throw Error("Expected VALLEY_RELEASE_REPO=owner/repo");
const meta = resolve(out, "../Version.cs");
writeFileSync(meta, `using System.Reflection;
[assembly: AssemblyTitle("拉拉米山谷")]
[assembly: AssemblyProduct("LLM Valley")]
[assembly: AssemblyCompany("陸空晴白")]
[assembly: AssemblyVersion("${version}.0")]
[assembly: AssemblyFileVersion("${version}.0")]
[assembly: AssemblyInformationalVersion("${version}")]
sealed partial class Valley { static readonly string Repository = "${repo}"; }`);
const compile = (name, extra) => run(join(process.env.WINDIR, "Microsoft.NET/Framework64/v4.0.30319/csc.exe"), [
  "/nologo", "/codepage:65001", "/target:winexe", "/platform:x64", "/optimize+",
  "/win32icon:" + join(cache,"valley.ico"), "/resource:" + join(cache,"sprout.png") + ",sprout.png",
  "/out:" + join(out, name + ".exe"), "/lib:" + out, "/r:Microsoft.Web.WebView2.Core.dll",
  "/r:Microsoft.Web.WebView2.WinForms.dll", "/r:System.Net.Http.dll", "/r:System.Web.Extensions.dll",
  meta, resolve("desktop/windows/Release.cs"), resolve("desktop/windows/Frame.cs"), resolve("desktop/windows/Splash.cs"),
  resolve("desktop/windows/CloseChoiceDialog.cs"), resolve("desktop/windows/Valley.cs"), resolve("desktop/windows/Companion.cs"), resolve("desktop/windows/PetChat.cs"), ...extra
]);
copyFileSync("desktop/windows/README.md", join(out, "README.txt"));
run(process.execPath,["desktop/windows/companion.mjs",out]);
compile("LLM-Valley", []);
if (process.argv.includes("--smoke")) {
  compile("Smoke", ["/define:SMOKE", resolve("desktop/windows/Smoke.cs")]);
}
if (process.argv.includes("--release")) {
  if (process.argv.includes("--smoke")) throw Error("Never distribute a smoke build");
  const { pack } = await import("./release.mjs");
  pack(out, version, cache);
}
console.log(out);
