import { catalogItem, resourceItem } from "../data/items.ts";
import { tryConsumeReviveElixir } from "./culinary.ts";
import {
  botCombatStats,
  botGear,
  mineFloorDef,
  rollFloorMonsters,
  type MineMonsterDef,
  type PlayerCombatStats,
} from "./mine.ts";
import { rollWorldTreeMonsters, worldTreeFloorDef } from "./world-tree.ts";
import type {
  Bot,
  Item,
  MineCombatReport,
  MineMonsterEncounter,
  MinePlaybackStep,
  PartyExpeditionMemberReport,
} from "../types.ts";

export interface PartyMemberOutcome {
  botId: string;
  name: string;
  hpBefore: number;
  hpAfter: number;
  totalHpLost: number;
  victory: boolean;
  fainted: boolean;
  revivedByElixir: boolean;
  revivedByTeammate: boolean;
  lootItems: Item[];
  report: MineCombatReport;
}

export interface PartyExpeditionResolution {
  expeditionId: string;
  site: "mine" | "world_tree";
  floor: number;
  floorName: string;
  zone: string;
  partyVictory: boolean;
  droppedStrangeSeed: boolean;
  encounters: MineMonsterEncounter[];
  playback: MinePlaybackStep[];
  memberOutcomes: Map<string, PartyMemberOutcome>;
  partyMembers: PartyExpeditionMemberReport[];
}

interface PartyFighter {
  bot: Bot;
  stats: PlayerCombatStats;
  armorLevel: number;
  hpBefore: number;
  hp: number;
  shieldLeft: number;
  alive: boolean;
  revivedByElixir: boolean;
  revivedByTeammate: boolean;
}

function mergeItemStacks(items: readonly Item[]): Item[] {
  const merged: Item[] = [];
  for (const item of items) {
    if (item.count <= 0) continue;
    const existing = merged.find(
      (entry) =>
        entry.id === item.id &&
        entry.kind === item.kind &&
        (entry.quality ?? 0) === (item.quality ?? 0) &&
        entry.ownerId === item.ownerId &&
        Boolean(entry.nonSellable) === Boolean(item.nonSellable),
    );
    if (existing) existing.count += item.count;
    else merged.push({ ...item });
  }
  return merged;
}

/**
 * 将单份普通掉落按件轮流分给存活队员，严格保持掉落总量守恒（不因人数复制）。
 */
export function distributePartyLootRoundRobin(
  lootPool: readonly Item[],
  recipientIds: readonly string[],
): Map<string, Item[]> {
  const result = new Map<string, Item[]>(recipientIds.map((id) => [id, []]));
  if (recipientIds.length === 0) return result;
  let cursor = 0;
  for (const stack of lootPool) {
    for (let i = 0; i < stack.count; i++) {
      const targetId = recipientIds[cursor % recipientIds.length]!;
      result.get(targetId)!.push({ ...stack, count: 1 });
      cursor += 1;
    }
  }
  for (const [id, list] of result.entries()) {
    result.set(id, mergeItemStacks(list));
  }
  return result;
}

type ExpeditionMonsterDef = Omit<MineMonsterDef, "zone"> & { zone: string };

function scalePartyMonster(mon: ExpeditionMonsterDef, partySize: number): ExpeditionMonsterDef {
  const extra = Math.max(0, partySize - 1);
  return {
    ...mon,
    hp: Math.round(mon.hp * (1 + extra * 0.45)),
    atk: Math.round(mon.atk * (1 + extra * 0.12)),
  };
}

function simulatePartyEncounter(
  fighters: PartyFighter[],
  monster: ExpeditionMonsterDef,
): {
  won: boolean;
  rounds: number;
  totalHpLost: number;
  memberHpDeltas: Record<string, number>;
  downedIds: string[];
  skillsTriggered: string[];
} {
  const startHp = new Map(fighters.map((f) => [f.bot.id, f.hp]));
  let monsterHp = monster.hp;
  let rounds = 0;
  const triggered = new Set<string>();
  const downedIds: string[] = [];

  const aliveList = () => fighters.filter((f) => f.alive && f.hp > 0);
  const fastestAgi = Math.max(...aliveList().map((f) => f.stats.agi), 0);
  const partyFirst = fastestAgi >= monster.agi;

  const partyStrike = (round: number) => {
    for (const f of aliveList()) {
      if (monsterHp <= 0) break;
      let dmg = Math.max(1, f.stats.atk - monster.def);
      if (f.stats.skills.includes("破甲斩") && round % 2 === 0) {
        dmg += Math.max(3, Math.floor(f.stats.atk * 0.35));
        triggered.add("破甲斩");
      }
      if (f.stats.skills.includes("连击") && f.stats.agi >= monster.agi + 3 && round % 2 === 1) {
        dmg += Math.max(2, Math.floor(dmg * 0.6));
        triggered.add("连击");
      }
      if (f.stats.skills.includes("树心重击") && round % 3 === 0) {
        dmg += Math.max(5, Math.floor(f.stats.atk * 0.5));
        triggered.add("树心重击");
      }
      monsterHp -= dmg;
    }
  };

  const applyHitToFighter = (f: PartyFighter, round: number, splashScale: number) => {
    const mitigation = monster.damageType === "elemental" ? f.stats.res : f.stats.def;
    let dmg = Math.max(1, Math.round((monster.atk - mitigation) * splashScale));
    if (monster.isBoss && round % 3 === 0) {
      dmg += Math.max(1, Math.round(3 * splashScale));
    }
    if (f.stats.skills.includes("护戒壁垒") && round === 1) {
      const hasCanopy = f.stats.skills.includes("穹顶辉佑");
      const mult = hasCanopy ? 0.85 : 0.45;
      const blocked = Math.max(3, Math.floor(mitigation * mult));
      dmg = Math.max(1, dmg - blocked);
      triggered.add("护戒壁垒");
      if (hasCanopy) triggered.add("穹顶辉佑");
    }
    if (f.shieldLeft > 0) {
      const absorbed = Math.min(f.shieldLeft, dmg);
      f.shieldLeft -= absorbed;
      dmg -= absorbed;
      triggered.add("热泉护盾");
    }
    f.hp = Math.max(0, f.hp - dmg);
    if (f.hp > 0 && f.stats.skills.includes("根系汲取") && f.hp < (startHp.get(f.bot.id) ?? f.hpBefore)) {
      f.hp = Math.min(startHp.get(f.bot.id) ?? f.hpBefore, f.hp + 2);
      triggered.add("根系汲取");
    }
    if (f.hp <= 0 && f.alive) {
      f.alive = false;
      downedIds.push(f.bot.id);
    }
  };

  const monsterStrike = (round: number) => {
    const alive = aliveList();
    if (!alive.length) return;
    if (monster.isBoss && round % 3 === 0 && alive.length > 1) {
      // 首领周期范围震击：全员吃适度减伤溅射
      for (const f of [...alive]) applyHitToFighter(f, round, 0.65);
    } else {
      const target = alive[(round - 1) % alive.length]!;
      applyHitToFighter(target, round, 1);
    }
  };

  while (aliveList().length > 0 && monsterHp > 0 && rounds < 30) {
    rounds += 1;
    if (partyFirst) {
      partyStrike(rounds);
      if (monsterHp <= 0) break;
      monsterStrike(rounds);
    } else {
      monsterStrike(rounds);
      if (aliveList().length === 0) break;
      partyStrike(rounds);
    }
  }

  const won = monsterHp <= 0 && aliveList().length > 0;
  if (won) {
    for (const f of aliveList()) {
      const cap = startHp.get(f.bot.id) ?? f.hpBefore;
      if (f.stats.skills.includes("石英回春") && f.hp < cap) {
        f.hp = Math.min(cap, f.hp + 4);
        triggered.add("石英回春");
      }
      if (f.stats.healOnWin > 0 && f.hp < cap) {
        f.hp = Math.min(cap, f.hp + f.stats.healOnWin);
        triggered.add("地窟疗愈");
      }
    }
  }

  const memberHpDeltas: Record<string, number> = {};
  let totalHpLost = 0;
  for (const f of fighters) {
    const before = startHp.get(f.bot.id) ?? f.hp;
    const delta = f.hp - before;
    if (delta !== 0) memberHpDeltas[f.bot.id] = delta;
    if (delta < 0) totalHpLost += -delta;
  }

  return {
    won,
    rounds,
    totalHpLost,
    memberHpDeltas,
    downedIds,
    skillsTriggered: [...triggered],
  };
}

/**
 * 轻量 2–4 人结伴探险核心结算（同时支持矿洞与世界树中空塔）。
 * 一次出发只生成一组遭遇与一份普通掉落，按件轮流分给存活队员，共享同一条回放时间线。
 */
export function resolvePartyExpedition(opts: {
  site: "mine" | "world_tree";
  floor: number;
  day: number;
  time: number;
  runId: string;
  members: readonly Bot[];
  alreadyHasStrangeSeed: boolean;
  worldTreeStage: number;
  allowPassiveRevive?: boolean;
}): PartyExpeditionResolution {
  const {
    site,
    floor,
    day,
    time,
    runId,
    members,
    alreadyHasStrangeSeed,
    worldTreeStage,
    allowPassiveRevive = true,
  } = opts;
  const def = site === "mine" ? mineFloorDef(floor)! : worldTreeFloorDef(floor)!;
  const partySeed = `party:${runId}`;
  const rawMonsters: ExpeditionMonsterDef[] = site === "mine"
    ? rollFloorMonsters(floor, day, partySeed)
    : rollWorldTreeMonsters(floor, day, partySeed);
  const scaledMonsters = rawMonsters.map((m) => scalePartyMonster(m, members.length));

  const fighters: PartyFighter[] = members.map((bot) => {
    const stats = botCombatStats(bot, day, worldTreeStage);
    const gear = botGear(bot);
    const hpBefore = Math.round(bot.hp);
    return {
      bot,
      stats,
      armorLevel: gear.armorLevel,
      hpBefore,
      hp: hpBefore,
      shieldLeft: Math.max(0, stats.mineShield ?? 0),
      alive: hpBefore > 0,
      revivedByElixir: false,
      revivedByTeammate: false,
    };
  });

  const rosterLabel = members.map((m) => m.name).join("、");
  const encounters: MineMonsterEncounter[] = [];
  const playback: MinePlaybackStep[] = [
    {
      kind: "enter",
      label: site === "mine"
        ? `结伴进入第 ${floor} 层·${def.name}`
        : `结伴踏入世界树·${def.name}`,
      detail: `同行队员：${rosterLabel} · ${def.zone}（危险度 ${def.danger}）`,
    },
  ];
  const dropCounts = new Map<string, number>();

  for (const mon of scaledMonsters) {
    if (!fighters.some((f) => f.alive && f.hp > 0)) break;
    const res = simulatePartyEncounter(fighters, mon);
    const dropLabel = res.won ? `${catalogItem(mon.dropId)?.name ?? mon.dropId}×${mon.dropCount}` : undefined;
    if (res.won) {
      dropCounts.set(mon.dropId, (dropCounts.get(mon.dropId) ?? 0) + mon.dropCount);
    }
    encounters.push({
      id: mon.id,
      name: mon.name,
      isBoss: mon.isBoss,
      hp: mon.hp,
      atk: mon.atk,
      def: mon.def,
      agi: mon.agi,
      damageType: mon.damageType,
      skillName: mon.skillName,
      rounds: res.rounds,
      hpLost: res.totalHpLost,
      won: res.won,
      skillsTriggered: res.skillsTriggered,
      ...(dropLabel ? { drop: dropLabel } : {}),
    });
    const perMemberText = fighters
      .map((f) => {
        const d = res.memberHpDeltas[f.bot.id] ?? 0;
        const downTag = res.downedIds.includes(f.bot.id) ? "（倒下）" : "";
        return d !== 0 ? `${f.bot.name}${d > 0 ? `+${d}` : d}HP${downTag}` : "";
      })
      .filter(Boolean)
      .join("、");
    playback.push({
      kind: mon.isBoss ? "boss" : "combat",
      label: `${res.won ? "联手击败" : "不敌"}${mon.isBoss ? "首领 " : ""}${mon.name}`,
      detail: `${res.rounds} 回合${res.skillsTriggered.length ? ` · 触发${res.skillsTriggered.join("、")}` : ""}${perMemberText ? ` · ${perMemberText}` : ""}`,
      hpDelta: -res.totalHpLost,
      ...(Object.keys(res.memberHpDeltas).length ? { memberHpDeltas: res.memberHpDeltas } : {}),
      ...(res.downedIds.length ? { downedIds: res.downedIds } : {}),
    });
  }

  // 环境损耗（仅仍在站立的队员承受）
  const aliveBeforeHazard = fighters.filter((f) => f.alive && f.hp > 0);
  if (aliveBeforeHazard.length > 0) {
    const hazardDeltas: Record<string, number> = {};
    const hazardDowned: string[] = [];
    let hazardTotal = 0;
    for (const f of aliveBeforeHazard) {
      const hazard = site === "mine"
        ? Math.max(1, Math.floor(floor / 2) + 2 - f.armorLevel)
        : Math.max(2, Math.floor(def.danger / 2) + 1 - f.armorLevel);
      const loss = Math.min(f.hp, Math.max(1, hazard));
      f.hp = Math.max(0, f.hp - loss);
      hazardDeltas[f.bot.id] = -loss;
      hazardTotal += loss;
      if (f.hp <= 0) {
        f.alive = false;
        hazardDowned.push(f.bot.id);
      }
    }
    const envLabel = site === "mine"
      ? `合力开采${def.name}矿脉`
      : def.zone === "世界树·浸水根窟"
        ? "合力采集根窟深海原矿"
        : def.zone === "世界树·古木树心"
          ? "合力开采树心黑曜石矿脉"
          : "合力开采云端辉石晶簇";
    playback.push({
      kind: "mine",
      label: envLabel,
      detail: Object.entries(hazardDeltas)
        .map(([id, d]) => `${members.find((m) => m.id === id)?.name ?? id}${d}HP`)
        .join("、"),
      hpDelta: -hazardTotal,
      memberHpDeltas: hazardDeltas,
      ...(hazardDowned.length ? { downedIds: hazardDowned } : {}),
    });
  }

  // 每位倒下队员独立检查被动辉羽复苏剂
  if (allowPassiveRevive) {
    const revivedDeltas: Record<string, number> = {};
    const revivedNames: string[] = [];
    for (const f of fighters) {
      if (f.hp <= 0 && tryConsumeReviveElixir({ bag: f.bot.bag })) {
        f.revivedByElixir = true;
        f.alive = true;
        f.hp = 50;
        revivedDeltas[f.bot.id] = 50;
        revivedNames.push(f.bot.name);
      }
    }
    if (revivedNames.length > 0) {
      playback.push({
        kind: "loot",
        label: "辉羽复苏剂自动生效",
        detail: `${revivedNames.join("、")}濒死免晕，恢复 50 点生命`,
        hpDelta: 50,
        memberHpDeltas: revivedDeltas,
      });
    }
  }

  const allMonstersWon = encounters.every((e) => e.won);
  const standingSurvivors = fighters.filter((f) => f.hp > 0);
  const partyVictory = allMonstersWon && standingSurvivors.length > 0;

  // 有存活队友在场时，战斗中昏迷的队员战后以 1 HP 站起（仅全员倒下团灭时走昏迷急救）
  if (standingSurvivors.length > 0) {
    const helpedDeltas: Record<string, number> = {};
    const helpedNames: string[] = [];
    for (const f of fighters) {
      if (f.hp <= 0) {
        f.revivedByTeammate = true;
        f.alive = true;
        f.hp = 1;
        helpedDeltas[f.bot.id] = 1;
        helpedNames.push(f.bot.name);
      }
    }
    if (helpedNames.length > 0) {
      playback.push({
        kind: "loot",
        label: "队友搀扶起身",
        detail: `${helpedNames.join("、")}战斗中昏迷，战后在队友照应下以 1 HP 重新站起`,
        hpDelta: 1,
        memberHpDeltas: helpedDeltas,
      });
    }
  }

  const survivors = fighters.filter((f) => f.hp > 0);

  // 每场只生成一份普通掉落，按件轮流分给存活队员（全镇唯一物品奇异种子不复制）
  const sharedNormalLoot: Item[] = [];
  if (partyVictory) {
    for (const entry of def.loot) {
      sharedNormalLoot.push(resourceItem(entry.id, entry.count).item);
    }
    for (const [id, count] of dropCounts) {
      sharedNormalLoot.push(resourceItem(id, count).item);
    }
  } else if (survivors.some((s) => s.revivedByElixir)) {
    for (const [id, count] of dropCounts) {
      sharedNormalLoot.push(resourceItem(id, count).item);
    }
  }

  const lootRecipients = partyVictory
    ? survivors.map((f) => f.bot.id)
    : survivors.filter((f) => f.revivedByElixir || f.revivedByTeammate).map((f) => f.bot.id);
  const shares = distributePartyLootRoundRobin(sharedNormalLoot, lootRecipients);

  let droppedStrangeSeed = false;
  if (site === "mine" && floor === 12 && partyVictory && !alreadyHasStrangeSeed && lootRecipients.length > 0) {
    droppedStrangeSeed = true;
    const holderId = lootRecipients[0]!;
    shares.get(holderId)!.push(resourceItem("strange_seed", 1).item);
  }

  const allLootForDisplay = mergeItemStacks([...shares.values()].flat());
  if (allLootForDisplay.length > 0) {
    playback.push({
      kind: "loot",
      label: "联手战利品（按件轮流分配）",
      detail: allLootForDisplay.map((i) => `${i.name}×${i.count}`).join("、"),
    });
  }

  const faintedList = fighters.filter((f) => f.hp <= 0);
  if (faintedList.length > 0 && survivors.length === 0) {
    playback.push({
      kind: "faint",
      label: `全员力竭倒下（${faintedList.map((f) => f.bot.name).join("、")}）`,
      downedIds: faintedList.map((f) => f.bot.id),
    });
  } else {
    if (faintedList.length > 0) {
      playback.push({
        kind: "faint",
        label: `${faintedList.map((f) => f.bot.name).join("、")}重伤倒下，由队友与救援护送撤回`,
        downedIds: faintedList.map((f) => f.bot.id),
      });
    }
    playback.push({
      kind: "exit",
      label: site === "mine"
        ? `小队撤离第 ${floor} 层（${survivors.map((f) => f.bot.name).join("、")}生还）`
        : `小队撤离世界树第 ${floor} 层（${survivors.map((f) => f.bot.name).join("、")}生还）`,
    });
  }

  const partyMembers: PartyExpeditionMemberReport[] = fighters.map((f) => {
    const memberLoot = shares.get(f.bot.id) ?? [];
    const memberVictory = partyVictory && f.hp > 0;
    const fainted = f.hp <= 0 && !f.revivedByElixir && !f.revivedByTeammate;
    return {
      botId: f.bot.id,
      name: f.bot.name,
      hpBefore: f.hpBefore,
      hpAfter: f.hp,
      totalHpLost: Math.max(0, f.hpBefore - f.hp),
      victory: memberVictory,
      ...(fainted ? { fainted: true } : {}),
      ...(f.revivedByElixir ? { revivedByElixir: true } : {}),
      ...(f.revivedByTeammate ? { revivedByTeammate: true } : {}),
      gained: memberLoot.map((i) => `${i.name}×${i.count}`),
      ...(f.bot.appearance ? { appearance: structuredClone(f.bot.appearance) } : {}),
    };
  });

  const monsterText = encounters.map((e) => `${e.name}(${e.won ? "胜" : "败"})`).join("、");
  const memberOutcomes = new Map<string, PartyMemberOutcome>();
  for (const f of fighters) {
    const memberLoot = shares.get(f.bot.id) ?? [];
    const memberVictory = partyVictory && f.hp > 0;
    const fainted = f.hp <= 0 && !f.revivedByElixir && !f.revivedByTeammate;
    const teammates = members.filter((m) => m.id !== f.bot.id).map((m) => m.name).join("、");
    const gainedLabels = memberLoot.map((i) => `${i.name}×${i.count}`);
    const placeLabel = site === "mine" ? `矿洞第 ${floor} 层（${def.name}）` : `世界树中空塔第 ${floor} 层（${def.name}）`;
    const totalHpLost = Math.max(0, f.hpBefore - f.hp);
    const helpedNote = f.revivedByTeammate ? "（战斗中曾昏迷，战后由队友扶起以 1 HP 站立）" : "";
    const summary = memberVictory
      ? `与${teammates}结伴通关${placeLabel}：共同遭遇 ${monsterText}，本人损血 ${totalHpLost}（剩余 ${f.hp} HP）${helpedNote}${gainedLabels.length ? `，分得 ${gainedLabels.join("、")}` : ""}`
      : f.revivedByElixir
        ? `与${teammates}结伴探险${placeLabel}时濒死触发辉羽复苏剂免晕撤离（剩余 50 HP）`
        : f.revivedByTeammate
          ? `与${teammates}结伴探险${placeLabel}时曾在战斗中昏迷，战后由队友搀扶以 1 HP 撤离`
          : `与${teammates}结伴探险${placeLabel}遭遇 ${monsterText} 时重伤倒下`;

    const report: MineCombatReport = {
      day,
      time,
      floor,
      floorName: def.name,
      zone: def.zone,
      expeditionId: runId,
      site,
      partyMembers: structuredClone(partyMembers),
      victory: memberVictory,
      hpBefore: f.hpBefore,
      hpAfter: f.hp,
      totalHpLost,
      encounters: structuredClone(encounters),
      gained: gainedLabels,
      summary,
      playback: structuredClone(playback),
    };
    memberOutcomes.set(f.bot.id, {
      botId: f.bot.id,
      name: f.bot.name,
      hpBefore: f.hpBefore,
      hpAfter: f.hp,
      totalHpLost,
      victory: memberVictory,
      fainted,
      revivedByElixir: f.revivedByElixir,
      revivedByTeammate: f.revivedByTeammate,
      lootItems: memberLoot,
      report,
    });
  }

  return {
    expeditionId: runId,
    site,
    floor,
    floorName: def.name,
    zone: def.zone,
    partyVictory,
    droppedStrangeSeed,
    encounters,
    playback,
    memberOutcomes,
    partyMembers,
  };
}
