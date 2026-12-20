import type { DigestCursor, DigestItem, DigestTarget } from "../../../src/core/catchup-digest.ts";
import {
  CatchupTracker,
  catchupStorageKey,
  parseCatchupReply,
  parseCursor,
  readCatchupCursor,
  type CatchupReply,
} from "./catchup-tracker.ts";

export interface CatchupCardOptions {
  scope: string;
  fetchCatchup: (cursor: DigestCursor) => Promise<unknown>;
  onFocusTarget: (target: DigestTarget) => void;
}

export interface CatchupCardHandle {
  sync: (slot: string | undefined, cursor: unknown, started: boolean) => void;
  openManual: () => void;
  dispose: () => void;
}

const STYLE_ID = "lv-catchup-card-style";

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .lv-catchup-overlay {
      position: fixed;
      right: 18px;
      top: 66px;
      width: min(370px, calc(100vw - 36px));
      max-height: min(68vh, 520px);
      display: none;
      flex-direction: column;
      background: linear-gradient(180deg, rgba(58, 39, 25, 0.96), rgba(42, 28, 18, 0.96));
      border: 2px solid #8a623c;
      border-radius: 12px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.45);
      color: #f6e7cc;
      z-index: 950;
      overflow: hidden;
      font-family: inherit;
    }
    .lv-catchup-overlay.open { display: flex; }
    .lv-catchup-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      background: rgba(96, 65, 38, 0.55);
      border-bottom: 1px solid rgba(212, 169, 108, 0.35);
      font-weight: 700;
      font-size: 14px;
    }
    .lv-catchup-close {
      background: rgba(255, 236, 200, 0.12);
      border: 1px solid rgba(212, 169, 108, 0.4);
      color: #f6e7cc;
      border-radius: 6px;
      padding: 2px 8px;
      cursor: pointer;
      font-size: 12px;
    }
    .lv-catchup-close:hover { background: rgba(255, 236, 200, 0.24); }
    .lv-catchup-body {
      padding: 10px 12px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .lv-catchup-empty {
      font-size: 13px;
      color: #d7be98;
      padding: 12px 4px;
      text-align: center;
    }
    .lv-catchup-item {
      background: rgba(255, 241, 214, 0.08);
      border: 1px solid rgba(212, 169, 108, 0.28);
      border-radius: 8px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .lv-catchup-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      color: #d7b887;
    }
    .lv-catchup-text {
      font-size: 13px;
      line-height: 1.45;
      color: #fff3dc;
    }
    .lv-catchup-jump {
      align-self: flex-start;
      background: rgba(196, 134, 66, 0.26);
      border: 1px solid rgba(232, 184, 112, 0.55);
      color: #ffe9be;
      border-radius: 6px;
      padding: 3px 9px;
      font-size: 12px;
      cursor: pointer;
    }
    .lv-catchup-jump:hover { background: rgba(196, 134, 66, 0.45); }
    .lv-catchup-footer {
      padding: 8px 12px;
      border-top: 1px solid rgba(212, 169, 108, 0.25);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11px;
      color: #cbb089;
    }
  `;
  document.head.appendChild(style);
}

export function createCatchupCard(options: CatchupCardOptions): CatchupCardHandle {
  ensureStyles();

  const panel = document.createElement("aside");
  panel.className = "lv-catchup-overlay";
  panel.setAttribute("aria-label", "离开后发生了什么");

  const header = document.createElement("div");
  header.className = "lv-catchup-header";
  const title = document.createElement("span");
  title.textContent = "📌 离开后发生了什么";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "lv-catchup-close";
  closeBtn.textContent = "知道了";
  header.append(title, closeBtn);

  const body = document.createElement("div");
  body.className = "lv-catchup-body";

  const footer = document.createElement("div");
  footer.className = "lv-catchup-footer";
  const footerNote = document.createElement("span");
  footerNote.textContent = "点击地点标签可一键定位";
  const refreshBtn = document.createElement("button");
  refreshBtn.type = "button";
  refreshBtn.className = "lv-catchup-close";
  refreshBtn.textContent = "刷新";
  footer.append(footerNote, refreshBtn);

  panel.append(header, body, footer);
  document.body.appendChild(panel);

  let tracker: CatchupTracker | null = null;
  let lastReply: CatchupReply | null = null;
  let disposed = false;

  const saveCursor = (slot: string, cursor: DigestCursor): void => {
    try {
      localStorage.setItem(catchupStorageKey(options.scope, slot), JSON.stringify(cursor));
    } catch {
      // ignore storage quota errors
    }
  };

  const renderReply = (reply: CatchupReply | null, errorMsg?: string): void => {
    body.replaceChildren();
    if (errorMsg) {
      const p = document.createElement("div");
      p.className = "lv-catchup-empty";
      p.textContent = errorMsg;
      body.appendChild(p);
      return;
    }
    const items: DigestItem[] = reply?.items ?? [];
    if (items.length === 0) {
      const p = document.createElement("div");
      p.className = "lv-catchup-empty";
      p.textContent = "这段时间小镇风平浪静，暂无特别动态。";
      body.appendChild(p);
      return;
    }
    for (const item of items) {
      const card = document.createElement("div");
      card.className = "lv-catchup-item";
      const meta = document.createElement("div");
      meta.className = "lv-catchup-meta";
      const daySpan = document.createElement("span");
      daySpan.textContent = `第 ${item.day} 天`;
      const typeSpan = document.createElement("span");
      const labels: Record<string, string> = {
        mail: "新来信", mine_delve: "矿洞探险", world_tree_climb: "攀登世界树",
        machine_collection: "取货记录", relationship_fact: "邻里往来",
        shared_activity_completed: "约定完成", shared_activity_missed: "错过约定",
      };
      typeSpan.textContent = labels[item.type] ?? "重要变化";
      meta.append(daySpan, typeSpan);

      const text = document.createElement("div");
      text.className = "lv-catchup-text";
      text.textContent = item.text;

      const jump = document.createElement("button");
      jump.type = "button";
      jump.className = "lv-catchup-jump";
      jump.textContent = `📍 ${item.target.label}`;
      jump.addEventListener("click", () => {
        options.onFocusTarget(item.target);
      });

      card.append(meta, text, jump);
      body.appendChild(card);
    }
    footerNote.textContent = reply?.truncated ? "已精选最近 8 条重点变化" : "点击地点标签可一键定位";
  };

  const triggerFetch = (manual: boolean): void => {
    if (!tracker || disposed) return;
    const req = tracker.request(manual);
    if (!req) {
      if (manual) {
        renderReply(lastReply);
        panel.classList.add("open");
      }
      return;
    }
    void options
      .fetchCatchup(req.cursor)
      .then((raw) => {
        if (!tracker || disposed) return;
        const reply = parseCatchupReply(raw, req.slot);
        if (!tracker.succeed(req, reply)) return;
        lastReply = reply;
        if (reply.items.length > 0 || manual) {
          renderReply(reply);
          panel.classList.add("open");
        } else {
          tracker.acknowledge();
          saveCursor(tracker.slot, tracker.cursor);
        }
      })
      .catch((err) => {
        if (!tracker || disposed) return;
        tracker.fail(req);
        if (manual) {
          renderReply(null, err instanceof Error ? err.message : "加载回顾失败，请稍后重试。");
          panel.classList.add("open");
        }
      });
  };

  const acknowledgeAndClose = (): void => {
    panel.classList.remove("open");
    if (tracker) {
      tracker.acknowledge();
      saveCursor(tracker.slot, tracker.cursor);
    }
  };

  closeBtn.addEventListener("click", acknowledgeAndClose);
  refreshBtn.addEventListener("click", () => {
    if (!tracker) return;
    tracker.reply = null;
    triggerFetch(true);
  });

  const onVisibility = (): void => {
    if (!tracker || disposed) return;
    if (document.visibilityState === "hidden") {
      tracker.leave();
      saveCursor(tracker.slot, tracker.cursor);
    } else {
      tracker.activity(Date.now());
      triggerFetch(false);
    }
  };

  const onUserInput = (): void => {
    if (!tracker || disposed || document.visibilityState === "hidden") return;
    const wasAway = tracker.away;
    tracker.activity(Date.now());
    if (wasAway) triggerFetch(false);
  };

  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pointerdown", onUserInput, { passive: true });
  window.addEventListener("keydown", onUserInput, { passive: true });

  return {
    sync(slot: string | undefined, rawCursor: unknown, started: boolean): void {
      if (disposed || !started || !slot) return;
      const current = parseCursor(rawCursor);
      if (!current) return;
      const now = Date.now();
      if (!tracker || tracker.slot !== slot) {
        tracker?.dispose();
        let saved: DigestCursor | null = null;
        try {
          saved = readCatchupCursor(localStorage.getItem(catchupStorageKey(options.scope, slot)));
        } catch {
          saved = null;
        }
        tracker = new CatchupTracker(
          options.scope,
          slot,
          current,
          saved,
          now,
          document.visibilityState !== "hidden",
        );
        lastReply = null;
        if (!saved) {
          saveCursor(slot, tracker.cursor);
        } else {
          triggerFetch(false);
        }
        return;
      }
      tracker.sync(current, now);
      if (!tracker.pending && !tracker.away) {
        saveCursor(slot, tracker.cursor);
      }
    },
    openManual(): void {
      if (!tracker) {
        renderReply(null, "请先进入小镇后再查看回顾。");
        panel.classList.add("open");
        return;
      }
      tracker.reply = null;
      triggerFetch(true);
    },
    dispose(): void {
      disposed = true;
      tracker?.dispose();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointerdown", onUserInput);
      window.removeEventListener("keydown", onUserInput);
      panel.remove();
    },
  };
}
