// ============================================================
// 明信片摄影模式（Photo Mode）：隐藏 HUD、自由构图、导出带火漆印章明信片 PNG
// ============================================================
import { canAnimate } from "./journal-motion.ts";

export interface PostcardMeta {
  townName: string;
  day: number;
  season: string;
  weather: string;
  locationLabel: string;
}

export interface PhotoModeOptions {
  captureFrame: () => string | null;
  getMeta: () => PostcardMeta;
  onShutter?: () => void;
  onNotify: (msg: string) => void;
}

export interface PhotoModeHandle {
  isActive: () => boolean;
  enter: () => void;
  exit: () => void;
  toggle: () => void;
  snapPostcard: () => Promise<boolean>;
  dispose: () => void;
}

const SEASON_CN: Record<string, string> = {
  spring: "春",
  summer: "夏",
  autumn: "秋",
  winter: "冬",
};

const WEATHER_CN: Record<string, string> = {
  sunny: "晴朗",
  cloudy: "多云",
  rain: "小雨",
  storm: "雷雨",
  snow: "飘雪",
};

export function formatPostcardCaption(meta: PostcardMeta): { title: string; subtitle: string; filename: string } {
  const seasonLabel = SEASON_CN[meta.season] ?? meta.season;
  const weatherLabel = WEATHER_CN[meta.weather] ?? meta.weather;
  const title = `${meta.townName || "拉拉米山谷"} · LLM Valley`;
  const subtitle = `第 ${meta.day} 天 · ${seasonLabel} · ${weatherLabel} · ${meta.locationLabel}`;
  const safeDay = Math.max(1, Math.floor(meta.day || 1));
  return { title, subtitle, filename: `llm-valley-day${safeDay}-postcard.png` };
}

const STYLE_ID = "lv-photo-mode-style";
function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    body.photo-mode .hud-layer,
    body.photo-mode #plot-tooltip,
    body.photo-mode .lv-catchup-overlay {
      visibility: hidden;
      pointer-events: none !important;
    }
    .lv-photo-bar {
      position: fixed;
      left: 50%;
      bottom: 22px;
      transform: translateX(-50%);
      z-index: 1500;
      display: none;
      align-items: center;
      gap: 10px;
      padding: 8px 14px;
      border-radius: 999px;
      background: rgba(44, 30, 19, 0.9);
      border: 2px solid #9e7448;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
      color: #f9ebd2;
      font-size: 13px;
    }
    body.photo-mode .lv-photo-bar { display: flex; }
    .lv-photo-print {
      display: none;
      position: fixed;
      bottom: 112px;
      right: 4vw;
      width: min(340px, 47vw);
      max-height: 52vh;
      object-fit: contain;
      z-index: 1501;
      pointer-events: none;
      box-shadow: 0 9px 23px #321d0d70;
    }
    body.photo-mode .lv-photo-print:not([hidden]) { display: block; }
    @media (max-width: 560px) {
      .lv-photo-bar { padding: 5px 8px; gap: 4px; }
      .lv-photo-bar span { display: none; }
      .lv-photo-bar button { white-space: nowrap; }
    }
    .lv-photo-flash {
      position: fixed;
      inset: 0;
      z-index: 1600;
      background: #fff9ec;
      opacity: 0;
      pointer-events: none;
      transition: opacity 260ms ease;
    }
  `;
  document.head.appendChild(style);
}

export function createPhotoMode(options: PhotoModeOptions): PhotoModeHandle {
  ensureStyles();
  let active = false;

  const bar = document.createElement("div");
  bar.className = "lv-photo-bar";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "明信片摄影模式");

  const hint = document.createElement("span");
  hint.textContent = "📷 自由拖动/滚轮构图";
  hint.style.cssText = "font-size:12px;color:#dfc59e;";

  const btnSnap = document.createElement("button");
  btnSnap.type = "button";
  btnSnap.className = "hud-btn primary-submit";
  btnSnap.textContent = "📸 拍一张明信片";

  const btnExit = document.createElement("button");
  btnExit.type = "button";
  btnExit.className = "hud-btn";
  btnExit.textContent = "退出 (P / Esc)";

  bar.append(hint, btnSnap, btnExit);
  document.body.appendChild(bar);

  const flash = document.createElement("div");
  flash.className = "lv-photo-flash";
  const print = new Image();
  print.className = "lv-photo-print";
  print.hidden = true;
  document.body.append(flash, print);
  let hideTimer: number | undefined;
  const clearPrint = (): void => {
    window.clearTimeout(hideTimer);
    print.hidden = true;
    print.removeAttribute("src");
  };
  const showPrint = (src: string, alt: string): void => {
    clearPrint();
    print.src = src;
    print.alt = alt;
    print.hidden = false;
    if (canAnimate()) {
      print.getAnimations().forEach(item => item.cancel());
      print.animate([
        { opacity: 0, transform: "translateY(44px) rotate(7deg) scale(.86)" },
        { opacity: 1, transform: "translateY(-3px) rotate(-4deg)", offset: .18 },
        { opacity: 1, transform: "rotate(-3deg)", offset: .82 },
        { opacity: 0, transform: "translateY(15px) rotate(-2deg)" },
      ], { duration: 2100, easing: "linear", fill: "none" });
    }
    hideTimer = window.setTimeout(clearPrint, 2100);
  };

  const triggerFlash = (): void => {
    if (!canAnimate()) return;
    flash.style.transition = "none";
    flash.style.opacity = "0.32";
    void flash.offsetWidth;
    flash.style.transition = "opacity 280ms ease";
    flash.style.opacity = "0";
  };

  const enter = (): void => {
    if (document.body.classList.contains("title-active")) return;
    active = true;
    document.body.classList.add("photo-mode");
  };

  const exit = (): void => {
    active = false;
    clearPrint();
    document.body.classList.remove("photo-mode");
  };

  const snapPostcard = async (): Promise<boolean> => {
    const rawUrl = options.captureFrame();
    if (!rawUrl) {
      options.onNotify("无法截取 3D 画面，请稍后重试。");
      return false;
    }
    options.onShutter?.();
    triggerFlash();

    const meta = options.getMeta();
    const { title, subtitle, filename } = formatPostcardCaption(meta);

    return new Promise<boolean>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const pad = 34;
        const footerH = 74;
        const outW = img.width + pad * 2;
        const outH = img.height + pad * 2 + footerH;
        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        if (!ctx) { resolve(false); return; }

        // 暖纸明信片底色与外框
        ctx.fillStyle = "#fbf4e4";
        ctx.fillRect(0, 0, outW, outH);
        ctx.strokeStyle = "#8a623c";
        ctx.lineWidth = 4;
        ctx.strokeRect(10, 10, outW - 20, outH - 20);
        ctx.strokeStyle = "rgba(138, 98, 60, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(18, 18, outW - 36, outH - 36);

        // 3D 画面本体
        ctx.drawImage(img, pad, pad, img.width, img.height);
        ctx.strokeStyle = "rgba(92, 62, 34, 0.45)";
        ctx.lineWidth = 2;
        ctx.strokeRect(pad, pad, img.width, img.height);

        // 底部标题与日期地点印章
        const textY = pad + img.height + 34;
        ctx.fillStyle = "#4a2e18";
        ctx.font = "bold 22px 'Microsoft YaHei', sans-serif";
        ctx.fillText(title, pad + 6, textY);

        ctx.fillStyle = "#7a5738";
        ctx.font = "15px 'Microsoft YaHei', sans-serif";
        ctx.fillText(subtitle, pad + 6, textY + 26);

        // 右下角复古火漆印章
        const sealX = outW - pad - 34;
        const sealY = pad + img.height + 40;
        ctx.beginPath();
        ctx.arc(sealX, sealY, 24, 0, Math.PI * 2);
        ctx.fillStyle = "#a33b2e";
        ctx.fill();
        ctx.strokeStyle = "#e8c488";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = "#fbead2";
        ctx.font = "bold 11px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("LLM", sealX, sealY - 1);
        ctx.fillText("VALLEY", sealX, sealY + 12);

        const a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = filename;
        a.click();
        if (active) showPrint(a.href, subtitle);
        options.onNotify(`已保存明信片：${filename}`);
        resolve(true);
      };
      img.onerror = () => {
        options.onNotify("明信片合成失败，请稍后重试。");
        resolve(false);
      };
      img.src = rawUrl;
    });
  };

  btnSnap.addEventListener("click", () => { void snapPostcard(); });
  btnExit.addEventListener("click", exit);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.repeat || e.isComposing || e.keyCode === 229 ||
        document.querySelector(".modal-backdrop.open, dialog[open], .lv-confirm-backdrop")) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (document.body.classList.contains("title-active")) return;
    if (e.key === "p" || e.key === "P") {
      e.preventDefault();
      if (active) exit(); else enter();
    } else if (e.key === "Escape" && active) {
      e.preventDefault();
      exit();
    }
  };
  window.addEventListener("keydown", onKeyDown);

  return {
    isActive: () => active,
    enter,
    exit,
    toggle: () => { if (active) exit(); else enter(); },
    snapPostcard,
    dispose(): void {
      exit();
      window.removeEventListener("keydown", onKeyDown);
      bar.remove();
      flash.remove();
      print.remove();
    },
  };
}
