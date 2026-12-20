import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import { networkInterfaces } from "node:os";
import { randomBytes } from "node:crypto";
import { renderQrCodeSvgDataUrl } from "./channels/qrcode-svg.ts";

function networks() {
  return Object.entries(networkInterfaces()).flatMap(([name, entries]) =>
    (entries ?? []).filter(i => !i.internal && i.family === "IPv4" &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
      .map(i => ({ name, address: i.address })));
}
const landing = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>拉拉米山谷</title><body style="background:#fff3dc;color:#51341c;text-align:center;padding-top:24vh">
<h2>拉拉米山谷</h2><p>正在连接小镇…</p><script>
const code=location.hash.slice(1);history.replaceState(null,"","/join");
fetch('/join',{method:'POST',headers:{'X-Valley-Code':code}}).then(r=>{
 if(!r.ok)throw Error();location.replace('/?phone=1');
}).catch(()=>document.querySelector('p').textContent='配对已失效，请在电脑上重新生成二维码。')
</script>`;

export function phoneLink(
  serve: (req: IncomingMessage, res: ServerResponse, origin: string) => Promise<void>,
  world: () => object | null,
  interfaces = networks,
) {
  let server: Server | undefined;
  let timer: NodeJS.Timeout | undefined;
  let paired = false, qr = "", address = "", expires = 0;
  function stop() {
    clearInterval(timer);
    server?.close();
    server?.closeAllConnections();
    server = undefined;
    paired = false; qr = address = ""; expires = 0;
  }
  async function control(body: Record<string, unknown>) {
    const choices = interfaces();
    const town = world();
    if (body.action === "stop") stop();
    if (body.action === "start") {
      const ip = choices.find(i => i.address === body.address)?.address;
      if (!ip || !town || server) return { error: "请进入本机小镇并选择可用的家庭网络。" };
      const code = randomBytes(18).toString("hex");
      const cookie = "valleyPhone=" + randomBytes(24).toString("hex");
      let origin = "";
      const listener = createServer((req, res) => {
        const deny = () => { res.writeHead(403); res.end("请在电脑上重新配对"); };
        if (listener !== server || world() !== town || !origin ||
            "http://" + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin)) return deny();
        const path = req.url?.split("?")[0] ?? "";
        res.setHeader("Cache-Control","no-store");
        if (path === "/join") {
          if (req.method === "GET") {
            res.setHeader("Content-Type","text/html; charset=utf-8"); res.end(landing); return;
          }
          if (req.method !== "POST" || paired || Date.now() >= expires || req.headers["x-valley-code"] !== code) return deny();
          paired = true; qr = "";
          res.setHeader("Set-Cookie", cookie + "; HttpOnly; SameSite=Strict; Path=/");
          res.end("ok"); return;
        }
        if (!paired || !req.headers.cookie?.split(/; */).includes(cookie)) return deny();
        const read = /^\/api\/(health|state|timeline|trace|chat|interiors|maps|map\/[a-z]+|town|forest|mountain|beach|lake|npcs\/roster|comm\/stream|bots)$/.test(path);
        const play = /^\/api\/(chat|pause|resume|speed|catchup|appearance|reflection|designer|save|day-settlement\/(plan|continue|settings)|heart-event\/dismiss)$/.test(path);
        const asset = /^\/(?!api\/|v1\/)/.test(path) && !path.includes("..") && !path.includes("\\") && !path.startsWith("//");
        if (!(req.method === "GET" && (read || asset)) &&
            !(req.method === "POST" && play && req.headers.origin === origin)) return deny();
        void serve(req,res,origin).catch(() => res.destroy());
      });
      server = listener;
      address = ip;
      try {
        await new Promise<void>((resolve,reject) => {
          listener.once("error",reject);
          listener.listen(0, ip, resolve);
        });
        const bound = listener.address();
        if (!bound || typeof bound === "string" || listener !== server) throw Error();
        origin = "http://" + ip + ":" + bound.port;
        expires = Date.now() + 120000;
        qr = renderQrCodeSvgDataUrl(origin + "/join#" + code);
        timer = setInterval(() => {
          if (world() !== town || (!paired && Date.now() >= expires)) stop();
        }, 1000);
      } catch {
        if (listener === server) stop();
        return { error: "网络不可用，请检查电脑的网络连接后重试。" };
      }
    }
    return { choices, address, paired, qr, expires, active: !!town };
  }
  return { control, stop };
}
