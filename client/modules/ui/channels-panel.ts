import type {
  ChannelId,
  ChannelRuntimeStatus,
  PublicChannelsConfig,
} from "../../../src/server/channels/types.ts";
import type { PairedChannelPeer } from "../../../src/server/channels/bridge.ts";

export interface ChannelsSnapshot {
  ok?: boolean;
  error?: string;
  config: PublicChannelsConfig;
  statuses: Record<ChannelId, ChannelRuntimeStatus>;
  proactiveTodayCount: number;
  recentPeers?: PairedChannelPeer[];
  residents: Array<{ id: string; name: string }>;
}

export interface WechatQrResponse {
  ok: boolean;
  qrcode?: string;
  qrcodeUrl?: string;
  qrcodeSvgDataUrl?: string;
  error?: string;
}

export interface WechatQrStatusResponse {
  ok: boolean;
  status?: "wait" | "scanned" | "confirmed" | "expired";
  error?: string;
  config?: PublicChannelsConfig;
  statuses?: Record<ChannelId, ChannelRuntimeStatus>;
  proactiveTodayCount?: number;
  recentPeers?: PairedChannelPeer[];
  residents?: Array<{ id: string; name: string }>;
}

export interface QqQrStatusResponse {
  ok: boolean;
  phase?: "idle" | "starting" | "waiting" | "confirmed" | "failed";
  url?: string;
  qrSvgDataUrl?: string;
  appId?: string;
  userOpenid?: string;
  error?: string;
  config?: PublicChannelsConfig;
  statuses?: Record<ChannelId, ChannelRuntimeStatus>;
  proactiveTodayCount?: number;
  recentPeers?: PairedChannelPeer[];
  residents?: Array<{ id: string; name: string }>;
}

export interface ChannelsPanelOptions {
  host: HTMLElement;
  fetchChannels: () => Promise<ChannelsSnapshot>;
  saveChannels: (payload: Record<string, unknown>) => Promise<ChannelsSnapshot>;
  testChannel: (channel: ChannelId, text?: string) => Promise<{ ok?: boolean; error?: string }>;
  requestWechatQr: (baseUrl?: string) => Promise<WechatQrResponse>;
  pollWechatQrStatus: (qrcode: string, baseUrl?: string) => Promise<WechatQrStatusResponse>;
  startQqQr: () => Promise<QqQrStatusResponse>;
  pollQqQrStatus: () => Promise<QqQrStatusResponse>;
  cancelQqQr: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export interface ChannelsPanelHandle {
  refresh: () => Promise<void>;
}

const STYLE_ID = "lv-channels-panel-style";

const PLATFORM_META: ReadonlyArray<{ id: ChannelId; icon: string; shortName: string; tag: string }> = [
  { id: "wechat", icon: "💬", shortName: "微信", tag: "扫码" },
  { id: "qq", icon: "🐧", shortName: "QQ", tag: "扫码" },
  { id: "dingtalk", icon: "📌", shortName: "钉钉", tag: "Stream" },
  { id: "telegram", icon: "✈️", shortName: "Telegram", tag: "Token" },
  { id: "discord", icon: "🎮", shortName: "Discord", tag: "Bot" },
  { id: "webhook", icon: "🔗", shortName: "Webhook", tag: "通用" },
];

function ensureStyles(): void {
  const existing = document.getElementById(STYLE_ID);
  const css = `
    .lv-ch-root { display: flex; flex-direction: column; gap: 11px; font-size: 12.5px; color: var(--text-main); }
    .lv-ch-topbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border: 1px solid var(--border-warm); background: var(--surface-chip); border-radius: 6px; }
    .lv-ch-master { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; font-size: 13.5px; cursor: pointer; }
    .lv-ch-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .lv-ch-picker { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
    @media (max-width: 720px) { .lv-ch-picker { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    .lv-ch-pill { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; padding: 8px 9px; border: 1px solid var(--border-warm); background: var(--surface-chip); color: var(--text-main); border-radius: 6px; cursor: pointer; text-align: left; transition: border-color .15s, background .15s; }
    .lv-ch-pill:hover { border-color: var(--accent-gold); }
    .lv-ch-pill.active { border-color: var(--accent-gold); background: rgba(198, 146, 52, 0.16); box-shadow: inset 0 0 0 1px rgba(198, 146, 52, 0.45); }
    .lv-ch-pill-top { display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 4px; font-weight: 700; font-size: 12.5px; }
    .lv-ch-pill-sub { font-size: 11px; color: var(--text-sub); display: flex; align-items: center; gap: 5px; }
    .lv-ch-dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; background: #9c8f7d; flex-shrink: 0; }
    .lv-ch-dot.st-connected { background: #4e9a45; }
    .lv-ch-dot.st-connecting { background: #d49b35; }
    .lv-ch-dot.st-error { background: #c85440; }
    .lv-ch-stage { border: 1px solid var(--border-warm); background: var(--surface-chip); border-radius: 6px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
    .lv-ch-stage-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 8px; border-bottom: 1px dashed rgba(154, 118, 72, 0.35); }
    .lv-ch-badge { font-size: 11px; padding: 2px 8px; font-weight: 600; border: 1px solid var(--border-warm); border-radius: 99px; white-space: nowrap; }
    .lv-ch-badge.st-connected { background: rgba(78, 140, 63, 0.18); color: var(--accent-leaf); border-color: rgba(78, 140, 63, 0.45); }
    .lv-ch-badge.st-error { background: rgba(196, 83, 62, 0.16); color: var(--accent-coral); border-color: rgba(196, 83, 62, 0.45); }
    .lv-ch-badge.st-connecting { background: rgba(198, 146, 52, 0.18); color: var(--accent-gold); }
    .lv-ch-steps { margin: 0; padding: 8px 12px 8px 26px; background: rgba(154, 118, 72, 0.08); border-radius: 6px; font-size: 12px; color: var(--text-sub); line-height: 1.65; }
    .lv-ch-steps strong { color: var(--text-main); }
    .lv-ch-qrbox { display: flex; flex-wrap: wrap; align-items: center; gap: 14px; padding: 12px; border: 1px dashed var(--accent-gold); border-radius: 8px; background: rgba(255, 252, 244, 0.65); }
    body.theme-dark-scene .lv-ch-qrbox { background: rgba(24, 18, 13, 0.65); }
    .lv-ch-qrbox img { width: 148px; height: 148px; border: 1px solid #d5c8b0; background: #fff; border-radius: 4px; flex-shrink: 0; image-rendering: pixelated; }
    .lv-ch-qrinfo { display: flex; flex-direction: column; gap: 7px; flex: 1; min-width: 190px; font-size: 12px; color: var(--text-sub); }
    .lv-ch-qrinfo strong { font-size: 13px; color: var(--text-main); }
    .lv-ch-qrinfo a { color: var(--accent-gold); word-break: break-all; }
    .lv-ch-hero-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .lv-ch-bound-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 99px; background: rgba(78, 140, 63, 0.14); border: 1px solid rgba(78, 140, 63, 0.35); font-size: 12px; }
    .lv-ch-field-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    @media (max-width: 640px) { .lv-ch-field-row { grid-template-columns: 1fr; } }
    .lv-ch-field { display: flex; flex-direction: column; gap: 3px; }
    .lv-ch-field label { font-size: 11.5px; color: var(--text-sub); }
    .lv-ch-field input[type="text"], .lv-ch-field input[type="password"], .lv-ch-field input[type="number"], .lv-ch-field input[type="time"], .lv-ch-field select {
      padding: 6px 8px; border: 1px solid var(--border-warm); border-radius: 4px; background: rgba(255, 252, 244, 0.88); color: #2e1d10; font-size: 12px; width: 100%; box-sizing: border-box;
    }
    body.theme-dark-scene .lv-ch-field input[type="text"],
    body.theme-dark-scene .lv-ch-field input[type="password"],
    body.theme-dark-scene .lv-ch-field input[type="number"],
    body.theme-dark-scene .lv-ch-field input[type="time"],
    body.theme-dark-scene .lv-ch-field select {
      background: rgba(24, 18, 13, 0.88); color: #f3e6ce; border-color: #6b5239;
    }
    .lv-ch-adv { border-top: 1px dashed rgba(154, 118, 72, 0.3); padding-top: 8px; }
    .lv-ch-adv summary { cursor: pointer; font-size: 12px; color: var(--text-sub); user-select: none; }
    .lv-ch-adv-body { display: flex; flex-direction: column; gap: 8px; padding-top: 8px; }
    .lv-ch-peers { display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; border: 1px solid rgba(154, 118, 72, 0.25); border-radius: 6px; background: rgba(154, 118, 72, 0.06); }
    .lv-ch-peer-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; }
    .lv-ch-box { border: 1px solid var(--border-warm); background: var(--surface-chip); border-radius: 6px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
    .lv-ch-box summary { cursor: pointer; font-weight: 700; font-size: 12.5px; user-select: none; }
    .lv-ch-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
    .lv-ch-check { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
    .lv-ch-inline-input { width: 88px !important; padding: 4px 6px; border: 1px solid var(--border-warm); border-radius: 4px; background: rgba(255, 252, 244, 0.88); color: #2e1d10; font-size: 12px; }
    body.theme-dark-scene .lv-ch-inline-input { background: rgba(24, 18, 13, 0.88); color: #f3e6ce; border-color: #6b5239; }
    .lv-ch-hint { font-size: 11.5px; color: var(--text-sub); line-height: 1.45; }
    .lv-ch-err { font-size: 11.5px; color: var(--accent-coral); }
  `;
  if (existing) {
    existing.textContent = css;
    return;
  }
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function statusMeta(st?: ChannelRuntimeStatus): { cls: string; text: string } {
  if (!st || st.state === "disabled") return { cls: "st-disabled", text: "未开启" };
  if (st.state === "connected") return { cls: "st-connected", text: st.detail || "在线" };
  if (st.state === "connecting") return { cls: "st-connecting", text: "连接中…" };
  if (st.state === "error") return { cls: "st-error", text: "需检查" };
  return { cls: "st-idle", text: st.detail || "待机" };
}

function secretPlaceholder(has: boolean, masked: string, emptyHint: string): string {
  return has ? `已保存（${masked}，留空保持不变）` : emptyHint;
}

export function createChannelsPanel(opts: ChannelsPanelOptions): ChannelsPanelHandle {
  ensureStyles();
  let latest: ChannelsSnapshot | null = null;
  let activePlatform: ChannelId = "wechat";
  let pickedInitialPlatform = false;
  let busy = false;

  let wxQr: { qrcode: string; svgDataUrl: string; baseUrl?: string; statusText: string } | null = null;
  let wxPollTimer: number | null = null;

  let qqQr: { url?: string; svgDataUrl?: string; statusText: string } | null = null;
  let qqPollTimer: number | null = null;

  const stopWxPolling = (): void => {
    if (wxPollTimer !== null) {
      window.clearTimeout(wxPollTimer);
      wxPollTimer = null;
    }
  };
  const stopQqPolling = (): void => {
    if (qqPollTimer !== null) {
      window.clearTimeout(qqPollTimer);
      qqPollTimer = null;
    }
  };

  const renderResidentSelect = (snap: ChannelsSnapshot, channel: ChannelId): string => {
    const cur = snap.config.channelDefaultBot?.[channel] ?? "";
    const optsHtml = [
      `<option value="">自动（多人同住时首次聊天选择）</option>`,
      ...snap.residents.map(
        (r) => `<option value="${escapeHtml(r.id)}"${cur === r.id ? " selected" : ""}>默认直达：${escapeHtml(r.name)}（${escapeHtml(r.id)}）</option>`,
      ),
    ].join("");
    return `
      <div class="lv-ch-field">
        <label for="ch-default-bot">此平台默认对话居民</label>
        <select id="ch-default-bot">${optsHtml}</select>
      </div>
    `;
  };

  const renderPairedPeers = (snap: ChannelsSnapshot, channel: ChannelId): string => {
    const peers = (snap.recentPeers ?? []).filter((p) => p.channel === channel);
    if (peers.length === 0) return "";
    const items = peers
      .map((p) => {
        const kindLabel = p.peerKind === "group" ? "群聊" : "私聊";
        const shortId = p.peerId.length > 16 ? `${p.peerId.slice(0, 8)}…${p.peerId.slice(-4)}` : p.peerId;
        return `
          <div class="lv-ch-peer-item">
            <span><strong>${escapeHtml(p.senderName)}</strong>（${kindLabel} · <code>${escapeHtml(shortId)}</code>）</span>
            <button type="button" class="hud-btn" data-ch-set-peer="${escapeHtml(p.peerId)}" data-ch-peer-kind="${p.peerKind}">设为推送目标</button>
          </div>
        `;
      })
      .join("");
    return `
      <div class="lv-ch-peers">
        <div class="lv-ch-hint"><strong>已互动过的聊天对象</strong>（点右侧按钮即可设为默认推送目标，不用手抄 ID）</div>
        ${items}
      </div>
    `;
  };

  const renderActiveStage = (snap: ChannelsSnapshot): string => {
    const c = snap.config;
    const st = snap.statuses[activePlatform];
    const sm = statusMeta(st);
    const errHtml = st?.lastError ? `<div class="lv-ch-err">提示：${escapeHtml(st.lastError)}</div>` : "";
    const resSel = renderResidentSelect(snap, activePlatform);
    const peersHtml = renderPairedPeers(snap, activePlatform);

    if (activePlatform === "wechat") {
      const bound = c.wechat.hasBotToken;
      return `
        <section class="lv-ch-stage">
          <div class="lv-ch-stage-head">
            <label class="lv-ch-check"><strong><input type="checkbox" id="ch-cur-enabled"${c.wechat.enabled ? " checked" : ""} /> 微信官方机器人（ClawBot 扫码直连）</strong></label>
            <span class="lv-ch-badge ${sm.cls}">${escapeHtml(sm.text)}</span>
          </div>
          <ol class="lv-ch-steps">
            <li>在手机微信打开 <strong>我 → 设置 → 插件 → ClawBot</strong> 确认已启用。</li>
            <li>点下方 <strong>「📱 微信扫码绑定」</strong>，用手机微信扫一扫确认，凭据会自动保存并立即上线。</li>
            <li>绑定后在微信里先给机器人发一句「你好」，之后就能随时双向聊天并接收小镇动态。</li>
          </ol>
          ${errHtml}
          <div class="lv-ch-hero-bar">
            <button type="button" class="hud-btn primary-submit" id="ch-wx-qr-btn">📱 ${bound ? "重新微信扫码绑定" : "微信扫码绑定"}</button>
            ${bound ? `<span class="lv-ch-bound-chip">✔ 已绑定${c.wechat.defaultUserId ? ` · ${escapeHtml(c.wechat.defaultUserId)}` : ""}</span>` : ""}
            <button type="button" class="hud-btn" data-ch-test="wechat">发送测试消息</button>
            <button type="button" class="hud-btn" id="ch-btn-save-cur">保存设置</button>
          </div>
          ${wxQr
            ? `<div class="lv-ch-qrbox">
                 <img src="${escapeHtml(wxQr.svgDataUrl)}" alt="微信 ClawBot 扫码绑定二维码" />
                 <div class="lv-ch-qrinfo">
                   <strong id="ch-wx-qr-status">${escapeHtml(wxQr.statusText)}</strong>
                   <span>打开手机微信「扫一扫」，在手机上点击确认即可自动完成绑定。</span>
                   <div><button type="button" class="hud-btn" id="ch-wx-qr-cancel">取消扫码</button></div>
                 </div>
               </div>`
            : ""}
          ${resSel}
          ${peersHtml}
          <details class="lv-ch-adv">
            <summary>高级 / 手动配置（正常扫码无需填写）</summary>
            <div class="lv-ch-adv-body">
              <div class="lv-ch-field"><label>Bot Token</label><input type="password" id="ch-wx-token" value="" placeholder="${escapeHtml(secretPlaceholder(c.wechat.hasBotToken, c.wechat.botTokenMasked, "扫码后会自动填入"))}" /></div>
              <div class="lv-ch-field-row">
                <div class="lv-ch-field"><label>微信用户 ID（ilink_user_id）</label><input type="text" id="ch-wx-userid" value="${escapeHtml(c.wechat.defaultUserId)}" placeholder="扫码后自动记录" /></div>
                <div class="lv-ch-field"><label>接口地址 Base URL</label><input type="text" id="ch-wx-baseurl" value="${escapeHtml(c.wechat.baseUrl ?? "")}" placeholder="默认 https://ilinkai.weixin.qq.com" /></div>
              </div>
            </div>
          </details>
        </section>
      `;
    }

    if (activePlatform === "qq") {
      const bound = Boolean(c.qq.appId && c.qq.hasClientSecret);
      return `
        <section class="lv-ch-stage">
          <div class="lv-ch-stage-head">
            <label class="lv-ch-check"><strong><input type="checkbox" id="ch-cur-enabled"${c.qq.enabled ? " checked" : ""} /> QQ 官方机器人（扫码直连）</strong></label>
            <span class="lv-ch-badge ${sm.cls}">${escapeHtml(sm.text)}</span>
          </div>
          <ol class="lv-ch-steps">
            <li>点下方 <strong>「📱 QQ 扫码绑定」</strong>，使用腾讯官方通道生成二维码。</li>
            <li>打开手机 QQ 扫一扫确认授权，系统会自动获取 <strong>AppID、密钥与你的单聊 OpenID</strong> 并立即上线，全程不用手动复制。</li>
          </ol>
          ${errHtml}
          <div class="lv-ch-hero-bar">
            <button type="button" class="hud-btn primary-submit" id="ch-qq-qr-btn">📱 ${bound ? "重新 QQ 扫码绑定" : "QQ 扫码绑定"}</button>
            ${bound ? `<span class="lv-ch-bound-chip">✔ 已绑定 · AppID ${escapeHtml(c.qq.appId)}</span>` : ""}
            <button type="button" class="hud-btn" data-ch-test="qq">发送测试消息</button>
            <button type="button" class="hud-btn" id="ch-btn-save-cur">保存设置</button>
          </div>
          ${qqQr
            ? `<div class="lv-ch-qrbox">
                 ${qqQr.svgDataUrl ? `<img src="${escapeHtml(qqQr.svgDataUrl)}" alt="QQ 机器人扫码绑定二维码" />` : ""}
                 <div class="lv-ch-qrinfo">
                   <strong id="ch-qq-qr-status">${escapeHtml(qqQr.statusText)}</strong>
                   <span>用手机 QQ 扫一扫即可完成机器人绑定（二维码过期时会自动刷新）。</span>
                   ${qqQr.url ? `<span>若二维码无法扫描，可<a href="${escapeHtml(qqQr.url)}" target="_blank" rel="noopener">点此在浏览器打开授权页</a></span>` : ""}
                   <div><button type="button" class="hud-btn" id="ch-qq-qr-cancel">取消扫码</button></div>
                 </div>
               </div>`
            : ""}
          ${resSel}
          ${peersHtml}
          <details class="lv-ch-adv">
            <summary>高级 / 手动填入 QQ 开放平台 AppID 与密钥</summary>
            <div class="lv-ch-adv-body">
              <div class="lv-ch-field-row">
                <div class="lv-ch-field"><label>AppID</label><input type="text" id="ch-qq-appid" value="${escapeHtml(c.qq.appId)}" placeholder="扫码后自动填入，或手动填写" /></div>
                <div class="lv-ch-field"><label>ClientSecret（AppSecret）</label><input type="password" id="ch-qq-secret" value="" placeholder="${escapeHtml(secretPlaceholder(c.qq.hasClientSecret, c.qq.clientSecretMasked, "扫码后自动填入"))}" /></div>
              </div>
              <div class="lv-ch-field-row">
                <div class="lv-ch-field"><label>默认单聊 OpenID（主动推送目标）</label><input type="text" id="ch-qq-openid" value="${escapeHtml(c.qq.defaultOpenId)}" placeholder="扫码或发消息后自动记录" /></div>
                <div class="lv-ch-field"><label>默认群 OpenID（可选）</label><input type="text" id="ch-qq-group" value="${escapeHtml(c.qq.defaultGroupOpenId)}" placeholder="可选" /></div>
              </div>
              <label class="lv-ch-check"><input type="checkbox" id="ch-qq-sandbox"${c.qq.sandbox ? " checked" : ""} />使用 QQ 沙箱测试环境</label>
            </div>
          </details>
        </section>
      `;
    }

    if (activePlatform === "dingtalk") {
      return `
        <section class="lv-ch-stage">
          <div class="lv-ch-stage-head">
            <label class="lv-ch-check"><strong><input type="checkbox" id="ch-cur-enabled"${c.dingtalk.enabled ? " checked" : ""} /> 钉钉官方机器人（Stream 免公网 IP）</strong></label>
            <span class="lv-ch-badge ${sm.cls}">${escapeHtml(sm.text)}</span>
          </div>
          <ol class="lv-ch-steps">
            <li>在钉钉开放平台自建应用 → 添加机器人 → 消息接收模式选 <strong>Stream 模式</strong>。</li>
            <li>填入下方 <strong>Client ID</strong> 和 <strong>Client Secret</strong> 并点「保存并连接」即可双向对话。</li>
          </ol>
          ${errHtml}
          <div class="lv-ch-field-row">
            <div class="lv-ch-field"><label>Client ID（AppKey）</label><input type="text" id="ch-dt-id" value="${escapeHtml(c.dingtalk.clientId)}" placeholder="填写钉钉应用 Client ID" /></div>
            <div class="lv-ch-field"><label>Client Secret（AppSecret）</label><input type="password" id="ch-dt-secret" value="" placeholder="${escapeHtml(secretPlaceholder(c.dingtalk.hasClientSecret, c.dingtalk.clientSecretMasked, "填写 Client Secret"))}" /></div>
          </div>
          ${resSel}
          <div class="lv-ch-hero-bar">
            <button type="button" class="hud-btn primary-submit" id="ch-btn-save-cur">保存并连接</button>
            <button type="button" class="hud-btn" data-ch-test="dingtalk">发送测试消息</button>
          </div>
          ${peersHtml}
          <details class="lv-ch-adv">
            <summary>高级选项（主动推送默认群 Webhook）</summary>
            <div class="lv-ch-adv-body">
              <div class="lv-ch-field"><label>默认群机器人 Webhook URL（可选）</label><input type="text" id="ch-dt-webhook" value="${escapeHtml(c.dingtalk.defaultWebhookUrl)}" placeholder="https://oapi.dingtalk.com/robot/send?access_token=..." /></div>
            </div>
          </details>
        </section>
      `;
    }

    if (activePlatform === "telegram") {
      return `
        <section class="lv-ch-stage">
          <div class="lv-ch-stage-head">
            <label class="lv-ch-check"><strong><input type="checkbox" id="ch-cur-enabled"${c.telegram.enabled ? " checked" : ""} /> Telegram 官方机器人</strong></label>
            <span class="lv-ch-badge ${sm.cls}">${escapeHtml(sm.text)}</span>
          </div>
          <ol class="lv-ch-steps">
            <li>在 Telegram 找 <strong>@BotFather</strong> 发送 <code>/newbot</code> 拿到 Bot Token。</li>
            <li>粘贴 Token 点「保存并连接」，然后在 Telegram 给你的机器人发条消息即可开始聊天。</li>
          </ol>
          ${errHtml}
          <div class="lv-ch-field"><label>Bot Token</label><input type="password" id="ch-tg-token" value="" placeholder="${escapeHtml(secretPlaceholder(c.telegram.hasBotToken, c.telegram.botTokenMasked, "例如 123456:ABC-DEF..."))}" /></div>
          ${resSel}
          <div class="lv-ch-hero-bar">
            <button type="button" class="hud-btn primary-submit" id="ch-btn-save-cur">保存并连接</button>
            <button type="button" class="hud-btn" data-ch-test="telegram">发送测试消息</button>
          </div>
          ${peersHtml}
          <details class="lv-ch-adv">
            <summary>高级选项（默认推送 Chat ID 与安全白名单）</summary>
            <div class="lv-ch-adv-body">
              <div class="lv-ch-field-row">
                <div class="lv-ch-field"><label>默认推送 Chat ID</label><input type="text" id="ch-tg-chatid" value="${escapeHtml(c.telegram.defaultChatId)}" placeholder="发消息后可在上方点一键设为推送目标" /></div>
                <div class="lv-ch-field"><label>允许的 Chat ID 白名单（逗号分隔）</label><input type="text" id="ch-tg-allowed" value="${escapeHtml(c.telegram.allowedChatIds.join(", "))}" placeholder="留空不限，填入可防止陌生人消耗额度" /></div>
              </div>
            </div>
          </details>
        </section>
      `;
    }

    if (activePlatform === "discord") {
      return `
        <section class="lv-ch-stage">
          <div class="lv-ch-stage-head">
            <label class="lv-ch-check"><strong><input type="checkbox" id="ch-cur-enabled"${c.discord.enabled ? " checked" : ""} /> Discord 官方机器人</strong></label>
            <span class="lv-ch-badge ${sm.cls}">${escapeHtml(sm.text)}</span>
          </div>
          <ol class="lv-ch-steps">
            <li>双向聊天：在 Discord Developer Portal 开启 <strong>Message Content Intent</strong>，粘贴 Bot Token 即可。</li>
            <li>仅收推送：也可以不填 Token，只在高级选项里填一个频道 Webhook URL。</li>
          </ol>
          ${errHtml}
          <div class="lv-ch-field"><label>Bot Token（双向聊天）</label><input type="password" id="ch-dc-token" value="" placeholder="${escapeHtml(secretPlaceholder(c.discord.hasBotToken, c.discord.botTokenMasked, "填写 Discord Bot Token"))}" /></div>
          ${resSel}
          <div class="lv-ch-hero-bar">
            <button type="button" class="hud-btn primary-submit" id="ch-btn-save-cur">保存并连接</button>
            <button type="button" class="hud-btn" data-ch-test="discord">发送测试消息</button>
          </div>
          ${peersHtml}
          <details class="lv-ch-adv">
            <summary>高级选项（默认频道 ID / 纯推送 Webhook URL）</summary>
            <div class="lv-ch-adv-body">
              <div class="lv-ch-field-row">
                <div class="lv-ch-field"><label>默认频道 ID</label><input type="text" id="ch-dc-channel" value="${escapeHtml(c.discord.defaultChannelId)}" placeholder="数字 Channel ID" /></div>
                <div class="lv-ch-field"><label>Webhook URL（纯推送可选）</label><input type="text" id="ch-dc-webhook" value="${escapeHtml(c.discord.webhookUrl)}" placeholder="https://discord.com/api/webhooks/..." /></div>
              </div>
            </div>
          </details>
        </section>
      `;
    }

    return `
      <section class="lv-ch-stage">
        <div class="lv-ch-stage-head">
          <label class="lv-ch-check"><strong><input type="checkbox" id="ch-cur-enabled"${c.webhook.enabled ? " checked" : ""} /> 通用双向 Webhook</strong></label>
          <span class="lv-ch-badge ${sm.cls}">${escapeHtml(sm.text)}</span>
        </div>
        <ol class="lv-ch-steps">
          <li>出站推送：填写你的 Bark / Server酱 / 自动化脚本地址即可接收小镇消息。</li>
          <li>入站回复：外部脚本 POST 本服务 <code>/api/channels/webhook/inbound</code>（JSON 传 <code>{"text":"..."}</code>）即可发信给居民。</li>
        </ol>
        ${errHtml}
        <div class="lv-ch-field"><label>出站推送 URL</label><input type="text" id="ch-wh-out" value="${escapeHtml(c.webhook.outboundUrl)}" placeholder="https://example.com/hook" /></div>
        ${resSel}
        <div class="lv-ch-hero-bar">
          <button type="button" class="hud-btn primary-submit" id="ch-btn-save-cur">保存并启用</button>
          <button type="button" class="hud-btn" data-ch-test="webhook">发送测试消息</button>
        </div>
        <details class="lv-ch-adv">
          <summary>高级安全选项（签名密钥与入站 Token）</summary>
          <div class="lv-ch-adv-body">
            <div class="lv-ch-field-row">
              <div class="lv-ch-field"><label>出站签名密钥 Secret（HMAC-SHA256）</label><input type="password" id="ch-wh-secret" value="" placeholder="${escapeHtml(secretPlaceholder(c.webhook.hasSecret, c.webhook.secretMasked, "可选密钥"))}" /></div>
              <div class="lv-ch-field"><label>入站校验 Token</label><input type="password" id="ch-wh-intoken" value="" placeholder="${escapeHtml(secretPlaceholder(c.webhook.hasInboundToken, c.webhook.inboundTokenMasked, "可选入站令牌"))}" /></div>
            </div>
          </div>
        </details>
      </section>
    `;
  };

  const render = (snap: ChannelsSnapshot): void => {
    const c = snap.config;
    const s = snap.statuses;

    const pillsHtml = PLATFORM_META.map((p) => {
      const st = s[p.id];
      const sm = statusMeta(st);
      return `
        <button type="button" class="lv-ch-pill${activePlatform === p.id ? " active" : ""}" data-ch-pick="${p.id}">
          <span class="lv-ch-pill-top"><span>${p.icon} ${p.shortName}</span><span class="lv-ch-dot ${sm.cls}"></span></span>
          <span class="lv-ch-pill-sub">${st?.enabled ? escapeHtml(sm.text) : p.tag}</span>
        </button>
      `;
    }).join("");

    const resHtml = snap.residents.length
      ? snap.residents
          .map((r) => {
            const checked = c.residentEnabled[r.id] !== false;
            return `<label class="lv-ch-check"><input type="checkbox" data-ch-resident="${escapeHtml(r.id)}"${checked ? " checked" : ""} />${escapeHtml(r.name)}</label>`;
          })
          .join("")
      : `<span class="lv-ch-hint">进入存档后可按居民独立开关主动推送</span>`;

    const example = escapeHtml(snap.residents[0]?.name || "居民名");
    const guideOpen = opts.host.querySelector("#ch-guide[open]");
    opts.host.innerHTML = `
      <div class="lv-ch-root">
        <div class="lv-ch-topbar">
          <label class="lv-ch-master">
            <input type="checkbox" id="ch-master-enabled"${c.enabled ? " checked" : ""} />
            开启手机社交软件连接
          </label>
          <div class="lv-ch-actions">
            <button type="button" class="hud-btn" id="ch-btn-refresh">刷新状态</button>
          </div>
        </div>

        <div class="lv-ch-picker">${pillsHtml}</div>

        <details id="ch-guide" class="lv-ch-box" ${guideOpen ? "open" : ""}>
          <summary>聊天指南 · ${snap.residents.length === 1 ? "直接给" + example + "发消息" : "先发「联系人」"}</summary>
          <div style="line-height:1.8;overflow-wrap:anywhere;margin-top:6px">
            ${snap.residents.length === 1 ? "这里只有" + example + "，直接打个招呼就好。" :
              "发送「联系人」，五分钟内回复编号。<br>切换联系人：「切换 " + example + "」<br>只发这一句：「@" + example + " 今天过得怎么样？」<br>给所有人留言：「@大家 晚上见！」"}
            <br>「近况」看山谷动态 · 「帮助」查当前联系人
          </div>
        </details>

        ${renderActiveStage(snap)}

        <details class="lv-ch-box">
          <summary>防打扰时段、主动推送偏好与分居民开关（当前免打扰：${c.quietHours.enabled ? `${escapeHtml(c.quietHours.start)}–${escapeHtml(c.quietHours.end)}` : "已关闭"}）</summary>
          <div class="lv-ch-row" style="margin-top:8px;">
            <label class="lv-ch-check"><input type="checkbox" id="ch-quiet-enabled"${c.quietHours.enabled ? " checked" : ""} />开启现实免打扰</label>
            <span class="lv-ch-check">从 <input type="time" id="ch-quiet-start" class="lv-ch-inline-input" value="${escapeHtml(c.quietHours.start)}" /> 到 <input type="time" id="ch-quiet-end" class="lv-ch-inline-input" value="${escapeHtml(c.quietHours.end)}" /></span>
          </div>
          <div class="lv-ch-row">
            <label class="lv-ch-check"><input type="checkbox" id="ch-ev-replies"${c.proactiveEvents.botReplies ? " checked" : ""} />居民来信与回复</label>
            <label class="lv-ch-check"><input type="checkbox" id="ch-ev-player"${c.proactiveEvents.playerMessages ? " checked" : ""} />我在游戏里发给居民的话（所有启用的渠道）</label>
            <label class="lv-ch-check"><input type="checkbox" id="ch-ev-asides"${c.proactiveEvents.asides ? " checked" : ""} />居民心声</label>
            <label class="lv-ch-check"><input type="checkbox" id="ch-ev-diary"${c.proactiveEvents.diary ? " checked" : ""} />晚间日记摘要</label>
            <label class="lv-ch-check"><input type="checkbox" id="ch-ev-shared"${c.proactiveEvents.sharedActivity ? " checked" : ""} />共同活动完成</label>
            <label class="lv-ch-check"><input type="checkbox" id="ch-ev-milestones"${c.proactiveEvents.milestones ? " checked" : ""} />重要里程碑</label>
          </div>
          <div class="lv-ch-row">${resHtml}</div>
          <div><button type="button" class="hud-btn" id="ch-btn-save-policy">保存推送策略</button></div>
        </details>

      </div>
    `;

    bindEvents();
  };

  const val = (id: string): string => (opts.host.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)?.value ?? "").trim();
  const checked = (id: string): boolean => Boolean(opts.host.querySelector<HTMLInputElement>(`#${id}`)?.checked);

  const collectPolicyPatch = (): Record<string, unknown> => {
    const residentEnabled: Record<string, boolean> = { ...(latest?.config.residentEnabled ?? {}) };
    opts.host.querySelectorAll<HTMLInputElement>("[data-ch-resident]").forEach((el) => {
      const id = el.dataset.chResident;
      if (id) residentEnabled[id] = el.checked;
    });
    return {
      enabled: checked("ch-master-enabled"),
      quietHours: {
        enabled: checked("ch-quiet-enabled"),
        start: val("ch-quiet-start") || "23:00",
        end: val("ch-quiet-end") || "08:00",
      },
      proactiveEvents: {
        botReplies: checked("ch-ev-replies"),
        playerMessages: checked("ch-ev-player"),
        asides: checked("ch-ev-asides"),
        diary: checked("ch-ev-diary"),
        sharedActivity: checked("ch-ev-shared"),
        milestones: checked("ch-ev-milestones"),
      },
      residentEnabled,
    };
  };

  const collectCurrentChannelPatch = (forceEnable = false): Record<string, unknown> => {
    const curEnabled = forceEnable || checked("ch-cur-enabled");
    const channelDefaultBot: Record<string, string> = { ...(latest?.config.channelDefaultBot ?? {}) };
    const pickedBot = val("ch-default-bot");
    if (pickedBot) channelDefaultBot[activePlatform] = pickedBot;
    else delete channelDefaultBot[activePlatform];

    const base: Record<string, unknown> = {
      ...collectPolicyPatch(),
      ...(curEnabled ? { enabled: true } : {}),
      channelDefaultBot,
    };

    if (activePlatform === "wechat") {
      base.wechat = {
        enabled: curEnabled,
        botToken: val("ch-wx-token"),
        defaultUserId: val("ch-wx-userid"),
        baseUrl: val("ch-wx-baseurl"),
      };
    } else if (activePlatform === "qq") {
      base.qq = {
        enabled: curEnabled,
        appId: val("ch-qq-appid"),
        clientSecret: val("ch-qq-secret"),
        sandbox: checked("ch-qq-sandbox"),
        defaultOpenId: val("ch-qq-openid"),
        defaultGroupOpenId: val("ch-qq-group"),
      };
    } else if (activePlatform === "dingtalk") {
      base.dingtalk = {
        enabled: curEnabled,
        clientId: val("ch-dt-id"),
        clientSecret: val("ch-dt-secret"),
        defaultWebhookUrl: val("ch-dt-webhook"),
      };
    } else if (activePlatform === "telegram") {
      base.telegram = {
        enabled: curEnabled,
        botToken: val("ch-tg-token"),
        defaultChatId: val("ch-tg-chatid"),
        allowedChatIds: val("ch-tg-allowed"),
      };
    } else if (activePlatform === "discord") {
      base.discord = {
        enabled: curEnabled,
        botToken: val("ch-dc-token"),
        defaultChannelId: val("ch-dc-channel"),
        webhookUrl: val("ch-dc-webhook"),
      };
    } else {
      base.webhook = {
        enabled: curEnabled,
        outboundUrl: val("ch-wh-out"),
        secret: val("ch-wh-secret"),
        inboundToken: val("ch-wh-intoken"),
      };
    }
    return base;
  };

  const saveAndApply = async (patch: Record<string, unknown>, okToast: string): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      const res = await opts.saveChannels(patch);
      if (res.ok === false) {
        opts.onNotify(`保存失败：${res.error ?? "未知错误"}`);
        return;
      }
      latest = res;
      render(res);
      opts.onNotify(okToast);
    } catch (err) {
      opts.onNotify(`保存失败：${String(err)}`);
    } finally {
      busy = false;
    }
  };

  const bindEvents = (): void => {
    opts.host.querySelectorAll<HTMLButtonElement>("[data-ch-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.chPick as ChannelId | undefined;
        if (!next || next === activePlatform) return;
        activePlatform = next;
        if (latest) render(latest);
      });
    });

    opts.host.querySelector("#ch-master-enabled")?.addEventListener("change", () => {
      void saveAndApply(collectPolicyPatch(), checked("ch-master-enabled") ? "已开启手机社交软件连接" : "已暂停手机社交软件连接");
    });

    opts.host.querySelector("#ch-btn-refresh")?.addEventListener("click", () => void refresh());
    opts.host.querySelector("#ch-btn-save-policy")?.addEventListener("click", () => {
      void saveAndApply(collectPolicyPatch(), "推送策略与免打扰设置已保存");
    });
    opts.host.querySelector("#ch-btn-save-cur")?.addEventListener("click", () => {
      const enableNow = activePlatform !== "wechat" && activePlatform !== "qq";
      void saveAndApply(collectCurrentChannelPatch(enableNow && !checked("ch-cur-enabled") ? true : false), "配置已保存并热生效");
    });

    opts.host.querySelectorAll<HTMLButtonElement>("[data-ch-set-peer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const peerId = btn.dataset.chSetPeer ?? "";
        const peerKind = btn.dataset.chPeerKind === "group" ? "group" : "direct";
        if (!peerId) return;
        const patch: Record<string, unknown> = {};
        if (activePlatform === "qq") {
          patch.qq = peerKind === "group" ? { defaultGroupOpenId: peerId } : { defaultOpenId: peerId };
        } else if (activePlatform === "wechat") {
          patch.wechat = { defaultUserId: peerId };
        } else if (activePlatform === "telegram") {
          patch.telegram = { defaultChatId: peerId };
        } else if (activePlatform === "discord") {
          patch.discord = { defaultChannelId: peerId };
        } else if (activePlatform === "dingtalk") {
          patch.dingtalk = { defaultChatId: peerId };
        }
        void saveAndApply(patch, "已设为该平台默认主动推送对象");
      });
    });

    // 微信 ClawBot 扫码绑定
    opts.host.querySelector("#ch-wx-qr-cancel")?.addEventListener("click", () => {
      stopWxPolling();
      wxQr = null;
      if (latest) render(latest);
    });
    opts.host.querySelector("#ch-wx-qr-btn")?.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      stopWxPolling();
      const customBase = val("ch-wx-baseurl") || undefined;
      try {
        const qr = await opts.requestWechatQr(customBase);
        if (!qr.ok || !qr.qrcode || !qr.qrcodeSvgDataUrl) {
          opts.onNotify(`获取微信二维码失败：${qr.error ?? "请检查网络是否能访问 ilinkai.weixin.qq.com"}`);
          return;
        }
        wxQr = {
          qrcode: qr.qrcode,
          svgDataUrl: qr.qrcodeSvgDataUrl,
          baseUrl: customBase,
          statusText: "等待手机微信扫码…",
        };
        if (latest) render(latest);

        const scheduleWxPoll = (code: string, base?: string) => {
          wxPollTimer = window.setTimeout(async () => {
            if (!wxQr || wxQr.qrcode !== code || !opts.host.isConnected || opts.host.offsetParent === null) {
              stopWxPolling();
              return;
            }
            try {
              const st = await opts.pollWechatQrStatus(code, base);
              if (!wxQr || wxQr.qrcode !== code) return;
              if (!st.ok) {
                wxQr.statusText = `状态查询异常：${st.error ?? "重试中…"}`;
                const el = opts.host.querySelector("#ch-wx-qr-status");
                if (el) el.textContent = wxQr.statusText;
                scheduleWxPoll(code, base);
                return;
              }
              if (st.status === "confirmed" && st.config && st.statuses) {
                stopWxPolling();
                wxQr = null;
                latest = {
                  ok: true,
                  config: st.config,
                  statuses: st.statuses,
                  proactiveTodayCount: st.proactiveTodayCount ?? 0,
                  recentPeers: st.recentPeers,
                  residents: st.residents ?? latest?.residents ?? [],
                };
                render(latest);
                opts.onNotify("微信已绑定。请先在微信里发送「联系人」建立推送会话。");
                return;
              }
              if (st.status === "expired") {
                stopWxPolling();
                wxQr.statusText = "二维码已过期，请重新点击「微信扫码绑定」";
                const el = opts.host.querySelector("#ch-wx-qr-status");
                if (el) el.textContent = wxQr.statusText;
                return;
              }
              wxQr.statusText = st.status === "scanned" ? "已扫码，请在手机微信上点「确认」…" : "等待手机微信扫码…";
              const el = opts.host.querySelector("#ch-wx-qr-status");
              if (el) el.textContent = wxQr.statusText;
              scheduleWxPoll(code, base);
            } catch {
              scheduleWxPoll(code, base);
            }
          }, 2000);
        };
        scheduleWxPoll(qr.qrcode, customBase);
      } catch (err) {
        opts.onNotify(`获取微信二维码失败：${String(err)}`);
      } finally {
        busy = false;
      }
    });

    // QQ 官方机器人扫码绑定
    opts.host.querySelector("#ch-qq-qr-cancel")?.addEventListener("click", () => {
      stopQqPolling();
      qqQr = null;
      void opts.cancelQqQr().catch(() => undefined);
      if (latest) render(latest);
    });
    opts.host.querySelector("#ch-qq-qr-btn")?.addEventListener("click", async () => {
      if (busy) return;
      busy = true;
      stopQqPolling();
      try {
        const res = await opts.startQqQr();
        if (!res.ok) {
          opts.onNotify(`获取 QQ 二维码失败：${res.error ?? "请检查网络后重试"}`);
          return;
        }
        if (res.phase === "confirmed" && res.config && res.statuses) {
          qqQr = null;
          latest = {
            ok: true,
            config: res.config,
            statuses: res.statuses,
            proactiveTodayCount: res.proactiveTodayCount ?? 0,
            recentPeers: res.recentPeers,
            residents: res.residents ?? latest?.residents ?? [],
          };
          render(latest);
          opts.onNotify("QQ 已绑定。给机器人发送「联系人」即可查看居民。");
          return;
        }
        qqQr = {
          url: res.url,
          svgDataUrl: res.qrSvgDataUrl,
          statusText: "等待手机 QQ 扫码确认…",
        };
        if (latest) render(latest);

        const scheduleQqPoll = () => {
          qqPollTimer = window.setTimeout(async () => {
            if (!qqQr || !opts.host.isConnected || opts.host.offsetParent === null) {
              stopQqPolling();
              return;
            }
            try {
              const st = await opts.pollQqQrStatus();
              if (!qqQr) return;
              if (st.phase === "confirmed" && st.config && st.statuses) {
                stopQqPolling();
                qqQr = null;
                latest = {
                  ok: true,
                  config: st.config,
                  statuses: st.statuses,
                  proactiveTodayCount: st.proactiveTodayCount ?? 0,
                  recentPeers: st.recentPeers,
                  residents: st.residents ?? latest?.residents ?? [],
                };
                render(latest);
                opts.onNotify("QQ 已绑定。给机器人发送「联系人」即可查看居民。");
                return;
              }
              if (st.phase === "failed") {
                stopQqPolling();
                qqQr.statusText = `绑定失败：${st.error ?? "请重新点击扫码"}`;
                const el = opts.host.querySelector("#ch-qq-qr-status");
                if (el) el.textContent = qqQr.statusText;
                return;
              }
              if (st.qrSvgDataUrl && st.qrSvgDataUrl !== qqQr.svgDataUrl) {
                qqQr.svgDataUrl = st.qrSvgDataUrl;
                qqQr.url = st.url;
                qqQr.statusText = "二维码已自动刷新，请用手机 QQ 扫码…";
                if (latest) render(latest);
              } else if (st.error) {
                qqQr.statusText = st.error;
                const el = opts.host.querySelector("#ch-qq-qr-status");
                if (el) el.textContent = qqQr.statusText;
              }
              scheduleQqPoll();
            } catch {
              scheduleQqPoll();
            }
          }, 2000);
        };
        scheduleQqPoll();
      } catch (err) {
        opts.onNotify(`获取 QQ 二维码失败：${String(err)}`);
      } finally {
        busy = false;
      }
    });

    opts.host.querySelectorAll<HTMLButtonElement>("[data-ch-test]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const channel = btn.dataset.chTest as ChannelId | undefined;
        if (!channel || busy) return;
        busy = true;
        btn.disabled = true;
        try {
          const res = await opts.testChannel(channel);
          opts.onNotify(res.ok ? "测试消息已发出，请查看手机端！" : `测试发送失败：${res.error ?? "请先完成绑定并保存"}`);
          await refresh();
        } catch (err) {
          opts.onNotify(`测试发送失败：${String(err)}`);
        } finally {
          busy = false;
          btn.disabled = false;
        }
      });
    });
  };

  const refresh = async (): Promise<void> => {
    try {
      const snap = await opts.fetchChannels();
      if (snap.ok === false) {
        opts.host.innerHTML = `<div class="lv-ch-err">读取社交桥接配置失败：${escapeHtml(snap.error ?? "")}</div>`;
        return;
      }
      latest = snap;
      if (!pickedInitialPlatform) {
        pickedInitialPlatform = true;
        const firstActive = PLATFORM_META.find((p) => snap.statuses[p.id]?.enabled)?.id;
        activePlatform = firstActive ?? "wechat";
      }
      render(snap);
    } catch (err) {
      opts.host.innerHTML = `<div class="lv-ch-err">读取社交桥接配置失败：${escapeHtml(String(err))}</div>`;
    }
  };

  return { refresh };
}
