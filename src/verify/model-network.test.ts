import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {makeLLMCaller} from "../ai/llm.ts";
import {parseNetwork} from "../model-network.ts";

test("model routes are independent and failed proxy never falls through",async t=>{
  let hits=0,tunnels=0;
  const target=createServer((req,res)=>{
    hits++;
    res.setHeader("content-type","application/json");
    res.end(JSON.stringify({choices:[{index:0,message:{role:"assistant",content:"OK"},finish_reason:"stop"}]}));
  });
  const proxy=createServer();
  proxy.on("connect",(_,socket)=>{tunnels++;socket.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");});
  async function open(s:ReturnType<typeof createServer>){
    s.listen(0,"127.0.0.1");
    await once(s,"listening");
    t.after(()=>{s.close();s.closeAllConnections();});
    const a=s.address();
    assert.ok(a&&typeof a==="object");
    return "http://127.0.0.1:"+a.port;
  }
  const baseURL=await open(target),url=await open(proxy);
  const network={proxy:url,first:2,idle:2,total:3,stream:false};
  assert.throws(()=>parseNetwork({...network,proxy:"http://user:pass@localhost"}));
  const send=(proxy:string)=>makeLLMCaller({baseURL,model:"demo",apiKey:"fixture",network:{...network,proxy}})({
    messages:[{role:"user",content:"hi"}],tools:[]});
  await Promise.all([send("").then(r=>assert.equal(r.content,"OK")),assert.rejects(send(url))]);
  assert.equal(hits,1);
  assert.ok(tunnels>0);
});
