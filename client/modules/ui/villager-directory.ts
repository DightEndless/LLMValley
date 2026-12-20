export type VillagerDirectoryFilter = "all" | "met" | "unmet";
export type VillagerDirectorySort = "default" | "affinity";
export type VillagerDossierForm = "A" | "B";

export interface VillagerDirectoryNpc {
  id: string;
  name: string;
  role: string;
  map: string;
  x?: number;
  y?: number;
  activity?: string;
  away?: { returnsInDays: number } | null;
  appearance?: { outfit?: { top?: string } } | Record<string, unknown>;
}

export interface VillagerDirectoryRelation {
  id: string;
  familiarity?: number;
  affinity?: number;
}

export interface VillagerDossierProfile {
  id: string;
  name: string;
  role?: string;
  birthday?: { season: string; day: number };
  dossierStages?: Array<{ minAffinity: number; title: string; body: string }>;
  appearanceLabel?: string;
  alternateAppearances?: Record<string, { label?: string }>;
}

export interface VillagerDirectoryRenderParams {
  npcs: ReadonlyArray<VillagerDirectoryNpc>;
  relations: ReadonlyMap<string, VillagerDirectoryRelation>;
  rosterCache: ReadonlyMap<string, VillagerDossierProfile>;
  seenFormB: ReadonlySet<string>;
  selectedNpcId: string | null;
  selectedForm: VillagerDossierForm;
  filter: VillagerDirectoryFilter;
  sort: VillagerDirectorySort;
  resolveLocationLabel: (npc: VillagerDirectoryNpc) => string;
}

/** 实机目击过的形态 B 上衣标识（未目击前不在档案页露出，避免剧透） */
export const FORM_B_TOPS: Readonly<Record<string, string>> = {
  npc_02: "npc_baker_casual_dress",
  npc_04: "npc_claire_exoskeleton",
  npc_05: "npc_renn_jacket",
  npc_06: "npc_watt_hoodie",
  npc_13: "npc_fia_velvet_jacket",
  npc_16: "npc_ranger_linen",
  npc_18: "npc_wendy_sweater_dress",
};

const SEASON_CN: Readonly<Record<string, string>> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  fall: "秋",
  winter: "冬",
};

const DEFAULT_DOSSIER_STAGES: ReadonlyArray<{ minAffinity: number; title: string; body: string }> = [
  { minAffinity: 0, title: "初见印象", body: "刚与这位镇民打过照面，更多往事会随着日常往来慢慢记下。" },
  { minAffinity: 20, title: "熟络日常", body: "熟悉之后会记录更多日常习惯与往来细节。" },
  { minAffinity: 60, title: "信赖故事", body: "建立信赖后会解开更深入的背景故事。" },
  { minAffinity: 80, title: "挚友秘闻", body: "成为挚友后才会分享的私人回忆。" },
];

const NPC_AVATAR_VERSION = "3";
const STYLE_ID = "lv-villager-directory-style";
const SVG_FILTER_ID = "lv-villager-directory-svg";

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function collectSeenFormB(
  npcs: ReadonlyArray<VillagerDirectoryNpc>,
  seen: Set<string>,
): void {
  for (const npc of npcs) {
    const topId = (npc.appearance as { outfit?: { top?: string } } | undefined)?.outfit?.top;
    if (topId && FORM_B_TOPS[npc.id] === topId) {
      seen.add(npc.id);
    }
  }
}

export function hasMetVillager(
  npcId: string,
  relations: ReadonlyMap<string, VillagerDirectoryRelation>,
): boolean {
  const rel = relations.get(npcId);
  return Boolean(rel && ((rel.familiarity ?? 0) > 0 || (rel.affinity ?? 0) > 0));
}

export interface PartitionedVillagers {
  met: VillagerDirectoryNpc[];
  unmet: VillagerDirectoryNpc[];
  metTotal: number;
  unmetTotal: number;
}

/**
 * 按「已结识优先」分组并应用筛选与排序：
 * - 已结识与未相遇自然分流，不混排；
 * - sort === "affinity" 时已结识按好感降序（同好感保留名录原序）。
 */
export function partitionAndSortVillagers(
  npcs: ReadonlyArray<VillagerDirectoryNpc>,
  relations: ReadonlyMap<string, VillagerDirectoryRelation>,
  filter: VillagerDirectoryFilter,
  sort: VillagerDirectorySort,
): PartitionedVillagers {
  const allMet: Array<{ npc: VillagerDirectoryNpc; affinity: number; index: number }> = [];
  const allUnmet: VillagerDirectoryNpc[] = [];

  npcs.forEach((npc, index) => {
    if (hasMetVillager(npc.id, relations)) {
      allMet.push({ npc, affinity: relations.get(npc.id)?.affinity ?? 0, index });
    } else {
      allUnmet.push(npc);
    }
  });

  if (sort === "affinity") {
    allMet.sort((a, b) => (b.affinity - a.affinity) || (a.index - b.index));
  }

  const met = filter === "unmet" ? [] : allMet.map((item) => item.npc);
  const unmet = filter === "met" ? [] : allUnmet;

  return {
    met,
    unmet,
    metTotal: allMet.length,
    unmetTotal: allUnmet.length,
  };
}

function renderMetCard(
  npc: VillagerDirectoryNpc,
  affinity: number,
  locLabel: string,
): string {
  const affPct = Math.max(0, Math.min(100, Math.round(affinity)));
  const affLabel = affinity > 0 ? `好感 ${affinity}` : "初见";
  const initial = escapeHtml((npc.name || "?").slice(0, 1));
  const portraitSrc = `/assets/npcs/portraits/${escapeHtml(npc.id)}.webp`;
  const locSummary = `${locLabel}${npc.activity ? ` · ${npc.activity}` : ""}`;
  const safeId = escapeHtml(npc.id);
  const safeName = escapeHtml(npc.name);
  const safeRole = escapeHtml(npc.role);
  const safeLoc = escapeHtml(locSummary);

  const locateControl = npc.away
    ? `<span class="vd-away-tag">远航中</span>`
    : `<button type="button" class="hud-btn vd-locate-btn" data-hb-locate-map="${escapeHtml(npc.map)}" data-hb-locate-x="${npc.x ?? 0}" data-hb-locate-y="${npc.y ?? 0}"><img class="ui-ico ui-ico-xs" src="/assets/ui/compass.png" alt="" />去看 TA</button>`;

  return `<article class="vd-card vd-card-met" data-hb-npc-open="${safeId}">
    <button type="button" class="vd-stage" aria-label="${safeName}的档案与故事">
      <span class="vd-mat">
        <img class="vd-half" src="${portraitSrc}" alt="${safeName}" loading="lazy" decoding="async" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='grid';" />
        <span class="vd-monogram" style="display:none;">${initial}</span>
      </span>
      <span class="vd-stage-hint">查看完整立绘</span>
    </button>
    <div class="vd-body">
      <div class="vd-head">
        <span class="vd-name">${safeName}</span>
        <span class="hb-pill vd-aff-pill${affinity >= 60 ? " done" : ""}">${affLabel}</span>
      </div>
      <div class="vd-role" title="${safeRole}">${safeRole}</div>
      <div class="hb-progress-track vd-progress"><div class="hb-progress-fill" style="width:${affPct}%"></div></div>
      <div class="vd-loc" title="${safeLoc}">${safeLoc}</div>
      <div class="vd-foot">
        <span class="vd-dossier-cue">档案与故事</span>
        ${locateControl}
      </div>
    </div>
  </article>`;
}

function renderUnmetCard(npc: VillagerDirectoryNpc): string {
  const avatarSrc = `/assets/npcs/avatars/${escapeHtml(npc.id)}.webp?v=${NPC_AVATAR_VERSION}`;
  return `<article class="vd-card vd-card-unmet" title="尚未与该镇民相遇">
    <div class="vd-stage vd-stage-unmet">
      <div class="vd-mat vd-mat-unmet">
        <img class="vd-avatar-img vd-silhouette-img" src="${avatarSrc}" alt="未知镇民剪影" loading="lazy" decoding="async" />
      </div>
      <span class="vd-unmet-seal">未相遇</span>
    </div>
    <div class="vd-body vd-body-unmet">
      <div class="vd-head">
        <span class="vd-name">？？？</span>
        <span class="hb-pill">未结识</span>
      </div>
      <div class="vd-role">尚未结识的镇民</div>
      <div class="hb-progress-track vd-progress"><div class="hb-progress-fill" style="width:0%"></div></div>
      <div class="vd-loc">等待居民与 TA 相遇后解锁立绘与档案</div>
    </div>
  </article>`;
}

export function renderVillagerDossierHtml(
  npc: VillagerDirectoryNpc,
  params: Pick<
    VillagerDirectoryRenderParams,
    "relations" | "rosterCache" | "seenFormB" | "selectedForm" | "resolveLocationLabel"
  >,
): string {
  const aff = params.relations.get(npc.id)?.affinity ?? 0;
  const affPct = Math.max(0, Math.min(100, Math.round(aff)));
  const prof = params.rosterCache.get(npc.id);
  const canShowFormB = params.seenFormB.has(npc.id);
  const formKey: VillagerDossierForm = canShowFormB && params.selectedForm === "B" ? "B" : "A";
  const portraitSrc = `/assets/npcs/portraits/${escapeHtml(npc.id)}${formKey === "B" ? "_b" : ""}.webp`;
  const locLabel = params.resolveLocationLabel(npc);

  // 克莱儿形态 A 是常服、形态 B 是工作服，其余双形态角色相反
  const formALabel = npc.id === "npc_04" ? "常服" : "工作服";
  const formBLabel = npc.id === "npc_04" ? "工作服" : "常服";

  const bdayText = prof?.birthday
    ? `${SEASON_CN[prof.birthday.season] ?? prof.birthday.season} · 第 ${prof.birthday.day} 天`
    : "待定";

  const stages = prof?.dossierStages?.length ? prof.dossierStages : DEFAULT_DOSSIER_STAGES;
  const stagesHtml = stages
    .map((stage) =>
      aff >= stage.minAffinity
        ? `<div class="hb-dossier-block">
            <div class="hb-dossier-h">${escapeHtml(stage.title)}</div>
            <div class="hb-dossier-p">${escapeHtml(stage.body)}</div>
          </div>`
        : `<div class="hb-dossier-locked">
            <span>🔒 ${escapeHtml(stage.title)}</span>
            <span class="hb-pill">好感 ${aff} / ${stage.minAffinity} 解锁</span>
          </div>`,
    )
    .join("");

  return `
    <div class="hb-dossier-topbar">
      <button type="button" class="hud-btn" data-hb-npc-back="1">← 返回镇民名录</button>
      ${!npc.away ? `<button type="button" class="hud-btn hb-locate-btn" data-hb-locate-map="${escapeHtml(npc.map)}" data-hb-locate-x="${npc.x ?? 0}" data-hb-locate-y="${npc.y ?? 0}"><img class="ui-ico ui-ico-xs" src="/assets/ui/compass.png" alt="" />去看 TA</button>` : ""}
    </div>
    <div class="hb-npc-dossier vd-dossier">
      <div class="hb-dossier-art">
        <div class="hb-dossier-frame vd-dossier-frame" data-hb-zoom-src="${portraitSrc}" data-hb-zoom-alt="${escapeHtml(npc.name)}" title="点击放大查看高清立绘">
          <img class="hb-dossier-img vd-dossier-img" src="${portraitSrc}" alt="${escapeHtml(npc.name)}全身立绘" decoding="async" />
          <span class="vd-zoom-hint">点击放大立绘</span>
        </div>
        ${canShowFormB ? `<div class="hb-dossier-form-tabs">
          <button type="button" class="hud-btn${formKey === "A" ? " active" : ""}" data-hb-npc-form="A">${formALabel}</button>
          <button type="button" class="hud-btn${formKey === "B" ? " active" : ""}" data-hb-npc-form="B">${formBLabel}</button>
        </div>` : ""}
      </div>
      <div class="hb-dossier-info">
        <div class="hb-dossier-head">
          <div>
            <div class="hb-dossier-name">${escapeHtml(npc.name)}</div>
            <div class="hb-npc-role">${escapeHtml(npc.role)} · 生日 ${escapeHtml(bdayText)}</div>
          </div>
          <span class="hb-pill${aff >= 60 ? " done" : ""}">${aff > 0 ? `好感 ${aff}` : "初见"}</span>
        </div>
        <div class="hb-progress-track"><div class="hb-progress-fill" style="width:${affPct}%"></div></div>
        <div class="hb-card-sub">当前位置：${escapeHtml(locLabel)}${npc.activity ? ` · ${escapeHtml(npc.activity)}` : ""}</div>
        ${stagesHtml}
      </div>
    </div>
  `;
}

export function renderVillagerDirectoryHtml(params: VillagerDirectoryRenderParams): string {
  const { npcs, relations, selectedNpcId } = params;
  const selNpc =
    selectedNpcId && hasMetVillager(selectedNpcId, relations)
      ? npcs.find((x) => x.id === selectedNpcId)
      : undefined;

  if (selNpc) {
    return renderVillagerDossierHtml(selNpc, params);
  }

  if (npcs.length === 0) {
    return `<div class="hb-section"><div class="hb-card-sub">暂无镇民数据</div></div>`;
  }

  const { met, unmet, metTotal, unmetTotal } = partitionAndSortVillagers(
    npcs,
    relations,
    params.filter,
    params.sort,
  );

  const filterBtns: Array<{ id: VillagerDirectoryFilter; label: string }> = [
    { id: "all", label: `全部 (${npcs.length})` },
    { id: "met", label: `已结识 (${metTotal})` },
    { id: "unmet", label: `未相遇 (${unmetTotal})` },
  ];

  const toolbarHtml = `
    <div class="vd-toolbar">
      <div class="vd-toolbar-title">
        <span class="vd-title-main">海湾镇镇民名录</span>
        <span class="vd-title-sub">点击已结识镇民查看高清全身立绘与故事</span>
      </div>
      <div class="vd-toolbar-controls">
        <div class="vd-filter-group" role="tablist" aria-label="镇民筛选">
          ${filterBtns
            .map(
              (btn) =>
                `<button type="button" class="vd-chip${params.filter === btn.id ? " active" : ""}" data-hb-npc-filter="${btn.id}">${btn.label}</button>`,
            )
            .join("")}
        </div>
        ${metTotal > 1 && params.filter !== "unmet"
          ? `<button type="button" class="vd-chip vd-sort-btn${params.sort === "affinity" ? " active" : ""}" data-hb-npc-sort="${params.sort === "affinity" ? "default" : "affinity"}" title="切换已结识镇民排序方式">${params.sort === "affinity" ? "排序：好感优先" : "排序：名录顺序"}</button>`
          : ""}
      </div>
    </div>
  `;

  const sections: string[] = [];

  if (met.length > 0) {
    const cardsHtml = met
      .map((npc) => {
        const aff = relations.get(npc.id)?.affinity ?? 0;
        return renderMetCard(npc, aff, params.resolveLocationLabel(npc));
      })
      .join("");
    sections.push(`<div class="vd-grid">${cardsHtml}</div>`);
  } else if (params.filter === "met") {
    sections.push(`<div class="vd-empty">居民还没有结识镇民，去小镇逛逛就会陆续相遇。</div>`);
  }

  if (unmet.length > 0) {
    const unmetHeading =
      params.filter === "all" && met.length > 0
        ? `<div class="vd-divider"><span>尚未相遇的镇民</span><span class="hb-pill">${unmet.length} 位</span></div>`
        : "";
    const unmetCardsHtml = unmet.map((npc) => renderUnmetCard(npc)).join("");
    sections.push(`${unmetHeading}<div class="vd-grid vd-grid-unmet">${unmetCardsHtml}</div>`);
  } else if (params.filter === "unmet") {
    sections.push(`<div class="vd-empty">全镇 ${npcs.length} 位镇民均已结识。</div>`);
  }

  return `<div class="hb-section vd-root">${toolbarHtml}${sections.join("")}</div>`;
}

/**
 * 注入 SVG 白底转透明剪影滤镜 + 镇民名录独立样式（幂等）。
 * 亮度阈值依据全镇 18 张头像实测背景亮度（0.961 ~ 0.998）校准：
 * L >= 0.950 -> alpha = 0（背景完全透明），L <= 0.895 -> alpha = 1（人物实心剪影）。
 */
export function ensureVillagerDirectoryAssets(): void {
  if (typeof document === "undefined") return;

  if (!document.getElementById(SVG_FILTER_ID)) {
    const wrap = document.createElement("div");
    wrap.id = SVG_FILTER_ID;
    wrap.setAttribute("aria-hidden", "true");
    wrap.style.cssText = "position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;";
    wrap.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" focusable="false">
      <defs>
        <filter id="lv-vd-sil-dark" color-interpolation-filters="sRGB">
          <feColorMatrix in="SourceGraphic" type="matrix" result="mask" values="
            0 0 0 0 0.085
            0 0 0 0 0.058
            0 0 0 0 0.039
            -8.305 -16.306 -3.167 0 26.556
          " />
          <feMorphology in="mask" operator="dilate" radius="3.5" result="closed1" />
          <feMorphology in="closed1" operator="erode" radius="3.5" result="closed2" />
          <feComposite in="mask" in2="closed2" operator="over" />
        </filter>
        <filter id="lv-vd-sil-light" color-interpolation-filters="sRGB">
          <feColorMatrix in="SourceGraphic" type="matrix" result="mask" values="
            0 0 0 0 0.255
            0 0 0 0 0.175
            0 0 0 0 0.112
            -8.305 -16.306 -3.167 0 26.556
          " />
          <feMorphology in="mask" operator="dilate" radius="3.5" result="closed1" />
          <feMorphology in="closed1" operator="erode" radius="3.5" result="closed2" />
          <feComposite in="mask" in2="closed2" operator="over" />
        </filter>
      </defs>
    </svg>`;
    document.body.appendChild(wrap);
  }

  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .handbook-dialog.hb-villagers-wide {
        width: min(940px, 94vw);
        max-height: min(86vh, 820px);
      }
      .handbook-dialog.hb-villagers-wide .handbook-tabs {
        overflow-y: hidden;
        flex-shrink: 0;
      }

      .vd-root {
        gap: 14px;
        padding: 14px 16px;
      }

      .vd-toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px 14px;
        padding-bottom: 10px;
        border-bottom: 1px solid var(--border-warm);
      }
      .vd-toolbar-title {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .vd-title-main {
        font-family: var(--font-journal-display);
        font-size: 14.5px;
        font-weight: 700;
        color: var(--text-main);
      }
      .vd-title-sub {
        font-size: 11.5px;
        color: var(--text-sub);
      }
      .vd-toolbar-controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .vd-filter-group {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .vd-chip {
        border: 1px solid var(--border-warm);
        background: var(--surface-chip);
        color: var(--text-sub);
        padding: 4px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        transition: border-color 0.12s ease, background 0.12s ease, color 0.12s ease;
      }
      .vd-chip:hover {
        border-color: var(--accent-gold);
        color: var(--text-main);
      }
      .vd-chip.active {
        background: var(--surface-active);
        border-color: var(--accent-gold);
        color: var(--text-main);
      }

      .vd-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 14px;
      }
      @media (max-width: 820px) {
        .vd-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
      @media (max-width: 520px) {
        .vd-grid {
          grid-template-columns: 1fr;
        }
      }

      .vd-card {
        display: flex;
        flex-direction: column;
        border: 1.5px solid var(--border-warm);
        background: var(--surface-chip);
        overflow: hidden;
        transition: border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
      }
      .vd-card-met {
        cursor: pointer;
      }
      .vd-card-met:hover {
        border-color: #b47e42;
        box-shadow: 0 6px 18px rgba(24, 14, 6, 0.24);
      }
      body:not(.theme-dark-scene) .vd-card-met:hover {
        background: #fcf4e3;
      }
      body.theme-dark-scene .vd-card-met:hover {
        border-color: #d0a25e;
        background: #33271e;
      }

      .vd-stage {
        position: relative;
        cursor: inherit;
        border: 0;
        width: 100%;
        padding: 10px 10px 8px;
        background: linear-gradient(180deg, rgba(164, 122, 68, 0.12) 0%, rgba(164, 122, 68, 0.03) 100%);
        border-bottom: 1px solid var(--border-warm);
      }
      body.theme-dark-scene .vd-stage {
        background: linear-gradient(180deg, rgba(20, 14, 9, 0.55) 0%, rgba(34, 25, 18, 0.35) 100%);
      }
      .vd-mat {
        width: 100%;
        aspect-ratio: 1 / 1;
        max-width: 236px;
        margin: 0 auto;
        background: #fbf6ec;
        border: 2px solid #8c6239;
        box-shadow:
          inset 0 0 0 1px rgba(255, 250, 238, 0.85),
          inset 0 0 18px rgba(96, 62, 26, 0.15),
          0 2px 6px rgba(32, 18, 6, 0.18);
        display: flex;
        align-items: center;
        justify-content: center;
        overflow: hidden;
        position: relative;
      }
      body.theme-dark-scene .vd-mat {
        border-color: #ad8249;
        box-shadow:
          inset 0 0 0 1px rgba(255, 248, 232, 0.72),
          inset 0 0 20px rgba(72, 46, 20, 0.18),
          0 3px 10px rgba(0, 0, 0, 0.36);
      }
      .vd-avatar-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        object-position: center top;
        display: block;
        image-rendering: auto;
      }
      /* Full portraits have matching top margins; crop only already-known residents. */
      .vd-half {
        position: absolute;
        top: 3%;
        height: 200%;
        max-width: none;
        width: auto;
        mix-blend-mode: multiply;
      }
      .vd-card-met .vd-mat {
        background: linear-gradient(120deg, #fff9ec, #f2ebd3 65%, #dedcc5);
      }
      .vd-card-met .vd-mat::after {
        content: "";
        position: absolute;
        inset: 4px;
        border: 1px solid #a873345e;
        outline: 2px solid #fffbeba0;
        pointer-events: none;
      }
      .vd-monogram {
        font-family: var(--font-journal-display);
        font-size: 42px;
        font-weight: 800;
        color: #7c542b;
      }
      .vd-stage-hint {
        position: absolute;
        left: 50%;
        bottom: 14px;
        transform: translateX(-50%);
        padding: 3px 10px;
        font-size: 11px;
        font-weight: 600;
        color: #fff6e5;
        background: rgba(44, 28, 16, 0.84);
        border: 1px solid rgba(216, 174, 112, 0.65);
        opacity: 0;
        pointer-events: none;
        white-space: nowrap;
        transition: opacity 0.15s ease;
      }
      .vd-card-met:hover .vd-stage-hint {
        opacity: 1;
      }

      /* 未相遇：暖纸烛光底 + SVG 透明去背人物真实剪影 */
      .vd-card-unmet {
        cursor: default;
        opacity: 0.86;
      }
      .vd-mat-unmet {
        background: radial-gradient(circle at 50% 42%, #efe2c8 0%, #d4be98 78%, #bfa57b 100%);
        border-color: #9b7c54;
      }
      body.theme-dark-scene .vd-mat-unmet {
        background: radial-gradient(circle at 50% 42%, #4a3a2c 0%, #31251b 74%, #221912 100%);
        border-color: #6b5239;
      }
      .vd-silhouette-img {
        filter: url(#lv-vd-sil-light);
        opacity: 0.92;
      }
      body.theme-dark-scene .vd-silhouette-img {
        filter: url(#lv-vd-sil-dark);
        opacity: 0.96;
      }
      .vd-unmet-seal {
        position: absolute;
        top: 16px;
        right: 16px;
        padding: 2px 7px;
        font-size: 10.5px;
        font-weight: 700;
        letter-spacing: 0.04em;
        color: #f6e7cc;
        background: rgba(54, 37, 24, 0.86);
        border: 1px solid rgba(196, 158, 102, 0.55);
      }

      .vd-body {
        padding: 10px 12px 11px;
        display: flex;
        flex-direction: column;
        gap: 5px;
        flex: 1;
        min-width: 0;
      }
      .vd-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      .vd-name {
        font-family: var(--font-journal-display);
        font-size: 15px;
        font-weight: 700;
        color: var(--text-main);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .vd-role {
        font-size: 12px;
        font-weight: 600;
        color: #185350;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      body.theme-dark-scene .vd-role {
        color: #8ad6ce;
      }
      .vd-progress {
        margin-top: 1px;
        height: 5px;
      }
      .vd-loc {
        font-size: 11.5px;
        line-height: 1.48;
        color: var(--text-sub);
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow: hidden;
        min-height: 34px;
        margin-top: 2px;
      }
      .vd-foot {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: auto;
        padding-top: 7px;
        border-top: 1px dashed rgba(154, 118, 72, 0.35);
      }
      .vd-dossier-cue {
        font-size: 11px;
        color: var(--text-sub);
      }
      .vd-locate-btn {
        padding: 3px 9px;
        font-size: 11.5px;
        white-space: nowrap;
      }
      .vd-away-tag {
        font-size: 11px;
        padding: 2px 8px;
        border: 1px solid var(--border-warm);
        color: var(--text-sub);
      }

      .vd-divider {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-top: 6px;
        padding-top: 12px;
        border-top: 1px dashed var(--border-warm);
        font-size: 12.5px;
        font-weight: 700;
        color: var(--text-sub);
      }
      .vd-empty {
        padding: 28px 12px;
        text-align: center;
        font-size: 13px;
        color: var(--text-sub);
      }

      /* 档案详情页：在加宽手册下提供更舒展的全身立绘展台 */
      .vd-dossier {
        grid-template-columns: minmax(280px, 340px) 1fr;
        gap: 18px;
      }
      @media (max-width: 720px) {
        .vd-dossier {
          grid-template-columns: 1fr;
        }
      }
      .vd-dossier-frame {
        position: relative;
        min-height: 400px;
        max-height: 540px;
      }
      .vd-dossier-img {
        max-height: 500px;
        image-rendering: auto;
        -webkit-backface-visibility: visible;
        backface-visibility: visible;
      }
      .vd-zoom-hint {
        position: absolute;
        right: 12px;
        bottom: 12px;
        padding: 3px 8px;
        font-size: 11px;
        color: #fff6e5;
        background: rgba(42, 27, 15, 0.78);
        border: 1px solid rgba(214, 174, 114, 0.55);
        pointer-events: none;
      }
    `;
    document.head.appendChild(style);
  }
}
