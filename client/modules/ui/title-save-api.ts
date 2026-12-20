import type { StoredAppearance } from "../../../src/character/appearance.ts";
export interface TitleSave {
  slot: string;
  day: number;
  season: string;
  weather: string;
  savedAt: string | number;
  bots: string[];
  townName?: string;
  residents?: { name: string; appearance: StoredAppearance }[];
}
export type SaveReply = Record<string, unknown> & { ok: true };
export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function parseSaves(value: unknown) {
  if (!record(value) || value.ok !== true || !Array.isArray(value.saves)) throw new Error("存档列表格式不正确，请刷新后重试。");
  const saves: TitleSave[] = [];
  for (const row of value.saves) {
    if (!record(row) || typeof row.slot !== "string") continue;
    const residents = Array.isArray(row.residents) ? row.residents.filter((r): r is { name: string; appearance: StoredAppearance } => record(r) && typeof r.name === "string" && record(r.appearance)) : undefined;
    saves.push({
      slot: row.slot, day: typeof row.day === "number" ? row.day : 1,
      season: typeof row.season === "string" ? row.season : "未知季节",
      weather: typeof row.weather === "string" ? row.weather : "未知天气",
      savedAt: typeof row.savedAt === "string" || typeof row.savedAt === "number" ? row.savedAt : "",
      bots: Array.isArray(row.bots) ? row.bots.filter((name): name is string => typeof name === "string") : [],
      townName: typeof row.townName === "string" ? row.townName : undefined, residents,
    });
  }
  return { currentSlot: typeof value.currentSlot === "string" ? value.currentSlot : null, saves: sortSaves(saves),
    recovery: Array.isArray(value.recovery) ? value.recovery.filter((s): s is string => typeof s === "string") : [] };
}
export function sortSaves(saves: readonly TitleSave[]): TitleSave[] {
  const time = (save: TitleSave) => new Date(save.savedAt).getTime() || 0;
  return [...saves].sort((a, b) => time(b) - time(a) || a.slot.localeCompare(b.slot, "en"));
}
export function readableSaveError(error: unknown): string {
  if (error instanceof Error && error.name === "AbortError") return "操作已取消，未确认结果前请先刷新存档列表。";
  if (error instanceof TypeError) return "无法连接本地小镇服务，请确认服务仍在运行，再刷新重试。";
  return error instanceof Error ? error.message : "操作未完成，请刷新存档列表后重试。";
}
export async function requestSaveApi(apiFetch: typeof fetch, action: "list" | "new" | "demo" | "load" | "rename" | "delete" | "export" | "import" | "settings" | "history", payload?: unknown, signal?: AbortSignal): Promise<SaveReply> {
  const body = action === "list" ? undefined : JSON.stringify(payload ?? {});
  if (action === "import" && new TextEncoder().encode(body).byteLength > MAX_IMPORT_BYTES) throw new Error("JSON 备份及请求内容不能超过 8 MB。");
  let response: Response;
  try {
    response = await apiFetch(action === "list" ? "/api/saves" : `/api/saves/${action}`, {
      method: action === "list" ? "GET" : "POST", signal,
      ...(action === "list" ? {} : { headers: { "Content-Type": "application/json" }, body }),
    });
  } catch (error) { throw new Error(readableSaveError(error)); }
  let data: unknown;
  try { data = await response.json(); }
  catch { throw new Error(`小镇服务返回了无法读取的内容（HTTP ${response.status}），请刷新后重试。`); }
  if (!response.ok || !record(data) || data.ok !== true) {
    const hints: Record<number, string> = { 400: "提交内容不符合要求，请检查填写项。", 404: "此存档已不存在，请刷新列表。", 409: "存档标识已被占用或世界正在切换，请换一个标识或刷新重试。", 413: "备份文件过大，无法导入。", 500: "本地服务处理失败，请保留草稿并重试。" };
    const detail = record(data) && typeof data.error === "string" ? data.error.slice(0, 300) : "";
    throw new Error([hints[response.status] ?? "操作未成功，请检查本地服务后重试。", detail].filter(Boolean).join(" "));
  }
  return data as SaveReply;
}
export function enteredSlot(reply: SaveReply, fallback?: string): string {
  const slot = typeof reply.slot === "string" ? reply.slot : typeof reply.currentSlot === "string" ? reply.currentSlot : fallback;
  if (!slot?.trim()) throw new Error("世界已响应，但未返回存档标识。请刷新存档列表后从「继续小镇」进入。");
  return slot;
}
export function parseImport(text: string): unknown {
  let payload: unknown;
  try { payload = JSON.parse(text); }
  catch { throw new Error("备份不是有效的 JSON 文件，请选择通过存档导出的备份。"); }
  if (!record(payload)) throw new Error("备份须为 JSON 对象，不能是数组、文本或空值。");
  // Accept both the exported payload and a saved API envelope; do not strip old save schema fields.
  if (payload.ok === true && Object.hasOwn(payload, "payload")) {
    if (!record(payload.payload)) throw new Error("备份中的 payload 不正确。");
    return payload.payload;
  }
  return payload;
}
