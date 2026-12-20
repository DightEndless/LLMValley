import { apiFetch } from "../api-client.ts";

// Seconds between repeats. Browsing shares a cooldown so that rapidly going
// from a handbook page into a card doesn't turn into a stack of paper sounds.
const interactions = {
  page:    { clip: "ui-page",      level: .17, gap: .27, group: "browse" },
  card:    { clip: "ui-card",      level: .14, gap: .21, group: "browse" },
  cloth:   { clip: "ui-cloth",     level: .09, gap: .34, group: "browse" },
  collect: { clip: "ui-collect",   level: .15, gap: .31, group: "browse" },
  shutter: { clip: "ui-shutter",   level: .16, gap: .36, group: "camera" },
  valley:  { clip: "motif-valley", level: .28, gap: 4,   group: "music" },
} as const;
export type InteractionSound = keyof typeof interactions;
export function isInteractionSound(kind: string): kind is InteractionSound {
  return Object.hasOwn(interactions, kind);
}

// One pair per contact, alternated before varying the speed slightly.
const workLevels = {
  water: .105, harvest: .105, chop: .17, mine: .19, craft: .15, hoe: .14, plant: .155,
};
export type WorkSound = keyof typeof workLevels;
export function isWorkSound(kind: string): kind is WorkSound {
  return Object.hasOwn(workLevels, kind);
}
type WorkClip = `work-${WorkSound}-${1 | 2}`;
const workClips = (Object.keys(workLevels) as WorkSound[]).flatMap<WorkClip>(
  id => [`work-${id}-1`, `work-${id}-2`],
);
const birds = ["air-bird-1", "air-bird-2", "air-bird-3", "air-bird-4"] as const;
const clips = [
  ...Object.values(interactions).map(item => item.clip),
  ...workClips,
  "ring", "pickup", "bobber", "surf-1", "surf-4", "gull-2", "gull-7", "wings", "cluck",
] as const;
type Clip = typeof clips[number] | typeof birds[number] | "air-thunder";
export type ActionSound = "phone" | "bobber" | WorkSound;
export type Habitat = "coast" | "coast-night" | "coop" | "quiet";

export type AirLoop = "leaves" | "ridge" | "square" | "brook" | "cave" | "dusk" | "drizzle" | "rain" | "window" | "hearth";
export interface Landscape {
  layers: Partial<Record<AirLoop, number>>;
  birds: number;
  thunder: number;
}

export function createFieldAudio(ctx: AudioContext, ambience: GainNode, actions: GainNode) {
  const bank = new Map<Clip, AudioBuffer>();
  const requested = new Set<Clip>();
  const secondTake = new Set<WorkSound>();
  const nextInteraction = { browse: 0, camera: 0, music: 0 };
  const pending = new AbortController();
  let habitat: Habitat = "quiet";
  let sky: Landscape = { layers: {}, birds: 0, thunder: 0 };
  let nextBird = 0, lastBird = -1, nextThunder = 0;
  let nextSurf = 0, nextAnimal = 0;
  let surfLeft = true;
  const wildlife = new Map<AudioBufferSourceNode, GainNode>();
  async function load(id: Clip | `air-${AirLoop}`, signal: AbortSignal) {
    try {
      const res = await apiFetch(`/assets/audio/${id}.mp3`, { signal });
      if (!res.ok) throw new Error(String(res.status));
      return await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      if (!signal.aborted) console.warn("拟音载入失败：", id);
    }
  }
  function preload(id: Clip) {
    if (requested.has(id)) return;
    requested.add(id);
    void load(id, pending.signal).then(buffer => {
      if (buffer && !pending.signal.aborted) bank.set(id, buffer);
    });
  }
  clips.forEach(preload);

  // Only live layers retain decoded PCM. A superseded request can finish
  // decoding but must never start playing over the next view.
  interface Layer {
    request: AbortController;
    level: number;
    source?: AudioBufferSourceNode;
    gain?: GainNode;
  }
  const layers = new Map<AirLoop, Layer>();
  function mixLayers(target: Landscape["layers"]) {
    const now = ctx.currentTime;
    for (const [id, layer] of layers) {
      const level = target[id] ?? 0;
      if (level !== layer.level) {
        layer.level = level;
        layer.gain?.gain.setTargetAtTime(level, now, .24);
      }
      if (!level) {
        layer.request.abort();
        layer.source?.stop(now + 1.3);
        layers.delete(id);
      }
    }
    for (const id of Object.keys(target) as AirLoop[]) {
      const level = target[id];
      if (!level || layers.has(id)) continue;
      const layer: Layer = { request: new AbortController(), level };
      layers.set(id, layer);
      void load(`air-${id}`, layer.request.signal).then(buffer => {
        if (!buffer || layer.request.signal.aborted) return;
        const source = layer.source = ctx.createBufferSource();
        const gain = layer.gain = ctx.createGain();
        source.buffer = buffer;
        source.loop = true;
        // Quarter-second handles contain the wrapped signal on both sides.
        // Keep encoder padding outside the exact whole-second loop.
        source.loopStart = .25;
        source.loopEnd = .25 + Math.round(buffer.duration - .5);
        gain.gain.value = 0;
        gain.gain.setTargetAtTime(layer.level, ctx.currentTime, .32);
        source.connect(gain).connect(ambience);
        source.start(ctx.currentTime, .25 + Math.random() * (source.loopEnd - .25));
      });
    }
  }

  function play(id: Clip, bus: GainNode, level: number, pan: number, speed=1, delay=0) {
    const buffer = bank.get(id);
    if (!buffer || ctx.state !== "running") return false;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = speed;
    const gain = ctx.createGain();
    gain.gain.value = level;
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    source.connect(gain).connect(stereo).connect(bus);
    if (bus === ambience) {
      wildlife.set(source, gain);
      source.onended = () => wildlife.delete(source);
    }
    source.start(ctx.currentTime + delay);
    return true;
  }

  function stopWildlife() {
    const now = ctx.currentTime;
    for (const [source,gain] of wildlife) {
      gain.gain.setTargetAtTime(0,now,.018);
      source.stop(now+.1);
    }
    wildlife.clear();
  }

  return {
    scene(next: Habitat, landscape: Landscape) {
      mixLayers(landscape.layers);
      if (landscape.birds && !sky.birds) {
        birds.forEach(preload);
        nextBird = ctx.currentTime + 1.3 + Math.random() * 3;
      }
      if (landscape.thunder && !sky.thunder) {
        preload("air-thunder");
        nextThunder = ctx.currentTime + 3 + Math.random() * 6;
      }
      if (habitat !== next || !!sky.birds !== !!landscape.birds || sky.thunder !== landscape.thunder) {
        stopWildlife();
      }
      sky = landscape;
      if (habitat === next) return;
      habitat = next;
      nextSurf = ctx.currentTime;
      nextAnimal = ctx.currentTime + 4 + Math.random()*7;
    },
    pulse() {
      const now = ctx.currentTime;
      if (sky.birds && now >= nextBird) {
        const options = lastBird < 0 ? birds.length : birds.length - 1;
        const index = (lastBird + 1 + Math.floor(Math.random() * options)) % birds.length;
        play(birds[index], ambience, .038 + Math.random() * .017, Math.random() * 1.3 - .65, .89 + Math.random() * .15);
        lastBird = index;
        nextBird = now + 3 + (2.2 + Math.random() * 2.8) / sky.birds;
        nextAnimal = Math.max(nextAnimal, now + 4.5);
      }
      if (sky.thunder && now >= nextThunder) {
        play("air-thunder", ambience, sky.thunder, Math.random() * .6 - .3, .84 + Math.random() * .24);
        nextThunder = now + 36 + Math.random() * 64;
      }
      if (habitat === "quiet") return;
      if (habitat !== "coop" && now >= nextSurf) {
        const left = surfLeft;
        play(left ? "surf-1" : "surf-4", ambience, .145, left ? -.39 : .39, .88+Math.random()*.2);
        surfLeft = !left;
        nextSurf = now + 2.75 + Math.random()*.9;
      }
      if (now < nextAnimal || habitat === "coast-night") return;
      const side = Math.random() < .5 ? -1 : 1;
      if (habitat === "coop") {
        play("cluck", ambience, .095, side*.29, .92+Math.random()*.19);
        nextBird = Math.max(nextBird, now + 3);
      } else {
        play(Math.random() < .5 ? "gull-2" : "gull-7", ambience, .078, side*.58, .91+Math.random()*.15);
        if (Math.random() < .45) {
          play("wings", ambience, .1, side*.28, .93, .83);
          play("wings", ambience, .07, -side*.28, 1.04, 1.4);
        }
      }
      nextAnimal = now + 18 + Math.random()*23;
    },
    action(id: ActionSound) {
      if (isWorkSound(id)) {
        const take = secondTake.has(id) ? 2 : 1;
        const rate = .96 + Math.random() * .08;
        const pan = (Math.random() - .5) * .24;
        if (take === 1) secondTake.add(id);
        else secondTake.delete(id);
        return play(`work-${id}-${take}`, actions, workLevels[id], pan, rate)
          || play(`work-${id}-${take === 1 ? 2 : 1}`, actions, workLevels[id], pan, rate);
      }
      if (id === "bobber") return play(id, actions, .21, 0, .94+Math.random()*.16);
      if (!play("ring", actions, .135, .09, 1.08)) return false;
      play("pickup", actions, .17, 0, 1, .78);
      return true;
    },
    interaction(id: InteractionSound) {
      const { clip, level, gap, group } = interactions[id];
      if (ctx.currentTime < nextInteraction[group]) return true;
      nextInteraction[group] = ctx.currentTime + gap;
      // Slight variation in paper and fabric only. Never pitch-shift the motif.
      const rate = group === "browse" ? .97 + Math.random() * .06 : 1;
      return play(clip, actions, level, 0, rate);
    },
    dispose() {
      pending.abort();
      mixLayers({});
      stopWildlife();
      bank.clear();
    },
  };
}
