import type { Action, Bot, PublicTreasuryEntry, World } from "../types.ts";
import type { GameWorld } from "./world.ts";
import { remember } from "./memory.ts";

/** 标记出货箱中属于多居民农场公共账户的自动出货条目（与旧档 ownerId === undefined 严格区分）。 */
export const PUBLIC_TREASURY_OWNER = "__public__";

const MAX_PUBLIC_LEDGER = 40;

export function isMultiResidentWorld(world: Pick<World, "bots">): boolean {
  return world.bots.size > 1;
}

export function publicTreasuryBalance(world: Pick<World, "farm">): number {
  const raw = world.farm.publicTreasury;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

export function normalizePublicLedger(raw: unknown): PublicTreasuryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry): entry is PublicTreasuryEntry =>
      Boolean(
        entry &&
          typeof entry === "object" &&
          typeof (entry as PublicTreasuryEntry).at === "number" &&
          typeof (entry as PublicTreasuryEntry).day === "number" &&
          typeof (entry as PublicTreasuryEntry).amount === "number" &&
          typeof (entry as PublicTreasuryEntry).balanceAfter === "number" &&
          typeof (entry as PublicTreasuryEntry).reason === "string",
      ))
    .filter((entry,index,rows)=>index>=rows.length-MAX_PUBLIC_LEDGER || entry.day===rows.at(-1)?.day)
    .map((entry) => ({ ...entry }));
}

function appendLedger(
  world: Pick<World, "farm" | "time" | "day">,
  amount: number,
  balanceAfter: number,
  reason: string,
  actor?: Pick<Bot, "id" | "name">,
): void {
  const ledger = (world.farm.publicLedger ??= []);
  ledger.push({
    at: world.time,
    day: world.day,
    amount,
    balanceAfter,
    ...(actor ? { byId: actor.id, byName: actor.name } : {}),
    reason,
  });
  while (ledger.length > MAX_PUBLIC_LEDGER && ledger[0]!.day < world.day) ledger.shift();
}

export function creditPublicTreasury(
  world: Pick<World, "farm" | "time" | "day">,
  amount: number,
  reason: string,
  actor?: Pick<Bot, "id" | "name">,
): number {
  const delta = Math.floor(amount);
  const current = publicTreasuryBalance(world);
  if (!Number.isSafeInteger(delta) || delta <= 0) {
    world.farm.publicTreasury = current;
    return current;
  }
  const next = current + delta;
  world.farm.publicTreasury = next;
  appendLedger(world, delta, next, reason, actor);
  return next;
}

export function debitPublicTreasury(
  world: Pick<World, "farm" | "time" | "day">,
  amount: number,
  reason: string,
  actor?: Pick<Bot, "id" | "name">,
): boolean {
  const cost = Math.floor(amount);
  const current = publicTreasuryBalance(world);
  world.farm.publicTreasury = current;
  if (cost <= 0) return true;
  if (!Number.isSafeInteger(cost) || current < cost) return false;
  const next = current - cost;
  world.farm.publicTreasury = next;
  appendLedger(world, -cost, next, reason, actor);
  return true;
}

function settleWalletEscrowTime(world: GameWorld, bot: Bot, action: Action): void {
  const orders = new Set(
    action.resourceChanges
      ?.filter((change) => change.botId === bot.id && change.values?.wallet !== undefined)
      .map((change) => change.order),
  );
  if (!orders.size) return;
  for (const change of [...(action.resourceChanges ?? []), ...(world.resourceTimeline ?? [])]) {
    if (!orders.has(change.order)) continue;
    change.committed = true;
    change.effectiveAt = Math.min(change.effectiveAt, world.time);
  }
}

/** 动作完成时刻把居民自愿捐入的金币记入农场公共账户（中断时原路退还私人钱包）。 */
export function finishFarmTreasuryDonate(
  world: GameWorld,
  bot: Bot,
  action: Action,
  at: number = world.time,
): boolean {
  const data = action.interaction;
  if (!data || data.kind !== "farm-treasury-donate") return false;
  if (data.settled) return true;
  data.settled = true;

  const amount = Math.max(0, Math.floor(data.amount));
  settleWalletEscrowTime(world, bot, action);

  if (action.interrupted) {
    if (amount > 0) bot.wallet += amount;
    const reason = `向农场公共账户捐款 ${amount} G 的行动被打断，金币已原路退还`;
    action.desc = reason;
    world.log("narration", reason, bot.name);
    remember(bot, at, reason, 4);
    world.discardAllPrefetches();
    return true;
  }

  const nextBalance = creditPublicTreasury(world, amount, `${bot.name}自愿捐入公账`, bot);
  const text = `向农场公共账户捐入 ${amount} G（公账余额 ${nextBalance} G）`;
  action.desc = text;
  remember(bot, at, text, 6);
  world.log("action", text, bot.name);
  world.pushEvent({
    type: "farm_treasury_donate",
    category: "daily",
    baseScore: 18,
    bot: bot.name,
    botId: bot.id,
    text: `${bot.name}${text}`,
  });
  world.discardAllPrefetches();
  return true;
}
