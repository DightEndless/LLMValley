// ============================================================
// NPC 3D 体素建模独立预览服务（零侵入主项目代码）
// 用法：node npc-authoring-kit/preview/server.ts [--port 3129]
// ============================================================

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripTypeScriptTypes } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const kitDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(kitDir, "..");

const args = process.argv.slice(2);
const portIdx = args.indexOf("--port");
const PORT = portIdx >= 0 ? Number(args[portIdx + 1]) : 3129;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".ts": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

/**
 * 动态桥接模块：合并原版 voxel-wardrobe-base.ts 与 npc-authoring-kit/custom-wardrobe-code.ts
 * 使主项目的 voxel-human.ts 零改动即可渲染全部新增 NPC 专属体素部件。
 */
const WARDROBE_BRIDGE_JS = `
import * as THREE from "../../vendor/three.module.min.js";
import * as base from "./voxel-wardrobe-base.ts";
import * as custom from "/custom-wardrobe-code.ts";

export function addHeadwearAndFaceAcc(part, app, m) {
  base.addHeadwearAndFaceAcc(part, app, m);
  if (custom.addNpcHeadwearAndFaceAcc) {
    custom.addNpcHeadwearAndFaceAcc(part, app, m);
  }
}

export function buildTiltedHeadwear(app, m, style) {
  const g1 = base.buildTiltedHeadwear(app, m, style);
  const g2 = custom.buildNpcTiltedHeadwear ? custom.buildNpcTiltedHeadwear(app, m, style) : null;
  if (g1 && g2) {
    const wrap = new THREE.Group();
    wrap.add(g1);
    wrap.add(g2);
    return wrap;
  }
  return g1 || g2 || null;
}

export function addTorsoWardrobe(part, app, m) {
  base.addTorsoWardrobe(part, app, m);
  if (custom.addNpcTorsoWardrobe) {
    custom.addNpcTorsoWardrobe(part, app, m);
  }
}

export function addArmWardrobe(part, app, m, side) {
  base.addArmWardrobe(part, app, m, side);
  if (custom.addNpcArmWardrobe) {
    custom.addNpcArmWardrobe(part, app, m, side);
  }
}

export function buildLeftHandProp(app, style) {
  const g1 = base.buildLeftHandProp(app, style);
  const g2 = custom.buildNpcLeftHandProp ? custom.buildNpcLeftHandProp(app, style) : null;
  if (g1 && g2) {
    const wrap = new THREE.Group();
    wrap.add(g1);
    wrap.add(g2);
    return wrap;
  }
  return g1 || g2 || null;
}

export function addLegWardrobe(part, app, m) {
  base.addLegWardrobe(part, app, m);
  if (custom.addNpcLegWardrobe) {
    custom.addNpcLegWardrobe(part, app, m);
  }
}
`;

function sendFile(res: http.ServerResponse, absPath: string, transformTs = false): void {
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found: " + absPath);
    return;
  }
  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME[ext] ?? "application/octet-stream";
  if (transformTs || ext === ".ts") {
    const src = fs.readFileSync(absPath, "utf8");
    const js = stripTypeScriptTypes(src, { mode: "strip" });
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(js);
    return;
  }
  res.writeHead(200, {
    "Content-Type": mime,
    "Cache-Control": "no-store",
  });
  fs.createReadStream(absPath).pipe(res);
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
    const p = decodeURIComponent(url.pathname);

    if (p === "/" || p === "/index.html") {
      sendFile(res, path.join(__dirname, "index.html"));
      return;
    }

    if (p === "/api/roster") {
      sendFile(res, path.join(kitDir, "roster-draft.json"));
      return;
    }

    if (p === "/client/modules/character/voxel-wardrobe.ts") {
      res.writeHead(200, {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(WARDROBE_BRIDGE_JS);
      return;
    }

    if (p === "/client/modules/character/voxel-wardrobe-base.ts") {
      sendFile(res, path.join(repoRoot, "client", "modules", "character", "voxel-wardrobe.ts"), true);
      return;
    }

    if (p === "/custom-wardrobe-code.ts") {
      const customPath = path.join(kitDir, "custom-wardrobe-code.ts");
      if (!fs.existsSync(customPath)) {
        res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
        res.end("export {};");
        return;
      }
      sendFile(res, customPath, true);
      return;
    }

    if (p.startsWith("/client/")) {
      const rel = p.slice("/client/".length);
      const target = path.resolve(repoRoot, "client", rel);
      if (!target.startsWith(path.resolve(repoRoot, "client"))) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
      sendFile(res, target);
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(String(err));
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`NPC 3D Voxel Preview running at http://0.0.0.0:${PORT}`);
});
