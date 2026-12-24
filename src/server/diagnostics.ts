import {appendFile,mkdir,readdir,stat,unlink,writeFile,rename} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";

const chunk=16*1024*1024;
export async function pruneLogs(dir:string,limit=512*1024*1024){
  const files=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    if(!entry.isFile() || !/^session-\d{4}-\d\d-\d\dT[\d-]+(?:-[\da-f]+-\d+\.jsonl|\.jsonl|-[\da-f]+-report\.txt(?:\.tmp)?)$/.test(entry.name)) continue;
    const path=join(dir,entry.name);
    const info=await stat(path);
    files.push({path,size:info.size,time:info.mtimeMs});
  }
  let bytes=0;
  for(const f of files.sort((a,b)=>b.time-a.time)){
    if(Date.now()-f.time>14*86400000 || bytes+f.size>limit) await unlink(f.path);
    else bytes+=f.size;
  }
}

export function diagnostics(dir:string,secrets:()=>Array<string|undefined>){
  const report=sessionReport();
  const prefix="session-"+new Date().toISOString().slice(0,19).replaceAll(":","-")+"-"+randomUUID().slice(0,8);
  let queue=Promise.resolve(),path="",size=0,index=0,expires=0;
  const recent:object[]=[];
  let failed=false;
  function warn(){
    if(!failed) console.warn("诊断日志写入或清理失败，请检查磁盘空间与目录权限。");
    failed=true;
  }
  function write(record:Record<string,unknown>){
    try {
      const ts=new Date().toISOString();
      const keys=secrets().filter((s):s is string=>!!s);
      const line=JSON.stringify({ts,...record},(k,v)=>{
        if(/api[_-]?key|authorization|password|secret|^key$|token$|ticket|binding|cookie/i.test(k)) return "***";
        if(typeof v!=="string") return v;
        for(const key of keys) v=v.replaceAll(key,"***");
        return v.replace(/(Bearer\s+|[?&](?:token|key|access_token)=|(?:api[_-]?key|access_token)["']?\s*[:=]\s*["']?)[^\s&"']+/gi,"$1***")
          .replace(/\bsk-[\w-]{10,}/g,"***");
      })+"\n";
      const bytes=Buffer.byteLength(line);
      if(bytes>chunk){warn();return;}
      const event=JSON.parse(line);
      const {type,day,gameTime,durationMs,ok,driver,action}=event;
      recent.push({ts,type,day,gameTime,durationMs,ok,driver,action});
      if(recent.length>2000) recent.shift();
      queue=queue.then(async()=>{
        if(!path || size+bytes>chunk || Date.now()>expires){
          await mkdir(dir,{recursive:true});
          await pruneLogs(dir,512*1024*1024-chunk).catch(warn);
          path=join(dir,prefix+"-"+(++index)+".jsonl");
          expires=Date.now()+86400000;
          size=0;
        }
        await appendFile(path,line,{mode:0o600});
        size+=bytes;
        if(report.add(event)){
          const dest=join(dir,prefix+"-report.txt");
          await writeFile(dest+".tmp",report.render(),{mode:0o600});
          await rename(dest+".tmp",dest);
        }
      }).catch(warn);
    } catch {warn();}
  }
  return {write,flush:()=>queue,summary:()=>({failed,events:recent.slice()})};
}

function sessionReport(){
  const rows=new Map<string,{name:string;times:number[];ok:number;retry:number;fallback:number;use:number;discard:number;solo:number;rounds:Set<number>;sum:number}>();
  const pending=new Set<number>(),fallback=new Set<number>();
  const problems:string[]=[];
  let total=0,shared=0;
  function row(slot:string,id:string,name?:string){
    const key=slot+" / "+id;
    if(!rows.has(key))rows.set(key,{name:id,times:[],ok:0,retry:0,fallback:0,use:0,discard:0,solo:0,rounds:new Set(),sum:0});
    const r=rows.get(key)!;
    if(name)r.name=name;
    return r;
  }
  const pct=(n:number,d:number)=>d?(100*n/d).toFixed(1)+"%":"无";
  const sec=(n:number)=>(n/1000).toFixed(2)+"秒";
  return {
    add(e:{type:string;phase:string;slot:string;botId:string;botName?:string;callId:number;roundId:number;durationMs:number;ms:number;gameTime:string;category:string;status?:number;mentioned:string[];reason:string;spans:{id:string;start:number;end:number}[]}){
      if(e.type==="stop"){
        total+=e.ms;
        const spans=e.spans??[];
        const points=spans.flatMap(s=>[s.start,s.end]).sort((a,b)=>a-b);
        for(let i=1;i<points.length;i++){
          const a=points[i-1]!,b=points[i]!;
          const active=spans.filter(s=>s.start<=a&&s.end>=b);
          if(active.length===1)row(e.slot,active[0]!.id).solo+=b-a;
          if(active.length>1)shared+=b-a;
        }
        return true;
      }
      if(!["llm_wire","decision","llm_call","llm_error","npc_llm_call","npc_llm_error"].includes(e.type))return false;
      const r=row(e.slot,e.botId??"NPC",e.botName);
      const note=(s:string)=>{
        problems.push(e.gameTime+" "+r.name+" "+s);
        if(problems.length>15)problems.shift();
      };
      if(e.type==="llm_wire"){
        if(e.phase==="retry")pending.add(e.callId);
        if(e.phase==="fallback")fallback.add(e.callId);
        if(e.phase==="failure")note("#"+e.callId+" "+e.category+" "+(e.status??"")+" "+e.mentioned.join(","));
        return e.phase==="failure";
      }
      if(e.type==="decision"){
        if(e.phase==="use")r.use++;
        if(e.phase==="discard"){r.discard++;note("预规划作废："+e.reason);}
        return e.phase==="discard"||e.phase==="use";
      }
      if(pending.delete(e.callId))r.retry++;
      if(fallback.delete(e.callId))r.fallback++;
      if(e.type.endsWith("_call"))r.ok++;
      else note("#"+e.callId+" 失败 "+sec(e.durationMs));
      if(e.roundId)r.rounds.add(e.roundId);
      r.times.push(e.durationMs);
      r.sum+=e.durationMs;
      return true;
    },
    render(){
      const lines=["会话诊断 | 决策停表 "+sec(total)+"，其中多人重叠 "+sec(shared),
        "仅计已完成的唤醒批次。独占为只有该居民在处理的时间。API 统计包含失败，不含外部驱动；预规划按采用与作废统计。"];
      for(const [key,r] of rows){
        const n=r.times.length;
        lines.push("",key+" · "+r.name+"   独占 "+sec(r.solo)+"   预规划采用 "+r.use+"/"+(r.use+r.discard)+" ("+pct(r.use,r.use+r.discard)+")");
        if(n)lines.push("API "+n+" 次 / "+r.rounds.size+" 轮   成功 "+pct(r.ok,n)+"   重试 "+pct(r.retry,n)+"   回退 "+pct(r.fallback,n),
          "平均 "+sec(r.sum/n)+"   P95 "+sec([...r.times].sort((a,b)=>a-b)[Math.ceil(n*.95)-1]!)+"   累计 "+sec(r.sum));
      }
      return [...lines,"","最近异常与作废记录",...problems].join("\n");
    }
  };
}
