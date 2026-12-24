// ============================================================
// 森林中心「世界树」3D 体素建模（支持多阶段成长与无限拔高）
//
// 阶段定义：
// - stage 0：古林圣坛石环 + 发光古种嫩芽（尚未培育成型）
// - stage 1：初生灵木幼树（粗干雏形 + 荧光嫩叶）
// - stage 2：成型古木（盘根 + 中空树门洞 + 琥珀树脂纹 + 双层华盖）
// - stage 3+：参天世界树（盘根错节 + 中空入塔拱门 + 随 stage 无限拔高的树心塔节
//             + 多层云端华盖 + 荧光垂藤 + 飘浮金色辉光星粒）
// ============================================================

import * as THREE from "../../vendor/three.module.min.js";
import { VoxelBuilder, seededRand, pick } from "../../engine/voxel-builder.ts";

export interface WorldTreeHandle {
  updateCrown?: (time:number,night:number)=>void;
  group: THREE.Group;
  motes: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number; speed: number }>;
}

const BARK_TONES = [0x5a3b24, 0x4d311d, 0x69462b, 0x3f2716];
const ROOT_TONES = [0x4c301c, 0x5c3c24, 0x3d2515];
const MOSS_TONES = [0x4b8747, 0x5d9e52, 0x3e753d];
const LEAF_DARK = [0x2a6939, 0x245c32, 0x327541];
const LEAF_MID = [0x3d8a4b, 0x4a9c54, 0x357d42];
const LEAF_LIGHT = [0x6dbf65, 0x8ad472, 0xb8e67e];
const GOLD_LEAF = [0xd9e874, 0xf2df72, 0xa8e06c];

export function buildWorldTreeMesh(stage = 3, season = "spring", victory?:{souvenir?:string}): WorldTreeHandle {
  const group = new THREE.Group();
  group.name = `world-tree:stage-${stage}`;

  const solidVb = new VoxelBuilder();
  const glowVb = new VoxelBuilder();
  const rand = seededRand(202611 ^ stage * 131);
  const motes: WorldTreeHandle["motes"] = [];

  const isWinter = season === "winter";
  const isAutumn = season === "autumn";
  const leafDark = isWinter ? [0x6e948c, 0x5e827b, 0x7da39b] : isAutumn ? [0x8c4a26, 0x7a3d1f, 0x9e582b] : LEAF_DARK;
  const leafMid = isWinter ? [0x92b8b0, 0xa4c9c1, 0x84aba3] : isAutumn ? [0xc47231, 0xd48435, 0xb56228] : LEAF_MID;
  const leafLight = isWinter ? [0xcbe3de, 0xdeeff0, 0xb5d6cf] : isAutumn ? [0xe8ad48, 0xf2c25c, 0xd99638] : LEAF_LIGHT;

  // 1. 底座：林间古石环台座与苔藓浅水盘
  const ringR = stage >= 2 ? 3.5 : 2.2;
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const rx = Math.cos(ang) * ringR;
    const rz = Math.sin(ang) * ringR;
    // 正南方向留出入塔石阶通道
    if (rz > ringR * 0.55 && Math.abs(rx) < 1.35) continue;
    solidVb.block(rx - 0.42, 0, rz - 0.42, 0.84, 0.28 + rand() * 0.16, 0.84, pick([0x7c7a72, 0x6b6962, 0x8a877e], rand()), { skipBottom: true });
    if (rand() > 0.45) {
      solidVb.block(rx - 0.30, 0.28, rz - 0.30, 0.56, 0.08, 0.56, pick(MOSS_TONES, rand()), { skipBottom: true });
    }
  }
  // 正南石阶入口（朝向镜头）
  solidVb.block(-1.10, 0, ringR - 0.45, 2.20, 0.14, 1.05, 0x949086, { skipBottom: true });
  solidVb.block(-0.88, 0.14, ringR - 0.78, 1.76, 0.14, 0.72, 0xa8a397, { skipBottom: true });

  if (stage <= 0) {
    // 0 阶：未播种圣坛与微光古种槽
    solidVb.block(-0.9, 0, -0.9, 1.8, 0.45, 1.8, 0x5c3c24, { skipBottom: true });
    glowVb.block(-0.28, 0.45, -0.28, 0.56, 0.34, 0.56, 0x94f7a8);
    group.add(solidVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 }));
    group.add(glowVb.toMesh({ castShadow: false, receiveShadow: false, roughness: 0.3, emissive: 0x7cf29a, emissiveIntensity: 0.65 }));
    return { group, motes };
  }

  if (stage === 1) {
    // 1 阶：初生灵木幼树
    solidVb.block(-0.52, 0, -0.52, 1.04, 2.6, 1.04, BARK_TONES[0]!, { skipBottom: true });
    glowVb.block(-0.14, 0.55, 0.48, 0.28, 1.4, 0.10, 0xf2c252);
    solidVb.block(-1.6, 2.5, -1.6, 3.2, 1.4, 3.2, leafDark[0]!);
    solidVb.block(-1.2, 3.8, -1.2, 2.4, 1.1, 2.4, leafMid[0]!);
    solidVb.block(-0.7, 4.8, -0.7, 1.4, 0.7, 1.4, leafLight[0]!);
    group.add(solidVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 }));
    group.add(glowVb.toMesh({ castShadow: false, receiveShadow: false, roughness: 0.3, emissive: 0xffd26b, emissiveIntensity: 0.6 }));
    return { group, motes };
  }

  // 2 阶及以上：盘根错节 + 中空树干塔身 + 随 stage 无限拔高节段 + 多层云端华盖
  const extraTiers = Math.max(0, Math.min(6, stage - 2)); // 封顶可视化 6 额外塔节防穿出相机
  const trunkH = 6.2 + extraTiers * 2.1;

  // 2. 八向粗壮板根与发光树根润露结晶
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.2;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    // 避开正南入塔树门
    if (dz > 0.72 && Math.abs(dx) < 0.55) continue;
    for (let step = 0; step < 5; step++) {
      const dist = 1.45 + step * 0.46;
      const rw = Math.max(0.42, 0.92 - step * 0.11);
      const rh = Math.max(0.32, 1.75 - step * 0.33);
      const rx = dx * dist;
      const rz = dz * dist;
      solidVb.block(rx - rw * 0.5, 0, rz - rw * 0.5, rw, rh, rw, pick(ROOT_TONES, rand()), { skipBottom: true });
      if (step === 2 && rand() > 0.35) {
        solidVb.block(rx - rw * 0.42, rh, rz - rw * 0.42, rw * 0.84, 0.10, rw * 0.84, pick(MOSS_TONES, rand()), { skipBottom: true });
      }
    }
    // 根窝处发光树根润露晶簇
    if (i % 2 === 0) {
      glowVb.block(dx * 2.35 - 0.16, 0.14, dz * 2.35 - 0.16, 0.32, 0.46, 0.32, 0x5be8d8);
    }
  }

  // 3. 中空巨木塔身（分层微收分，正面开凿温暖发光的树洞拱门）
  const segCount = Math.round(trunkH / 1.0);
  for (let s = 0; s < segCount; s++) {
    const y0 = s * 1.0;
    const t = s / Math.max(1, segCount - 1);
    const halfW = 1.85 - t * 0.42 + Math.sin(s * 0.9) * 0.08;
    const halfD = 1.75 - t * 0.38 + Math.cos(s * 0.8) * 0.08;

    if (s < 3) {
      // 底层 3 米：左右厚实树壁 + 后背树壁，中间留出中空拱门（x: -0.72..0.72, z: 0..halfD）
      const sideW = halfW - 0.72;
      solidVb.block(-halfW, y0, -halfD, sideW, 1.0, halfD * 2, pick(BARK_TONES, rand()), { skipBottom: s === 0 });
      solidVb.block(0.72, y0, -halfD, sideW, 1.0, halfD * 2, pick(BARK_TONES, rand()), { skipBottom: s === 0 });
      solidVb.block(-0.72, y0, -halfD, 1.44, 1.0, halfD + 0.15, pick(BARK_TONES, rand()), { skipBottom: s === 0 });
      if (s === 2) {
        // 拱门顶部弧形过梁
        solidVb.block(-0.82, y0 + 0.55, 0.15, 1.64, 0.45, halfD - 0.08, BARK_TONES[2]!);
      }
    } else {
      // 中上层塔身：厚实苍劲树干 + 外凸树皮棱条
      solidVb.block(-halfW, y0, -halfD, halfW * 2, 1.0, halfD * 2, pick(BARK_TONES, rand()));
      // 树干四角凸起木筋，避免圆柱方柱呆板感
      solidVb.block(-halfW - 0.14, y0, -0.45, 0.18, 1.0, 0.90, pick(BARK_TONES, rand()));
      solidVb.block(halfW - 0.04, y0, -0.45, 0.18, 1.0, 0.90, pick(BARK_TONES, rand()));
      // 中空塔窗洞与琥珀树脂发光脉络
      if (s % 2 === 1) {
        glowVb.block(-0.22, y0 + 0.18, halfD - 0.02, 0.44, 0.62, 0.10, 0xffc65c);
        solidVb.block(-0.34, y0 + 0.10, halfD - 0.04, 0.12, 0.76, 0.12, 0x3b2414);
        solidVb.block(0.22, y0 + 0.10, halfD - 0.04, 0.12, 0.76, 0.12, 0x3b2414);
      }
      // 两侧螺旋上升的琥珀发光脉络
      const veinSide = s % 2 === 0 ? -1 : 1;
      glowVb.block(veinSide * (halfW - 0.02), y0 + 0.22, 0.20, 0.10, 0.58, 0.26, 0xf7b948);
    }
  }

  // 中空入塔拱门内壁暖光与门框雕饰
  glowVb.block(-0.62, 0.22, 0.18, 1.24, 2.28, 0.12, 0xffd27a);
  solidVb.block(-0.84, 0, 1.45, 0.22, 2.58, 0.28, 0x3c2515, { skipBottom: true });
  solidVb.block(0.62, 0, 1.45, 0.22, 2.58, 0.28, 0x3c2515, { skipBottom: true });
  solidVb.block(-0.96, 2.52, 1.38, 1.92, 0.34, 0.42, 0x4f321d);
  // 门楣悬挂树灵引路灯
  glowVb.block(-0.18, 2.18, 1.56, 0.36, 0.34, 0.26, 0x8ef7e2);

  // 4. 粗壮外展主枝干（支撑多层华盖）
  const canopyBaseY = trunkH - 0.4;
  const stars = new THREE.Group();
  if (victory) {
    const dust = new VoxelBuilder();
    for (let i=0;i<144;i++) {
      const angle=i*2.4, radius=5.1+Math.sin(i*13)*.65;
      const x=Math.cos(angle)*radius,z=Math.sin(angle)*radius;
      const y=1.5+Math.sin(angle)*1.75+Math.cos(i*11)*.55;
      const size=i%12===0?.17:.065;
      dust.block(x,y,z,size,size,size,i%3?0xffedaf:0x9eeaff);
      if (i%12===0) {
        dust.block(x+.055,y-.13,z+.055,.06,.43,.06,0xfffbe1);
        dust.block(x-.09,y+.055,z+.055,.35,.06,.06,0xfffbe1);
      }
    }
    stars.add(dust.toMesh({emissive:0xffe6af,emissiveIntensity:1.1}));
    stars.position.y=canopyBaseY;
    stars.visible=false;
    group.add(stars);
    if (victory.souvenir==="浮空庭灯") {
      for (const side of [-1,1]) {
        const x=side*2.8;
        solidVb.block(x-.38,2.7,2,.76,.12,.76,0x35445d);
        solidVb.block(x-.28,2.82,2.1,.56,.12,.56,0xb48153);
        glowVb.block(x-.24,2.08,2.14,.48,.62,.48,0xffcd77);
        solidVb.block(x-.3,1.98,2.08,.6,.1,.6,0x673c38);
        solidVb.block(x-.055,1.66,2.325,.11,.32,.11,0xc44c44);
        for(const dx of [-.24,.2]) solidVb.block(x+dx,2.08,2.62,.04,.62,.04,0x84442d);
      }
    } else if (victory.souvenir==="云海樱") {
      for(let i=0;i<24;i++){
        const a=i*2.4,r=i%3===0?3.65:4.72;
        const x=r*Math.cos(a),z=r*Math.sin(a),y=canopyBaseY+(i%3===0?2.18:.86)+.48*Math.sin(i);
        solidVb.block(x*.82-.62,y-.13,z*.82-.62,1.24,.42,1.24,0xa74e76);
        solidVb.block(x-.42,y-.23,z-.36,.84,.25,.72,0xc35982);
        solidVb.block(x-.3,y+.12,z-.6,.58,.36,1.2,0xff9ab9);
        solidVb.block(x-.6,y,z-.5,1.2,.38,1,0xdb7399);
        solidVb.block(x-.45,y+.38,z-.4,.9,.3,.8,0xffb6cb);
        solidVb.block(x-.23,y+.68,z-.22,.46,.12,.44,0xffe1e1);
      }
    }
  }
  for (let b = 0; b < 6; b++) {
    const ang = (b / 6) * Math.PI * 2 + 0.35;
    const dx = Math.cos(ang);
    const dz = Math.sin(ang);
    for (let k = 0; k < 4; k++) {
      const dist = 1.2 + k * 0.75;
      const by = canopyBaseY - 0.6 + k * 0.42;
      solidVb.block(dx * dist - 0.36, by, dz * dist - 0.36, 0.72, 0.56, 0.72, pick(BARK_TONES, rand()));
    }
  }

  // 5. 多层云端华盖树冠（底暗翠 → 中明绿 → 顶柔金嫩叶，错落云团造型）
  const addCanopyCluster = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, palette: number[]) => {
    solidVb.block(cx - rx, cy, cz - rz, rx * 2, ry, rz * 2, pick(palette, rand()));
    solidVb.block(cx - rx * 0.76, cy + ry, cz - rz * 0.76, rx * 1.52, ry * 0.55, rz * 1.52, pick(palette, rand()));
  };

  // 下层宽大主华盖（8 团环绕）
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const dist = 2.6 + (i % 2) * 0.65;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;
    addCanopyCluster(cx, canopyBaseY + 0.4 + (i % 2) * 0.4, cz, 1.95, 1.35, 1.85, leafDark);
    addCanopyCluster(cx * 0.88, canopyBaseY + 1.4 + (i % 2) * 0.3, cz * 0.88, 1.55, 1.05, 1.50, leafMid);

    // 垂挂荧光藤蔓（每团下垂 2~3 节微光叶蔓）
    const vineLen = 1.6 + rand() * 1.4;
    const vx = cx * 1.12;
    const vz = cz * 1.12;
    solidVb.block(vx - 0.10, canopyBaseY + 0.4 - vineLen, vz - 0.10, 0.20, vineLen, 0.20, leafMid[0]!);
    glowVb.block(vx - 0.13, canopyBaseY + 0.28 - vineLen, vz - 0.13, 0.26, 0.28, 0.26, i % 2 === 0 ? 0x8ef7d8 : 0xffe478);
  }

  // 中层丰满树冠（5 团错落叠加）
  addCanopyCluster(0, canopyBaseY + 1.2, 0, 3.2, 1.65, 3.1, leafMid);
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.4;
    const cx = Math.cos(ang) * 1.85;
    const cz = Math.sin(ang) * 1.85;
    addCanopyCluster(cx, canopyBaseY + 2.3 + (i % 2) * 0.35, cz, 1.65, 1.15, 1.60, leafLight);
  }

  // 顶层辉光树冠尖顶（带金色辉石结晶点缀）
  addCanopyCluster(0, canopyBaseY + 3.2, 0, 2.25, 1.25, 2.15, leafLight);
  addCanopyCluster(0, canopyBaseY + 4.25, 0, 1.35, 0.90, 1.30, isWinter ? leafLight : GOLD_LEAF);
  glowVb.block(-0.28, canopyBaseY + 5.15, -0.28, 0.56, 0.88, 0.56, 0xfff099);

  // 6. 飘浮金色辉光星粒（在 update 中缓慢盘旋浮动）
  const moteGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2;
    const r = 2.6 + rand() * 2.4;
    const baseY = 2.0 + rand() * (canopyBaseY + 2.6);
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? 0x8ef7e8 : 0xffe885,
      transparent: true,
      opacity: 0.88,
    });
    const m = new THREE.Mesh(moteGeo, mat);
    const bx = Math.cos(ang) * r;
    const bz = Math.sin(ang) * r;
    m.position.set(bx, baseY, bz);
    group.add(m);
    motes.push({ mesh: m, baseX: bx, baseY, baseZ: bz, phase: rand() * Math.PI * 2, speed: 0.7 + rand() * 0.6 });
  }

  group.add(solidVb.toMesh({ castShadow: true, receiveShadow: true, roughness: 0.88 }));
  if (!glowVb.isEmpty) {
    group.add(
      glowVb.toMesh({
        castShadow: false,
        receiveShadow: false,
        roughness: 0.28,
        emissive: 0xffd87a,
        emissiveIntensity: 0.65,
      }),
    );
  }

  return { group, motes, updateCrown(time,night){
    stars.visible=!!victory && night>.12;
    stars.rotation.y=time*.045;
    stars.scale.setScalar(.88+.12*Math.min(1,night));
  }};
}
