import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { historyDir, type SavePayload } from "./save.ts";

function summary(payload: SavePayload, backup: boolean) {
  const w = payload.world;
  return {
    id: randomUUID(), backup, locked: backup, created: Date.now(),
    day: w.day, time: w.time, season: w.season, weather: w.weather.type,
    residents: w.bots.map(b => b.name), wallets: w.bots.reduce((n,b) => n + b.wallet, 0),
  };
}
type Entry = ReturnType<typeof summary>;
type Index = { limit: number; entries: Entry[] };

function atomic(path: string, data: unknown) {
  const tmp = path + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(tmp, JSON.stringify(data), { flush: true, flag: "wx" });
    renameSync(tmp, path);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}

export function saveHistory(slot: string) {
  const dir = historyDir(slot);
  const index = join(dir, "index.json");
  const data: Index = existsSync(index) ? JSON.parse(readFileSync(index, "utf8")) : { limit: 28, entries: [] };
  const path = (id: string) => {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("无效历史编号");
    return join(dir, id + ".json");
  };
  function persist() {
    mkdirSync(dir, { recursive: true });
    const expired = new Set(data.entries.filter(e => !e.locked).slice(data.limit));
    data.entries = data.entries.filter(e => !expired.has(e));
    atomic(index, data);
    for (const e of expired) {
      try { unlinkSync(path(e.id)); } catch (error) { console.warn("历史文件清理失败", error); }
    }
  }
  return {
    data, persist,
    add(payload: SavePayload, backup = false) {
      const entry = summary(payload, backup);
      mkdirSync(dir, { recursive: true });
      atomic(path(entry.id), payload);
      data.entries.unshift(entry);
      persist();
    },
    read(entry: Entry): SavePayload {
      return JSON.parse(readFileSync(path(entry.id), "utf8"));
    },
  };
}
