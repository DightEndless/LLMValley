import type { RenderActionStep } from "./billboard.ts";

const labels = {
  看海:"sea", 看日落:"sunset", 晒太阳:"sun", 听雨:"rain", 散步:"stroll",
  看星星:"stars", 发呆:"idle", 坐着发呆:"idle", 翻书:"read", 看书:"read", 窗边小坐:"window",
} as const;
export type Leisure = typeof labels[keyof typeof labels];

export function leisureKind(activity:string, step?:RenderActionStep): Leisure | undefined {
  if (step && step.type !== "leisure" && step.type !== "walk") return;
  const label = step?.type === "leisure" ? step.target ?? activity : activity;
  const kind = Object.hasOwn(labels,label) ? labels[label as keyof typeof labels] : undefined;
  return step?.type === "walk" && kind !== "stroll" ? undefined : kind;
}

export function sitsFor(kind?:Leisure) {
  return kind === "read" || kind === "idle" || kind === "window" || kind === "sunset";
}
