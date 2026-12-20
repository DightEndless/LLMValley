// ============================================================
// 精细体素积木构建器（VoxelBuilder）
//
// 核心理念：像搭乐高积木一样拼接体素块，自动烘焙六个面的微弱明暗差
// （类 MagicaVoxel / 方寸营造的手工体素立体感），最后合并为单份
// BufferGeometry，保证几万个微体素块也能轻松跑满 60 FPS。
// ============================================================

import * as THREE from "../vendor/three.module.min.js";

/** 确定性伪随机（避免每次刷新树叶/草色乱跳） */
export function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function pick<T>(arr: readonly T[], r: number): T {
  return arr[Math.floor(r * arr.length) % arr.length]!;
}

// 六个面的固定光照权重，营造手工微缩体素的柔和折面感
const FACE_SHADE = {
  py: 1.06, // 顶面最亮
  ny: 0.62, // 底面最暗
  pz: 0.96, // 正面（朝向 3/4 相机）明亮通透
  nz: 0.80, // 背面稍暗
  px: 0.88, // 右侧面微阴影
  nx: 0.92, // 左侧面微受光
};

// 每个面的顶点偏移（以中心 0,0,0、尺寸 1,1,1 计）和法线
interface FaceDef {
  normal: [number, number, number];
  shade: number;
  corners: [number, number, number][];
}

const FACES: FaceDef[] = [
  // +Y (top)
  {
    normal: [0, 1, 0],
    shade: FACE_SHADE.py,
    corners: [
      [-0.5, 0.5, 0.5],
      [0.5, 0.5, 0.5],
      [0.5, 0.5, -0.5],
      [-0.5, 0.5, -0.5],
    ],
  },
  // -Y (bottom)
  {
    normal: [0, -1, 0],
    shade: FACE_SHADE.ny,
    corners: [
      [-0.5, -0.5, -0.5],
      [0.5, -0.5, -0.5],
      [0.5, -0.5, 0.5],
      [-0.5, -0.5, 0.5],
    ],
  },
  // +Z (front, facing south / camera)
  {
    normal: [0, 0, 1],
    shade: FACE_SHADE.pz,
    corners: [
      [-0.5, -0.5, 0.5],
      [0.5, -0.5, 0.5],
      [0.5, 0.5, 0.5],
      [-0.5, 0.5, 0.5],
    ],
  },
  // -Z (back, facing north)
  {
    normal: [0, 0, -1],
    shade: FACE_SHADE.nz,
    corners: [
      [0.5, -0.5, -0.5],
      [-0.5, -0.5, -0.5],
      [-0.5, 0.5, -0.5],
      [0.5, 0.5, -0.5],
    ],
  },
  // +X (right, east)
  {
    normal: [1, 0, 0],
    shade: FACE_SHADE.px,
    corners: [
      [0.5, -0.5, 0.5],
      [0.5, -0.5, -0.5],
      [0.5, 0.5, -0.5],
      [0.5, 0.5, 0.5],
    ],
  },
  // -X (left, west)
  {
    normal: [-1, 0, 0],
    shade: FACE_SHADE.nx,
    corners: [
      [-0.5, -0.5, -0.5],
      [-0.5, -0.5, 0.5],
      [-0.5, 0.5, 0.5],
      [-0.5, 0.5, -0.5],
    ],
  },
];

const _tmpColor = new THREE.Color();

export interface BoxOptions {
  /** 是否跳过底面（贴地积木跳过底面省顶点） */
  skipBottom?: boolean;
  /** 仅绘制顶面（适合大面积平整地表） */
  topOnly?: boolean;
  /** 整体亮度微调（如阴影处压暗） */
  shade?: number;
}

interface FaceRect {
  plane: number;
  u0: number;
  u1: number;
  v0: number;
  v1: number;
  layer: number;
}

const COPLANAR_EPS = 1e-4;
const COPLANAR_STEP = 0.004;

export class VoxelBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];
  private vertCount = 0;
  private faceBuckets = new Map<string, FaceRect[]>();

  /**
   * 检测与同法线且严格共面、面积重叠的先绘面（Z-fighting 根源），
   * 仅对真正重叠的面沿法线外推极微小层级，保证后绘细节稳定胜出且不影响紧邻拼接块。
   */
  private resolveCoplanarOffset(
    faceIdx: number,
    plane: number,
    u0: number,
    u1: number,
    v0: number,
    v1: number,
  ): number {
    const key = `${faceIdx}:${Math.round(plane * 1000)}`;
    let bucket = this.faceBuckets.get(key);
    let maxLayer = -1;
    if (bucket) {
      for (let i = 0; i < bucket.length; i++) {
        const prev = bucket[i]!;
        if (
          Math.abs(prev.plane - plane) <= COPLANAR_EPS &&
          u0 < prev.u1 - COPLANAR_EPS &&
          prev.u0 < u1 - COPLANAR_EPS &&
          v0 < prev.v1 - COPLANAR_EPS &&
          prev.v0 < v1 - COPLANAR_EPS
        ) {
          if (prev.layer > maxLayer) maxLayer = prev.layer;
        }
      }
    } else {
      bucket = [];
      this.faceBuckets.set(key, bucket);
    }
    const layer = Math.min(8, maxLayer + 1);
    bucket.push({ plane, u0, u1, v0, v1, layer });
    return layer * COPLANAR_STEP;
  }

  /**
   * 添加一个中心在 (cx, cy, cz)、尺寸为 (sx, sy, sz) 的体素长方体
   */
  box(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    hexColor: number,
    opts?: BoxOptions,
  ): this {
    _tmpColor.setHex(hexColor);
    const baseR = _tmpColor.r;
    const baseG = _tmpColor.g;
    const baseB = _tmpColor.b;
    const extraShade = opts?.shade ?? 1;

    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;

    for (let f = 0; f < FACES.length; f++) {
      if (opts?.topOnly && f !== 0) continue;
      if (opts?.skipBottom && f === 1) continue;

      const face = FACES[f]!;
      const s = face.shade * extraShade;
      const r = Math.min(1, baseR * s);
      const g = Math.min(1, baseG * s);
      const b = Math.min(1, baseB * s);

      let offset = 0;
      if (f === 0) offset = this.resolveCoplanarOffset(0, cy + hy, cx - hx, cx + hx, cz - hz, cz + hz);
      else if (f === 1) offset = this.resolveCoplanarOffset(1, cy - hy, cx - hx, cx + hx, cz - hz, cz + hz);
      else if (f === 2) offset = this.resolveCoplanarOffset(2, cz + hz, cx - hx, cx + hx, cy - hy, cy + hy);
      else if (f === 3) offset = this.resolveCoplanarOffset(3, cz - hz, cx - hx, cx + hx, cy - hy, cy + hy);
      else if (f === 4) offset = this.resolveCoplanarOffset(4, cx + hx, cy - hy, cy + hy, cz - hz, cz + hz);
      else offset = this.resolveCoplanarOffset(5, cx - hx, cy - hy, cy + hy, cz - hz, cz + hz);

      const ox = face.normal[0] * offset;
      const oy = face.normal[1] * offset;
      const oz = face.normal[2] * offset;

      const baseIdx = this.vertCount;
      for (let c = 0; c < 4; c++) {
        const corner = face.corners[c]!;
        this.positions.push(
          cx + corner[0] * sx + ox,
          cy + corner[1] * sy + oy,
          cz + corner[2] * sz + oz,
        );
        this.normals.push(face.normal[0], face.normal[1], face.normal[2]);
        this.colors.push(r, g, b);
      }

      this.indices.push(
        baseIdx,
        baseIdx + 1,
        baseIdx + 2,
        baseIdx,
        baseIdx + 2,
        baseIdx + 3,
      );
      this.vertCount += 4;
    }

    return this;
  }

  /**
   * 以底面最小角 (x0, y0, z0) 和尺寸 (sx, sy, sz) 添加体素块（搭建筑特别直观）
   */
  block(
    x0: number,
    y0: number,
    z0: number,
    sx: number,
    sy: number,
    sz: number,
    hexColor: number,
    opts?: BoxOptions,
  ): this {
    return this.box(x0 + sx / 2, y0 + sy / 2, z0 + sz / 2, sx, sy, sz, hexColor, opts);
  }

  /** 是否为空 */
  get vertexCount(): number { return this.vertCount; }

  get isEmpty(): boolean {
    return this.vertCount === 0;
  }

  /** 生成合并后的 BufferGeometry */
  toGeometry(): THREE.BufferGeometry {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(this.positions, 3),
    );
    geom.setAttribute(
      "normal",
      new THREE.Float32BufferAttribute(this.normals, 3),
    );
    geom.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geom.setIndex(this.indices);
    geom.computeBoundingSphere();
    return geom;
  }

  /** 生成标准体素哑光网格（自带柔和阴影） */
  toMesh(opts?: {
    castShadow?: boolean;
    receiveShadow?: boolean;
    roughness?: number;
    emissive?: number;
    emissiveIntensity?: number;
  }): THREE.Mesh {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: opts?.roughness ?? 0.88,
      metalness: 0.02,
      emissive: opts?.emissive !== undefined ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
      emissiveIntensity: opts?.emissiveIntensity ?? 0,
    });
    const mesh = new THREE.Mesh(this.toGeometry(), mat);
    mesh.castShadow = opts?.castShadow ?? true;
    mesh.receiveShadow = opts?.receiveShadow ?? true;
    return mesh;
  }
}
