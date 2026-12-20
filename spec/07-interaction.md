# 07 · 互动策略（bot ↔ 用户）

> 用户确认：以「让它自己学」为主。先定方案，以后慢慢调。

---

## 一、三层结构

```
┌──────────────────────────────────────┐
│ 第一层：事件流（永远完整）            │
│   所有发生的事都记录，带类别与分数     │
│   不筛选，不丢弃                      │
└──────────────────────────────────────┘
              ↓
┌──────────────────────────────────────┐
│ 第二层：学习器（默认开启）            │
│   记录用户反应 → 调类别权重 → 调总频率 │
└──────────────────────────────────────┘
              ↓
┌──────────────────────────────────────┐
│ 第三层：推送器（配额 + 竞争）         │
│   每天有配额，按分数竞争，安静时段屏蔽 │
└──────────────────────────────────────┘
```

**★ 第一层永远不丢东西。** 推送器今天没推，用户主动打开界面还是能看到全部。

---

## 二、事件类别与基础分

| 类别 | 基础分 | 例子 |
|---|---|---|
| `milestone` | 100 | 第一次某件事、大额收入 >500G、认识新 NPC |
| `emotion` | 95 | 关系剧变（吵架/和解）、心情极好或极差 |
| `crisis` | 90 | 破产、生病、迷路、被打倒 |
| `ambient` | 25 | 天气突变、换季 |
| `daily` | 15 | 完成日常劳动 |

**注意 `daily` 分很低，但权重可以救它。** 这是“学习”的效果。

---

## 三、学习器（v1.0 简单版）

```typescript
class Learner {
  weights = {
    milestone: 1.0,
    emotion:   1.0,
    crisis:    1.0,
    ambient:   1.0,
    daily:     1.0,
  };
  globalFrequency = 1.0;
  ignoreStreak: Record<string, number> = {};

  // 规则一：用户回复了 → 该类加权
  onReply(category: string) {
    this.weights[category] = Math.min(2.0, this.weights[category] * 1.15);
    this.ignoreStreak[category] = 0;
  }

  // 规则二：连续 3 条同类被忽略 → 减权
  onIgnored(category: string) {
    this.ignoreStreak[category] = (this.ignoreStreak[category] ?? 0) + 1;
    if (this.ignoreStreak[category] >= 3) {
      this.weights[category] = Math.max(0.2, this.weights[category] * 0.85);
      this.ignoreStreak[category] = 0;
    }
  }

  // 规则三：用户主动发消息 → 整体提频
  onProactive() {
    this.globalFrequency = Math.min(2.0, this.globalFrequency * 1.1);
  }

  // 规则四：连续 3 天无互动 → 整体降频
  onSilentDays(n: number) {
    if (n >= 3) this.globalFrequency = Math.max(0.3, this.globalFrequency * 0.8);
  }

  // 配额
  get quota() {
    return Math.max(1, Math.round(3 * this.globalFrequency));
  }
}
```

**配额范围：1-6 条/天。**

---

## 四、推送器

```typescript
function decidePush(todayEvents: GameEvent[], learner: Learner): GameEvent[] {
  // 1. 打分
  const scored = todayEvents
    .map(e => ({ ...e, final: e.baseScore * learner.weights[e.category] }))
    .sort((a, b) => b.final - a.final);

  // 2. 安静时段减半
  const hour = getHour(world.time);
  const quiet = hour >= 22 || hour < 8;
  const quota = quiet ? Math.ceil(learner.quota / 2) : learner.quota;

  // 3. 取前 N 条
  return scored.slice(0, quota);
}
```

---

## 五、★ 让用户「看见」学习

**这是最重要的一点。**

```
❌ 偷偷调整 → 用户困惑「怎么它不说话了」
✅ 明确告知 → 用户理解「哦，是因为我没回」
```

### 界面

```
互动设置

它现在话变少了
  因为你最近 5 天没有回复它
  [ 让它多说点 ]  [ 就这样 ]

它最近常跟你说：
  · 农场的事（你回复过 4 次）
  · 赚到钱（你回复过 3 次）

它最近不说了：
  · 天气变化（你 3 次没回）

[ 恢复默认 ]
```

**三个好处**：
1. 用户知道系统在做什么
2. 用户能纠正
3. **用户会意识到「不回」也是一种输入** —— 这本身促进互动

---

## 六、陪伴类消息（默认关闭）

**「通知」和「陪伴」是两回事：**

| | 通知 | 陪伴 |
|---|---|---|
| 触发 | 事件发生 | **bot 的状态** |
| 内容 | 「今天赚了 240G」 | 「今天有点累」 |
| 用户不回 | 无所谓 | **它会记得** |

```typescript
// bot 有自己的"想说欲望"
bot.desireToTalk += 0.5;   // 每次独立活动后增加

if (bot.desireToTalk > 5 && bot.isIdle && quotaLeft > 0) {
  push(bot.composeThought());
  bot.desireToTalk = 0;
}
```

**默认关闭**，因为最打扰。**用户主动打开说明真的想要。**

---

## 七、通道分级

| 通道 | 频率 | 打扰度 |
|---|---|---|
| **画面** | 实时 | 无（不看就看不到）|
| **事件流** | 中（重要事件）| 低 |
| **主动推送** | **极低** | 高 |

### 社交软件（QQ/飞书）

**主要形态是「被动查询」：**
```
用户：「今天怎么样？」
bot：「钓了三条鱼，卖了 240 G。晚上跟 Mabel 聊了几句。」
```

**不是主动推送，是用户问才答。** 这比推送好得多：
- 不打扰
- 想知道时随时能问
- **符合“景观”定位**

---

## 八、默认值

| 参数 | 默认 | 可调 |
|---|---|---|
| 每天基准配额 | 3 条 | 1-10 |
| `globalFrequency` | 1.0 | 0.3-2.0 |
| 各类别权重 | 1.0 | 0.2-2.0 |
| 学习 | **开启** | 开/关 |
| 安静时段 | 22:00-08:00 | 可改 |
| 陪伴类消息 | **关闭** | 用户主动开 |

---

## 九、为什么这个方案「以后好调」

| 设计 | 好处 |
|---|---|
| **事件流永远完整** | 改推送策略不影响数据，随时能补推 |
| **权重是独立参数** | 调一个数字就变行为，不用改代码 |
| **学习规则是独立函数** | 换算法只需替换 `onReply`/`onIgnored` |
| **配额是单点控制** | 用户想清静就调这个，最直观 |
| **不依赖特定 LLM** | 推送逻辑和模型完全无关 |

**最坏情况**：学习器效果不好，关掉就行，退化成「固定配额 + 优先级」。
**那也比纯随机好。**

---

## 十、留给 v2.0

现在不做：

| 想法 | 说明 |
|---|---|
| 时段学习 | 发现用户晚上更爱回消息 |
| 内容偏好 | 不只按类别，还按具体话题 |
| 情绪感知 | 用户回复语气影响下次 |
| A/B 测试 | 同一天试两种推送内容 |

**先跑起来，看真实数据。**

---

## 十一、参考：cabin 的做法

**cabin 根本没有主动推送。**

只有：
- `GET /v1/events` 客户端轮询
- `process_review` 塞在事件流里（每 60 秒）

**它的事件流 + 客户端轮询架构值得抄，但“要不要主动说话”这个问题它没回答，得我们自己设计。**

**教训**：不要一上来做复杂推送，先保证事件流完整。
