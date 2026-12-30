/**
 * WebGL2 12素材プロシージャルテクスチャレシピ（03-art-design.md 準拠）
 * - uAlbedoTex (RGBA8): RGB = 素材固有色斑, A = Cavity AO (0.25..1.0)
 * - uNormalTex (RGBA8): RG = 接空間法線 nx/ny, B = 局所Roughness乗数, A = MicroHeight
 */

export type CraftTexKind =
  | "snow"
  | "packedSnow"
  | "slush"
  | "wall"
  | "ice"
  | "wood"
  | "cardboard"
  | "tape"
  | "paper"
  | "bamboo"
  | "poly"
  | "knit"
  | "wool"
  | "steel"
  | "concrete"
  | "ground";

export interface CraftSampleResult {
  h: number;
  r: number;
  g: number;
  b: number;
  cavity: number;
  roughMap: number;
}

export function sampleCraftTexelCt(
  kind: CraftTexKind,
  x: number,
  y: number,
  size: number
): CraftSampleResult {
  const u = x / size;
  const v = y / size;
  const seedBase = kind.length * 29 + kind.charCodeAt(0) * 13;
  const n1 = tileNoiseCt(u * 8, v * 8, 8, seedBase + 17);
  const n2 = tileNoiseCt(u * 20, v * 20, 20, seedBase + 31);
  const n3 = tileHashCt(x, y, seedBase + 53);

  let h = 0.5;
  let bright = 1.0;
  let rMul = 1.0;
  let gMul = 1.0;
  let bMul = 1.0;
  let cavity = 1.0;
  let roughMap = 0.5; // 0.5 -> mix(0.55, 1.45, 0.5) = 1.0

  switch (kind) {
    case "snow": {
      h = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
      bright = 0.94 + h * 0.08;
      cavity = 0.78 + h * 0.22;
      roughMap = 0.45 + n2 * 0.25;
      break;
    }
    case "packedSnow": {
      const wave = Math.sin(v * Math.PI * 12 + n1 * 1.8) * 0.12;
      const tread = (Math.abs(((u * 6) % 1) - 0.5) < 0.18 && Math.abs(((v * 6) % 1) - 0.5) < 0.12) ? -0.18 : 0.0;
      h = 0.54 + wave + tread + n2 * 0.2;
      bright = 0.88 + h * 0.14 + tread * 0.18;
      cavity = tread < 0 ? 0.55 : 0.68 + n1 * 0.3;
      roughMap = tread < 0 ? 0.32 : 0.48 + n2 * 0.22;
      break;
    }
    case "slush": {
      const pool = n1 * 0.65 + n2 * 0.35;
      const isWater = pool > 0.52;
      h = isWater ? 0.32 + n3 * 0.03 : 0.55 + n2 * 0.32 + n3 * 0.12;
      bright = isWater ? 0.76 + n1 * 0.1 : 0.84 + h * 0.14;
      rMul = isWater ? 0.92 : 0.98;
      gMul = isWater ? 0.97 : 0.99;
      bMul = 1.03;
      cavity = isWater ? 0.65 : 0.48 + n2 * 0.5;
      roughMap = isWater ? 0.05 : 0.85;
      break;
    }
    case "wall": {
      const row = Math.floor(v * 4);
      const bx = (u * 2 + (row % 2) * 0.5) % 1;
      const by = (v * 4) % 1;
      const seam = bx < 0.04 || by < 0.08 ? -0.38 : 0;
      const trowel = Math.sin(v * Math.PI * 16 + n1 * 2.5) * 0.08;
      h = 0.55 + seam + trowel + n2 * 0.2;
      bright = 0.88 + h * 0.15 + seam * 0.2;
      cavity = seam < 0 ? 0.36 : 0.86 + n2 * 0.14;
      roughMap = seam < 0 ? 0.8 : 0.45 + n1 * 0.25;
      break;
    }
    case "ice": {
      const diag = Math.abs(Math.sin((u * 3 + v * 2 + n1 * 0.4) * Math.PI));
      const crack = diag < 0.05 ? -0.4 : 0;
      h = 0.5 + crack + (n2 > 0.6 ? 0.25 : -0.1) + n3 * 0.06;
      bright = crack < 0 ? 1.08 : 0.92 + n2 * 0.08;
      cavity = crack < 0 ? 0.68 : 0.95;
      roughMap = crack < 0 ? 0.72 : 0.25 + n3 * 0.15;
      break;
    }
    case "wood": {
      const grain = Math.sin((v * 18 + u * 2.2 + n1 * 1.5) * Math.PI) * 0.16;
      const seam = (v * 3) % 1 < 0.045 ? -0.46 : 0;
      const knotDist = Math.hypot((u - 0.62) * 1.6, (v - 0.38) * 2.6);
      const knot = knotDist < 0.14 ? -0.22 * (1 - knotDist / 0.14) : 0;
      h = 0.56 + grain + seam + knot + n2 * 0.08;
      bright = 0.82 + grain * 0.34 + seam * 0.42 + knot * 0.6 + n2 * 0.08;
      rMul = 1.03;
      gMul = 0.99;
      bMul = 0.93;
      cavity = seam < 0 ? 0.3 : knot < -0.05 ? 0.55 : 0.74 + (grain + 0.16) * 0.75;
      roughMap = seam < 0 ? 0.82 : 0.45 + n2 * 0.25;
      break;
    }
    case "cardboard": {
      const flute = Math.sin(u * Math.PI * 32) * 0.14;
      const crease = Math.abs(v - 0.5) < 0.025 ? -0.25 : 0;
      const speck = n3 > 0.94 ? -0.14 : 0;
      h = 0.54 + flute + crease + n1 * 0.12 + n2 * 0.08;
      bright = 0.88 + flute * 0.28 + crease * 0.35 + speck + n1 * 0.08;
      rMul = 1.03;
      gMul = 0.99;
      bMul = 0.94;
      cavity = crease < 0 ? 0.45 : 0.62 + (flute + 0.14) * 1.25;
      roughMap = 0.58 + n2 * 0.22;
      break;
    }
    case "tape": {
      const wx = Math.sin(u * Math.PI * 28) * 0.12;
      const wy = Math.sin(v * Math.PI * 28) * 0.12;
      const edge = u < 0.04 || u > 0.96 || v < 0.04 || v > 0.96 ? -0.22 : 0;
      h = 0.55 + (wx + wy) * 0.5 + edge + n3 * 0.05;
      bright = 0.92 + (wx + wy) * 0.15 + edge * 0.35;
      cavity = edge < 0 ? 0.5 : 0.68 + (wx + wy + 0.24) * 0.65;
      roughMap = 0.35 + n2 * 0.2;
      break;
    }
    case "paper": {
      const fiberA = Math.sin((u * 14 + v * 19 + n1 * 2.2) * Math.PI) * 0.06;
      const fiberB = Math.sin((u * 23 - v * 11 + n2 * 2.4) * Math.PI) * 0.05;
      h = 0.52 + fiberA + fiberB + n1 * 0.12 + n3 * 0.06;
      bright = 0.94 + n1 * 0.06 + (fiberA + fiberB) * 0.2;
      rMul = 1.01;
      gMul = 1.0;
      bMul = 0.97;
      cavity = 0.8 + n1 * 0.18;
      roughMap = 0.55 + n2 * 0.22;
      break;
    }
    case "bamboo": {
      const strand = Math.sin(u * Math.PI * 36 + n1 * 0.8) * 0.1;
      const node = Math.abs(v - 0.5) < 0.035 ? -0.34 : 0;
      h = 0.55 + strand + node + n2 * 0.08;
      bright = 0.88 + strand * 0.22 + node * 0.45;
      cavity = node < 0 ? 0.42 : 0.78 + (strand + 0.1) * 0.8;
      roughMap = node < 0 ? 0.72 : 0.42 + n2 * 0.15;
      break;
    }
    case "poly": {
      const partLine = Math.abs(u - 0.5) < 0.015 ? 0.14 : 0;
      const scratch = Math.abs(Math.sin((u * 5 + v * 9 + n1 * 0.3) * Math.PI)) < 0.03 ? -0.18 : 0;
      h = 0.5 + partLine + scratch + n2 * 0.04;
      bright = 0.96 + scratch * 0.2 + n1 * 0.04;
      cavity = scratch < 0 ? 0.75 : 0.95;
      roughMap = scratch < 0 ? 0.88 : 0.36 + n2 * 0.18;
      break;
    }
    case "knit": {
      // V字ケーブル編み目＋縦リブ
      const col = (u * 8) % 1;
      const vShift = Math.abs(col - 0.5) * 0.45;
      const rowWave = Math.sin((v * 10 + vShift) * Math.PI * 2);
      const rib = Math.cos(col * Math.PI * 2);
      const stitch = rowWave * 0.35 + rib * 0.42;
      h = 0.55 + stitch * 0.42 + n3 * 0.08;
      bright = 0.84 + stitch * 0.22 + n3 * 0.06;
      cavity = Math.max(0.28, Math.min(1.0, 0.62 + stitch * 0.52));
      roughMap = 0.56 + (1 - cavity) * 0.35;
      break;
    }
    case "wool": {
      const twill = Math.sin((u * 20 + v * 20) * Math.PI) * 0.14;
      const seamLine = Math.abs(u - 0.06) < 0.015 && (v * 16) % 1 < 0.5 ? -0.28 : 0;
      h = 0.52 + twill + seamLine + n2 * 0.14 + n3 * 0.12;
      bright = 0.88 + twill * 0.22 + seamLine * 0.4 + n2 * 0.08;
      cavity = seamLine < 0 ? 0.4 : 0.72 + n2 * 0.26;
      roughMap = 0.58 + n3 * 0.22;
      break;
    }
    case "steel": {
      const edgeWear = Math.min(u, 1 - u, v, 1 - v);
      const chipMask = edgeWear < 0.12 || n1 > 0.72 ? 1.0 : 0.0;
      const brush = Math.sin(u * Math.PI * 40 + n2 * 0.6) * 0.06;
      h = 0.55 - chipMask * 0.22 + brush + n3 * 0.05;
      bright = chipMask > 0.5 ? 1.18 + brush * 0.4 : 0.82 + n2 * 0.1;
      cavity = chipMask > 0.5 ? 0.88 : 0.56 + n1 * 0.35;
      roughMap = chipMask > 0.5 ? 0.18 : 0.68;
      break;
    }
    case "concrete": {
      const gx = (u * 3) % 1 < 0.03 ? -0.22 : 0;
      const gy = (v * 2) % 1 < 0.03 ? -0.22 : 0;
      h = 0.5 + gx + gy + n1 * 0.22 + n2 * 0.12;
      bright = 0.82 + n1 * 0.22 + gx * 0.35 + gy * 0.35;
      cavity = gx < 0 || gy < 0 ? 0.45 : 0.78 + n1 * 0.2;
      roughMap = 0.55 + n2 * 0.25;
      break;
    }
    case "ground": {
      const pebble = n2 > 0.78 ? 0.35 : 0;
      h = 0.45 + n1 * 0.25 + pebble + n3 * 0.16;
      bright = 0.7 + n1 * 0.28 + pebble * 0.25;
      cavity = 0.6 + n1 * 0.35;
      roughMap = pebble > 0 ? 0.35 : 0.65;
      break;
    }
  }

  return {
    h,
    r: clampByteCt(bright * rMul * 255),
    g: clampByteCt(bright * gMul * 255),
    b: clampByteCt(bright * bMul * 255),
    cavity: clampByteCt(cavity * 255),
    roughMap: clampByteCt(roughMap * 255),
  };
}

function clampByteCt(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function tileHashCt(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoiseCt(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = tileHashCt(x0, y0, seed);
  const b = tileHashCt(x1, y0, seed);
  const c = tileHashCt(x0, y1, seed);
  const d = tileHashCt(x1, y1, seed);
  return a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy;
}
