// ============================================================
// 角色防重叠软碰撞分离解算器（2D 水平平面）
//
// 统一处理当前可见地图上的全部角色（Bot + NPC）：
// - 最小间距 MIN_SEPARATION = 1.05 格，避免室外驻点与通道贴肩拥挤
// - 单角色最大位移上限 MAX_OFFSET = 0.85 格，避免偏离逻辑格或挤入墙体/水面
// - 重合点确定性散开（按 id 字典序均匀扇形展开），彻底杜绝同格抖动与闪烁
// - 多轮轻量松弛迭代 + 帧间指数阻尼平滑，擦肩而过时自然侧身让位
// ============================================================

/** 角色间期望最小水平间距（世界格） */
export const MIN_SEPARATION = 1.05;

/** 单角色相对逻辑锚点的最大允许分离位移（世界格） */
export const MAX_OFFSET = 0.85;

/** 判定完全重合的水平距离阈值 */
const COINCIDENT_EPS = 1e-4;

/** 每帧成对松弛迭代次数 */
const RELAX_ITERATIONS = 3;

/** 确定性散开基础偏转角（弧度，略偏向镜头/南侧展开，站位更自然） */
const FAN_OUT_BASE_ANGLE = 0.35;

/** 帧间偏移阻尼收敛速率（每秒指数衰减系数） */
const DAMP_SPEED = 10.0;

/** 极小偏移归零阈值 */
const ZERO_EPS = 1e-4;

export interface SeparationInput {
  id: string;
  x: number;
  z: number;
}

export interface SeparationOffset {
  ox: number;
  oz: number;
}

/** 将单个偏移向量限幅在 maxOffset 半径内 */
function clampOffset(ox: number, oz: number, maxOffset: number): SeparationOffset {
  const mag = Math.hypot(ox, oz);
  if (mag > maxOffset && mag > 1e-8) {
    const scale = maxOffset / mag;
    return { ox: ox * scale, oz: oz * scale };
  }
  return { ox, oz };
}

/**
 * 纯函数：根据当前帧所有可见角色的逻辑坐标，确定性计算目标水平分离偏移。
 * 输出与输入数组顺序无关（内部按 id 字典序稳定排序）。
 */
export function computeSeparationTargets(
  items: readonly SeparationInput[],
  minSeparation = MIN_SEPARATION,
  maxOffset = MAX_OFFSET,
): Map<string, SeparationOffset> {
  const result = new Map<string, SeparationOffset>();
  const n = items.length;
  if (n === 0) return result;
  if (n === 1) {
    result.set(items[0]!.id, { ox: 0, oz: 0 });
    return result;
  }

  // 1. 按 id 稳定字典序排列，确保结果与外部遍历顺序无关
  const sorted: SeparationInput[] = items.slice().sort((a, b) => {
    if (a.id < b.id) return -1;
    if (a.id > b.id) return 1;
    return 0;
  });

  const ox = new Float64Array(n);
  const oz = new Float64Array(n);

  // 2. 确定性重合簇展开：将完全同坐标（dist < 1e-4）的角色按排位均匀展开
  const visited = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const base = sorted[i]!;
    const group: number[] = [i];
    visited[i] = 1;

    for (let j = i + 1; j < n; j++) {
      if (visited[j]) continue;
      const other = sorted[j]!;
      if (Math.hypot(other.x - base.x, other.z - base.z) < COINCIDENT_EPS) {
        group.push(j);
        visited[j] = 1;
      }
    }

    const groupSize = group.length;
    if (groupSize >= 2) {
      // 按正多边形外接圆半径保证任意相邻两人间距精确达到 minSeparation（受 maxOffset 封顶）
      const sinHalf = Math.sin(Math.PI / groupSize);
      const idealRadius = sinHalf > 1e-6 ? minSeparation / (2 * sinHalf) : minSeparation * 0.5;
      const radius = Math.min(maxOffset, idealRadius);
      for (let rank = 0; rank < groupSize; rank++) {
        const idx = group[rank]!;
        const angle = (rank * 2 * Math.PI) / groupSize + FAN_OUT_BASE_ANGLE;
        ox[idx] = Math.cos(angle) * radius;
        oz[idx] = Math.sin(angle) * radius;
      }
    }
  }

  // 3. 轻量成对松弛迭代：推开所有仍小于最小间距的角色对，并每轮限幅在 maxOffset 内
  for (let iter = 0; iter < RELAX_ITERATIONS; iter++) {
    let anyMoved = false;
    for (let i = 0; i < n; i++) {
      const a = sorted[i]!;
      for (let j = i + 1; j < n; j++) {
        const b = sorted[j]!;
        const dx = b.x + ox[j]! - (a.x + ox[i]!);
        const dz = b.z + oz[j]! - (a.z + oz[i]!);
        const dist = Math.hypot(dx, dz);
        if (dist >= minSeparation) continue;

        let nx: number;
        let nz: number;
        if (dist < COINCIDENT_EPS) {
          // 极端兜底：迭代中若再次重合，使用基于排序下标的确定性方向推开
          const angle = ((i + j) * 1.17 + FAN_OUT_BASE_ANGLE) % (Math.PI * 2);
          nx = Math.cos(angle);
          nz = Math.sin(angle);
        } else {
          nx = dx / dist;
          nz = dz / dist;
        }

        const push = (minSeparation - dist) * 0.5;
        ox[i] = ox[i]! - nx * push;
        oz[i] = oz[i]! - nz * push;
        ox[j] = ox[j]! + nx * push;
        oz[j] = oz[j]! + nz * push;
        anyMoved = true;
      }
    }

    for (let k = 0; k < n; k++) {
      const clamped = clampOffset(ox[k]!, oz[k]!, maxOffset);
      ox[k] = clamped.ox;
      oz[k] = clamped.oz;
    }

    if (!anyMoved) break;
  }

  for (let i = 0; i < n; i++) {
    result.set(sorted[i]!.id, { ox: ox[i]!, oz: oz[i]! });
  }
  return result;
}

/**
 * 带时间阻尼平滑的状态化分离器：
 * - 首次进入当前地图的角色直接采用目标偏移，避免首帧重叠再弹开
 * - 连续帧间按 dt 指数插值，让角色错身时平滑侧移
 * - 自动清理不再位于当前可见地图上的角色偏移状态
 */
export class CharacterSeparationSolver {
  private readonly offsets = new Map<string, SeparationOffset>();
  private readonly minSeparation: number;
  private readonly maxOffset: number;

  constructor(minSeparation = MIN_SEPARATION, maxOffset = MAX_OFFSET) {
    this.minSeparation = minSeparation;
    this.maxOffset = maxOffset;
  }

  /** 清空全部缓存偏移（切换场景视图时调用） */
  clear(): void {
    this.offsets.clear();
  }

  /** 移除指定角色的缓存偏移（角色瞬移、跨图或离场时调用） */
  resetId(id: string): void {
    this.offsets.delete(id);
  }

  /** 计算并返回当前帧平滑后的分离偏移表 */
  update(items: readonly SeparationInput[], dt: number): Map<string, SeparationOffset> {
    const targets = computeSeparationTargets(items, this.minSeparation, this.maxOffset);
    const activeIds = new Set<string>();
    const clampedDt = Math.max(0, Math.min(dt, 0.1));
    const alpha = dt > 0 ? 1 - Math.exp(-clampedDt * DAMP_SPEED) : 1;

    for (const item of items) {
      activeIds.add(item.id);
      const target = targets.get(item.id) ?? { ox: 0, oz: 0 };
      const prev = this.offsets.get(item.id);

      if (!prev) {
        // 首次出现在当前地图时直接就位，避免入场首帧重叠闪烁
        this.offsets.set(item.id, { ox: target.ox, oz: target.oz });
      } else {
        let ox = prev.ox + (target.ox - prev.ox) * alpha;
        let oz = prev.oz + (target.oz - prev.oz) * alpha;
        if (
          Math.abs(target.ox) < ZERO_EPS &&
          Math.abs(target.oz) < ZERO_EPS &&
          Math.hypot(ox, oz) < ZERO_EPS
        ) {
          ox = 0;
          oz = 0;
        }
        const clamped = clampOffset(ox, oz, this.maxOffset);
        this.offsets.set(item.id, clamped);
      }
    }

    // 清理不再位于当前地图上的角色偏移状态
    for (const id of this.offsets.keys()) {
      if (!activeIds.has(id)) {
        this.offsets.delete(id);
      }
    }

    return this.offsets;
  }
}
