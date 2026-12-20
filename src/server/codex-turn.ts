import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { residentPrompt } from "./agy-turn.ts";

export function codexPath() {
  if (process.platform !== "win32") return;
  for (const dir of (process.env.PATH ?? "").split(";")) {
    if (!/^[a-z]:[\\/]/i.test(dir)) continue;
    const exe = join(dir,"codex.exe");
    if (existsSync(exe)) return exe;
  }
}

export function codexArgs(url:string) {
  if (!/^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(url)) throw Error("需要本机山谷地址");
  return ["exec","--ignore-user-config","--ephemeral","--skip-git-repo-check","--sandbox","read-only",
    "--disable","shell_tool","--disable","unified_exec","--disable","apps","--disable","plugins",
    "-c",'forced_login_method="chatgpt"',"-c",'web_search="disabled"',
    "-c",'mcp_servers.valley_resident={url="'+url+'",bearer_token_env_var="VALLEY_TURN_TOKEN",required=true}',"-"];
}

export async function codexTurn(exe:string,url:string,key:string,signal:AbortSignal,probe=false, model="",prompt=residentPrompt) {
  const args = codexArgs(url);
  const [slug,effort]=model.split(":effort:");
  if (slug) args.splice(1, 0, "--model", slug);
  if (effort && /^(minimal|low|medium|high|xhigh|max)$/.test(effort))
    args.splice(1,0,"-c","model_reasoning_effort="+JSON.stringify(effort));
  const cwd = mkdtempSync(join(tmpdir(),"valley-codex-"));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k])=>
    /^(Path|SystemRoot|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|CODEX_HOME|HOME|ProgramData|SystemDrive|ComSpec)$/i.test(k)));
  function invoke(argv:string[],run=false) {
    return new Promise<void>((resolve,reject)=>{
      const child=execFile(exe,argv,{cwd,windowsHide:true,signal,timeout:run?120000:10000,
        env:run?{...env,VALLEY_TURN_TOKEN:key}:env},(err,out,stderr)=>{
        if(signal.aborted) return reject(Error("已停止"));
        if(!run && (err || !/Logged in using ChatGPT/i.test(out+stderr)))
          return reject(Error("请先用 ChatGPT 登录 Codex CLI，不支持 API 委派"));
        if(err) return reject(Error(err.killed?"Codex 响应超时":/quota|usage limit|429/i.test(stderr)
          ?"Codex 额度不足或请求受限":"Codex 未完成本轮，请检查 CLI 版本和连接"));
        resolve();
      });
      child.stdin?.on("error",()=>{});
      child.stdin?.end(run?prompt:"");
    });
  }
  try {
    await invoke(["login","status"]);
    if(!probe) await invoke(args,true);
  } finally {
    try {rmdirSync(cwd)} catch { /* keep any client-created files */ }
  }
}
