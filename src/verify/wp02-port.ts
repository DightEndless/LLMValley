import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cp, mkdtemp, readdir, rm, symlink } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { DEFAULT_PORT, listenWithPort, parsePort, PortInUseError, PortValidationError, validatePort } from "../server/listen.ts";
import { requestLocal } from "./http.ts";

const host = "127.0.0.1";
const busy = () => Object.assign(new Error("address in use"), { code: "EADDRINUSE" });
const actualPort = (server: Server) => {
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return address.port;
};

function httpServer(t: TestContext) {
  const server = createServer((_req, res) => res.end("wp02"));
  t.after(async () => {
    if (!server.listening) return;
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });
  return server;
}

function simulated(t: TestContext, outcomes: Array<Error | "listening">, sync = false) {
  const server = createServer();
  const attempts: number[] = [];
  // 保留调用方的监听器，只清理 listenWithPort 自己安装的两个一次性监听器。
  const existingError = () => {};
  const existingListening = () => {};
  server.on("error", existingError);
  server.on("listening", existingListening);
  const originalErrors = server.listeners("error");
  const originalListening = server.listeners("listening");
  t.mock.method(server, "listen", (port: number, requestedHost: string) => {
    assert.equal(requestedHost, host);
    attempts.push(port);
    const outcome = outcomes[attempts.length - 1];
    assert.ok(outcome, "不得进行额外的监听尝试");
    if (sync && outcome instanceof Error) throw outcome;
    queueMicrotask(() => outcome === "listening" ? server.emit("listening") : server.emit("error", outcome));
    return server;
  });
  const checkCleanup = () => {
    assert.deepEqual(server.listeners("error"), originalErrors);
    assert.deepEqual(server.listeners("listening"), originalListening);
  };
  return { server, attempts, checkCleanup };
}

function friendly(error: unknown): error is PortInUseError {
  assert.ok(error instanceof PortInUseError);
  assert.equal(error.code, "EADDRINUSE");
  assert.match(error.message, /已被占用/);
  assert.match(error.message, /--port/);
  assert.match(error.message, /--auto-port/);
  return true;
}

function noStack(output: string) {
  assert.doesNotMatch(output, /EADDRINUSE|\n\s+at |node:net|\[cause\]/);
}

test("默认 3180，显式端口和系统分配端口 0 保持语义", () => {
  assert.equal(DEFAULT_PORT, 3180);
  assert.equal(parsePort(undefined), 3180);
  for (const port of [0, 1, 3081, 3180, 65535]) {
    assert.equal(parsePort(String(port)), port);
    assert.equal(validatePort(port), port);
  }
});

test("拒绝空参数、非整数、非数字和越界端口", async (t) => {
  for (const value of ["", " ", "abc", "NaN", "Infinity", "1.5", "-1", "65536"]) {
    assert.throws(() => parsePort(value), PortValidationError);
  }
  const { server, attempts, checkCleanup } = simulated(t, []);
  for (const port of [NaN, Infinity, -Infinity, -1, 0.5, 65536]) {
    await assert.rejects(listenWithPort(server, port, host, true), PortValidationError);
  }
  assert.deepEqual(attempts, []);
  checkCleanup();
});

test("显式端口不自动避让，占用返回中文提示并保留原因", async (t) => {
  const error = busy();
  const { server, attempts, checkCleanup } = simulated(t, [error]);
  await assert.rejects(listenWithPort(server, 3081, host), (result) => {
    assert.ok(friendly(result));
    assert.equal(result.cause, error);
    assert.match(result.message, /3081/);
    return true;
  });
  assert.deepEqual(attempts, [3081]);
  checkCleanup();
});

test("连续占用时严格 +1，65535 可成功，重试不积累监听器", async (t) => {
  const { server, attempts, checkCleanup } = simulated(t, [busy(), busy(), "listening"]);
  await listenWithPort(server, 65533, host, true);
  assert.deepEqual(attempts, [65533, 65534, 65535]);
  checkCleanup();
});

test("到达 65535 仍占用则失败，不越界或循环", async (t) => {
  const { server, attempts, checkCleanup } = simulated(t, [busy(), busy()]);
  await assert.rejects(listenWithPort(server, 65534, host, true), (error) => {
    assert.ok(friendly(error));
    assert.match(error.message, /上限 65535/);
    return true;
  });
  assert.deepEqual(attempts, [65534, 65535]);
  checkCleanup();
});

test("成功时传入原始显式端口，端口 0 不改写", async (t) => {
  for (const port of [0, 43210]) {
    const { server, attempts, checkCleanup } = simulated(t, ["listening"]);
    await listenWithPort(server, port, host, true);
    assert.deepEqual(attempts, [port]);
    checkCleanup();
  }
});

test("端口 0 分配失败也不能顺延至端口 1", async (t) => {
  const { server, attempts, checkCleanup } = simulated(t, [busy()]);
  await assert.rejects(listenWithPort(server, 0, host, true), friendly);
  assert.deepEqual(attempts, [0]);
  checkCleanup();
});

test("其他异步错误和同步抛错原样上抛，不自动顺延", async (t) => {
  for (const code of ["EACCES", "ENOTFOUND", "EADDRNOTAVAIL", undefined]) {
    for (const sync of [false, true]) {
      const error = Object.assign(new Error("original error"), { code });
      const { server, attempts, checkCleanup } = simulated(t, [error], sync);
      await assert.rejects(listenWithPort(server, 3180, host, true), (result) => result === error);
      assert.deepEqual(attempts, [3180]);
      checkCleanup();
    }
  }
});

test("真实 HTTP 服务保留端口 0，系统分配后可访问", async (t) => {
  const server = httpServer(t);
  const originalListening = server.listeners("listening");
  await listenWithPort(server, 0, host, true);
  const port = actualPort(server);
  assert.ok(port > 0 && port <= 65535);
  const response = await requestLocal(port, "/");
  assert.equal(response.status, 200);
  assert.equal(response.body, "wp02");
  assert.equal(server.listenerCount("error"), 0);
  assert.deepEqual(server.listeners("listening"), originalListening);
});

test("真实占用失败后可在同一 HTTP 服务上重试成功", async (t) => {
  const blocker = httpServer(t);
  await listenWithPort(blocker, 20000, host, true);
  const server = httpServer(t);
  const originalListening = server.listeners("listening");
  const port = actualPort(blocker);
  await assert.rejects(listenWithPort(server, port, host), friendly);
  await listenWithPort(server, port, host, true);
  assert.ok(actualPort(server) > port);
  assert.equal((await requestLocal(actualPort(server), "/")).body, "wp02");
  assert.equal(server.listenerCount("error"), 0);
  assert.deepEqual(server.listeners("listening"), originalListening);
});

function cli(t: TestContext, root: string, args: string[]) {
  // 仅复制公开源码和静态数据；不从项目根加载个人配置、存档或日志。
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(LLM_|DEEPSEEK_|AI_TOWN_|NODE_OPTIONS$|NODE_PATH$)/i.test(key)));
  const child = spawn(process.execPath, [join(root, "src", "serve.ts"), ...args], {
    cwd: root, env, stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
  const closed = new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
  });
  const deadline = setTimeout(() => child.kill(), 15000);
  t.after(async () => {
    clearTimeout(deadline);
    // 只终止本测试创建的子进程，不查找或终止占用端口的其他进程。
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await closed;
  });
  const ready = () => new Promise<number>((resolve, reject) => {
    const cleanup = () => {
      child.stdout.off("data", check);
      child.off("close", failed);
      child.off("error", failed);
    };
    const check = () => {
      const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(stdout);
      if (match && stdout.includes("门控：")) {
        cleanup();
        assert.match(stdout, /假 LLM/);
        resolve(Number(match[1]));
      }
    };
    const failed = () => {
      cleanup();
      reject(new Error(`CLI 未成功启动：${stdout}\n${stderr}`));
    };
    child.stdout.on("data", check);
    child.once("close", failed);
    child.once("error", failed);
    check();
  });
  return { closed, ready };
}

async function assertPaused(port: number) {
  const health = await requestLocal(port, "/api/health");
  assert.equal(health.status, 200);
  assert.equal(JSON.parse(health.body).live, false);
  assert.equal(JSON.parse(health.body).running, false);
  const state = await requestLocal(port, "/api/state");
  assert.equal(state.status, 200);
  assert.equal(JSON.parse(state.body).started, false);
}

test("真实 CLI 隔离验收（假 LLM、startPaused、无个人数据）", { timeout: 120000 }, async (t) => {
  const root = await mkdtemp(join(tmpdir(), "ai-town-wp02-"));
  const source = fileURLToPath(new URL("../../", import.meta.url));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(join(source, "src"), join(root, "src"), {
    recursive: true, filter: (path) => path !== join(source, "src", "verify"),
  });
  await cp(join(source, "client", "shared"), join(root, "client", "shared"), { recursive: true });
  await cp(join(source, "client", "modules", "character"), join(root, "client", "modules", "character"), { recursive: true });
  for (const path of ["package.json", "data/crops.json", "data/npcs/roster.json"]) {
    await cp(join(source, path), join(root, path));
  }
  await symlink(join(source, "node_modules"), join(root, "node_modules"), process.platform === "win32" ? "junction" : "dir");

  await t.test("不传 --port 确实使用 3180；占用失败无堆栈", async (t) => {
    const blocker = httpServer(t);
    try {
      await listenWithPort(blocker, 3180, host);
    } catch (error) {
      // 已有服务占用也满足本用例前提：不访问、不停止该服务。
      if (!(error instanceof PortInUseError)) throw error;
    }
    const result = await cli(t, root, []).closed;
    assert.equal(result.code, 1);
    assert.match(result.stderr, /端口 3180 已被占用/);
    assert.match(result.stderr, /--port/);
    assert.match(result.stderr, /--auto-port/);
    noStack(result.stderr);
  });

  await t.test("--port 覆盖默认值，占用失败不顺延", async (t) => {
    const blocker = httpServer(t);
    await listenWithPort(blocker, 0, host);
    const port = actualPort(blocker);
    const result = await cli(t, root, ["--port", String(port)]).closed;
    assert.equal(result.code, 1);
    assert.ok(result.stderr.includes(`端口 ${port} 已被占用`));
    noStack(result.stderr);
  });

  await t.test("--port 0 输出实际 URL 且 HTTP 可访问", async (t) => {
    const port = await cli(t, root, ["--port", "0"]).ready();
    assert.ok(port > 0 && port <= 65535);
    await assertPaused(port);
  });

  await t.test("--auto-port 使用真实监听顺延并输出可访问 URL", async (t) => {
    const blocker = httpServer(t);
    await listenWithPort(blocker, 20000, host, true);
    const start = actualPort(blocker);
    const port = await cli(t, root, ["--port", String(start), "--auto-port"]).ready();
    assert.ok(port > start && port <= 65535);
    await assertPaused(port);
  });

  await t.test("非法和缺失参数中文失败，不输出堆栈", async (t) => {
    for (const args of [["--port"], ["--port", "--auto-port"], ...["", " ", "abc", "1.5", "-1", "65536", "Infinity"].map((value) => ["--port", value])]) {
      const result = await cli(t, root, args).closed;
      assert.equal(result.code, 1, JSON.stringify(args));
      assert.match(result.stderr, /--port (缺少参数值|须为 0 到 65535 的整数)/);
      noStack(result.stderr);
    }
  });
  const entries = await readdir(root);
  for (const name of ["config.json", "saves", "logs"]) assert.equal(entries.includes(name), false, `不应创建 ${name}`);
});
