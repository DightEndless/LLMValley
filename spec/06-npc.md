# 06 · NPC 与对话系统

---

## 一、NPC 名单（用户拍板草案 · 2026-11-23）

**⚠️ 名字由用户自己起，未定前一律用 `【待定-NPCX】` 占位。**

### 建筑调整联动
- **杂货铺 + 面包房合二为一**：由夫妻档共同经营同一座「集市杂货面包房」（同时承载种子/农产收购 + 面包/点心烘焙）；原东岸临河面包房空出，可留给新 NPC。
- **花圃温室旁加装花店**：在西南花苑区 `greenhouse` 旁紧邻增建一间花店门面，售卖鲜花/花束。

### 已定雏形的 5 位 NPC

| 编号 | 占位名 | 年龄/性别 | 驻点与功能 | 性格、关系与隐藏设定 |
|---|---|---|---|---|
| 1 | `【待定-NPC1】` | 壮年男 | 杂货面包房（管理商店、账本、种子/收购） | 喜欢钱但不奸诈；极度宠妻，老婆说的话一定会听；常因妻子乱送赠品起小争执，但每次都以无限纵容收尾 |
| 2 | `【待定-NPC2】` | 壮年女 | 杂货面包房（烤面包与点心） | 1 号妻子；温和热心，不太在乎钱，常主动塞给客人小赠品 |
| 3 | `【待定-NPC3】` | 幼年男 | 杂货面包房里屋 + 镇内四处玩耍 | 1 号与 2 号的儿子；性格随妈妈、乖巧；日常在里屋看电视、店里看大人干活、下午跑出去逛广场/河边/花苑 |
| 4 | `【待定-NPC4】` | 少年~青年女 | 西南花圃温室 + 花店 | 性格如百合般温婉，纯粹出于喜好种花开花店，不太在乎赚钱。<br>**高好感隐藏设定（`friend`/`close` 才逐步透露）**：真实身份是厌倦城市、经家里默许来乡下种花的富二代，财力雄厚但从不外露；花圃重活靠一套**高科技外骨骼**完成 |
| 5 | `【待定-NPC5】` | 少年~青年男 | 铁匠铺 | 面冷心热，容易害羞 |
| 6 | `【待定-NPC6】` | 青年男 | 工程/机械工坊（可接东岸临河空位或水车磨坊） | 工程师；人设待定 |
| 7 | `【待定-NPC7】` | 青年女 | 石砖图书馆 | 图书管理员；人设待定 |
| 8 | `【待定-NPC8】` | 壮年女 | 欧式民居 | 家庭主妇，9 号妻子、10 号母亲；人设待定 |
| 9 | `【待定-NPC9】` | 壮年男 | 欧式民居 + 海滩码头（周期出海） | 8 号丈夫，水手/船员，与海边 NPC（14/15 号）是朋友；人设待定 |
| 10 | `【待定-NPC10】` | 幼年女 | 欧式民居 + 镇内玩耍 | 8 号与 9 号的孩子；人设待定 |
| 11 | `【待定-NPC11】` | 中年男 | 钟楼市政厅 | 镇长；人设待定 |
| 12 | `【待定-NPC12】` | 中年男 | 红砖酒馆 / 旅社 | 酒馆老板，13 号父亲；人设待定 |
| 13 | `【待定-NPC13】` | 青年女 | 红砖酒馆 / 旅社 | 调酒师，12 号女儿；人设待定 |
| 14 | `【待定-NPC14】` | 中老年男 | 海滩灯塔 | 灯塔守望人，与 9 号水手是朋友；人设待定 |
| 15 | `【待定-NPC15】` | 少年男 | 海滩渔夫小屋 / 湖畔船屋 | 渔夫，与 9 号水手是朋友；人设待定 |
| 16 | `【待定-NPC16】` | 青年女 | 森林小木屋 | 巡林员；**长着精灵耳，刻意留白不解释缘由**；人设细节待定 |
| 17 | `【待定-NPC17】` | 青年男 | 木匠工坊 | 木匠；人设待定 |
| 18 | `【待定-NPC18】` | 青年女 | 小镇诊所（待从城镇建筑中分配独立诊所位） | 医生；人设待定 |

### 原先构想的其余角色槽位（供后续补齐）

| 位置 | 特点 |
|---|---|
| 农场旁 | 邻居，爱打听，会来串门 |
| 广场长椅 | 老人，慢，话少但重 |
| 到处晃 | 少女，想离开小镇 |
| 河边 | 沉默的年轻人 |
| 图书馆 | 爱看书，说话绕 |
| 酒馆 | 酒鬼，话多，都是废话 |

---

## 二、日程（★ 最容易做出生活感）

```typescript
const SCHEDULE_TEMPLATE = [
  { from: 420,  to: 480,  location: "home" },      // 07:00-08:00 起床
  { from: 480,  to: 720,  location: "workplace" }, // 08:00-12:00 工作
  { from: 720,  to: 780,  location: "tavern" },    // 12:00-13:00 午饭
  { from: 780,  to: 1080, location: "workplace" }, // 13:00-18:00 工作
  { from: 1080, to: 1200, location: "tavern" },    // 18:00-20:00 社交
  { from: 1200, to: 1320, location: "home" },      // 20:00-22:00 回家
  { from: 1320, to: 1800, location: "sleep" },     // 22:00-06:00 睡觉
];
```

**变体就是性格**：

| 类型 | 变体 |
|---|---|
| 渔夫 | 04:00 就在河边，18:00 就走 |
| 酒鬼 | 11:00 才起，整天泡酒馆 |
| 老人 | 只下午出现在长椅 |
| 少女 | 没有固定工作，随机晃 |

> **一个 04:00 就在河边的人，你不需要看他的对话就知道他是什么人。**

---

## 三、对话素材库结构

```json
{
  "id": "shopkeeper",
  "greeting": {
    "stranger": ["买什么。", "……", "嗯。"],
    "known": ["来了。", "今天要什么。"],
    "familiar": ["你这周来得挺勤。", "还是老样子？"],
    "friend": ["你那个地，怎么样了。"],
    "close": ["……我前天梦到我老婆了。"]
  },
  "weather": {
    "sunny": ["今天晒。"],
    "rain": ["没人来。"],
    "snow": ["（看着窗外，没说话）"]
  },
  "timeOfDay": {
    "morning": ["早上好。"],
    "evening": ["快关门了。"]
  },
  "smalltalk": [
    "这条街越来越冷清了。",
    "你这年纪，种地不嫌累。",
    "算过了，这个价不能少。"
  ],
  "special": [
    { "condition": "first_visit", "line": "你是新来的那个吧。" },
    { "condition": "player_broke", "line": "记账吧。" },
    { "condition": "absent_5_days", "line": "还以为你走了。" }
  ]
}
```

### 每个 NPC 的条数预算

| 类别 | 条数 |
|---|---|
| greeting（5 档 × 4）| 20 |
| weather（4 种 × 3）| 12 |
| timeOfDay（3 × 2）| 6 |
| smalltalk | 15 |
| special | 5-8 |
| **合计** | **60-70 条** |

6 个 NPC × 65 ≈ **400 条**。

---

## 四、对话选取逻辑

```javascript
function pickLine(npc, bot, world) {
  // 优先级判断，命中就停

  // 1. 特殊触发
  const special = npc.dialogue.special.find(s =>
    checkCondition(s.condition, bot, world) && !bot.seenLines.has(s.line)
  );
  if (special) return special.line;

  // 2. 好感度升档
  const level = getFriendshipLevel(npc, bot);
  if (level !== bot.lastKnownLevel[npc.id]) {
    bot.lastKnownLevel[npc.id] = level;
    return npc.dialogue.greeting[level][0];
  }

  // 3. 任务相关
  const pending = npc.dialogue.requests.find(r =>
    !r.completed && canComplete(r, bot)
  );
  if (pending) return `东西带来了？`;

  // 4. 天气
  const weatherLines = npc.dialogue.weather[world.weather.type];
  if (weatherLines && Math.random() < 0.6) {
    return pickUnrecent(weatherLines, npc.dialogue.recent);
  }

  // 5. 时段
  const timeLines = npc.dialogue.timeOfDay[getTimeOfDay(world.time)];
  if (timeLines && Math.random() < 0.3) {
    return pickUnrecent(timeLines, npc.dialogue.recent);
  }

  // 6. 按好感度档位的打招呼
  const greet = npc.dialogue.greeting[level];
  if (Math.random() < 0.5) return pickUnrecent(greet, npc.dialogue.recent);

  // 7. 闲聊
  return pickUnrecent(npc.dialogue.smalltalk, npc.dialogue.recent);
}

// ★ 防重复：最近 5 条说过的不再选
function pickUnrecent(pool, recent) {
  const fresh = pool.filter(l => !recent.includes(l));
  const line = pick(fresh.length ? fresh : pool);
  recent.push(line);
  if (recent.length > 5) recent.shift();
  return line;
}
```

---

## 五、好感度（星露谷原版，不革新）

```typescript
function getFriendshipLevel(npc, bot): string {
  const v = npc.friendship.get(bot.id) ?? 0;
  if (v >= 81) return "close";
  if (v >= 61) return "friend";
  if (v >= 41) return "familiar";
  if (v >= 21) return "known";
  return "stranger";
}
```

### 变化规则

| 行为 | 变化 |
|---|---|
| 每天首次交谈 | +2 |
| 送喜欢的东西 | +10 |
| 送一般的东西 | +3 |
| 送讨厌的东西 | -5 |
| 完成请求 | +15 |

**不做**：衰减、婚姻、恋爱、心事件、印象标签

### 好感度的唯一产出

1. **解锁对话档位**（stranger → close）
2. **称呼变化**（"你" → 名字 → "……来了啊"）

**就这两个，够了。**

---

## 六、NPC 请求（简单版）

```json
{
  "id": "req_potato_5",
  "item": "potato",
  "count": 5,
  "reward": 100,
  "friendship": 15,
  "acceptBy": "spring_28"
}
```

**流程**：
```
NPC 提出请求 → bot 选择接受/拒绝 → 集齐 → 交付 → 得奖励+好感
```

**第一版每个 NPC 1-2 个请求就够。**

---

## 七、对话串怎么生成（不用 LLM）

**NPC 完全是程序驱动，零 token。**

```
bot 走近 NPC → 触发 talk
    ↓
pickLine() 选一句
    ↓
NPC 说这句话（显示在气泡里）
    ↓
如果 bot 想回应，bot 的 LLM 生成一句
    ↓
NPC 再按 pickLine() 选一句
    ↓
重复 2-3 轮，结束
```

**NPC 的话是固定的，bot 的话是生成的。**

**这正是「世界是固定的，你的 AI 是活的」这个对比。**

---

## 八、对话素材怎么产出

**流程**（详见 `docs/dialogue-craft.md`）：

```
1. 写「具体处境」（不是性格标签）
   例：Walter 昨天发现种子涨价 20%，不想让客人知道，但又得涨

2. Gemini 按处境生成 8 条，每条 1-2 句
   约束：禁省略号、禁解释情绪、允许不说话

3. 用户筛选（淘汰 85%）
   只问一句："换个人说，成立吗？"成立就删

4. 按类别放进对应的数组
```

**⚠️ 不能抄星露谷原文**（见 `docs/legal-boundaries.md`）

---

## 九、NPC 的"记得"（成本 0 的效果）

**不做印象标签系统**（文本量爆炸），但可以做**简单计数**：

```json
"special": [
  { "condition": "visit_count_30", "line": "你来了三十次了。" },
  { "condition": "visit_count_30_once", "line": "……我原来也种过地。" }
]
```

```javascript
function checkCondition(cond, bot, world) {
  const visits = bot.visitCounts?.[npc.id] ?? 0;
  if (cond === "visit_count_30") return visits >= 30;
  if (cond === "absent_5_days") return daysSince(bot.lastVisit[npc.id]) >= 5;
  if (cond === "player_broke") return bot.wallet < 10;
  // ...
}
```

**成本 0，但玩家会觉得「他还记得我」。**

> **观众不会因为「NPC 说了第 47 种不同的话」而感动，
> 会因为「他还记得我上次买了什么」而感动。**
