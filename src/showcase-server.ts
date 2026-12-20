// ============================================================
// 独立轻量 3D 建模展台 HTTP 服务（纯只读静态 + TS 直出，不影响主游戏服务）
// 用法：node src/showcase-server.ts --host 0.0.0.0 --port 3129
// ============================================================

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { INTERIORS } from "./data/interiors.ts";

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = join(here, "..");
const CLIENT_DIR = join(ROOT, "client");
const ASSETS_DIR = join(ROOT, "assets");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ts": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

const args = process.argv.slice(2);
const argVal = (flag: string, def: string) => {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1]! : def;
};
const host = argVal("--host", "0.0.0.0");
const port = Number(argVal("--port", "3129")) || 3129;
const interiorsJson = JSON.stringify({ ok: true, interiors: INTERIORS });

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const p = url.pathname;

  if (p === "/api/interiors") {
    res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
    res.end(interiorsJson);
    return;
  }

  if (p === "/api/npcs/roster") {
    try {
      const raw = await readFile(join(ROOT, "data", "npcs", "roster.json"), "utf8");
      const list = JSON.parse(raw) as Array<{
        id: string;
        name: string;
        role?: string;
        ageGroup?: string;
        appearanceLabel?: string;
        appearance?: unknown;
        alternateAppearances?: Record<string, { label?: string; appearance?: unknown }>;
      }>;
      const npcs = list.map((n) => ({
        id: n.id,
        name: n.name,
        role: n.role ?? "",
        ageGroup: n.ageGroup ?? "adult",
        appearanceLabel: n.appearanceLabel ?? "",
        appearance: n.appearance,
        alternateAppearances: n.alternateAppearances,
      }));
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify({ ok: true, npcs }));
    } catch {
      res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: "读取镇民花名册失败" }));
    }
    return;
  }

  const isAsset = p.startsWith("/assets/");
  const baseDir = isAsset ? ASSETS_DIR : CLIENT_DIR;
  const rel = isAsset ? p.slice("/assets/".length) : (p === "/" ? "showcase.html" : p.replace(/^\/+/, ""));
  const full = resolve(baseDir, rel);
  if (!full.startsWith(resolve(baseDir))) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const ext = extname(full).toLowerCase();
    const raw = await readFile(full);
    const body = ext === ".ts" ? stripTypeScriptTypes(raw.toString("utf8"), { mode: "strip" }) : raw;
    res.writeHead(200, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("Not Found");
  }
});

server.listen(port, host, () => {
  console.log(`3D 建模展台已启动：http://${host}:${port}/showcase.html`);
});
