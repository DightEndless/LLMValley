import * as T from "../../vendor/three.module.min.js";
import { resolveItemIconSpec } from "../items/item-icons.ts";
import { createExtrudedItemMesh } from "../items/voxel-item.ts";
import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import type { InteriorFurniture } from "../interior/scene.ts";
import type { RenderActionStep } from "./billboard.ts";

export type Snack = "bun" | "apple" | "cup" | "plate" | "bowl" | "medicine";
const drinks = new Set([
  "malt_drink","herb_tea","chamomile_tea","milk","large_milk","cold_pressed_juice","veggie_juice",
  "pour_over_coffee","fresh_veggie_fruit_drink","basil_sea_breeze","iced_cheese_americano",
  "syrup_sparkling_drink","red_brick_fruit_wine","spring_floral_tea","summer_melon_slush",
  "autumn_cranberry_malt","winter_snowdrop_milk",
]);
const bowls = new Set([
  "seafood_chowder","veggie_stew","mushroom_soup","berry_porridge","cream_fish_soup",
  "steamed_rice","corn_chowder","orchard_cup","yam_congee","woodland_rice","radish_goose","winter_hotpot","jerky_rice","fruit_oats",
]);
const plates = new Set([
  "grilled_silverside","garlic_potato","roast_sea_bream","fried_egg","pan_fried_fish","hearty_feast",
  "garlic_mayo_potato","sweet_sour_meat","braised_beef","caramel_pudding","goose_egg_souffle",
  "omelette","cheese_gratin","veggie_pie","pumpkin_pie","strawberry_tart","peach_fruit_pie","croissant_syrup_tart",
  "garlic_beans","garden_salad","fried_squash","sauced_eggplant","baked_artichoke",
]);
const remedies = new Set(["wendy_herbal_pack","gel_salve","fish_oil_tonic","frost_clarity_dew",
  "thermal_guard_powder","root_regen_elixir","resin_iron_balm"]);

export function mealPose(id: string): Snack {
  if (drinks.has(id)) return "cup";
  if (bowls.has(id)) return "bowl";
  if (plates.has(id)) return "plate";
  if (remedies.has(id)) return "medicine";
  return id === "apple" ? "apple" : "bun";
}
export type LifeKind = Snack | "sit" | "sleep";
export type RestSpot = { bed: boolean; roll?: boolean; x: number; z: number; height: number; yaw: number };

export function lifeKind(activity: string, step?: RenderActionStep): LifeKind | undefined {
  const label = step?.type ?? activity;
  if (step?.target === "nap") return "sit";
  if ((step?.target==="television" && step.type!=="eat") || (!step && activity==="看电视"))return "sit";
  if (/^(sleep|睡觉|睡着)$|入睡|睡小?懒觉|昏睡|睡到|睡过头|睡下|睡午觉|赖床/.test(label)) return "sleep";
  if (label === "eat" || /吃|用餐|喝|午饭|进餐/.test(label)) {
    if (step?.itemId) return mealPose(step.itemId);
    const item = step ? [step.target, step.desc].join(" ") : label;
    if (/喝|茶|咖啡|牛奶|果汁|饮|汤|服用/.test(item)) return "cup";
    return /苹果|桃子|番茄|草莓/.test(item) ? "apple" : "bun";
  }
  if (/^(sit|rest)$|小坐|坐下|坐在|围坐|长椅|小憩|休息|歇脚|歇息/.test(label)) return "sit";
}

// Presentation anchors only. Navigation and action range stay on the walkable tile.
export function roomSpots(furniture: readonly InteriorFurniture[], sharedHouse = false, upgraded=false, hearthSofa=false): RestSpot[] {
  const spots: RestSpot[] = [];
  for (const piece of furniture) {
    const f=piece;
    const x = f.x + f.w/2, z = f.y + f.h/2;
    if (f.type === "bed" || f.type === "clinic_bed") {
      const clinic = f.type === "clinic_bed";
      for (const dx of !clinic && f.w >= 2 ? [-.45,.45] : [0])
        spots.push({ bed:true, x:x+dx, z:f.y+1, height:clinic ? .72 : .6, yaw:0 });
    } else if (f.type === "sofa") {
      if(sharedHouse)for(let i=0;i<f.w;i++)spots.push({bed:false,x:f.x+i+.5,z:z-.08,height:.5,yaw:Math.PI});
      else spots.push({ bed:false, x, z:z+(hearthSofa?-.08:.14), height:.5, yaw:hearthSofa?Math.PI:0 });
    } else if (f.type === "chair") {
      const yaw = chairYaw(f, furniture);
      spots.push({ bed:false, x:x+.07*Math.sin(yaw), z:z+.07*Math.cos(yaw), height:.57, yaw });
    }
  }
  // Shared arrival tiles include a bathroom. Use the hearth rug for the
  // two extra sleeping bags, after the permanent pillow slots.
  const rug = sharedHouse && !upgraded && furniture.find(f => f.type === "rug" && f.w >= 3 && f.h >= 2);
  if (rug) for (const dx of [.23,-.23]) {
    spots.push({ bed:true, roll:true, x:rug.x+rug.w*(.5+dx), z:rug.y+rug.h/2, height:.19, yaw:0 });
  }
  return spots;
}

export function chairYaw(f: InteriorFurniture, furniture: readonly InteriorFurniture[]) {
  const x = f.x + f.w/2, z = f.y + f.h/2;
  let best = 2.2, yaw = 0;
  for (const t of furniture) {
    if (!["table","desk","counter"].includes(t.type)) continue;
    const dx = Math.max(t.x, Math.min(x,t.x+t.w))-x;
    const dz = Math.max(t.y, Math.min(z,t.y+t.h))-z;
    const d = Math.hypot(dx,dz);
    if (d >= best) continue;
    best = d;
    yaw = Math.abs(dx)>Math.abs(dz) ? Math.sign(dx)*Math.PI/2 : dz<0 ? Math.PI : 0;
  }
  return yaw;
}

export function nearestSpot(spots: RestSpot[], taken: Set<RestSpot>, bed: boolean, x: number, z: number, range: number) {
  let best: RestSpot | undefined;
  for (const spot of spots) {
    const d = Math.hypot(x-spot.x,z-spot.z);
    if (spot.bed !== bed || taken.has(spot) || d > range) continue;
    best = spot;
    range = d;
  }
  if (best) taken.add(best);
  return best;
}

export function biteAt(seconds: number, step?: RenderActionStep, minute?: number) {
  const p = step?.type === "eat" && minute !== undefined && step.until > step.startedAt
    ? (minute-step.startedAt)/(step.until-step.startedAt)
    : (seconds % 3.6)/3.6;
  const ease = (n:number) => .5-.5*Math.cos(Math.PI*Math.max(0,Math.min(1,n)));
  return ease((p-.10)/.27) - ease((p-.51)/.29);
}

// Keep a stable grip while the shared icon geometry loads. Each owner disposes its own copy.
export function heldMeal(kind: Snack, itemId?: string) {
  const grip = new T.Group();
  grip.position.set(-.25, kind === "cup" ? 1.58 : 1.27, 0);
  if (!itemId || !/^[a-z0-9_]+$/i.test(itemId)) {
    grip.add(snackMesh(kind));
    return grip;
  }
  const size = kind === "plate" ? 3.9 : kind === "medicine" ? 2.65 : kind === "cup" ? 3.55 : 3.35;
  void createExtrudedItemMesh(resolveItemIconSpec(itemId).extrudeUrl, size).then(mesh => {
    if (!grip.parent) { for (const m of [mesh.material].flat()) m.dispose(); return; }
    mesh.geometry = mesh.geometry.clone();
    mesh.scale.z *= 3;
    mesh.rotation.y = kind === "cup" ? .42 : -.28;
    if (kind === "plate" || kind === "bowl") mesh.rotation.x = -.55;
    grip.add(mesh);
  }, () => { if (grip.parent) grip.add(snackMesh(kind)); });
  return grip;
}

export function snackMesh(kind: Snack) {
  const v = new VoxelBuilder();
  if (kind === "cup") {
    v.box(0,0,0,2.1,2.1,2.1,0x409a99);
    v.box(0,.97,0,2.26,.32,2.26,0xffedcc);
    v.box(0,1.14,0,1.84,.04,1.84,0x854632);
    v.box(1.21,.04,0,.60,1.1,.48,0xffedcc);
  } else if (kind === "apple") {
    v.box(0,0,0,2.5,1.85,2.26,0xd64632);
    v.box(0,0,0,1.96,2.35,1.96,0xec5830);
    v.box(0,1.36,0,.3,.58,.3,0x72422a);
    v.box(.55,1.56,0,.96,.32,.48,0x86be40);
    v.box(-.62,.46,1.15,.46,.45,.08,0xffc886);
  } else {
    v.box(0,0,0,3,1.6,2.4,0xca6a2b);
    v.box(0,.6,0,2.6,1.2,2.1,0xf7af49);
    for(const x of [-.66,.66]) v.box(x,1.23,0,.38,.15,1.62,0xffe6a1);
  }
  return v.toMesh({roughness:.8,castShadow:true});
}

export function restMesh(kind: "stool" | "roll" | "quilt") {
  const v = new VoxelBuilder();
  if (kind === "stool") {
    for (const x of [-.21,.21]) for(const z of [-.2,.2]) v.box(x,.24,z,.09,.45,.09,0x805436);
    v.box(0,.47,0,.63,.1,.60,0xb57c47);
    v.box(0,.54,0,.56,.06,.52,0x619c89);
  } else {
    if (kind === "roll") {
      v.box(0,-.06,0,.94,.12,2,0x457775);
      v.box(0,.045,-.59,.82,.13,.54,0xffefd5);
    }
    v.box(0,.21,.30,.86,.42,1.26,0x39797d);
    v.box(0,.42,.32,.76,.1,1.17,0x5cada4);
    v.box(0,.44,-.245,.85,.11,.18,0xffe8be);
    for (const z of [.62,.73]) v.box(0,.474,z,.76,.02,.045,0xffcd79);
    for (const x of [-.1,0,.1]) v.box(x,.48,.18,.095,.02,x===0?.29:.11,0xffe8be);
  }
  const mesh = v.toMesh({roughness:.9,castShadow:true});
  if (kind !== "stool") {
    const z = new VoxelBuilder();
    for (let i = -1; i <= 1; i++) {
      z.box(i*.038,i*.042,0,.048,.046,.04,0xbdeaff);
      z.box(i*.047,.084,0,.05,.045,.04,0xe1f8ff);
      z.box(i*.047,-.084,0,.05,.045,.04,0xe1f8ff);
    }
    const dream = z.toMesh({roughness:.9,castShadow:false});
    dream.rotation.x = -.72;
    mesh.add(dream);
  }
  return mesh;
}
