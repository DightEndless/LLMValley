import { execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { promisify } from "node:util";

export async function driverModels(driver: "agy" | "codex", exe: string) {
  const { stdout } = await promisify(execFile)(exe, driver === "agy" ? ["models"] : ["debug","models"], {
    windowsHide:true, timeout:15000, maxBuffer: 8 * 1024 * 1024, encoding:"utf8"
  });
  const entries: string[][] = driver === "agy"
    ? stdout.trim().split(/\r?\n/).map(line => line.split("\t"))
    : JSON.parse(stdout).models.filter((m:{visibility:string}) => m.visibility === "list")
        .flatMap((m:{slug:string;display_name?:string;supported_reasoning_levels?:{effort:string}[]}) => {
          const label=m.display_name || m.slug;
          return [[m.slug,label], ...(m.supported_reasoning_levels??[])
            .filter(e=>/^(minimal|low|medium|high|xhigh|max)$/.test(e.effort))
            .map(e=>[m.slug+":effort:"+e.effort,label+" ("+e.effort+")"])];
        });
  return Object.fromEntries(entries.filter(([id,label]) => label && /^[a-zA-Z0-9][\w./:-]{0,127}$/.test(id!)));
}

function codexLimits(exe:string) {
  return new Promise<string[]>((resolve,reject)=>{
    const child=spawn(exe,["app-server"],{windowsHide:true,stdio:["pipe","pipe","ignore"]});
    const timer=setTimeout(()=>child.kill(),15000);
    child.once("error",reject);
    child.stdin.on("error",reject);
    child.once("close",()=>{clearTimeout(timer);reject(Error("closed"));});
    const send=(message:object)=>child.stdin.write(JSON.stringify(message)+"\n");
    createInterface({input:child.stdout}).on("line",line=>{
      try {
        const msg=JSON.parse(line);
        if(msg.id===1 && msg.result){
          send({method:"initialized"});
          send({id:2,method:"account/rateLimits/read",params:null});
        } else if(msg.id===2 || msg.error){
          const limits=msg.result?.rateLimits;
          const rows:string[]=[];
          for(const w of [limits?.primary,limits?.secondary]){
            if(!Number.isFinite(w?.usedPercent)) continue;
            const minutes=w.windowDurationMins;
            rows.push((minutes===10080?"每周":minutes===300?"5 小时":minutes?minutes+" 分钟":"当前周期")+" 剩余 "+Math.max(0,100-w.usedPercent)+"%");
          }
          resolve(rows);
          child.kill();
        }
      } catch { child.kill(); }
    });
    send({id:1,method:"initialize",params:{clientInfo:{name:"valley",version:"1.0"}}});
  });
}

export async function driverQuota(driver:string,exe:string){
  if(driver==="codex") return codexLimits(exe);
  const {stdout}=await promisify(execFile)(exe,["usage","--json"],{timeout:15000,windowsHide:true});
  const rows:string[]=[];
  for(const group of JSON.parse(stdout).command.data.groups){
    const parts:string[]=[];
    for(const b of group.buckets){
      if(Number.isFinite(b.remaining_fraction))
        parts.push((b.window==="weekly"?"每周":b.window==="5h"?"5 小时":b.window)+" "+Math.round(b.remaining_fraction*100)+"%");
    }
    if(parts.length) rows.push(group.name.replace(/ models$/i,"")+" 剩余 · "+parts.join(" / "));
  }
  return rows;
}
