import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { enteredSlot, parseImport, parseSaves, readableSaveError, requestSaveApi, sortSaves, type TitleSave } from "./title-save-api.ts";
import { TITLE_VERSION } from "./title-screen.ts";

import { newerRelease } from "./release-check.ts";
test("title version matches the actual package rather than a made-up release", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8"));
  assert.equal(TITLE_VERSION, pkg.version);
});

test("检查更新只提示更高的正式版本",async()=>{
  const check=(tag_name:string,prerelease=false)=>newerRelease("0.1.9",async()=>Response.json({tag_name,prerelease}));
  assert.equal(await check("v0.1.10"),"0.1.10");
  assert.equal(await check("0.1.9"),"");
  assert.equal(await check("v0.1.8"),"");
  assert.equal(await check("v0.2.0",true),"");
  await assert.rejects(check("invalid"));
  await assert.rejects(newerRelease("0.1.1",async()=>new Response(null,{status:403})),/403/);
});
test("latest save sorting is stable, non-mutating and backward compatible without residents", () => {
  const rows: TitleSave[] = [
    { slot: "older", savedAt: "2020-01-01T00:00:00Z", day: 2, season: "spring", weather: "sunny", bots: ["旧居民"] },
    { slot: "newer", savedAt: "2026-12-03T00:00:00Z", day: 3, season: "winter", weather: "snowy", bots: ["新居民"] },
    { slot: "unknown", savedAt: "invalid", day: 1, season: "spring", weather: "sunny", bots: [] },
  ];
  assert.deepEqual(sortSaves(rows).map((s) => s.slot), ["newer", "older", "unknown"]);
  assert.equal(rows[0].slot, "older");
  const parsed = parseSaves({ ok: true, currentSlot: "older", saves: rows });
  assert.equal(parsed.currentSlot, "older"); assert.deepEqual(parsed.saves[1].bots, ["旧居民"]);
  assert.equal(parsed.saves[1].residents, undefined);
});
test("save parsing handles malformed entries without creating false 3D residents", () => {
  assert.throws(() => parseSaves({ ok: false, saves: [] }), /格式/);
  const result = parseSaves({ ok: true, currentSlot: null, saves: [null, { slot: "valid", bots: ["A", 99], residents: [{ name: "B", appearance: {} }, { name: "C", appearance: null }] }] });
  assert.equal(result.saves.length, 1); assert.deepEqual(result.saves[0].bots, ["A"]);
  assert.equal(result.saves[0].residents?.length, 1);
});
test("save API uses only declared local paths and exact JSON bodies (fully mocked fetch)", async () => {
  const seen: Array<{ url: string; method: string; payload: unknown }> = [];
  const apiFetch: typeof fetch = async (url, init) => {
    seen.push({ url: String(url), method: init!.method!, payload: init?.body ? JSON.parse(String(init.body)) : undefined });
    return Response.json({ ok: true });
  };
  const signal = new AbortController().signal;
  await requestSaveApi(apiFetch, "list", undefined, signal);
  await requestSaveApi(apiFetch, "demo", {});
  await requestSaveApi(apiFetch, "load", { slot: "one", autoStart: true });
  await requestSaveApi(apiFetch, "rename", { slot: "one", newSlot: "two" });
  await requestSaveApi(apiFetch, "delete", { slot: "two" });
  await requestSaveApi(apiFetch, "export", { slot: "one" });
  await requestSaveApi(apiFetch, "import", { slot: "copy", payload: { oldWorld: true } });
  assert.deepEqual(seen[0], { url: "/api/saves", method: "GET", payload: undefined });
  assert.deepEqual(seen[1], { url: "/api/saves/demo", method: "POST", payload: {} });
  assert.deepEqual(seen[2].payload, { slot: "one", autoStart: true });
  assert.deepEqual(seen[3].payload, { slot: "one", newSlot: "two" });
  assert.deepEqual(seen[6].payload, { slot: "copy", payload: { oldWorld: true } });
  assert.ok(seen.every((entry) => entry.url.startsWith("/api/saves")));
});
test("API failure, invalid JSON and network errors return readable actionable messages", async () => {
  await assert.rejects(requestSaveApi(async () => Response.json({ ok: false, error: "slot exists" }, { status: 409 }), "new", {}), /标识已被占用/);
  await assert.rejects(requestSaveApi(async () => new Response("not json", { status: 502 }), "list"), /无法读取/);
  await assert.rejects(requestSaveApi(async () => { throw new TypeError("fetch failed"); }, "list"), /本地小镇服务/);
  assert.match(readableSaveError(new DOMException("cancel", "AbortError")), /取消/);
  await assert.rejects(requestSaveApi(async () => Response.json({ ok: false }), "load", {}), /未成功/);
});
test("导入按 UTF-8 请求体大小拒绝超限且不发送网络请求", async () => {
  let requests = 0;
  const fetcher: typeof fetch = async () => { requests++; return Response.json({ ok: true }); };
  await assert.rejects(requestSaveApi(fetcher, "import", { slot: "test", payload: { text: "字".repeat(3 * 1024 * 1024) } }), /8 MB/);
  assert.equal(requests, 0);
});

test("load/new allow legacy ok-only responses while demo must resolve an actual slot", () => {
  assert.equal(enteredSlot({ ok: true }, "old-slot"), "old-slot");
  assert.equal(enteredSlot({ ok: true, slot: "new-demo" }), "new-demo");
  assert.equal(enteredSlot({ ok: true, currentSlot: "active" }), "active");
  assert.throws(() => enteredSlot({ ok: true }), /未返回存档标识/);
});
test("JSON imports preserve legacy save payloads and optionally unwrap the API envelope", () => {
  const payload = { version: 1, bots: [{ name: "单居民" }], tools: { prior: true } };
  assert.deepEqual(parseImport(JSON.stringify(payload)), payload);
  assert.deepEqual(parseImport(JSON.stringify({ ok: true, payload })), payload);
  for (const invalid of ["bad", "null", "[]", '"text"', '{"ok":true,"payload":null}']) assert.throws(() => parseImport(invalid), /JSON|备份/);
});
test("scope boundaries and accessibility/visibility hooks are present (not visual acceptance)", () => {
  const source = readFileSync(new URL("./title-screen.ts", import.meta.url), "utf8");
  const css = readFileSync(new URL("./title-screen.css", import.meta.url), "utf8");
  assert.match(source, /onVisibilityChange\(next\)/);
  assert.match(source, /options\.onEntered\(slot\)/);
  assert.match(source, /visibilityKnown && visible === next/);
  assert.match(source, /page === "saves"\) manager\?\.refresh/);
  assert.match(css, /prefers-reduced-motion/); assert.match(css, /focus-visible/);
  assert.match(css, /max-width: 600px/); assert.match(css, /min-width: 1600px/);
  assert.doesNotMatch(source, /characters\.setAppearance|fetch\("https?:|config\.json/);
  assert.doesNotMatch(css, /^\s*(?:body|:root|\.npc|\.char-drawer|\.modal-backdrop)[\s.{:#]/m);
});
