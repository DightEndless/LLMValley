import { DAY_START, type TownNotice } from "../types.ts";
import { TOWN_PROJECT_AUTHOR } from "../data/town-life.ts";
export function sampleNotices(): TownNotice[] {
  return [{
    id: "sample_garden", authorId: TOWN_PROJECT_AUTHOR, text: "布置花园",
    createdAt: DAY_START, joinedBy: [],
    requirements: [
      { item: "铜矿石", itemId: "copper_ore", itemKind: "mineral", need: 4, have: 0 },
      { item: "防风草", itemId: "parsnip", itemKind: "crop", need: 3, have: 0 },
    ],
  }, {
    id: "sample_picnic", authorId: TOWN_PROJECT_AUTHOR, text: "筹备野餐",
    createdAt: DAY_START, joinedBy: [],
    requirements: [
      { item: "野浆果", itemId: "wild_berry", itemKind: "forage", need: 4, have: 0 },
      { item: "鲫鱼", itemId: "fish_crucian", itemKind: "fish", need: 2, have: 0 },
    ],
  }];
}
