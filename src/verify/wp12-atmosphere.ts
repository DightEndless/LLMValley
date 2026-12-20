import assert from "node:assert/strict";
import test from "node:test";
import { seasonalParticleStyle } from "../../client/modules/weather.ts";
import { sampleSkyAtHour } from "../../client/engine/lighting.ts";

test("WP-12: 四季粒子样式区分春花瓣、夏萤火虫、秋枫叶、冬微雪并在雨天隐藏", () => {
  const spring = seasonalParticleStyle("spring", "sunny", 0);
  const autumn = seasonalParticleStyle("autumn", "sunny", 0);
  const summer = seasonalParticleStyle("summer", "sunny", 0.9);
  const winter = seasonalParticleStyle("winter", "sunny", 0.2);
  const rainy = seasonalParticleStyle("spring", "rain", 0);

  assert.equal(spring.active, true);
  assert.equal(spring.color, 0xffb7cc);
  assert.equal(autumn.active, true);
  assert.equal(autumn.color, 0xe87e35);
  assert.ok(summer.fireflyBoost > spring.fireflyBoost, "夏夜萤火虫更盛");
  assert.equal(winter.active, true);
  assert.equal(winter.fireflyBoost, 0, "冬夜无萤火虫");
  assert.equal(rainy.active, false);
});

test("WP-12: 昼夜光影采样覆盖晨曦、正午、黄昏黄金时刻与深夜暖灯", () => {
  const dawn = sampleSkyAtHour(6.5);
  const noon = sampleSkyAtHour(12.5);
  const dusk = sampleSkyAtHour(17.75);
  const night = sampleSkyAtHour(22.5);

  assert.ok(noon.sunIntensity > dawn.sunIntensity);
  assert.ok(noon.sunElev > dusk.sunElev, "正午太阳高度角高于黄昏长影时刻");
  assert.ok(dusk.nightGlow > 0.3 && dusk.nightGlow < 0.8, "黄昏开始点亮暖灯");
  assert.ok(night.nightGlow >= 0.8, "深夜保持高暖灯亮度");
});
