import test from "node:test";
import assert from "node:assert/strict";
import {makeLLMCaller} from "../ai/llm.ts";
import {CHAT_ONLY_TOOL_SCHEMAS} from "../agent/tool-schemas.ts";

test("兼容流请求独立的用量尾包，未返回时不虚报零用量",async t=>{
  let supply=true;
  const requests:boolean[]=[];
  t.mock.method(globalThis,"fetch",async (_url:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));
    requests.push(body.stream && body.stream_options?.include_usage);
    const chunks:unknown[]=[{choices:[{index:0,delta:{role:"assistant",content:"完成"},finish_reason:"stop"}]}];
    if(supply && body.stream_options?.include_usage) chunks.push({choices:[],usage:{
      prompt_tokens:90,completion_tokens:10,total_tokens:100,prompt_tokens_details:{cached_tokens:60},
    }});
    return new Response(chunks.map(e=>"data: "+JSON.stringify(e)+"\n\n").join("")+"data: [DONE]\n\n",
      {headers:{"content-type":"text/event-stream"}});
  });
  const call=makeLLMCaller({model:"demo",baseURL:"http://localhost/v1",apiKey:"fixture"});
  const send=()=>call({messages:[{role:"user",content:"早"}],tools:[]});
  const {usage}=await send();
  assert.equal(usage?.promptTokens,90);
  assert.equal(usage?.completionTokens,10);
  assert.equal(usage?.cachedPromptTokens,60);
  supply=false;
  assert.equal((await send()).usage,undefined);
  assert.deepEqual(requests,[true,true]);
});

test("探险只转发 Responses 公开摘要增量",async t=>{
  const seen:string[]=[];
  const item={id:"rs_1",type:"reasoning",summary:[]};
  const events=[
    {type:"response.created",response:{id:"r",model:"demo",created_at:1}},
    {type:"response.output_item.added",output_index:0,item},
    {type:"response.reasoning_summary_part.added",item_id:item.id,output_index:0,summary_index:0,part:{type:"summary_text",text:""}},
    ...["前往","矿脉"].map(delta=>({type:"response.reasoning_summary_text.delta",item_id:item.id,output_index:0,summary_index:0,delta})),
    {type:"response.reasoning_summary_part.done",item_id:item.id,output_index:0,summary_index:0,part:{type:"summary_text",text:"前往矿脉"}},
    {type:"response.output_item.done",output_index:0,item:{...item,summary:[{type:"summary_text",text:"前往矿脉"}]}},
    {type:"response.output_item.added",output_index:1,item:{id:"msg_1",type:"message",role:"assistant",content:[]}},
    {type:"response.output_text.delta",output_index:1,item_id:"msg_1",content_index:0,delta:"采矿",logprobs:[]},
    {type:"response.output_item.done",output_index:1,item:{id:"msg_1",type:"message",role:"assistant",content:[{type:"output_text",text:"采矿",annotations:[]}]}},
    {type:"response.completed",response:{id:"r",model:"o3",created_at:1,status:"completed",incomplete_details:null,usage:{input_tokens:1,output_tokens:2,total_tokens:3,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:1}}}}
  ];
  t.mock.method(globalThis,"fetch",async()=>new Response(events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join(""),{headers:{"content-type":"text/event-stream"}}));
  const call=makeLLMCaller({protocol:"openai",model:"o3",baseURL:"http://localhost/v1",apiKey:"fixture"});
  await call({messages:[{role:"user",content:"矿区"}],tools:[],previewSummary:x=>seen.push(x)});
  assert.deepEqual(seen,["前往","前往矿脉"]);
});

test("兼容协议的推理字段不进入实况",async t=>{
  const seen:string[]=[];
  const data={choices:[{index:0,delta:{role:"assistant",reasoning_content:"fixture",content:"完成"},finish_reason:"stop"}]};
  t.mock.method(globalThis,"fetch",async()=>new Response("data: "+JSON.stringify(data)+"\n\ndata: [DONE]\n\n",{headers:{"content-type":"text/event-stream"}}));
  await makeLLMCaller({model:"demo",baseURL:"http://localhost/v1",apiKey:"fixture"})({
    messages:[{role:"user",content:"矿区"}],tools:[],previewSummary:x=>seen.push(x)});
  assert.deepEqual(seen,[]);
});

test("普通模型调用连续超时共享 45 秒预算",async t=>{
  let now=1000, attempts=0;
  t.mock.method(Date,"now",()=>now);
  t.mock.method(globalThis,"fetch",async ()=>{
    now+=++attempts===1?30000:15000;
    throw new DOMException("timeout","TimeoutError");
  });
  const call=makeLLMCaller({model:"demo",baseURL:"http://localhost/v1",apiKey:"fixture"});
  await assert.rejects(call({messages:[{role:"user",content:"早"}],tools:[]}),/45 秒/);
  assert.equal(attempts,2);
});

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
  const fallback=await send();
  assert.equal(fallback.content,"普通回复");
  assert.match(fallback.transport!,/成功响应头 \d+ms .*重试 0 .*回退 1/);
  assert.equal(bodies.length,4);
});
