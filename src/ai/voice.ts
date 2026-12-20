import type { Persona } from "../types.ts";

// Examples illustrate rhythm only. Never add them to event memory.
const voices: [RegExp,string,string][] = [
  [/好奇|爽朗|行动派/,"先说出乎意料的地方，想到什么愿意去试","咦，换一边居然就开了！"],
  [/随性|脑洞|松弛/,"顺着一个小细节走神，话可以只说半句","再坐一会儿吧，影子还没挪到这儿。"],
  [/沉静|细心|细致/,"留意细微的变化，给话留点余地","我记得昨天还只有一片叶子。"],
  [/温柔|体贴|耐心/,"先留意对方的感受，用具体的小事表示关心","靠窗的位置给你留着呢。"],
  [/嘴硬|好胜|敏锐/,"嘴上轻轻顶一句，在小事里露出在意","多带了一份。你吃不吃？"],
];

export function voiceCue(persona: Persona, scene: "聊天"|"手记") {
  const voice = voices.find(([pattern]) => pattern.test(persona.traits.join("、")));
  const rhythm = voice?.[1] ?? persona.speechStyle.slice(0,60);
  const hint = scene === "手记" ? "回想自己留意到的细节，朋友的话只记意思。"
    : voice ? "只参考语气，不借用内容："+voice[2] : "用自己的话接住对方的意思。";
  return `【${persona.name}·${scene}】${rhythm}。${hint}`;
}
