import {appendFile,mkdir,readdir,stat,unlink} from "node:fs/promises";
import {join} from "node:path";
import {randomUUID} from "node:crypto";

const chunk=16*1024*1024;
export async function pruneLogs(dir:string,limit=512*1024*1024){
  const files=[];
  for(const entry of await readdir(dir,{withFileTypes:true})){
    if(!entry.isFile() || !/^session-\d{4}-\d\d-\d\dT[\d-]+(?:-[\da-f]+-\d+)?\.jsonl$/.test(entry.name)) continue;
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
      const {type,day,gameTime,durationMs,ok,driver,action}=JSON.parse(line);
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
      }).catch(warn);
    } catch {warn();}
  }
  return {write,flush:()=>queue,summary:()=>({failed,events:recent.slice()})};
}
