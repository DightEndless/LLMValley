# 03 · 时序模型详细设计

> 这是整个引擎的地基。之前设计错过两次，这是最终版。
> 概要见主笔记第三节，这里是完整实现细节。

---

## 一、模型选择：离散事件模拟

**不用「每秒 tick」的原因**：

```
每秒 tick：一天 86400 次循环，其中 99.9% 什么都没发生
事件驱动：一天只有 50-200 个事件，中间时间直接跳过
```

---

## 二、核心循环

Web 真模型模式默认在已提交动作还在执行、距下次唤醒不超过 15 游戏分钟时，按预计唤醒时刻复制决策所需的状态，在后台请求首个回复。回复不执行工具。唤醒时若上下文未变，就使用该回复；未返回只等待剩余延迟，上下文变化或打断则丢弃旧回复。工具只在唤醒后串行提交。无界面模拟默认关闭预想，预想不写入存档。

```javascript
class World {
  time = 360;              // 第1天 06:00
  queue = [];              // SimEvent[]，按 at 升序
  bots = new Map();
  events = [];

  schedule(ev) {
    this.queue.push(ev);
    this.queue.sort((a, b) => a.at - b.at || priorityOf(a) - priorityOf(b));
  }

  async run() {
    while (this.queue.length > 0) {
      const ev = this.queue.shift();

      // 时间跳跃：中间无事发生的时段直接跳过
      if (ev.at > this.time) this.time = ev.at;

      await this.handle(ev);
    }
  }

  async handle(ev) {
    switch (ev.type) {
      case "wakeup":
        await this.thinkFor(ev.bot);
        break;

      case "action_done":
        this.completeAction(ev.bot, ev.action);
        await this.thinkFor(ev.bot);
        break;

      case "encounter":
        await this.conversation(ev.a, ev.b);
        break;

      case "crop_ready":
        this.events.push({ ...ev, category: "daily", baseScore: 15 });
        break;

      case "weather_change":
        this.weather = ev.weather;
        this.events.push({ ...ev, category: "ambient", baseScore: 25 });
        break;

      case "npc_schedule":
        this.moveNPC(ev.npc, ev.location);
        break;
    }
  }
}
```

---

## 三、thinkFor —— 唯一暂停游戏时间的地方

```javascript
async function thinkFor(botId, context = {}) {
  const bot = this.bots.get(botId);

  // 如果正在对话中，不重复唤醒
  if (bot.inConversation) return;

  // ★★ 这一行：真实时间 30 秒，游戏时间完全不动
  const plan = new ActionPlan(this.time, budgetUntilDayEnd);
  const result = await runAgentLoop(bot, this, plan, context);

  // 工具已在决策时预扣体力、更新位置。这里提交时间线；鱼获在 action_done 结算。
  for (const act of plan.actions) {
    this.schedule({
      at: act.until,
      type: "action_done",
      bot: botId,
      action: act,
    });

  }
  this.syncCurrentActions();

  // 最后一项动作做完才开始计算休息时长。
  bot.lastWakeAt = this.time;
  bot.nextWakeAt = Math.min(dayEnd, plan.end + result.nextWakeIn);
  this.schedule({
    at: bot.nextWakeAt,
    type: "wakeup",
    bot: botId,
  });
}
```

**关键点**：
1. `await runAgentLoop` 期间游戏时间冻结
2. 动作只是**排期**，不阻塞其他 bot
3. 下次唤醒时间由模型决定（或规则兜底）
4. `currentAction` 来自已提交队列的 `[startedAt, until)` 区间；时钟到达边界时切到下一动作或清空，读档也用同一规则。HTTP 的 `bots[].activity` 反映这条时间线。
5. 计划内的 `bot.position` 立刻变为目的地，供后续工具查询。观众位置从已提交动作的 `position` / `path` 计算；模型尚未提交的移动不发布。Web 播放在行走期间推进整数游戏分钟，到事件边界由 DES 提交；非行走空档继续跳时。

---

### 资源预留与观众生效

经济与容量校验始终读取预留状态；渲染只读取 `projectResources(world)` 的只读投影。`executeTool` 前后捕获真实差量，不根据工具标称数值猜测；失败且未修改资源的工具不产生记录。

| 工具/变更 | 后端预留 | 观众可见生效 |
| --- | --- | --- |
| `go` 以及其他工具附带的走路 | 立即扣实际路径体力、更新规划位置 | 位置按路径播放；体力在对应走路起止间插值 |
| `shop`、商店 `visit` 的买卖/服务 | 立即扣款、占包、返款或消耗材料 | 交易动作完成才变金币与背包；服务体力恢复按动作插值 |
| `till`、`plant`、`water`、`harvest`、施肥 `craft install` | 立即占田、扣种子/肥料、按实际容量收获 | 明确记录本次选中的 `workTiles`；各格工作完成时，田地和对应种子/肥料/收成同步生效，不整片提前变更 |
| `eat` 与会恢复体力的休息/服务 | 立即应用扣物品及限幅后的真实恢复值 | 物品在动作完成时消耗；体力、饱腹、HP 按真实增量插值 |
| `store`、`take`、`ship` | 立即在背包/箱子/出货箱间转移完整属性的物品堆 | 对应动作完成时，来源和目标同时变化 |
| `fish` | 鱼饵立即预留，鱼获不预发 | 开始抛竿时消耗鱼饵；收竿的 `action_done` 才结算鱼获，不重复延迟或发奖 |
| `forage`、`mine` 与世界树探索 | 立即扣体力并占资源点/探索配额 | 体力随动作插值；真实产物、战斗结果及溢出邮箱在 `action_done` 结算 |
| 畜牧、加工收取、任务/邮件领取、工程等其他资源变更 | 保持各工具原有校验与扣取规则 | 有动作的变更随该动作完成；无新动作的变更挂在当前计划游标，计划提交前不泄露 |
| `talk`、公告、交接等延迟互动 | 保持原有 `interaction` 结算 | 已经延迟至 `action_done` 的结果当场可见，不再添加第二次延迟 |
| `look`、查询、无资源变化的工具 | 无新增资源预留 | 无额外变化 |

获得物品浮标沿用前端已显示背包的正增量，因此与入包生效时刻一致。已有湿土与成熟作物不会因后续计划被整格错误回退；新后端已负责投影，前端不再重复猜测哪些湿土属于未来。

`World.resourceTimeline` 按预留顺序保存带 `effectiveAt` 的差量；动作只引用所属记录。多居民的完成顺序可能与预留顺序不同，因此仅清理已生效的连续前缀，不按出队动作粗暴删除。数值规划与即时收付金币用差量，真实完成时的覆盖（如战败 HP 设为 15）用赋值，避免未来恢复反向抵消已发生的结果；即时罚金或界面换装不能把尚未完成的购买预留提前显示。零耗时聊天计划也必须提交资源记录。田地只回放本次改变的字段，物品按完整堆叠元数据计算。

模型等待期间的未提交计划及正在执行工具的中间写入都不可见。完整预规划快照带上日志，采纳时与经济状态一起提交；废弃预规划不污染主世界。存档保留日志、动作及显式 `null` 的田地删除版本；读档继续播放而不再次扣资源。旧档没有日志时直接使用既有状态，不凭 `energyCost` 或动作描述推算历史。

## 四、并发与并行

### 生活决策：串行

`thinkFor` 串行提交生活计划，避免同时占用田地或重复扣物。居民社交与玩家聊天允许在后台请求模型，但同一居民的三个通道串行；居民社交只允许短答、结束话题与记录意图，不执行生活工具。

**为什么必须串行**：
- 避免同时改同一个状态（如两个人抢同一块地）
- 避免重复消耗 token
- 简化实现（不用处理锁）

### 行动：并行

```javascript
// A 浇水 08:00-10:00
// B 钓鱼 08:00-11:00
// 两个动作区间重叠，各自独立完成
```

**因为在不同的时间点分别触发 `action_done`。**

---

## 五、独立居民社交

生活工具 `talk` 在 `action_done` 才交付。收件人必须与发言者同图；室内必须是同一张室内地图，室外须沿可行走路径不超过 4 步。位置从已提交行动的路径和逐格工作时间线计算，而非预留的最终目的地。异步模型返回时再次校验，远处居民不会被隔空补发台词。

真实听到的发言写入 `TownLife.socialInbox`，按居民与线程合并，并保存实际听到的 turn 索引。`resident_social` 事件独立于 `wakeup` 与 `user_chat_wake`，有 1 游戏分钟合并窗口；后台模型等待不阻塞世界推进。

| 当前活动 | 模式 | 处理 |
| --- | --- | --- |
| 浇水、走路、休息、逛店、交谈、进食、酒馆小聚 | `chat_while_working` | 后台短答，不覆盖行动队列、不改变生活唤醒时间 |
| 锻造、采矿及其他专注作业 | `defer` | 合并消息，等当前动作结束后重新判断 |
| 睡眠 | `sleep` | 静默留信，次日醒来才处理；不同于玩家夜间聊天 |

社交 Agent 最多请求模型 3 次，只开放 `reply_resident`、`end_topic`、`queue_intent`、`done`；工具执行器再次限权。纯文本仅允许一次工具提示，不作为公开台词。输入仅含本人人设、本人已发生的近期记忆及本轮实际听到的发言，不读写玩家来信，也不读取他人的私人记忆。

每个线程连续自动回复最多 4 次，随后冷却 60 游戏分钟；冷却中不自动唤醒。`end_topic` 关闭线程并清除其收件箱，`done` 只结束本轮；旧请求不能关闭包含未读新来话的话题。积压中的新发言不被旧轮确认吞掉；存档保留收件箱，读档后清理已回复或已结束的回执、重建必要的调度，旧档缺字段按空处理。公开渲染状态不暴露收件箱或待办意图。

## 六、接话后的生活安排

例如 A 在 08:00–10:00 浇水，09:00 B 邀请去酒馆：A 可以边浇水边简短答复，也可以通过 `queue_intent` 记下“浇完田再赴约”。后台接话不提前结算剩余田地，不改位置、资源或已经提交的动作。

意图放入 `TownLife.socialIntents`，只在没有待执行动作的生活决策边界交给本人 Agent；是否执行及怎样安排仍走正常生活工具。社交、玩家聊天与生活决策对同一居民串行，彼此不能覆盖计划。社交状态变化会废弃旧预规划，避免未来快照覆盖新来话。

---

## 七、事件触发 vs 唤醒

**关键区别：不是所有事件都要叫醒 bot。**

```javascript
// 要叫醒的
"action_done"    → bot 需要决策下一步
"wakeup"         → 定时唤醒
"encounter"      → 需要决定要不要说话
"crisis"         → 体力/血量为 0，立即

// 不叫醒的（只记录）
"crop_ready"     → 记录下来，下次唤醒时模型会看到
"weather_change" → 同上
"npc_move"       → 同上
```

**原则：只在「需要做决定」时叫醒。**
「作物熟了」不是决定点，「我该不该现在去收」才是。

---

## 八、时间流速与真实时间

**三层时间解耦：**

| 层 | 基准 | 说明 |
|---|---|---|
| **游戏时间** | 离散事件推进 | 世界的时间 |
| **模型思考** | 真实时间 | 生活决策等待时暂停世界；后台社交等待时世界继续 |
| **画面渲染** | 压缩时间 | 1 游戏小时 ≈ 3 秒真实 |

**画面的处理**：

```javascript
// 画面永远显示"当前游戏时间"
// 但如果模型思考慢，画面会等
// 如果模型思考快，画面会追

// 安全水位：画面最多领先模型 30 分钟游戏时间
```

---

## 九、一天大概有多少事件

**估算**：

```
2 个 bot × 每天 8 次唤醒 = 16 次 thinkFor
每次 thinkFor 产生 3-5 个动作 = 约 60 个 action_done
作物成熟、天气变化、NPC 移动 = 约 30 个
对话 = 约 10 次 encounter
```

**一天约 100 个事件。** 完全不是性能问题。

---

## 十、边界情况

| 情况 | 处理 |
|---|---|
| **事件 at 相同** | 按 type 优先级排序：crisis > encounter > action_done > wakeup > 其他 |
| **bot 正在对话又被唤醒** | 忽略（`inConversation` 检查） |
| **动作做不了**（体力不够） | 不排期，把失败信息记入下一轮上下文 |
| **模型输出非法** | 降级到 idle，记录错误 |
| **队列空了** | 推进到第二天 06:00，重新排期所有 bot |
| **两个 bot 抢同一块地** | 后到的那个收到失败，重新决策 |
