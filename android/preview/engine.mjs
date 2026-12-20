import fs from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=process.argv[2], session=process.argv[4];
function signal(value){
  const name=join(root,'status');
  fs.writeFileSync(name+'.tmp',value);
  fs.renameSync(name+'.tmp',name);
}
try{
  process.env.LLM_VALLEY_PROFILE=join(root,'profile');
  fs.mkdirSync(process.env.LLM_VALLEY_PROFILE,{recursive:true});
  process.chdir(fileURLToPath(new URL('.',import.meta.url)));
  const {startServer,getState,saveBeforeShutdown}=await import('./src/server/web.ts');
  const {loadConfig}=await import('./src/config.ts');
  const {llm}=loadConfig();
  const server=await startServer({host:'127.0.0.1',port:43180,autoPort:true,token:session,
    corsOrigin:'null',startPaused:true,live:Boolean(llm.apiKey&&!llm.apiKey.includes('在这里填'))});
  const port=server.address().port;
  const host='127.0.0.1:'+port;
  // The WebView's HttpOnly cookie never becomes part of the page URL or connection settings.
  server.prependListener('request',req=>{
    if(req.headers.host===host&&(!req.headers.origin||req.headers.origin==='http://'+host)
      &&req.headers.cookie?.split(/;\s*/).includes('valley='+session)){
      req.headers.authorization='Bearer '+session;
    }
  });
  const {formatClock}=await import('./src/core/time.ts');
  // Never copy messages, model output or action arguments into a system notification.
  const verbs={till:'翻地',plant:'播种',water:'浇水',harvest:'收获作物',fish:'钓鱼',forage:'采集',
    mine:'采矿',craft:'制作物品',livestock:'照顾动物',store:'整理仓库',take:'取物',ship:'出货',
    go:'赶路',talk:'交谈',landmark:'探索小镇',shop:'购物',eat:'吃饭',sleep:'休息',idle:'休息'};
  async function command(action){
    const state=getState();
    if(action==='save')return {error:await saveBeforeShutdown(state)};
    if(!state.started)return {started:false};
    if((action==='pause'||action==='resume')&&!state.daySettlement&&!state.settlingNight){
      const result=await fetch('http://'+host+'/api/'+action,{
        method:'POST',headers:{Authorization:'Bearer '+session},signal:AbortSignal.timeout(4000)
      });
      await result.text();
      if(!result.ok)throw Error('control');
    }
    const {world}=state;
    const residents=Array.from(world.bots.values(),bot=>bot.name+' · '+
      (bot.asleep?'睡觉':verbs[bot.currentAction?.type]||'自由活动'));
    return {started:true,town:world.townProfile?.name||'拉拉米山谷',
      season:world.season,weather:world.weather.type,day:world.day,clock:formatClock(world.time),
      running:state.running,settling:!!state.settlingNight,review:!!state.daySettlement,residents};
  }
  // Private app storage only. Publish complete replies by atomic rename.
  let busy=false;
  const cmd=join(root,'checkpoint');
  setInterval(async()=>{
    if(busy||!fs.existsSync(cmd))return;
    busy=true;
    try{
      const [id,action]=fs.readFileSync(cmd,'utf8').split(':');
      fs.unlinkSync(cmd);
      if(!/^[a-f0-9-]{36}$/.test(id))return;
      const reply=await command(action).catch(()=>({error:'本机小镇暂时无法响应，请重试。'}));
      const ack=join(root,'ack-'+id);
      fs.writeFileSync(ack+'.tmp',JSON.stringify(reply));
      fs.renameSync(ack+'.tmp',ack);
    }catch{ /* Host reports timeout rather than claiming a successful save. */ }
    finally{busy=false;}
  },300);
  signal('READY '+port);
}catch(e){
  signal('ERROR '+e.name);
}
