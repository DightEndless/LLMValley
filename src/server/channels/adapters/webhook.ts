import { createHmac, timingSafeEqual } from "node:crypto";
import {
  CHANNEL_LABELS,
  type ChannelAdapter,
  type ChannelInboundMessage,
  type ChannelOutboundPayload,
  type ChannelRuntimeStatus,
  type WebhookChannelConfig,
} from "../types.ts";

export function signWebhookBody(secret: string, rawBody: string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`;
}

export function verifyWebhookInboundAuth(
  cfg: WebhookChannelConfig,
  headers: Record<string, string | string[] | undefined>,
  rawBody: string,
): boolean {
  const token = cfg.inboundToken.trim();
  const secret = cfg.secret.trim();
  if (!token && !secret) return true;

  const firstHeader = (name: string): string => {
    const v = headers[name];
    return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
  };

  if (token) {
    const auth = firstHeader("authorization");
    const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const direct = firstHeader("x-webhook-token").trim();
    const candidate = bearer || direct;
    const expected = Buffer.from(token, "utf8");
    const actual = Buffer.from(candidate, "utf8");
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) return true;
  }

  if (secret) {
    const sig = firstHeader("x-laramie-signature").trim();
    if (sig) {
      const expected = Buffer.from(signWebhookBody(secret, rawBody), "utf8");
      const actual = Buffer.from(sig, "utf8");
      if (actual.length === expected.length && timingSafeEqual(actual, expected)) return true;
    }
  }

  return false;
}

export class GenericWebhookAdapter implements ChannelAdapter {
  readonly id = "webhook" as const;
  readonly label = CHANNEL_LABELS.webhook;

  private cfg: WebhookChannelConfig;
  private onInbound?: (msg: ChannelInboundMessage) => void;
  private status: ChannelRuntimeStatus;

  constructor(cfg: WebhookChannelConfig) {
    this.cfg = { ...cfg };
    this.status = {
      id: this.id,
      label: this.label,
      enabled: cfg.enabled,
      state: cfg.enabled ? "idle" : "disabled",
      reconnectAttempts: 0,
    };
  }

  async start(onInbound: (msg: ChannelInboundMessage) => void): Promise<void> {
    this.onInbound = onInbound;
    if (!this.cfg.enabled) {
      this.status.state = "disabled";
      return;
    }
    this.status.state = "connected";
    this.status.lastError = undefined;
    this.status.detail = this.cfg.outboundUrl ? "双向 Webhook 就绪" : "仅入站 Webhook 就绪";
  }

  async stop(): Promise<void> {
    this.status.state = this.cfg.enabled ? "idle" : "disabled";
  }

  acceptInbound(msg: Omit<ChannelInboundMessage, "channel" | "receivedAt">): void {
    this.status.lastInboundAt = Date.now();
    this.onInbound?.({
      ...msg,
      channel: this.id,
      receivedAt: Date.now(),
    });
  }

  async send(payload: ChannelOutboundPayload): Promise<{ ok: boolean; error?: string }> {
    if (!this.cfg.outboundUrl) {
      return { ok: false, error: "未配置通用 Webhook 出站地址（outboundUrl）" };
    }
    const rawBody = JSON.stringify({
      event: payload.kind,
      channel: this.id,
      botId: payload.botId ?? null,
      botName: payload.botName ?? null,
      text: payload.text,
      peerId: payload.peerId ?? null,
      at: payload.at ?? null,
      realAt: Date.now(),
    });
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.cfg.secret) {
      headers.authorization = `Bearer ${this.cfg.secret}`;
      headers["x-laramie-signature"] = signWebhookBody(this.cfg.secret, rawBody);
    }
    try {
      const res = await fetch(this.cfg.outboundUrl, {
        method: "POST",
        headers,
        body: rawBody,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        return { ok: false, error: `Webhook 返回 HTTP ${res.status}${errText ? `：${errText.slice(0, 120)}` : ""}` };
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
