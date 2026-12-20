// ============================================================
// 服务入口
//
// 用法：
//   node src/serve.ts              假 LLM，不花钱
//   node src/serve.ts --live       真模型
//   node src/serve.ts --port 3180  换端口（默认 3180；0 由系统分配）
//   node src/serve.ts --auto-port  端口占用时自动顺延
//   node src/serve.ts --load       继续 Web 存档
//   node src/serve.ts --auto-start 跳过起始页门控，启动即开跑 AI
//   node src/serve.ts --live --hybrid --speed 16
//   node src/serve.ts --host 0.0.0.0 --cors https://town.example
//   --host 默认 127.0.0.1；--cors 默认 *；--token <secret> 默认读取 AI_TOWN_TOKEN
// ============================================================

import { startServer } from "./server/web.ts";
import { parsePort, PortInUseError, PortValidationError } from "./server/listen.ts";
import { loadConfig, ensureConfigTemplate } from "./config.ts";

const args = process.argv.slice(2);

function option(flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--")) {
    console.error(`${flag} 缺少参数值`);
    process.exit(1);
  }
  return value;
}

async function main() {
  const port = parsePort(option("--port"));
  const live = args.includes("--live");
  const speedIdx = args.indexOf("--speed");
  const speed = speedIdx >= 0 ? Number(args[speedIdx + 1]) : undefined;
  const host = option("--host") ?? "127.0.0.1";
  const token = option("--token") ?? process.env.AI_TOWN_TOKEN;
  const corsOrigin = option("--cors") ?? "*";

  const config = loadConfig();
  const hybrid = args.includes("--hybrid");
  if (live && (hybrid || config.llm.mode !== "fake") && (!config.llm.apiKey || config.llm.apiKey.includes("在这里填"))) {
    const p = ensureConfigTemplate();
    console.error("还没填 apiKey");
    console.error(`   打开 ${p}，把 apiKey 换成你自己的`);
    console.error(`   或者先不带 --live 跑（用假 LLM 看画面）`);
    process.exit(1);
  }

  await startServer({
    port,
    autoPort: args.includes("--auto-port"),
    host,
    token,
    corsOrigin,
    live,
    load: args.includes("--load"),
    hybrid,
    speed,
    startPaused: !args.includes("--auto-start"),
  });
}

main().catch((err: unknown) => {
  console.error("启动失败：", err instanceof PortInUseError || err instanceof PortValidationError ? err.message : err);
  process.exit(1);
});
