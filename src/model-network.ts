export interface ModelNetwork {proxy:string;stream:boolean;first:number;idle:number;total:number}
export function parseNetwork(input:unknown):ModelNetwork|undefined {
  if(input===undefined)return;
  const bad=()=>{throw new Error("代理需为不含凭据和路径的 HTTP(S) 地址，超时需为 1 至 300 秒的整数");};
  if(!input||typeof input!=="object")return bad();
  const {proxy,stream,first,idle,total}=input as ModelNetwork;
  if(typeof proxy!=="string"||typeof stream!=="boolean"||
    ![first,idle,total].every(n=>Number.isInteger(n)&&n>=1&&n<=300))return bad();
  if(proxy){
    if(!/^https?:\/\/[^\s/?#@\\]+\/?$/i.test(proxy)||!URL.canParse(proxy)||new URL(proxy).port==="0")return bad();
  }
  return {proxy,stream,first,idle,total};
}
