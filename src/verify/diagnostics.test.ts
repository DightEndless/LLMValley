import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,readdir,writeFile,utimes} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {diagnostics,pruneLogs} from "../server/diagnostics.ts";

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
