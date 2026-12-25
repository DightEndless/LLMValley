import type { GameWorld } from "./world.ts";

export function paymentFacts(world:GameWorld, id:string) {
  const start = (world.day-1)*1440;
  return (world.townLife.goldReceipts ?? []).filter(r=>r.at>=start && r.at<=world.time &&
    (r.fromId===id || (!r.error && r.toId===id))).map(r=>{
    const peer = world.bots.get(r.fromId===id ? r.toId : r.fromId)?.name ?? "队友";
    if (r.error) return `付给${peer}的${r.amount}G未完成（${r.error}）`;
    return r.fromId===id ? `已付给${peer}${r.amount}G` : `已收到${peer}的${r.amount}G`;
  });
}

export function postWallet(world: GameWorld, botId: string, delta: number, reason: string, internal = false) {
  if (!delta) return;
  const entries = world.townLife.walletLedger ??= [];
  entries.push({at:world.time,day:world.day,botId,delta,reason,internal});
  while (entries.length && entries[0]!.day < world.day - 28) entries.shift();
}
