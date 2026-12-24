window.addEventListener("valley:first-frame",()=>{
  requestAnimationFrame(()=>{ document.documentElement.dataset.valleyReady="true"; });
},{once:true});

window.valleyBack=()=>{
  const dialog=document.querySelector("dialog[open]");
  if(dialog){
    if(dialog.requestClose)dialog.requestClose();
    else if(dialog.dispatchEvent(new Event("cancel",{cancelable:true})))dialog.close();
    return true;
  }
  const screen=document.querySelector("body.title-active #start-screen");
  const panels=()=>document.querySelectorAll(".open:not(#start-screen)").length;
  const before=panels();
  const target=screen && !before ? screen : window;
  const key=new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true});
  if(!target.dispatchEvent(key)||panels()<before)return true;
  if(screen&&screen.dataset.titlePage!=="home"){
    screen.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));
    return true;
  }
  if(document.body.classList.contains("pure-mode")){
    document.getElementById("btn-exit-pure")?.click();
    return true;
  }
  return false;
};

// Keep the full local controls on handsets; paired browsers intentionally have fewer.
window.addEventListener("valley:first-frame",async()=>{
  if(Math.min(innerWidth,innerHeight)>600 && innerWidth>900)return;
  const {setupPhoneMenu}=await import("/modules/ui/phone-link.ts");
  if(document.getElementById("phone-menu"))return;
  setupPhoneMenu(()=>document.querySelector('[data-bot-modal="diary"]')?.click());
  const grid=document.querySelector("#phone-menu > div");
  for(const id of ["btn-manage-modal","btn-conn-status","btn-hud-return-title"]){
    const btn=document.getElementById(id);
    btn.classList.remove("hide-sm");
    grid.append(btn);
  }
  const style=document.createElement("style");
  style.textContent=`
    .hud-top-right .hud-top-row {position:fixed!important;inset:auto 10px 10px auto!important;width:auto!important;margin:0!important}
    .hud-top-row .hud-divider {display:none}
    #phone-menu #btn-conn-status::after {content:"连接"}
    #phone-menu #conn-label {display:none}
    #phone-menu #btn-manage-modal::after {content:"设置"}
    #phone-menu {overflow:auto;box-sizing:border-box}
    #phone-menu .hud-btn {height:clamp(38px,10dvh,49px)}
    @media(orientation:portrait){
      #bot-card {bottom:72px!important;max-width:calc(100vw - 20px);box-sizing:border-box}
      #map-pill-wrap {top:96px!important;right:8px!important;left:auto!important;transform:none!important}
      #map-pill-wrap .map-pill-bar {flex-direction:column;align-items:end}
      #btn-map-switcher {min-width:0;width:90px;padding-inline:4px}
      .hud-top-left-stack>.hud-community {max-width:calc(100vw - 116px)}
    }
    @media(orientation:landscape){
      #bot-card {max-width:calc(100vw - 210px)}
      #phone-menu>div {grid-template-columns:repeat(4,minmax(0,1fr))}
      #phone-menu {width:min(460px,95vw)}
    }
  `;
  document.head.append(style);
},{once:true});
window.addEventListener("message",function attach(e){
  if(e.data!=="valley-documents"||e.ports.length!==1||e.source!=null)return;
  const port=e.ports[0];
  window.valleyScan=()=>port.postMessage("scan");
  let pending;
  port.onmessage=({data})=>{
    if(!pending)return;
    if(data.startsWith("+")){pending.parts.push(data.slice(1));return;}
    const task=pending;pending=null;
    if(data==="opened")task.resolve(task.parts.join("").replace(/^\uFEFF/,""));
    else if(data==="saved")task.resolve(true);
    else if(data==="cancel")task.resolve(null);
    else task.reject(new Error(data.replace(/^error:/,"")));
  };
  window.valleyDocument=(slot,text)=>new Promise((resolve,reject)=>{
    if(pending)throw Error("请先完成当前文件操作。");
    pending={resolve,reject,parts:[]};
    if(!slot){port.postMessage("open");return;}
    port.postMessage("save:"+slot);
    for(let i=0;i<text.length;){
      let end=Math.min(i+32768,text.length);
      if(/[\uD800-\uDBFF]/.test(text[end-1]))end--;
      port.postMessage("+"+text.slice(i,end));i=end;
    }
    port.postMessage("end");
  });
  window.removeEventListener("message",attach);
});
document.documentElement.dataset.valleyAndroid="true";

// Android keyboards can emit full-width punctuation even for ADB and hardware key events.
document.addEventListener("DOMContentLoaded",()=>{
  const address=document.getElementById("conn-api-base");
  const form=document.getElementById("conn-form");
  const feedback=document.getElementById("conn-feedback");
  address.inputMode="url";
  address.autocapitalize="none";
  address.spellcheck=false;
  address.placeholder="https://服务器地址 或 http://局域网地址:端口";
  const hint=document.createElement("small");
  hint.textContent="公网请使用 HTTPS。HTTP 仅适合可信局域网，令牌和存档不会加密。";
  address.after(hint);
  function check(event){
    const raw=address.value.trim();
    if(!raw)return;
    const normalized=raw.replaceAll("：",":").replaceAll("。",".").replace(/^(https?):[、／/]{2}/i,"$1://");
    try{
      const url=new URL(normalized);
      if(!/^https?:$/.test(url.protocol)||url.username||url.password||url.search||url.hash||url.origin===location.origin)throw Error();
      address.value=normalized;
    }catch{
      event.preventDefault();
      event.stopImmediatePropagation();
      feedback.textContent="请填写完整的 HTTP 或 HTTPS 地址，令牌请单独填写。";
      feedback.className="conn-feedback err";
    }
  }
  form.addEventListener("submit",check,true);
  document.getElementById("btn-test-conn").addEventListener("click",check,true);
});
