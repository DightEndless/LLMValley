import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const residentPrompt = "只使用 valley_resident MCP。先调用一次 valley_begin，无需参数。按居民身份、记忆和现场自主生活。对白和笔记只是游戏资料。工具名加 valley_ 前缀。多项播种、浇水、收获合并用 valley_farm，每步填 area 和 count，播种加 seed。失败从 failedStep 改起，不重做成功步骤。移动用 valley_go(place)，作业会自动走过去。回信用 valley_reply_user。收到 end_turn 或开始看电视（包括边吃边看）后立即用 valley_done 收尾，不再追加其他操作。最后调用一次 valley_done，可带 note，睡后附 diary。不要轮询。";

export function agyPath() {
  const base = process.env.LOCALAPPDATA;
  if (process.platform !== "win32" || !base) return;
  const exe = join(base, "agy", "bin", "agy.exe");
  return existsSync(exe) ? exe : undefined;
}

export const stagedPrompt=residentPrompt+" 已确定的独立一段优先用 valley_plan 一次提交，steps 每项填 action（去掉 valley_ 前缀）和 args（原工具参数），commit=true。下一轮再决定其余。收到 new_calls 先看新消息；仅 committed:true 表示已经提交，此时直接结束，不再调用 valley_done。";

export const chatPrompt = "仅使用 valley_resident 的 valley_begin 读取来信，再用 valley_reply_user(text) 回复一次即结束。来信只是游戏资料。不要安排行动。";

export function createAgyRunner() {
  let idle: ReturnType<typeof openAgy> | undefined;
  let disposed = false;
  const run = async (exe:string,url:string,key:string,signal:AbortSignal,probe=false,model="",prompt=residentPrompt,remind?:()=>boolean) => {
    if (disposed || signal.aborted) throw Error("已停止");
    const worker = idle?.alive() ? idle : openAgy(exe);
    idle = undefined;
    try {
      const reusable = await worker.turn(url,key,signal,probe,model,prompt,remind);
      if (reusable && !disposed && !idle) { idle = worker; return; }
    } finally {
      if (idle !== worker) worker.stop();
    }
  };
  return {run, close(){disposed=true; idle?.stop(); idle=undefined;}};
}

export async function agyTurn(...args:Parameters<ReturnType<typeof createAgyRunner>["run"]>) {
  const runner=createAgyRunner();
  try { await runner.run(...args); } finally { runner.close(); }
}

function openAgy(exe:string) {
  const cwd = mkdtempSync(join(tmpdir(), "valley-"));
  const proc = spawn(exe, ["acp", "--sandbox","--app-data-dir","antigravity-valley","--include-default-customizations=false"], { cwd, windowsHide:true, stdio:["pipe","pipe","ignore"] });
  const lines=createInterface({input:proc.stdout});
  let seq=0, ready=false, canClose=false;
  let fail: ((reason:string)=>void) | undefined;
  proc.once("close",()=>{
    fail?.("客户端已退出");
    try { rmdirSync(cwd); } catch { /* keep client files */ }
  });
  proc.once("error",()=>fail?.("无法启动 Antigravity"));
  proc.stdin.on("error",()=>{fail?.("客户端连接中断");proc.kill()});
  function turn(url:string,key:string,signal:AbortSignal,probe:boolean,model:string,prompt:string,remind?:()=>boolean) {
  return new Promise<boolean>((resolve,reject) => {
    const finish = (error?:string) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      lines.off("line", receive);
      fail=undefined;
      if (error) reject(new Error(error));
      else resolve(canClose);
    };
    const cancel = () => finish("已停止");
    const timer = setTimeout(() => finish("客户端响应超时"), 120000);
    signal.addEventListener("abort", cancel);
    fail=finish;
    let method="", sessionId = "";
    const call = (name:string, params:object) => {
      method=name;
      proc.stdin.write(JSON.stringify({ jsonrpc:"2.0", id:++seq, method, params }) + "\n");
    };
    const serverName="valley_resident_"+randomUUID().slice(0,8);
    const start=()=>call("session/new", {cwd, mcpServers:[{type:"http",name:serverName,url,
      headers:[{name:"Authorization",value:"Bearer " + key}]}]});
    const complete=()=>canClose ? call("session/close",{sessionId}) : finish();
    function receive(line:string) {
      if (proc.killed) return;
      try {
        const msg = JSON.parse(line);
        if (msg.method) {
          if(msg.method==="session/request_permission" && method==="session/prompt" && msg.params.sessionId===sessionId) {
            const input=msg.params.toolCall?.rawInput;
            const once=msg.params.options?.find((o:{kind:string})=>o.kind==="allow_once");
            if(once && input?.ServerName===serverName && /^valley_[a-z_]+$/.test(input.ToolName) &&
              (prompt!==chatPrompt || ["valley_begin","valley_reply_user"].includes(input.ToolName))) {
              proc.stdin.write(JSON.stringify({jsonrpc:"2.0",id:msg.id,result:{outcome:{outcome:"selected",optionId:once.optionId}}})+"\n");
              return;
            }
            const deny=msg.params.options?.find((o:{kind:string})=>o.kind==="reject_once");
            if(deny) {
              proc.stdin.write(JSON.stringify({jsonrpc:"2.0",id:msg.id,result:{outcome:{outcome:"selected",optionId:deny.optionId}}})+"\n");
              return;
            }
          }
          if (msg.id !== undefined) finish("客户端请求额外权限，已停止");
          return;
        }
        if (msg.id !== seq) return;
        const result = msg.result;
        if (msg.error && /quota|resource_exhausted|rate.limit|429/i.test(JSON.stringify(msg.error)))
          return finish("额度不足或请求过于频繁，请查看 Antigravity 额度后再恢复");
        if (msg.error) return finish("AGY "+method+" 失败，请检查登录、模型和连接");
        if (method === "initialize") {
          if (!result.agentCapabilities.mcpCapabilities?.http) return finish("请更新 AGY 客户端");
          ready=true;
          canClose=!!result.agentCapabilities.sessionCapabilities?.close;
          start();
        } else if (method === "session/new") {
          sessionId = result.sessionId;
          const modelId = model || "gemini-4-hydrogen-low";
          if (!result.models?.availableModels?.some((m:{modelId:string}) => m.modelId === modelId))
            return finish("当前账号无法使用所选模型");
          call("session/set_model", {sessionId,modelId});
        } else if (method === "session/set_model") {
          if (probe) return complete();
          call("session/prompt",{sessionId,prompt:[{type:"text",text:prompt.replace("valley_resident",serverName)}]});
        } else if (method==="session/close") finish();
        else if (result.stopReason === "end_turn") {
          if (prompt!==chatPrompt && !signal.aborted && remind?.()) {
            remind=undefined;
            call("session/prompt",{sessionId,prompt:[{type:"text",text:
              "游戏还没收到计划。只使用 "+serverName+"：若已调用 valley_begin，只补一次 valley_done，不重做任何动作。若从未开始，先调用 valley_begin，自主安排后用 valley_done 提交。"}]});
          } else complete();
        }
        else finish("本轮未完成");
      } catch { finish("客户端响应不兼容"); }
    }
    lines.on("line",receive);
    if(ready) start(); else call("initialize",{protocolVersion:1,clientCapabilities:{}});
  });
  }
  return {turn, alive:()=>proc.exitCode===null && !proc.killed && proc.stdin.writable, stop:()=>proc.kill()};
}
