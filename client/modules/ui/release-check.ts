export const releasePage="https://github.com/DightEndless/LLMValley/releases/latest";

export async function newerRelease(current:string, request=fetch):Promise<string>{
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),8000);
  try{
    const response=await request("https://api.github.com/repos/DightEndless/LLMValley/releases/latest",{
      signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"
    });
    if(!response.ok) throw Error("GitHub 请求失败（"+response.status+"）");
    const release=await response.json();
    if(release.draft||release.prerelease)return "";
    const tag=release.tag_name;
    if(typeof tag!=="string"||!/^v?\d+\.\d+\.\d+$/.test(tag))throw Error("无法识别版本号");
    const version=tag.replace(/^v/,"");
    const local=current.split(".").map(Number);
    for(const [i,n] of version.split(".").map(Number).entries()){
      if(n!==local[i])return n>local[i]! ? version : "";
    }
    return "";
  }finally{clearTimeout(timer);}
}
