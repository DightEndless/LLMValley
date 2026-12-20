import type { BotMoodId } from "./billboard.ts";

export interface SocialLine {
  remote?: boolean;
  at: number; fromId: string; toId: string; toIds?: string[]; text: string; map?: string;
}
type Turn = { line: SocialLine; members: string[]; start: number; end: number; opening: boolean };

// NPC exchanges often arrive in one snapshot, with identical game timestamps.
// Play them in log order on the presentation clock, independently per conversation.
export class SocialPlayback {
  private seen = new Set<string>();
  private turns: Turn[] = [];

  sync(lines: SocialLine[], time: number, now: number) {
    this.turns = this.turns.filter(t => t.end > now);
    const current = new Set<string>();
    for (const line of lines) {
      if (line.at > time || time - line.at > 5 || !line.text.trim()) continue;
      const key = JSON.stringify([line.at, line.fromId, line.toId, line.text, !!line.remote]);
      current.add(key);
      if (this.seen.has(key)) continue;
      this.seen.add(key);
      const members = [...new Set([line.fromId, line.toId, ...(line.toIds ?? [])].filter(Boolean))];
      if (members.length < 2) continue;
      const overlaps = (t: Turn) => t.members.some(id => members.includes(id));
      // Do not replay a whole backlog when opening a busy save.
      this.turns = this.turns.filter(t => !overlaps(t) || t.start <= now + 3.4);
      const start = this.turns.reduce((end, t) => overlaps(t) ? Math.max(end, t.end) : end, now);
      const duration = 2.25 + Math.min(1.15, line.text.length * .064);
      this.turns.push({ line, members, start, end: start + duration, opening: start === now });
    }
    this.seen = current;
  }

  sample(id: string, now: number) {
    const t = this.turns.find(t => t.start <= now && now < t.end && t.members.includes(id));
    if (!t) return;
    const speaking = t.line.fromId === id;
    return { speaking, partnerId: speaking ? t.line.toId : t.line.fromId, line: t.line,
      opening: t.opening, progress: (now - t.start) / (t.end - t.start) };
  }
}

export function socialPose(p: number, speaking: boolean, text: string, mood: BotMoodId | undefined,
  greet: boolean, rhythm: number) {
  const pulse = (center: number, width: number) =>
    .5 + .5 * Math.cos(Math.PI * Math.min(1, Math.abs(p - center) / width));
  const attend = pulse(.5, .5);
  const question = /[?？]/.test(text) || (speaking && mood === "question");
  const quiet = mood === "shy" || mood === "cry" || mood === "sleepy";
  const energy = quiet ? .52 : mood === "happy" || mood === "angry" || /[!！]/.test(text) ? 1.18 : 1;
  const beat = speaking ? pulse(.36, .32) + .58*pulse(.67, .26) : 0;
  const wave = speaking && greet && !quiet && mood !== "angry" ? pulse(.24, .23) : 0;
  const nod = speaking ? .36*beat : pulse(.68 + .018*rhythm, .13) + .44*pulse(.87, .10);
  const hand = beat * energy;
  return {
    lean: (speaking ? .062*hand : .075*attend) + (mood === "angry" ? .05*attend : 0),
    pitch: .19*nod + (quiet ? .13 : question && speaking ? -.09 : 0)*attend,
    tilt: (question ? .16 : quiet ? -.12 : .056) * (speaking ? 1 : -1) * attend,
    twist: -.15*hand,
    arm: -.57*hand - .55*wave,
    elbow: -.72*hand - .42*wave,
    spread: (.19 + .16*Math.sin(32*p))*wave + .11*hand,
  };
}
export type SocialPose = ReturnType<typeof socialPose>;
