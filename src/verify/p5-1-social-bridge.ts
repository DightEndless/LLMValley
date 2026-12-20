import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { GameWorld } from "../core/world.ts";
import { appendBotReply } from "../core/comm.ts";
import { makeWorld } from "../data/init-world.ts";
import { createResident } from "../core/residents.ts";
import { startServer, getState } from "../server/web.ts";
import { ChannelBridge } from "../server/channels/bridge.ts";
import {
  defaultChannelsConfig,
  normalizeChannelsConfig,
  sanitizeChannelsConfig,
  type ChannelInboundMessage,
  type ChannelsConfig,
} from "../server/channels/types.ts";
import {
  isInQuietHours,
  parseResidentRoute,
  ProactiveRateLimiter,
} from "../server/channels/routing.ts";
import { QqOfficialAdapter } from "../server/channels/adapters/qq.ts";
import { QqQrBindSession } from "../server/channels/qq-qr-bind.ts";
import {
  pollWechatQrCodeStatus,
  requestWechatQrCode,
  WechatClawBotAdapter,
} from "../server/channels/adapters/wechat.ts";
import { encodeQrMatrix, renderQrCodeSvgDataUrl } from "../server/channels/qrcode-svg.ts";
import { DingtalkStreamAdapter } from "../server/channels/adapters/dingtalk.ts";
import { TelegramPollingAdapter } from "../server/channels/adapters/telegram.ts";
import { DiscordOfficialAdapter } from "../server/channels/adapters/discord.ts";
import { signWebhookBody } from "../server/channels/adapters/webhook.ts";

// ============================================================
// Minimal zero-dependency RFC 6455 Mock WebSocket + HTTP Server
// ============================================================

interface MockWsClient {
  socket: Duplex;
  sendJson: (payload: unknown) => void;
  close: () => void;
}

interface MockServer {
  httpBase: string;
  wsUrl: string;
  close: () => Promise<void>;
  clients: Set<MockWsClient>;
}

function encodeWsTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, "utf8");
  const len = payload.length;
  if (len < 126) {
    return Buffer.concat([Buffer.from([0x81, len]), payload]);
  }
  const header = Buffer.alloc(4);
  header[0] = 0x81;
  header[1] = 126;
  header.writeUInt16BE(len, 2);
  return Buffer.concat([header, payload]);
}

function encodeWsControlFrame(opcode: number, payload: Buffer = Buffer.alloc(0)): Buffer {
  return Buffer.concat([Buffer.from([0x80 | opcode, payload.length]), payload]);
}

async function startMockServer(opts: {
  onHttp?: (req: IncomingMessage, res: ServerResponse, rawBody: string) => void;
  onWsOpen?: (client: MockWsClient, req: IncomingMessage) => void;
  onWsMessage?: (client: MockWsClient, text: string) => void;
}): Promise<MockServer> {
  const clients = new Set<MockWsClient>();
  const sockets = new Set<Duplex>();

  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const rawBody = Buffer.concat(chunks).toString("utf8");
    if (opts.onHttp) {
      opts.onHttp(req, res, rawBody);
    } else {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "not_found" }));
    }
  });

  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });

  server.on("upgrade", (req, socket) => {
    const key = req.headers["sec-websocket-key"];
    if (!key || typeof key !== "string") {
      socket.destroy();
      return;
    }
    const accept = createHash("sha1")
      .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
      .digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
      "Upgrade: websocket\r\n" +
      "Connection: Upgrade\r\n" +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    const client: MockWsClient = {
      socket,
      sendJson: (payload) => {
        if (!socket.destroyed) socket.write(encodeWsTextFrame(JSON.stringify(payload)));
      },
      close: () => {
        if (!socket.destroyed) {
          try { socket.write(encodeWsControlFrame(0x8)); } catch { /* ignore */ }
          socket.end();
        }
      },
    };
    clients.add(client);
    sockets.add(socket);

    let buf = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 2) {
        const opcode = buf[0]! & 0x0f;
        const masked = (buf[1]! & 0x80) !== 0;
        let payloadLen = buf[1]! & 0x7f;
        let offset = 2;
        if (payloadLen === 126) {
          if (buf.length < 4) return;
          payloadLen = buf.readUInt16BE(2);
          offset = 4;
        } else if (payloadLen === 127) {
          if (buf.length < 10) return;
          payloadLen = Number(buf.readBigUInt64BE(2));
          offset = 10;
        }
        const maskOffset = offset;
        if (masked) offset += 4;
        if (buf.length < offset + payloadLen) return;

        const payload = Buffer.from(buf.subarray(offset, offset + payloadLen));
        if (masked) {
          for (let i = 0; i < payload.length; i++) {
            payload[i] = payload[i]! ^ buf[maskOffset + (i % 4)]!;
          }
        }
        buf = buf.subarray(offset + payloadLen);

        if (opcode === 0x8) {
          client.close();
          return;
        }
        if (opcode === 0x9) {
          socket.write(encodeWsControlFrame(0xA, payload));
          continue;
        }
        if (opcode === 0x1) {
          opts.onWsMessage?.(client, payload.toString("utf8"));
        }
      }
    });

    socket.once("close", () => {
      clients.delete(client);
      sockets.delete(socket);
    });

    opts.onWsOpen?.(client, req);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  assert(addr && typeof addr === "object");
  const port = addr.port;
  return {
    httpBase: `http://127.0.0.1:${port}`,
    wsUrl: `ws://127.0.0.1:${port}/ws`,
    clients,
    close: async () => {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function waitFor(predicate: () => boolean, timeoutMs = 4000, stepMs = 20): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  throw new Error(`waitFor timed out after ${timeoutMs}ms`);
}

function makeTestWorld(): GameWorld {
  const world = new GameWorld(
    makeWorld({
      botPersona: {
        name: "居民1",
        background: "刚来山谷的新居民",
        traits: ["踏实"],
        speechStyle: "短句",
        likes: ["早起"],
        dislikes: ["下雨"],
      },
    }),
    {
      agent: async () => ({}),
    },
  );
  const res = createResident(world, {
    name: "林小溪",
    housing: "shared",
    background: "喜欢钓鱼和种花的居民",
    traits: ["温和", "细心"],
  });
  assert.equal(res.ok, true);
  return world;
}

// ============================================================
// 1. 路由、防打扰与密钥脱敏纯函数验证
// ============================================================

describe("WP-15 社交桥接：路由解析、防打扰与密钥脱敏", () => {
  const residents = [
    { id: "bot_1", name: "居民1" },
    { id: "bot_2", name: "林小溪" },
  ];

  it("支持 @居民名、/to botId、居民名： 以及会话记忆粘性路由", () => {
    const r1 = parseResidentRoute("@林小溪 今天去海边钓鱼吗", residents);
    assert.deepEqual(r1, { botId: "bot_2", botName: "林小溪", text: "今天去海边钓鱼吗", explicit: true });

    const r2 = parseResidentRoute("/to bot_1 记得浇地", residents);
    assert.deepEqual(r2, { botId: "bot_1", botName: "居民1", text: "记得浇地", explicit: true });

    const r3 = parseResidentRoute("林小溪：晚上回来吃晚饭", residents);
    assert.deepEqual(r3, { botId: "bot_2", botName: "林小溪", text: "晚上回来吃晚饭", explicit: true });

    // 省略前缀时优先沿用该外部会话上次对话的居民
    const r4 = parseResidentRoute("好呀我也去", residents, "bot_2");
    assert.deepEqual(r4, { botId: "bot_2", botName: "林小溪", text: "好呀我也去", explicit: false });

    // 单居民世界省略前缀视为直达唯一居民
    const r5 = parseResidentRoute("早安", [residents[0]!]);
    assert.deepEqual(r5, { botId: "bot_1", botName: "居民1", text: "早安", explicit: true });
  });

  it("现实世界免打扰时段支持跨午夜与日间窗口，且可受分居民开关控制（不设每日条数上限）", () => {
    const overnight = { enabled: true, start: "23:00", end: "08:00" };
    assert.equal(isInQuietHours(new Date(2026, 5, 1, 23, 30), overnight), true);
    assert.equal(isInQuietHours(new Date(2026, 5, 1, 7, 59), overnight), true);
    assert.equal(isInQuietHours(new Date(2026, 5, 1, 8, 0), overnight), false);
    assert.equal(isInQuietHours(new Date(2026, 5, 1, 14, 0), overnight), false);

    const daytime = { enabled: true, start: "12:00", end: "14:00" };
    assert.equal(isInQuietHours(new Date(2026, 5, 1, 12, 15), daytime), true);
    assert.equal(isInQuietHours(new Date(2026, 5, 1, 14, 0), daytime), false);

    const limiter = new ProactiveRateLimiter();
    const cfg = {
      quietHours: overnight,
      residentEnabled: { bot_2: false },
    };
    const noon = new Date(2026, 5, 1, 12, 0);
    const midnight = new Date(2026, 5, 1, 23, 45);
    const nextDayNoon = new Date(2026, 5, 2, 12, 0);

    assert.deepEqual(limiter.checkAndConsume(cfg, "bot_2", noon), { allowed: false, reason: "resident_disabled" });
    assert.deepEqual(limiter.checkAndConsume(cfg, "bot_1", midnight), { allowed: false, reason: "quiet_hours" });
    for (let i = 0; i < 20; i += 1) {
      assert.deepEqual(limiter.checkAndConsume(cfg, "bot_1", noon), { allowed: true });
    }
    assert.equal(limiter.getTodayCount(noon), 20);
    // 次日计数自动归零
    assert.deepEqual(limiter.checkAndConsume(cfg, "bot_1", nextDayNoon), { allowed: true });
    assert.equal(limiter.getTodayCount(nextDayNoon), 1);
  });

  it("normalizeChannelsConfig 保留脱敏或留空密钥，sanitizeChannelsConfig 不暴露明文密钥", () => {
    const saved = normalizeChannelsConfig({
      enabled: true,
      qq: { enabled: true, appId: "1020001", clientSecret: "qq_secret_abcd1234" },
      wechat: { enabled: true, botToken: "ilink_tok_5678", botId: "bot1@im.bot", defaultUserId: "u1@im.wechat" },
      telegram: { enabled: true, botToken: "123456:ABCDEF_TOKEN_9999", allowedChatIds: "1001, 1002" },
      webhook: { enabled: true, outboundUrl: "http://127.0.0.1/hook", secret: "wh_sec_xyz12345", inboundToken: "in_tok_987654321" },
    });

    const pub = sanitizeChannelsConfig(saved);
    assert.equal(pub.qq.hasClientSecret, true);
    assert.equal(pub.qq.clientSecretMasked, "****1234");
    assert.equal("clientSecret" in pub.qq, false);
    assert.equal(pub.wechat.hasBotToken, true);
    assert.equal(pub.wechat.botTokenMasked, "****5678");
    assert.equal("botToken" in pub.wechat, false);
    assert.equal(pub.telegram.botTokenMasked, "****9999");
    assert.deepEqual(pub.telegram.allowedChatIds, ["1001", "1002"]);
    assert.equal(pub.webhook.secretMasked, "****2345");
    assert.equal(pub.webhook.inboundTokenMasked, "****4321");

    // 提交空字符串或 **** 占位符不会覆盖已保存密钥
    const updated = normalizeChannelsConfig({
      qq: { appId: "1020002", clientSecret: "" },
      wechat: { botToken: "****5678" },
      telegram: { botToken: "" },
    }, saved);
    assert.equal(updated.qq.appId, "1020002");
    assert.equal(updated.qq.clientSecret, "qq_secret_abcd1234");
    assert.equal(updated.wechat.botToken, "ilink_tok_5678");
    assert.equal(updated.telegram.botToken, "123456:ABCDEF_TOKEN_9999");
  });

  it("纯原生 QR Code 生成器对微信 LiteApp 登录链接生成合法矩阵与 SVG Data URL", () => {
    const sampleUrl = "https://liteapp.weixin.qq.com/q/7GiQu1?qrcode=34e57804cc094652cb8068e093be6eb4&bot_type=3";
    const mat = encodeQrMatrix(sampleUrl);
    assert.equal(mat.size, 17 + mat.version * 4);
    assert.equal(mat.modules.length, mat.size * mat.size);
    // 左上、右上、左下三个 7x7 定位符中心必须为深色模块
    assert.equal(mat.modules[3 * mat.size + 3], 1);
    assert.equal(mat.modules[3 * mat.size + (mat.size - 4)], 1);
    assert.equal(mat.modules[(mat.size - 4) * mat.size + 3], 1);
    const dataUrl = renderQrCodeSvgDataUrl(sampleUrl);
    assert.ok(dataUrl.startsWith("data:image/svg+xml;charset=utf-8,"));
    assert.match(decodeURIComponent(dataUrl), /<svg[\s\S]+<path d="M/);
  });
});

// ============================================================
// 2. 五大官方 Bot 适配器本地 Mock 端到端协议验证
// ============================================================

describe("WP-15 社交桥接：五大官方机器人适配器协议测试", () => {
  it("QQ 官方机器人：OAuth Token + Gateway Hello/Identify/READY + C2C 被动回复与主动推送", async () => {
    const restCalls: Array<{ url: string; auth: string; body: Record<string, unknown> }> = [];
    let identifyPayload: Record<string, unknown> | null = null;
    let wsServerClient: MockWsClient | null = null;

    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url === "/token") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ access_token: "qq_tok_001", expires_in: 7200 }));
          return;
        }
        if (req.url === "/gateway") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ url: mock.wsUrl }));
          return;
        }
        if (req.url?.startsWith("/v2/users/")) {
          restCalls.push({
            url: req.url,
            auth: String(req.headers.authorization ?? ""),
            body: JSON.parse(rawBody) as Record<string, unknown>,
          });
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ id: "sent_1" }));
          return;
        }
        res.writeHead(404);
        res.end();
      },
      onWsOpen: (client) => {
        wsServerClient = client;
        client.sendJson({ op: 10, d: { heartbeat_interval: 60_000 } });
      },
      onWsMessage: (client, text) => {
        const frame = JSON.parse(text) as { op: number; d?: Record<string, unknown> };
        if (frame.op === 2) {
          identifyPayload = frame.d ?? null;
          client.sendJson({ op: 0, s: 1, t: "READY", d: { session_id: "sess_qq_1" } });
        }
      },
    });

    const adapter = new QqOfficialAdapter({
      enabled: true,
      appId: "app_123",
      clientSecret: "sec_456",
      tokenUrl: `${mock.httpBase}/token`,
      apiBase: mock.httpBase,
      defaultOpenId: "openid_user_1",
      defaultGroupOpenId: "",
    });

    const received: ChannelInboundMessage[] = [];
    try {
      await adapter.start((msg) => received.push(msg));
      await waitFor(() => adapter.getStatus().state === "connected");
      assert.equal(identifyPayload?.["token"], "QQBot qq_tok_001");
      assert.equal(identifyPayload?.["intents"], (1 << 25) | (1 << 26));

      // 模拟 QQ 好友发来单聊消息
      wsServerClient!.sendJson({
        op: 0,
        s: 2,
        t: "C2C_MESSAGE_CREATE",
        d: {
          id: "msg_qq_777",
          content: "  <@!bot> 你好小镇  ",
          author: { user_openid: "openid_user_1" },
        },
      });
      await waitFor(() => received.length === 1);
      assert.equal(received[0]!.peerId, "openid_user_1");
      assert.equal(received[0]!.text, "你好小镇");

      // 被动回复应携带 msg_id 与 msg_seq
      const replyRes = await adapter.send({
        kind: "reply",
        peerId: "openid_user_1",
        peerKind: "direct",
        text: "收到啦！",
        buttons: [{ label: "联系", data: "lv:test:bot_1" }],
        replyContext: received[0]!.replyContext,
      });
      assert.equal(replyRes.ok, true);
      assert.equal(restCalls.length, 1);
      assert.equal(restCalls[0]!.url, "/v2/users/openid_user_1/messages");
      assert.equal(restCalls[0]!.auth, "QQBot qq_tok_001");
      assert.equal(restCalls[0]!.body.msg_id, "msg_qq_777");
      assert.equal(restCalls[0]!.body.msg_seq, 1);

      // 主动推送走默认 OpenID 且不携带 msg_id
      const pushRes = await adapter.send({
        kind: "proactive",
        text: "【晚间日记】今天收获满满",
      });
      assert.equal(pushRes.ok, true);
      assert.equal(restCalls.length, 2);
      assert.equal(restCalls[1]!.body.msg_id, undefined);
      assert.equal(restCalls[1]!.body.content, "【晚间日记】今天收获满满");
      assert.match(JSON.stringify(restCalls[0]!.body.keyboard), /lv:test:bot_1/);
      wsServerClient!.sendJson({ op: 0, s: 3, t: "INTERACTION_CREATE",
        d: { id: "click1", user_openid: "openid_user_1", data: { resolved: { button_data: "lv:test:bot_1" } } } });
      await waitFor(() => received.length === 2);
      assert.equal(received[1]!.callback, "lv:test:bot_1");
    } finally {
      await adapter.stop();
      await mock.close();
    }
  });

  it("微信官方机器人（ClawBot / iLink）：扫码登录状态流转 + getupdates 长轮询 + sendmessage 携带 context_token 与 -14 失效检测", async () => {
    let statusChecks = 0;
    let pollCalls = 0;
    let triggerExpired = false;
    const sentPayloads: Array<{ headers: IncomingMessage["headers"]; body: Record<string, unknown> }> = [];

    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url === "/ilink/bot/get_bot_qrcode?bot_type=3") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({
            ret: 0,
            qrcode: "qr_token_abc",
            qrcode_img_content: "https://liteapp.weixin.qq.com/q/7GiQu1?qrcode=qr_token_abc&bot_type=3",
          }));
          return;
        }
        if (req.url === "/ilink/bot/get_qrcode_status?qrcode=qr_token_abc") {
          statusChecks += 1;
          res.writeHead(200, { "content-type": "application/json" });
          if (statusChecks === 1) {
            res.end(JSON.stringify({ ret: 0, status: "scaned" }));
          } else {
            res.end(JSON.stringify({
              ret: 0,
              status: "confirmed",
              bot_token: "wx_ilink_token_8888",
              ilink_bot_id: "laramie@im.bot",
              ilink_user_id: "owner@im.wechat",
              baseurl: mock.httpBase,
            }));
          }
          return;
        }
        if (req.url === "/v1/models") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({
            data: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }, { id: "custom-model-x" }],
          }));
          return;
        }
        if (req.url === "/ilink/bot/getupdates") {
          pollCalls += 1;
          res.writeHead(200, { "content-type": "application/json" });
          if (triggerExpired) {
            res.end(JSON.stringify({ errcode: -14, errmsg: "session expired" }));
            return;
          }
          if (pollCalls === 1) {
            res.end(JSON.stringify({
              ret: 0,
              get_updates_buf: "cursor_v2",
              msgs: [
                // 机器人自身回显（message_type === 2）应被忽略
                {
                  from_user_id: "laramie@im.bot",
                  message_type: 2,
                  item_list: [{ type: 1, text_item: { text: "self echo" } }],
                },
                {
                  from_user_id: "owner@im.wechat",
                  message_type: 1,
                  context_token: "ctx_tok_wx_42",
                  item_list: [{ type: 1, text_item: { text: "@林小溪 今天天气真好" } }],
                },
              ],
            }));
          } else {
            res.end(JSON.stringify({ ret: 0, get_updates_buf: "cursor_v2", msgs: [] }));
          }
          return;
        }
        if (req.url === "/ilink/bot/sendmessage") {
          sentPayloads.push({
            headers: req.headers,
            body: JSON.parse(rawBody) as Record<string, unknown>,
          });
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ret: 0 }));
          return;
        }
        res.writeHead(404);
        res.end();
      },
    });

    const adapter = new WechatClawBotAdapter({
      enabled: true,
      botToken: "wx_ilink_token_8888",
      baseUrl: mock.httpBase,
      botId: "laramie@im.bot",
      defaultUserId: "owner@im.wechat",
      pollIntervalMs: 100,
    });

    const received: ChannelInboundMessage[] = [];
    try {
      // 1) 扫码登录流程：get_bot_qrcode -> scaned -> confirmed
      const qr = await requestWechatQrCode(mock.httpBase);
      assert.equal(qr.ok, true);
      assert.equal(qr.qrcode, "qr_token_abc");
      assert.ok(qr.qrcodeSvgDataUrl?.startsWith("data:image/svg+xml"));

      const st1 = await pollWechatQrCodeStatus("qr_token_abc", mock.httpBase);
      assert.equal(st1.status, "scanned");
      const st2 = await pollWechatQrCodeStatus("qr_token_abc", mock.httpBase);
      assert.equal(st2.status, "confirmed");
      assert.equal(st2.botToken, "wx_ilink_token_8888");
      assert.equal(st2.userId, "owner@im.wechat");

      // 2) 长轮询收消息 + 忽略回显
      await adapter.start((msg) => received.push(msg));
      await waitFor(() => received.length === 1);
      assert.equal(received[0]!.peerId, "owner@im.wechat");
      assert.equal(received[0]!.text, "@林小溪 今天天气真好");
      assert.equal(received[0]!.replyContext?.contextToken, "ctx_tok_wx_42");

      // 3) 回复消息携带 context_token、AuthorizationType 与随机 Base64 X-WECHAT-UIN
      const sendRes = await adapter.send({
        kind: "reply",
        peerId: "owner@im.wechat",
        text: "是呀，阳光正好！",
        replyContext: received[0]!.replyContext,
      });
      assert.equal(sendRes.ok, true);
      assert.equal(sentPayloads.length, 1);
      assert.equal(sentPayloads[0]!.headers.authorization, "Bearer wx_ilink_token_8888");
      assert.equal(sentPayloads[0]!.headers.authorizationtype, "ilink_bot_token");
      const uinDecoded = Buffer.from(String(sentPayloads[0]!.headers["x-wechat-uin"] ?? ""), "base64").toString("utf8");
      assert.match(uinDecoded, /^\d+$/);
      const msgBody = sentPayloads[0]!.body.msg as Record<string, unknown>;
      assert.equal(msgBody.to_user_id, "owner@im.wechat");
      assert.equal(msgBody.context_token, "ctx_tok_wx_42");
      assert.equal(msgBody.message_type, 2);
      assert.equal(msgBody.message_state, 2);
      assert.deepEqual(msgBody.item_list, [{ type: 1, text_item: { text: "是呀，阳光正好！" } }]);

      // 4) 会话过期 (-14) 立即标红并提示重新扫码
      triggerExpired = true;
      await waitFor(() => adapter.getStatus().state === "error");
      assert.match(adapter.getStatus().lastError ?? "", /-14/);
    } finally {
      await adapter.stop();
      await mock.close();
    }
  });

  it("钉钉官方机器人：Stream 注册 + ping/CALLBACK ACK + sessionWebhook 回复", async () => {
    const acks: Array<Record<string, unknown>> = [];
    const webhookPosts: Array<Record<string, unknown>> = [];
    let wsServerClient: MockWsClient | null = null;

    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url === "/v1.0/gateway/connections/open") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ endpoint: mock.wsUrl, ticket: "dt_ticket_1" }));
          return;
        }
        if (req.url === "/session-webhook") {
          webhookPosts.push(JSON.parse(rawBody) as Record<string, unknown>);
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ errcode: 0 }));
          return;
        }
        res.writeHead(404);
        res.end();
      },
      onWsOpen: (client) => {
        wsServerClient = client;
      },
      onWsMessage: (_client, text) => {
        acks.push(JSON.parse(text) as Record<string, unknown>);
      },
    });

    const adapter = new DingtalkStreamAdapter({
      enabled: true,
      clientId: "dt_client_1",
      clientSecret: "dt_sec_1",
      apiBase: mock.httpBase,
      defaultWebhookUrl: "",
      defaultChatId: "",
    });

    const received: ChannelInboundMessage[] = [];
    try {
      await adapter.start((msg) => received.push(msg));
      await waitFor(() => adapter.getStatus().state === "connected" && wsServerClient !== null);

      // 验证 SYSTEM ping ACK
      wsServerClient!.sendJson({
        type: "SYSTEM",
        headers: { topic: "ping", messageId: "ping_1" },
        data: JSON.stringify({ opaque: "abc" }),
      });
      await waitFor(() => acks.some((a) => (a.headers as Record<string, string>)?.messageId === "ping_1"));

      // 验证 CALLBACK ACK + 消息入站
      wsServerClient!.sendJson({
        type: "CALLBACK",
        headers: { topic: "/v1.0/im/bot/messages/get", messageId: "cb_1" },
        data: JSON.stringify({
          conversationId: "cid_100",
          conversationType: "1",
          senderNick: "钉钉镇长",
          text: { content: "今天收了多少草莓？" },
          sessionWebhook: `${mock.httpBase}/session-webhook`,
        }),
      });
      await waitFor(() => received.length === 1);
      assert.equal(acks.some((a) => (a.headers as Record<string, string>)?.messageId === "cb_1"), true);

      const sendRes = await adapter.send({
        kind: "reply",
        peerId: "cid_100",
        text: "收了 12 颗草莓！",
        replyContext: received[0]!.replyContext,
      });
      assert.equal(sendRes.ok, true);
      assert.equal(webhookPosts.length, 1);
      assert.deepEqual(webhookPosts[0], { msgtype: "text", text: { content: "收了 12 颗草莓！" } });
    } finally {
      await adapter.stop();
      await mock.close();
    }
  });

  it("Telegram 机器人：Long Polling 白名单过滤 + sendMessage 回复", async () => {
    let pollCount = 0;
    const sentMessages: Array<Record<string, unknown>> = [];

    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url?.startsWith("/botTG_TOK/getUpdates")) {
          pollCount += 1;
          const updates = pollCount === 1
            ? [
                {
                  update_id: 101,
                  message: {
                    message_id: 1,
                    text: "陌生人消息应被拦截",
                    chat: { id: 9999, type: "private" },
                    from: { first_name: "Stranger", is_bot: false },
                  },
                },
                {
                  update_id: 102,
                  message: {
                    message_id: 2,
                    text: "早安拉拉米",
                    chat: { id: 1001, type: "private" },
                    from: { first_name: "Owner", is_bot: false },
                  },
                },
                { update_id: 103, callback_query: { id: "cb", data: "lv:test:bot_2", from: { id: 1001 },
                  message: { chat: { id: 1001, type: "private" } } } },
              ]
            : [];
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true, result: updates }));
          return;
        }
        if (req.url === "/botTG_TOK/sendMessage") {
          sentMessages.push(JSON.parse(rawBody) as Record<string, unknown>);
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true, result: { message_id: 3 } }));
          return;
        }
        res.writeHead(404);
        res.end();
      },
    });

    const adapter = new TelegramPollingAdapter({
      enabled: true,
      botToken: "TG_TOK",
      apiBase: mock.httpBase,
      allowedChatIds: ["1001"],
      defaultChatId: "1001",
      pollIntervalMs: 100,
    });

    const received: ChannelInboundMessage[] = [];
    try {
      await adapter.start((msg) => received.push(msg));
      await waitFor(() => received.length === 2);
      assert.equal(received[1]!.callback, "lv:test:bot_2");
      assert.equal(received[0]!.peerId, "1001");
      assert.equal(received[0]!.text, "早安拉拉米");

      const sendRes = await adapter.send({
        kind: "reply",
        peerId: "1001",
        text: "早安！刚给草莓浇完水。",
      });
      assert.equal(sendRes.ok, true);
      assert.deepEqual(sentMessages[0], { chat_id: "1001", text: "早安！刚给草莓浇完水。" });
      await adapter.send({ kind: "reply", peerId: "1001", text: "通讯录", buttons: [{ label: "联系", data: "lv:test:bot_2" }] });
      assert.match(JSON.stringify(sentMessages[1]?.reply_markup), /lv:test:bot_2/);
    } finally {
      await adapter.stop();
      await mock.close();
    }
  });

  it("Discord 机器人：Gateway Hello/Identify/READY + 忽略自身 Bot 消息 + REST 与 Webhook 双模式发送", async () => {
    const restMessages: Array<{ url: string; auth: string; body: Record<string, unknown> }> = [];
    const webhookPosts: Array<Record<string, unknown>> = [];
    let wsServerClient: MockWsClient | null = null;

    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url?.startsWith("/channels/")) {
          restMessages.push({
            url: req.url,
            auth: String(req.headers.authorization ?? ""),
            body: JSON.parse(rawBody) as Record<string, unknown>,
          });
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ id: "dc_msg_1" }));
          return;
        }
        if (req.url === "/dc-webhook") {
          webhookPosts.push(JSON.parse(rawBody) as Record<string, unknown>);
          res.writeHead(204);
          res.end();
          return;
        }
        res.writeHead(404);
        res.end();
      },
      onWsOpen: (client) => {
        wsServerClient = client;
        client.sendJson({ op: 10, d: { heartbeat_interval: 45_000 } });
      },
      onWsMessage: (client, text) => {
        const frame = JSON.parse(text) as { op: number };
        if (frame.op === 2) {
          client.sendJson({ op: 0, s: 1, t: "READY", d: { user: { id: "bot_self_id" } } });
        }
      },
    });

    const adapter = new DiscordOfficialAdapter({
      enabled: true,
      botToken: "DC_BOT_TOK",
      webhookUrl: "",
      apiBase: mock.httpBase,
      gatewayUrl: mock.wsUrl,
      allowedChannelIds: ["chan_1"],
      defaultChannelId: "chan_1",
    });

    const received: ChannelInboundMessage[] = [];
    try {
      await adapter.start((msg) => received.push(msg));
      await waitFor(() => adapter.getStatus().state === "connected");

      // 自身 bot 消息应被忽略
      wsServerClient!.sendJson({
        op: 0,
        s: 2,
        t: "MESSAGE_CREATE",
        d: { channel_id: "chan_1", content: "echo", author: { id: "bot_self_id", bot: true } },
      });
      // 普通人类消息
      wsServerClient!.sendJson({
        op: 0,
        s: 3,
        t: "MESSAGE_CREATE",
        d: {
          channel_id: "chan_1",
          guild_id: "g_1",
          content: "<@12345> 今晚去酒馆吗？",
          author: { id: "u_99", global_name: "May" },
        },
      });
      await waitFor(() => received.length === 1);
      assert.equal(received[0]!.senderName, "May");
      assert.equal(received[0]!.text, "今晚去酒馆吗？");

      const sendRes = await adapter.send({
        kind: "reply",
        peerId: "chan_1",
        text: "好呀，七点见！",
      });
      assert.equal(sendRes.ok, true);
      assert.equal(restMessages[0]!.url, "/channels/chan_1/messages");
      assert.equal(restMessages[0]!.auth, "Bot DC_BOT_TOK");
      assert.deepEqual(restMessages[0]!.body, { content: "好呀，七点见！" });
    } finally {
      await adapter.stop();
    }

    // 仅 Webhook 推送模式（无 Bot Token）
    const webhookOnly = new DiscordOfficialAdapter({
      enabled: true,
      botToken: "",
      webhookUrl: `${mock.httpBase}/dc-webhook`,
      allowedChannelIds: [],
      defaultChannelId: "",
    });
    try {
      await webhookOnly.start(() => {});
      assert.equal(webhookOnly.getStatus().state, "connected");
      const whRes = await webhookOnly.send({
        kind: "proactive",
        botName: "林小溪",
        text: "钓到了一条金枪鱼！",
      });
      assert.equal(whRes.ok, true);
      assert.deepEqual(webhookPosts[0], { content: "钓到了一条金枪鱼！", username: "林小溪" });
    } finally {
      await webhookOnly.stop();
      await mock.close();
    }
  });
});

// ============================================================
// 3. ChannelBridge 双向编排 + 主动推送门控 + 真实 HTTP 服务端接口验证
// ============================================================

describe("WP-15 社交桥接：ChannelBridge 双向流程与 HTTP API", () => {
  it("ChannelBridge 正确路由多居民来信、回传 reply_user，并受防打扰与分居民开关门控", async () => {
    const outboundHits: Array<{ headers: IncomingMessage["headers"]; rawBody: string; json: Record<string, unknown> }> = [];
    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url === "/outbound") {
          outboundHits.push({
            headers: req.headers,
            rawBody,
            json: JSON.parse(rawBody) as Record<string, unknown>,
          });
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        res.writeHead(404);
        res.end();
      },
    });

    let bridge: ChannelBridge | null = null;
    try {
      const world = makeTestWorld();
      let fakeNow = new Date(2026, 5, 1, 14, 0); // 白天 14:00，非免打扰
      const cfg: ChannelsConfig = normalizeChannelsConfig({
        enabled: true,
        quietHours: { enabled: true, start: "23:00", end: "08:00" },
        proactiveEvents: { botReplies: true, asides: false, diary: true, sharedActivity: true, milestones: true },
        residentEnabled: { bot_1: true, bot_2: true },
        webhook: {
          enabled: true,
          outboundUrl: `${mock.httpBase}/outbound`,
          secret: "hmac_secret_test",
          inboundToken: "inbound_secret_token",
        },
      }, defaultChannelsConfig());

      bridge = new ChannelBridge(cfg, {
        getWorld: () => world,
        isRunning: () => false,
        onTimelineDirty: () => {},
        now: () => fakeNow,
      });

      await bridge.start();

      // 1) 外部入站指定 @林小溪 -> 进入 world.userChats
      const inboundRes = bridge.handleInbound({
        channel: "webhook",
        peerId: "peer_u1",
        peerKind: "direct",
        senderName: "镇长本人",
        text: "@林小溪 今天收获怎么样？",
        receivedAt: Date.now(),
      });
      assert.equal(inboundRes.ok, true);
      assert.equal(inboundRes.botId, "bot_2");
      assert.equal(world.userChats.length, 1);
      assert.equal(world.userChats[0]!.botId, "bot_2");
      assert.equal(world.userChats[0]!.text, "今天收获怎么样？");
      assert.equal(world.userChats[0]!.source, "webhook");

      // 2) 居民回复 -> 直接回传原渠道且验证 HMAC-SHA256 签名，不消耗主动推送配额
      const bot2 = world.bots.get("bot_2")!;
      fakeNow = new Date(2026, 5, 1, 23, 30);
      const replyMsg = appendBotReply(world, bot2, "收获不错，钓了三条鲈鱼！", {replyToId:world.userChats[0]!.id});
      await bridge.onAside(world, { ...replyMsg, role: "aside", text: "今晚吃鱼吧。" });
      assert.equal(outboundHits.length, 0);
      await bridge.onBotReply(world, replyMsg);
      fakeNow = new Date(2026, 5, 1, 14, 0);
      assert.equal(outboundHits.length, 1);
      assert.equal(outboundHits[0]!.json.event, "reply");
      assert.equal(outboundHits[0]!.json.text, "【林小溪】收获不错，钓了三条鲈鱼！");
      assert.equal(
        outboundHits[0]!.headers["x-laramie-signature"],
        signWebhookBody("hmac_secret_test", outboundHits[0]!.rawBody),
      );
      assert.equal(bridge.getPublicState().proactiveTodayCount, 0);

      // 3) 晚间日记主动推送（白天 14:00 允许，消耗 1 次配额）
      await bridge.onDiaryWritten(world, bot2, {
        day: 1,
        season: "spring",
        text: "今天在河边吹风很舒服。",
      });
      assert.equal(outboundHits.length, 2);
      assert.equal(outboundHits[1]!.json.event, "proactive");
      assert.match(String(outboundHits[1]!.json.text), /第 1 天日记/);
      assert.equal(bridge.getPublicState().proactiveTodayCount, 1);

      // 4) 进入免打扰时段 23:30，主动推送被拦截
      fakeNow = new Date(2026, 5, 1, 23, 30);
      await bridge.onWorldEvent(world, {
        seq: 1,
        at: world.time,
        realAt: Date.now(),
        type: "milestone",
        category: "milestone",
        baseScore: 5,
        botId: "bot_2",
        bot: "林小溪",
        text: "首次解锁温室",
      });
      assert.equal(outboundHits.length, 2);

      // 5) 回到白天但关闭 bot_2 推送开关，仍应被拦截
      fakeNow = new Date(2026, 5, 1, 15, 0);
      await bridge.reconfigure({
        ...bridge.getConfig(),
        residentEnabled: { bot_1: true, bot_2: false },
      });
      await bridge.onWorldEvent(world, {
        seq: 2,
        at: world.time,
        realAt: Date.now(),
        type: "milestone",
        category: "milestone",
        baseScore: 5,
        botId: "bot_2",
        bot: "林小溪",
        text: "第二次里程碑",
      });
      assert.equal(outboundHits.length, 2);
      const push=bridge.getConfig();
      await bridge.reconfigure({...push,residentEnabled:{},proactiveEvents:{...push.proactiveEvents,asides:true,playerMessages:true}});
      await bridge.onPlayerMessage(world,world.userChats[0]!);
      assert.equal(outboundHits.length,2);
      await bridge.onPlayerMessage(world,{...world.userChats[0]!,source:"web"});
      await bridge.onAside(world,{...replyMsg,role:"aside",text:"今晚吃鱼吧。"});
      assert.equal(outboundHits[2]!.json.text,"【我 → 林小溪】今天收获怎么样？");
      assert.equal(outboundHits[3]!.json.text,"【林小溪 · 心声】今晚吃鱼吧。");
    } finally {
      await bridge?.stop();
      await mock.close();
    }
  });

  it("真实 Web 服务端点：/api/config/channels（persist:false 不落盘）、/test 与 /api/channels/webhook/inbound 鉴权和入站", async () => {
    const receivedOutbound: Array<{ rawBody: string; sig: string }> = [];
    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url === "/recv") {
          receivedOutbound.push({
            rawBody,
            sig: String(req.headers["x-laramie-signature"] ?? ""),
          });
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        if (req.url === "/ilink/bot/get_bot_qrcode?bot_type=3") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({
            ret: 0,
            qrcode: "web_qr_01",
            qrcode_img_content: "https://liteapp.weixin.qq.com/q/7GiQu1?qrcode=web_qr_01&bot_type=3",
          }));
          return;
        }
        if (req.url === "/ilink/bot/get_qrcode_status?qrcode=web_qr_01") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({
            ret: 0,
            status: "confirmed",
            bot_token: "web_wx_token_9999",
            ilink_bot_id: "valley@im.bot",
            ilink_user_id: "player@im.wechat",
            baseurl: mock.httpBase,
          }));
          return;
        }
        if (req.url === "/v1/models") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({
            data: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }, { id: "custom-model-x" }],
          }));
          return;
        }
        if (req.url === "/ilink/bot/getupdates") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ret: 0, get_updates_buf: "b1", msgs: [] }));
          return;
        }
        res.writeHead(404);
        res.end();
      },
    });

    const server = await startServer({ port: 0, live: false, startPaused: true });
    const addr = server.address();
    assert(addr && typeof addr === "object");
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      // 1) GET /api/config/channels
      const rGet = await fetch(`${base}/api/config/channels`);
      assert.equal(rGet.status, 200);
      const getJson = (await rGet.json()) as { ok: boolean; residents: Array<{ id: string; name: string }> };
      assert.equal(getJson.ok, true);
      assert.ok(getJson.residents.length >= 1);

      // 2) POST /api/config/channels (persist: false，不改写用户 config.json)
      const rPost = await fetch(`${base}/api/config/channels`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          persist: false,
          enabled: true,
          webhook: {
            enabled: true,
            outboundUrl: `${mock.httpBase}/recv`,
            secret: "e2e_secret_001",
            inboundToken: "e2e_in_token_001",
          },
        }),
      });
      assert.equal(rPost.status, 200);
      const postJson = (await rPost.json()) as {
        ok: boolean;
        config: { webhook: { hasSecret: boolean; secretMasked: string; hasInboundToken: boolean } };
        statuses: { webhook: { state: string } };
      };
      assert.equal(postJson.ok, true);
      assert.equal(postJson.config.webhook.hasSecret, true);
      assert.equal(postJson.config.webhook.secretMasked, "****_001");
      assert.equal(postJson.config.webhook.hasInboundToken, true);
      assert.equal(postJson.statuses.webhook.state, "connected");

      // 3) POST /api/config/channels/test 应触发带 HMAC 签名的测试推送
      const rTest = await fetch(`${base}/api/config/channels/test`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ channel: "webhook", text: "测试桥接连通性" }),
      });
      assert.equal(rTest.status, 200);
      assert.equal(receivedOutbound.length, 1);
      assert.equal(
        receivedOutbound[0]!.sig,
        signWebhookBody("e2e_secret_001", receivedOutbound[0]!.rawBody),
      );
      assert.match(receivedOutbound[0]!.rawBody, /测试桥接连通性/);

      // 4) POST /api/channels/webhook/inbound 无鉴权被拒绝 (401)
      const rUnauth = await fetch(`${base}/api/channels/webhook/inbound`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "未经授权的消息" }),
      });
      assert.equal(rUnauth.status, 401);

      // 5) POST /api/channels/webhook/inbound 携带有效 Bearer token 与空正文被拒绝 (400)
      const rEmpty = await fetch(`${base}/api/channels/webhook/inbound`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer e2e_in_token_001",
        },
        body: JSON.stringify({ text: "   " }),
      });
      assert.equal(rEmpty.status, 400);

      // 6) POST /api/channels/webhook/inbound 使用 HMAC 签名入站成功 (202) 并写入世界 userChats
      const inboundBody = JSON.stringify({ sender: "外部手机", text: "你好，我来测试收信" });
      const rIn = await fetch(`${base}/api/channels/webhook/inbound`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-laramie-signature": signWebhookBody("e2e_secret_001", inboundBody),
        },
        body: inboundBody,
      });
      assert.equal(rIn.status, 202);
      const st = getState()!;
      await waitFor(() => st.world.userChats.some((m) => m.text === "你好，我来测试收信"));
      const msg = st.world.userChats.find((m) => m.text === "你好，我来测试收信")!;
      assert.equal(msg.source, "webhook");
      assert.equal(msg.sender, "外部手机");

      // 7) 微信扫码绑定 HTTP 端点：生成二维码 + 轮询确认后自动热生效（persist=0 不落盘）
      const rQr = await fetch(`${base}/api/config/channels/wechat/qrcode`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ baseUrl: mock.httpBase }),
      });
      assert.equal(rQr.status, 200);
      const qrJson = (await rQr.json()) as { ok: boolean; qrcode: string; qrcodeSvgDataUrl: string };
      assert.equal(qrJson.ok, true);
      assert.equal(qrJson.qrcode, "web_qr_01");
      assert.ok(qrJson.qrcodeSvgDataUrl.startsWith("data:image/svg+xml"));

      const rQrSt = await fetch(
        `${base}/api/config/channels/wechat/qrcode-status?qrcode=web_qr_01&baseUrl=${encodeURIComponent(mock.httpBase)}&persist=0`,
      );
      assert.equal(rQrSt.status, 200);
      const qrStJson = (await rQrSt.json()) as {
        ok: boolean;
        status: string;
        config: { wechat: { enabled: boolean; hasBotToken: boolean; botTokenMasked: string; defaultUserId: string } };
      };
      assert.equal(qrStJson.ok, true);
      assert.equal(qrStJson.status, "confirmed");
      assert.equal(qrStJson.config.wechat.enabled, true);
      assert.equal(qrStJson.config.wechat.hasBotToken, true);
      assert.equal(qrStJson.config.wechat.botTokenMasked, "****9999");
      assert.equal(qrStJson.config.wechat.defaultUserId, "player@im.wechat");

      // 8) POST /api/config/llm/models 能向兼容接口拉取模型列表
      const rModels = await fetch(`${base}/api/config/llm/models`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          protocol: "openai-compatible",
          baseURL: `${mock.httpBase}/v1`,
          apiKey: "test_key",
        }),
      });
      assert.equal(rModels.status, 200);
      const mJson = (await rModels.json()) as { ok: boolean; source: string; models: string[] };
      assert.equal(mJson.ok, true);
      assert.equal(mJson.source, "remote");
      assert.deepEqual(mJson.models, ["custom-model-x", "deepseek-chat", "deepseek-reasoner"]);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await mock.close();
    }
  });

  it("QqQrBindSession 扫码状态机（不泄露 appSecret）与手机端快捷斜杠指令 /list /status /to 与默认居民绑定", async () => {
    // 1) QqQrBindSession 状态流转：waiting -> confirmed，且公开状态不包含 appSecret
    let capturedCallbacks: Parameters<import("../server/channels/qq-qr-bind.ts").QqStartQrFn>[0] | null = null;
    const qqSession = new QqQrBindSession((cbs) => {
      capturedCallbacks = cbs;
      queueMicrotask(() => {
        cbs.onQrDisplayed?.("https://q.qq.com/qqbot/openclaw/connect.html?code=mock_qq_123");
      });
      return () => {};
    });

    let boundCred: { appId: string; appSecret: string; userOpenid?: string } | null = null;
    const startRes = await qqSession.start((cred) => {
      boundCred = cred;
    });
    assert.equal(startRes.ok, true);
    assert.equal(startRes.phase, "waiting");
    assert.ok(startRes.qrSvgDataUrl?.startsWith("data:image/svg+xml"));

    capturedCallbacks!.onSuccess([{ appId: "102999", appSecret: "super_secret_qq", userOpenid: "u_qq_888" }]);
    await waitFor(() => qqSession.getState().phase === "confirmed");
    assert.deepEqual(boundCred, { appId: "102999", appSecret: "super_secret_qq", userOpenid: "u_qq_888" });
    const pubQq = qqSession.getState() as unknown as Record<string, unknown>;
    assert.equal(pubQq.appId, "102999");
    assert.equal(pubQq.userOpenid, "u_qq_888");
    assert.equal("appSecret" in pubQq, false);
    qqSession.cancel();
    assert.equal(qqSession.getState().phase, "idle");

    // 2) 斜杠指令 /list /status /to 与 recentPeers、channelDefaultBot
    const replies: Array<Record<string, unknown>> = [];
    const mock = await startMockServer({
      onHttp: (req, res, rawBody) => {
        if (req.url === "/hook") {
          replies.push(JSON.parse(rawBody) as Record<string, unknown>);
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        res.writeHead(404);
        res.end();
      },
    });

    let bridge: ChannelBridge | null = null;
    try {
      const world = makeTestWorld();
      bridge = new ChannelBridge(
        normalizeChannelsConfig({
          enabled: true,
          channelDefaultBot: { webhook: "bot_2" },
          webhook: { enabled: true, outboundUrl: `${mock.httpBase}/hook` },
        }, defaultChannelsConfig()),
        { getWorld: () => world, isRunning: () => false, onTimelineDirty: () => {} },
      );
      await bridge.start();

      // /list 和 /status 不写入 userChats（零模型消耗），直接回发文本
      const rList = bridge.handleInbound({
        channel: "webhook",
        peerId: "mobile_1",
        peerKind: "direct",
        senderName: "手机端",
        text: "/list",
        receivedAt: Date.now(),
      });
      assert.equal(rList.ok, true);
      assert.equal(rList.command, true);
      assert.equal(world.userChats.length, 0);
      await waitFor(() => replies.length === 1);
      assert.match(String(replies[0]!.text), /林小溪（bot_2）（当前对话）/);

      // /to 居民1 切换当前会话居民，随后直接发消息应路由到 bot_1
      bridge.handleInbound({
        channel: "webhook",
        peerId: "mobile_1",
        peerKind: "direct",
        senderName: "手机端",
        text: "/to 居民1",
        receivedAt: Date.now(),
      });
      await waitFor(() => replies.length === 2);
      assert.match(String(replies[1]!.text), /已切换当前对话对象为「居民1」/);

      const rChat = bridge.handleInbound({
        channel: "webhook",
        peerId: "mobile_1",
        peerKind: "direct",
        senderName: "手机端",
        text: "地里的萝卜熟了吗？",
        receivedAt: Date.now(),
      });
      assert.equal(rChat.ok, true);
      assert.equal(rChat.botId, "bot_1");
      const say = (text: string) => bridge!.handleInbound({ channel: "webhook", peerId: "mobile_1",
        peerKind: "direct", senderName: "手机端", text, receivedAt: Date.now() });
      assert.equal(say("@林小溪 早安").botId, "bot_2");
      assert.equal(say("还在吗").botId, "bot_1");
      const before = world.userChats.length;
      assert.equal(say("@不存在 你好").command, true);
      say("联系人");
      say("2");
      assert.equal(world.userChats.length, before);
      say("@大家 明早见");
      assert.equal(world.userChats.length, before + 2);
      assert.equal(say("晚安").botId, "bot_2");
      assert.equal(bridge.getPublicState().recentPeers.length, 1);
      assert.equal(bridge.getPublicState().recentPeers[0]!.peerId, "mobile_1");
    } finally {
      await bridge?.stop();
      await mock.close();
    }
  });
});
