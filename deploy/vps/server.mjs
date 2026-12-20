import { isAbsolute } from "node:path";
import { mkdirSync } from "node:fs";
import { parsePort } from "../../src/server/listen.ts";

const token = process.env.AI_TOWN_TOKEN?.trim();
const profile = process.env.LLM_VALLEY_PROFILE;
if (!token || !/^[A-Za-z0-9_-]{32,128}$/.test(token))
  throw Error("AI_TOWN_TOKEN 需要 32–128 位随机字母、数字、下划线或短横线");
if (!profile || !isAbsolute(profile)) throw Error("LLM_VALLEY_PROFILE 必须是独立数据目录的绝对路径");
process.umask(0o077);
mkdirSync(profile, { recursive: true, mode: 0o700 });
const { startServer, getState, saveBeforeShutdown } = await import("../../src/server/web.ts");
const server = await startServer({
  host: "127.0.0.1", port: parsePort(process.env.VALLEY_PORT), token,
  corsOrigin: "", startPaused: true, live: false,
});

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  server.close();
  server.closeAllConnections();
  const state = getState();
  const error = await saveBeforeShutdown(state);
  if (error) console.error(error);
  process.exit(error ? 1 : 0);
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
