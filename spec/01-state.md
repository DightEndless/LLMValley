# 01 · 状态数据结构定义

> 所有代码的基础。修改任何字段前先改这里。

```typescript
// ============================================================
// 世界状态 —— 单一真相源
// ============================================================

interface World {
  // 时间：从第 1 天 00:00 起算的游戏分钟数
  // 第 1 天 06:00 = 360
  time: number;
  day: number;                          // 1, 2, 3...
  season: Season;
  weather: Weather;

  bots: Map<string, Bot>;
  npcs: Map<string, NpcState>;
  farm: Farm;
  town: Town;
  river: River;
  usedResourceNodes: Set<string>;       // 当日已预约或采尽的点；次日清空
  townLife: TownLife;                   // 公告、Bot 对话；v1 旧档缺省为空
  recentDialogues: RecentDialogue[];   // 最近 20 条 NPC 发言（含礼物反应）
  resourceTimeline?: ResourceChange[]; // 预留资源的可见性日志；旧档缺省为空

  queue: SimEvent[];                    // ★ 事件队列，按 at 升序
  events: GameEvent[];                  // 事件流（给观众看）

  logs: LogEntry[];                     // 对话与叙事日志
}

type Season = "spring" | "summer" | "autumn" | "winter";

interface Weather {
  type: "sunny" | "cloudy" | "rain" | "storm" | "snow";
  temp: number;                         // 摄氏度
}

// ============================================================
// 模拟事件 —— DES 的核心
// ============================================================

type SimEvent =
  | { at: number; type: "wakeup";       bot: string }
  | { at: number; type: "action_done";  bot: string; action: Action }
  | { at: number; type: "encounter";    a: string; b: string }
  | { at: number; type: "crop_ready";   plot: string }
  | { at: number; type: "weather_change"; weather: Weather }
  | { at: number; type: "npc_schedule"; npc: string; slot: NpcScheduleSlot }
  | { at: number; type: "npc_arrive"; npc: string };
```

---

## Bot 状态

```typescript
interface Bot {
  id: string;
  name: string;
  persona: Persona;

  // 位置
  position: Position;
  housing?: { kind: "shared"; slot: number } | { kind: "cottage"; buildingId: string };
  // 旧档和初始角色没有 housing 字段，按共享农舍 0 号床位解释。

  // 生理
  energy: number;        // 0-100 体力
  hunger: number;        // 0-100 饱腹（0=饿死）
  thirst: number;        // 0-100
  hp: number;            // 0-100 血量

  // 资产
  wallet: number;        // 金币
  bag: Item[];           // 背包（有容量上限 12）

  // ★ Agent 架构特有
  currentAction?: Action;    // 从已提交队列取 startedAt <= time < until 的动作
  currentPlan?: string;      // 长期计划（跨唤醒有效）
  lastWakeAt: number;        // 上次唤醒的游戏时间
  nextWakeAt: number;        // 下次预定唤醒时间
  inConversation: boolean;   // 是否正在对话中

  // 认知
  memory: Memory[];                          // 记忆
  diary: Array<{ day: number; season: string; text: string }>; // 22:00 写当天日记，保留最近 30 篇
  commitments: Array<{ id: string; withId: string; withName: string; text: string;
                       dueDay: number; done: boolean; createdDay: number }>;
  relationships: Map<string, number>;        // 关系值 0-100
  knowledge: Set<string>;                    // 已知的事（如“铁矿山脊有铁矿”）
}

interface Persona {
  // 用户填写
  name: string;
  background: string;    // 来历，最重要
  traits: string[];      // 性格关键词
  speechStyle: string;   // 说话风格
  likes: string[];
  dislikes: string[];
}

type InteriorMapId = "house" | "in_shop_general" | "in_shop_tavern" | "in_shop_flower"
  | "in_shop_clinic" | "in_shop_blacksmith" | "in_watermill" | "in_shop_carpenter"
  | "in_library" | "in_town_hall" | "in_house_west_1" | "in_house_west_2"
  | "in_house_east_1" | "in_house_east_2" | "in_coast_light" | "in_beach_hut" | "in_forest_cabin";

interface Position {
  map: "farm" | "town" | "beach" | "lake" | "forest" | "mountain" | "river" | "mine" | InteriorMapId;
  x: number;
  y: number;
}

interface Action {
  position?: Position;       // 动作开始时的位置；旧存档可缺省
  path?: Position[];         // go 的路径，含起终点；相邻异图点表示传送口
  type: ActionType;
  target?: string;
  args?: Record<string, unknown>; // 钓鱼用 target 存钓点 ID，args.facing 存抛竿朝向
  startedAt: number;
  until: number;         // 完成时间（游戏分钟）
  energyCost: number;
  interrupted?: boolean;
  resourceChanges?: ResourceChange[];
}

interface ResourceChange {
  order: number;
  botId: string;
  startedAt: number;
  effectiveAt: number;
  committed: boolean;
  values?: Partial<Record<"wallet" | "energy" | "hunger" | "hp", {
    before: number; after: number; smooth: boolean; operation: "delta" | "set";
  }>>;
  bag?: Item[]; // count 为带符号的增量，保留完整堆叠元数据
  plots?: Array<{ id: string; before: Plot | null; after: Plot | null }>;
  chest?: Item[];
  storage?: Item[];
}

type ActionType =
  | "till" | "plant" | "water" | "harvest"
  | "fish" | "forage" | "mine" | "craft"
  | "go" | "talk" | "landmark" | "shop" | "eat" | "sleep" | "idle";

interface Memory {
  at: number;                    // 游戏时间
  text: string;                  // "和 Walter 聊了土豆价格"
  importance: number;            // 1-10
  embedding?: number[];          // 向量（可选）
}

interface Item {
  id: string;                    // 稳定 ID；作物和种子共享作物 ID，用 kind 区分
  name: string;                  // 已知物品的中文显示名，如「土豆」或「土豆种子」
  count: number;
  kind: "seed" | "crop" | "fish" | "food" | "tool" | "equipment" | "mineral" | "forage";
}
```

室内地图有独立的坐标、家具碰撞和具名驻点。每个室内门与父地图的建筑正门外格双向连接；店铺服务、图书馆阅读和酒馆小聚在室内访客点进行。

加载 v1 存档时，按物品 ID 和类型恢复已知物品的中文显示名；未知物品保留原样。旧英文名仍可传给现有工具。

---

## 农场

```typescript
interface Farm {
  plots: Plot[];
  buildings: Building[];
  storage: Item[];               // 出货箱
  tools: Map<string, number>;    // 工具等级
}

interface Plot {
  id: string;                    // "north_3"
  area: "north_field" | "east_field" | "south_field";
  x: number;
  y: number;
  tilled: boolean;               // 是否已耕
  wateredToday: boolean;

  crop?: {
    id: string;                  // data/crops.json 的规范 ID，如 "24" 或 "Carrot"
    plantedAt: number;           // 种下的游戏时间
    stage: number;               // 0-4
    daysWatered: number;         // 累计浇水天数
  };
}

interface Building {
  id: string;
  type: "house" | "shop" | "barn" | "well";
  x: number;
  y: number;
}
```

---

## NPC

```typescript
interface NpcRuntime {
  position: Position; // 已到达的驻点；移动中按 path 采样
  facing: "up" | "down" | "left" | "right";
  activity: string;
  currentAction?: Omit<Action, "path"> & { path: Array<Position & { at: number }> };
  lastSpeech?: { text: string; at: number; toName?: string };
  friendship: Record<string, number>; // botId → 0–100
  memoryCounters: Record<string, {
    visitCount: number;
    lastMetDay?: number;
    giftsThisWeek: number;
    weekResetDay: number;
    seenSpecial: string[];
    unlockedSecrets: string[];
  }>;
  recentLines: string[]; // 最近 5 句
}
```

`NpcState` 由 [roster 定义](../data/npcs/README.md)和运行状态组成。每天 06:00 选择当天日程：雨天或暴风雨优先用 `schedule.rain`，没有则用 `schedule.default`。每次切换时段启动 A* 步行；到达后提交位置。

存档按 NPC ID 保存运行状态，定义始终从当前 roster 读取。读入 `npcs: []` 的旧档时补建 NPC 及当日剩余日程。

---

## 消息与日志

```typescript
interface GameEvent {
  seq: number;
  at: number;                    // 游戏时间
  realAt: number;                // 真实时间戳
  type: string;
  bot?: string;
  category: "milestone" | "emotion" | "crisis" | "daily" | "ambient";
  baseScore: number;             // 推送优先级基础分
  text: string;                  // 给观众看的描述
  focus?: { position: Position; label: string; botId?: string }; // 已发生时的真实居民位置或约定场所
  subjectId?: string;            // 同一事实/活动高光去重；旧档不要求
}

interface LogEntry {
  at: number;
  type: "talk" | "action" | "narration";
  speaker?: string;
  text: string;
}
```

`pushEvent` 对显式 `focus` 深拷贝；未给定位且 `bot` 姓名唯一时，按 `residentPosition` 记录当时真实位置与居民 ID，不使用规划的未来终点。共同活动事件携约定场所和 `activity:<id>`；非对话关系事实携执行者（或首位仍在场居民）的真实位置和 `relationship:<fact.id>`，只发布事实文本，不带私人观察或拒绝原因。

WP09 回顾是只读公开投影：`DigestCursor = { time, seq, mailIds }`，`seq` 为已发生事件最大序号（空流为 -1），`mailIds` 为当前全部已到达邮件 ID。首次访问仅建立基线；游标时间或序号超出当前世界表示读档回滚，返回 `reset: true` 和空项。只选 `seq > cursor.seq && at <= world.time` 的可定位重要事件；共同活动只选开始、完成、到期等结果，不刷邀请/接受；关系事实排除聊天与开局预设，优先真实赠送和劳动。按稳定主题取重要性最高、同分最新的一项，先选重要性再按发生时间阅读；上限限制在 5–8（默认 8），不足不凑数。`truncated` 仅表示游标之后事件序号存在留存缺口，不表示达到展示上限。

`DigestItem = { id, day, at?, type, text, target: { position, label, botId? } }`，返回字段逐项白名单构造。居民仍存在时按当前真实位置跳转；已移除则退回事件保存的场所，不保留失效居民 ID。旧事件只凭唯一居民姓名定位；无定位时仅允许确切事件类型映射到已核实的工程办理点或室内访客点，不能从自由文本猜地点。无法确定地点则不展示。新到达重要邮件按 `availableMail` 与游标 ID 差集选择，公开内容仅发件人/主题与真实邮箱位置，不含正文、附件或虚构的精确时刻；游标记录所有到达邮件，包括未选中的普通信，未来信到达后才纳入。回顾不读取个人印象、观察、原因、日志或磁盘，不修改世界。

---

## 共同活动与居民交接

`townLife.sharedActivities?` 保存参与者数组、各自的 `responses`、`revision`、约定时间地点、分工、真实完成证据和状态历史；旧档缺字段按空集合处理。状态为 `proposed / accepted / declined / scheduled / active / completed / cancelled / missed`。改期递增版本并清除其他人的确认，旧版定时事件无效；拒绝与缺席不直接扣关系值，个人 `complete_commitment` 不改变共同活动。

劳动进度来自已生效的 `Action.resourceChanges`，直给来自交接成功回执，储物箱交接记录原物元数据及贡献批次，每份实物只能分配给一个领取目标，任何人的取走都会消耗该批次；被第三人取走后允许贡献者补交。取箱中物品时按取物完成时间投影可用实物，不能提前使用其他居民尚未完成的存入；同一计划内先存后取仍可按顺序执行。小聚须全员在约定地点共同停留至少五分钟。`shared_activity_start / check / end` 事件携活动 ID 和版本；同刻按开始、动作完成、小聚检查、截止排序；读档补缺并去重。

`resident-gift` 动作保存发送者预扣的在途 `items`，完成时重新检查双方真实距离和接收者当前、最终预留及已排动作各背包变更时刻的容量；成功才写入接收者背包、双方记忆与 `townLife.residentGifts?`。失败或中断原样退还，背包放不下则投递农舍邮箱，`settled` 防止重复结算。`resident-seek` 动作记录一次解析的目标与约定，到达/等候结束后复核找到、迟到或扑空，不追踪移动中的人。

公开渲染状态只含共同活动事实和已发生礼物，不含私有回执、交接批次、去重账本或他人的拒绝/改期原因。本人生活上下文仅含自己参加的活动和本人填写的原因。

## 居民关系与个人理解

保留 `Bot.relationships` 的 0–100 旧契约。可选 `Bot.residentRelationships` 逐对象保存本人关系标签、恋爱许可、初始与当前主观印象、引用事实的个人观察和每日关系变化预算；旧档缺省为空，不凭已有高好感推断恋爱。创建居民可传 `relationships` 数组：`withId / label / customLabel? / allowRomance? / impression? / peerImpression? / sharedHistory?`，全部校验成功后才应用，双方印象独立存储。恋人预设须显式允许恋爱并从既有亲密关系起步；其他预设默认关闭恋爱。

`TownLife.relationshipFacts?` 只保存已发生的行为或用户明确设定的共同往事，含稳定 ID、时刻、当事人、类别与公开文本；不保存任何私有印象或拒绝理由。送礼完成、活动实际到场、采购/浇水/收获的真实分工进度及完成/未完成等边界写事实；部分劳动完成即记录执行人、动作与数量，不等活动结束，失败赠礼不记成功事实。真实行动比单纯互相答话更重要，重复刷话的正向增益每天每对最多 3；行动增益每天每对最多 12，拒绝/改期/缺席不机械扣分。共同事实保留最多 200 条，优先淘汰低重要性旧事，避免闲聊淹没真实行动；个人观察最多 24 条。

生活与后台社交上下文只注入本人的关系摘要、本人经历的事实及本人观察。`reflect_relationship` 必须引用双方共同经历的已发生事实，只能改本人的印象与标签，不能编造事实或改另一人的理解；未获双方恋爱许可不能写恋爱标签。公开状态仅输出事实，不输出私人关系档案。新字段随现有存档往返，旧字段与单居民流程不变。

## 小镇开局

`World.townProfile?` 保存小镇名、初始季节、经济预设、初始金币/田地、驱动模式、NPC 真模型开关与默认倍速；旧档缺省沿用春季起算和当前运行配置。季节按初始季节与已过天数推算，首日始终为第 1 天，读档、跨日、节日和种植预测使用同一起算点。

三步建档提交 `townName / initialSeason / economy(cozy|standard|hard) / initialCoins? / initialFields?(wild|tilled|planted) / driverMode(fake|live|hybrid) / npcAiDialogue / defaultSpeed / residents`。居民 1–4 名，按数组顺序分配 `bot_1` 等 ID；每人沿用居民资料、住处和外观协议，关系仅引用此前阵容成员，`allowAutonomousOutfit` 控制模型自主换装，不影响玩家手动编辑，旧档缺省允许。创建在隔离世界校验所有字段与住房/关系后才写档并替换当前世界，失败不改变当前世界或配置。

## 存档格式

```typescript
interface SaveFile {
  version: 1;
  savedAt: number;               // 真实时间戳
  world: {
    time, day, season, weather;
    bots: Bot[];                 // Map 转数组
    npcs: Array<{ id: string } & NpcRuntime>;
    recentDialogues?: RecentDialogue[];
    farm: Farm;
    events: GameEvent[];         // 只存最近 500 条
  };
}
```

**存档时机**：只在 `thinkFor()` 结束后存档（此时状态一定一致）。

---

## 字段约定

| 约定 | 说明 |
|---|---|
| **时间单位** | 全是「游戏分钟」，从第1天0点起算 |
| **位置** | 格子坐标（0-based），不是像素 |
| **百分比** | 0-100 整数 |
| **ID** | 小写+下划线，如 `north_field` |
| **Map 序列化** | 存档时转 `[key, value][]` |

---

## ★ 不要做的事

| ❌ 不要 | 为什么 |
|---|---|
| 在 Bot 里存"这一天浇了多少水" | 用事件流统计，不要在状态里冗余 |
| 用绝对像素坐标 | 用格子坐标，渲染时再转 |
| 让 NPC 有 AI 状态 | NPC 的日程与对白均由程序和 roster 驱动 |
| 把完整对话文本放进 Bot | NPC 台词在 npc.dialogue，Bot 对话在 world.townLife.threads；Bot 保留自己的记忆摘录 |

Phase 3A 的交互规则与 HTTP 示例见 [多人小镇契约](../docs/backend-phase3a.md)。
