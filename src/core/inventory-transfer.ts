import type { Item } from "../types.ts";
import { addItemStack } from "./inventory.ts";

export function prepareItemTransfer(stacks: readonly Item[], count: number, destination: readonly Item[], capacity: number, pouch=false): Item[] | undefined {
  const next = destination.map((item) => ({ ...item }));
  let left = count;
  for (const stack of stacks) {
    if (left <= 0) break;
    const taken = Math.min(left, stack.count);
    if (!addItemStack(next, { ...stack, count: taken }, capacity,pouch)) return undefined;
    left -= taken;
  }
  return next;
}
