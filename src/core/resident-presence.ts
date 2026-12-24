import type { Action, Bot, Position } from "../types.ts";
import type { GameWorld } from "./world.ts";

export function residentAction(world: GameWorld, bot: Bot, at = world.time): Action | undefined {
  const event = world.queue.find((event) => event.type === "action_done" && event.bot === bot.id &&
    !event.action.interrupted && event.action.startedAt <= at && event.action.until > at);
  return event?.type === "action_done" ? event.action : undefined;
}

export function residentPosition(world: GameWorld, bot: Bot, at = world.time): Position {
  const next = world.queue.find((event) => event.type === "action_done" && event.bot === bot.id &&
    !event.action.interrupted && event.action.until > at);
  if (next?.type !== "action_done") return { ...world.viewOrigin(bot).position };
  const action = next.action;
  const origin = action.position ?? world.viewOrigin(bot).position;
  if (at < action.startedAt) return { ...origin };
  const progress = Math.max(0, Math.min(1, (at - action.startedAt) / (action.until - action.startedAt)));
  if (action.path && action.path.length > 1) {
    const step = progress * (action.path.length - 1);
    const i = Math.min(action.path.length - 2, Math.floor(step));
    const a = action.path[i]!;
    const b = action.path[i + 1]!;
    if (a.map !== b.map) return { ...a };
    return { map: a.map, x: a.x + (b.x - a.x) * (step - i), y: a.y + (b.y - a.y) * (step - i) };
  }
  const tiles = action.args?.workTiles ?? action.args?.waterTiles;
  if (Array.isArray(tiles) && tiles.length) {
    const i = Math.min(tiles.length - 1, Math.floor(progress * tiles.length));
    const tile = tiles[i] as Position;
    const previous = (i > 0 ? tiles[i - 1] : tiles[0]) as Position;
    const movement = Math.min(1, (progress * tiles.length - i) / 0.35);
    return { map: tile.map ?? origin.map, x: previous.x + (tile.x - previous.x) * movement,
      y: previous.y + (tile.y - previous.y) * movement };
  }
  return { ...origin };
}

export function residentSocialMode(world: GameWorld, bot: Bot): "chat_while_working" | "defer" | "sleep" {
  const action = residentAction(world, bot);
  if (action?.type === "sleep" || (!action && world.viewOrigin(bot).asleep)) return "sleep";
  if (!action || ["go", "water", "idle", "shop", "talk", "eat", "leisure"].includes(action.type) ||
    action.interaction?.kind === "tavern-gather") return "chat_while_working";
  return "defer";
}
