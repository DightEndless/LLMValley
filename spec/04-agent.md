# 04 · Agent 循环与工具定义

---

## 一、Agent 循环

```javascript
async function runAgentLoop(bot, world, context = {}) {
  const messages = [
    { role: "system", content: buildSystemPrompt(bot) },
    { role: "user", content: buildContext(bot, world, context) },
  ];

  const actions = [];
  let turns = 0;

  while (turns < MAX_TURNS) {
    turns++;

    const response = await callLLM({
      messages,
      tools: TOOLS,
      maxTokens: 500,
    });

    // 模型没调工具 → 它认为做完了
    if (!response.toolCalls || response.toolCalls.length === 0) {
      break;
    }

    for (const call of response.toolCalls) {
      // done → 主动结束
      if (call.name === "done") {
        return { actions, nextWakeIn: call.arguments.next_wake_in || 120,
                 summary: call.arguments.summary };
      }

      // 执行工具
      const result = await executeTool(bot, world, call);

      // 把结果喂回模型
      messages.push({ role: "assistant", toolCalls: [call] });
      messages.push({ role: "tool", toolCallId: call.id, content: JSON.stringify(result) });

      if (result.ok) actions.push({ ...call.arguments, type: call.name });
    }

    // 成本闸门
    if (estimateTokens(messages) > MAX_TOKENS) break;
  }

  return { actions, nextWakeIn: 120 };
}
```

---

## 二、工具定义

居民定制走 `visit(action="design", place="语花")`，远程查稿、修改和确认走 `wardrobe`，成衣由收件人到邮箱领取。自主付费委托与自主换装分别授权。参数、工时与失败恢复见[居民外观与服装定制](../docs/居民外观与服装定制.md)。

下方为设计示例。当前模型可用工具以 [tool-schemas.ts](../src/agent/tool-schemas.ts) 为准：`go` 按地图、田名或店名走路；田间工具和 `visit` 自动跨地图寻路，步行和作业一起校验时间与体力。田间可选 `count`（开垦最多 8 格，播种、浇水和收获最多 10 格）。无效的交易不会触发移动。旧 `shop` 仍可直接调用，但不向模型推荐。`fish`、`forage`、`mine` 分别自动走到钓点、森林采集点、山区露天矿点，作业结束才结算。`look.time` 是本轮冻结的世界分钟，`look.scheduledUntil` 是排期游标的时钟，`look.remainingMinutes` 是还能安排的分钟。

`go("红砖酒馆")` 只进门，`visit` 则走到室内访客点再办事。等已排期的步行和服务完成后，才可与同一房间内、步行距离够近的 NPC 交谈或送礼。室内用 `go("出门")`、`go("外面")` 或父地图名回到该建筑的室外正门。

```javascript
const TOOLS = [
  {
    name: "look",
    description: "看一眼当前环境。不消耗游戏时间。不确定情况时先调用。",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "go",
    description: "走去某个地方。路上会消耗时间。",
    parameters: {
      type: "object",
      properties: {
        place: { type: "string", description: "farm、house、town、beach、lake、forest、mountain，或田名、店名" }
      },
      required: ["place"]
    }
  },
  {
    name: "till",
    description: "开垦一块地。需要锄头，消耗体力。",
    parameters: {
      type: "object",
      properties: { area: { type: "string", enum: ["north_field", "east_field", "south_field"] } },
      required: ["area"]
    }
  },
  {
    name: "plant",
    description: "在已耕地上种下种子。",
    parameters: {
      type: "object",
      properties: {
        area: { type: "string" },
        seed: { type: "string", description: "背包里的种子名" }
      },
      required: ["area", "seed"]
    }
  },
  {
    name: "water",
    description: "给已种植的地浇水。需要水壶。",
    parameters: {
      type: "object",
      properties: { area: { type: "string" } },
      required: ["area"]
    }
  },
  {
    name: "harvest",
    description: "收获成熟的作物。",
    parameters: {
      type: "object",
      properties: { area: { type: "string" } },
      required: ["area"]
    }
  },
  {
    name: "fish",
    description: "带钓竿走到海滩或湖区钓点，一次 60 游戏分钟，路程另计。",
    parameters: {
      type: "object",
      properties: { spot: { type: "string", description: "钓点名或 ID，例如 lake_pier" } },
      required: ["spot"]
    }
  },
  {
    name: "forage",
    description: "走到森林资源点采集，完成时产物入包。",
    parameters: {
      type: "object",
      properties: { node: { type: "string", description: "点名或 ID；在森林可省略" } }
    }
  },
  {
    name: "mine",
    description: "带镐到山区露天矿点挖矿，完成时矿石入包。",
    parameters: {
      type: "object",
      properties: { node: { type: "string", description: "点名或 ID；在山区可省略" } }
    }
  },
  {
    name: "craft",
    description: "制作物品。需要原料和配方。",
    parameters: {
      type: "object",
      properties: { recipe: { type: "string" } },
      required: ["recipe"]
    }
  },
  {
    name: "talk",
    description: "和附近的 NPC 或另一个 bot 说话。",
    parameters: {
      type: "object",
      properties: {
        target: { type: "string" },
        line: { type: "string", description: "你想说的话，可省略" }
      },
      required: ["target"]
    }
  },
  {
    name: "shop",
    description: "在商店买卖东西。",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["buy", "sell"] },
        item: { type: "string" },
        count: { type: "number" }
      },
      required: ["action", "item", "count"]
    }
  },
  {
    name: "eat",
    description: "吃背包里的东西，恢复饱腹。",
    parameters: {
      type: "object",
      properties: { item: { type: "string" } },
      required: ["item"]
    }
  },
  {
    name: "sleep",
    description: "回家睡觉，恢复体力。会跳到第二天早上 6 点。",
    parameters: { type: "object", properties: {} }
  },
  {
    name: "done",
    description: "这一轮做完了。当你觉得该休息或没什么想做的，调用它。",
    parameters: {
      type: "object",
      properties: {
        summary: { type: "string", description: "这一轮做了什么，一句话，给观众看" },
        next_wake_in: { type: "number", description: "多少游戏分钟后想再醒一次，默认 120" }
      },
      required: ["summary"]
    }
  }
];
```

---

## 三、系统提示词

```markdown
你是 {name}。{persona.background}

## 你在哪
一个叫 {town} 的地方。你有一座农场，{% if 有作物 %}地里种着东西{% else %}地还是荒的{% endif %}。

## 你能做的事
你有这些工具：{工具列表由 API 自动提供}

## 你怎么工作
- 你可以连续做很多件事，不用每做一件就停下来
- 每做完一件事，你会看到结果
- 如果某件事做不了，你会收到原因
- 当你觉得这一轮差不多了，调用 done

## 注意
- 你看不到画面，只能通过工具了解世界
- 不确定的时候，先调用 look
- 体力用完会走不动
```

---

## 四、上下文构建

```javascript
function buildContext(bot, world, extra) {
  return `
【现在】${season} · 第 ${day} 天 · ${formatTime(world.time)} · ${weather.type} · ${weather.temp}°
【你在】${bot.position.map}${bot.currentAction ? ` · 正在${bot.currentAction.type}` : ""}
【状态】体力 ${bot.energy} · 饱腹 ${bot.hunger} · 健康 ${bot.hp}
【钱】${bot.wallet} G
【背包】${formatBag(bot.bag, 12)}

【农场】
${formatFarm(world.farm, bot)}

【能去哪】
${formatPlaces(bot.position)}

【最近】
${formatRecent(bot.memory, 6)}

${extra.interrupt ? `【打断】${extra.interrupt}` : ""}

【现在做什么？】
`;
}
```

### 输出示例

```
【现在】春 · 第 12 天 · 早上 08:20 · 晴 · 16°
【你在】farm · 正在water
【状态】体力 82 · 饱腹 65 · 健康 100
【钱】340 G
【背包】土豆种子×3 · 面包×1 · 锄头 · 水壶（8/12）

【农场】
- 北边田：6格已耕，4格种土豆（第3天/共6天），2格没浇
- 东边田：未开垦
- 出货箱：空

【能去哪】小镇（2分）· 河边（2分）· 家（1分）

【最近】
- 昨天：钓到鲤鱼，卖55G
- 今天早上：浇了2格
- 刚才：Walter说「土豆这个月长得不错」

【现在做什么？】
```

**约 400 token。**

---

## 五、工具返回值规范

**每个工具都必须返回这三个字段：**

```javascript
{
  ok: boolean,                    // 成功与否
  time_cost_minutes: number,      // 本次调用占用的游戏分钟（含自动移动）
  now: { time, energy, hunger, hp, wallet }, // 世界时钟与工具执行后的状态
  planned_until: number,          // 本轮计划游标，绝对游戏分钟
  remaining_minutes: number       // 本轮还能排多少游戏分钟
}
```

### 各工具的时间消耗

| 工具 | 时间消耗 |
|---|---|
| `look` | 0 |
| `go` | A* 路径步数 ÷ 2，向上取整；跨图连接占 1 步 |
| `till` | 每格 2 分钟 |
| `plant` | 每格 1 分钟 |
| `water` | 每格 1 分钟 |
| `harvest` | 每格 1 分钟 |
| `fish` | 60 分钟 |
| `mine` | 每层 30 分钟 |
| `craft` | 15 分钟 |
| `talk` | Bot 对 Bot 5 分钟；Bot 对附近 NPC 即时 |
| `complete_commitment` | 0；按 ID 完成本人的未完约定 |
| `give` | 向附近 NPC 送一件背包物品，即时 |
| `shop` | 10 分钟 |
| `eat` | 5 分钟 |
| `sleep` | 0；已排动作正常完成，次日 06:00 再唤醒 |

---

## 六、失败处理

`talk` 可附带 `commitment` 和 `due_days`（1–14 的整数，默认 2）。交谈成功才记下约定；Bot 对话按参与人分别记录，NPC 不持有约定。每次唤醒的上下文包含最近三篇日记和未完约定；过了截止日才标为逾期。

```javascript
// 失败返回示例
{
  ok: false,
  error: "土豆还要 3 天才熟",
  hint: "可以先浇水或做别的事",
  time_cost_minutes: 0
}
```

**失败信息会进入下一轮的上下文**，模型据此调整。

**降级链**：
```
JSON 解析失败 → 重试一次（附错误提示）
             → 还失败 → 用规则引擎选一个安全动作（idle 或回家）
             → 绝不卡住世界
```

---

## 七、参数

| 参数 | 值 | 说明 |
|---|---|---|
| `MAX_TURNS` | 20 | 安全网，非正常退出 |
| `MAX_TOKENS` | 8000 | 单次唤醒总成本上限 |
| `MAX_GAME_TIME` | 180 分钟 | 一次唤醒最多推进 3 小时 |
| 正常退出 | 模型不再调工具 / 调 `done` | |
| 默认 `nextWakeIn` | 120 分钟 | 模型没指定时的兜底 |

---

## 八、成本估算

```
一次唤醒：
  首轮输入 ~1500 token
  后续增量 ~300 token × 5 轮
  输出 ~50 token × 6 次
  合计 ~2000-3000 token

一天 8 次唤醒 × 2 bot = 16 次
合计 ~4 万 token/天
```

按 flash 倍率 0.5 算：**约 0.2-0.4 元/天**。
