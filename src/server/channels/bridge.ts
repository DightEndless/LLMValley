import type { Bot, DiaryEntry, GameEvent, UserChatMessage } from "../../types.ts";
import { cleanChatText } from "../../core/comm.ts";
import { formatClock } from "../../core/time.ts";
import type { GameWorld } from "../../core/world.ts";
import { DingtalkStreamAdapter } from "./adapters/dingtalk.ts";
import { DiscordOfficialAdapter } from "./adapters/discord.ts";
import { QqOfficialAdapter } from "./adapters/qq.ts";
import { TelegramPollingAdapter } from "./adapters/telegram.ts";
import { GenericWebhookAdapter, verifyWebhookInboundAuth } from "./adapters/webhook.ts";
import { WechatClawBotAdapter } from "./adapters/wechat.ts";
import { parseResidentRoute, ProactiveRateLimiter } from "./routing.ts";
import {
  CHANNEL_IDS,
  CHANNEL_LABELS,
  defaultChannelsConfig,
  normalizeChannelsConfig,
  sanitizeChannelsConfig,
  type ChannelAdapter,
  type ChannelId,
  type ChannelInboundMessage,
  type ChannelRuntimeStatus,
  type ChannelsConfig,
  type PublicChannelsConfig,
} from "./types.ts";

interface PendingReplyTarget {
  channel: ChannelId;
  peerId: string;
  peerKind: "direct" | "group";
  replyContext?: Record<string, unknown>;
  botId: string;
}

export interface ChannelBridgeHost {
  getWorld: () => GameWorld | null;
  isRunning: () => boolean;
  onTimelineDirty: () => void;
  now?: () => Date;
}

export interface PairedChannelPeer {
  channel: ChannelId;
  peerId: string;
  peerKind: "direct" | "group";
  senderName: string;
  lastSeenAt: number;
}


const SEASON_CN: Record<string, string> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  winter: "冬",
};

const WEATHER_CN: Record<string, string> = {
  sunny: "晴",
  cloudy: "多云",
  rain: "雨",
  storm: "暴风雨",
  snow: "雪",
};

export class ChannelBridge {
  private config: ChannelsConfig;
  private host: ChannelBridgeHost;
  private adapters = new Map<ChannelId, ChannelAdapter>();
  private webhookAdapter: GenericWebhookAdapter | null = null;
  private limiter = new ProactiveRateLimiter();
  /** 记录每个外部会话最近对话的居民，便于多居民续聊不每次都写 @居民名 */
  private peerLastBot = new Map<string, string>();
  /** 记录已配对互动过的外部聊天对象，供前端一键设为推送目标，免手抄 OpenID / Chat ID */
  private pairedPeers = new Map<string, PairedChannelPeer>();
  /** 记录刚收到外部消息的居民，确保其 reply_user 立即回传对应渠道 */
  private pendingReplies = new Map<string, PendingReplyTarget>();

  constructor(initialConfig: ChannelsConfig | undefined, host: ChannelBridgeHost) {
    this.config = normalizeChannelsConfig(initialConfig, defaultChannelsConfig());
    this.host = host;
    this.rebuildAdapters();
  }

  private now(): Date {
    return this.host.now ? this.host.now() : new Date();
  }

  private rebuildAdapters(): void {
    const wh = new GenericWebhookAdapter(this.config.webhook);
    this.webhookAdapter = wh;
    this.adapters = new Map<ChannelId, ChannelAdapter>([
      ["qq", new QqOfficialAdapter(this.config.qq)],
      ["wechat", new WechatClawBotAdapter(this.config.wechat)],
      ["dingtalk", new DingtalkStreamAdapter(this.config.dingtalk)],
      ["telegram", new TelegramPollingAdapter(this.config.telegram)],
      ["discord", new DiscordOfficialAdapter(this.config.discord)],
      ["webhook", wh],
    ]);
  }

  async start(): Promise<void> {
    if (!this.config.enabled) return;
    await Promise.all(
      CHANNEL_IDS.map((id) =>
        this.adapters.get(id)!.start((msg) => this.handleInbound(msg)).catch(() => undefined),
      ),
    );
  }

  async stop(): Promise<void> {
    await Promise.all(
      [...this.adapters.values()].map((adapter) => adapter.stop().catch(() => undefined)),
    );
  }

  async reconfigure(next: ChannelsConfig): Promise<void> {
    await this.stop();
    const old=this.config.wechat;
    this.config = normalizeChannelsConfig(next, defaultChannelsConfig());
    const wx=this.config.wechat;
    if(wx.botToken===old.botToken && wx.defaultUserId===old.defaultUserId && wx.baseUrl===old.baseUrl)
      wx.lastContextToken=old.lastContextToken ?? wx.lastContextToken;
    else delete wx.lastContextToken;
    this.rebuildAdapters();
    if (this.config.enabled) {
      await this.start();
    }
  }

  getConfig(): ChannelsConfig {
    return structuredClone(this.config);
  }

  getPublicState(): {
    config: PublicChannelsConfig;
    statuses: Record<ChannelId, ChannelRuntimeStatus>;
    proactiveTodayCount: number;
    recentPeers: PairedChannelPeer[];
  } {
    const statuses = Object.fromEntries(
      CHANNEL_IDS.map((id) => {
        const st = this.adapters.get(id)!.getStatus();
        if (!this.config.enabled && st.enabled) {
          return [id, { ...st, state: "idle" as const, detail: "总开关已关闭" }];
        }
        return [id, st];
      }),
    ) as Record<ChannelId, ChannelRuntimeStatus>;
    const recentPeers = [...this.pairedPeers.values()]
      .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
      .slice(0, 20);
    return {
      config: sanitizeChannelsConfig(this.config),
      statuses,
      proactiveTodayCount: this.limiter.getTodayCount(this.now()),
      recentPeers,
    };
  }

  private menus = new Map<string, { ids: string[]; until: number }>();
  private currentWorld?: GameWorld;
  private epoch = "";

  private bindWorld(world: GameWorld) {
    if (world === this.currentWorld) return;
    this.currentWorld = world;
    this.epoch = crypto.randomUUID().slice(0, 12);
    this.pairedPeers.clear();
    this.peerLastBot.clear();
    this.menus.clear();
    this.pendingReplies.clear();
  }

  private button(label: string, action: string) {
    return { label, data: "lv:" + this.epoch + ":" + action };
  }

  private replySystem(msg: ChannelInboundMessage, text: string, buttons?: {label:string; data:string}[]): void {
    const adapter = this.adapters.get(msg.channel);
    if (!adapter || !this.isChannelEnabled(msg.channel)) return;
    void adapter.send({
      botName: "拉拉米山谷",
      buttons,
      text,
      kind: "reply",
      peerId: msg.peerId,
      peerKind: msg.peerKind,
      replyContext: msg.replyContext,
    }).catch(() => undefined);
  }

  private handleSlashCommand(
    world: GameWorld,
    msg: ChannelInboundMessage,
    peerKey: string,
    intro = "",
  ): boolean {
    const trimmed = msg.text.trim();
    const residents = [...world.bots.values()];
    const activeId = this.peerLastBot.get(peerKey) || this.config.channelDefaultBot[msg.channel] || (residents.length === 1 ? residents[0]?.id : "");
    const menu = this.menus.get(peerKey);
    this.menus.delete(peerKey);
    const index = menu && /^\d+$/.test(trimmed) ? Number(trimmed) - 1 : undefined;
    if (index !== undefined && menu && (menu.until < Date.now() || !menu.ids[index] || !world.bots.has(menu.ids[index]!))) {
      this.replySystem(msg, "编号无效或已过期，请发送「联系人」重新选择。");
      return true;
    }

    const example = residents[0]!.name;
    if (/^(\/(help|菜单)|帮助|菜单)$/i.test(trimmed)) {
      this.replySystem(
        msg,
        [
          "【拉拉米山谷 · 快捷指令】",
          "当前：" + (world.bots.get(activeId ?? "")?.name ?? "未选择"),
          "近况：查看时间、天气和居民动态",
          ...(residents.length === 1 ? ["直接发消息就能和" + example + "聊天。"] : [
            "联系人：查看居民，回复编号选择",
            "切换 " + example + "：之后直接和这位居民聊天",
            "@" + example + " 早安：只发这一次",
            "@大家 晚上见：给全体留言",
          ]),
        ].join("\n"),
      );
      return true;
    }

    if (/^(\/(list|居民|start)|联系人|通讯录)$/i.test(trimmed)) {
      if (residents.length === 1) {
        this.replySystem(msg, intro + "当前联系人：" + example + "。直接发消息就好。\n发送「近况」查看动态，发送「帮助」查看用法。");
        return true;
      }
      this.menus.set(peerKey, { ids: residents.map(b => b.id), until: Date.now() + 300000 });
      const lines = residents.map((b, i) => {
        const mark = b.id === activeId ? "（当前对话）" : "";
        const act = b.asleep ? "休息中" : (b.currentAction?.desc || "自由活动中");
        return (i + 1) + ". " + b.name + "（" + b.id + "）" + mark + "：" + act;
      });
      this.replySystem(msg, intro + "【山谷通讯录】\n" + lines.join("\n") +
        "\n五分钟内回复编号切换。临时联系发「@" + example + " 早安」，全体留言发「@大家 晚上见」。\n发送「帮助」查看更多用法。",
        [...residents.slice(0, 8).map(b => this.button("联系" + b.name, b.id)),
          this.button("给大家留言", "!all"), this.button("刷新近况", "!list")]);
      return true;
    }

    if (/^(\/(status|状态)|近况|状态)$/i.test(trimmed)) {
      const season = SEASON_CN[world.season] ?? world.season;
      const weather = WEATHER_CN[world.weather.type] ?? world.weather.type;
      const lines = residents.map((b) => {
        const state = b.asleep ? "熟睡中" : (b.currentAction?.desc || "空闲");
        return `• ${b.name}（${b.position.map}）：${state} · 体力 ${Math.round(b.energy)} · ${b.wallet}G`;
      });
      this.replySystem(
        msg,
        `【拉拉米山谷 · 第 ${world.day} 天（${season} · ${weather} ${world.weather.temp}°C · ${formatClock(world.time)}）】\n${lines.join("\n")}`,
      );
      return true;
    }

    const switchOnly = /^(?:\/to|切换)\s+(\S+)$/i.exec(index === undefined ? trimmed : "/to " + menu!.ids[index]);
    if (switchOnly) {
      const key = switchOnly[1]!.trim().toLowerCase();
      const target = residents.find((b) => b.id.toLowerCase() === key || b.name.toLowerCase() === key);
      if (!target) {
        this.replySystem(msg, `没找到居民「${switchOnly[1]}」。当前居民：${residents.map((b) => b.name).join("、")}`);
      } else {
        this.peerLastBot.set(peerKey, target.id);
        this.replySystem(msg, `已切换当前对话对象为「${target.name}」，接下来直接发消息即可与 TA 聊天。`);
      }
      return true;
    }

    return false;
  }

  handleInbound(msg: ChannelInboundMessage): { ok: boolean; botId?: string; command?: boolean; error?: string } {
    if(msg.channel==="wechat" && msg.peerId===this.config.wechat.defaultUserId &&
      typeof msg.replyContext?.contextToken==="string" && msg.replyContext.contextToken)
      this.config.wechat.lastContextToken=msg.replyContext.contextToken;
    if (!this.config.enabled) return { ok: false, error: "社交软件桥接总开关未开启" };
    const world = this.host.getWorld();
    if (!world || world.bots.size === 0) return { ok: false, error: "小镇尚未开始运行或没有居民" };

    this.bindWorld(world);
    const peerKey = JSON.stringify([msg.channel, msg.peerId, msg.senderId ?? ""]);
    if (msg.callback !== undefined) {
      const prefix = "lv:" + this.epoch + ":";
      const action = msg.callback.slice(prefix.length);
      if (!msg.callback.startsWith(prefix) || action === "!list" || (!world.bots.has(action) && action !== "!all")) {
        msg = { ...msg, text: "/list" };
      } else if (action === "!all") {
        this.replySystem(msg, "发送「@大家 留言内容」即可。当前联系人不变。");
        return { ok: true, command: true };
      } else msg = { ...msg, text: "/to " + action };
    }
    const welcome = this.pairedPeers.has(peerKey) ? "" : "已连接拉拉米山谷。\n";
    this.pairedPeers.set(peerKey, {
      channel: msg.channel,
      peerId: msg.peerId,
      peerKind: msg.peerKind,
      senderName: msg.senderName.slice(0, 40) || CHANNEL_LABELS[msg.channel],
      lastSeenAt: msg.receivedAt || Date.now(),
    });

    if (this.handleSlashCommand(world, msg, peerKey, welcome)) {
      return { ok: true, command: true };
    }

    const residents = [...world.bots.values()].map((b) => ({ id: b.id, name: b.name }));
    const preferredBotId = this.peerLastBot.get(peerKey) || this.config.channelDefaultBot[msg.channel];
    const all = /^@大家[\s:：,，]+([\s\S]+)$/u.exec(msg.text.trim());
    const routed = parseResidentRoute(all?.[1] ?? msg.text, residents, preferredBotId);
    if (!routed) return { ok: false, error: "无法路由到目标居民" };
    if (!all && /^(?:@|\/to\b)/i.test(msg.text.trim()) &&
        !residents.some(b => [b.name,b.id].some(n => n.toLowerCase() === /^(?:@|\/to\s+)([^\s:：,，]+)[\s:：,，]+.+/is.exec(msg.text.trim())?.[1]?.toLowerCase()))) {
      this.replySystem(msg, "未送达。请发送「联系人」查看姓名，再用「@名字 内容」点名。");
      return { ok: true, command: true };
    }
    if (!all && !routed.explicit && !world.bots.has(preferredBotId ?? "")) {
      this.handleSlashCommand(world, { ...msg, text: "/list" }, peerKey,
        welcome + "还没选联系人，刚才的话没有发出。选好后请重发。\n");
      return { ok: true, command: true };
    }

    const cleaned = cleanChatText(all ? "【给大家的留言】" + all[1] : routed.text, 500);
    if (!cleaned) return { ok: false, error: "消息正文须为 1–500 字" };

    if (!all && /^\/to\s/i.test(msg.text.trim())) this.peerLastBot.set(peerKey, routed.botId);
    for (const recipient of all ? residents : [routed]) {
    const id = "botId" in recipient ? recipient.botId : recipient.id;

    const targetBot = world.bots.get(id);
    if (!targetBot) return { ok: false, error: `找不到居民「${routed.botId}」` };

    const incoming = world.deliverUserMessage(targetBot.id, {
      text: cleaned,
      sender: msg.senderName.slice(0, 40) || CHANNEL_LABELS[msg.channel],
      source: msg.channel,
    });
    const retained = new Set(world.userChats.map(m => m.id));
    for (const key of this.pendingReplies.keys()) if (!retained.has(key)) this.pendingReplies.delete(key);
    this.pendingReplies.set(incoming.id, {
      botId: id, channel: msg.channel, peerId: msg.peerId,
      peerKind: msg.peerKind, replyContext: msg.replyContext,
    });
    this.host.onTimelineDirty();

    const shouldBackgroundChat =
      ((!world.activeAgentBots.has(targetBot.id) && !world.thinkingBots.has(targetBot.id)) ||
        world.residentSocial.wait(targetBot.id) !== undefined) &&
      (!this.host.isRunning() || world.hasPendingActions(targetBot.id) || targetBot.asleep);
    if (!all && shouldBackgroundChat) {
      world.startBackgroundChat(targetBot.id, () => this.host.onTimelineDirty());
    }
    }
    if (all) {
      this.replySystem(msg, "已给" + residents.map(b => b.name).join("、") + "留言。");
      return { ok: true };
    }
    return { ok: true, botId: routed.botId };
  }

  handleWebhookInboundRequest(
    headers: Record<string, string | string[] | undefined>,
    rawBody: string,
    parsed: Record<string, unknown>,
  ): { status: number; body: Record<string, unknown> } {
    if (!this.config.enabled || !this.config.webhook.enabled) {
      return { status: 403, body: { ok: false, error: "通用 Webhook 通道未开启" } };
    }
    if (!verifyWebhookInboundAuth(this.config.webhook, headers, rawBody)) {
      return { status: 401, body: { ok: false, error: "Webhook 鉴权或签名校验失败" } };
    }
    const rawText = typeof parsed.text === "string" ? parsed.text.trim() : "";
    if (!rawText) {
      return { status: 400, body: { ok: false, error: "消息正文 text 不能为空" } };
    }
    const botHint = typeof parsed.botId === "string" && parsed.botId.trim()
      ? `/to ${parsed.botId.trim()} ${rawText}`
      : rawText;
    const senderName = typeof parsed.sender === "string" && parsed.sender.trim() ? parsed.sender.trim() : "Webhook用户";
    const peerId = typeof parsed.peerId === "string" && parsed.peerId.trim() ? parsed.peerId.trim() : "webhook_default";

    this.webhookAdapter?.acceptInbound({
      peerId,
      peerKind: parsed.peerKind === "group" ? "group" : "direct",
      senderName,
      text: botHint,
    });
    return { status: 202, body: { ok: true } };
  }

  /** Bot 调用 reply_user 后触发：有外部来信则直回原渠道，否则按主动推送策略广播 */
  async onBotReply(world: GameWorld, msg: UserChatMessage): Promise<void> {
    if (world !== this.host.getWorld()) return;
    this.bindWorld(world);
    if (!this.config.enabled || msg.role !== "bot") return;
    const bot = world.bots.get(msg.botId);
    const botName = bot?.name ?? msg.sender;
    const formatted = world.bots.size > 1 ? `【${botName}】${msg.text}` : msg.text;

    const pending = msg.replyToId && this.pendingReplies.get(msg.replyToId);
    if (msg.replyToId && pending && pending.botId === msg.botId) {
      this.pendingReplies.delete(msg.replyToId);
      const adapter = this.adapters.get(pending.channel);
      if (adapter && this.isChannelEnabled(pending.channel)) {
        await adapter.send({
          botId: msg.botId,
          botName,
          text: formatted,
          buttons: world.bots.size > 1 ? [this.button("回复" + botName, msg.botId)] : undefined,
          kind: "reply",
          peerId: pending.peerId,
          peerKind: pending.peerKind,
          replyContext: pending.replyContext,
          at: msg.at,
        });
        return;
      }
    }

    if (msg.replyToId && world.userChats.find(m => m.id === msg.replyToId)?.source !== "web") return;
    if (!this.config.proactiveEvents.botReplies) return;
    await this.broadcastProactive(msg.botId, botName, `【${botName}来信】${msg.text}`, msg.at);
  }

  async onPlayerMessage(world: GameWorld, msg: UserChatMessage): Promise<void> {
    if (world!==this.host.getWorld() || msg.role!=="user" || msg.source!=="web" ||
        !this.config.enabled || !this.config.proactiveEvents.playerMessages) return;
    const bot=world.bots.get(msg.botId);
    if(bot) await this.broadcastProactive(bot.id,bot.name,`【我 → ${bot.name}】${msg.text}`,msg.at);
  }

  async onAside(world: GameWorld, msg: UserChatMessage): Promise<void> {
    if (world !== this.host.getWorld() || msg.role !== "aside" || !this.config.enabled || !this.config.proactiveEvents.asides) return;
    await this.broadcastProactive(msg.botId, msg.sender, `【${msg.sender} · 心声】${msg.text}`, msg.at);
  }

  /** 重要世界事件（里程碑 / 共同活动完成）可选主动推送 */
  async onWorldEvent(world: GameWorld, ev: GameEvent): Promise<void> {
    if (!this.config.enabled) return;
    const isSharedDone = ev.type === "shared_activity_completed" || ev.type === "shared_activity";
    const isMilestone = ev.category === "milestone";
    if (isSharedDone && !this.config.proactiveEvents.sharedActivity) return;
    if (!isSharedDone && (!isMilestone || !this.config.proactiveEvents.milestones)) return;

    const bot = ev.botId
      ? world.bots.get(ev.botId)
      : ev.bot
        ? [...world.bots.values()].find((b) => b.name === ev.bot)
        : undefined;
    const title = isSharedDone ? "小镇动态" : "山谷里程碑";
    await this.broadcastProactive(bot?.id, bot?.name, `【${title}】${ev.text}`, ev.at);
  }

  /** 晚间日记写完后可选主动推送 */
  async onDiaryWritten(_world: GameWorld, bot: Bot, diary: DiaryEntry): Promise<void> {
    if (!this.config.enabled || !this.config.proactiveEvents.diary) return;
    const excerpt = diary.text.length > 260 ? `${diary.text.slice(0, 257)}…` : diary.text;
    await this.broadcastProactive(bot.id, bot.name, `【${bot.name} · 第 ${diary.day} 天日记】\n${excerpt}`);
  }

  private async broadcastProactive(
    botId: string | undefined,
    botName: string | undefined,
    text: string,
    at?: number,
  ): Promise<{ sent: number; reason?: string }> {
    const targets = CHANNEL_IDS.filter((id) => this.isChannelEnabled(id));
    if (targets.length === 0) return { sent: 0, reason: "no_enabled_channels" };

    const gate = this.limiter.checkAndConsume(this.config, botId, this.now());
    if (!gate.allowed) return { sent: 0, reason: gate.reason };

    let sent = 0;
    await Promise.all(
      targets.map(async (id) => {
        const res = await this.adapters.get(id)!.send({
          botId,
          botName,
          text,
          kind: "proactive",
          buttons: botId && this.currentWorld?.bots.has(botId) ? [this.button("回复" + botName, botId)] : undefined,
          at,
        });
        if (res.ok) sent += 1;
      }),
    );
    return { sent };
  }

  async sendTestMessage(channelId: ChannelId, customText?: string): Promise<{ ok: boolean; error?: string }> {
    const adapter = this.adapters.get(channelId);
    if (!adapter) return { ok: false, error: `未知通道「${channelId}」` };
    const text = (customText && customText.trim())
      || `【拉拉米山谷】这是一条来自 ${CHANNEL_LABELS[channelId]} 桥接的测试消息，连接正常！`;
    return adapter.send({
      text,
      kind: "test",
      botName: "拉拉米山谷",
    });
  }

  private isChannelEnabled(id: ChannelId): boolean {
    return this.config.enabled && this.config[id].enabled;
  }
}
