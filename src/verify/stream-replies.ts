import test from "node:test";
import assert from "node:assert/strict";
import {makeLLMCaller} from "../ai/llm.ts";
import {CHAT_ONLY_TOOL_SCHEMAS} from "../agent/tool-schemas.ts";

test("聊天只预览 reply_user，断流不重发，拒绝流式时回退",async t=>{
  let mode="ok";
  const bodies:Record<string,unknown>[]=[];
  t.mock.method(globalThis,"fetch",async (_url:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));
    bodies.push(body);
    if(mode==="fallback") return body.stream ? Response.json({error:{message:"unsupported stream"}},{status:400}) :
      Response.json({choices:[{index:0,message:{role:"assistant",content:"普通回复"},finish_reason:"stop"}]});
    const chunk=(delta:unknown,finish_reason:string|null=null)=>"data: "+JSON.stringify({choices:[{index:0,delta,finish_reason}]})+"\n\n";
    const part=(args:string,start=false)=>chunk({tool_calls:[{index:0,...start?{id:"call1",type:"function"}:{},function:{...start?{name:"reply_user"}:{},arguments:args}}]});
    const data=chunk({role:"assistant",content:"旁白"})+part('{"text":"早',true)+
      (mode==="ok"?part('安"}')+chunk({},"tool_calls")+"data: [DONE]\n\n":"");
    return new Response(data,{headers:{"content-type":"text/event-stream"}});
  });
  const call=makeLLMCaller({model:"demo",baseURL:"http://localhost/v1",apiKey:"fixture",reasoningEffort:"medium"});
  const seen:string[]=[];
  const send=()=>call({messages:[{role:"user",content:"早"}],tools:CHAT_ONLY_TOOL_SCHEMAS,previewReply:x=>seen.push(x)});
  const result=await send();
  assert.equal(bodies[0]?.reasoning_effort,"medium");
  assert.equal(result.toolCalls[0]?.arguments.text,"早安");
  assert.deepEqual(seen,["早","早安"]);
  mode="interrupt";
  await assert.rejects(send);
  assert.equal(bodies.length,2);
  mode="fallback";
  assert.equal((await send()).content,"普通回复");
  assert.equal(bodies.length,4);
});
