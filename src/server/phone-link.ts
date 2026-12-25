import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { networkInterfaces } from "node:os";
import { randomBytes } from "node:crypto";
import { renderQrCodeSvgDataUrl } from "./channels/qrcode-svg.ts";

import {quickTunnel} from "./quick-tunnel.ts";

function networks() {
  const rows = Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    (entries ?? []).filter(i => !i.internal && i.family === "IPv4" &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
      .map(i => ({ name, address: i.address })));
  const virtual = /^(vmnet|vEthernet|virtual|docker|wsl|tailscale|zerotier|loopback)/i;
  return rows.sort((a, b) => Number(virtual.test(a.name)) - Number(virtual.test(b.name)));
}
const landing = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>拉拉米山谷</title><body style="background:#fff3dc;color:#51341c;text-align:center;padding-top:24vh">
<h2>拉拉米山谷</h2><p role="status">正在连接小镇…</p>
<button hidden style="font:inherit;padding:12px 24px;color:white;background:#316752;border:0;border-radius:6px">重试连接</button><script>
const code=location.hash.slice(1);history.replaceState(null,"","/join");
const note=document.querySelector('p'), retry=document.querySelector('button');
async function connect(){
 retry.hidden=true;
 note.textContent='正在连接小镇…';
 const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),12000);
 try{
   const r=await fetch('/join',{method:'POST',headers:{'X-Valley-Code':code},signal:controller.signal});
   if(r.status===403){note.textContent='配对码已失效或已使用，请在电脑上重新生成二维码。';return}
   if(!r.ok)throw Error();
   location.replace('/?phone=1'+(location.protocol==='https:'?'&quick=1':''));
 }catch{
   note.style.whiteSpace='pre-line';
   note.textContent='暂时连不上小镇，请检查网络。\\n二维码过期后需要重新扫码。';
   retry.hidden=false;
 }finally{clearTimeout(timer)}
}
retry.onclick=connect;
connect();
</script>`;

export const phoneStates=new WeakMap<ServerResponse,(data:unknown)=>unknown>();
export function phoneLink(
  serve: (req: IncomingMessage, res: ServerResponse, origin: string) => Promise<void>,
  world: () => object | null,
  interfaces = networks,
  renderCode = renderQrCodeSvgDataUrl,
  tunnel = quickTunnel,
) {
  let server: Server | undefined;
  let timer: NodeJS.Timeout | undefined;
  let paired = false, qr = "", address = "", expires = 0;
  let controller:AbortController|undefined;
  let retryAfter = 0;
  function limited() {
    const seconds = Math.ceil((retryAfter - Date.now()) / 1000);
    return `Cloudflare 限流（429），未生成公网地址。请至少等 ${seconds} 秒再试，或改用同一 Wi-Fi 配对。`;
  }
  function stop() {
    controller?.abort();controller=undefined;
    clearInterval(timer);
    server?.close();
    server?.closeAllConnections();
    server = undefined;
    paired = false; qr = address = ""; expires = 0;
  }
  async function control(body: Record<string, unknown>) {
    if (server && expires && !paired && Date.now() >= expires) stop();
    const choices = interfaces();
    const town = world();
    if (body.action === "stop") stop();
    if (body.action === "start") {
      const remote=body.address==="quick";
      if (remote && Date.now() < retryAfter) return {error:limited()};
      const ip = remote?"127.0.0.1":choices.find(i => i.address === body.address)?.address;
      if (!ip || !town || server) return { error: "请进入本机小镇并选择可用的家庭网络。" };
      const code = randomBytes(18).toString("hex");
      const cookie = "valleyPhone=" + randomBytes(24).toString("hex");
      let origin = "";
      let revision=0, fields:Record<string,unknown>={};
      const listener = createServer((req, res) => {
        const deny = () => { res.writeHead(403); res.end("请在电脑上重新配对"); };
        if (listener !== server || world() !== town || !origin ||
            (remote?"https://":"http://") + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin)) return deny();
        const path = req.url?.split("?")[0] ?? "";
        if(!path.startsWith("/") || path.startsWith("//") || path.includes("\\") ||
            new URL(req.url??"/","http://localhost").pathname!==path)return deny();
        res.setHeader("Cache-Control","no-store");
        if (path === "/join") {
          if (req.method === "GET") {
            res.setHeader("Content-Type","text/html; charset=utf-8"); res.end(landing); return;
          }
          if (req.method !== "POST" || paired || Date.now() >= expires || req.headers["x-valley-code"] !== code) return deny();
          paired = true; qr = "";
          res.setHeader("Set-Cookie", cookie + (remote?"; Secure":"") + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000");
          res.end("ok"); return;
        }
        if (!paired || !req.headers.cookie?.split(/; */).includes(cookie)) {
          res.setHeader("X-Valley-Pairing","expired");
          return deny();
        }
        if(remote && (path==="/api/timeline" || path==="/api/comm/stream"))return deny();
        const read = /^\/api\/(health|state|item-notes|timeline|trace|decisions|chat|interiors|maps|map\/[a-z]+|town|forest|mountain|beach|lake|npcs\/roster|comm\/stream|bots)$/.test(path);
        const play = /^\/api\/(chat|pause|resume|speed|catchup|appearance|reflection|designer|save|day-settlement\/(plan|continue|settings)|heart-event\/dismiss)$/.test(path);
        const asset = /^\/(?!api\/|v1\/)/.test(path) && !path.includes("..") && !path.includes("\\") && !path.startsWith("//");
        if (!(req.method === "GET" && (read || asset)) &&
            !(req.method === "POST" && play && req.headers.origin === origin)) return deny();
        if(remote && path==="/api/state" && req.headers["x-valley-revision"]!==undefined){
          phoneStates.set(res,data=>{
            const current=JSON.parse(JSON.stringify(data));
            const base=revision && String(revision)===req.headers["x-valley-revision"]?revision:0;
            const changes=Object.fromEntries(Object.entries(current).filter(([key,v])=>
              !base||JSON.stringify(fields[key])!==JSON.stringify(v)));
            const removed=Object.keys(fields).filter(key=>!Object.hasOwn(current,key));
            fields=current;
            return {base,revision:++revision,changes,removed};
          });
        }
        void serve(req,res,origin).catch(() => res.destroy());
      });
      server = listener;
      address = remote?"quick":ip;
      try {
        await new Promise<void>((resolve,reject) => {
          listener.once("error",reject);
          listener.listen(0, ip, resolve);
        });
        const bound = listener.address();
        if (!bound || typeof bound === "string" || listener !== server) throw Error();
        if(remote){
          controller=new AbortController();
          const publicUrl=await tunnel(bound.port,controller.signal,()=>{if(server===listener)stop()});
          if(server!==listener||town!==world())throw Error();
          origin=publicUrl;
        }else origin = "http://" + ip + ":" + bound.port;
        expires = Date.now() + 120000;
        qr = renderCode(origin + "/join#" + code);
        timer = setInterval(() => {
          if (world() !== town || (!paired && Date.now() >= expires)) stop();
        }, 1000);
      } catch (err) {
        if (listener === server) stop();
        if(remote && err instanceof Error){
          if(err.message==="429"){
            retryAfter = Date.now() + 60_000;
            return {error:limited()};
          }
          if(err.message==="隧道超时")return {error:"公网连接超时，请检查电脑网络。"};
          if("code" in err && err.code==="ENOENT")return {error:"请先安装 cloudflared 并重启游戏。"};
        }
        return { error: remote?"无法建立公网连接，请检查 cloudflared 安装及网络。":"网络不可用，请检查电脑的网络连接后重试。" };
      }
    }
    return { choices, address, paired, qr, expires, active: !!town };
  }
  return { control, stop };
}
