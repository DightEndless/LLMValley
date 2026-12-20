import {
  CHANNEL_LABELS,
  type ChannelAdapter,
  type ChannelInboundMessage,
  type ChannelOutboundPayload,
  type ChannelRuntimeStatus,
  type QqChannelConfig,
} from "../types.ts";

const DEFAULT_TOKEN_URL = "https://bots.qq.com/app/getAppAccessToken";
const DEFAULT_API_BASE = "https://api.sgroup.qq.com";
const SANDBOX_API_BASE = "https://sandbox.api.sgroup.qq.com";
/** GROUP_AND_C2C_EVENT (1 << 25) */
const QQ_INTENTS_GROUP_AND_C2C = 1 << 25;
const PASSIVE_WINDOW_MS = 55 * 60 * 1000;

interface PassiveMsgRecord {
  msgId: string;
  at: number;
  seq: number;
}

export class QqOfficialAdapter implements ChannelAdapter {
  readonly id = "qq" as const;
  readonly label = CHANNEL_LABELS.qq;

  private cfg: QqChannelConfig;
  private onInbound?: (msg: ChannelInboundMessage) => void;
  private ws: WebSocket | null = null;
  private stopped = true;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSeq: number | null = null;
  private cachedToken: { token: string; expiresAt: number } | null = null;
  private passiveReplies = new Map<string, PassiveMsgRecord>();

  private status: ChannelRuntimeStatus;

  constructor(cfg: QqChannelConfig) {
    this.cfg = { ...cfg };
    this.status = {
      id: this.id,
      label: this.label,
      enabled: cfg.enabled,
      state: cfg.enabled ? "idle" : "disabled",
      reconnectAttempts: 0,
    };
  }

  private apiBase(): string {
    if (this.cfg.apiBase) return this.cfg.apiBase.replace(/\/+$/u, "");
    return this.cfg.sandbox ? SANDBOX_API_BASE : DEFAULT_API_BASE;
  }

  private tokenUrl(): string {
    return this.cfg.tokenUrl || DEFAULT_TOKEN_URL;
  }

  private async getAccessToken(): Promise<string> {
    if (this.cachedToken && Date.now() < this.cachedToken.expiresAt - 60_000) {
      return this.cachedToken.token;
    }
    const res = await fetch(this.tokenUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        appId: this.cfg.appId,
        clientSecret: this.cfg.clientSecret,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { access_token?: string; expires_in?: number | string; message?: string };
    if (!res.ok || !data.access_token) {
      throw new Error(data.message || `获取 QQ AccessToken 失败（HTTP ${res.status}）`);
    }
    const expiresSec = Math.max(120, Number(data.expires_in) || 7200);
    this.cachedToken = { token: data.access_token, expiresAt: Date.now() + expiresSec * 1000 };
    return data.access_token;
  }

  private async resolveGatewayUrl(token: string): Promise<string> {
    if (this.cfg.gatewayUrl) return this.cfg.gatewayUrl;
    const res = await fetch(`${this.apiBase()}/gateway`, {
      headers: { authorization: `QQBot ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json()) as { url?: string; message?: string };
    if (!res.ok || !data.url) {
      throw new Error(data.message || `获取 QQ Gateway 地址失败（HTTP ${res.status}）`);
    }
    return data.url;
  }

  async start(onInbound: (msg: ChannelInboundMessage) => void): Promise<void> {
    this.onInbound = onInbound;
    if (!this.cfg.enabled) {
      this.status.state = "disabled";
      return;
    }
    if (!this.cfg.appId || !this.cfg.clientSecret) {
      this.status.state = "error";
      this.status.lastError = "缺少 QQ 机器人 AppID 或 ClientSecret";
      return;
    }
    this.stopped = false;
    this.status.state = "connecting";
    this.status.lastError = undefined;
    await this.connectOnce();
  }

  private async connectOnce(): Promise<void> {
    if (this.stopped) return;
    this.clearTimers();
    try {
      const token = await this.getAccessToken();
      const wsUrl = await this.resolveGatewayUrl(token);
      if (this.stopped) return;

      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.addEventListener("message", (ev) => {
        try {
          const frame = JSON.parse(String(ev.data)) as {
            op: number;
            s?: number | null;
            t?: string;
            d?: Record<string, unknown>;
          };
          if (typeof frame.s === "number") this.lastSeq = frame.s;
          this.handleGatewayFrame(ws, token, frame);
        } catch {
          /* ignore malformed frame */
        }
      });

      ws.addEventListener("close", () => {
        if (this.ws === ws) this.ws = null;
        this.clearHeartbeat();
        if (!this.stopped) this.scheduleReconnect("连接已断开，等待重连");
      });

      ws.addEventListener("error", () => {
        this.status.lastError = "QQ Gateway WebSocket 连接异常";
      });
    } catch (err) {
      if (!this.stopped) {
        this.scheduleReconnect(err instanceof Error ? err.message : String(err));
      }
    }
  }

  private handleGatewayFrame(
    ws: WebSocket,
    token: string,
    frame: { op: number; t?: string; d?: Record<string, unknown> },
  ): void {
    if (frame.op === 10) {
      const interval = Math.max(5_000, Number(frame.d?.heartbeat_interval) || 30_000);
      ws.send(JSON.stringify({
        op: 2,
        d: {
          token: `QQBot ${token}`,
          intents: QQ_INTENTS_GROUP_AND_C2C | (1 << 26),
          shard: [0, 1],
        },
      }));
      this.clearHeartbeat();
      this.heartbeatTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ op: 1, d: this.lastSeq }));
        }
      }, interval);
      this.heartbeatTimer.unref?.();
      return;
    }

    if (frame.op === 7) {
      ws.close();
      return;
    }

    if (frame.op === 0 && frame.t === "READY") {
      this.status.state = "connected";
      this.status.reconnectAttempts = 0;
      this.status.lastError = undefined;
      this.status.detail = "Gateway 长连接在线";
      return;
    }

    if (frame.op === 0 && frame.t === "INTERACTION_CREATE") {
      const d = frame.d ?? {};
      const resolved = (d.data as { resolved?: Record<string, unknown> })?.resolved;
      const callback = String(resolved?.button_data ?? "");
      const senderId = String(d.group_member_openid || d.user_openid || resolved?.user_id || "");
      if (!senderId || !d.id || !callback.startsWith("lv:")) return;
      void fetch(this.apiBase() + "/interactions/" + encodeURIComponent(String(d.id)), {
        method: "PUT", headers: { authorization: "QQBot " + token, "content-type": "application/json" },
        body: JSON.stringify({ code: 0 }), signal: AbortSignal.timeout(5000),
      }).catch(() => undefined);
      this.onInbound?.({ channel: this.id, peerId: String(d.group_openid || senderId), senderId,
        peerKind: d.group_openid ? "group" : "direct", senderName: "QQ好友", text: "", callback,
        receivedAt: Date.now(), replyContext: { eventId: d.id } });
      return;
    }

    if (frame.op === 0 && (frame.t === "C2C_MESSAGE_CREATE" || frame.t === "GROUP_AT_MESSAGE_CREATE")) {
      const d = frame.d ?? {};
      const isGroup = frame.t === "GROUP_AT_MESSAGE_CREATE";
      const author = (d.author ?? {}) as Record<string, unknown>;
      const peerId = String(isGroup ? (d.group_openid ?? "") : (author.user_openid ?? author.id ?? "")).trim();
      const rawContent = String(d.content ?? "").replace(/<@!?\w+>/gu, "").trim();
      const msgId = typeof d.id === "string" ? d.id : "";
      if (!peerId || !rawContent) return;

      if (msgId) {
        this.passiveReplies.set(peerId, { msgId, at: Date.now(), seq: 1 });
      }
      this.status.lastInboundAt = Date.now();
      this.onInbound?.({
        channel: this.id,
        peerId,
        senderId: String(author.member_openid || author.user_openid || author.id || ""),
        peerKind: isGroup ? "group" : "direct",
        senderName: isGroup ? `QQ群友` : `QQ好友`,
        text: rawContent,
        receivedAt: Date.now(),
        replyContext: { msgId, peerKind: isGroup ? "group" : "direct" },
      });
    }
  }

  private scheduleReconnect(reason: string): void {
    this.status.state = "error";
    this.status.lastError = reason;
    this.status.reconnectAttempts += 1;
    const delayMs = Math.min(30_000, 1000 * 2 ** Math.min(this.status.reconnectAttempts - 1, 5));
    this.reconnectTimer = setTimeout(() => {
      void this.connectOnce();
    }, delayMs);
    this.reconnectTimer.unref?.();
  }

  private clearHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearHeartbeat();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.clearTimers();
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
    this.status.state = this.cfg.enabled ? "idle" : "disabled";
  }

  async send(payload: ChannelOutboundPayload): Promise<{ ok: boolean; error?: string }> {
    if (!this.cfg.appId || !this.cfg.clientSecret) {
      return { ok: false, error: "未配置 QQ 机器人 AppID 或 ClientSecret" };
    }
    const peerKind = payload.peerKind
      ?? (payload.replyContext?.peerKind === "group" ? "group" : undefined)
      ?? (!payload.peerId && !this.cfg.defaultOpenId && this.cfg.defaultGroupOpenId ? "group" : "direct");
    const targetId = payload.peerId || (peerKind === "group" ? this.cfg.defaultGroupOpenId : this.cfg.defaultOpenId);
    if (!targetId) {
      return { ok: false, error: "未指定 QQ 目标 OpenID（可先给机器人发条消息，或在设置里填写默认单聊/群 OpenID）" };
    }

    try {
      const token = await this.getAccessToken();
      const endpoint = peerKind === "group"
        ? `${this.apiBase()}/v2/groups/${encodeURIComponent(targetId)}/messages`
        : `${this.apiBase()}/v2/users/${encodeURIComponent(targetId)}/messages`;

      const body: Record<string, unknown> = {
        content: payload.text,
        msg_type: 0,
      };
      if (payload.buttons?.length) {
        const buttons = payload.buttons.map((b, i) => ({
          id: String(i + 1), render_data: { label: b.label, visited_label: b.label, style: 1 },
          action: { type: 1, permission: { type: 2 }, data: b.data, click_limit: 1 },
        }));
        body.keyboard = { content: { rows: Array.from({ length: Math.ceil(buttons.length / 2) },
          (_, i) => ({ buttons: buttons.slice(i * 2, i * 2 + 2) })) } };
      }
      // 60 分钟内回复优先携带 msg_id 走被动回复通道，避免消耗主动配额
      const explicitMsgId = typeof payload.replyContext?.msgId === "string" ? payload.replyContext.msgId : "";
      const cached = this.passiveReplies.get(targetId);
      if (payload.replyContext?.eventId) body.event_id = payload.replyContext.eventId;
      else if (payload.kind === "reply" && (explicitMsgId || (cached && Date.now() - cached.at < PASSIVE_WINDOW_MS && cached.seq <= 4))) {
        const msgId = explicitMsgId || cached!.msgId;
        const seq = cached && cached.msgId === msgId ? cached.seq++ : 1;
        body.msg_id = msgId;
        body.msg_seq = seq;
      }

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          authorization: `QQBot ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        if (payload.buttons && [400, 403].includes(res.status)) return this.send({ ...payload, buttons: undefined });
        return { ok: false, error: `QQ 接口返回 HTTP ${res.status}${errText ? `：${errText.slice(0, 140)}` : ""}` };
      }
      this.status.lastOutboundAt = Date.now();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  getStatus(): ChannelRuntimeStatus {
    return { ...this.status };
  }
}
