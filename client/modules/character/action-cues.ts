import type { ActionSound } from "../audio/field-audio.ts";
import type { RenderActionStep } from "./billboard.ts";

// Match workPose/toolEffect: first water and seeds, pull, impact, first tool stroke.
const contact = { water: .30, plant: .32, harvest: .49, chop: .42, mine: .53, hoe: .53, craft: .25 };
type WorkSound = keyof typeof contact;
const timber = new Set(["outing_forest", "farm_tree", "fallen_timber", "pine_grove", "cedar_hollow"]);

function workSound(step: RenderActionStep): WorkSound | undefined {
  switch (step.type) {
    case "till": return "hoe";
    case "harvest": case "water": case "plant": return step.type;
    case "forage": return step.target==="outing_beach"?"hoe":timber.has(step.target ?? "") ? "chop" : "harvest";
    // Expeditions share the mining action but are not pick strikes.
    case "mine": return /^(mine|world_tree)_floor_/.test(step.target ?? "") ? undefined : "mine";
    // Fertiliser is scattered over a series of tiles, not made on a workbench.
    case "craft": return step.tiles?.length ? "plant" : "craft";
  }
}

interface WorkSample {
  sound: WorkSound;
  start: number;
  clock: number;
  phase: number;
  now: number;
}

/** Presentation time, not game minutes. A whole call shares one ring, including
 * the other end, group members, and adjacent turns on the same phone. */
export class ActionCues {
  onSound?: (kind: ActionSound) => void;
  private lastPhone = -Infinity;
  private lastDrop = -Infinity;
  private casts = new WeakMap<object, number>();
  private strokes = new WeakMap<object, WorkSample>();
  private nextWork = 0;
  private nextRepeat = new Map<WorkSound, number>();

  work(actor: object, now: number, clock: number | undefined, phase: number,
    step: RenderActionStep | undefined, start = step?.startedAt) {
    const sound = step && workSound(step);
    if (!sound || clock === undefined || start === undefined) {
      this.strokes.delete(actor);
      return;
    }
    const last = this.strokes.get(actor);
    // Polls replace step objects. The start of this tile remains stable.
    if (!last || last.start !== start || last.sound !== sound) {
      this.strokes.set(actor, { sound, start, clock, phase, now });
      return;
    }
    // Ignore a paused clock or a small rewind as the client resynchronises.
    if (clock <= last.clock) return;
    const hit = contact[sound];
    const crossed = last.phase < hit && phase >= hit && phase < hit + .25 &&
      now - last.now < .35 && clock - last.clock < 1;
    last.clock = clock;
    last.phase = phase;
    last.now = now;
    // Use real seconds even in 30× fast-forward. Drop crowded cues, never queue them.
    if (!crossed || now < this.nextWork || now < (this.nextRepeat.get(sound) ?? 0)) return;
    this.nextWork = now + .36;
    this.nextRepeat.set(sound, now + (sound === "water" ? 1 : .8));
    this.onSound?.(sound);
  }

  phone(now: number, progress: number, opening: boolean, visible: boolean) {
    const fresh = now - this.lastPhone > 6;
    // Hidden calls do not ring when switching maps midway through a turn.
    if (fresh && visible && opening && progress < .2) this.onSound?.("phone");
    if (visible || progress >= .2) this.lastPhone = now;
  }

  fishing(actor: object, now: number, phase: number | undefined, visible: boolean) {
    if (phase === undefined) {
      this.casts.delete(actor);
      return;
    }
    const prior = this.casts.get(actor);
    this.casts.set(actor, phase);
    // toolEffect extends the line between .14 and .27. Don't make a splash
    // when loading an existing save, skipping to the reel-in, or pausing.
    if (visible && prior !== undefined && prior < .27 && phase >= .27 && phase < .81 &&
        now - this.lastDrop > .35) {
      this.lastDrop = now;
      this.onSound?.("bobber");
    }
  }
}
