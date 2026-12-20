# NPC 数据配置文件规范（`data/npcs/roster.json`）

> 本目录由创作者直接填写/替换 NPC 名字、人设、语气卡、送礼偏好与对白文本。**改完无需动任何代码，重启服务即可自动加载生效。**
> 未定名字统一保留 `【待定-NPCX】` 占位。

---

## 单条 NPC JSON 字段说明

```json
{
  "id": "npc_01",
  "name": "【待定-NPC1】",
  "role": "杂货面包房老板（丈夫）",
  "ageGroup": "adult",
  "gender": "male",
  "birthday": { "season": "spring", "day": 12 },
  "home": { "map": "town", "place": "shop_general" },
  "workplace": { "map": "town", "place": "shop_general" },
  "relations": [
    { "targetId": "npc_02", "label": "妻子" },
    { "targetId": "npc_03", "label": "儿子" }
  ],
  "personaCard": {
    "summary": "一句话核心处境与性格（给创作者与可选深度对话模型参考）",
    "speechStyle": "句长习惯、口头禅、语气特点",
    "avoids": ["回避的话题或禁用词"]
  },
  "secrets": [
    {
      "unlockLevel": "friend",
      "id": "secret_rich",
      "summary": "达到 friend(>=61) 时解锁的隐藏背景要点",
      "lines": ["达到该好感档位时可触发的透露台词"]
    }
  ],
  "giftTastes": {
    "loved": ["防风草", "草莓"],
    "liked": ["面包", "鲫鱼"],
    "disliked": ["石头", "铜矿"]
  },
  "schedule": {
    "default": [
      { "from": 360, "to": 480, "map": "town", "place": "shop_general", "activity": "准备开店" },
      { "from": 480, "to": 1080, "map": "town", "place": "shop_general", "activity": "看店记账" },
      { "from": 1080, "to": 1230, "map": "town", "place": "shop_tavern", "activity": "小酌闲聊" },
      { "from": 1230, "to": 1320, "map": "town", "place": "shop_general", "activity": "回家休息" }
    ],
    "rain": [
      { "from": 360, "to": 1320, "map": "town", "place": "shop_general", "activity": "雨天守店" }
    ]
  },
  "appearance": {
    "body": "human",
    "preset": "【待定-外观】",
    "exclusiveTags": []
  },
  "dialogue": {
    "greeting": {
      "stranger": ["【待定-初见问候】"],
      "known": ["【待定-相识问候】"],
      "familiar": ["【待定-熟络问候】"],
      "friend": ["【待定-朋友问候】"],
      "close": ["【待定-挚友问候】"]
    },
    "giftReaction": {
      "loved": ["【待定-收到最爱】"],
      "liked": ["【待定-收到喜欢】"],
      "neutral": ["【待定-收到一般】"],
      "disliked": ["【待定-收到讨厌】"],
      "birthday": ["【待定-生日收礼】"]
    },
    "context": {
      "rain": ["【待定-雨天台词】"],
      "morning": ["【待定-早晨台词】"],
      "evening": ["【待定-傍晚台词】"]
    },
    "smalltalk": ["【待定-日常闲聊】"],
    "special": [
      { "condition": "first_visit", "line": "【待定-首次见面】" }
    ]
  }
}
```

## 好感度档位对照（0–100）
- `stranger`：0–20
- `known`：21–40
- `familiar`：41–60
- `friend`：61–80（可解锁第一层隐藏设定 `secrets`）
- `close`：81–100（可解锁深层隐藏设定 `secrets`）

## 支持的 `special.condition` 条件名
- `first_visit`（首次交谈）
- `absent_5_days`（超过 5 天未见）
- `visit_count_10` / `visit_count_30`（累计交谈次数）
- `player_broke`（bot 钱包 < 20G）
- `board_completed`（镇上刚完成公告栏共同项目）
