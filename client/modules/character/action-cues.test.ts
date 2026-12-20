import assert from "node:assert/strict";
import test from "node:test";
import { waterRevealAt } from "../../shared/water-playback.ts";
import { ActionCues } from "./action-cues.ts";
import { workPhase, type WorkKind } from "./work-motion.ts";

function record() {
  const cues = new ActionCues();
  const played: string[] = [];
  cues.onSound = sound => played.push(sound);
  return { cues, played };
}

test("劳动拟音跟随动作接触帧，采木、野菜和矿洞探险按实际资源目标区分", () => {
  const cases: [WorkKind, string, number, string?][] = [
    ["till", "plot", .53, "hoe"], ["plant", "plot", .32, "plant"],
    ["harvest", "orchard", .49, "harvest"], ["forage", "berry_thicket", .49, "harvest"],
    ["mine", "farm_rock", .53, "mine"], ["craft", "furnace_1", .25, "craft"],
    ["mine", "mine_floor_1", .53], ["mine", "world_tree_floor_1", .53],
  ];
  for (const id of ["farm_tree", "fallen_timber", "pine_grove", "cedar_hollow"]) {
    cases.push(["forage", id, .42, "chop"]);
  }
  for (const [type, target, hit, expected] of cases) {
    const { cues, played } = record(), actor = {};
    const step = { type, target, startedAt: 360, until: 362 };
    for (let frame = 0; frame < 120; frame++) {
      const now = frame / 60, clock = 360 + now;
      const phase = workPhase(type, now, clock, step);
      cues.work(actor, now, clock, phase, { ...step });
      if (frame < 60 && phase < hit) assert.deepEqual(played, [], target);
      if (phase >= hit && expected) {
        assert.deepEqual(played, [expected], target);
        break;
      }
    }
    assert.deepEqual(played, expected ? [expected] : [], target);
  }
});

test("按田格开始时刻和真实出水帧触发，移动或中途切回不会补播", () => {
  const { cues, played } = record(), actor = {};
  const step = { type: "water", startedAt: 0, until: 6, tiles: [0, 2, 4].map(at => ({ x: at / 2, y: 1, at })) };
  for (let frame = 0; frame < 360; frame++) {
    const t = frame / 60, i = Math.floor(t / 2);
    const window = { startedAt: waterRevealAt(step, i), until: (i + 1) * 2 };
    const phase = workPhase("water", t, t, window);
    const visible = (t >= window.startedAt && t < 4) || t > 5.3;
    cues.work(actor, t, t, phase, visible ? step : undefined, window.startedAt);
    assert.equal(played.length, Number(t >= .6) + Number(t >= 3.09));
  }
  assert.deepEqual(played, ["water", "water"]);
});

test("不补播读取存档、时钟回拨、帧跳跃、跨轮或切图错过的劳动声", () => {
  const { cues, played } = record(), actor = {};
  const step = { type: "mine", target: "farm_rock", startedAt: 0, until: 12 };
  function sample(now: number, clock: number, visible = true) {
    const p = workPhase("mine", now, clock, step);
    cues.work(actor, now, clock, p, visible ? step : undefined);
  }
  sample(0, .67);
  sample(.1, .5);
  sample(.2, .68);
  sample(.3, 1.72);
  sample(.4, 3.07);
  sample(.5, 4.15);
  sample(5, 4.25);
  sample(6, 5.4, false);
  sample(6.1, 5.5);
  assert.deepEqual(played, []);
  sample(7, 6.6);
  sample(7.05, 6.66);
  sample(8, 6.66);
  sample(9, 6.4);
  sample(9.05, 6.66);
  sample(9.1, 6.7);
  assert.deepEqual(played, ["mine"]);
});

test("多居民同时接触只响一次，同类重复在 30 倍速下仍按现实秒数限频", () => {
  const cues = new ActionCues(), a = {}, b = {}, c = {};
  let t = 0, last = -Infinity;
  const heard = new Map<string, number>();
  cues.onSound = id => {
    assert.ok(t - last >= .36);
    assert.ok(t - (heard.get(id) ?? -Infinity) >= .8);
    heard.set(id, t);
    last = t;
  };
  const mine = { type: "mine", startedAt: 0, until: 90 };
  const hoe = { ...mine, type: "till" };
  for (let frame = 0; frame < 180; frame++) {
    t = frame / 60;
    const clock = t * 30;
    const p = workPhase("mine", t, clock, mine);
    for (const actor of [a, b]) cues.work(actor, t, clock, p, mine);
    cues.work(c, t, clock, workPhase("till", t, clock, hoe), hoe);
  }
  assert.ok(heard.get("mine")! > 2 && heard.get("hoe")! > 2);
});
