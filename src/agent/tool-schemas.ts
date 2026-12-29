// ============================================================
// 工具 schema（OpenAI function 格式）
// 只暴露 v1 已实现的工具 —— 让模型别去调不存在的东西
// ============================================================

import { planTasks } from "../core/joint-plans.ts";
const proceed = { type: "boolean", description: "收到约定冲突提示后，若决定仍按原计划做或替搭档代劳，传 true；不改变约定" };
const fieldCount = (maximum: number) => ({
  type: "integer",
  minimum: 1,
  maximum,
  description: "这次最多处理几格。不填则按工具上限处理。",
});

import { growthTool } from "../core/growth.ts";
export const TOOL_SCHEMAS = Object.freeze([
  {
    type: "function",
    function: {
      name: "look",
      description: "查看背包、田地、住处、附近居民、当地资源、实时天气及未完约定（openCommitments）。time 是当前世界时间，scheduledUntil 是排期到的时刻，remainingMinutes 是本轮还能安排的分钟。不消耗游戏时间。",
      parameters: { type: "object", properties: {
        topic: { type: "string", enum: ["recipes","workshop","chat","knowledge"], description: "按需核实：会做的食谱、工坊两仓和设备、自己与玩家的历史聊天、读过的书摘。省略仍查日常状态。" },
        keyword: { type: "string", description: "chat 搜索原话；不填查最近记录" },
        before: { type: "integer", description: "chat 翻页，传上页返回的 nextBefore" },
      }, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "search_memory",
      description: "搜索自己的完整记忆档案，包括已从当前提示词归并掉的日记和周记。日期筛选保留与指定时段重叠的条目，结果从最近的归档开始。不消耗时间或体力。",
      parameters: {
        type: "object",
        properties: {
          scope: { type: "string", enum: ["all", "diary", "weekly", "monthly"], default: "all" },
          keyword: { type: "string", description: "用空格分隔关键词，每个词都要出现在摘要或该篇日记的原始经过中，不分大小写。" },
          day_from: { type: "integer", minimum: 1, description: "全局天数起点（含）" },
          day_to: { type: "integer", minimum: 1, description: "全局天数终点（含）" },
          week: { type: "integer", minimum: 1, description: "全局周数，每周 7 天" },
          month: { type: "integer", minimum: 1, description: "全局月数，每月 28 天" },
          limit: { type: "integer", minimum: 1, maximum: 15, default: 8 },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "expand_memory",
      description: "展开一条记忆：月记附完整周记，周记附完整日记摘要，日记附当日归档的完整经过。不消耗时间或体力。",
      parameters: {
        type: "object",
        properties: { id: { type: "string", description: "记忆编号，例如 M1、W2 或 D14" } },
        required: ["id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "go",
      description: "按地图、田、建筑、镇民 NPC 或居民 Bot 姓名/ID 走路（走路不消耗体力）。寻人只解析一次当前位置；可指定 activity_id 赴约，并用 wait_minutes 等候，到达后确认见到、迟到或扑空。安排等候会结束本轮计划，待碰面或超时后再唤醒决定发言与后续行动。种田工具和 visit 已包含路程。",
      parameters: {
        type: "object",
        properties: {
          place: {
            type: "string",
            description: "home 回自己的住处；也可填地图、田名、店名、地标或居民 Bot 名字/ID。",
          },
          activity_id: { type: "string", description: "参与的共同活动 ID；前往该约定地点，place 可省略" },
          wait_minutes: { type: "integer", minimum: 0, maximum: 120, description: "寻人抵达后的等候时长" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "talk",
      description: "与队友居民或附近镇民 NPC 交谈。队友可跨地图远程传话，须填 text，花 1 分钟；用 to 开新话题或用 thread_id 接续。附近 NPC 只填一位，交谈耗时 0 分钟；首次可省略 text 听对方开场，接话时填 text。每次相遇最多 3 轮，不必聊满。好感可解锁全镇好友折扣与邻里回礼。",
      parameters: {
        type: "object",
        properties: {
          to: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 3, description: "look 中的 Bot ID/名字，或一位 NPC 的名字/ID" },
          casual: { type:"boolean", description:"前往镇民处只打招呼或闲聊、不依赖回答就能继续时填 true，到场才听到回应。咨询、询价、交易、请求、约定或要继续追问时不要填。" },
          thread_id: { type: "string", description: "回复哪段对话；不与 to 一起填" },
          text: { type: "string", maxLength: 400, description: "给队友居民发话时必填（1–400 字），不可省略；仅对附近 NPC 首次开场可省。只写说出口的话，有人问就先回答，商量事情只说对方做决定需要的细节。" },
          tone: { type: "string", enum: ["neutral", "friendly", "tense"] },
          commitment: { type: "string", maxLength: 240, description: "这次交谈要记下的约定，选填" },
          due_days: { type: "integer", minimum: 1, maximum: 14, default: 2, description: "约定在几天后到期" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "complete_commitment",
      description: "按今日概览或 look 中的约定 ID 把自己的对应约定标为完成。不消耗游戏时间。",
      parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    },
  },
  { type: "function", function: {
    ...growthTool.function,
    parameters: { ...growthTool.function.parameters, properties: { ...growthTool.function.parameters.properties } },
  } },
  {
    type: "function",
    function: {
      name: "reflect_relationship",
      description: "依据自己经历过的共同事实整理私人印象，不发言、不花时间，不改变对方内心或数值。fact_ids 来自关系上下文；可调整本人的关系标签，未获双方恋爱许可不得使用 lover。",
      parameters: {
        type: "object",
        properties: {
          peer_id: { type: "string", description: "另一位居民的 ID" },
          fact_ids: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 5 },
          impression: { type: "string", maxLength: 600 },
          label: { type: "string", enum: ["stranger", "neighbor", "friend", "family", "business_partner", "rival", "lover", "custom"] },
          custom_label: { type: "string", maxLength: 32 },
        },
        required: ["peer_id", "fact_ids", "impression"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "shared_activity",
      description: "共同劳动（labor）、交接（handoff）、小聚（gathering，默认在自己当前位置，30分钟后开始、等30分钟）、共餐（meal）、结伴垂钓（fishing）、居民关怀（care）或矿洞入口集合（expedition，只约碰面，之后用 mine(zone='shallow') 选路线）。世界树不再按楼层组队，统一在树下用 visit(place='世界树', action='gather') 进入每日共享年轮之梦。propose 提出邀请；accept/decline 只代表自己；推荐用 when、with 和地点，全员同意自动尝试排期。",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["list", "propose", "accept", "decline", "schedule", "reschedule", "cancel"] },
          id: { type: "string" }, revision: { type: "integer", minimum: 1, description: "除 list/propose 外须填写 list 返回的当前版本" },
          title: { type: "string", maxLength: 80 }, kind: { type: "string", enum: ["labor", "handoff", "gathering", "meal", "fishing", "care", "expedition"] },
          item: { type: "string", description: "field 可限定作物名" },
          field: { type: "string", description: "labor 合作浇水、播种、收获请填田号或田名，配 task。省略数量按可做格数均分，明天浇水按种植格数估算；按约定时段实际完成的格数结算" },
          peer_count: { type: "integer", minimum: 1, description: "搭档各做几格，和自己的 count 一起填" },
          task: { type: "string", enum: ["water","plant","harvest"] },
          count: { type: "integer", minimum: 1, description: "field 分工自己做几格；省略 peer_count 时每人相同" },
          site: { type: "string", enum: ["mine"], description: "仅 kind='expedition' 使用：矿洞结伴；世界树不使用此入口" },
          participants: { type: "array", items: { type: "string" }, description: "真实 Bot ID；自动包含自己（expedition 限 2–4 人）" },
          position: { type: "object", properties: { map: { type: "string" }, x: { type: "integer" }, y: { type: "integer" } }, required: ["map", "x", "y"] },
          when: { type: "string", description: "推荐今天12:00或明天08:00；全员同意后自动尝试排期。已有动作时在动作结束才发出。" },
          watch_together: { type:"boolean",description:"gathering 约看电视，实际同看一分钟才完成" },
          with: { type: "array", items: { type: "string" }, description: "邀请的姓名或ID" },
          place: { type: "string", description: "室内或钓点全名，如红砖酒馆、林荫栈桥；其他地点用position" },
          starts_at: { type: "integer", description: "绝对游戏分钟" }, ends_at: { type: "integer" },
          reason: { type: "string", maxLength: 240, description: "自己的原因，仅本人上下文可见" },
          objectives: { type: "array", maxItems: 24, items: { type: "object", properties: {
            bot_id: { type: "string" }, action: { type: "string", enum: ["buy", "water", "harvest", "plant", "forage", "craft", "eat", "fish", "delve", "give", "receive", "store", "take", "meet"] },
            item: { type: "string" }, target: { type: "string" }, with_id: { type: "string" }, count: { type: "integer", minimum: 1, maximum: 999 },
          }, required: ["bot_id", "action", "count"] }, description: "labor 支持 buy/water/harvest/plant/forage/craft；handoff 须 give/receive 或 store/take 配对；付款双方用 give/receive、item=金币、count=金额，限当面时 target=hand，执行时传 activity_id 和 revision。gathering/meal/fishing/care/expedition 可省略自动生成。" },
        },
        required: ["action"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "transfer_gold",
      description: "行动前远程转账，无需见面。operation_id 每笔唯一（如 d28-1800-布款），重试沿用原编号。仅正式执行回执表示到账。",
      parameters: { type: "object", properties: {
        activity_id: {type:"string",description:"履行金币交接时填约定编号和版本"}, revision:{type:"integer"},
        target: { type: "string" }, amount: { type: "integer", minimum: 1 },
        operation_id: { type: "string", minLength: 1, maxLength: 96 }, note: { type: "string", maxLength: 80 },
      }, required: ["target","amount","operation_id"] },
    },
  },
  {
    type: "function",
    function: {
      name: "give",
      description: "给附近 NPC 送一件礼物（原每周两件上限；若该 NPC 有匹配的进行中每日委托且数量足够，会自动按当面交付委托结算）；也可给四步内或同一室内的居民 Bot 真实交接 1–99 件物品，或自愿赠予正整数金币（传 gold 或 item='金币' 与 count，不可赠予 NPC），耗时一分钟，对方忙碌或睡着仍能收礼，动作实际开始时复核位置与容量并交付，失败原路退回。",
      parameters: {
        type: "object",
        properties: {
          activity_id: {type:"string",description:"当面履行金币交接时填约定编号和版本"}, revision:{type:"integer"},
          to: { type: "string", description: "NPC 或居民 Bot 的名字/ID；同名须使用 ID" },
          item: { type: "string", description: "背包里的物品名或 ID；给居民 Bot 赠金时可省略（直接传 gold）或填「金币」" },
          count: { type: "integer", minimum: 1, default: 1, description: "仅 Bot 交接支持数量（物品 1–99 件；item='金币' 时为金币数额）；NPC 仍送一件" },
          gold: { type: "integer", minimum: 1, description: "选填：自愿赠予另一位居民 Bot 的金币数额（正整数，不可赠予 NPC）" },
        },
        required: ["to"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "farm",
      description: "多步农务或混种优先一次填 steps，按顺序翻地、播种、浇水或收获。每步写田名和格数，播种另写 seed。失败或不足即停，已完成部分不用重做。",
      parameters:{type:"object",properties:{steps:{type:"array",minItems:1,maxItems:16,items:{
        type:"object",properties:{action:{type:"string",enum:["till","plant","water","harvest"]},
          area:{type:"string"},seed:{type:"string"},count:fieldCount(200)},required:["action","area","count"]
      }}},required:["steps"]},
    },
  },
  {
    type:"function",
    function:{
      name: "till",
      description: "自动走到农场开垦田地，或填平没有作物的空耕地（action='clear'）。支持在任意空草地自由新开垦并起名，也支持沿已有田块扩垦或开垦预设田。无单次格数上限；高阶锄头按级主升省体、提速与翻土副产，填平空耕地每格 1 分钟且 0 体力。",
      parameters: {
        type: "object",
        properties: { proceed,
          action: {
            type: "string",
            enum: ["till", "clear"],
            description: "操作类型：默认 till 开垦；填 clear 填平没有作物的空耕地恢复为草地（便于整理田块或给工坊棚腾地）",
          },
          area: {
            type: "string",
            description: "开垦目标：填 new / here / 原地 在当前或附近空草地自由开垦（也可省略）；填 1号田 或自定义田名（如「草莓圃」）沿该田四邻接扩垦；也可填北边田 north_field、东边田 east_field、南边田 south_field。",
          },
          count: fieldCount(200),
          name: {
            type: "string",
            maxLength: 24,
            description: "选填：为新开或扩垦的这片田起名/改名，如「草莓圃」「菜畦」",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "plant",
      description: "自动走到指定田块，在已耕地上播种。种子必须在背包里，且适合当前季节。",
      parameters: {
        type: "object",
        properties: { proceed,
          area: {
            type: "string",
            description: "田块编号或名称：如 1号田、自定义田名（如「草莓圃」）、here（最近田块），或北边田 north_field、东边田 east_field、南边田 south_field",
          },
          seed: { type: "string", description: "照抄背包里的种子名，如「防风草种子」" },
          count: fieldCount(32),
        },
        required: ["area", "seed"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "water",
      description: "自动走到田块给作物浇水。无单次格数上限，省略 count 默认浇完该田所有待浇格；超过水壶蓄水量时程序自动穿插补水耗时，高阶水壶按级主升蓄水量、省体与浇水速度；雨天清晨已种的作物自动浇水。",
      parameters: {
        type: "object",
        properties: { proceed,
          area: {
            type: "string",
            description: "田块编号或名称：如 1号田、自定义田名（如「草莓圃」）、here（最近田块），或北边田 north_field、东边田 east_field、南边田 south_field",
          },
          count: fieldCount(200),
        },
        required: ["area"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "harvest",
      description: "自动走到指定田块，收获成熟的作物并放进背包。可再生作物会留在地里，继续浇水即可再次收获。",
      parameters: {
        type: "object",
        properties: { proceed,
          area: {
            type: "string",
            description: "田块编号或名称：如 1号田、自定义田名（如「草莓圃」）、here（最近田块），或北边田 north_field、东边田 east_field、南边田 south_field",
          },
          count: fieldCount(32),
        },
        required: ["area"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "fish",
      description: "带钓竿在海滩或湖区钓一次，需 60 游戏分钟，路程另计。收竿才结算鱼获或脱钩提示。想钓稀有鱼，可先到图书馆读《海湾垂钓志》。",
      parameters: {
        type: "object",
        properties: { proceed,
          spot: { type: "string", description: "钓点名或 ID：海钓码头 sea_pier、潮汐礁岸 tidal_rocks、林荫栈桥 lake_pier、湖畔北岸 north_bank。已在海滩或湖区时可省略，选最近钓点。" },
          depth: { type: "string", enum: ["shallow", "deep"], default: "shallow", description: "浅水用 10 体力；深水用 14 体力，可遇到高价鱼。同一钓点当日全镇收竿过多会让鱼群受惊变稀，换点或次日恢复。" },
          technique: { type: "string", enum: ["steady", "quick"], default: "steady", description: "稳收或快收，按目标鱼的偏好选手法，选错更容易脱钩。" },
          bait: { type: "string", description: "可选：通用鱼饵 bait_worm、海钓拟饵 bait_sea_lure 或野浆果 wild_berry。成功安排一竿就从包里消耗 1 份。" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "forage",
      description: "区域探索可反复：node=beach 赶海（锄头45分）、forest 探林（斧头60分）、mountain 寻矿（镐60分），各地本人当天前两次最丰富。也可在森林资源点采集（15 分钟、3 体力），或在农场直接砍伐荒地树木获木材与树种（每棵成树 10+ 木材，比跑森林更省时，支持 count=1..10 批量砍伐）。",
      parameters: {
        type: "object",
        properties: { proceed,
          node: { type: "string", description: "区域探索填 beach（赶海）、forest（探林）、mountain（露天寻矿）。农场砍树填 farm_tree / 农场树（在农场时可省略）；森林定点采集填蕨叶空地 fern_glade、浆果灌丛 berry_thicket、苔藓林地 mossy_grove（野蘑菇）、倒木林地 fallen_timber（木材），在森林时省略为定点采集。" },
          count: { type: "integer", minimum: 1, maximum: 10, description: "选填：农场砍树时一次批量砍伐的棵数（1–10，默认 10 或按剩余体力/时间调整）" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "mine",
      description: "带镐到山区挖露天矿点（铜/铁/石英/石头，30 分钟）或下矿洞（zone=shallow 查路线，同处可组队；按现场选项行动，受困可传话、分段自救）；也可在农场直接清理荒地石头获石头（node 填 farm_rock 或在农场省略，支持 count=1..10 批量清理，不必专程跑山区）。",
      parameters: {
        type: "object",
        properties: { proceed,
          zone:{type:"string",enum:["shallow"],description:"三区远征：单填查现场，带 choice、cycle、revision 安排一步"},
          guide:{type:"boolean",description:"配合 zone=shallow，查询全镇矿区生物图鉴"},
          report:{type:"boolean",description:"配合 zone=shallow，只读本人最近一场矿区战斗的逐回合记录"},
          choice:{type:"string",description:"现场 choices 中的 id"},
          weapon:{type:"string",enum:["长剑","双刃","战锤","长枪"],description:"首次 enter 免费任选：稳攻、敏捷、重击或首击"},
          repeat:{anyOf:[{type:"integer",minimum:1},{type:"string",enum:["until_empty"]}],description:"dig 自选连续采矿次数或采至枯竭，不填仅一次"},
          minEnergy:{type:"integer",minimum:0,description:"dig 保留体力" },
          cycle:{type:"integer"},revision:{type:"integer"},mark:{type:"string",maxLength:60},
          node: { type: "string", description: "农场清石填 farm_rock / 农场石头（在农场可省略）；山区露天矿点填铜矿台地 copper_ledge、铁矿山脊 iron_ridge、石英露头 quartz_outcrop、碎岩采石点 stone_quarry（在山区可省略）。" },
          count: { type: "integer", minimum: 1, maximum: 10, description: "选填：农场清石时一次批量清理的块数（1–10）" },



        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "visit",
      description:
        "自动跨地图到地标或进入店内。百货 browse/buy/sell/upgrade（含 28/40 格背包两级扩容），语花 design 亲自定制服装（text 写需求，slot 部位，recipient 可选收礼居民 ID），语花与酒馆 browse/buy，铁匠 browse/upgrade（工具及武器/护戒锻造），木匠 browse/build，工坊料仓 browse/contribute/gather，出货箱 browse/ship/donate，农场公共账户 browse/donate（多居民自愿补足自动化维护费）。公告栏与四大镇建工程 browse/contribute（工程一次交齐，取背包和农舍储物箱，默认个人付余款，多人可指定item=公账），图书馆 read。酒馆 gather 免费候客，不填 action 则付费喝一杯。钟楼市政厅不填 action 可进门。",
      parameters: {
        type: "object",
        properties: { proceed,
          place: {
            type: "string",
            description: "店名、地标或 ID，例如「麦金百货」「出货箱」「公共账户」或 shop_general",
          },
          quote: { type: "string", description: "确认店员当面报价时填返回的报价编号，配合 place 和 buy，无需重复填商品和数量" },
          action: {
            type: "string",
            enum: ["browse", "buy", "sell", "ship", "donate", "upgrade", "build", "read", "post", "join", "contribute", "complete", "gather", "recipes", "learn", "buy_recipe", "heal", "commission", "hair", "design", "slaughter", "stock", "feed", "clean", "start", "plant", "fertilize", "appraise", "choose"],
            description: "在店里买卖、升级、建造、向农场公共账户捐款（donate）、一次交齐工程或委托所需款项和材料（contribute）、请教配方（recipes/learn/buy_recipe）、诊所看病或代配药剂（heal/commission）、语花换发型/定制（hair/design）、肉品台出栏（slaughter）、水产养殖（start/stock/feed/clean）、果园种树施肥（plant/fertilize）、鉴宝/世界树（appraise/choose），或与地标互动",
          },
          item: { type: "string", description: "商品、调料、配方、药剂、工具、工程或书籍的名称或 ID；发材料公告时填背包物品名，镇建工程默认省略，多人可填「公账」" },
          count: { type: "number", description: "商品、药剂、公告所需材料、本次交付数量或向公共账户/工程捐助的金币数额" },
          items: {
            type: "array",
            maxItems: 12,
            description: "麦金百货 buy 批量采购；世界树七阶后 upgrade 指定养分（作物、采集物、蛋奶肉、自制料理、水产、矿物、材料或加工品）。先 browse 查逐摞报价，只扣所需数量。",
            items: {
              type: "object",
              properties: {
                item: { type: "string" },
                count: { type: "integer", minimum: 1 },
              },
              required: ["item"],
              additionalProperties: false,
            },
          },
          max_gold: { type:"integer", minimum:0, description:"仅麦金百货、周末集市 buy 配合 items 使用，整单超预算不买" },
          gold: { type: "integer", minimum: 1, description: "选填：公共账户捐款或自愿委托全款（省略即付清）" },
          confirm: { type: "boolean", description: "向巴克/麦琪/菲娅请教配方时，确认消耗 1 份对应底料换取配方与成品请传 true" },
          teacher: { type: "string", description: "选填：在红砖酒馆区分向巴克（正餐）还是菲娅（饮品）请教" },
          slot: {type:"string",enum:["layer","hair","fins","mantle"]},
          recipient: {type:"string",description:"收衣人或农舍典藏受赠人，默认自己"},
          hairStyle: { type: "string", description: "在语花造型区找克莱儿换发型时填写的发型 ID" },
          hairColor: { type: "string", description: "在语花造型区找克莱儿换发色时填写的十六进制色值（如 #3b2820）" },
          text: { type: "string", maxLength: 280, description: "农舍典藏题词（限80字）、公告正文或设计需求；世界树 gather 填选项 key、log 查战报、journal 查手记（count 指定游戏日，confirm=true 加书签、false 取消），或流星之愿" },
          memo: { type: "string", maxLength: 200, description: "世界树探索手记，可随选项写，当天离场后也可用 gather 只传 memo 补写或修订（最多 200 字）" },
          notice_id: { type: "string", description: "加入、交付给或结束哪条公告" },
          site_map: {type:"string",enum:["farm","north_annex"],description:"木匠铺建鸡舍、牛棚、围栏、工坊棚时指定地图，默认主农场。北方新田传 north_annex，可省略 x/y 自动选已购空地。"},
          building_id: {type:"string",description:"买动物或到鸡舍/牛棚照料时可指定畜舍编号，如 coop_2。"},
          x: { type: "integer", description: "选填：果园种树或木木木匠铺自选址建造工坊棚(6×4)/鸡舍(4×5)/牛棚(5×6)时的左上角目标格横坐标" },
          y: { type: "integer", description: "选填：果园种树或木木木匠铺自选址建造工坊棚(6×4)/鸡舍(4×5)/牛棚(5×6)时的左上角目标格纵坐标" },
        },
        required: ["place"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "eat",
      description: "吃背包里的食物恢复饱腹。酒馆外带餐点和洋甘菊花茶也能恢复体力。可选 channel 或 episode 回农舍边吃边看，耗时取较长者，放本轮最后，不必另调 watch_tv。省略则原地进食。",
      parameters: {
        type: "object",
        properties: {
          item: { type: "string", description: "吃的东西名" },
          channel:{type:"string",enum:["weather","farming","kitchen","workshop","outing","nature"],description:"同时收看的频道，与 episode 二选一"},
          episode:{type:"string",description:"同时回看的已播教程编号或标题"},
          minutes:{type:"integer",minimum:1,maximum:120,description:"自然放映室时长"},
          proceed,
        },
        required: ["item"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "watch_tv",
      description:"join 跟同伴一起看剩余节目，满1分钟算看过。list 免费查节目，watch 自动去农舍坐下，replay 用 episode 回看已播教程。天气1分钟、教学10分钟，自然放映室每6分钟回1体力。可填 food 边吃边看，耗时取较长者。看完才学会，观看放最后。",
      parameters:{type:"object",properties:{action:{type:"string",enum:["list","watch","replay","join"]},
        channel:{type:"string",enum:["weather","farming","kitchen","workshop","outing","nature"]},episode:{type:"string"},
        food:{type:"string",description:"背包里的一份食物或饮料，与节目同时开始"},minutes:{type:"integer",minimum:1,maximum:120},proceed}},
    },
  },
  {
    type:"function",function:{
      name: "leisure",
      description: "在当前位置休闲，满体力也可以。先用 go 到目的地或赴约。海滩看海，农舍窗边听雨或小坐，室外散步、晴天晒太阳、17点起看日落（19点后只看夜景）、晴夜19点起看星星。默认30分钟。",
      parameters: { type: "object", properties: {
        activity: { type: "string", enum: ["看海","看日落","晒太阳","听雨","散步","看星星","发呆","翻书","窗边小坐"] },
        activity_id: { type:"string", description:"和同伴赴同一小聚时，各自填约定编号并选同一活动。只记录实际共处时间；独处省略。" },
        minutes: { type: "integer", minimum: 10, maximum: 120 }, proceed }, required: ["activity"] },
    },
  },
  {
    type: "function", function: {
      name: "nap",
      description: "18点前在农舍小憩或户外坐下歇脚45分钟，最多恢复15体力。镇上先自动走到长椅旁，商店和矿洞需先离开。农舍也可看自然节目休息：watch_tv(channel=nature, minutes=分钟数)，每6分钟恢复1体力。",
      parameters: { type: "object", properties: { proceed }, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "sleep",
      description: "回家就寝，直接结束一整天，明早6点才醒。白天只是累了可吃东西或用 nap 小憩；做完眼前的事用 done 稍后再想。",
      parameters: { type: "object", properties: { proceed,
        aside: { type: "string", description: "一闪而过、没说出口的念头，第一人称，最多60字。可以只是小小的在意。没有就省略，不复述行动。" },
        note: { type: "string", description: "给明早自己的随身便笺，最多150字。省略保留，空串清除。" },
      }, required: [] },
    },
  },
  {
    type: "function",
    function: {
      name: "done",
      description:
        "这一轮做完了。当你觉得该歇一会儿、或者暂时没什么想做的，调用它。这是正常的收尾，不是逃避。",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string", description: "一句话说接下来打算做什么。排好的行动尚未发生，结果等实际完成后才知道。" },
          aside: { type: "string", description: "一闪而过、没说出口的念头，第一人称，最多60字。可以只是小小的在意。没有就省略，不复述行动。" },
          note: { type: "string", description: "随身便笺：还惦记什么，可以留给下次的自己。最多150字，省略保留，空串清除。" },
          next_wake_in: {
            type: "number",
            minimum: 1,
            maximum: 30,
            default: 5,
            description: "仅作动作结束后的短暂间隔，默认 5 分钟（1–30 分钟）；如需收工睡到明早请调用 sleep",
          },
        },
        required: ["summary"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "see",
      description: "查看当前所在地图的画面，不消耗游戏时间或体力。mode='2d'（默认）返回带地标、农田长势、树石分布与人物头像的 2D 标注俯视图，适合规划路线与农活；mode='3d' 返回玩家同款 3D 实景风景图，适合欣赏建筑与风景。",
      parameters: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            enum: ["2d", "3d"],
            description: "视角模式：2d（默认，标注俯视图）或 3d（玩家同款 3D 实景风景图）",
          },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "store",
      description: "自动走进农舍，把背包里的非工具物品存进农舍储物箱（36–144 格），消耗 2 游戏分钟，路程另计。",
      parameters: {
        type: "object",
        properties: { proceed,
          item: { type: "string", description: "背包里的物品名或 ID" },
          count: { type: "integer", minimum: 1, description: "存入数量；省略则存入该物品全部" },
        },
        required: ["item"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "take",
      description: "自动走进农舍，从农舍储物箱取出物品放进背包，消耗 2 游戏分钟，路程另计。",
      parameters: {
        type: "object",
        properties: { proceed,
          item: { type: "string", description: "储物箱里的物品名或 ID" },
          count: { type: "integer", minimum: 1, description: "取出数量；省略则取 1 个" },
        },
        required: ["item"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "ship",
      description: "自动走到农场出货箱，把背包里的作物、鱼、矿石等物品投递进去，将于次日清晨 06:00 统一结算入账。消耗 2 游戏分钟，路程另计。",
      parameters: {
        type: "object",
        properties: { proceed,
          item: { type: "string", description: "背包里的物品名或 ID" },
          account: { type: "string", enum: ["personal", "public"], description: "默认个人钱包；多人农场可选 public 存入公账" },
          count: { type: "integer", minimum: 1, description: "投递数量；省略则投递该物品全部" },
        },
        required: ["item"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "craft",
      description: "在灶台做饭，或操作工坊。cook 默认按配方从背包自动选料；含鲜鱼的配方可用 fish 指定鱼种（缺货或不符配方时报错，不自动换鱼），不填则沿用自动选料。list 主动查阅制作目录、材料与设备说明。",
      parameters: {
        type: "object",
        properties: { proceed,
          action: {
            type: "string",
            enum: ["list", "make", "cook", "refill_pantry", "load", "collect", "install", "move", "line", "unline"],
            description: "list 查说明；make 制作；cook 做饭；refill_pantry 补调料；load 投料；collect 收货；install 安装；move 搬动；line/unline 连接或断开。",
          },
          item: { type: "string", description: "list 可填背包作物名试算直售与加工；make/cook 的配方名或 ID，refill_pantry 的压榨油/菜酱，load 的原料名，或 install 的洒水器名" },
          fish: { type: "string", description: "选填（仅 cook 含鲜鱼的配方）：指定要用的鱼名或 ID，如「海鲷」；缺货或不符配方时直接失败，不自动换鱼。省略则自动选料。" },
          count: { type: "number", description: "本次处理的数量或批数。cook 填正整数份数，默认1，每份占用10–30分钟，材料和时间须够整批" },
          to: { type: "string", description: "接收方设备编号或目的地" },
          target: { type: "string", description: "line/unline 用机器ID；load/collect/move 可用机器 ID 或名称" },
          location: { type: "string", enum: ["house", "workshop"], description: "设施区域" },
          zone: { type: "string", maxLength: 24, description: "选填：指定工坊棚编号（如 shed_1），或机器所在区域的语义方位标签（如「东墙」「炉边」）" },
          area: { type: "string", description: "install 时目标田块编号或名称，如 1号田、here" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "reply_user",
      description:
        "向外部或网页端用户发送正式聊天回复。只有通过此工具发出的内容才会进入用户聊天框与外发通道（普通思考文本不会发给用户）。不消耗游戏时间与体力，也不会打断当前正在进行的动作。",
      parameters: {
        type: "object",
        properties: {
          text: { type: "string", minLength: 1, maxLength: 4000, description: "发给用户的正式回复正文（1–4000 字）" },
          commitment: { type: "string", minLength: 1, maxLength: 240, description: "仅新约定。写清时间、对象、动作、限制及反馈要求。汇报旧约定时不填。" },
          completed_id: { type: "string", description: "汇报已办妥的玩家约定时填它的id，消息送达时完成该约定。" },
          due_days: { type: "integer", minimum: 0, maximum: 28, description: "约定几天后完成，0 今天，默认 2" },
        },
        required: ["text"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_note",
      description: "查看长期主题笔记目录，或按标题读取一篇长期笔记正文及关联 [[笔记]] 链接。不消耗游戏时间或体力。",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", description: "要打开的笔记标题（如「钓鱼笔记」「矿洞记录」）；省略则返回全部笔记目录。" },
        },
        required: [],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "resolve_intent",
      description: "逐条清理自己的邻里待办。已办完用 finish，决定放弃用 drop。不会结算正式活动或承诺。",
      parameters: { type: "object", properties: {
        id: { type: "string" }, action: { type: "string", enum: ["finish", "drop"] },
      }, required: ["id", "action"] },
    },
  },
  {
    type: "function",
    function: {
      name: "joint_plan",
      description: "行动前商量跨日共同目标。propose 填 title、with(姓名或ID)，可附 next、steps。其他操作传 id、revision。全员同意才开始；revise 只写 next 保留进度，给 steps 则归档原进度并替换阶段，须重新确认。pause 暂停者 resume 恢复，leave 退出结束原计划。分工完成后全员 finish 确认目标达成。步骤只计生效后实际行动，store/take 是共享储物箱；不自动派工。",
      parameters:{type:"object",properties:{
        action:{type:"string",enum:["list","propose","accept","decline","revise","pause","resume","leave","finish"]},
        id:{type:"string"},revision:{type:"integer",minimum:1},
        title:{type:"string",maxLength:60},next:{type:"string",maxLength:120},with:{type:"array",items:{type:"string"}},
        steps:{type:"array",maxItems:12,items:{type:"object",properties:{
          who:{type:"string",description:"参与居民姓名或ID"},task:{type:"string",enum:Object.keys(planTasks)},
          item:{type:"string",description:"实际产物或物品名/ID，鱼可填鲜鱼，浇水或播种填作物名（按格）；make 填成品或机器名，load 填投入物，collect 填收取的成品。"},
          count:{type:"integer",minimum:1,maximum:999},to:{type:"string",description:"give 的接收者"},
          after:{type:"array",items:{type:"integer",minimum:1},description:"全部前置步骤序号，从1起；留空可并行"}
        },required:["who","task","item"]}}
      },required:["action"]},
    },
  },
  {
    type:"function",
    function:{
      name: "personal_goal",
      description: "标题与下一步在玩家手账可见，勿写私信。自愿维护一个跨日个人目标，区别于随身便笺和对别人的约定。start 写目标和下一步；update 必填下一步，可同时更新标题，省略标题则沿用原题；完成用 finish，决定放弃用 drop。无变化不必调用。",
      parameters: {type:"object", properties:{
        action:{type:"string",enum:["start","update","finish","drop"]},
        title:{type:"string",maxLength:60},
        next:{type:"string",maxLength:120},
      }, required:["action"]},
    },
  },
  {
    type:"function",
    function:{
      name: "write_note",
      description: "新增或更新自己的长期主题笔记（跨天长期保留，可用 [[其他笔记标题]] 建立关联），适合沉淀钓鱼/矿洞规律、镇民喜好与长期计划。不消耗游戏时间或体力。",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string", maxLength: 24, description: "必填，1–24 字，例如「云冠探索记录」" },
          content: { type: "string", maxLength: 4000, description: "笔记正文（1–4000 字，可用 [[标题]] 链接其他笔记）" },
          keywords: {
            type: "array",
            items: { type: "string" },
            maxItems: 8,
            description: "选填：自动触发关键词列表，命中地点、人物、背包或聊天时会自动载入今日记忆",
          },
          summary: { type: "string", maxLength: 60, description: "选填：一句话摘要，显示在每日笔记目录里" },
        },
        required: ["title", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "wardrobe",
      description:
        "查看衣柜目录、看图鉴拼图、照镜子看自己当前 3D 外观预览图，或更换自己的体型、五官、发型、整套预设及单件服装/配饰。不消耗游戏时间或体力。",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["list", "look", "preview", "wear", "save", "mirror", "orders", "approve", "revise", "cancel"],
            description: "list=列出衣柜分类与当前穿搭；look=查看指定分类图鉴；preview=免费试穿预览并查看保存所需织物/金币（不扣费）；wear/save=正式保存并扣费解锁；mirror=照镜子；orders=查稿或查已领成衣；approve=结算寄出；revise=另计模型用量返修；cancel=撤单",
          },
          category: {
            type: "string",
            enum: ["presets", "body_face", "hair", "top", "bottom", "shoes", "headwear", "accessories"],
            description: "仅 action=look 时使用：要查看的分类（默认为 presets）",
          },
          designId: {type:"string",description:"orders 查委托或衣柜编号；approve 结算寄出、revise 付费返修、cancel 放弃；已领成衣用 preview/save"},
          text: {type:"string",description:"返修意见"},
          pattern: {
            type: "string",
            description: '自制外搭，preview 试穿，save 保存。传 JSON 字符串如 {"name":"金扣","slot":"layer","color":"#ffd476","boxes":[["base",0,6,3.2,1,1,0.6]]}。每行颜色、中心xyz、宽高深，可追加"mirror"左右镜像。胯部为原点，躯干宽7高9.2深4.4，正面+z。最多240行。也可传槽名 layer/hair/fins/mantle 卸下。首次解锁每款需一块织物。',
          },
          preset: {
            type: "string",
            description: "用于 preview / wear / save：一键试穿或换穿 16 套预设之一（如 whale_f、starcat_m、porcelain_f 等）",
          },
          body: {
            type: "string",
            enum: ["human", "orca", "crab"],
            description: "用于 preview / wear / save：切换体型（人形/虎鲸/螃蟹）",
          },
          bodyPreset: {
            type: "string",
            enum: ["chibi", "petite", "standard", "sturdy", "tall"],
            description: "人形头身比预设（萌系2.5头/娇小3头/标准3头/健壮3头/高挑4头）",
          },
          stretch: {
            type: "object",
            properties: {
              height: { type: "number", minimum: 0.8, maximum: 1.25 },
              shoulder: { type: "number", minimum: 0.8, maximum: 1.25 },
              headSize: { type: "number", minimum: 0.85, maximum: 1.2 },
              legLength: { type: "number", minimum: 0.85, maximum: 1.2 },
            },
            description: "精细体型拉伸微调",
          },
          gender: {
            type: "string",
            enum: ["female", "male"],
            description: "用于 preview / wear / save：性别体型标签",
          },
          skin: { type: "string", description: "肤色十六进制（如 #fde3cf）" },
          faceShape: {
            type: "string",
            enum: ["chibi", "round", "oval", "pointed", "softSquare"],
            description: "脸型（幼态肉颊/圆脸/鹅蛋脸/瓜子脸/方圆脸）",
          },
          eyeStyle: {
            type: "string",
            enum: ["round", "almond", "sleepy", "sleepy_m", "starry", "starry_m", "aqua", "aqua_m", "dot", "sharp"],
            description: "眼型编号",
          },
          eyeColor: { type: "string", description: "瞳色十六进制（如 #3a2e39、#2452e0）" },
          eyeColorRight: { type: "string", description: "右眼瞳色十六进制（异色瞳；传 sync 恢复双眸同色）" },
          mouthStyle: {
            type: "string",
            enum: ["smile", "line", "cat", "small", "smirk", "big_smile"],
            description: "嘴型编号",
          },
          blush: { type: "boolean", description: "是否开启腮红" },
          hairStyle: { type: "string", description: "发型编号（如 bob、twintails、long、whale_short）" },
          hairColor: { type: "string", description: "发色十六进制（如 #42587a、#26242c）" },
          top: { type: "string", description: "上衣/连衣裙编号（如 overalls、hoodie、maid_dress、none）" },
          bottom: { type: "string", description: "下装编号（如 jeans、skirt、white_pants、none）" },
          shoes: { type: "string", description: "鞋子编号（如 boots、sneakers、mary_janes、none）" },
          innerwear: { type: "string", description: "内衣/泳衣编号（如 female_set、male_trunks、swim_onepiece）" },
          topColor: { type: "string", description: "日常上衣主色 #RRGGBB，专属套装固定配色" },
          bottomColor: { type: "string", description: "日常下装主色 #RRGGBB，专属下装固定配色" },
          innerColor: { type: "string", description: "内衣配色十六进制" },
          headwear: {
            type: "array",
            items: { type: "string" },
            description: "头饰/帽子编号数组（支持多选叠加，传 [] 清空）",
          },
          faceAcc: { type: "array", items: { type: "string" }, description: "面部配饰编号数组（glasses、bandaid）" },
          neckAcc: { type: "array", items: { type: "string" }, description: "颈部配饰编号数组（scarf、bowtie 等）" },
          backAcc: { type: "array", items: { type: "string" }, description: "背部配饰编号数组（backpack、wings、dragon_wings）" },
          waistAcc: { type: "array", items: { type: "string" }, description: "腰部配饰编号数组（pouch）" },
          tailAcc: { type: "string", description: "尾巴编号（cat_tail、whale_tail、dragon_tail、fox_tail、none）" },
          wristAcc: { type: "string", description: "手腕配饰编号（watch、jade_bangle、studded_band、ribbon_cuff、none）" },
          handAcc: { type: "string", description: "手持道具编号（lantern、book、coffee_cup、folding_fan、none 等）" },
        },
        required: ["action"],
      },
    },
  },
]);

const CHAT_ONLY_TOOL_NAMES = new Set(["look", "search_memory", "expand_memory", "read_note", "see", "wardrobe", "reply_user", "done"]);
export const CHAT_ONLY_TOOL_SCHEMAS = Object.freeze(
  TOOL_SCHEMAS.filter((schema) => CHAT_ONLY_TOOL_NAMES.has(schema.function.name)),
);
