import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMineSessionFactory,
  mineDecisionPrompt,
} from "../server/mine-session.ts";

test("矿内会话复用并只接受结构化选择", async () => {
  const calls: string[] = [];
  const session = createMineSessionFactory(async ({ residentId, prompt }) => {
    calls.push(residentId);
    assert.match(prompt, /choices/);
    return '{"choice":"dig","mark":"带灯来"}';
  })("bot_1");
  const scene = {
    choices: [{ id: "dig", label: "采矿", minutes: 10, energy: 1 }],
  } as any;
  assert.deepEqual(await session.ask(scene, new AbortController().signal), {
    choice: "dig",
    mark: "带灯来",
  });
  assert.deepEqual(await session.ask(scene, new AbortController().signal), {
    choice: "dig",
    mark: "带灯来",
  });
  assert.deepEqual(calls, ["bot_1", "bot_1"]);
  session.close();
  await assert.rejects(
    () => session.ask({} as any, new AbortController().signal),
    /关闭/,
  );
});

test("矿内会话拒绝非 JSON 回复", async () => {
  const session = createMineSessionFactory(async () => "我想挖矿")("bot_1");
  await assert.rejects(
    () => session.ask({} as any, new AbortController().signal),
    /JSON/,
  );
});

test("提示词要求模型在缺粮或危险时退出，而不是自报结果", () => {
  const prompt = mineDecisionPrompt({ choices: [{ id: "exit" }] } as any);
  assert.match(prompt, /唯一事实源/);
  assert.match(prompt, /不得自报收益/);
});
