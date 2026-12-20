// node desktop/windows/check-engine.mjs <fresh LLM-Valley directory>
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { mkdtempSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const game = resolve(process.argv[2], "game");
const profile = mkdtempSync(resolve("tmp/desktop-check-"));
const token = randomUUID();
const busy = createServer();
busy.listen(43180, "127.0.0.1");
try { await once(busy, "listening"); } catch (err) {
  if (err.code !== "EADDRINUSE") throw err;
}
const engine = spawn(join(game, "node.exe"), ["src/desktop.ts"], {
  cwd: game, windowsHide: true, stdio: ["pipe", "pipe", "inherit"],
  env: { SystemRoot: process.env.SystemRoot, LLM_VALLEY_PROFILE: profile, LLM_VALLEY_SESSION: token }
});
const exited = once(engine, "exit");
const timeout = setTimeout(() => engine.kill(), 30000);
const lines = createInterface({ input: engine.stdout });
async function waitFor(prefix) {
  for (;;) {
    const [line] = await Promise.race([once(lines, "line"), exited.then(() => { throw Error("Engine stopped early"); })]);
    if (line.startsWith(prefix)) return line.slice(prefix.length);
  }
}
try {
  const port = Number(await waitFor("VALLEY_READY "));
  assert.ok(port > 43180);
  const url = "http://127.0.0.1:" + port + "/api/saves";
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  assert.equal((await fetch(url)).status, 401);
  const reply = await (await fetch(url + "/demo", { method:"POST", headers, body:"{}" })).json();
  assert.ok(reply.ok);
  const file = join(profile, "saves", reply.slot + ".json");
  const before = readFileSync(file, "utf8");
  // Simulate an unwritable replacement file without touching the original.
  const blocked = file + "." + engine.pid + ".tmp";
  mkdirSync(blocked);
  engine.stdin.write("close\n");
  await waitFor("VALLEY_SAVE_FAILED ");
  assert.equal(readFileSync(file, "utf8"), before);
  renameSync(blocked, blocked + "-released");
  engine.stdin.end();
  assert.equal((await exited)[0], 0);
  assert.notEqual(JSON.parse(readFileSync(file, "utf8")).savedAt, JSON.parse(before).savedAt);
  console.log("PASS: authenticated demo, failed save retained, parent EOF saved and exited");
} finally {
  clearTimeout(timeout);
  if (busy.listening) busy.close();
  if (engine.exitCode === null) engine.kill();
}
