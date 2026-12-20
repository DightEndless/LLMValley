import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { Action } from "../types.ts";
import { request, type IncomingHttpHeaders, type OutgoingHttpHeaders } from "node:http";

// 端口 0 分配的本地端口可能恰好在 fetch 的浏览器禁用列表中。
export function requestLocal(port: number, path: string, method = "GET", json?: unknown, extraHeaders?: OutgoingHttpHeaders) {
  return new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const payload = json === undefined ? undefined : JSON.stringify(json);
    const headers = payload === undefined ? extraHeaders :
      { "content-type": "application/json", "content-length": Buffer.byteLength(payload), ...extraHeaders };
    const req = request({ host: "127.0.0.1", port, path, method, headers, signal: AbortSignal.timeout(2000) }, (res) => {
      res.setEncoding("utf8");
      let body = "";
      res.on("data", (chunk) => { body += chunk; });
      res.on("error", reject);
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end(payload);
  });
}

type Frame = { protocolVersion: number; time: number; running?: boolean; thinking?: boolean; actions?: Action[]; bots?: Array<{ id: string }> };
export function subscribeTimeline(port: number, path = "/api/timeline") {
  const frames: Array<{ event: string; data: Frame }> = [];
  const req = request({ host: "127.0.0.1", port, path });
  let headers: IncomingHttpHeaders | undefined;
  let failed: unknown;
  req.on("error", (error) => { failed = error; });
  req.on("response", (res) => {
    if (res.statusCode !== 200 || !/^text\/event-stream/.test(res.headers["content-type"] ?? "")) {
      failed = new Error(`无效的 SSE 响应：HTTP ${res.statusCode}，${res.headers["content-type"]}`);
      res.destroy();
      return;
    }
    headers = res.headers;
    res.setEncoding("utf8");
    let buffer = "";
    res.on("data", (chunk: string) => {
      buffer += chunk;
      let boundary: number;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        const entry = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const match = /^event: (\w+)\ndata: (.+)$/s.exec(entry);
        if (match) frames.push({ event: match[1]!, data: JSON.parse(match[2]!) });
      }
    });
  });
  req.end();
  return {
    frames, get headers() { return headers; }, close: () => req.destroy(),
    async next(predicate: (frame: Frame, event: string) => boolean) {
      for (let i = 0; i < 150; i++) {
        if (failed) throw failed;
        const found = frames.find(({ data, event }) => predicate(data, event));
        if (found) return found.data;
        await delay(20);
      }
      assert.fail(`等不到 SSE 帧：${JSON.stringify(frames)}`);
    },
  };
}
