import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,readdir,writeFile,utimes} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {diagnostics,pruneLogs} from "../server/diagnostics.ts";
import {makeLLMCaller} from "../ai/llm.ts";

test("wire diagnostics retain parameter evidence without bodies and count overlapping stalls once",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"valley-report-"));
  const journal=diagnostics(dir,()=>[]);
  const log=(event:Record<string,unknown>)=>journal.write({slot:"test",botId:"a",callId:1,roundId:1,...event});
  t.mock.method(globalThis,"fetch",async (_url:unknown,init:RequestInit)=>{
    const body=JSON.parse(String(init.body));
    return body.reasoning_effort?Response.json({error:{message:"unsupported reasoning_effort private-echo"}},{status:400}):
      Response.json({choices:[{index:0,message:{role:"assistant",content:"ok"},finish_reason:"stop"}]});
  });
  const call=makeLLMCaller({model:"demo",baseURL:"http://localhost/v1",apiKey:"private-key",reasoningEffort:"low"});
  await call({messages:[{role:"user",content:"private-input"}],tools:[],diagnose:log});
  log({type:"llm_call",durationMs:300});
  log({type:"stop",ms:10000,spans:[{id:"a",start:0,end:10000},{id:"b",start:0,end:6000}]});
  await journal.flush();
  const files=await readdir(dir);
  const read=(suffix:string)=>readFile(join(dir,files.find(x=>x.endsWith(suffix))!),"utf8");
  const raw=await read(".jsonl"),report=await read("-report.txt");
  assert.doesNotMatch(raw+report,/private-/);
  assert.match(raw,/"reasoning_effort":"low"/);
  assert.match(raw,/"mentioned":\["reasoning_effort"\]/);
  assert.match(report,/停表 10\.00秒，其中多人重叠 6\.00秒/);
  assert.match(report,/独占 4\.00秒/);
  assert.match(report,/回退 100\.0%/);
});

test("private detail stays local; configured secrets and access tokens stay out",async()=>{
  const dir=await mkdtemp(join(tmpdir(),"valley-log-"));
  const journal=diagnostics(dir,()=>["fake-model-key"]);
  journal.write({type:"client_error",day:2,slot:"private",message:"private fake-model-key ?token=fake-access",apiKey:"fake-field"});
  await journal.flush();
  const path=join(dir,(await readdir(dir))[0]!);
  const raw=await readFile(path,"utf8");
  assert.match(raw,/private/);
  assert.doesNotMatch(raw,/fake-/);
  assert.doesNotMatch(JSON.stringify(journal.summary()),/private/);
  assert.equal(JSON.parse(raw).day,2);
  await writeFile(join(dir,"keep.txt"),"keep");
  await utimes(path,new Date(0),new Date(0));
  await pruneLogs(dir);
  assert.deepEqual(await readdir(dir),["keep.txt"]);
  await writeFile(path,"1234");
  await pruneLogs(dir,3);
  assert.deepEqual(await readdir(dir),["keep.txt"]);
});
