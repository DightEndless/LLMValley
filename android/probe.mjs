import fs from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {setTimeout as wait} from 'node:timers/promises';
const root=process.argv[2];
const report=s=>fs.writeFileSync(join(root,'status'),s);
process.env.LLM_VALLEY_PROFILE=join(root,'profile');
fs.mkdirSync(process.env.LLM_VALLEY_PROFILE,{recursive:true});
process.chdir(join(root,'game'));
const require=createRequire(import.meta.url);
try{
  report(process.version+' · '+process.platform+' · '+process.arch);
  require.extensions['.node']=(m,path)=>process.dlopen(m,join(process.argv[3],'libresvg.so'));
  const {Resvg}=require('@resvg/resvg-js');
  new Resvg('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>').render().asPng();
  const {startServer}=await import('./src/server/web.ts');
  const token=randomUUID();
  const server=await startServer({host:'127.0.0.1',port:43180,autoPort:true,token,corsOrigin:'null',startPaused:true,live:false});
  const origin='http://127.0.0.1:'+server.address().port;
  async function api(path,data){
    const r=await fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)});
    const v=await r.json();
    if(!r.ok||v.ok===false)throw Error(path+' '+v.error);
    return v;
  }
  const state=()=>api('state?view=tray');
  const {slot,day}=await api('saves/demo',{slot:'probe'+Date.now()});
  await api('speed?value=200',{});
  let w;
  for(let i=0;i<240;i++){
    await wait(500);
    w=await state();
    report('海湾镇 · 第 '+w.day+' 天 · '+w.clock);
    if(w.day>day&&!w.settling)break;
  }
  if(w.day<=day)throw Error('day timeout');
  await api('pause',{});
  const before=await state();
  await api('saves/return-title',{slot});
  await api('saves/load',{slot,autoStart:true});
  await api('pause',{});
  const after=await state();
  if(before.day!==after.day||before.residents!==after.residents||before.town!==after.town)throw Error('reload mismatch');
  fs.writeFileSync(join(root,'result.json'),JSON.stringify({node:process.version,platform:process.platform,day,before,after}));
  report('READY '+origin+'/?api=&token='+token);
}catch(e){report(String(e.stack||e));}
