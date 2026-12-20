import assert from "node:assert/strict";
import type { IncomingHttpHeaders, Server } from "node:http";
import { test } from "node:test";
import { buildTownBlueprint } from "../data/town.ts";
import { startServer } from "../server/web.ts";
import { requestLocal, subscribeTimeline } from "./http.ts";

const token = "test-secret-123";
const corsOrigin = "https://example.local";

function assertCors(headers: IncomingHttpHeaders | undefined, origin = corsOrigin) {
  assert.ok(headers);
  assert.equal(headers["access-control-allow-origin"], origin);
  assert.equal(headers["access-control-allow-headers"], "Authorization, Content-Type");
  assert.equal(headers["access-control-allow-methods"], "GET, POST, HEAD, OPTIONS");
}

function localAddress(server: Server) {
  const address = server.address();
  assert.ok(address && typeof address === "object");
  assert.equal(address.address, "127.0.0.1");
  return address;
}

function closeServer(server: Server) {
  return new Promise<void>((resolve, reject) =>
    server.close((err) => err ? reject(err) : resolve()));
}

test("远程 API：预检和健康检查公开，其余端点验证令牌并返回 CORS", { timeout: 8000 }, async () => {
  const server = await startServer({ port: 0, host: "127.0.0.1", live: false, token, corsOrigin });
  let stream: ReturnType<typeof subscribeTimeline> | undefined;
  try {
    const { port } = localAddress(server);
    const bearer = { Authorization: `Bearer ${token}`, Origin: corsOrigin };
    for (const path of ["/api/state", "/api/not-an-endpoint"]) {
      const preflight = await requestLocal(port, path, "OPTIONS", undefined, {
        Origin: corsOrigin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization",
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.body, "");
      assertCors(preflight.headers);
    }

    const health = await requestLocal(port, "/api/health");
    assert.equal(health.status, 200);
    assertCors(health.headers);
    assert.deepEqual(JSON.parse(health.body), {
      ok: true, protocolVersion: 1, authRequired: true, live: false, running: true, speed: 1,
    });
    const head = await requestLocal(port, "/api/health", "HEAD");
    assert.equal(head.status, 200);
    assert.equal(head.body, "");
    assertCors(head.headers);

    for (const [path, method] of [
      ["/api/state", "GET"], ["/api/pause", "POST"], ["/api/map/town", "GET"], ["/api/timeline", "GET"],
    ]) {
      for (const authorization of ["", "Bearer bad", "Bearer test-secret-124"]) {
        const response = await requestLocal(port, path!, method, undefined,
          authorization ? { Authorization: authorization } : undefined);
        assert.equal(response.status, 401, `${method} ${path}`);
        assertCors(response.headers);
        assert.deepEqual(JSON.parse(response.body), {
          ok: false, error: "需要有效的访问令牌（token）", code: "UNAUTHORIZED", protocolVersion: 1,
        });
      }
    }
    const wrongQuery = await requestLocal(port, "/api/timeline?token=wrong");
    assert.equal(wrongQuery.status, 401);
    assertCors(wrongQuery.headers);
    assert.equal((await requestLocal(port, "/")).status, 200);

    const before = Date.now();
    const response = await requestLocal(port, "/api/state", "GET", undefined, bearer);
    assert.equal(response.status, 200);
    assertCors(response.headers);
    const state = JSON.parse(response.body);
    assert.equal(state.protocolVersion, 1);
    assert.ok(Number.isInteger(state.serverTime) && state.serverTime >= before && state.serverTime <= Date.now());
    assert.equal("town" in state, false);
    assert.equal(state.running, true, "未授权的暂停不能改变世界");

    stream = subscribeTimeline(port, `/api/timeline?token=${encodeURIComponent(token)}`);
    const initial = await stream.next((_, event) => event === "timeline");
    assert.equal(initial.protocolVersion, 1);
    assertCors(stream.headers);
    const pause = await requestLocal(port, "/api/pause", "POST", undefined,
      { Authorization: `bEaReR  ${token}` });
    assert.equal(pause.status, 200);
    assertCors(pause.headers);
    const paused = await stream.next((frame, event) => event === "timeline" && frame.running === false);
    assert.equal(paused.protocolVersion, 1);
    assert.equal(JSON.parse((await requestLocal(port, "/api/health")).body).running, false);

    const map = await requestLocal(port, "/api/map/town", "GET", undefined, bearer);
    assert.equal(map.status, 200);
    assertCors(map.headers);
    assert.equal(map.headers["cache-control"], "no-store");
    assert.deepEqual(JSON.parse(map.body), buildTownBlueprint());

    const invalidMethod = await requestLocal(port, "/api/map/town", "POST", undefined, bearer);
    assert.equal(invalidMethod.status, 405);
    assertCors(invalidMethod.headers);
    const invalidAppearance = await requestLocal(port, "/api/appearance", "POST", {}, bearer);
    assert.equal(invalidAppearance.status, 400);
    assertCors(invalidAppearance.headers);
  } finally {
    stream?.close();
    await closeServer(server);
  }
});

test("默认只监听回环，未设置令牌时保留无鉴权访问和通配 CORS", { timeout: 8000 }, async (t) => {
  const server = await startServer({ port: 0, live: false });
  t.after(() => closeServer(server));
  const { port } = localAddress(server);
  const state = await requestLocal(port, "/api/state");
  assert.equal(state.status, 200);
  assertCors(state.headers, "*");
  assert.equal(JSON.parse(state.body).protocolVersion, 1);
  const health = await requestLocal(port, "/api/health");
  assert.equal(health.status, 200);
  assert.equal(JSON.parse(health.body).authRequired, false);
});
