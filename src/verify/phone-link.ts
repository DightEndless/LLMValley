import assert from "node:assert/strict";
import {test} from "node:test";
import {phoneLink,phoneStates} from "../server/phone-link.ts";
import {request} from "node:http";

test("公网：单次配对、同源操作、增量恢复、关闭",async t=>{
  const town={};
  const host="isolated-test.trycloudflare.com",origin="https://"+host;
  let port=0,stopped=false;
  let state:object={day:1,old:true};
  const link=phoneLink(async(_,res)=>{
    res.end(JSON.stringify(phoneStates.get(res)?.(state)??state));
  },()=>town,()=>[],s=>s,async(p,signal)=>{
    port=p; signal.onabort=()=>{stopped=true};return origin;
  });
  t.after(()=>link.stop());
  const start=await link.control({action:"start",address:"quick"});
  assert.ok(start.qr?.startsWith(origin+"/join#"));
  const call=(path:string,headers:Record<string,string>={},method="GET")=>
    new Promise<{status:number,cookie:string,body:string}>((resolve,reject)=>{
      request({hostname:"127.0.0.1",port,method,path,headers:{host,...headers}},r=>{
        let body="";r.on("data",chunk=>body+=chunk);
        r.on("end",()=>resolve({status:r.statusCode!,cookie:r.headers["set-cookie"]?.[0]??"",body}));
      }).on("error",reject).end();
    });
  assert.equal((await call("/api/state")).status,403);
  const join=()=>call("/join",{"x-valley-code":start.qr!.split("#")[1]!,origin},"POST");
  const result=await join();
  assert.match(result.cookie,/Secure; HttpOnly; SameSite=Strict/);
  assert.equal((await join()).status,403);
  const cookie=result.cookie.split(";")[0]!;
  assert.equal((await call("/api/decisions")).status,403);
  assert.equal((await call("/api/decisions?bot=bot_1",{cookie})).status,200);
  assert.equal((await call("/api/decisions",{cookie,origin},"POST")).status,403);
  assert.equal((await call("/api/impressions",{cookie})).status,403);
  assert.match(result.cookie,/Max-Age=2592000/);
  assert.equal((await call("/?phone=1&quick=1",{cookie})).status,200);
  assert.equal((await call("/api/pause",{cookie,origin},"POST")).status,200);
  assert.equal((await call("/api/pause",{cookie,origin:"https://example.org"},"POST")).status,403);
  for(const path of ["/api/desktop/phone","/api/timeline","/api/comm/stream"])assert.equal((await call(path,{cookie})).status,403);
  const poll=async(n:number)=>JSON.parse((await call("/api/state",{cookie,"x-valley-revision":String(n)})).body);
  assert.deepEqual((await poll(0)).changes,state);
  state={day:1,new:true};
  assert.deepEqual(await poll(1),{changes:{new:true},removed:["old"],base:1,revision:2});
  assert.deepEqual((await poll(1)).changes,state);
  link.stop();
  assert.ok(stopped);
  await link.control({action:"start",address:"quick"});
  assert.equal((await call("/?phone=1&quick=1",{cookie})).status,403);
});

test("公网限流后不重复申请，局域网仍可配对",async t=>{
  let attempts=0;
  const town={};
  const link=phoneLink(async()=>{},()=>town,()=>[{name:"local",address:"127.0.0.1"}],s=>s,async()=>{attempts++;throw Error("429")});
  t.after(()=>link.stop());
  for(let i=0;i<2;i++)assert.match((await link.control({action:"start",address:"quick"})).error!,/429/);
  assert.equal(attempts,1);
  assert.ok((await link.control({action:"start",address:"127.0.0.1"})).qr);
});

test("公网：限流后释放监听",async()=>{
  const link=phoneLink(async()=>{},()=>({}),()=>[],s=>s,async()=>{throw Error("429")});
  assert.match((await link.control({action:"start",address:"quick"})).error!,/429/);
  assert.equal((await link.control({})).address,"");
});

test("手机配对：过期后立即换码，已连接不受扫码期限影响", async t=>{
  t.mock.timers.enable({apis:["Date"],now:1_000_000});
  const town={};
  const link=phoneLink(async(_,res)=>{res.end("小镇")},()=>town,
    ()=>[{name:"本地",address:"127.0.0.1"}],url=>url);
  t.after(()=>link.stop());
  const start=()=>link.control({action:"start",address:"127.0.0.1"});
  const first=await start();
  assert.ok(first.qr);
  t.mock.timers.tick(119999);
  assert.ok((await link.control({})).qr);
  t.mock.timers.tick(1);
  const second=await start();
  assert.ok(second.qr && second.qr!==first.qr);
  const url=new URL(second.qr);
  const response=await fetch(url,{method:"POST",headers:{"X-Valley-Code":url.hash.slice(1)}});
  assert.equal(response.status,200);
  t.mock.timers.tick(120001);
  const connected=await link.control({});
  assert.equal(connected.paired,true);
  assert.equal(connected.qr,"");
  await link.control({action:"stop"});
  assert.equal((await link.control({})).paired,false);
});
