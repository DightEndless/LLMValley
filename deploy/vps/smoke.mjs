import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("VPS access, simulation, save and reload", { timeout: 45000 }, async t => {
  const profile = mkdtempSync(join(tmpdir(), "valley-vps-"));
  const token = randomBytes(32).toString("hex");
  const headers = { authorization: "Bearer " + token, "content-type": "application/json" };
  let child;
  t.after(() => {
    child?.kill();
    rmSync(profile, { recursive: true, force: true });
  });
  async function boot(secret) {
    child = spawn(process.execPath, ["--input-type=module", "-e",
      'process.stdin.once("data",()=>process.emit("SIGTERM")); await import("./deploy/vps/server.mjs")'],
      { env: { ...process.env, LLM_VALLEY_PROFILE: profile, VALLEY_PORT: "0", AI_TOWN_TOKEN: secret } });
    let errors = "";
    child.stderr.on("data", chunk => errors += chunk);
    for await (const chunk of child.stdout) {
      const url = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+/);
      if (url) return url[0];
    }
    throw Error(errors);
  }
  async function stop() {
    const exit = once(child, "exit");
    if (process.platform === "win32") child.stdin.end("stop");
    else child.kill("SIGTERM");
    assert.equal((await exit)[0], 0);
  }
  await assert.rejects(boot(""), /AI_TOWN_TOKEN/);
  const base = await boot(token);
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await fetch(base + "/main.ts")).status, 200);
  const health = await (await fetch(base + "/api/health")).json();
  assert.ok(health.authRequired && !health.running && !health.live);
  const denied = await fetch(base + "/api/saves", { headers: { origin: "https://example.org" } });
  assert.equal(denied.status, 401);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
  assert.equal((await fetch(base + "/api/start", { method: "POST", headers })).status, 200);
  await stop();
  const next = await boot(token);
  const result = await (await fetch(next + "/api/saves/load", {
    method: "POST", headers, body: JSON.stringify({ slot: "web" }),
  })).json();
  assert.equal(result.slot, "web", JSON.stringify(result));
  assert.ok(result.ok && result.day >= 1);
  await stop();
});
