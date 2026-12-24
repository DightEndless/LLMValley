import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
import {createServer} from "node:http";
import {Agent, request} from "node:https";
import {randomUUID} from "node:crypto";
import {once} from "node:events";

// cloudflared uses a private transport for provisioning. Forward just its one POST.
async function provision(signal:AbortSignal){
  const proxy=process.env.https_proxy || process.env.HTTPS_PROXY || process.env.VALLEY_TUNNEL_PROXY;
  if(!proxy)return;
  const path="/"+randomUUID();
  const agent=new Agent({proxyEnv:{HTTPS_PROXY:proxy,NO_PROXY:process.env.no_proxy??process.env.NO_PROXY}});
  const server=createServer((req,res)=>{
    if(req.method!=="POST" || req.url!==path+"/tunnel"){res.writeHead(404).end();return}
    server.close();
    const post=request("https://api.trycloudflare.com/tunnel",{
      method:"POST",agent,signal,headers:{"User-Agent":req.headers["user-agent"]||"cloudflared","Content-Type":"application/json"}
    },reply=>{
      res.writeHead(reply.statusCode??502,{"Content-Type":"application/json"});
      reply.on("error",()=>res.destroy()).pipe(res);
    });
    post.on("error",()=>res.writeHead(502).end()).end();
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const addr=server.address();
  if(!addr || typeof addr==="string")throw Error();
  return {url:"http://127.0.0.1:"+addr.port+path,close(){server.close();server.closeAllConnections();agent.destroy()}};
}

export async function quickTunnel(port:number,signal:AbortSignal,closed:()=>void):Promise<string>{
  const installed=join(homedir(),".dsh","tools","cloudflared.exe");
  const exe=process.env.VALLEY_CLOUDFLARED ||
    (process.platform==="win32" && existsSync(installed)?installed:"cloudflared");
  const service=await provision(signal);
  return new Promise<string>((resolve,reject)=>{
    signal.throwIfAborted();
    const config=join(import.meta.dirname,"quick-tunnel.yml");
    const child=spawn(exe,["tunnel","--config",config,...(service?["--quick-service",service.url]:[]),"--no-autoupdate","--protocol","http2","--url","http://127.0.0.1:"+port],
      {windowsHide:true,stdio:["ignore","pipe","pipe"],signal});
    const timeout=setTimeout(()=>{reject(Error("隧道超时"));child.kill()},35000);
    let output="";
    function read(chunk:Buffer){
      output=(output+chunk.toString()).slice(-16384);
      if(/status(?: code)?[ :]+429/i.test(output)){
        reject(Error("429"));child.kill();return;
      }
      const url=output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s)/)?.[0];
      if(url && output.includes("Registered tunnel connection")){
        clearTimeout(timeout);resolve(url);
      }
    }
    child.stderr.on("data",read);
    child.stdout.on("data",read);
    child.once("error",err=>{clearTimeout(timeout);reject(err)});
    child.once("close",()=>{clearTimeout(timeout);reject(Error("隧道已关闭"));closed()});
  }).finally(()=>service?.close());
}
