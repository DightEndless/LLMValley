// ============================================================
// 纯原生零依赖 ISO/IEC 18004 QR Code 生成器（Byte 模式 · ECC Level L · Version 1–10）
// 支持最多 271 UTF-8 字节（微信 iLink 登录链接通常为 70–130 字节）
// ============================================================

// Version 1..10, ECC Level L: [totalCodewords, ecPerBlock, numBlocksGroup1, dataPerBlockG1, numBlocksGroup2, dataPerBlockG2]
const VERSION_L_SPECS: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [0, 0, 0, 0, 0, 0], // placeholder index 0
  [26, 7, 1, 19, 0, 0],       // V1:  19 data bytes (capacity 17 payload bytes)
  [44, 10, 1, 34, 0, 0],      // V2:  34 data bytes (32 payload)
  [70, 15, 1, 55, 0, 0],      // V3:  55 data bytes (53 payload)
  [100, 20, 1, 80, 0, 0],     // V4:  80 data bytes (78 payload)
  [134, 26, 1, 108, 0, 0],    // V5: 108 data bytes (106 payload)
  [172, 18, 2, 68, 0, 0],     // V6: 136 data bytes (134 payload)
  [196, 20, 2, 78, 0, 0],     // V7: 156 data bytes (154 payload)
  [242, 24, 2, 97, 0, 0],     // V8: 194 data bytes (192 payload)
  [292, 30, 2, 116, 0, 0],    // V9: 232 data bytes (230 payload)
  [346, 18, 2, 68, 2, 69],    // V10: 274 data bytes (271 payload)
  [404, 20, 4, 81, 0, 0],     // V11: 324 data bytes (321 payload)
  [466, 24, 2, 92, 2, 93],    // V12: 370 data bytes (367 payload)
  [532, 26, 4, 107, 0, 0],    // V13: 428 data bytes (425 payload)
  [581, 30, 3, 115, 1, 116],  // V14: 461 data bytes (458 payload)
];

const ALIGNMENT_CENTERS: ReadonlyArray<readonly number[]> = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
];

// GF(256) with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]!;
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] = next[j]! ^ poly[j]!;
      next[j + 1] = next[j + 1]! ^ gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] = rem[j]! ^ gfMul(gen[j + 1]!, factor);
      }
    }
  }
  return rem;
}

function pickVersion(byteLen: number): number {
  for (let v = 1; v < VERSION_L_SPECS.length; v++) {
    const spec = VERSION_L_SPECS[v]!;
    const totalData = spec[2] * spec[3] + spec[4] * spec[5];
    const headerBits = 4 + (v <= 9 ? 8 : 16);
    const maxPayload = Math.floor((totalData * 8 - headerBits) / 8);
    if (byteLen <= maxPayload) return v;
  }
  throw new Error(`二维码内容过长（${byteLen} 字节，最大支持 458 字节）`);
}

function buildCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const [, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] = VERSION_L_SPECS[version]!;
  const totalData = g1Blocks * g1Data + g2Blocks * g2Data;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Mode 0100 (Byte)
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const capacityBits = totalData * 8;
  const termLen = Math.min(4, capacityBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalData);
  let idx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j]!;
    dataBytes[idx++] = val;
  }
  let padToggle = 0;
  while (idx < totalData) {
    dataBytes[idx++] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }

  // Split into RS blocks & interleave
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  let cursor = 0;
  for (let b = 0; b < g1Blocks; b++) {
    const slice = dataBytes.subarray(cursor, cursor + g1Data);
    cursor += g1Data;
    dataBlocks.push(slice);
    eccBlocks.push(rsComputeEcc(slice, ecPerBlock));
  }
  for (let b = 0; b < g2Blocks; b++) {
    const slice = dataBytes.subarray(cursor, cursor + g2Data);
    cursor += g2Data;
    dataBlocks.push(slice);
    eccBlocks.push(rsComputeEcc(slice, ecPerBlock));
  }

  const out: number[] = [];
  const maxDataBlock = Math.max(g1Data, g2Data);
  for (let i = 0; i < maxDataBlock; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) out.push(blk[i]!);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ecc of eccBlocks) out.push(ecc[i]!);
  }
  return new Uint8Array(out);
}

function formatBitsForMask(mask: number): number {
  // ECC Level L = 01 (2 bits) + mask (3 bits) = 5-bit data
  const data = (0b01 << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= 0b10100110111 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function versionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= 0b1111100100101 << (i - 12);
  }
  return (version << 12) | rem;
}

function applyMaskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penaltyScore(grid: Uint8Array, size: number): number {
  let score = 0;
  const at = (r: number, c: number) => grid[r * size + c]!;

  // Rule 1: runs of >= 5 same color
  for (let r = 0; r < size; r++) {
    let run = 1;
    for (let c = 1; c < size; c++) {
      if (at(r, c) === at(r, c - 1)) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }
  for (let c = 0; c < size; c++) {
    let run = 1;
    for (let r = 1; r < size; r++) {
      if (at(r, c) === at(r - 1, c)) {
        run++;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
    if (run >= 5) score += 3 + (run - 5);
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = at(r, c);
      if (v === at(r, c + 1) && v === at(r + 1, c) && v === at(r + 1, c + 1)) score += 3;
    }
  }

  // Rule 4: dark ratio balance
  let dark = 0;
  for (let i = 0; i < grid.length; i++) if (grid[i]) dark++;
  const pct = (dark * 100) / grid.length;
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

export interface QrMatrix {
  version: number;
  size: number;
  modules: Uint8Array;
}

export function encodeQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const version = pickVersion(bytes.length);
  const size = 17 + version * 4;
  const codewords = buildCodewords(bytes, version);

  const isFunc = new Uint8Array(size * size);
  const base = new Uint8Array(size * size);
  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    isFunc[r * size + c] = 1;
    base[r * size + c] = dark ? 1 : 0;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inside && (border || core));
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = ALIGNMENT_CENTERS[version]!;
  for (const cr of centers) {
    for (const cc of centers) {
      if ((cr === 6 && cc === 6) || (cr === 6 && cc === size - 7) || (cr === size - 7 && cc === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunc(cr + dr, cc + dc, dist !== 1);
        }
      }
    }
  }

  // Reserve format info strips + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, false);
  for (let i = 0; i < 7; i++) setFunc(size - 1 - i, 8, false);
  setFunc(size - 8, 8, true);

  // Version info for V >= 7
  if (version >= 7) {
    const vBits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data bits in upward/downward 2-column zig-zag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        const pos = r * size + c;
        if (isFunc[pos]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >>> 3]! >>> (7 - (bitIdx & 7))) & 1;
        }
        bitIdx++;
        base[pos] = bit;
      }
    }
    upward = !upward;
  }

  const writeFormat = (grid: Uint8Array, mask: number) => {
    const fmt = formatBitsForMask(mask);
    // Bit 0 is LSB, bit 14 is MSB
    const b = (k: number) => (fmt >>> k) & 1;
    // Around top-left finder
    for (let i = 0; i <= 5; i++) grid[8 * size + i] = b(14 - i);
    grid[8 * size + 7] = b(8);
    grid[8 * size + 8] = b(7);
    grid[7 * size + 8] = b(6);
    for (let i = 0; i <= 5; i++) grid[(5 - i) * size + 8] = b(5 - i);
    // Top-right & bottom-left
    for (let i = 0; i < 8; i++) grid[8 * size + (size - 1 - i)] = b(i);
    for (let i = 0; i < 7; i++) grid[(size - 1 - i) * size + 8] = b(14 - i);
  };

  let bestGrid: Uint8Array | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid = new Uint8Array(base);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const pos = r * size + c;
        if (!isFunc[pos] && applyMaskBit(mask, r, c)) {
          grid[pos] = grid[pos]! ^ 1;
        }
      }
    }
    writeFormat(grid, mask);
    const sc = penaltyScore(grid, size);
    if (sc < bestScore) {
      bestScore = sc;
      bestGrid = grid;
    }
  }

  return { version, size, modules: bestGrid! };
}

export function renderQrCodeSvg(text: string, quietZone = 3): string {
  const { size, modules } = encodeQrMatrix(text);
  const full = size + quietZone * 2;
  const rects: string[] = [];
  for (let r = 0; r < size; r++) {
    let c = 0;
    while (c < size) {
      if (!modules[r * size + c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < size && modules[r * size + c]) c++;
      rects.push(`M${start + quietZone},${r + quietZone}h${c - start}v1h-${c - start}z`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges">`
    + `<rect width="${full}" height="${full}" fill="#ffffff"/>`
    + `<path d="${rects.join("")}" fill="#111111"/></svg>`;
}

export function renderQrCodeSvgDataUrl(text: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderQrCodeSvg(text))}`;
}
