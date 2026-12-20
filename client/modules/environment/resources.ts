import { VoxelBuilder } from "../../engine/voxel-builder.ts";
import { getSeasonPalette } from "../../engine/palette.ts";
import type { TownBlueprint, TownPropSpec } from "../town/blocks.ts";
import type * as THREE from "../../vendor/three.module.min.js";

export interface ResourceState {
  id: string;
  map: "forest" | "mountain";
  available: boolean;
}

export function syncYields(yields: Map<string, THREE.Mesh>, map: ResourceState["map"], nodes?: ResourceState[]) {
  let changed = false;
  for (const [id, mesh] of yields) {
    const visible = nodes?.find(n => n.map === map && n.id === id)?.available ?? true;
    if (mesh.visible === visible) continue;
    mesh.visible = visible;
    changed = true;
  }
  return changed;
}

// Keep the blocking silhouette in the static batch. Only the harvestable part disappears.
export function placeResources(base: VoxelBuilder, dressed: TownPropSpec[], nodes: TownBlueprint["resourceNodes"], season: string) {
  const yields = new Map<string, THREE.Mesh>();
  if (!nodes?.length) return { props: dressed, yields };
  const items = new Map(nodes.map(n => [n.id, n.item.id]));
  const pal = getSeasonPalette(season);
  const props = dressed.filter(p => {
    if (!p.id) return true;
    const item = items.get(p.id);
    const crop = new VoxelBuilder();
    const x = p.x + .5, z = p.y + .5;
    switch (item) {
      case "wild_fern":
      case "wild_berry":
      case "wild_mushroom": {
        const moss = season === "winter" ? 0xdbeafa : 0x829941;
        base.box(x, .084, z, .8, .168, .59, 0x525837);
        base.box(x, .16, z, .71, .08, .66, moss);
        for (const s of [-1, 1]) {
          base.box(x + s * .28, .064, z - s * .18, .36, .13, .41, 0x486437);
          base.box(x + s * .34, .143, z - s * .18, .18, .09, .29, moss);
          base.box(x + s * .12, .06, z + s * .34, .29, .12, .19, 0x688b42);
          base.box(x + s * .39, .21, z - s * .18, .07, .18, .08, 0x99c659);
        }
        if (item === "wild_fern") {
          for (let i = -2; i <= 2; i++) {
            const dx = i * .052, dz = i % 2 * .085;
            base.box(x + dx, .24, z + dz, .14, .16, .14, 0x397047);
            for (let j = 1; j <= 3; j++) {
              crop.box(x + dx * j, .29 + j * (.16 - Math.abs(i) * .03), z + dz * j,
                .095, .17, .09, 0x62aa47);
              crop.box(x + dx * j, .34 + j * (.16 - Math.abs(i) * .03), z + dz * j,
                .15, .075, .32 - j * .055, j === 3 ? 0xd6ef79 : 0x92cf4e);
            }
          }
        } else if (item === "wild_berry") {
          for (const i of [-1, 0, 1]) {
            const h = i === 0 ? .74 : .54;
            base.box(x + i * .27, h / 2 + .1, z, .4, h, i === 0 ? .69 : .61, pal.foliageDark[0]!);
            base.box(x + i * .27, h + .1, z, .38, .14, .53, pal.foliageLight[1]!);
            for (const j of [-1, 1]) {
              crop.box(x + i * .25 + j * .065, h - j * .08, z + .34, .13, .14, .12, j > 0 ? 0xc72046 : 0xff5347);
              crop.box(x + i * .25, h + .2, z + j * .16, .12, .12, .13, 0xff5347);
            }
          }
        } else {
          for (const [dx, dz, h] of [[-.2, .13, .22], [.02, -.14, .46], [.23, .18, .29]] as const) {
            base.box(x + dx, .24, z + dz, .12, .1, .12, 0xc9ac78);
            crop.box(x + dx, .25 + h / 2, z + dz, .14, h, .14, 0xffefba);
            crop.box(x + dx, .25 + h, z + dz, .34, .14, .32, 0xcf5123);
            crop.box(x + dx, .35 + h, z + dz, .23, .09, .23, 0xff963d);
            crop.box(x + dx - .05, .39 + h, z + dz + .06, .08, .04, .07, 0xffedb0);
          }
        }
        break;
      }
      case "wood":
        base.box(x, .12, z, .83, .24, .72, 0x62412e);
        base.box(x, .29, z, .65, .31, .58, 0x885132);
        base.box(x, .45, z, .56, .04, .51, 0xf5c779);
        base.box(x, .475, z, .31, .02, .28, 0xcf8e51);
        for (const i of [-1, 1, 0]) {
          const y = i === 0 ? .8 : .58;
          crop.box(x + i * .13, y, z, .25, .24, .82, 0x663b24);
          crop.box(x + i * .13, y, z + .41, .18, .17, .03, 0xffdc94);
          crop.box(x + i * .13, y + .12, z, .13, .04, .77, 0xad6938);
        }
        break;
      case "clay":
      case "stone":
      case "quartz":
      case "iron_ore":
      case "copper_ore": {
        const clay = item === "clay";
        base.box(x, .12, z, .84, .24, .68, clay ? 0x844335 : 0x484553);
        base.box(x - .08, .29, z - .06, .72, .21, .59, clay ? 0xb3623f : 0x676578);
        base.box(x + .32, .135, z - .115, .33, .27, .48, clay ? 0xd97d4e : 0x777487);
        base.box(x - .23, .09, z + .32, .45, .18, .25, clay ? 0xb35434 : 0x66616e);
        base.box(x + .21, .065, z + .36, .19, .13, .2, clay ? 0xffb572 : 0x958e96);
        const [side, top] = {
          clay: [0xc96540, 0xf4a16a], stone: [0x878491, 0xc6bdba],
          copper_ore: [0xc66132, 0xffb563], iron_ore: [0x75899f, 0xddefff], quartz: [0x50cbdc, 0xd1ffff],
        }[item] as [number, number];
        for (const [dx, dz, h] of [[-.26, .14, .35], [.04, -.13, .63], [.26, .19, .24]] as const) {
          const height = clay ? h * .46 : item === "quartz" ? h * 1.42 : h;
          const w = clay || item === "stone" ? .38 : .24;
          crop.box(x + dx, .24 + height / 2, z + dz, w, height + .14, w, side);
          crop.box(x + dx, .35 + height, z + dz, w * .81, .1, w * .81, top);
        }
        break;
      }
      default: return true;
    }
    const mesh = crop.toMesh({ castShadow: true, receiveShadow: true });
    mesh.name = "resource:" + p.id;
    yields.set(p.id, mesh);
    return false;
  });
  return { props, yields };
}
