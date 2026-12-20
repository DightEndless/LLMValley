import type { GameWorld } from "../core/world.ts";
import type { Bot, Position } from "../types.ts";

export function pendingActions(world: GameWorld) {
  return world.queue.flatMap((event) => {
    if (event.type !== "action_done" || event.action.until <= world.time) return [];
    const { interaction, resourceChanges, ...visible } = event.action;
    return [{ botId: event.bot, ...visible }];
  });
}

export function renderPose(world: GameWorld, bot: Bot): Position & { facing: "left" | "right" | "up" | "down"; moving: boolean } {
  const action = bot.currentAction;
  const path = action?.path;
  const origin = world.viewOrigin(bot).position;
  if (!action || !path || path.length < 2) {
    const rawFacing = action?.args?.facing;
    let facing: "left" | "right" | "up" | "down" =
      rawFacing === "left" || rawFacing === "right" || rawFacing === "up" || rawFacing === "down"
        ? rawFacing
        : "down";
    if (!rawFacing && action) {
      const target = action.target ?? "";
      const kind = action.interaction?.kind ?? "";
      if (
        action.type === "craft" ||
        action.type === "shop" ||
        target === "television" ||
        target === "house_chest" ||
        target === "shipping_bin" ||
        target === "mailbox" ||
        target === "plaza_notice_board" ||
        kind === "library-read" ||
        kind.startsWith("board-")
      ) {
        facing = "up";
      }
    }
    return {
      ...(action?.position ?? origin),
      facing,
      moving: false,
    };
  }
  const progress = (world.time - action.startedAt) / (action.until - action.startedAt);
  const step = progress * (path.length - 1);
  const i = Math.min(path.length - 2, Math.floor(step));
  const a = path[i]!, b = path[i + 1]!;
  if (a.map !== b.map) return { ...a, facing: "down" as const, moving: false };
  const f = step - i;
  const dx = b.x - a.x, dy = b.y - a.y;
  const facing = dx > 0 ? "right" : dx < 0 ? "left" : dy < 0 ? "up" : "down";
  return { map: a.map, x: a.x + f * dx, y: a.y + f * dy, facing, moving: true };
}
