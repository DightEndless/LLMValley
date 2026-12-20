import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DEFAULT_AUDIO_PREFS,
  createSoundscape,
  loadAudioPrefs,
  resolveAmbienceProfile,
  resolveHabitat,
  resolveLandscape,
} from "./soundscape.ts";
import { ActionCues } from "../character/action-cues.ts";
import { createFieldAudio } from "./field-audio.ts";

test("共享拟音：海滩夜间只留浪，鸡叫遵循牧场出舍条件", () => {
  const scene = {map:"beach", weather:"sunny", hour:9, season:"summer", isIndoor:false};
  assert.equal(resolveHabitat(scene), "coast");
  assert.equal(resolveHabitat({...scene, hour:21}), "coast-night");
  assert.equal(resolveHabitat({...scene, weather:"storm"}), "quiet");
  const farm = {...scene, map:"farm", hasChickens:true};
  assert.equal(resolveHabitat({...farm, hour:6}), "coop");
  for (const change of [{hour:5.9},{hour:19},{weather:"snow"},{weather:"rain"},
    {weather:"storm"},{isIndoor:true},{hasChickens:false},{map:"town"}]) {
    assert.equal(resolveHabitat({...farm,...change}), "quiet");
  }
});

test("同一通电话的两端、连续回复、切图与忙碌时段不得重复响铃", () => {
  const cues = new ActionCues();
  const sounds: string[] = [];
  cues.onSound = id => sounds.push(id);
  cues.phone(0,0,true,false);
  cues.phone(0,0,true,true);
  cues.phone(0,.01,true,true);
  cues.phone(2,.8,true,true);
  cues.phone(2.5,0,false,true);
  cues.phone(6,0,true,true);
  cues.phone(20,.68,true,true);
  assert.deepEqual(sounds, ["phone"]);
  cues.phone(28,0,true,true);
  assert.deepEqual(sounds, ["phone","phone"]);
});

test("只在浮漂实际到水面时播放，忽略已抛竿、隐藏、静止和同时落水的重复事件", () => {
  const cues = new ActionCues(), a = {}, b = {};
  const sounds: string[] = [];
  cues.onSound = id => sounds.push(id);
  cues.fishing(a,0,.5,true);
  cues.fishing(a,1,.12,false);
  cues.fishing(a,2,.28,false);
  cues.fishing(a,3,.32,true);
  assert.equal(sounds.length,0);
  for (const actor of [a,b]) {
    cues.fishing(actor,4,.21,true);
    cues.fishing(actor,4.1,.27,true);
    cues.fishing(actor,5,.27,true);
  }
  cues.fishing(a,6,.1,true);
  cues.fishing(a,7,.93,true);
  cues.fishing(a,8,undefined,true);
  cues.fishing(a,9,.1,true);
  cues.fishing(a,10,.3,true);
  assert.deepEqual(sounds, ["bobber","bobber"]);
});

test("WP-11: resolveAmbienceProfile 按地图、室内外、昼夜和天气准确切换声场（含隔窗听雨）", () => {
  const rainOut = resolveAmbienceProfile({ map: "farm", weather: "rain", hour: 10, season: "spring", isIndoor: false });
  const rainIn = resolveAmbienceProfile({ map: "house", weather: "rain", hour: 10, season: "spring", isIndoor: true });
  assert.equal(rainOut.bed, "rain_outdoor");
  assert.equal(rainIn.bed, "rain_indoor");
  assert.ok(rainIn.filterHz < rainOut.filterHz, "室内雨声应使用更低频低通滤波模拟隔窗听雨");
  assert.ok(rainIn.crackleRate > 0, "农舍带壁炉雨天保留微弱壁炉声");

  const beach = resolveAmbienceProfile({ map: "beach", weather: "sunny", hour: 14, season: "summer", isIndoor: false });
  assert.equal(beach.bed, "ocean");

  const watermill = resolveAmbienceProfile({ map: "in_watermill", weather: "sunny", hour: 12, season: "spring", isIndoor: true });
  assert.equal(watermill.bed, "watermill");

  const morning = resolveAmbienceProfile({ map: "farm", weather: "sunny", hour: 7, season: "spring", isIndoor: false });
  const afternoon = resolveAmbienceProfile({ map: "farm", weather: "sunny", hour: 15, season: "spring", isIndoor: false });
  assert.ok(morning.birdRate > afternoon.birdRate, "清晨鸟鸣频率高于午后");

  const night = resolveAmbienceProfile({ map: "town", weather: "sunny", hour: 22, season: "summer", isIndoor: false });
  assert.equal(night.bed, "night_crickets");
  assert.ok(night.cricketRate > 0);
});

test("地域声场依当前地图、天气和开市状态选层，矿洞不透雨雪，冬夜无虫", () => {
  const day = { map: "farm", weather: "sunny", hour: 9, season: "summer", isIndoor: false };
  const town = { ...day, map: "town" };
  assert.ok(resolveLandscape({ ...day, map: "forest" }).birds > resolveLandscape(day).birds);
  assert.ok(resolveLandscape({ ...town, busySquare: true }).layers.square! > resolveLandscape(town).layers.square!);
  assert.ok(!resolveLandscape({ ...town, hour: 22 }).layers.square);
  assert.ok(resolveLandscape({ ...day, map: "lake" }).layers.brook);
  assert.ok(resolveLandscape({ ...day, map: "mountain" }).layers.ridge);
  const night = { ...day, hour: 22 };
  assert.ok(resolveLandscape(night).layers.dusk);
  assert.ok(!resolveLandscape({ ...night, season: "winter" }).layers.dusk);
  const snow = resolveLandscape({ ...day, weather: "snow" });
  assert.ok(snow.layers.ridge && !snow.birds && !snow.layers.dusk);
  const storm = { ...day, weather: "storm" };
  const wet = resolveLandscape(storm);
  const dry = resolveLandscape({ ...storm, map: "house", isIndoor: true });
  assert.ok(wet.layers.rain && !wet.birds && !wet.layers.window);
  assert.ok(dry.layers.window && dry.layers.hearth && !dry.layers.rain && dry.thunder < wet.thunder);
  assert.deepEqual(resolveLandscape({ ...storm, map: "mine" }), { layers: { cave: .24 }, birds: 0, thunder: 0 });
});

test("WP-11: 音频偏好容错解析与无浏览器环境安全降级", () => {
  assert.deepEqual(loadAudioPrefs(null), DEFAULT_AUDIO_PREFS);
  assert.deepEqual(loadAudioPrefs("{bad-json"), DEFAULT_AUDIO_PREFS);
  assert.deepEqual(loadAudioPrefs(JSON.stringify({ muted: true, ambienceVol: 5, foleyVol: -1 })), {
    muted: true,
    ambienceVol: 1,
    foleyVol: 0,
  });

  const s = createSoundscape();
  assert.equal(s.toggleMute(), true);
  s.setPrefs({ ambienceVol: 0.6, foleyVol: 0.3 });
  assert.deepEqual(s.getPrefs(), { muted: true, ambienceVol: 0.6, foleyVol: 0.3 });
  s.playFoley("coin");
  s.dispose();
});

test("环境层按需加载、保留同一层、切图不播迟到的录音；劳动采样交替", async t => {
  const started: string[] = [], stopped: string[] = [], requested: string[] = [];
  const cave = Promise.withResolvers<void>();
  class NodeStub {
    buffer?: { id: string };
    gain = { value: 0, setTargetAtTime() {} };
    playbackRate = { value: 1 };
    pan = { value: 0 };
    connect(next: unknown) { return next; }
    start() { started.push(this.buffer!.id); }
    stop() { stopped.push(this.buffer!.id); }
  }
  const ctx = {
    currentTime: 0, state: "running",
    createGain: () => new NodeStub(),
    createStereoPanner: () => new NodeStub(),
    createBufferSource: () => new NodeStub(),
    async decodeAudioData(data: ArrayBuffer) {
      const id = new TextDecoder().decode(data);
      if (id === "air-cave") await cave.promise;
      return { id, duration: 18.5 };
    },
  };
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const id = url.split("/").at(-1)!.replace(".mp3", "");
    requested.push(id);
    return new Response(id);
  });
  const bus = () => new NodeStub() as unknown as GainNode;
  const field = createFieldAudio(ctx as unknown as AudioContext, bus(), bus());
  const settle = () => new Promise<void>(resolve => setImmediate(resolve));
  const day = { weather: "sunny", hour: 11, season: "summer", isIndoor: false };
  const visit = (map: string) => field.scene("quiet", resolveLandscape({ ...day, map }));
  visit("mine");
  await settle();
  visit("farm");
  cave.resolve();
  await settle();
  visit("forest");
  visit("forest");
  await settle();
  assert.deepEqual(started, ["air-leaves"]);
  assert.equal(requested.filter(s => s === "air-leaves").length, 1);
  assert.ok(!requested.includes("air-rain"));
  assert.ok(!requested.includes("air-drizzle"));
  assert.deepEqual(stopped, []);
  visit("mountain");
  await settle();
  assert.deepEqual(stopped, ["air-leaves"]);
  field.action("water");
  field.action("water");
  assert.deepEqual(started, ["air-leaves", "air-ridge", "work-water-1", "work-water-2"]);
  field.dispose();
  assert.deepEqual(stopped, ["air-leaves", "air-ridge"]);
});

test("小雨用独立实录，进屋切到窗雨，暴雨才有瓦顶雨与雷声", () => {
  const scene = { map: "farm", weather: "rain", hour: 11, season: "summer", isIndoor: false };
  const light = resolveLandscape(scene);
  assert.ok(light.layers.drizzle && !light.layers.rain && !light.thunder);
  assert.ok(readFileSync(new URL("../../../assets/audio/air-drizzle.mp3", import.meta.url)).length);
  const inside = resolveLandscape({ ...scene, map: "house", isIndoor: true });
  assert.ok(inside.layers.window && !inside.layers.drizzle && !inside.thunder);
  const storm = resolveLandscape({ ...scene, weather: "storm" });
  assert.ok(storm.layers.rain && !storm.layers.drizzle && storm.thunder);
  assert.ok(light.layers.drizzle < storm.layers.rain);
});

test("实机交互音：解锁后读取本地成品，翻页试衣防连响，快门与启程不被吞，统一静音", async (t) => {
  const played: string[] = [];
  const requests: string[] = [];
  const params = () => ({
    value: 0, cancelScheduledValues() {}, setTargetAtTime(v: number) { this.value = v; },
  });
  let now = 0;
  class AudioNodeStub {
    gain = params();
    pan = params();
    playbackRate = params();
    frequency = params();
    buffer?: string;
    connect(dest: unknown) { return dest; }
    start() {
      if (typeof this.buffer !== "string") return; // exclude the generated ambience loop
      played.push(this.buffer);
      if (this.buffer === "motif-valley") assert.equal(this.playbackRate.value, 1);
    }
  }
  class AudioContextStub {
    state = "running";
    sampleRate = 8000;
    get currentTime() { return now; }
    createBuffer() { return { getChannelData: () => new Float32Array(0) }; }
    createGain() { return new AudioNodeStub(); }
    createOscillator = this.createGain;
    createBiquadFilter = this.createGain;
    createStereoPanner = this.createGain;
    createBufferSource = this.createGain;
    async decodeAudioData(bytes: ArrayBuffer) { return new TextDecoder().decode(bytes); }
    async close() {}
  }
  const browser = Object.assign(new EventTarget(), {
    AudioContext: AudioContextStub, setInterval: () => 1, clearInterval() {},
  });
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: browser });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
  t.mock.method(globalThis, "fetch", async (url: string) => {
    requests.push(url);
    return new Response(url.split("/").at(-1)!.replace(".mp3", ""));
  });
  const audio = createSoundscape();
  audio.playFoley("card");
  assert.deepEqual(requests, []);
  browser.dispatchEvent(new Event("pointerdown"));
  browser.dispatchEvent(new Event("keydown"));
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(requests.length, new Set(requests).size);
  for (const url of requests) {
    assert.match(url, /^\/assets\/audio\/[\w-]+\.mp3$/);
    assert.ok(readFileSync(new URL("../../.." + url, import.meta.url)).length > 0, url);
  }
  audio.playFoley("page");
  now = .12;
  audio.playFoley("page");
  audio.playFoley("card");
  now = .3;
  audio.playFoley("card");
  now = .6;
  audio.playFoley("cloth");
  now = .7;
  audio.playFoley("cloth");
  now = 1;
  audio.playFoley("collect");
  audio.playFoley("shutter");
  audio.playFoley("shutter");
  audio.playFoley("valley");
  audio.playFoley("valley");
  now = 10;
  audio.setPrefs({ muted: true });
  audio.playFoley("shutter");
  audio.playFoley("chop");
  audio.setPrefs({ muted: false, foleyVol: 0 });
  audio.playFoley("cloth");
  audio.playFoley("water");
  audio.setPrefs({ foleyVol: .4, ambienceVol: 0 });
  audio.playFoley("card");
  audio.dispose();
  now = 12;
  audio.playFoley("page");
  assert.deepEqual(played, ["ui-page", "ui-card", "ui-cloth", "ui-collect", "ui-shutter", "motif-valley", "ui-card"]);
});
