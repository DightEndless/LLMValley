import { randomUUID } from "node:crypto";
import type { GameWorld } from "../core/world.ts";

type Application = {
  key: string;
  name: string;
  intro: string;
  status: "pending" | "approved" | "declined";
  identity?: "self" | "role";
  resident?: string;
};
export const applications = new WeakMap<GameWorld, Application>();

export function applyToTown(world: GameWorld, name: string, intro: string) {
  const previous = applications.get(world);
  if (previous && previous.status !== "declined") return previous;
  if (world.pendingArrival || world.bots.size >= 4) return;
  const request: Application = { key: randomUUID(), name, intro, status: "pending" };
  applications.set(world, request);
  return request;
}
