const fs=require("node:fs");
const {join}=require("node:path");

function write(file,value){
  const tmp=file+".tmp";
  fs.writeFileSync(tmp,value);
  fs.renameSync(tmp,file);
}

function prepare(profile,version){
  const marker=join(profile,"last-version.txt");
  const saves=join(profile,"saves");
  if(fs.existsSync(marker)&&fs.readFileSync(marker,"utf8")===version)return;
  if(fs.existsSync(saves)){
    const files=fs.readdirSync(saves,{withFileTypes:true}).filter(f=>f.isFile()&&f.name.endsWith(".json"));
    if(files.length){
      const dir=join(profile,"backups");
      fs.mkdirSync(dir,{recursive:true});
      const dest=fs.mkdtempSync(join(dir,"before-"+version+"-"+Date.now()+"-"));
      for(const f of files)fs.copyFileSync(join(saves,f.name),join(dest,f.name));
    }
  }
  write(marker,version);
}

function preferences(profile){
  const file=join(profile,"desktop.json");
  let state={};
  try{
    const data=JSON.parse(fs.readFileSync(file,"utf8"));
    if(data && typeof data==="object"&&!Array.isArray(data))state=data;
  }catch(e){if(e.code!=="ENOENT")console.warn("无法读取窗口偏好，使用默认值");}
  return {state,update(changes){
    Object.assign(state,changes);
    try{write(file,JSON.stringify(state));}
    catch{console.warn("未能保存窗口偏好");}
  }};
}

function bounds(saved,screen){
  const valid=saved&&["x","y","width","height"].every(k=>Number.isInteger(saved[k]))&&saved.width>0&&saved.height>0;
  const area=(valid?screen.getDisplayMatching(saved):screen.getPrimaryDisplay()).workArea;
  const width=Math.min(area.width,Math.max(800,valid?saved.width:1280));
  const height=Math.min(area.height,Math.max(540,valid?saved.height:800));
  const fit=(v,start,space)=>valid?Math.max(start,Math.min(v,start+space)):start+Math.floor(space/2);
  return {width,height,x:fit(saved?.x,area.x,area.width-width),y:fit(saved?.y,area.y,area.height-height)};
}
module.exports={prepare,preferences,bounds};
