// ============================================================
// 原生 Web Audio 环境底声与本地采样拟音
// ============================================================
import {
  createFieldAudio, isInteractionSound, isWorkSound,
  type ActionSound, type Habitat, type InteractionSound, type Landscape,
} from "./field-audio.ts";

export type { InteractionSound };

export type AmbienceBedId =
  | "breeze"
  | "rain_outdoor"
  | "rain_indoor"
  | "ocean"
  | "hearth"
  | "watermill"
  | "underground"
  | "snow"
  | "night_crickets";

type SynthFoley = "step" | "water" | "harvest" | "coin" | "door" | "page" | "bubble";
export type FoleyKind = SynthFoley | ActionSound | InteractionSound;

export interface SoundscapeContext {
  map: string;
  weather: string;
  hour: number;
  season: string;
  isIndoor: boolean;
  hasChickens?: boolean;
  busySquare?: boolean;
}

export interface AmbienceProfile {
  bed: AmbienceBedId;
  filterHz: number;
  bedGain: number;
  birdRate: number;
  cricketRate: number;
  crackleRate: number;
}

export interface AudioPrefs {
  muted: boolean;
  ambienceVol: number;
  foleyVol: number;
}

const STORAGE_KEY = "lv-audio:v1";
const HEARTH_INTERIORS = new Set([
  "house",
  "in_shop_tavern",
  "in_town_hall_home",
  "in_house_west_2",
  "in_forest_cabin",
  "in_shop_blacksmith",
]);

export const DEFAULT_AUDIO_PREFS: AudioPrefs = {
  muted: false,
  ambienceVol: 0.42,
  foleyVol: 0.5,
};

export function clampUnit(n: number, fallback: number): number {
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

export function loadAudioPrefs(raw: string | null): AudioPrefs {
  if (!raw) return { ...DEFAULT_AUDIO_PREFS };
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      muted: typeof parsed.muted === "boolean" ? parsed.muted : DEFAULT_AUDIO_PREFS.muted,
      ambienceVol: clampUnit(Number(parsed.ambienceVol), DEFAULT_AUDIO_PREFS.ambienceVol),
      foleyVol: clampUnit(Number(parsed.foleyVol), DEFAULT_AUDIO_PREFS.foleyVol),
    };
  } catch {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

export function resolveAmbienceProfile(ctx: SoundscapeContext): AmbienceProfile {
  const weather = (ctx.weather || "sunny").toLowerCase();
  const rainy = weather === "rain" || weather === "storm";
  const hour = ((ctx.hour % 24) + 24) % 24;
  const isNight = hour >= 20 || hour < 5.5;
  const isMorning = hour >= 5.5 && hour < 10;

  if (ctx.map === "mine") {
    return { bed: "underground", filterHz: 245, bedGain: .065, birdRate: 0, cricketRate: 0, crackleRate: 0 };
  }
  if (rainy) {
    return ctx.isIndoor
      ? { bed: "rain_indoor", filterHz: 460, bedGain: 0.22, birdRate: 0, cricketRate: 0, crackleRate: HEARTH_INTERIORS.has(ctx.map) ? 0.35 : 0 }
      : { bed: "rain_outdoor", filterHz: weather === "storm" ? 1850 : 920, bedGain: weather === "storm" ? 0.32 : 0.07, birdRate: 0, cricketRate: 0, crackleRate: 0 };
  }
  if (ctx.map === "in_watermill") {
    return { bed: "watermill", filterHz: 620, bedGain: 0.2, birdRate: 0, cricketRate: 0, crackleRate: 0 };
  }
  if (ctx.isIndoor) {
    const hasHearth = HEARTH_INTERIORS.has(ctx.map);
    return {
      bed: hasHearth ? "hearth" : "breeze",
      filterHz: hasHearth ? 520 : 380,
      bedGain: hasHearth ? 0.12 : 0.06,
      birdRate: 0,
      cricketRate: 0,
      crackleRate: hasHearth ? 0.45 : 0,
    };
  }
  if (ctx.map === "beach") {
    // Keep the procedural rumble behind the sampled breakers.
    return { bed: "ocean", filterHz: 420, bedGain: 0.085, birdRate: isNight || weather === "snow" ? 0 : 0.08, cricketRate: 0, crackleRate: 0 };
  }
  if (weather === "snow") {
    return { bed: "snow", filterHz: 320, bedGain: .055, birdRate: 0, cricketRate: 0, crackleRate: 0 };
  }
  if (isNight) {
    const warmNight = ctx.season === "summer" || ctx.season === "autumn" || ctx.season === "spring";
    return { bed: "night_crickets", filterHz: 480, bedGain: 0.09, birdRate: 0, cricketRate: warmNight ? (ctx.season === "summer" ? .38 : .22) : 0, crackleRate: 0 };
  }
  return {
    bed: "breeze",
    filterHz: ctx.map === "forest" ? 680 : 540,
    bedGain: ctx.map === "forest" ? 0.14 : 0.1,
    birdRate: isMorning ? 0.42 : 0.16,
    cricketRate: 0,
    crackleRate: 0,
  };
}

export function resolveLandscape(ctx: SoundscapeContext, profile = resolveAmbienceProfile(ctx)): Landscape {
  const { map } = ctx;
  const { bed, birdRate, cricketRate, crackleRate } = profile;
  const layers: Landscape["layers"] = {};
  const view = { layers, birds: 0, thunder: 0 };
  if (bed === "underground") {
    layers.cave = .24;
    return view;
  }
  if (ctx.weather.toLowerCase() === "storm") view.thunder = ctx.isIndoor ? .11 : .28;
  if (ctx.isIndoor) {
    if (bed === "rain_indoor") layers.window = .19;
    if (crackleRate) layers.hearth = .076;
    if (map === "in_watermill") layers.brook = .155;
    return view;
  }
  if (bed === "rain_outdoor") {
    if (view.thunder) layers.rain = .20;
    else layers.drizzle = .135;
  }
  if (map === "beach") return view; // waves and gulls have their own timing

  const hour = ((ctx.hour % 24) + 24) % 24;
  const wet = bed === "rain_outdoor";
  const snow = bed === "snow";
  if (map === "town") {
    if (ctx.busySquare) layers.square = .20;
    else if (hour >= 8 && hour < 18 && !wet && !snow) layers.square = .085;
  }
  if (map === "lake" || map === "river") layers.brook = wet || snow ? .07 : .13;
  if (map === "mountain" || snow) layers.ridge = snow ? .09 : wet ? .105 : .22;
  else if (!wet) layers.leaves = map === "forest" ? .23 : map === "town" ? .08 : .14;
  if (cricketRate && map !== "mountain") layers.dusk = cricketRate * (map === "town" ? .09 : .14);
  view.birds = birdRate * (map === "forest" ? 1.65 : map === "town" || map === "mountain" ? .5 : 1);
  return view;
}

export function resolveHabitat(ctx: SoundscapeContext, profile = resolveAmbienceProfile(ctx)): Habitat {
  if (profile.bed === "ocean") return profile.birdRate > 0 ? "coast" : "coast-night";
  // Match FarmLivestockAndAutoSystem: animals are indoors at night and in rain/snow.
  const hour = ((ctx.hour % 24) + 24) % 24;
  if (ctx.map === "farm" && !ctx.isIndoor && ctx.hasChickens && hour >= 6 && hour < 19 &&
      profile.bed === "breeze" && ctx.weather.toLowerCase() !== "snow") return "coop";
  return "quiet";
}

export interface SoundscapeHandle {
  updateScene: (ctx: SoundscapeContext) => void;
  playFoley: (kind: FoleyKind) => void;
  getPrefs: () => AudioPrefs;
  setPrefs: (next: Partial<AudioPrefs>) => void;
  toggleMute: () => boolean;
  dispose: () => void;
}

export function createSoundscape(): SoundscapeHandle {
  let prefs: AudioPrefs = DEFAULT_AUDIO_PREFS;
  try {
    prefs = loadAudioPrefs(typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null);
  } catch {
    prefs = { ...DEFAULT_AUDIO_PREFS };
  }

  let audioCtx: AudioContext | null = null;
  let ambienceBus: GainNode | null = null;
  let field: ReturnType<typeof createFieldAudio> | undefined;
  let habitat: Habitat = "quiet";
  let landscape: Landscape = { layers: {}, birds: 0, thunder: 0 };
  let bedGainNode: GainNode | null = null;
  let bedFilterNode: BiquadFilterNode | null = null;
  let foleyGainNode: GainNode | null = null;
  let lfoGainNode: GainNode | null = null;
  let profile: AmbienceProfile = resolveAmbienceProfile({
    map: "farm",
    weather: "sunny",
    hour: 7,
    season: "spring",
    isIndoor: false,
  });
  let pulseTimer: number | null = null;
  let disposed = false;

  const persistPrefs = (): void => {
    try {
      if (typeof localStorage !== "undefined") {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
      }
    } catch {
      /* ignore */
    }
  };

  const applyGains = (): void => {
    if (!audioCtx || !bedGainNode || !bedFilterNode || !foleyGainNode || !ambienceBus) return;
    const now = audioCtx.currentTime;
    // LFO and intermittent wildlife must be upstream of the volume/mute bus.
    const targetBed = profile.bedGain * (Object.keys(landscape.layers).length ? .37 : 1);
    const targetFoley = prefs.muted ? 0 : prefs.foleyVol;
    ambienceBus.gain.setTargetAtTime(prefs.muted ? 0 : prefs.ambienceVol, now, .015);
    bedGainNode.gain.cancelScheduledValues(now);
    bedGainNode.gain.setTargetAtTime(targetBed, now, 0.22);
    bedFilterNode.frequency.cancelScheduledValues(now);
    bedFilterNode.frequency.setTargetAtTime(profile.filterHz, now, 0.25);
    foleyGainNode.gain.cancelScheduledValues(now);
    foleyGainNode.gain.setTargetAtTime(targetFoley, now, 0.015);
    if (lfoGainNode) {
      // Let the field recording carry the swells in light rain.
      const depth = landscape.layers.drizzle ? .003 : profile.bed === "ocean" ? .027 : .015;
      lfoGainNode.gain.setTargetAtTime(depth, now, 0.35);
    }
  };

  const ensureAudio = (): boolean => {
    if (disposed || typeof window === "undefined") return false;
    if (audioCtx) {
      if (audioCtx.state === "suspended") void audioCtx.resume().catch(() => {});
      return true;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    try {
      const ctx = new Ctor();
      audioCtx = ctx;

      // 生成 3 秒无缝粉红近似噪声循环作为环境底噪
      const sampleLen = ctx.sampleRate * 3;
      const buf = ctx.createBuffer(1, sampleLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < sampleLen; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        data[i] = (b0 + b1 + b2 + white * 0.02) * 0.6;
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = profile.filterHz;

      const bedGain = ctx.createGain();
      bedGain.gain.value = 0;

      // 海浪/微风慢呼吸 LFO
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.14;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain).connect(bedGain.gain);
      lfo.start();

      const ambience = ctx.createGain();
      ambience.gain.value = prefs.muted ? 0 : prefs.ambienceVol;
      ambience.connect(ctx.destination);
      ambienceBus = ambience;
      src.connect(filter).connect(bedGain).connect(ambience);
      src.start();

      const foleyGain = ctx.createGain();
      foleyGain.gain.value = prefs.muted ? 0 : prefs.foleyVol;
      foleyGain.connect(ctx.destination);

      bedFilterNode = filter;
      bedGainNode = bedGain;
      foleyGainNode = foleyGain;
      field = createFieldAudio(ctx, ambience, foleyGain);
      field.scene(habitat, landscape);
      lfoGainNode = lfoGain;
      applyGains();

      if (pulseTimer === null) {
        pulseTimer = window.setInterval(() => {
          if (disposed || !audioCtx || audioCtx.state !== "running" || prefs.muted || prefs.ambienceVol <= 0.01) return;
          field?.pulse();
        }, 1600);
      }
      return true;
    } catch {
      return false;
    }
  };

  const unlockOnce = (): void => {
    if (ensureAudio()) {
      window.removeEventListener("pointerdown", unlockOnce, true);
      window.removeEventListener("keydown", unlockOnce, true);
    }
  };

  if (typeof window !== "undefined") {
    // The title screen stops propagation to keep the camera still during creation.
    window.addEventListener("pointerdown", unlockOnce, { passive: true, capture: true });
    window.addEventListener("keydown", unlockOnce, { passive: true, capture: true });
  }

  return {
    updateScene(ctx: SoundscapeContext): void {
      profile = resolveAmbienceProfile(ctx);
      habitat = resolveHabitat(ctx, profile);
      landscape = resolveLandscape(ctx, profile);
      field?.scene(habitat, landscape);
      applyGains();
    },
    playFoley(kind: FoleyKind): void {
      if (disposed || prefs.muted || prefs.foleyVol <= 0.01) return;
      if (!audioCtx || audioCtx.state !== "running" || !foleyGainNode) return;
      if (isWorkSound(kind)) {
        if (!field?.action(kind) && (kind === "water" || kind === "harvest")) {
          synthesizeFoley(audioCtx, foleyGainNode, kind);
        }
        return;
      }
      if (kind === "bobber" || kind === "phone") {
        if (!field?.action(kind)) synthesizeFoley(audioCtx, foleyGainNode, kind === "phone" ? "bubble" : "water");
        return;
      }
      if (isInteractionSound(kind)) {
        if (!field?.interaction(kind) && kind === "page") synthesizeFoley(audioCtx, foleyGainNode, "page");
        return;
      }
      synthesizeFoley(audioCtx, foleyGainNode, kind);
    },
    getPrefs(): AudioPrefs {
      return { ...prefs };
    },
    setPrefs(next: Partial<AudioPrefs>): void {
      if (typeof next.muted === "boolean") prefs.muted = next.muted;
      if (typeof next.ambienceVol === "number") prefs.ambienceVol = clampUnit(next.ambienceVol, prefs.ambienceVol);
      if (typeof next.foleyVol === "number") prefs.foleyVol = clampUnit(next.foleyVol, prefs.foleyVol);
      persistPrefs();
      ensureAudio();
      applyGains();
    },
    toggleMute(): boolean {
      prefs.muted = !prefs.muted;
      persistPrefs();
      ensureAudio();
      applyGains();
      return prefs.muted;
    },
    dispose(): void {
      disposed = true;
      field?.dispose();
      field = undefined;
      if (pulseTimer !== null && typeof window !== "undefined") {
        window.clearInterval(pulseTimer);
        pulseTimer = null;
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("pointerdown", unlockOnce, true);
        window.removeEventListener("keydown", unlockOnce, true);
      }
      void audioCtx?.close().catch(() => {});
      audioCtx = null;
    },
  };
}

function synthesizeFoley(ctx: AudioContext, dest: GainNode, kind: SynthFoley): void {
  const now = ctx.currentTime;
  const tone = (freq: number, endFreq: number, dur: number, vol: number, type: OscillatorType = "sine", delay = 0): void => {
    const t = now + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.015, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  };

  switch (kind) {
    case "coin":
      tone(987.77, 987.77, 0.09, 0.14, "sine", 0);
      tone(1318.5, 1318.5, 0.18, 0.13, "sine", 0.065);
      break;
    case "harvest":
      tone(523.25, 523.25, 0.09, 0.14, "triangle", 0);
      tone(659.25, 659.25, 0.14, 0.13, "triangle", 0.06);
      break;
    case "door":
      tone(175, 110, 0.09, 0.16, "triangle", 0);
      tone(240, 180, 0.06, 0.1, "sine", 0.05);
      break;
    case "water":
      tone(420, 760, 0.14, 0.08, "sine", 0);
      tone(620, 380, 0.12, 0.07, "sine", 0.07);
      break;
    case "page":
      tone(680, 1120, 0.06, 0.06, "triangle", 0);
      break;
    case "bubble":
      tone(520, 780, 0.08, 0.08, "sine", 0);
      break;
    case "step":
      tone(130 + Math.random() * 35, 85, 0.05, 0.06, "triangle", 0);
      break;
  }
}
