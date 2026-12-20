import {
  CHANNEL_LABELS,
  type ChannelAdapter,
  type ChannelInboundMessage,
  type ChannelOutboundPayload,
  type ChannelRuntimeStatus,
  type TelegramChannelConfig,
} from "../types.ts";

const DEFAULT_TG_API_BASE = "https://api.telegram.org";

export class TelegramPollingAdapter implements ChannelAdapter {
  readonly id = "telegram" as const;
  readonly label = CHANNEL_LABELS.telegram;

  private cfg: TelegramChannelConfig;
  private onInbound?: (msg: ChannelInboundMessage) => void;
  private stopped = true;
  private offset = 0;
  private abortCtrl: AbortController | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private lastChatId = "";
  private status: ChannelRuntimeStatus;

  constructor(cfg: TelegramChannelConfig) {
    this.cfg = { ...cfg, allowedChatIds: [...cfg.allowedChatIds] };
    this.status = {
      id: this.id,
      label: this.label,
      enabled: cfg.enabled,
      state: cfg.enabled ? "idle" : "disabled",
      reconnectAttempts: 0,
    };
  }

  private apiUrl(method: string): string {
    const base = (this.cfg.apiBase || DEFAULT_TG_API_BASE).replace(/\/+$/u, "");
    return `${base}/bot${this.cfg.botToken}/${method}`;
  }

  async start(onInbound: (msg: ChannelInboundMessage) => void): Promise<void> {
    this.onInbound = onInbound;
    if (!this.cfg.enabled) {
      this.status.state = "disabled";
      return;
    }
    if (!this.cfg.botToken) {
      this.status.state = "error";
      this.status.lastError = "缺少 Telegram Bot Token";
      return;
    }
    this.stopped = false;
    this.status.state = "connecting";
    this.status.lastError = undefined;
    void this.pollLoop();
  }

  private async pollLoop(): Promise<void> {
    if (this.stopped) return;
    const ctrl = new AbortController();
    this.abortCtrl = ctrl;
    const timeoutSec = this.cfg.pollIntervalMs ? 1 : 25;
    try {
      const url = `${this.apiUrl("getUpdates")}?timeout=${timeoutSec}&offset=${this.offset}&allowed_updates=${encodeURIComponent(JSON.stringify(["message", "callback_query"]))}`;
      const res = await fetch(url, { signal: ctrl.signal });
      const data = (await res.json()) as {
        ok?: boolean;
        description?: string;
        result?: Array<{
          update_id: number;
          callback_query?: { id: string; data?: string; from: { id: number; first_name?: string }; message?: { chat: { id: number; type: string } } };
          message?: {
            message_id?: number;
            text?: string;
            chat?: { id: number | string; type?: string };
            from?: { id?: number; first_name?: string; username?: string; is_bot?: boolean };
          };
        }>;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.description || `Telegram 轮询失败（HTTP ${res.status}）`);
      }
      this.status.state = "connected";
      this.status.reconnectAttempts = 0;
      this.status.lastError = undefined;
      this.status.detail = "Long Polling 在线";

      for (const upd of data.result ?? []) {
        this.offset = Math.max(this.offset, upd.update_id + 1);
        const cb = upd.callback_query;
        if (cb?.message && cb.data?.startsWith("lv:")) {
          const chat = cb.message.chat;
          if (this.cfg.allowedChatIds.length && !this.cfg.allowedChatIds.includes(String(chat.id))) continue;
          void fetch(this.apiUrl("answerCallbackQuery"), {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify({ callback_query_id: cb.id }), signal: AbortSignal.timeout(5000),
          }).catch(() => undefined);
          this.onInbound?.({ channel: this.id, peerId: String(chat.id), senderId: String(cb.from.id),
            peerKind: chat.type === "private" ? "direct" : "group", senderName: cb.from.first_name || "Telegram用户",
            callback: cb.data, text: "", receivedAt: Date.now() });
          continue;
        }
        const m = upd.message;
        if (!m || !m.text || m.from?.is_bot || !m.chat) continue;
        const chatId = String(m.chat.id);
        if (this.cfg.allowedChatIds.length > 0 && !this.cfg.allowedChatIds.includes(chatId)) continue;
        const text = m.text.trim();
        if (!text) continue;
        this.lastChatId = chatId;
        this.status.lastInboundAt = Date.now();
        this.onInbound?.({
          channel: this.id,
          peerId: chatId,
          senderId: String(m.from?.id ?? ""),
          peerKind: m.chat.type === "private" ? "direct" : "group",
          senderName: m.from?.first_name || m.from?.username || "Telegram用户",
          text,
          receivedAt: Date.now(),
          replyContext: { chatId, replyToMessageId: m.message_id },
        });
      }

      if (!this.stopped) {
        const nextMs = this.cfg.pollIntervalMs ?? 200;
        this.pollTimer = setTimeout(() => void this.pollLoop(), nextMs);
        this.pollTimer.unref?.();
      }
    } catch (err) {
      if (this.stopped) return;
      this.status.state = "error";
      this.status.lastError = err instanceof Error ? err.message : String(err);
      this.status.reconnectAttempts += 1;
      const backoff = Math.min(30_000, 1000 * 2 ** Math.min(this.status.reconnectAttempts - 1, 5));
      this.pollTimer = setTimeout(() => void this.pollLoop(), backoff);
      this.pollTimer.unref?.();
    } finally {
      if (this.abortCtrl === ctrl) this.abortCtrl = null;
    }
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.abortCtrl) {
      this.abortCtrl.abort();
      this.abortCtrl = null;
    }
    this.status.state = this.cfg.enabled ? "idle" : "disabled";
  }

  async send(payload: ChannelOutboundPayload): Promise<{ ok: boolean; error?: string }> {
    if (!this.cfg.botToken) {
      return { ok: false, error: "未配置 Telegram Bot Token" };
    }
    const chatId = payload.peerId
      || (typeof payload.replyContext?.chatId === "string" ? payload.replyContext.chatId : "")
      || this.cfg.defaultChatId
      || this.lastChatId;
    if (!chatId) {
      return { ok: false, error: "未指定 Telegram 目标 Chat ID（可先给机器人发条消息，或填写默认 Chat ID）" };
    }
    try {
      const res = await fetch(this.apiUrl("sendMessage"), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: payload.text,
          reply_markup: payload.buttons?.length ? { inline_keyboard: payload.buttons.map(b => [{ text: b.label, callback_data: b.data }]) } : undefined }),
        signal: AbortSignal.timeout(10_000),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
      if (!res.ok || data.ok === false) {
        if (payload.buttons && res.status === 400) return this.send({ ...payload, buttons: undefined });
        return { ok: false, error: data.description || `Telegram 发送失败（HTTP ${res.status}）` };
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
