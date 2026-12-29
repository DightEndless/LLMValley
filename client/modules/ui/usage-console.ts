import type { UsageBucket, UsageSummaryReport } from "../../../src/server/usage-stats.ts";
import { el, showConfirmDialog } from "./title-dom.ts";

export interface CustomPricingParams {
  symbol: string;
  inputPerM: number;
  cachedInputPerM: number;
  outputPerM: number;
}

export interface UsageConsoleOptions {
  host: HTMLElement;
  setAllowance?: (slot: string, calls: number | null) => Promise<void>;
  fetchUsage: (pricingId: string, custom: CustomPricingParams | undefined, scope: string) => Promise<UsageSummaryReport>;
  requestShutdown: () => Promise<{ ok?: boolean; message?: string; error?: string }>;
  onNotify: (msg: string) => void;
}

export interface UsageConsoleHandle {
  refresh: () => Promise<void>;
}

function fmtNum(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString("zh-CN");
}

function fmtCost(symbol: string, cost: number): string {
  if (cost === 0) return `${symbol}0.00`;
  if (cost < 0.01) return `${symbol}${cost.toFixed(4)}`;
  return `${symbol}${cost.toFixed(3)}`;
}

const STYLE_ID = "lv-usage-console-style";
function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    .lv-uc-root select { max-width:100%; }
    .lv-uc-root .lv-uc-bar-left { min-width:0; width:100%; }
    .lv-uc-root .lv-uc-table { overflow-wrap:anywhere; }
    .lv-uc-root .lv-uc-rate { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin:8px 0; }
    .lv-uc-root .lv-uc-rate strong { flex:1 1 105px; overflow-wrap:anywhere; }
    .lv-uc-root { display: flex; flex-direction: column; gap: 14px; color: #3d2817; font-size: 13px; }
    .lv-uc-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; background: rgba(138, 98, 60, 0.1); border: 1px solid rgba(138, 98, 60, 0.28); border-radius: 10px; }
    .lv-uc-bar-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .lv-uc-custom-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 12px; background: #fffaf0; border: 1px dashed rgba(138, 98, 60, 0.42); border-radius: 10px; font-size: 12px; }
    .lv-uc-custom-bar[hidden] { display: none; }
    .lv-uc-custom-field { display: inline-flex; align-items: center; gap: 4px; color: #5c3d22; }
    .lv-uc-custom-input { width: 68px; padding: 4px 6px; border-radius: 6px; border: 1px solid #a8825a; background: #fff; color: #3d2817; font-size: 12px; }
    .lv-uc-select { padding: 5px 8px; border-radius: 6px; border: 1px solid #a8825a; background: #fffaf0; color: #3d2817; font-size: 12px; }
    .lv-uc-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; }
    .lv-uc-card { background: #fffaf0; border: 1px solid rgba(138, 98, 60, 0.3); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; }
    .lv-uc-card-label { font-size: 11px; color: #7c5c3e; }
    .lv-uc-card-val { font-size: 18px; font-weight: 700; color: #4a2e18; }
    .lv-uc-section-title { font-size: 13px; font-weight: 700; color: #4a2e18; margin: 4px 0 0; }
    .lv-uc-table { width: 100%; border-collapse: collapse; background: #fffaf0; border: 1px solid rgba(138, 98, 60, 0.25); border-radius: 8px; overflow: hidden; font-size: 12px; }
    .lv-uc-table th, .lv-uc-table td { padding: 7px 9px; text-align: left; border-bottom: 1px solid rgba(138, 98, 60, 0.16); }
    .lv-uc-table th { background: rgba(138, 98, 60, 0.12); color: #5c3d22; font-weight: 600; }
    .lv-uc-empty { padding: 14px; text-align: center; color: #7c5c3e; background: rgba(255, 250, 240, 0.7); border-radius: 8px; }
    .lv-uc-danger { background: #9c3d2e !important; color: #fff6e8 !important; border-color: #7a2c20 !important; }
    .lv-uc-danger:hover { background: #b54836 !important; }
  `;
  document.head.appendChild(style);
}

const CUSTOM_PRICING_KEY = "lv-custom-pricing:v1";

function loadCustomPricing(): CustomPricingParams {
  try {
    const raw = localStorage.getItem(CUSTOM_PRICING_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CustomPricingParams>;
      return {
        symbol: p.symbol === "$" ? "$" : "¥",
        inputPerM: Number.isFinite(p.inputPerM) ? Math.max(0, Number(p.inputPerM)) : 2,
        cachedInputPerM: Number.isFinite(p.cachedInputPerM) ? Math.max(0, Number(p.cachedInputPerM)) : 0.5,
        outputPerM: Number.isFinite(p.outputPerM) ? Math.max(0, Number(p.outputPerM)) : 8,
      };
    }
  } catch { /* ignore */ }
  return { symbol: "¥", inputPerM: 2, cachedInputPerM: 0.5, outputPerM: 8 };
}

function saveCustomPricing(p: CustomPricingParams): void {
  try {
    localStorage.setItem(CUSTOM_PRICING_KEY, JSON.stringify(p));
  } catch { /* ignore */ }
}

export function createUsageConsole(options: UsageConsoleOptions): UsageConsoleHandle {
  ensureStyles();
  let pricingId = "deepseek_standard";
  let customPricing = loadCustomPricing();

  const root = document.createElement("div");
  root.className = "lv-uc-root";

  const bar = document.createElement("div");
  bar.className = "lv-uc-bar";

  const barLeft = document.createElement("div");
  barLeft.className = "lv-uc-bar-left";
  const select = document.createElement("select");
  select.className = "lv-uc-select";
  select.setAttribute("aria-label", "计费单价预设");
  const btnRefresh = document.createElement("button");
  btnRefresh.type = "button";
  btnRefresh.className = "hud-btn";
  btnRefresh.textContent = "🔄 刷新统计";
  const scope = el("select", "", "lv-uc-select");
  scope.setAttribute("aria-label","用量范围");
  for (const [value, label] of [["all","全部存档"],["slot","当前存档"],["today","今天 · 全部存档"]] as const)
    scope.add(new Option(label, value));
  barLeft.append(scope, select, btnRefresh);

  const btnShutdown = document.createElement("button");
  btnShutdown.type = "button";
  btnShutdown.className = "hud-btn lv-uc-danger";
  btnShutdown.textContent = "保存并停止服务";
  bar.append(barLeft, btnShutdown);

  const customBar = document.createElement("div");
  customBar.className = "lv-uc-custom-bar";
  customBar.hidden = true;

  const makeCustomField = (label: string, control: HTMLElement): HTMLLabelElement => {
    const wrap = document.createElement("label");
    wrap.className = "lv-uc-custom-field";
    const span = document.createElement("span");
    span.textContent = label;
    wrap.append(span, control);
    return wrap;
  };

  const symSelect = document.createElement("select");
  symSelect.className = "lv-uc-select";
  for (const [val, txt] of [["¥", "¥ 人民币"], ["$", "$ 美元"]] as const) {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = txt;
    symSelect.appendChild(opt);
  }
  symSelect.value = customPricing.symbol;

  const makeNumInput = (val: number): HTMLInputElement => {
    const inp = document.createElement("input");
    inp.type = "number";
    inp.step = "0.01";
    inp.min = "0";
    inp.className = "lv-uc-custom-input";
    inp.value = String(val);
    return inp;
  };

  const inpIn = makeNumInput(customPricing.inputPerM);
  const inpCached = makeNumInput(customPricing.cachedInputPerM);
  const inpOut = makeNumInput(customPricing.outputPerM);

  const btnApplyCustom = document.createElement("button");
  btnApplyCustom.type = "button";
  btnApplyCustom.className = "hud-btn";
  btnApplyCustom.textContent = "应用单价";

  customBar.append(
    makeCustomField("币种", symSelect),
    makeCustomField("输入/M", inpIn),
    makeCustomField("缓存命中/M", inpCached),
    makeCustomField("输出/M", inpOut),
    btnApplyCustom,
  );

  const content = document.createElement("div");
  content.className = "lv-uc-root";

  root.append(bar, customBar, content);
  options.host.replaceChildren(root);

  const render = (report: UsageSummaryReport): void => {
    if (select.options.length === 0) {
      for (const p of report.presets) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = p.label;
        select.appendChild(opt);
      }
    }
    select.value = report.preset.id;
    const sym = report.preset.symbol;

    content.replaceChildren();
    if (report.activeSlot && options.setAllowance) {
      const slot = report.activeSlot;
      const limit = el("div", "", "lv-uc-bar");
      const remaining = report.callAllowance;
      const count = el("input", "", "lv-uc-custom-input");
      count.type = "number"; count.min = "1"; count.step = "1"; count.placeholder = "次数";
      count.setAttribute("aria-label","从现在起允许调用的次数");
      const apply = el("button", "设置余量", "hud-btn");
      const clear = el("button", "取消限制", "hud-btn");
      clear.hidden = remaining == null;
      const save = async (calls: number | null) => {
        if (calls !== null && (!Number.isSafeInteger(calls) || calls < 1)) return options.onNotify("请输入正整数次数");
        apply.disabled = clear.disabled = true;
        try {
          await options.setAllowance!(slot, calls);
          options.onNotify(calls === null ? "已取消限制，暂停的小镇需手动继续" : "已设置余量，暂停的小镇需手动继续");
          await refresh();
        } catch (e) { options.onNotify(e instanceof Error ? e.message : "设置失败"); }
        finally { apply.disabled = clear.disabled = false; }
      };
      apply.onclick = () => void save(count.valueAsNumber);
      clear.onclick = () => void save(null);
      limit.append(el("strong", "本次游玩 · " + (remaining == null ? "未限次" : "剩余 " + remaining + " 次")), count, apply, clear,
        el("span", "居民、镇民和日记共用次数，用完暂停。重载存档后重置。服装设计、连通测试、外部助手和服务商重试另计。"));
      content.append(limit);
    } else if (scope.value === "slot") {
      content.append(el("p", "进入小镇后可查看该存档的用量。"));
    }
    content.append(el("span", "最近 20 份会话日志 · 今天按服务器日期。以下统一按所选单价试算，并非账单。"));
    const { calls, missingUsage, externalResults } = report.total;
    if (missingUsage || externalResults) {
      const gaps = [];
      if (missingUsage) gaps.push(`${missingUsage} 次调用未返回用量`);
      if (externalResults) gaps.push(`外部驱动返回 ${externalResults} 次，无法统计其 Token`);
      content.append(el("p", gaps.join("；") + "。仅汇总已回报的用量。"));
    }
    const coverage = (row: UsageBucket) => {
      const direct = row.calls + row.missingUsage;
      return [direct ? `${row.calls}/${direct}` : "", row.externalResults ? `外部 ×${row.externalResults}` : ""].filter(Boolean).join(" · ");
    };
    const cards = document.createElement("div");
    cards.className = "lv-uc-cards";
    const cardData: Array<[string, string]> = [
      ["已回报 / 调用", `${calls} / ${calls + missingUsage}`],
      ["已知 Token", calls ? fmtNum(report.total.totalTokens) : "—"],
      ["输入缓存命中", report.total.promptTokens ? `${report.total.cacheHitPct}%` : "—"],
      ["已知用量试算", calls ? fmtCost(sym, report.total.estimatedCost) : "—"],
    ];
    for (const [label, val] of cardData) {
      const c = document.createElement("div");
      c.className = "lv-uc-card";
      const l = document.createElement("span");
      l.className = "lv-uc-card-label";
      l.textContent = label;
      const v = document.createElement("strong");
      v.className = "lv-uc-card-val";
      v.textContent = val;
      c.append(l, v);
      cards.appendChild(c);
    }
    content.appendChild(cards);

    const resTitle = document.createElement("div");
    resTitle.className = "lv-uc-section-title";
    resTitle.textContent = "按居民 / 通道用量";
    content.appendChild(resTitle);

    if (report.byResident.length === 0) {
      const empty = document.createElement("div");
      empty.className = "lv-uc-empty";
      empty.textContent = "暂无模型调用记录。";
      content.appendChild(empty);
    } else {
      const table = document.createElement("table");
      table.className = "lv-uc-table";
      table.innerHTML =
        "<thead><tr><th>居民 / 通道</th><th>已回报 / 调用</th><th>已知 Token</th><th>缓存命中</th><th>估算费用</th></tr></thead>";
      const tbody = document.createElement("tbody");
      for (const row of report.byResident) {
        const tr = document.createElement("tr");
        const cells = [
          row.botName,
          coverage(row),
          row.calls ? fmtNum(row.totalTokens) : row.externalResults ? "不可见" : "未返回",
          row.promptTokens ? `${row.cacheHitPct}%` : "—",
          row.calls ? fmtCost(sym, row.estimatedCost) : "—",
        ];
        for (const text of cells) {
          const td = document.createElement("td");
          td.textContent = text;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      content.appendChild(table);
    }

    if (report.byModel.length > 0) {
      const modelTitle = document.createElement("div");
      modelTitle.className = "lv-uc-section-title";
      modelTitle.textContent = "按模型统计 · 统一单价试算";
      content.appendChild(modelTitle);

      const table = document.createElement("table");
      table.className = "lv-uc-table";
      table.innerHTML =
        "<thead><tr><th>模型名称</th><th>已回报 / 调用</th><th>输入 / 输出</th><th>缓存命中</th><th>估算费用</th></tr></thead>";
      const tbody = document.createElement("tbody");
      for (const row of report.byModel) {
        const tr = document.createElement("tr");
        const cells = [
          row.model,
          coverage(row),
          row.calls ? `${fmtNum(row.promptTokens)} / ${fmtNum(row.completionTokens)}` : "—",
          row.promptTokens ? `${row.cacheHitPct}%` : "—",
          row.calls ? fmtCost(sym, row.estimatedCost) : "—",
        ];
        for (const text of cells) {
          const td = document.createElement("td");
          td.textContent = text;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);
      content.appendChild(table);
      const rates = el("details");
      const subtotal = el("summary");
      rates.append(subtotal, el("p", "逐模型填写每百万 Token 的输入、缓存命中、输出单价。币种跟随上方选择，仅保存在此设备。空白不计价。"));
      const values = new Map<string, number>();
      const update = () => {
        const sum = [...values.values()].reduce((a,b) => a+b, 0);
        subtotal.textContent = "分模型计价 · " + (values.size ? fmtCost(sym, sum) : "—") + "（" + (report.byModel.length-values.size) + " 项未计价）";
      };
      for (const row of report.byModel) {
        if (row.model === "unknown" || !row.calls) continue;
        const line = el("div", "", "lv-uc-rate");
        const cost = el("span");
        line.append(el("strong", row.model));
        const fields = ["输入","命中","输出"].map((name,i) => {
          const input = el("input","","lv-uc-custom-input");
          input.type = "number"; input.min = "0"; input.step = "any"; input.placeholder = name;
          input.setAttribute("aria-label",row.model + " " + name + "单价");
          const key = "valley-rate:" + sym + ":" + row.model + ":" + i;
          input.value = localStorage.getItem(key) ?? "";
          input.oninput = () => { localStorage.setItem(key, input.value); recalculate(); };
          line.append(input);
          return input;
        });
        function recalculate() {
          const prices = fields.map(f => f.valueAsNumber);
          if (prices.every(v => Number.isFinite(v) && v >= 0)) {
            const result = (row.uncachedPromptTokens * prices[0]! + row.cachedPromptTokens * prices[1]! + row.completionTokens * prices[2]!) / 1e6;
            values.set(row.model, result);
            cost.textContent = fmtCost(sym, result);
          } else {
            values.delete(row.model);
            cost.textContent = "未计价";
          }
          update();
        }
        recalculate();
        line.append(cost);
        rates.append(line);
      }
      update();
      content.append(rates);
    }
  };

  const refresh = async (): Promise<void> => {
    btnRefresh.disabled = true;
    customBar.hidden = pricingId !== "custom";
    try {
      const report = await options.fetchUsage(
        pricingId,
        pricingId === "custom" ? customPricing : undefined, scope.value,
      );
      render(report);
    } catch {
      content.replaceChildren();
      const empty = document.createElement("div");
      empty.className = "lv-uc-empty";
      empty.textContent = "读取用量日志失败，请稍后重试。";
      content.appendChild(empty);
    } finally {
      btnRefresh.disabled = false;
    }
  };

  const applyCustomAndRefresh = (): void => {
    customPricing = {
      symbol: symSelect.value === "$" ? "$" : "¥",
      inputPerM: Math.max(0, Number(inpIn.value) || 0),
      cachedInputPerM: Math.max(0, Number(inpCached.value) || 0),
      outputPerM: Math.max(0, Number(inpOut.value) || 0),
    };
    saveCustomPricing(customPricing);
    void refresh();
  };

  btnApplyCustom.addEventListener("click", applyCustomAndRefresh);
  symSelect.addEventListener("change", applyCustomAndRefresh);

  scope.addEventListener("change", () => void refresh());
  select.addEventListener("change", () => {
    pricingId = select.value;
    customBar.hidden = pricingId !== "custom";
    void refresh();
  });
  btnRefresh.addEventListener("click", () => {
    void refresh();
  });
  btnShutdown.addEventListener("click", () => {
    showConfirmDialog(
      "保存进度并停止游戏服务？所有已连接的设备都会断开。",
      () => {
        btnShutdown.disabled = true;
        void options.requestShutdown().then((res) => {
          options.onNotify(res.message || "已保存并关闭本地服务，可以安全关闭此页面。");
        }).catch((err) => {
          btnShutdown.disabled = false;
          options.onNotify(err instanceof Error ? err.message : "未能确认保存结果，请检查连接。");
        });
      },
    );
  });

  return { refresh };
}
