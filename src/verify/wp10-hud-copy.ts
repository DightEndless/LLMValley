import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("WP-10: 前端界面源码中不包含任何开发占位词（剧情说明占位 / 待补充 / TBD）", () => {
  const files = [
    "client/main.ts",
    "client/index.html",
    "client/modules/ui/title-screen.ts",
    "client/modules/ui/town-draft.ts",
    "client/modules/ui/town-residents.ts",
    "client/modules/ui/town-summary.ts",
    "client/modules/ui/catchup-card.ts",
    "client/modules/ui/usage-console.ts",
  ];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    assert.doesNotMatch(src, /剧情说明占位|待补充|\bTBD\b/, `${file} 不应保留开发占位文案`);
  }
});

test("WP-10: 手册合并未解锁长期工程为单张探索线索卡，并展示清晰的小镇营业与活动时间", () => {
  const mainTs = readFileSync("client/main.ts", "utf8");
  const html = readFileSync("client/index.html", "utf8");
  assert.match(mainTs, /尚有 \$\{hiddenCount\} 项待发掘工程/);
  assert.match(mainTs, /小镇营业与活动时间/);
  assert.match(mainTs, /08:00–18:00/);
  assert.match(mainTs, /11:00–22:00/);
  assert.match(html, /id="btn-catchup-digest"/);
  assert.match(mainTs, /btn-catchup-digest/);
});
