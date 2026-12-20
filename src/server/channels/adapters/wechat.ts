import { randomBytes, randomUUID } from "node:crypto";
import { renderQrCodeSvgDataUrl } from "../qrcode-svg.ts";
import {
  CHANNEL_LABELS,
  type ChannelAdapter,
  type ChannelInboundMessage,
  type ChannelOutboundPayload,
  type ChannelRuntimeStatus,
  type WechatChannelConfig,
} from "../types.ts";

export const DEFAULT_WECHAT_ILINK_BASE = "https://ilinkai.weixin.qq.com";
const ILINK_CHANNEL_VERSION = "2.0.1";

function cleanBaseUrl(raw?: string): string {
  return (raw?.trim() || DEFAULT_WECHAT_ILINK_BASE).replace(/\/+$/u, "");
}

function randomWechatUin(): string {
  const u32 = randomBytes(4).readUInt32BE(0);
  return Buffer.from(String(u32), "utf8").toString("base64");
}

function buildIlinkPostHeaders(botToken: string): Record<string, string> {
  return {
    "content-type": "application/json",
    authorizationtype: "ilink_bot_token",
    authorization: `Bearer ${botToken}`,
    "x-wechat-uin": randomWechatUin(),
    "ilink-app-clientversion": "1",
  };
}

export interface WechatQrCodeResult {
  ok: boolean;
  qrcode?: string;
  qrcodeUrl?: string;
  qrcodeSvgDataUrl?: string;
  error?: string;
}

export interface WechatQrStatusResult {
  ok: boolean;
  status?: "wait" | "scanned" | "confirmed" | "expired";
  botToken?: string;
  botId?: string;
  userId?: string;
  baseUrl?: string;
  error?: string;
}

/**
 * 向腾讯微信官方 ClawBot（iLink）申请扫码登录二维码。
 * GET /ilink/bot/get_bot_qrcode?bot_type=3
 */
export async function requestWechatQrCode(baseUrl?: string): Promise<WechatQrCodeResult> {
  const base = cleanBaseUrl(baseUrl);
  try {
    const res = await fetch(`${base}/ilink/bot/get_bot_qrcode?bot_type=3`, {
      method: "GET",
      headers: { "ilink-app-clientversion": "1" },
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ret?: number;
      errcode?: number;
      errmsg?: string;
      qrcode?: string;
      qrcode_img_content?: string;
    };
    const code = data.errcode ?? data.ret ?? 0;
    if (!res.ok || code !== 0 || !data.qrcode || !data.qrcode_img_content) {
      return {
        ok: false,
        error: data.errmsg || `获取微信扫码登录二维码失败（HTTP ${res.status} / code ${code}）`,
      };
    }
    const content = data.qrcode_img_content.trim();
    const qrcodeSvgDataUrl = content.startsWith("data:image/")
      ? content
      : renderQrCodeSvgDataUrl(content);
    return {
      ok: true,
      qrcode: data.qrcode,
      qrcodeUrl: content,
      qrcodeSvgDataUrl,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * 轮询微信扫码确认状态。
 * GET /ilink/bot/get_qrcode_status?qrcode=<qrcode>
 */
export async function pollWechatQrCodeStatus(qrcode: string, baseUrl?: string): Promise<WechatQrStatusResult> {
  const token = qrcode.trim();
  if (!token) return { ok: false, error: "缺少 qrcode 参数" };
  const base = cleanBaseUrl(baseUrl);
  try {
    const res = await fetch(`${base}/ilink/bot/get_qrcode_status?qrcode=${encodeURIComponent(token)}`, {
      method: "GET",
      headers: { "ilink-app-clientversion": "1" },
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ret?: number;
      errcode?: number;
      errmsg?: string;
      status?: string;
      bot_token?: string;
      ilink_bot_id?: string;
      ilink_user_id?: string;
      baseurl?: string;
    };
    const code = data.errcode ?? data.ret ?? 0;
    if (!res.ok || (code !== 0 && !data.status)) {
      return { ok: false, error: data.errmsg || `查询微信扫码状态失败（HTTP ${res.status}）` };
    }
    const rawStatus = String(data.status ?? "wait").toLowerCase();
    const status = rawStatus === "scaned" || rawStatus === "scanned"
      ? "scanned"
      : rawStatus === "confirmed"
        ? "confirmed"
        : rawStatus === "expired"
          ? "expired"
          : "wait";
    return {
      ok: true,
      status,
      ...(data.bot_token ? { botToken: data.bot_token } : {}),
      ...(data.ilink_bot_id ? { botId: data.ilink_bot_id } : {}),
      ...(data.ilink_user_id ? { userId: data.ilink_user_id } : {}),
      ...(data.baseurl ? { baseUrl: cleanBaseUrl(data.baseurl) } : {}),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

interface IlinkMessageItem {
  type?: number;
  text_item?: { text?: string };
}

interface IlinkInboundMsg {
  from_user_id?: string;
  to_user_id?: string;
  message_type?: number;
  context_token?: string;
  item_list?: IlinkMessageItem[];
}

export class WechatClawBotAdapter implements ChannelAdapter {
  readonly id = "wechat" as const;
  readonly label = CHANNEL_LABELS.wechat;

  private cfg: WechatChannelConfig;
  private onInbound?: (msg: ChannelInboundMessage) => void;
  private stopped = true;
  private abortCtrl: AbortController | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private updatesBuf = "";
  private lastUserId = "";
  private contextTokens = new Map<string, string>();
  private status: ChannelRuntimeStatus;

  constructor(cfg: WechatChannelConfig) {
    this.cfg = { ...cfg };
    if (cfg.defaultUserId && cfg.lastContextToken) {
      this.contextTokens.set(cfg.defaultUserId, cfg.lastContextToken);
    }
    this.status = {
      id: this.id,
      label: this.label,
      enabled: cfg.enabled,
      state: cfg.enabled ? "idle" : "disabled",
      reconnectAttempts: 0,
    };
  }

  private apiBase(): string {
    return cleanBaseUrl(this.cfg.baseUrl);
  }

  async start(onInbound: (msg: ChannelInboundMessage) => void): Promise<void> {
    this.onInbound = onInbound;
    if (!this.cfg.enabled) {
      this.status.state = "disabled";
      return;
    }
    if (!this.cfg.botToken) {
      this.status.state = "error";
      this.status.lastError = "尚未绑定微信 ClawBot（请点击「微信扫码绑定」）";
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
    const timeoutId = setTimeout(() => ctrl.abort(), 40_000);
    timeoutId.unref?.();
    try {
      const res = await fetch(`${this.apiBase()}/ilink/bot/getupdates`, {
        method: "POST",
        headers: buildIlinkPostHeaders(this.cfg.botToken),
        body: JSON.stringify({
          get_updates_buf: this.updatesBuf,
          base_info: { channel_version: ILINK_CHANNEL_VERSION },
        }),
        signal: ctrl.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        ret?: number;
        errcode?: number;
        errmsg?: string;
        get_updates_buf?: string;
        msgs?: IlinkInboundMsg[];
      };
      const code = data.errcode ?? data.ret ?? 0;
      if (code === -14) {
        // 会话凭证失效，停止快速重连并提示用户重新扫码
        this.stopped = true;
        this.status.state = "error";
        this.status.lastError = "微信 ClawBot 登录已失效（-14），请重新扫码绑定";
        return;
      }
      if (!res.ok || code !== 0) {
        throw new Error(data.errmsg || `微信 iLink 轮询失败（HTTP ${res.status} / code ${code}）`);
      }

      if (typeof data.get_updates_buf === "string") {
        this.updatesBuf = data.get_updates_buf;
      }
      this.status.state = "connected";
      this.status.reconnectAttempts = 0;
      this.status.lastError = undefined;
      this.status.detail = this.cfg.defaultUserId
        ? `微信 ClawBot 长轮询在线`
        : "微信 ClawBot 在线（等待微信发来首条消息）";

      for (const m of data.msgs ?? []) {
        // message_type === 2 为机器人自身回显，仅处理用户消息（type === 1 或未标注）
        if (m.message_type === 2) continue;
        const userId = String(m.from_user_id ?? "").trim();
        const text = (m.item_list ?? [])
          .filter((item) => item.type === 1 && typeof item.text_item?.text === "string")
          .map((item) => item.text_item!.text!.trim())
          .filter(Boolean)
          .join("\n")
          .trim();
        if (!userId || !text) continue;

        const ctxToken = typeof m.context_token === "string" ? m.context_token.trim() : "";
        if (ctxToken) {
          this.contextTokens.set(userId, ctxToken);
        }
        this.lastUserId = userId;
        this.status.lastInboundAt = Date.now();
        this.onInbound?.({
          channel: this.id,
          peerId: userId,
          peerKind: "direct",
          senderName: "微信好友",
          text,
          receivedAt: Date.now(),
          replyContext: { userId, contextToken: ctxToken },
        });
      }

      if (!this.stopped) {
        const nextMs = this.cfg.pollIntervalMs ?? 200;
        this.pollTimer = setTimeout(() => void this.pollLoop(), nextMs);
        this.pollTimer.unref?.();
      }
    } catch (err) {
      if (this.stopped) return;
      const isAbort = err instanceof Error && err.name === "AbortError";
      if (isAbort) {
        // 40s 长轮询自然超时，立即开始下一轮
        this.pollTimer = setTimeout(() => void this.pollLoop(), this.cfg.pollIntervalMs ?? 200);
        this.pollTimer.unref?.();
        return;
      }
      this.status.state = "error";
      this.status.lastError = err instanceof Error ? err.message : String(err);
      this.status.reconnectAttempts += 1;
      const backoff = Math.min(30_000, 1000 * 2 ** Math.min(this.status.reconnectAttempts - 1, 5));
      this.pollTimer = setTimeout(() => void this.pollLoop(), backoff);
      this.pollTimer.unref?.();
    } finally {
      clearTimeout(timeoutId);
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
      return { ok: false, error: "尚未绑定微信 ClawBot（请先在设置页点击「微信扫码绑定」）" };
    }
    const toUserId = payload.peerId
      || (typeof payload.replyContext?.userId === "string" ? payload.replyContext.userId : "")
      || this.cfg.defaultUserId
      || (payload.kind==="proactive" ? "" : this.lastUserId);
    if (!toUserId) {
      return { ok: false, error: "尚未获取目标微信用户 ID（请先在微信里给机器人发一条消息）" };
    }
    const contextToken = (typeof payload.replyContext?.contextToken === "string" && payload.replyContext.contextToken)
      || this.contextTokens.get(toUserId)
      || (toUserId===this.cfg.defaultUserId && this.cfg.lastContextToken)
      || "";
    if (!contextToken) {
      return {
        ok: false,
        error: "微信 ClawBot 发送需要会话 context_token：请先在手机微信里给机器人发一条消息建立会话，然后再发测试或聊天。",
      };
    }

    try {
      const res = await fetch(`${this.apiBase()}/ilink/bot/sendmessage`, {
        method: "POST",
        headers: buildIlinkPostHeaders(this.cfg.botToken),
        body: JSON.stringify({
          msg: {
            to_user_id: toUserId,
            from_user_id: "",
            client_id: `laramie_${randomUUID().slice(0, 16)}`,
            message_type: 2,
            message_state: 2,
            context_token: contextToken,
            item_list: [{ type: 1, text_item: { text: payload.text } }],
          },
          base_info: { channel_version: ILINK_CHANNEL_VERSION },
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const data = (await res.json().catch(() => ({}))) as { ret?: number; errcode?: number; errmsg?: string };
      const code = data.errcode ?? data.ret ?? 0;
      if (!res.ok || code !== 0) {
        return {
          ok: false,
          error: data.errmsg || `微信 ClawBot 发送失败（HTTP ${res.status} / code ${code}）`,
        };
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
