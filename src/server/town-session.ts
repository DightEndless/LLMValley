import { randomUUID } from "node:crypto";
import { saveHistory } from "../core/save-history.ts";
import { deserializeWorld, replaceSavePayload, historyOnlySlots, hasHistory } from "../core/save.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { stopDelegates, type ServerState } from "./web.ts";
import { publicLLMConfig, type RuntimeLLMConfig } from "./llm-config.ts";
import type { AgentCaller } from "../agent/loop.ts";
import type { World } from "../types.ts";
import type { GameWorld } from "../core/world.ts";
import { createTown } from "../core/new-town.ts";
import { validateSaveImport } from "../core/save-import.ts";
import {
  archiveSaveToTrash, createSaveFile, listSaves, loadFromFile, readSavePayload,
  renameSaveFile, saveExists, saveToFile, serializeWorld, validateSlotName,
} from "../core/save.ts";

interface SessionHooks {
  desktop: boolean;
  json: (res: ServerResponse, value: unknown, status?: number) => void;
  readJson: (req: IncomingMessage, empty?: unknown, maxBytes?: number) => Promise<unknown>;
  freshWorld: (body: Record<string, unknown>) => World | null;
  callerFor: (config: RuntimeLLMConfig) => AgentCaller;
  defaultVision?: boolean;
  replaceWorld: (state: ServerState, world: GameWorld, slot: string) => void;
  publishTimeline: (state: ServerState) => void;
  gameLoop: (state: ServerState) => Promise<void>;
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const missingKey = (config: RuntimeLLMConfig) => !config.apiKey || config.apiKey.includes("在这里填");

export async function handleTownSaves(state: ServerState, req: IncomingMessage, res: ServerResponse, action: string, hooks: SessionHooks): Promise<void> {
  const { json, readJson } = hooks;
  const method = action ? "POST" : "GET";
  if (req.method !== method) {
    res.setHeader("allow", method);
    return json(res, { ok: false, error: `此端点只支持 ${method}` }, 405);
  }
  if (!action) {
    const saves = listSaves();
    return json(res, { ok: true, currentSlot: state.currentSlot, saves, recovery: historyOnlySlots(saves) });
  }
  const body = await readJson(req, {}, action === "import" || action === "new" ? 8 * 1024 * 1024 : 256 * 1024);
  if (!object(body)) return json(res, { ok: false, error: action === "import" ? "导入内容必须为 JSON 对象，最大 8 MiB" : "请求体必须是对象" }, 400);
  const name = body.slot === undefined ? (["save", "return-title"].includes(action) ? state.currentSlot :
    ["new", "demo"].includes(action) ? `town-${randomUUID().slice(0, 18)}` : undefined) : body.slot;
  const slot = typeof name === "string" ? validateSlotName(name) : null;
  if (slot === null) return json(res, { ok: false, error: "无效的存档槽名称" }, 400);
  if (!["delete", "export", "settings"].includes(action) && (state.world.plan || state.world.settlingDay)) {
    return json(res, { ok: false, error: "正在安排动作或结算日记，请稍后重试" }, 409);
  }
  const missing = () => json(res, { ok: false, error: "存档不存在" }, 404);
  const enter = (world: GameWorld, autoStart: boolean): void => {
    hooks.replaceWorld(state, world, slot);
    if (autoStart) {
      state.started = true;
      state.running = true;
      hooks.publishTimeline(state);
      void hooks.gameLoop(state);
    }
  };
  const prepareRuntime = (world: World) => {
    const profile = world.townProfile;
    if (!profile) return undefined;
    const mode = profile.driverMode !== "fake" && missingKey(state.llmConfig) ? "fake" : profile.driverMode;
    const config = { ...state.llmConfig, mode, npcAiDialogue: profile.npcAiDialogue, vision: profile.vision ?? hooks.defaultVision };
    return { profile, config, caller: hooks.callerFor(config), warning: mode !== profile.driverMode ? "未设置 API 密钥，已切换到模拟模式。" : undefined };
  };
  const applyRuntime = (world: GameWorld, runtime: ReturnType<typeof prepareRuntime>): void => {
    if (!runtime) return;
    Object.assign(state.llmConfig, runtime.config);
    state.activeCallerRef.current = runtime.caller;
    state.live = runtime.config.mode !== "fake";
    state.speed = runtime.profile.defaultSpeed;
    world.setLookaheadMinutes(state.live ? 30 : 0);
  };
  try {
    if (action === "history") {
      if (!saveExists(slot) && !hasHistory(slot)) return missing();
      if (body.op !== "list" && body.op !== "branch" && !listSaves().some(s => s.slot === slot))
        return json(res, { ok: false, error: "原存档无法读取，请从历史记录恢复为新存档。" }, 422);
      let history;
      try {
        history = saveHistory(slot);
        if (!Array.isArray(history.data.entries)) throw Error();
      } catch {
        return json(res, { ok: false, error: "无法读取历史目录，请保留原文件并检查备份。" }, 422);
      }
      const invalid = () => json(res, { ok: false, error: "历史记录或参数无效，请刷新后重试。" }, 400);
      if (body.op === "limit") {
        if (typeof body.limit !== "number" || !Number.isInteger(body.limit) || body.limit < 1 || body.limit > 112) return invalid();
        history.data.limit = body.limit;
        history.persist();
      } else if (body.op !== "list") {
        const entry = history.data.entries.find(e => e.id === body.id);
        if (!entry) return invalid();
        if (body.op === "lock" && typeof body.locked === "boolean") {
          entry.locked = body.locked;
          history.persist();
        } else if (body.op === "restore" || body.op === "branch") {
          let target, restored;
          try {
            target = history.read(entry);
            restored = deserializeWorld(structuredClone(target));
            if (!restored.bots.size) throw Error();
          } catch {
            return json(res, { ok: false, error: "这份记录无法读取，请选择其他日期。" }, 422);
          }
          target.savedAt = Date.now();
          if (body.op === "branch") {
            if (typeof body.newSlot !== "string" || !validateSlotName(body.newSlot)) return invalid();
            createSaveFile(target, body.newSlot);
            try {
              const branch = saveHistory(body.newSlot);
              branch.data.limit = history.data.limit;
              branch.add(target);
            } catch (error) {
              console.error("分支起点快照保存失败", error);
              return json(res, { ok: true, slot: body.newSlot, warning: "存档已创建，但起点快照保存失败。" });
            }
            return json(res, { ok: true, slot: body.newSlot });
          }
          if (state.started || state.running) return json(res, { ok: false, error: "请先保存并返回标题，再回溯存档。" }, 409);
          const next = state.wrapWorld(restored);
          const runtime = prepareRuntime(next);
          history.add(readSavePayload(slot), true);
          replaceSavePayload(target, slot);
          applyRuntime(next, runtime);
          enter(next, false);
        } else return invalid();
      }
      return json(res, { ok: true, ...history.data });
    }
    if (action === "save" || action === "return-title") {
      const savedAt = Date.now();
      const path = saveToFile(state.world, slot, savedAt);
      state.currentSlot = slot;
      if (action === "return-title") {
        state.running = false;
        stopDelegates(state);
        state.started = false;
        hooks.publishTimeline(state);
      }
      return json(res, { ok: true, slot, path, savedAt, ...(action === "return-title" ? { started: false, running: false } : {}) });
    }
    if (action === "new" || action === "demo") {
      if (saveExists(slot)) return json(res, { ok: false, error: "存档槽已存在" }, 409);
      const modern = action === "demo" || ["residents", "townName", "initialSeason", "economy", "driverMode", "initialCoins", "initialFields", "npcAiDialogue", "defaultSpeed"].some((key) => Object.hasOwn(body, key));
      const townInput = Object.fromEntries(Object.entries(body).filter(([key]) => key !== "slot" && key !== "autoStart"));
      const result = modern ? createTown(action === "demo" ? { townName: "海湾镇漫游", driverMode: "fake", npcAiDialogue: false, defaultSpeed: 6 } : townInput) : undefined;
      if (result && !result.ok) return json(res, result, 400);
      const raw = result?.ok ? result.world : hooks.freshWorld(body);
      const npcId=raw?.townProfile?.npcPresetId;
      if(npcId && !state.llmConfig.presets?.some(p=>p.id===npcId))
        return json(res,{ok:false,error:"镇民模型预设已不存在，请重新选择。"},400);
      if (!raw) return json(res, { ok: false, error: "居民资料或外观无效" }, 400);
      if (!hooks.desktop && [...raw.bots.values()].some(b => b.assistantDriver))
        return json(res, {ok:false,error:"外部客户端仅支持 Windows 桌面端。"},400);
      if (raw.townProfile?.driverMode !== undefined && raw.townProfile.driverMode !== "fake" && missingKey(state.llmConfig)) {
        return json(res, { ok: false, error: "请在游戏设置中填写 API 密钥，或改用模拟模式。" }, 400);
      }
      const runtime = prepareRuntime(raw);
      const world = state.wrapWorld(raw);
      createSaveFile(serializeWorld(world), slot);
      try { saveHistory(slot).add(serializeWorld(world)); }
      catch (error) { console.error("建镇快照保存失败", error); }
      applyRuntime(world, runtime);
      const autoStart = action === "demo" || body.autoStart === true;
      enter(world, autoStart);
      return json(res, { ok: true, slot, day: world.day, season: world.season, ...(autoStart ? { started: state.started, running: state.running } : {}) });
    }
    if (action === "settings") {
      if (!saveExists(slot)) return missing();
      let world: World;
      try {
        world = loadFromFile(slot);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing();
        return json(res, { ok: false, error: "存档损坏或无法读取" }, 422);
      }
      const hasUpdate =
        body.townName !== undefined ||
        body.driverMode !== undefined ||
        body.npcAiDialogue !== undefined ||
        body.residentModels !== undefined;
      const validPresetIds = new Set((state.llmConfig.presets ?? []).map((p) => p.id));
      if (hasUpdate) {
        const profile: NonNullable<World["townProfile"]> = world.townProfile ?? {
          name: slot,
          initialSeason: world.season,
          economy: "standard",
          initialCoins: 500,
          initialFields: "tilled",
          driverMode: "fake",
          npcAiDialogue: false,
          defaultSpeed: 1,
        };
        if (body.townName !== undefined) {
          if (typeof body.townName !== "string" || !body.townName.trim() || body.townName.trim().length > 40) {
            return json(res, { ok: false, error: "小镇名称须为 1–40 字" }, 400);
          }
          profile.name = body.townName.trim();
        }
        if (body.driverMode !== undefined) {
          if (body.driverMode !== "fake" && body.driverMode !== "hybrid" && body.driverMode !== "live") {
            return json(res, { ok: false, error: "请选择有效的运行模式。" }, 400);
          }
          profile.driverMode = body.driverMode;
        }
        if (body.npcAiDialogue !== undefined) {
          if (typeof body.npcAiDialogue !== "boolean") {
            return json(res, { ok: false, error: "npcAiDialogue 必须是布尔值" }, 400);
          }
          profile.npcAiDialogue = body.npcAiDialogue;
        }
        world.townProfile = profile;
        if (body.residentModels !== undefined) {
          if (!object(body.residentModels)) return json(res, { ok: false, error: "residentModels 必须是对象" }, 400);
          for (const bot of world.bots.values()) {
            const raw = body.residentModels[bot.id];
            if (typeof raw === "string") {
              const trimmed = raw.trim();
              const driver = trimmed === "@agy" ? "agy" : trimmed === "@codex" ? "codex" : undefined;
              if (driver || bot.assistantDriver) {
                if (driver === bot.assistantDriver) continue;
                if (slot === state.currentSlot && state.started)
                  return json(res,{ok:false,error:"请在游戏内的存档设置中切换居民模型。"},409);
                if (driver && !hooks.desktop)
                  return json(res,{ok:false,error:"外部客户端仅支持 Windows 桌面端。"},400);
                delete bot.driverBinding;
                bot.assistantDriver = driver;
                delete bot.assistantModel;
                bot.waitForAssistant = !!driver;
              }
              bot.modelPresetId = trimmed && validPresetIds.has(trimmed) ? trimmed : "";
            }
          }
        }
        saveToFile(world, slot);
        if (slot === state.currentSlot && state.started) {
          state.world.townProfile = structuredClone(profile);
          for (const [id, bot] of world.bots.entries()) {
            const liveBot = state.world.bots.get(id);
            if (liveBot) liveBot.modelPresetId = bot.modelPresetId;
          }
        }
      }
      const pub = publicLLMConfig(state.llmConfig);
      return json(res, {
        ok: true,
        slot,
        townName: world.townProfile?.name ?? slot,
        driverMode: world.townProfile?.driverMode ?? "fake",
        npcAiDialogue: world.townProfile?.npcAiDialogue === true,
        residents: [...world.bots.values()].map((b) => ({
          id: b.id,
          name: b.name,
          modelPresetId: b.assistantDriver ? "@"+b.assistantDriver : b.modelPresetId && validPresetIds.has(b.modelPresetId) ? b.modelPresetId : "",
        })),
        presets: pub.presets.map((p) => ({ id: p.id, name: p.name, model: p.model })),
      });
    }
    if (action === "load") {
      if (!saveExists(slot)) return missing();
      let world: GameWorld;
      try {
        world = state.wrapWorld(loadFromFile(slot));
        if (!world.bots.size) throw new Error("存档无居民");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing();
        return json(res, { ok: false, error: "存档损坏或无法读取" }, 422);
      }
      const runtime = prepareRuntime(world);
      applyRuntime(world, runtime);
      enter(world, body.autoStart === true);
      return json(res, { ok: true, slot, day: world.day, season: world.season, warning: runtime?.warning,
        ...(body.autoStart === true ? { started: state.started, running: state.running } : {}) });
    }
    if (action === "rename") {
      if (!saveExists(slot)) return missing();
      const newSlot = typeof body.newSlot === "string" ? validateSlotName(body.newSlot) : null;
      if (!newSlot) return json(res, { ok: false, error: "新的存档槽名称无效" }, 400);
      if (newSlot === slot) return json(res, { ok: true, slot });
      if (saveExists(newSlot)) return json(res, { ok: false, error: "目标存档槽已存在，不会覆盖" }, 409);
      renameSaveFile(slot, newSlot);
      if (state.currentSlot === slot) state.currentSlot = newSlot;
      return json(res, { ok: true, slot: newSlot });
    }
    if (action === "export") {
      if (!saveExists(slot)) return missing();
      res.setHeader("cache-control", "no-store");
      return json(res, { ok: true, slot, payload: readSavePayload(slot) });
    }
    if (action === "import") {
      if (saveExists(slot)) return json(res, { ok: false, error: "存档槽已存在，不会覆盖" }, 409);
      const checked = validateSaveImport(body.payload);
      if (!checked.ok) return json(res, checked, 422);
      for (const bot of checked.payload.world.bots) delete bot.driverBinding;
      createSaveFile(checked.payload, slot);
      return json(res, { ok: true, slot });
    }
    if (action === "delete") return json(res, { ok: true, slot, archivedTo: archiveSaveToTrash(slot) });
    return json(res, { ok: false, error: "未知存档操作" }, 404);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return missing();
    if (code === "EEXIST") return json(res, { ok: false, error: "目标存档已存在，不会覆盖" }, 409);
    return json(res, { ok: false, error: "存档操作失败，请检查文件权限或磁盘空间" }, 500);
  }
}
