# 02 · 目录结构

> 这份反映**实际代码**，不是计划。改了目录记得回来更新。

---

## 项目根

```
AI-town-world/
├── PROJECT.md              ★ 项目概述与总索引，从这读
├── HANDOFF-V4.md           ★ 接手开发前读
├── NOTES.md                设计理由（为什么这么设计）
├── README.md               给 GitHub 看的
├── package.json
├── config.example.json     LLM 配置模板（复制成 config.json 填 key）
│
├── src/                    后端代码
├── client/                 前端代码
│
├── spec/                   技术规格（改代码前读）
├── docs/                   调研与背景资料（写代码时不用看）
├── devlog/                 开发日志（每步都记）
├── data/                   已启用玩法的数据（作物，JSON）
├── assets/                 美术素材
│
├── saves/                  存档（运行时生成，不进 git）
├── tmp/                    ★ 所有临时文件放这里，可整删
└── 废纸篓/                  ★ 删掉的文件放这里，不直接 rm
```

**铁律**：项目根目录只放正式文件。日志、测试脚本、临时输出一律进 `tmp/`。

---

## src/ —— 后端

```
src/
├── types.ts                ★ 全局类型（对齐 spec/01-state.md）
├── config.ts               配置读取（env > config.json > 默认）
├── main.ts                 命令行入口（跑一个完整世界）
├── serve.ts                Web 服务入口（--port / --live）
│
├── core/                   ★ 世界运转的核心
│   ├── world.ts            ★★★ 时序引擎（DES），整个项目的地基
│   ├── save.ts             ★★ 存档：serialize / deserialize / 迁移
│   └── time.ts             时间格式化（分钟 ↔ "08:30"）
│
├── agent/                  ★ LLM 决策层
│   ├── loop.ts             ★★ Agent 循环（runAgentLoop）
│   ├── tools.ts            ★★★ 12 个工具的实现，玩法都在这
│   ├── tool-schemas.ts     ★★ 工具定义（模型看到的就是这里）
│   └── context.ts          ★★★ 状态 → 提示词，模型表现好坏主要看这个
│
├── ai/
│   ├── llm.ts              OpenAI 兼容接口
│   └── fake-llm.ts         ★ 规则农夫 + 脚本 LLM，零成本调试
│
├── character/
│   └── appearance.ts       ★ 外观存档协议（宽松类型，前端加字段不用改这）
│
├── data/                   静态数据与初始世界
│   ├── town.ts             ★★ 城镇蓝图 72×54 + townPlaces()
│   ├── init-world.ts       初始世界（3 块田布局、起步背包）
│   └── game-data.ts        作物/价格（来源见 data/ 下的 JSON）
│
├── render/
│   └── export-state.ts     ★★ 状态 → 前端 JSON（/api/state 的 payload）
│
├── server/
│   └── web.ts              ★★ HTTP 服务 + 静态文件 + 6 个 API
│
└── verify/                 ★★★ 六项自动验证，共 103 项
    ├── timeline.ts         时序（14）
    ├── saveload.ts         存档往返（19）
    ├── multibot.ts         双 bot 并行（7）
    ├── town.ts             城镇蓝图几何（12）
    ├── town-gameplay.ts    城镇玩法闭环（19）
    └── appearance.ts       外观存档（32）
```

### 只读三个文件的话

1. **`core/world.ts`** —— 时序引擎
2. **`agent/tools.ts`** —— 所有玩法
3. **`agent/context.ts`** —— 模型的「眼睛」

---

## client/ —— 前端

```
client/
├── index.html
├── styles.css
├── main.ts                 ★ HUD、轮询 /api/state、工坊 UI
├── renderer.ts             ★ 主渲染器，场景装配与同步
│
├── engine/                 渲染引擎底层
│   ├── camera.ts           相机控制
│   ├── lighting.ts         光照预设（晨曦/正午/夕照/月夜）
│   ├── palette.ts          季节调色板
│   └── voxel-builder.ts    ★ 体素构建器（所有几何都靠它）
│
├── modules/
│   ├── character/          ★★ 3D 体素角色系统（最复杂的模块）
│   │   ├── skeleton.ts     数据契约：体型/槽位/五官/Appearance
│   │   ├── voxel-human.ts  人形素体 + 发型 + 描边
│   │   ├── voxel-wardrobe.ts 服装与配饰库
│   │   ├── voxel-mascots.ts 虎鲸 / 螃蟹
│   │   ├── voxel-system.ts 骨骼动画与系统驱动
│   │   ├── billboard.ts    纸片人（旧方案，保留）
│   │   ├── human-renderer.ts
│   │   └── mascots.ts
│   │
│   ├── town/               城镇
│   │   ├── blocks.ts       ★ TownBlueprint 类型定义（前后端契约）
│   │   ├── scene.ts        ★ buildTownFromBlueprint()
│   │   └── demo-layout.ts  样板布局（后端数据到达前用）
│   │
│   ├── buildings/          农舍 / 发货箱 / 建筑注册表
│   ├── props/              树 / 池塘 / 农具
│   ├── environment/        悬崖 / 远山 / 边界
│   ├── crops.ts            作物渲染
│   ├── terrain.ts          地形
│   └── weather.ts          天气
│
└── vendor/
    └── three.module.min.js  本地化 Three.js（零 npm 依赖）
```

---

## 后端 / 前端分工

| 目录 | 归谁 | 边界 |
|---|---|---|
| `src/` | 后端 AI | 数据、时序、玩法、API |
| `client/` | 前端 AI | 渲染、交互、UI |

**不要跨界改。** 需要对方改时写交接文档，或者在 `client/main.ts` 的约定接口里加字段（那是双方共同维护的）。

---

## 数据流

```
     src/core/world.ts          （游戏状态在这）
            ↓
     src/render/export-state.ts （序列化成 JSON）
            ↓
     GET /api/state             （HTTP）
            ↓
     client/main.ts             （400ms 轮询）
            ↓
     client/renderer.ts         （同步到 Three.js 场景）
            ↓
     屏幕
```

**反向只有 5 条**：暂停 / 继续 / 调速 / 存档 / 改外观。

静态城镇蓝图从 `src/data/town.ts` 发布为 `GET /api/town`，独立于上面的轮询流程；当前前端仍使用 `GET /api/state` 的 `town` 字段。

---

## 临时文件与删除

### tmp/

所有临时文件：

- 测试脚本（写完后要么转正到 `src/verify/`，要么留在 tmp）
- 运行日志（`tmp/*.log`）
- 调试输出
- 中间产物

**`tmp/` 可以随时整个删掉，不会影响项目。**

### 废纸篓/

删掉的文件不直接 `rm`，移到 `废纸篓/日期-原因/`。

```
废纸篓/
├── 2026-11-20-角色素体失败实现/
└── 2026-11-22-旧交接文档/
```

**好处**：想找回随时能翻，项目根目录也干净。
