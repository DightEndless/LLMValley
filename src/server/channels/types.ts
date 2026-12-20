export const CHANNEL_IDS = ["qq", "wechat", "dingtalk", "telegram", "discord", "webhook"] as const;
export type ChannelId = (typeof CHANNEL_IDS)[number];

export interface QuietHoursConfig {
  enabled: boolean;
  /** 现实世界免打扰开始时刻，HH:MM（24 小时制） */
  start: string;
  /** 现实世界免打扰结束时刻，HH:MM（24 小时制） */
  end: string;
}

export interface ProactiveEventsConfig {
  botReplies: boolean;
  asides: boolean;
  playerMessages?: boolean;
  diary: boolean;
  sharedActivity: boolean;
  milestones: boolean;
}

export interface QqChannelConfig {
  enabled: boolean;
  appId: string;
  clientSecret: string;
  sandbox?: boolean;
  tokenUrl?: string;
  apiBase?: string;
  gatewayUrl?: string;
  defaultOpenId: string;
  defaultGroupOpenId: string;
}

export interface WechatChannelConfig {
  enabled: boolean;
  /** 微信官方 ClawBot（iLink）扫码登录后下发的 bot_token */
  botToken: string;
  /** iLink 接口地址（默认 https://ilinkai.weixin.qq.com，扫码确认后会按返回 baseurl 自动更新） */
  baseUrl?: string;
  /** 扫码确认后返回的 ilink_bot_id（如 xxx@im.bot） */
  botId: string;
  /** 扫码绑定用户的 ilink_user_id（如 xxx@im.wechat） */
  defaultUserId: string;
  /** 最近一次对话的 context_token（可选，收到消息后适配器也会自动内存缓存） */
  lastContextToken?: string;
  pollIntervalMs?: number;
}

export interface DingtalkChannelConfig {
  enabled: boolean;
  clientId: string;
  clientSecret: string;
  apiBase?: string;
  defaultWebhookUrl: string;
  defaultChatId: string;
}

export interface TelegramChannelConfig {
  enabled: boolean;
  botToken: string;
  apiBase?: string;
  allowedChatIds: string[];
  defaultChatId: string;
  pollIntervalMs?: number;
}

export interface DiscordChannelConfig {
  enabled: boolean;
  botToken: string;
  webhookUrl: string;
  apiBase?: string;
  gatewayUrl?: string;
  allowedChannelIds: string[];
  defaultChannelId: string;
}

export interface WebhookChannelConfig {
  enabled: boolean;
  outboundUrl: string;
  secret: string;
  inboundToken: string;
}

export interface ChannelsConfig {
  enabled: boolean;
  quietHours: QuietHoursConfig;
  proactiveEvents: ProactiveEventsConfig;
  /** 按居民 ID 单独开关主动推送（未设置默认 true） */
  residentEnabled: Record<string, boolean>;
  /** 按渠道指定默认绑定的居民 ID（可选，未指定则沿用会话最近居民或首位居民） */
  channelDefaultBot: Partial<Record<ChannelId, string>>;
  qq: QqChannelConfig;
  wechat: WechatChannelConfig;
  dingtalk: DingtalkChannelConfig;
  telegram: TelegramChannelConfig;
  discord: DiscordChannelConfig;
  webhook: WebhookChannelConfig;
}

export interface ChannelRuntimeStatus {
  id: ChannelId;
  label: string;
  enabled: boolean;
  state: "disabled" | "idle" | "connecting" | "connected" | "error";
  detail?: string;
  lastError?: string;
  lastInboundAt?: number;
  lastOutboundAt?: number;
  reconnectAttempts: number;
}

export interface ChannelInboundMessage {
  senderId?: string;
  callback?: string;
  channel: ChannelId;
  peerId: string;
  peerKind: "direct" | "group";
  senderName: string;
  text: string;
  receivedAt: number;
  /** 渠道私有回复上下文（如 QQ msg_id、企微 req_id、钉钉 sessionWebhook） */
  replyContext?: Record<string, unknown>;
}

export interface ChannelOutboundPayload {
  buttons?: { label: string; data: string }[];
  botId?: string;
  botName?: string;
  text: string;
  kind: "reply" | "proactive" | "test";
  peerId?: string;
  peerKind?: "direct" | "group";
  replyContext?: Record<string, unknown>;
  at?: number;
}

export interface ChannelAdapter {
  readonly id: ChannelId;
  readonly label: string;
  start(onInbound: (msg: ChannelInboundMessage) => void): Promise<void>;
  stop(): Promise<void>;
  send(payload: ChannelOutboundPayload): Promise<{ ok: boolean; error?: string }>;
  getStatus(): ChannelRuntimeStatus;
}

export const CHANNEL_LABELS: Record<ChannelId, string> = {
  qq: "QQ 官方机器人",
  wechat: "微信官方机器人（ClawBot）",
  dingtalk: "钉钉官方机器人",
  telegram: "Telegram 机器人",
  discord: "Discord 机器人",
  webhook: "通用双向 Webhook",
};

export function defaultChannelsConfig(): ChannelsConfig {
  return {
    enabled: false,
    quietHours: { enabled: true, start: "23:00", end: "08:00" },
    proactiveEvents: {
      botReplies: true,
      asides: false,
      playerMessages: false,
      diary: true,
      sharedActivity: true,
      milestones: true,
    },
    residentEnabled: {},
    channelDefaultBot: {},
    qq: {
      enabled: false,
      appId: "",
      clientSecret: "",
      sandbox: false,
      defaultOpenId: "",
      defaultGroupOpenId: "",
    },
    wechat: {
      enabled: false,
      botToken: "",
      botId: "",
      defaultUserId: "",
    },
    dingtalk: {
      enabled: false,
      clientId: "",
      clientSecret: "",
      defaultWebhookUrl: "",
      defaultChatId: "",
    },
    telegram: {
      enabled: false,
      botToken: "",
      allowedChatIds: [],
      defaultChatId: "",
    },
    discord: {
      enabled: false,
      botToken: "",
      webhookUrl: "",
      allowedChannelIds: [],
      defaultChannelId: "",
    },
    webhook: {
      enabled: false,
      outboundUrl: "",
      secret: "",
      inboundToken: "",
    },
  };
}

function cleanStr(v: unknown, max = 512): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function cleanOptionalUrl(v: unknown): string | undefined {
  const s = cleanStr(v, 512);
  return s || undefined;
}

function cleanStrList(v: unknown): string[] {
  if (Array.isArray(v)) {
    return [...new Set(v.map((x) => cleanStr(x, 128)).filter(Boolean))];
  }
  if (typeof v === "string") {
    return [...new Set(v.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean))];
  }
  return [];
}

function cleanClock(v: unknown, fallback: string): string {
  const s = cleanStr(v, 5);
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : fallback;
}

function mergeSecret(incoming: unknown, existing: string): string {
  if (typeof incoming !== "string") return existing;
  const trimmed = incoming.trim();
  if (!trimmed || trimmed.startsWith("****")) return existing;
  return trimmed;
}

export function maskSecret(value: string): string {
  if (!value) return "";
  return value.length > 8 ? `****${value.slice(-4)}` : "****";
}

export function normalizeChannelsConfig(raw: unknown, prev?: ChannelsConfig): ChannelsConfig {
  const base = prev ? structuredClone(prev) : defaultChannelsConfig();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.enabled === "boolean") base.enabled = obj.enabled;

  if (obj.quietHours && typeof obj.quietHours === "object" && !Array.isArray(obj.quietHours)) {
    const q = obj.quietHours as Record<string, unknown>;
    if (typeof q.enabled === "boolean") base.quietHours.enabled = q.enabled;
    base.quietHours.start = cleanClock(q.start, base.quietHours.start);
    base.quietHours.end = cleanClock(q.end, base.quietHours.end);
  }

  if (obj.proactiveEvents && typeof obj.proactiveEvents === "object" && !Array.isArray(obj.proactiveEvents)) {
    const pe = obj.proactiveEvents as Record<string, unknown>;
    if (typeof pe.botReplies === "boolean") base.proactiveEvents.botReplies = pe.botReplies;
    if (typeof pe.asides === "boolean") base.proactiveEvents.asides = pe.asides;
    if (typeof pe.playerMessages === "boolean") base.proactiveEvents.playerMessages = pe.playerMessages;
    if (typeof pe.diary === "boolean") base.proactiveEvents.diary = pe.diary;
    if (typeof pe.sharedActivity === "boolean") base.proactiveEvents.sharedActivity = pe.sharedActivity;
    if (typeof pe.milestones === "boolean") base.proactiveEvents.milestones = pe.milestones;
  }

  if (obj.residentEnabled && typeof obj.residentEnabled === "object" && !Array.isArray(obj.residentEnabled)) {
    const nextMap: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(obj.residentEnabled as Record<string, unknown>)) {
      if (typeof k === "string" && k.trim() && typeof v === "boolean") nextMap[k.trim()] = v;
    }
    base.residentEnabled = nextMap;
  }

  if (obj.channelDefaultBot && typeof obj.channelDefaultBot === "object" && !Array.isArray(obj.channelDefaultBot)) {
    const nextBindings: Partial<Record<ChannelId, string>> = {};
    for (const [k, v] of Object.entries(obj.channelDefaultBot as Record<string, unknown>)) {
      if (isChannelId(k) && typeof v === "string" && v.trim()) {
        nextBindings[k] = v.trim().slice(0, 64);
      }
    }
    base.channelDefaultBot = nextBindings;
  }

  if (obj.qq && typeof obj.qq === "object" && !Array.isArray(obj.qq)) {
    const q = obj.qq as Record<string, unknown>;
    base.qq = {
      enabled: typeof q.enabled === "boolean" ? q.enabled : base.qq.enabled,
      appId: q.appId !== undefined ? cleanStr(q.appId, 128) : base.qq.appId,
      clientSecret: mergeSecret(q.clientSecret, base.qq.clientSecret),
      sandbox: typeof q.sandbox === "boolean" ? q.sandbox : base.qq.sandbox,
      ...(q.tokenUrl !== undefined ? { tokenUrl: cleanOptionalUrl(q.tokenUrl) } : base.qq.tokenUrl ? { tokenUrl: base.qq.tokenUrl } : {}),
      ...(q.apiBase !== undefined ? { apiBase: cleanOptionalUrl(q.apiBase) } : base.qq.apiBase ? { apiBase: base.qq.apiBase } : {}),
      ...(q.gatewayUrl !== undefined ? { gatewayUrl: cleanOptionalUrl(q.gatewayUrl) } : base.qq.gatewayUrl ? { gatewayUrl: base.qq.gatewayUrl } : {}),
      defaultOpenId: q.defaultOpenId !== undefined ? cleanStr(q.defaultOpenId, 128) : base.qq.defaultOpenId,
      defaultGroupOpenId: q.defaultGroupOpenId !== undefined ? cleanStr(q.defaultGroupOpenId, 128) : base.qq.defaultGroupOpenId,
    };
  }

  if (obj.wechat && typeof obj.wechat === "object" && !Array.isArray(obj.wechat)) {
    const w = obj.wechat as Record<string, unknown>;
    base.wechat = {
      enabled: typeof w.enabled === "boolean" ? w.enabled : base.wechat.enabled,
      botToken: mergeSecret(w.botToken, base.wechat.botToken),
      ...(w.baseUrl !== undefined ? { baseUrl: cleanOptionalUrl(w.baseUrl) } : base.wechat.baseUrl ? { baseUrl: base.wechat.baseUrl } : {}),
      botId: w.botId !== undefined ? cleanStr(w.botId, 128) : base.wechat.botId,
      defaultUserId: w.defaultUserId !== undefined ? cleanStr(w.defaultUserId, 128) : base.wechat.defaultUserId,
      ...(w.lastContextToken !== undefined
        ? { lastContextToken: cleanOptionalUrl(w.lastContextToken) }
        : base.wechat.lastContextToken
          ? { lastContextToken: base.wechat.lastContextToken }
          : {}),
      ...(typeof w.pollIntervalMs === "number" && Number.isFinite(w.pollIntervalMs)
        ? { pollIntervalMs: Math.max(100, Math.min(30_000, Math.trunc(w.pollIntervalMs))) }
        : base.wechat.pollIntervalMs
          ? { pollIntervalMs: base.wechat.pollIntervalMs }
          : {}),
    };
  }

  if (obj.dingtalk && typeof obj.dingtalk === "object" && !Array.isArray(obj.dingtalk)) {
    const d = obj.dingtalk as Record<string, unknown>;
    base.dingtalk = {
      enabled: typeof d.enabled === "boolean" ? d.enabled : base.dingtalk.enabled,
      clientId: d.clientId !== undefined ? cleanStr(d.clientId, 128) : base.dingtalk.clientId,
      clientSecret: mergeSecret(d.clientSecret, base.dingtalk.clientSecret),
      ...(d.apiBase !== undefined ? { apiBase: cleanOptionalUrl(d.apiBase) } : base.dingtalk.apiBase ? { apiBase: base.dingtalk.apiBase } : {}),
      defaultWebhookUrl: d.defaultWebhookUrl !== undefined ? cleanStr(d.defaultWebhookUrl, 512) : base.dingtalk.defaultWebhookUrl,
      defaultChatId: d.defaultChatId !== undefined ? cleanStr(d.defaultChatId, 128) : base.dingtalk.defaultChatId,
    };
  }

  if (obj.telegram && typeof obj.telegram === "object" && !Array.isArray(obj.telegram)) {
    const t = obj.telegram as Record<string, unknown>;
    base.telegram = {
      enabled: typeof t.enabled === "boolean" ? t.enabled : base.telegram.enabled,
      botToken: mergeSecret(t.botToken, base.telegram.botToken),
      ...(t.apiBase !== undefined ? { apiBase: cleanOptionalUrl(t.apiBase) } : base.telegram.apiBase ? { apiBase: base.telegram.apiBase } : {}),
      allowedChatIds: t.allowedChatIds !== undefined ? cleanStrList(t.allowedChatIds) : base.telegram.allowedChatIds,
      defaultChatId: t.defaultChatId !== undefined ? cleanStr(t.defaultChatId, 128) : base.telegram.defaultChatId,
      ...(typeof t.pollIntervalMs === "number" && Number.isFinite(t.pollIntervalMs)
        ? { pollIntervalMs: Math.max(100, Math.min(30_000, Math.trunc(t.pollIntervalMs))) }
        : base.telegram.pollIntervalMs
          ? { pollIntervalMs: base.telegram.pollIntervalMs }
          : {}),
    };
  }

  if (obj.discord && typeof obj.discord === "object" && !Array.isArray(obj.discord)) {
    const d = obj.discord as Record<string, unknown>;
    base.discord = {
      enabled: typeof d.enabled === "boolean" ? d.enabled : base.discord.enabled,
      botToken: mergeSecret(d.botToken, base.discord.botToken),
      webhookUrl: d.webhookUrl !== undefined ? cleanStr(d.webhookUrl, 512) : base.discord.webhookUrl,
      ...(d.apiBase !== undefined ? { apiBase: cleanOptionalUrl(d.apiBase) } : base.discord.apiBase ? { apiBase: base.discord.apiBase } : {}),
      ...(d.gatewayUrl !== undefined ? { gatewayUrl: cleanOptionalUrl(d.gatewayUrl) } : base.discord.gatewayUrl ? { gatewayUrl: base.discord.gatewayUrl } : {}),
      allowedChannelIds: d.allowedChannelIds !== undefined ? cleanStrList(d.allowedChannelIds) : base.discord.allowedChannelIds,
      defaultChannelId: d.defaultChannelId !== undefined ? cleanStr(d.defaultChannelId, 128) : base.discord.defaultChannelId,
    };
  }

  if (obj.webhook && typeof obj.webhook === "object" && !Array.isArray(obj.webhook)) {
    const w = obj.webhook as Record<string, unknown>;
    base.webhook = {
      enabled: typeof w.enabled === "boolean" ? w.enabled : base.webhook.enabled,
      outboundUrl: w.outboundUrl !== undefined ? cleanStr(w.outboundUrl, 512) : base.webhook.outboundUrl,
      secret: mergeSecret(w.secret, base.webhook.secret),
      inboundToken: mergeSecret(w.inboundToken, base.webhook.inboundToken),
    };
  }

  return base;
}

export interface PublicChannelsConfig {
  enabled: boolean;
  quietHours: QuietHoursConfig;
  proactiveEvents: ProactiveEventsConfig;
  residentEnabled: Record<string, boolean>;
  channelDefaultBot: Partial<Record<ChannelId, string>>;
  qq: Omit<QqChannelConfig, "clientSecret"> & { clientSecretMasked: string; hasClientSecret: boolean };
  wechat: Omit<WechatChannelConfig, "botToken" | "lastContextToken"> & { botTokenMasked: string; hasBotToken: boolean };
  dingtalk: Omit<DingtalkChannelConfig, "clientSecret"> & { clientSecretMasked: string; hasClientSecret: boolean };
  telegram: Omit<TelegramChannelConfig, "botToken"> & { botTokenMasked: string; hasBotToken: boolean };
  discord: Omit<DiscordChannelConfig, "botToken"> & { botTokenMasked: string; hasBotToken: boolean };
  webhook: Omit<WebhookChannelConfig, "secret" | "inboundToken"> & {
    secretMasked: string;
    hasSecret: boolean;
    inboundTokenMasked: string;
    hasInboundToken: boolean;
  };
}

export function sanitizeChannelsConfig(cfg: ChannelsConfig): PublicChannelsConfig {
  const { clientSecret: qqSecret, ...qqRest } = cfg.qq;
  const { botToken: wxToken, lastContextToken: _wxCtx, ...wxRest } = cfg.wechat;
  const { clientSecret: dtSecret, ...dtRest } = cfg.dingtalk;
  const { botToken: tgToken, ...tgRest } = cfg.telegram;
  const { botToken: dcToken, ...dcRest } = cfg.discord;
  const { secret: whSecret, inboundToken: whToken, ...whRest } = cfg.webhook;

  return {
    enabled: cfg.enabled,
    quietHours: { ...cfg.quietHours },
    proactiveEvents: { ...cfg.proactiveEvents },
    residentEnabled: { ...cfg.residentEnabled },
    channelDefaultBot: { ...cfg.channelDefaultBot },
    qq: { ...qqRest, clientSecretMasked: maskSecret(qqSecret), hasClientSecret: Boolean(qqSecret) },
    wechat: { ...wxRest, botTokenMasked: maskSecret(wxToken), hasBotToken: Boolean(wxToken) },
    dingtalk: { ...dtRest, clientSecretMasked: maskSecret(dtSecret), hasClientSecret: Boolean(dtSecret) },
    telegram: { ...tgRest, botTokenMasked: maskSecret(tgToken), hasBotToken: Boolean(tgToken) },
    discord: { ...dcRest, botTokenMasked: maskSecret(dcToken), hasBotToken: Boolean(dcToken) },
    webhook: {
      ...whRest,
      secretMasked: maskSecret(whSecret),
      hasSecret: Boolean(whSecret),
      inboundTokenMasked: maskSecret(whToken),
      hasInboundToken: Boolean(whToken),
    },
  };
}

export function isChannelId(v: unknown): v is ChannelId {
  return typeof v === "string" && (CHANNEL_IDS as readonly string[]).includes(v);
}
