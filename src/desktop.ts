import { createInterface } from "node:readline";
import { loadConfig } from "./config.ts";
import { getState, startServer, saveBeforeShutdown } from "./server/web.ts";

const token = process.env.LLM_VALLEY_SESSION;
if (!token || !process.env.LLM_VALLEY_PROFILE) throw new Error("Desktop host required");
delete process.env.LLM_VALLEY_SESSION;
const { llm } = loadConfig();
// Prefer a stable origin for WebView storage. The actual listener chooses a free port.
const server = await startServer({
  host: "127.0.0.1", port: 43180, autoPort: true, token, corsOrigin: "null",
  live: Boolean(llm.apiKey && !llm.apiKey.includes("在这里填")), startPaused: true, phonePairing: true
});
const address = server.address();
if (!address || typeof address === "string") throw new Error("Missing local port");

const input = createInterface({ input: process.stdin });
let stopping = false;
let orphaned = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  const state = getState()!;
  const error = await saveBeforeShutdown(state);
  if (error && !orphaned) {
    stopping = false;
    console.log("VALLEY_SAVE_FAILED " + error);
    return;
  }
  await state.journal?.flush();
  state.requestShutdown?.();
}
input.on("line", line => { if (line === "close") void shutdown(); });
// Losing the parent pipe must not leave a paid simulation running.
input.on("close", () => { orphaned = true; void shutdown(); });
console.log("VALLEY_READY " + address.port);
