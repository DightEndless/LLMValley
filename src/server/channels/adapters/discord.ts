import {
  CHANNEL_LABELS,
  type ChannelAdapter,
  type ChannelInboundMessage,
  type ChannelOutboundPayload,
  type ChannelRuntimeStatus,
  type DiscordChannelConfig,
} from "../types.ts";

const DEFAULT_DISCORD_API_BASE = "https://discord.com/api/v10";
const DEFAULT_DISCORD_GATEWAY = "wss://gateway.discord.gg/?v=10&encoding=json";
/** GUILDS (1) | GUILD_MESSAGES (512) | DIRECT_MESSAGES (4096) | MESSAGE_CONTENT (32768) */
const DISCORD_INTENTS = 1 | 512 | 4096 | 32768;

export class DiscordOfficialAdapter implements ChannelAdapter {
  readonly id = "discord" as const;
  readonly label = CHANNEL_LABELS.discord;

  private cfg: DiscordChannelConfig;
  private onInbound?: (msg: ChannelInboundMessage) => void;
  private ws: WebSocket | null = null;
  private stopped = true;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSeq: number | null = null;
  private selfUserId = "";
  private lastChannelId = "";
  private status: ChannelRuntimeStatus;

  constructor(cfg: DiscordChannelConfig) {
    this.cfg = { ...cfg, allowedChannelIds: [...cfg.allowedChannelIds] };
    this.status = {
      id: this.id,
      label: this.label,
      enabled: cfg.enabled,
      state: cfg.enabled ? "idle" : "disabled",
      reconnectAttempts: 0,
    };
  }

  private apiBase(): string {
    return (this.cfg.apiBase || DEFAULT_DISCORD_API_BASE).replace(/\/+$/u, "");
  }

  async start(onInbound: (msg: ChannelInboundMessage) => void): Promise<void> {
    this.onInbound = onInbound;
    if (!this.cfg.enabled) {
      this.status.state = "disabled";
      return;
    }
    if (!this.cfg.botToken) {
      if (this.cfg.webhookUrl) {
        this.status.state = "connected";
        this.status.detail = "仅 Webhook 推送模式";
        return;
      }
      this.status.state = "error";
      this.status.lastError = "缺少 Discord Bot Token 或 Webhook URL";
      return;
    }
    this.stopped = false;
    this.status.state = "connecting";
    this.status.lastError = undefined;
    this.connectOnce();
  }

  private connectOnce(): void {
    if (this.stopped) return;
    this.clearTimers();
    try {
      const ws = new WebSocket(this.cfg.gatewayUrl || DEFAULT_DISCORD_GATEWAY);
      this.ws = ws;

      ws.addEventListener("message", (ev) => {
        try {
          const frame = JSON.parse(String(ev.data)) as {
            op: number;
            s?: number | null;
            t?: string | null;
            d?: Record<string, unknown>;
          };
          if (typeof frame.s === "number") this.lastSeq = frame.s;
          this.handleGatewayFrame(ws, frame);
        } catch {
          /* ignore malformed frame */
        }
      });

      ws.addEventListener("close", () => {
        if (this.ws === ws) this.ws = null;
        this.clearHeartbeat();
        if (!this.stopped) this.scheduleReconnect("Discord Gateway 已断开，等待重连");
      });

      ws.addEventListener("error", () => {
        this.status.lastError = "Discord Gateway 连接异常";
      });
    } catch (err) {
      if (!this.stopped) {
        this.scheduleReconnect(err instanceof Error ? err.message : String(err));
      }
    }
  }

  private handleGatewayFrame(
    ws: WebSocket,
    frame: { op: number; t?: string | null; d?: Record<string, unknown> },
  ): void {
    if (frame.op === 10) {
      const interval = Math.max(5_000, Number(frame.d?.heartbeat_interval) || 41_250);
      ws.send(JSON.stringify({
        op: 2,
        d: {
          token: this.cfg.botToken,
          intents: DISCORD_INTENTS,
          properties: { os: process.platform, browser: "laramie-valley", device: "laramie-valley" },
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

    if (frame.op === 7 || frame.op === 9) {
      ws.close();
      return;
    }

    if (frame.op === 0 && frame.t === "READY") {
      const user = (frame.d?.user ?? {}) as Record<string, unknown>;
      this.selfUserId = String(user.id ?? "");
      this.status.state = "connected";
      this.status.reconnectAttempts = 0;
      this.status.lastError = undefined;
      this.status.detail = "Gateway 长连接在线";
      return;
    }

    if (frame.op === 0 && frame.t === "MESSAGE_CREATE") {
      const d = frame.d ?? {};
      const author = (d.author ?? {}) as Record<string, unknown>;
      if (author.bot === true || (this.selfUserId && String(author.id ?? "") === this.selfUserId)) return;
      const channelId = String(d.channel_id ?? "").trim();
      if (!channelId) return;
      if (this.cfg.allowedChannelIds.length > 0 && !this.cfg.allowedChannelIds.includes(channelId)) return;
      const text = String(d.content ?? "").replace(/<@!?\d+>/gu, "").trim();
      if (!text) return;

      this.lastChannelId = channelId;
      this.status.lastInboundAt = Date.now();
      this.onInbound?.({
        channel: this.id,
        peerId: channelId,
        senderId: String(author.id ?? ""),
        peerKind: d.guild_id ? "group" : "direct",
        senderName: String(author.global_name ?? author.username ?? "Discord用户").trim(),
        text,
        receivedAt: Date.now(),
        replyContext: { channelId },
      });
    }
  }

  private scheduleReconnect(reason: string): void {
    this.status.state = "error";
    this.status.lastError = reason;
    this.status.reconnectAttempts += 1;
    const delayMs = Math.min(30_000, 1000 * 2 ** Math.min(this.status.reconnectAttempts - 1, 5));
    this.reconnectTimer = setTimeout(() => this.connectOnce(), delayMs);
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
    const channelId = payload.peerId
      || (typeof payload.replyContext?.channelId === "string" ? payload.replyContext.channelId : "")
      || this.cfg.defaultChannelId
      || this.lastChannelId;

    // 有 Bot Token 且有频道 ID 时优先走官方 Bot REST；否则回退 Webhook URL
    if (this.cfg.botToken && channelId) {
      try {
        const res = await fetch(`${this.apiBase()}/channels/${encodeURIComponent(channelId)}/messages`, {
          method: "POST",
          headers: {
            authorization: `Bot ${this.cfg.botToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ content: payload.text }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          return { ok: false, error: `Discord REST 返回 HTTP ${res.status}${errText ? `：${errText.slice(0, 120)}` : ""}` };
        }
        this.status.lastOutboundAt = Date.now();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    if (this.cfg.webhookUrl) {
      try {
        const res = await fetch(this.cfg.webhookUrl, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            content: payload.text,
            ...(payload.botName ? { username: payload.botName } : {}),
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          return { ok: false, error: `Discord Webhook 返回 HTTP ${res.status}${errText ? `：${errText.slice(0, 120)}` : ""}` };
        }
        this.status.lastOutboundAt = Date.now();
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    return { ok: false, error: "未配置 Discord 目标频道 ID 或 Webhook URL" };
  }

  getStatus(): ChannelRuntimeStatus {
    return { ...this.status };
  }
}
