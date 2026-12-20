import {choices,equippedNames} from "./wardrobe-controls.ts";
import { defaultBond } from "./user-bond.ts";
import { DRIVERS, ECONOMIES, FIELDS, HOUSING, SEASONS, type TownDraft } from "./town-draft.ts";
import { RELATIONSHIP_LABELS } from "./relationship-setup.ts";
import { el, factList } from "./title-dom.ts";
import type { ResidentPreview } from "./resident-preview.ts";
import { clothDye } from "../character/cloth-dye.ts";
import { HAIR_CHOICES, TOP_CHOICES, BOTTOM_CHOICES, SHOES_CHOICES } from "./title-appearance.ts";

export function portrait(preview: ResidentPreview, appearance: unknown, name: string): HTMLElement {
  const frame = el("div", "", "lv-portrait");
  const url = preview.snapshot(appearance);
  if (url) {
    const image = el("img"); image.src = url; image.alt = `${name}的三维体素定妆照`; image.width = 240; image.height = 280;
    frame.append(image);
  } else frame.append(el("span", "暂无 3D 头像", "lv-hint"));
  return frame;
}
export function renderTownSummary(d: TownDraft, preview: ResidentPreview,npcName?:string): HTMLElement {
  const root = el("section", "", "lv-register");
  const header = el("header", "", "lv-register-head");
  header.append(el("span", "小镇信息", "lv-eyebrow"), el("h3", d.townName), el("p", `${d.residents.length} 位新居民 · 存档 ${d.slot}`));
  header.append(el("strong", d.driverMode === "fake" ? "模拟模式 · 居民按规则行动" : "AI 模式 · 入住后可能产生调用费用"));
  const rules = el("details", "", "lv-tuning");
  rules.append(el("summary", "查看起步设置与运行规则"), factList([
    ["初始季节", SEASONS[d.initialSeason]], ["经济起步", ECONOMIES[d.economy]],
    ["初始金币", `${d.initialCoins} 金币`], ["初始田地", FIELDS[d.initialFields]],
    ["运行模式", DRIVERS[d.driverMode]], ["镇民 AI 对话", d.driverMode === "fake" ? "模拟模式下不可用" : d.npcAiDialogue ? npcName ?? "沿用镇民默认配置" : "关闭"],
    ["默认倍速", `${d.defaultSpeed}×`], ["进入方式", "创建新存档并立即开始；不会覆盖已有存档"],
  ]));
  const cards = el("div", "", "lv-resident-cards");
  d.residents.forEach((r) => {
    const card = el("article", "", "lv-resident-card");
    card.append(portrait(preview, r.appearance, r.name), el("h3", r.name), el("p", HOUSING[r.housing]));
    const o=r.appearance.outfit;
    const details = el("details");
    details.append(el("summary", "履历与衣装"), factList([
      ["背景", r.persona.background], ["性格", r.persona.traits], ["说话方式", r.persona.speechStyle],
      ["与你的关系", r.persona.userBond ?? defaultBond(d.residents.length)],
      ["最初的愿望", r.persona.wish || "未填写"],
      ["喜好", r.persona.likes || "未填写"], ["厌恶", r.persona.dislikes || "未填写"],
      ["居民驱动",r.assistantDriver==="codex" ? "Codex · 入镇后确认" : r.assistantDriver ? "Antigravity · 入镇后确认" : "跟随小镇"],
      ["自主换装", r.allowAutonomousOutfit ? "允许" : "不允许"],
      ["发型", HAIR_CHOICES[r.appearance.outfit.hairStyle as keyof typeof HAIR_CHOICES] ?? "保留原发型"],
      ["服饰", [TOP_CHOICES[r.appearance.outfit.top as keyof typeof TOP_CHOICES], BOTTOM_CHOICES[r.appearance.outfit.bottom as keyof typeof BOTTOM_CHOICES], SHOES_CHOICES[r.appearance.outfit.shoes as keyof typeof SHOES_CHOICES]].filter(Boolean).join(" / ")],
      ["内搭", o.innerwear && o.innerwear!=="none" ? [choices("inner")[o.innerwear],o.innerColor].filter(Boolean).join(" · ") : "无"],
      ["配饰与随身物",equippedNames(o).join(" / ")||"无"],
      ["配色", `肤色 ${r.appearance.skin} · 发色 ${r.appearance.outfit.hairColor}${(["top","bottom"] as const).map(slot=>{const dye=clothDye(slot,o[slot],o[slot==="top"?"topColor":"bottomColor"]);return dye?" · "+(slot==="top"?"上衣 ":"下装 ")+dye:""}).join("")}`],
    ]));
    card.append(details);
    cards.append(card);
  });
  root.append(header, cards, rules);
  const enabled = d.pairs.filter((p) => p.enabled);
  root.append(el("h3", "关系连线"));
  if (!enabled.length) root.append(el("p", "未预设关系", "lv-hint"));
  else {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("viewBox", "0 0 600 280"); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "居民关系连线图；完整关系和双向印象见下方文字");
    svg.classList.add("lv-network");
    const points = [[100, 65], [500, 65], [100, 215], [500, 215]];
    const indexOf = (key: number) => d.residents.findIndex((r) => r.key === key);
    for (const pair of enabled) {
      const [x1, y1] = points[indexOf(pair.earlier)], [x2, y2] = points[indexOf(pair.later)];
      const line = document.createElementNS(svgNS, "line");
      Object.entries({ x1, y1, x2, y2 }).forEach(([key, value]) => line.setAttribute(key, String(value)));
      svg.append(line);
    }
    d.residents.forEach((r, index) => {
      const [x, y] = points[index];
      const rect = document.createElementNS(svgNS, "rect");
      Object.entries({ x: x - 88, y: y - 24, width: 176, height: 48, rx: 8 }).forEach(([key, value]) => rect.setAttribute(key, String(value)));
      const text = document.createElementNS(svgNS, "text"); text.setAttribute("x", String(x)); text.setAttribute("y", String(y + 5)); text.setAttribute("text-anchor", "middle"); text.textContent = r.name;
      svg.append(rect, text);
    });
    root.append(svg);
    for (const pair of enabled) {
      const earlier = d.residents[indexOf(pair.earlier)].name, later = d.residents[indexOf(pair.later)].name;
      const section = el("article", "", "lv-pair-summary");
      section.append(el("h4", `${earlier} ↔ ${later} · ${pair.label === "custom" ? pair.customLabel : RELATIONSHIP_LABELS[pair.label]}`), factList([
        ["恋爱倾向", pair.allowRomance ? "显式允许" : "不允许"],
        [`${later} → ${earlier}`, pair.impression || "未填写初始印象"],
        [`${earlier} → ${later}`, pair.peerImpression || "未填写初始印象"],
        ["共同往事", pair.sharedHistory || "未填写"],
      ]));
      root.append(section);
    }
  }
  return root;
}
