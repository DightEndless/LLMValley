import {
  CHANNEL_LABELS,
  type ChannelAdapter,
  type ChannelInboundMessage,
  type ChannelOutboundPayload,
  type ChannelRuntimeStatus,
  type DingtalkChannelConfig,
} from "../types.ts";

const DEFAULT_DINGTALK_API_BASE = "https://api.dingtalk.com";
const DINGTALK_BOT_TOPIC = "/v1.0/im/bot/messages/get";

export class DingtalkStreamAdapter implements ChannelAdapter {
  readonly id = "dingtalk" as const;
  readonly label = CHANNEL_LABELS.dingtalk;

  private cfg: DingtalkChannelConfig;
  private onInbound?: (msg: ChannelInboundMessage) => void;
  private ws: WebSocket | null = null;
  private stopped = true;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionWebhooks = new Map<string, { url: string; at: number }>();
  private status: ChannelRuntimeStatus;

  constructor(cfg: DingtalkChannelConfig) {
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
    return (this.cfg.apiBase || DEFAULT_DINGTALK_API_BASE).replace(/\/+$/u, "");
  }

  async start(onInbound: (msg: ChannelInboundMessage) => void): Promise<void> {
    this.onInbound = onInbound;
    if (!this.cfg.enabled) {
      this.status.state = "disabled";
      return;
    }
    if (!this.cfg.clientId || !this.cfg.clientSecret) {
      if (this.cfg.defaultWebhookUrl) {
        this.status.state = "connected";
        this.status.detail = "仅 Webhook 推送模式";
        return;
      }
      this.status.state = "error";
      this.status.lastError = "缺少钉钉 Client ID / Client Secret（或默认 Webhook 地址）";
      return;
    }
    this.stopped = false;
    this.status.state = "connecting";
    this.status.lastError = undefined;
    await this.connectOnce();
  }

  private async connectOnce(): Promise<void> {
    if (this.stopped) return;
    this.clearReconnect();
    try {
      const openRes = await fetch(`${this.apiBase()}/v1.0/gateway/connections/open`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          clientId: this.cfg.clientId,
          clientSecret: this.cfg.clientSecret,
          subscriptions: [{ type: "CALLBACK", topic: DINGTALK_BOT_TOPIC }],
          ua: "laramie-valley/1.0",
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const openData = (await openRes.json()) as { endpoint?: string; ticket?: string; message?: string };
      if (!openRes.ok || !openData.endpoint || !openData.ticket) {
        throw new Error(openData.message || `钉钉 Stream 注册失败（HTTP ${openRes.status}）`);
      }
      if (this.stopped) return;

      const sep = openData.endpoint.includes("?") ? "&" : "?";
      const ws = new WebSocket(`${openData.endpoint}${sep}ticket=${encodeURIComponent(openData.ticket)}`);
      this.ws = ws;

      ws.addEventListener("open", () => {
        this.status.state = "connected";
        this.status.reconnectAttempts = 0;
        this.status.lastError = undefined;
        this.status.detail = "Stream 长连接在线";
      });

      ws.addEventListener("message", (ev) => {
        try {
          const frame = JSON.parse(String(ev.data)) as {
            type?: string;
            headers?: Record<string, string>;
            data?: string;
          };
          const messageId = frame.headers?.messageId ?? "";
          if (frame.type === "SYSTEM") {
            const topic = frame.headers?.topic ?? "";
            if (topic === "ping") {
              ws.send(JSON.stringify({
                code: 200,
                headers: { contentType: "application/json", messageId },
                message: "OK",
                data: frame.data ?? "",
              }));
            } else if (topic === "disconnect") {
              ws.close();
            }
            return;
          }
          if (frame.type === "CALLBACK") {
            // 先 ACK 避免钉钉重推
            ws.send(JSON.stringify({
              code: 200,
              headers: { contentType: "application/json", messageId },
              message: "OK",
              data: JSON.stringify({ response: null }),
            }));
            const data = typeof frame.data === "string" ? JSON.parse(frame.data) as Record<string, unknown> : {};
            const textObj = (data.text ?? {}) as Record<string, unknown>;
            const text = String(textObj.content ?? "").trim();
            const convId = String(data.conversationId ?? data.senderStaffId ?? "").trim();
            const sessionWebhook = typeof data.sessionWebhook === "string" ? data.sessionWebhook : "";
            const sender = String(data.senderNick ?? "钉钉用户").trim();
            if (!convId || !text) return;

            if (sessionWebhook) {
              this.sessionWebhooks.set(convId, { url: sessionWebhook, at: Date.now() });
            }
            this.status.lastInboundAt = Date.now();
            this.onInbound?.({
              channel: this.id,
              peerId: convId,
              senderId: String(data.senderStaffId ?? data.senderId ?? ""),
              peerKind: String(data.conversationType ?? "1") === "2" ? "group" : "direct",
              senderName: sender,
              text,
              receivedAt: Date.now(),
              replyContext: { sessionWebhook, conversationId: convId },
            });
          }
        } catch {
          /* ignore malformed frame */
        }
      });

      ws.addEventListener("close", () => {
        if (this.ws === ws) this.ws = null;
        if (!this.stopped) this.scheduleReconnect("钉钉 Stream 连接已断开，等待重连");
      });

      ws.addEventListener("error", () => {
        this.status.lastError = "钉钉 Stream WebSocket 连接异常";
      });
    } catch (err) {
      if (!this.stopped) {
        this.scheduleReconnect(err instanceof Error ? err.message : String(err));
      }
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

  private clearReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.clearReconnect();
    if (this.ws) {
      try { this.ws.close(); } catch { /* ignore */ }
      this.ws = null;
    }
    this.status.state = this.cfg.enabled ? "idle" : "disabled";
  }

  async send(payload: ChannelOutboundPayload): Promise<{ ok: boolean; error?: string }> {
    const replyWebhook = typeof payload.replyContext?.sessionWebhook === "string"
      ? payload.replyContext.sessionWebhook
      : "";
    const cached = payload.peerId ? this.sessionWebhooks.get(payload.peerId)?.url : "";
    const webhookUrl = replyWebhook || cached || this.cfg.defaultWebhookUrl;
    if (!webhookUrl) {
      return { ok: false, error: "未配置钉钉发送地址（请先收到会话消息或填写默认群 Webhook 地址）" };
    }
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          msgtype: "text",
          text: { content: payload.text },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return { ok: false, error: `钉钉 Webhook 返回 HTTP ${res.status}${errText ? `：${errText.slice(0, 120)}` : ""}` };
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
