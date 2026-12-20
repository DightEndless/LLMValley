const {app,screen,BrowserWindow,Menu,Tray,dialog,nativeImage,shell}=require("electron");
const {prepare,preferences,bounds}=require("./profile.cjs");
const {spawn}=require("node:child_process");
const fs=require("node:fs");
const {join}=require("node:path");
const {randomUUID}=require("node:crypto");
const {createInterface}=require("node:readline");
const smoke=process.argv.includes("--valley-smoke");
const profile=smoke ? fs.mkdtempSync(join(app.getPath("temp"),"valley-check-"))
  : join(app.getPath("appData"),"LaramieValley");
fs.mkdirSync(profile,{recursive:true});
app.setPath("userData",profile);
const token=randomUUID();
const game=join(__dirname,"game");
let testFile, initialSave, prefs, splash, snapshotTimer;
function snapshot(){
  if(!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen())return;
  prefs.update({bounds:win.getNormalBounds(),maximized:win.isMaximized()});
}
function background(){
  snapshot();
  win.webContents.setAudioMuted(true);
  if(process.platform==="darwin")win.hide();
  else win.minimize(); // GNOME may hide the tray
}
let win, tray, engine, origin, closing=false, prompting=false, done=false, timer;
function show(){
  if(splash&&!splash.isDestroyed()){splash.focus();return;}
  if (!win || win.isDestroyed()) return;
  win.webContents.setAudioMuted(false);
  if(win.isMinimized())win.restore();
  win.show();
  win.focus();
}
function fail(error){
  if(done)return;
  done=true;
  engine?.stdin.end();
  if(smoke) console.error(error);
  else dialog.showErrorBox("拉拉米山谷",error.message);
  app.exit(1);
}
function save(){
  if(closing || done)return;
  snapshot();
  closing=true;
  engine.stdin.write("close\n");
}
async function api(path,post=false){
  const r=await fetch(origin+"api/"+path,{method:post?"POST":"GET",
    headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
    body:post?"{}":undefined,signal:AbortSignal.timeout(4000)});
  if(!r.ok)throw Error("小镇连接失败："+r.status);
  return r.json();
}
const status=()=>api("state?view=tray");
async function close(){
  if(prompting || closing || done)return;
  prompting=true;
  try{
    if(!(await status()).started)return save();
    if(prefs.state.close==="save")return save();
    if(prefs.state.close==="background")return background();
    const {response,checkboxChecked}=await dialog.showMessageBox(win,{message:"离开小镇？",
      checkboxLabel:"记住我的选择（可在托盘菜单重设）",
      detail:"留在后台时，运行中的小镇仍可能产生模型费用。",buttons:["保存并退出","留在后台","返回游戏"],cancelId:2});
    if(closing || done || response===2)return;
    if(checkboxChecked)prefs.update({close:response===0?"save":"background"});
    if(response===0)save();
    else background();
  }catch(err){dialog.showErrorBox("无法确认小镇状态",err.message);}
  finally{prompting=false;}
}
let usage="近期费用估算中…",lastUsage=0;
async function refresh(){
  if(closing||done)return;
  try{
    const w=await status();
    if(w.started && Date.now()-lastUsage>60000){
      lastUsage=Date.now();
      try{
        const data=await api("usage?pricing=deepseek_standard");
        usage="近期日志 · DeepSeek 标准价估算 ¥"+data.total.estimatedCost.toFixed(4);
      }catch{usage="费用估算暂不可用";}
    }
    if(done||closing)return;
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:w.started?w.town+" · 第"+w.day+"天 "+w.clock+" · "+w.residents+" 人 · "+(w.running?"运行中":"已暂停"):"拉拉米山谷",enabled:false},
      {label:usage,enabled:false,visible:w.started},
      {label:"返回山谷",click:show},
      {label:w.running?"暂停小镇":"恢复小镇",enabled:w.started&&!w.settling&&!w.settlement,
       click:()=>api(w.running?"pause":"resume",true).then(refresh).catch(e=>dialog.showErrorBox("操作失败",e.message))},
      {label:"下次关闭时重新选择",click:()=>prefs.update({close:null})},
      {label:"打开数据目录",click:()=>shell.openPath(profile)},
      {label:"保存并退出",click:save}
    ]));
  }catch{}
}
async function open(port){
  origin="http://127.0.0.1:"+port+"/";
  const icon=nativeImage.createFromPath(join(__dirname,"sprout.png"));
  await splash.webContents.executeJavaScript("stage(1)");
  const rect=bounds(prefs.state.bounds,screen);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:"拉拉米山谷",submenu:[
      {label:"打开数据目录",click:()=>shell.openPath(profile)},
      {label:"下次关闭时重新选择",click:()=>prefs.update({close:null})},
      {type:"separator"},
      {label:"保存并退出",accelerator:"CmdOrCtrl+Q",click:save}
    ]},
    {role:"editMenu"},{role:"windowMenu"}
  ]));
  win=new BrowserWindow({...rect,minWidth:Math.min(rect.width,800),minHeight:Math.min(rect.height,540),show:false,
    icon,backgroundColor:"#f5e5be",autoHideMenuBar:true,
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  const web=win.webContents;
  web.setWindowOpenHandler(()=>({action:"deny"}));
  web.on("will-navigate",(e,url)=>{if(!url.startsWith(origin))e.preventDefault();});
  web.session.webRequest.onBeforeSendHeaders((d,next)=>{
    if(d.webContentsId===web.id && (d.url.startsWith(origin+"api/")||d.url.startsWith(origin+"v1/")))
      d.requestHeaders.Authorization="Bearer "+token;
    next({requestHeaders:d.requestHeaders});
  });
  web.on("before-input-event",(e,k)=>{
    if(k.type==="keyDown" && k.key==="F11"&&!k.isAutoRepeat){e.preventDefault();win.setFullScreen(!win.isFullScreen());}
  });
  win.on("close",e=>{if(!done){e.preventDefault();void close();}});
  win.on("restore",()=>web.setAudioMuted(false));
  for(const event of ["resize","move","maximize","unmaximize"]){
    win.on(event,()=>{
      clearTimeout(snapshotTimer);
      snapshotTimer=setTimeout(snapshot,350);
    });
  }
  if(prefs.state.maximized)win.maximize();
  web.once("dom-ready",()=>{
    if(!splash.isDestroyed())void splash.webContents.executeJavaScript("stage(2)");
  });
  await win.loadURL(origin);
  await web.executeJavaScript("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
  splash.destroy();
  show();
  if(smoke){
    await new Promise(r=>setTimeout(r,4000));
    const result=await web.executeJavaScript(`(async()=>{
      const state=await fetch('/api/state?view=tray');
      if(!state.ok || !document.querySelector('canvas'))throw Error('page not ready '+state.status);
      return (await fetch('/api/saves/demo',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json();
    })()`);
    if(!result.ok || !(await status()).started)throw Error("demo failed");
    testFile=join(profile,"saves",result.slot+".json");
    initialSave=JSON.parse(fs.readFileSync(testFile)).savedAt;
    fs.writeFileSync(join(process.cwd(),"valley-smoke.png"),(await web.capturePage()).toPNG());
    prefs.update({close:"background"});
    await close();
    if(!web.isAudioMuted())throw Error("background failed");
    show();
    if(web.isAudioMuted())throw Error("restore failed");
    prefs.update({close:"save"});
    await close();
    return;
  }
  clearTimeout(timer);
  tray=new Tray(icon.resize({width:20,height:20}));
  tray.setToolTip("拉拉米山谷");
  tray.on("click",show);
  void refresh();
  setInterval(refresh,15000);
}
async function start(){
  prefs=preferences(profile);
  splash=new BrowserWindow({width:720,height:420,show:false,frame:false,resizable:false,
    backgroundColor:"#fff8dc",webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  splash.on("close",e=>{if(engine&&!done){e.preventDefault();save();}});
  await splash.loadFile(join(__dirname,"splash.html"));
  splash.show();
  if(smoke){
    await new Promise(r=>setTimeout(r,650));
    fs.writeFileSync(join(process.cwd(),"valley-start.png"),(await splash.webContents.capturePage()).toPNG());
  }
  try{prepare(profile,app.getVersion());}
  catch{throw Error("无法备份存档，请检查磁盘空间与用户目录写入权限。原存档未更改。");}
  timer=setTimeout(()=>fail(Error("启动超时")),60000);
  engine=spawn(join(game,process.platform==="win32"?"node.exe":"node"),["src/desktop.ts"],{
    cwd:game,windowsHide:true,env:{...process.env,LLM_VALLEY_PROFILE:profile,LLM_VALLEY_SESSION:token},
    stdio:["pipe","pipe",smoke?"inherit":"ignore"]});
  engine.on("error",fail);
  engine.stdin.on("error",fail);
  engine.on("exit",code=>{
    if(done)return;
    if(!closing || code!==0)return fail(Error("小镇服务意外退出"));
    if(smoke && (!testFile || JSON.parse(fs.readFileSync(testFile)).savedAt===initialSave))
      return fail(Error("save timestamp did not advance"));
    done=true;
    if(smoke)console.log("PASS: authenticated page, demo, background, restore and shutdown");
    app.exit(0);
  });
  createInterface({input:engine.stdout}).on("line",line=>{
    const ready=/^VALLEY_READY (\d+)$/.exec(line);
    if(ready&&!origin)open(ready[1]).catch(fail);
    if(closing&&line.startsWith("VALLEY_SAVE_FAILED ")){
      closing=false;
      if(smoke)return fail(Error(line));
      show();
      dialog.showErrorBox("未能保存，游戏仍在运行",line.slice(19));
    }
  });
}
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on("second-instance",show);
  app.on("activate",show);
  app.on("before-quit",e=>{if(engine&&!done){e.preventDefault();save();}});
  app.whenReady().then(start).catch(fail);
}
