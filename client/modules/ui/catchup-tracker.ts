import type { DigestCursor, DigestItem } from "../../../src/core/catchup-digest.ts";

export const CATCHUP_IDLE_MS = 60_000;
export interface CatchupReply {
  ok: true;
  slot: string;
  cursor: DigestCursor;
  items: DigestItem[];
  truncated: boolean;
  reset: boolean;
}
export interface CatchupRequest { epoch: number; slot: string; cursor: DigestCursor }

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function parseCursor(value: unknown): DigestCursor | null {
  if (!record(value) || typeof value.time !== "number" || !Number.isFinite(value.time) || value.time < 0
    || !Number.isSafeInteger(value.seq) || (value.seq as number) < -1
    || !Array.isArray(value.mailIds) || !value.mailIds.every((id) => typeof id === "string")) return null;
  // Project only the public cursor. Never persist response items or arbitrary server fields.
  return { time: value.time, seq: value.seq as number, mailIds: [...value.mailIds] as string[] };
}
export function copyCursor(cursor: DigestCursor): DigestCursor {
  return { time: cursor.time, seq: cursor.seq, mailIds: [...cursor.mailIds] };
}
export function catchupStorageKey(scope: string, slot: string): string {
  // The caller supplies a credential-free API origin/base, never an API token.
  return `lv-catchup:v1:${JSON.stringify([scope, slot])}`;
}
export function readCatchupCursor(text: string | null): DigestCursor | null {
  try { return text === null ? null : parseCursor(JSON.parse(text)); }
  catch { return null; }
}
export function parseCatchupReply(value: unknown, slot: string): CatchupReply {
  const invalid = () => new Error("回顾数据格式不完整，原来的离开记录已保留，请重试。");
  if (!record(value) || value.ok !== true || value.slot !== slot || !Array.isArray(value.items)
    || typeof value.reset !== "boolean" || typeof value.truncated !== "boolean") throw invalid();
  const cursor = parseCursor(value.cursor);
  if (!cursor) throw invalid();
  const items: DigestItem[] = [];
  for (const item of value.items) {
    if (!record(item) || typeof item.id !== "string" || !Number.isSafeInteger(item.day)
      || typeof item.type !== "string" || typeof item.text !== "string"
      || (item.at !== undefined && (typeof item.at !== "number" || !Number.isFinite(item.at)))
      || !record(item.target) || typeof item.target.label !== "string"
      || (item.target.botId !== undefined && typeof item.target.botId !== "string")
      || !record(item.target.position) || typeof item.target.position.map !== "string"
      || typeof item.target.position.x !== "number" || !Number.isFinite(item.target.position.x)
      || typeof item.target.position.y !== "number" || !Number.isFinite(item.target.position.y)) throw invalid();
    // Preserve the real target, including map and botId; no inferred coordinates or names.
    items.push(item as unknown as DigestItem);
  }
  return { ok: true, slot, cursor, items: items.slice(0, 8), reset: value.reset,
    truncated: value.truncated || items.length > 8 };
}

/** Pure activity/request state machine. No clock, storage, DOM or network side effects. */
export class CatchupTracker {
  readonly scope: string;
  readonly slot: string;
  cursor: DigestCursor;
  latest: DigestCursor;
  reply: CatchupReply | null = null;
  pending: boolean;
  away: boolean;
  failed = false;
  busy: CatchupRequest | null = null;
  disposed = false;
  lastActivity: number;
  private epoch = 0;

  constructor(scope: string, slot: string, current: DigestCursor, saved: DigestCursor | null, now: number, present: boolean) {
    this.scope = scope; this.slot = slot;
    this.cursor = copyCursor(saved ?? current); this.latest = copyCursor(current);
    this.pending = saved !== null; this.away = !present; this.lastActivity = now;
  }
  sync(current: DigestCursor, now: number): void {
    if (this.disposed) return;
    this.expire(now);
    const rollback = current.time < this.latest.time || (current.time === this.latest.time && current.seq < this.latest.seq);
    this.latest = copyCursor(current);
    if (rollback) {
      this.epoch++; this.busy = null; this.reply = null; this.pending = true; this.failed = false;
    }
    // Polling is not user activity, even while the document is in the foreground.
  }
  expire(now: number): void {
    if (!this.away && now - this.lastActivity >= CATCHUP_IDLE_MS) this.leave();
  }
  leave(): void {
    if (this.disposed || this.away) return;
    this.away = true; this.pending = true; this.failed = false;
    this.epoch++; this.busy = null; this.reply = null;
  }
  activity(now: number): void {
    if (this.disposed) return;
    this.expire(now); this.away = false; this.lastActivity = now;
    if (!this.pending) this.cursor = copyCursor(this.latest);
  }
  request(manual = false): CatchupRequest | null {
    if (this.disposed || this.away || this.busy || this.reply || (!manual && (!this.pending || this.failed))) return null;
    this.pending = true; this.failed = false;
    this.busy = { epoch: ++this.epoch, slot: this.slot, cursor: copyCursor(this.cursor) };
    return this.busy;
  }
  accepts(request: CatchupRequest): boolean {
    return !this.disposed && this.busy === request && request.epoch === this.epoch;
  }
  succeed(request: CatchupRequest, reply: CatchupReply): boolean {
    if (!this.accepts(request) || reply.slot !== this.slot) return false;
    this.busy = null; this.reply = reply; this.failed = false;
    return true;
  }
  fail(request: CatchupRequest): boolean {
    if (!this.accepts(request)) return false;
    this.busy = null; this.failed = true;
    // Keep the original cursor through all subsequent polling and typing until a successful retry.
    return true;
  }
  acknowledge(): void {
    if (this.disposed || this.away || !this.reply || !this.pending) return;
    this.cursor = copyCursor(this.reply.cursor); this.pending = false;
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.epoch++; this.busy = null; this.reply = null;
  }
}
