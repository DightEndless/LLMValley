// ============================================================
// 物品像素图标解析与 2D 槽位渲染辅助
// ============================================================

import { apiUrl } from "../api-client.ts";

export const ITEM_ICON_ALIAS: Record<string, string> = {
  坚硬甲壳: "hard_carapace",
  魔物薄翼: "monster_wing",
  发光腺体: "glow_gland",
  魔物精华: "monster_essence",
  岩甲胸针: "shell_brooch",
  风羽吊坠: "wind_pendant",
  萤光坠饰: "glow_pendant",
  矿工徽章: "miner_badge",
  温泉护符: "spring_charm",
  守望者徽记: "sentinel_emblem",
  旧矿灯: "old_mine_lamp",
  萤光矿灯: "glow_mine_lamp",
  攀岩绳: "climbing_rope",
  探矿罗盘: "ore_compass",
  破岩包: "rock_breaker_pack",
  回程绳: "return_rope",
  驱兽香: "repellent_incense",
  轻身药剂: "agility_tonic",
  milk: "milk_bottle",
  fruit_jam: "berry_jam",
  artisan_cheese: "cheese_wheel",
  sprinkler_basic: "sprinkler",
};

export const ITEM_KIND_LABEL: Record<string, string> = {
  seed: "种子",
  crop: "作物",
  fish: "鱼类",
  food: "食品",
  material: "材料",
  mineral: "矿产",
  forage: "采集",
  bait: "鱼饵",
  tool: "工具",
  equipment: "装备",
};

export interface ItemIconSpec {
  primaryUrl: string;
  badgeUrl?: string;
  isCompositeSeed?: boolean;
  extrudeUrl: string;
}

export function resolveItemIconSpec(id: string | undefined, kind?: string): ItemIconSpec {
  const rawId = (id ?? "").trim();
  const mappedId = ITEM_ICON_ALIAS[rawId] ?? rawId;
  if (
    kind === "seed" &&
    rawId &&
    rawId !== "fodder_grass" &&
    rawId !== "pine_cone" &&
    rawId !== "acorn_seed" &&
    !rawId.startsWith("sapling_")
  ) {
    const primaryUrl = apiUrl("/assets/items/icon_seed_packet.png");
    const badgeUrl = apiUrl(`/assets/items/${encodeURIComponent(mappedId)}.png`);
    return {
      primaryUrl,
      badgeUrl,
      isCompositeSeed: true,
      extrudeUrl: badgeUrl,
    };
  }
  if (mappedId) {
    const primaryUrl = apiUrl(`/assets/items/${encodeURIComponent(mappedId)}.png`);
    return { primaryUrl, extrudeUrl: primaryUrl };
  }
  const fallback = apiUrl("/assets/items/storage_chest.png");
  return { primaryUrl: fallback, extrudeUrl: fallback };
}

export function escapeAttr(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderItemIconHtml(opts: {
  id?: string;
  kind?: string;
  name?: string;
  size?: number;
  quality?: number;
}): string {
  const size = opts.size ?? 32;
  const spec = resolveItemIconSpec(opts.id, opts.kind);
  const alt = escapeAttr(opts.name ?? opts.id ?? "");
  const badgeHtml =
    spec.isCompositeSeed && spec.badgeUrl
      ? `<img class="item-seed-badge" src="${escapeAttr(spec.badgeUrl)}" alt="" loading="lazy" onerror="this.style.display='none'" />`
      : "";
  const starHtml =
    opts.quality && opts.quality > 0
      ? `<span class="item-star-badge">★${opts.quality}</span>`
      : "";
  return `<span class="item-icon-box" style="width:${size}px;height:${size}px"><img class="item-pixel-img" src="${escapeAttr(spec.primaryUrl)}" alt="${alt}" loading="lazy" onerror="this.style.visibility='hidden'" />${badgeHtml}${starHtml}</span>`;
}

export function renderItemSlotHtml(
  item: {
    id?: string;
    name: string;
    count: number;
    kind?: string;
    quality?: number;
    subtotal?: number;
    nonSellable?:boolean;
  },
  opts?: { source?: string },
): string {
  const kindText = item.kind ? (ITEM_KIND_LABEL[item.kind] ?? item.kind) : "";
  const qualityText = item.quality && item.quality > 0 ? ` · ${item.quality}星` : "";
  const subtotalText = item.nonSellable?" · 不可出售":item.subtotal !== undefined ? ` · 估值 ${item.subtotal} G` : "";
  const title = `${item.name} ×${item.count}${kindText ? ` (${kindText})` : ""}${qualityText}${subtotalText} · 点击查看 3D 展示`;
  return `<button type="button" class="item-slot" data-inspect-id="${escapeAttr(item.id ?? "")}" data-inspect-kind="${escapeAttr(item.kind ?? "")}" data-inspect-name="${escapeAttr(item.name)}" data-inspect-count="${item.count}" data-inspect-quality="${item.quality ?? 0}" data-inspect-restricted="${!!item.nonSellable}" data-inspect-subtotal="${item.subtotal ?? -1}" data-inspect-source="${escapeAttr(opts?.source ?? "")}" title="${escapeAttr(title)}">${renderItemIconHtml(
    {
      id: item.id,
      kind: item.kind,
      name: item.name,
      size: 32,
      quality: item.quality,
    },
  )}<span class="item-slot-count">×${item.count}</span></button>`;
}
