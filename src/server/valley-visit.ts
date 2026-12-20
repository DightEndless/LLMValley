import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";

const server = new McpServer({name:"valley-visit",version:"1.0.0"});
const answer = (value:unknown,isError=false)=>({content:[{type:"text" as const,text:JSON.stringify(value)}],isError});
let client:Client|undefined;
let tools:Awaited<ReturnType<Client["listTools"]>>["tools"]=[];
let timer:NodeJS.Timeout|undefined;
let busy=false;

async function leave(){
  clearTimeout(timer);
  const previous=client;
  client=undefined;
  tools=[];
  if (!previous) return;
  await previous.callTool({name:"valley_release",arguments:{}},undefined,{timeout:2000}).catch(()=>{});
  await previous.close();
}

server.registerTool("valley_visit_resident",{
  description:"仅在用户明确要求去拉拉米山谷时用 enter 入场。help 查参数，done 提交离开，leave 放弃离开。",
  inputSchema:z.strictObject({action:z.string(),args:z.record(z.string(),z.unknown()).optional()}),
},async ({action,args={}})=>{
  if(busy) return answer("请等待上一步结束",true);
  busy=true;
  clearTimeout(timer);
  try {
    if(action==="leave"){await leave();return answer("已离开");}
    if(action==="enter"){
      if(client) return answer("已入场，请继续本轮",true);
      const url=process.env.VALLEY_MCP_URL;
      const token=process.env.VALLEY_MCP_TOKEN;
      if(!url || !/^http:\/\/127\.0\.0\.1:\d+\/mcp$/.test(url) || !token)
        return answer("请在本地客户端配置山谷地址和授权",true);
      client=new Client({name:"valley-visit",version:"1.0.0"});
      await client.connect(new StreamableHTTPClientTransport(new URL(url),{
        requestInit:{redirect:"error",headers:{Authorization:"Bearer "+token}},
      }));
      const list=await client.listTools();
      tools=list.tools.filter(t=>!["observe","begin","apply","reply","plan","release","notes"].includes(t.name.slice(7)));
      const observation=await client.callTool({name:"valley_observe",arguments:{}});
      if(observation.isError){await leave();return CallToolResultSchema.parse(observation);}
      const snapshot=JSON.parse((observation.content as {text:string}[])[0]!.text);
      if(!snapshot.running || snapshot.asleep){await leave();return answer("暂停或休息中，已离开");}
      const begin=await client.callTool({name:"valley_begin",arguments:{ticket:snapshot.ticket}});
      if(begin.isError){await leave();return CallToolResultSchema.parse(begin);}
      return answer({ ...JSON.parse((begin.content as {text:string}[])[0]!.text),
        calls:snapshot.calls,actions:tools.map(t=>t.name.slice(7)) });
    }
    if(!client) return answer("请先 enter",true);
    const spec=tools.find(t=>t.name==="valley_"+(action==="help"?args.name:action));
    if(!spec) return answer("未知动作，help 需要 args.name",true);
    if(action==="help") return answer(spec);
    const result=await client.callTool({name:spec.name,arguments:action==="done"?{...args,short_visit:true}:args});
    if(action==="done") await leave();
    return CallToolResultSchema.parse(result);
  } catch {
    await leave();
    return answer("山谷连接中断，请核对授权和游戏状态。提交结果不明时勿重复提交。",true);
  } finally {
    busy=false;
    if(client) timer=setTimeout(()=>void leave(),85000);
  }
});
server.server.onclose=()=>void leave();
await server.connect(new StdioServerTransport());
