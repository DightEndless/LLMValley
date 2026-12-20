import assert from "node:assert/strict";
import { test } from "node:test";
import { SocialPlayback, socialPose } from "./social-motion.ts";

const ask = { at: 720, fromId: "bot", toId: "claire", text: "这个颜色怎么样？" };
const reply = { at: 720, fromId: "claire", toId: "bot", text: "很衬你。" };

test("same-minute NPC answers wait for the player, polling does not restart a turn", () => {
  const playback = new SocialPlayback();
  const lines = [ask, reply];
  playback.sync(lines, 719, 1);
  assert.equal(playback.sample("bot", 1), undefined);
  playback.sync(lines, 720, 2);
  playback.sync(lines, 720, 3);
  assert.equal(playback.sample("bot", 3)?.speaking, true);
  assert.equal(playback.sample("claire", 3)?.speaking, false);
  playback.sync(lines, 727, 5);
  assert.equal(playback.sample("bot", 5)?.speaking, false);
  assert.equal(playback.sample("claire", 5)?.line, reply);
  assert.equal(playback.sample("claire", 5)?.opening, false);
  assert.equal(playback.sample("bot", 8), undefined);
});

test("listeners face the current speaker; independent conversations overlap", () => {
  const playback = new SocialPlayback();
  playback.sync([{ ...ask, toIds: ["claire", "guest"] }, reply,
    { ...ask, fromId: "two", toId: "three" }], 720, 0);
  assert.equal(playback.sample("guest", 1)?.partnerId, "bot");
  assert.equal(playback.sample("three", 1)?.partnerId, "two");
  assert.equal(playback.sample("claire", 3)?.speaking, true);
  playback.sync([ask, reply], 721, 10);
  assert.equal(playback.sample("bot", 10), undefined);
});

test("familiar greeting, quiet delivery, delayed listening nod and neutral endpoints", () => {
  const pose = (p: number, speaker = true, familiar = false, quiet = false) =>
    socialPose(p, speaker, ask.text, quiet ? "shy" : "happy", familiar, 1);
  assert.ok(pose(.24,true,true).arm < pose(.24).arm);
  assert.ok(pose(.24,true,true,true).arm > pose(.24).arm);
  assert.equal(Math.abs(pose(.32,false).arm), 0);
  assert.ok(pose(.70,false).pitch > pose(.32,false).pitch + .12);
  for (const p of [0,1]) for (const speaker of [true,false]) {
    assert.ok(Object.values(pose(p,speaker,true)).every(n => Math.abs(n) < .0001));
  }
});
