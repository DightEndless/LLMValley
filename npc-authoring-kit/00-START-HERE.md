# NPC 创作工作包 · 总入口（`npc-authoring-kit/`）

> **给新窗口的说明**：这个文件夹包含了为《AI 小镇》完善 **18 位 NPC 的名字、人设、对白文本与 3D 体素外观** 所需的全部资料，**不需要去翻项目里的其他代码文件**。

---

## 一、本文件夹内容清单

| 文件 | 用途 |
|---|---|
| `00-START-HERE.md` | 本说明（总目标、工作流、红线） |
| `01-world-and-npcs.md` | 世界观（6 大地图、欧式石砖小镇）与用户已拍板的 18 位 NPC 雏形表 |
| `02-npc-data-schema.md` | `roster.json` 完整字段规范、合法地图/地标 ID、对白去 AI 味写作准则 |
| `03-appearance-guide.md` | 3D 体素外观 JSON 全部合法枚举值、年龄体型与配色防撞衫规范（含模式 A & 模式 B） |
| `04-custom-wardrobe-guide.md` | 新增 NPC 专属服装/帽子/发型/配饰的设计与体素代码规范 |
| `reference/voxel-wardrobe.ts` | 引擎现行 3D 体素衣柜实现副本（写新服装代码时直接对照坐标系与函数签名） |
| `reference/skeleton.ts` | 引擎现行角色骨骼与 `Appearance` 类型定义副本 |
| `roster-draft.json` | **【已定稿】** 18 位 NPC 完整工作副本（已回填全部 18 人正式名字、人设卡、关系图谱、送礼喜好、秘密、全场景对白，以及全部 **18 人 25 套 3D 体素外观 `appearance` / `alternateAppearances` / `visualDescription`**） |
| `custom-wardrobe-code.ts` | **【已定稿】** 18 位 NPC 专属 3D 体素部件代码库（共 75 个 `npc_` 前缀部件，含头饰、服装、配饰、手持道具与裤靴，已通过 3D 渲染实测验收） |
| `preview/` | 独立 3D 体素预览工坊（`node npc-authoring-kit/preview/server.ts --port 3129`，零侵入预览，支持电脑/手机触屏与玩家标准三头身同屏对比） |
| `05-npc-design-draft.md` | **【已定稿】** 18 位 NPC 正式名字（海湾镇）、详细人设、跨家庭关系图谱与送礼偏好总表 |
| `06-npc-dialogues-draft.md` | **【已定稿】** 18 位 NPC 全场景对白台词库（每人 47~48 句分阶问候、时段/晴雨场景、收礼反应、日常关系钩子与特殊触发台词） |
| `06-npc-dialogues-draft-修订.md` | 用户审阅与修订同步副本（与 `06-npc-dialogues-draft.md` 保持一致） |
| `07-npc-wardrobe-design.md` | **【已定稿】** 18 位 NPC 3D 体素外观与服设规范全案（已与最终 3D 建模验收版完全同步） |

用户注：现在有了定稿的08后,01~07已全部移入废纸篓。

---

## 二、建议工作流

1. **先分批定人设与名字**（建议 3–4 人一批，如先做 1–3 号杂货面包房一家、4 号花店女生、5 号铁匠，再往下推）；
2. **每人同时产出三块内容并填入 `roster-draft.json`**：
   - 身份、关系、`personaCard`（语气卡）、`giftTastes`（送礼偏好）、`secrets`（如有高好感隐藏设定）；
   - `dialogue`（固定台词库，每人 35–60 句，短句、生活化、去 AI 味）；
   - `appearance`（严格按 `03-appearance-guide.md` 里的合法枚举值拼出完整 3D 体素穿搭与体型拉伸，确保 18 人远看剪影和配色互不撞衫）。
3. **写完回填（供主开发窗口合并使用）**：
   - 将 `npc-authoring-kit/roster-draft.json` 覆盖至 `data/npcs/roster.json`；
   - 将 `npc-authoring-kit/custom-wardrobe-code.ts` 的 6 个 `addNpc*` / `buildNpc*` 扩展函数接入 `client/modules/character/voxel-wardrobe.ts`（并过滤 `npc_` 前缀不暴露给玩家角色工坊）；
   - 注：体素建模验收期间已直接优化主项目 `client/modules/character/voxel-human.ts` 中的 `big_smile` 嘴型（拆出独立爽朗上扬弯月笑弧，涉及海克/贝儿/伍德）；
   - 重启后端服务即可在游戏内生效。

---

## 三、红线（不可违背）

1. **版权边界**：严禁使用《星露谷物语》或任何第三方游戏的角色名、地名、店名与原版台词（哪怕改写近似句也不行）。
2. **尊重用户已定设定**：
   - 杂货铺与面包房合二为一（夫妻共同经营）；
   - 4 号花店女生的高好感隐藏设定（富二代 + 高科技外骨骼）只在 `friend`/`close` 档透露，低好感完全不露富；
   - 16 号巡林员长着精灵耳（`exclusiveTags: ["elf_ears"]`），**刻意留白不解释原因**；
   - 9 号水手与海边 14/15 号是朋友。
3. **未定项标记**：暂未敲定的名字或台词统一保留 `【待定-XXX】` 占位。
