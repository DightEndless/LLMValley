import type { Appearance } from "../character/skeleton.ts";
import type { ResidentRelationshipPreset } from "../../../src/types.ts";
import { serializeRelationshipPresets, type RelationshipDraft } from "./relationship-setup.ts";
import { starterAppearance, type TitleOutfit } from "./title-appearance.ts";

export const SEASONS = { spring: "春", summer: "夏", autumn: "秋", winter: "冬" } as const;
export const ECONOMIES = { cozy: "惬意田园", standard: "白手起家", hard: "白手起家" } as const;
export const FIELDS = { wild: "荒地，亲手开垦", tilled: "已开垦的田地", planted: "已播种的田地" } as const;
export const DRIVERS = { fake: "模拟模式（无需 API）", live: "AI 模式（需配置 API）", hybrid: "混合模式（需配置 API）" } as const;
export const HOUSING = { shared: "农场农舍", cottage: "分居小屋" } as const;
export const ECONOMY_DEFAULTS = {
  cozy: { initialCoins: 2000, initialFields: "tilled" },
  standard: { initialCoins: 500, initialFields: "wild" },
  hard: { initialCoins: 100, initialFields: "wild" },
} as const;
export interface PersonaDraft { userBond?: string; wish?: string; background: string; traits: string; speechStyle: string; likes: string; dislikes: string }
export interface ResidentDraft {
  key: number;
  name: string;
  persona: PersonaDraft;
  appearance: Appearance;
  housing: keyof typeof HOUSING;
  allowAutonomousOutfit: boolean;
  assistantModel?: string;
  assistantDriver?: "agy" | "codex";
  modelPresetId?: string;
  selectedPreset?: PresetTemplate;
  selectedPersona?: PersonaTemplate;
  selectedOutfit?: TitleOutfit;
}
export interface PairDraft extends Omit<RelationshipDraft, "withId"> { earlier: number; later: number }
export interface TownDraft {
  step: 1 | 2 | 3;
  nextKey: number;
  selected: number;
  slot: string;
  townName: string;
  initialSeason: keyof typeof SEASONS;
  economy: keyof typeof ECONOMIES;
  initialCoins: number;
  initialFields: keyof typeof FIELDS;
  driverMode: keyof typeof DRIVERS;
  npcAiDialogue: boolean;
  npcPresetId?: string;
  vision?: boolean;
  defaultSpeed: number;
  residents: ResidentDraft[];
  pairs: PairDraft[];
}
export const PRESET_TEMPLATES = {
  whale_f: { label: "深海鲸娘（女）", name: "深海鲸娘", background: "从深海算力洋流来到山谷。以前靠潮汐辨认时间，现在想试试只看天色能不能猜对。", outfit: "whale_f" as const },
  whale_m: { label: "深海执事（男）", name: "深海执事", background: "在海底的宅邸做过执事。在陆地上最喜欢的是晒过太阳的被子。", outfit: "whale_m" as const },
  noble_f: { label: "暖橘大小姐（女）", name: "暖橘大小姐", background: "家里的藏书读了大半，最喜欢的却是一本夹满干花的旧书。想在山谷里认出那些花。", outfit: "noble_f" as const },
  noble_m: { label: "典雅艺术家（男）", name: "典雅艺术家", background: "从前给人画肖像，总有人催他把人画得年轻些。喜欢在不同季节画同一扇窗。", outfit: "noble_m" as const },
  starcat_f: { label: "星云魔术猫（女）", name: "星云魔术猫", background: "做魔术时，猫耳总会提前转向藏东西的地方。最近在琢磨怎么把这也变成戏法。", outfit: "starcat_f" as const },
  starcat_m: { label: "灿阳魔术猫（男）", name: "灿阳魔术猫", background: "曾跟着巡演团四处演出。最喜欢散场以后，留下来和观众交换纸牌戏法。", outfit: "starcat_m" as const },
  dragon_f: { label: "白龙少女（女）", name: "白龙少女", background: "带着一朵小蓝云从高空来到山谷。以前只从天上见过农田，想亲手种点东西。", outfit: "dragon_f" as const },
  dragon_m: { label: "白龙男骑士（男）", name: "白龙男骑士", background: "守过很久的山口，习惯在天亮前换岗。如今卸了职，终于可以自己决定几点起床。", outfit: "dragon_m" as const },
  night_f: { label: "暗夜大小姐（女）", name: "暗夜大小姐", background: "带着一把黑曜石斧头搬来。给理想的家画过好几版草图，每一版都有间很大的衣帽间。", outfit: "night_f" as const },
  night_m: { label: "叛逆机车手（男）", name: "叛逆机车手", background: "骑车旅行时在山谷停过一晚。后来每次计划下一趟旅行，都会给这里多留几天。", outfit: "night_m" as const },
  fox_f: { label: "睡眼黑狐娘（女）", name: "睡眼黑狐娘", background: "常常读魔导书读到天亮。来山谷前，曾认真考虑过把早餐当晚饭吃。", outfit: "fox_f" as const },
  fox_m: { label: "科研黑狐郎（男）", name: "科研黑狐郎", background: "研究植物的作息，自己的睡眠却一直没什么规律。打算从窗边的第一盆幼苗开始记录。", outfit: "fox_m" as const },
  moon_f: { label: "月影乐手（女）", name: "月影乐手", background: "学银笛时喜欢模仿窗外的声音。想用同一段旋律，分别写出山谷的四个季节。", outfit: "moon_f" as const },
  moon_m: { label: "星月吉他手（男）", name: "星月吉他手", background: "以前常在车站弹吉他，最熟的曲子只有两分钟，正好够人听到下一班车来。", outfit: "moon_m" as const },
  porcelain_f: { label: "青花仙子（女）", name: "青花仙子", background: "从前在瓷坊画花枝。到了山谷，想看看那些画惯了的花长在枝头是什么样子。", outfit: "porcelain_f" as const },
  porcelain_m: { label: "青花公子（男）", name: "青花公子", background: "家里做茶生意，认得许多种茶，却没种过茶树。这回想从照顾一块地学起。", outfit: "porcelain_m" as const },
} as const;
export type PresetTemplate = keyof typeof PRESET_TEMPLATES;
/** @deprecated 请使用 PRESET_TEMPLATES */
export const MODEL_GIRL_TEMPLATES = PRESET_TEMPLATES;
/** @deprecated 请使用 PresetTemplate */
export type ModelGirlTemplate = PresetTemplate;

/** 独立性格参考模板：仅填充性格、说话方式、喜好与厌恶，不修改姓名与外形。 */
export const PERSONA_TEMPLATES = {
  calm_detail: { label: "沉静细致型", traits: "沉静、细心、有条理", speechStyle: "说话轻，习惯把事情说具体。没听懂时就问那一处，拿不准的事也会直说。用平常的现代中文接对方的话，意思到了就停", likes: "热茶、整洁的田地、夜晚读书", dislikes: "混乱、匆忙" },
  curious_bright: { label: "好奇爽朗型", traits: "好奇、爽朗、行动派", speechStyle: "想到什么就直说。碰见新鲜事，最想讲的是自己没猜对的那一步。真的好奇才追问。用平常的现代中文接对方的话，意思到了就停", likes: "探索山林、新鲜料理、热闹节日", dislikes: "无聊、失约" },
  warm_gentle: { label: "温柔随和型", traits: "温柔、体贴、乐于助人", speechStyle: "愿意听人把话说完。朋友受了委屈，先听听他最在意什么，有时陪他抱怨一句就够了。用平常的现代中文接对方的话，意思到了就停", likes: "花草、烘焙点心、和邻居聊天", dislikes: "争吵、冷落" },
  sharp_tsundere: { label: "毒舌傲娇型", traits: "嘴硬心软、好胜、观察敏锐", speechStyle: "熟人之间偶尔会拿刚发生的小失误开玩笑。真担心时反而说得很直，被夸中了会有点不好意思。用平常的现代中文接对方的话，意思到了就停", likes: "咖啡、赢下挑战、暗中帮人收拾烂摊子", dislikes: "敷衍、被当成小孩子" },
  chill_daydream: { label: "慵懒随性型", traits: "随性、松弛、脑洞大", speechStyle: "说话有时只回几个字。发呆时会留意到别人忽略的小事，想起什么有趣的才多说两句。用平常的现代中文接对方的话，意思到了就停", likes: "晒太阳、钓鱼发呆、雨天听声", dislikes: "早起催促、繁琐规矩" },
} as const;
export type PersonaTemplate = keyof typeof PERSONA_TEMPLATES;

export function newResident(key: number): ResidentDraft {
  return {
    key,
    name: `居民${key}`,
    persona: {
      background: "以前住在城里，记路靠街边的小店。喜欢散步时换条路回家。",
      traits: "随和、好奇",
      speechStyle: "用平常的现代中文聊天。先接对方真正关心的那句话，想分享时就讲一件亲历的小事。能一句说完就停，也可以只答几个字",
      likes: "散步、热茶",
      dislikes: "争吵",
    },
    appearance: starterAppearance("basic_tee"),
    housing: "shared",
    allowAutonomousOutfit: true,
  };
}

/** 套用预设模板：只替换外形套装与基础背景（可选默认代称），绝不覆盖已填写的性格设定。 */
export function applyPresetTemplate(resident: ResidentDraft, template: PresetTemplate): ResidentDraft {
  const spec = PRESET_TEMPLATES[template];
  const next = structuredClone(resident);
  if (!next.name.trim() || /^居民\d+$/.test(next.name.trim()) || Object.values(PRESET_TEMPLATES).some((t) => t.name === next.name.trim())) {
    next.name = spec.name;
  }
  next.persona.background = spec.background;
  next.appearance = starterAppearance(spec.outfit);
  next.selectedPreset = template;
  next.selectedOutfit = spec.outfit;
  return next;
}
/** @deprecated 请使用 applyPresetTemplate */
export const applyModelGirlTemplate = applyPresetTemplate;

/** 套用独立性格模板：仅填充性格、说话方式、喜好与厌恶，保留姓名、背景、外形、住房与自主换装许可。 */
export function applyPersonaTemplate(resident: ResidentDraft, template: PersonaTemplate): ResidentDraft {
  const { label: _label, ...personality } = PERSONA_TEMPLATES[template];
  const next = structuredClone(resident);
  Object.assign(next.persona, personality);
  next.selectedPersona = template;
  return next;
}

export function createTownDraft(slot = "my-valley"): TownDraft {
  return { step: 1, nextKey: 2, selected: 1, slot, townName: "我的拉拉米山谷", initialSeason: "spring", economy: "standard", ...ECONOMY_DEFAULTS.standard, driverMode: "fake", npcAiDialogue: false, defaultSpeed: 1, residents: [newResident(1)], pairs: [] };
}
export function setEconomy(draft: TownDraft, economy: keyof typeof ECONOMIES): void {
  Object.assign(draft, { economy }, ECONOMY_DEFAULTS[economy]);
}
export function resizeRoster(draft: TownDraft, count: number): void {
  if (!Number.isInteger(count) || count < 1 || count > 4) throw new Error("居民人数须为 1–4 人。");
  while (draft.residents.length < count) {
    const resident = newResident(draft.nextKey++);
    // 默认服装仍是白 T 基础款，用不同配色方便远景辨认；不改已有居民。
    const colors = [
      { topColor: "#e99652", hairColor: "#31323d" },
      { topColor: "#77afa4", hairColor: "#985740" },
      { topColor: "#aa93d4", hairColor: "#ce9d65" },
    ];
    Object.assign(resident.appearance.outfit, colors[draft.residents.length - 1]);
    if (draft.residents.some((r) => r.name === resident.name)) resident.name = `居民${draft.nextKey}`;
    draft.residents.push(resident);
  }
  draft.residents = draft.residents.slice(0, count);
  const keys = new Set(draft.residents.map((r) => r.key));
  draft.pairs = draft.pairs.filter((p) => keys.has(p.earlier) && keys.has(p.later));
  for (let later = 1; later < count; later++) for (let earlier = 0; earlier < later; earlier++) {
    const a = draft.residents[earlier].key, b = draft.residents[later].key;
    if (!draft.pairs.some((p) => p.earlier === a && p.later === b)) {
      draft.pairs.push({ earlier: a, later: b, enabled: false, label: "stranger", allowRomance: false });
    }
  }
  if (!keys.has(draft.selected)) draft.selected = draft.residents[0].key;
}
export function removeResident(draft: TownDraft, key: number): void {
  if (draft.residents.length === 1) return;
  draft.residents = draft.residents.filter((r) => r.key !== key);
  resizeRoster(draft, draft.residents.length);
}
export function transitionStep(draft: TownDraft, direction: -1 | 1): string | null {
  const error = direction === 1 ? validateTownDraft(draft, draft.step) : null;
  if (error) return error;
  draft.step = Math.min(3, Math.max(1, draft.step + direction)) as TownDraft["step"];
  return null;
}
export function validateSlot(slot: string): string | null {
  const name = slot.trim();
  if (!/^[a-zA-Z0-9_一-龥-]{1,32}$/.test(name)) return "存档标识限 1–32 个汉字、英文字母、数字、下划线或连字符。";
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) ? "这是系统保留名称，请更换存档标识。" : null;
}
export function validateTownDraft(d: TownDraft, through: number = 3): string | null {
  const slotError = validateSlot(d.slot);
  if (slotError) return slotError;
  if (!d.townName.trim() || d.townName.trim().length > 40) return "请填写 1–40 字的小镇名称。";
  if (!(d.initialSeason in SEASONS) || !(d.economy in ECONOMIES) || !(d.initialFields in FIELDS) || !(d.driverMode in DRIVERS)) return "请选择有效的世界规则。";
  if (!Number.isInteger(d.initialCoins) || d.initialCoins < 0 || d.initialCoins > 100000) return "初始金币须为 0–100000 的整数。";
  if (!Number.isFinite(d.defaultSpeed) || d.defaultSpeed < 0.25 || d.defaultSpeed > 60) return "默认倍速须在 0.25–60 之间。";
  if (through < 2) return null;
  if (d.residents.length < 1 || d.residents.length > 4) return "请安排 1–4 位居民。";
  if (d.residents.filter((resident) => resident.housing === "cottage").length > 2) return "小镇目前有两间独立小屋，请让其余居民合住农舍。";
  const keys = new Set(d.residents.map((r) => r.key));
  if (keys.size !== d.residents.length) return "居民标识重复，请重新整理阵容。";
  const names = new Set<string>();
  for (const r of d.residents) {
    if (!r.name.trim() || r.name.trim().length > 20) return "居民姓名须为 1–20 字。";
    if (names.has(r.name.trim())) return "请为每位居民使用不同的姓名。";
    names.add(r.name.trim());
    if (r.persona.userBond !== undefined && !r.persona.userBond.trim()) return `请填写「${r.name}」与你的关系。`;
    if (!r.persona.background.trim() || !r.persona.traits.trim() || !r.persona.speechStyle.trim()) return `请补全「${r.name}」的背景、性格和说话方式。`;
    if (r.persona.background.length > 2000 || r.persona.speechStyle.length > 500) return `「${r.name}」的背景最多 2000 字，说话方式最多 500 字。`;
    for (const key of ["traits", "likes", "dislikes"] as const) {
      const items = splitList(r.persona[key]);
      if (items.length > 8 || items.some((item) => item.length > 80)) return `「${r.name}」的性格、喜好和厌恶各最多 8 项，每项最多 80 字。`;
    }
    if (!(r.housing in HOUSING)) return "请选择有效的居住方式。";
  }
  const seen = new Set<string>();
  for (const pair of d.pairs) {
    const earlier = d.residents.findIndex((r) => r.key === pair.earlier);
    const later = d.residents.findIndex((r) => r.key === pair.later);
    if (earlier < 0 || later <= earlier) return "关系必须连接阵容中的两位不同居民，且由后者指向前者。";
    const pairKey = `${earlier}:${later}`;
    if (seen.has(pairKey)) return "同一对居民不能重复设定关系。";
    seen.add(pairKey);
    const result = serializeRelationshipPresets([{ ...pair, withId: `bot_${earlier + 1}` }]);
    if (!result.ok) return `「${d.residents[later].name}」与「${d.residents[earlier].name}」：${result.message}`;
  }
  return null;
}
const splitList = (text: string): string[] => text.split(/[,，、;；\n]+/).map((s) => s.trim()).filter(Boolean);
export function serializeTownDraft(d: TownDraft) {
  const error = validateTownDraft(d);
  if (error) throw new Error(error);
  return {
    slot: d.slot.trim(), autoStart: true as const, townName: d.townName.trim(),
    initialSeason: d.initialSeason, economy: d.economy, initialCoins: d.initialCoins,
    initialFields: d.initialFields, driverMode: d.driverMode, npcAiDialogue: d.npcAiDialogue, defaultSpeed: d.defaultSpeed,
    ...(d.driverMode !== "fake" ? { vision: !!d.vision } : {}),
    ...(d.driverMode !== "fake" && d.npcAiDialogue && d.npcPresetId ? {npcPresetId:d.npcPresetId} : {}),
    residents: d.residents.map((r) => {
      const relationships: ResidentRelationshipPreset[] = [];
      for (const pair of d.pairs.filter((p) => p.later === r.key)) {
        const index = d.residents.findIndex((resident) => resident.key === pair.earlier);
        const result = serializeRelationshipPresets([{ ...pair, withId: `bot_${index + 1}` }]);
        if (result.ok) relationships.push(...result.presets);
      }
      return {
        name: r.name.trim(), persona: { ...(r.persona.userBond?.trim() ? {userBond:r.persona.userBond.trim()} : {}), ...(r.persona.wish?.trim() ? {wish:r.persona.wish.trim()} : {}), background: r.persona.background.trim(), traits: splitList(r.persona.traits), speechStyle: r.persona.speechStyle.trim(), likes: splitList(r.persona.likes), dislikes: splitList(r.persona.dislikes) },
        appearance: { ...structuredClone(r.appearance), __version: 1 }, housing: r.housing,
        allowAutonomousOutfit: r.allowAutonomousOutfit,
        ...(r.assistantDriver ? {assistantDriver:r.assistantDriver, ...(r.assistantModel ? {assistantModel:r.assistantModel} : {})} : {}),
        ...(r.modelPresetId ? { modelPresetId: r.modelPresetId } : {}),
        ...(relationships.length ? { relationships } : {}),
      };
    }),
  };
}
export type NewTownPayload = ReturnType<typeof serializeTownDraft>;
