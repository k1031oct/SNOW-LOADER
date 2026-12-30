/**
 * WebGL2 プロシージャルアルベド＆法線マップ生成（外部画像ファイル不使用）
 * 素材ごとの微細質感（雪粒結晶・圧雪コテ筋・氷クラック・木目・コンクリート型枠・ウール織目）
 */

export interface TexturePair {
  albedo: WebGLTexture;
  normal: WebGLTexture;
}

export interface ProceduralTextureSet {
  snow: TexturePair;
  wall: TexturePair;
  ice: TexturePair;
  wood: TexturePair;
  concrete: TexturePair;
  fabric: TexturePair;
  ground: TexturePair;
}

export function createProceduralTextureSet(
  gl: WebGL2RenderingContext
): ProceduralTextureSet {
  return {
    snow: bakePair(gl, 128, "snow"),
    wall: bakePair(gl, 128, "wall"),
    ice: bakePair(gl, 128, "ice"),
    wood: bakePair(gl, 128, "wood"),
    concrete: bakePair(gl, 128, "concrete"),
    fabric: bakePair(gl, 64, "fabric"),
    ground: bakePair(gl, 128, "ground"),
  };
}

type TexKind = "snow" | "wall" | "ice" | "wood" | "concrete" | "fabric" | "ground";

function bakePair(gl: WebGL2RenderingContext, size: number, kind: TexKind): TexturePair {
  const height = new Float32Array(size * size);
  const albedoData = new Uint8Array(size * size * 4);
  const normalData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const n1 = tileNoiseTex(u * 8, v * 8, 8, kind.length * 17);
      const n2 = tileNoiseTex(u * 20, v * 20, 20, kind.length * 31 + 7);
      const n3 = tileHashTex(x, y, 53);

      let h = 0.5;
      let bright = 1.0;

      switch (kind) {
        case "snow":
          h = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
          bright = 0.94 + h * 0.08;
          break;
        case "wall": {
          // 圧雪ブロック継ぎ目＋横コテ筋
          const row = Math.floor(v * 4);
          const bx = (u * 2 + (row % 2) * 0.5) % 1;
          const by = (v * 4) % 1;
          const seam = bx < 0.04 || by < 0.08 ? -0.35 : 0;
          const trowel = Math.sin(v * Math.PI * 16 + n1 * 2.5) * 0.08;
          h = 0.55 + seam + trowel + n2 * 0.2;
          bright = 0.88 + h * 0.16 + seam * 0.2;
          break;
        }
        case "ice": {
          // 鋭い結晶ファセットと微細傷
          const diag = Math.abs(Math.sin((u * 3 + v * 2 + n1 * 0.4) * Math.PI));
          const crack = diag < 0.05 ? -0.4 : 0;
          h = 0.5 + crack + (n2 > 0.6 ? 0.25 : -0.1) + n3 * 0.06;
          bright = 0.9 + (crack < 0 ? 0.15 : n2 * 0.1);
          break;
        }
        case "wood": {
          // 縦木目＋板継目
          const grain = Math.sin((u * 24 + n1 * 1.4) * Math.PI) * 0.18;
          const seam = (u * 4) % 1 < 0.04 ? -0.45 : 0;
          h = 0.55 + grain + seam + n2 * 0.12;
          bright = 0.78 + grain * 0.45 + seam * 0.4 + n2 * 0.12;
          break;
        }
        case "concrete": {
          // 型枠パネルグリッド＋風化斑点
          const gx = (u * 3) % 1 < 0.03 ? -0.22 : 0;
          const gy = (v * 2) % 1 < 0.03 ? -0.22 : 0;
          h = 0.5 + gx + gy + n1 * 0.22 + n2 * 0.12;
          bright = 0.82 + n1 * 0.22 + gx * 0.35 + gy * 0.35;
          break;
        }
        case "fabric": {
          // 直交ウール織りパターン
          const wx = Math.sin(x * Math.PI * 0.5) * 0.22;
          const wy = Math.sin(y * Math.PI * 0.5) * 0.22;
          h = 0.5 + wx * wy + n3 * 0.1;
          bright = 0.86 + h * 0.2;
          break;
        }
        case "ground": {
          // 凍った土・小石・霜ムラ
          const pebble = n2 > 0.78 ? 0.35 : 0;
          h = 0.45 + n1 * 0.25 + pebble + n3 * 0.16;
          bright = 0.7 + n1 * 0.28 + pebble * 0.25;
          break;
        }
      }

      const idx = y * size + x;
      height[idx] = h;
      const b = Math.max(0, Math.min(255, Math.round(bright * 255)));
      albedoData[idx * 4] = b;
      albedoData[idx * 4 + 1] = b;
      albedoData[idx * 4 + 2] = b;
      albedoData[idx * 4 + 3] = 255;
    }
  }

  // ハイトマップから接空間法線マップを生成（周期境界ラップ）
  const strength = kind === "ice" ? 1.8 : kind === "wood" ? 2.4 : kind === "wall" ? 2.6 : 1.7;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const p = (y * size + x) * 4;
      normalData[p] = Math.round((nx * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalData[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normalData[p + 3] = 255;
    }
  }

  return {
    albedo: uploadRgbaTex(gl, size, albedoData),
    normal: uploadRgbaTex(gl, size, normalData),
  };
}

function uploadRgbaTex(
  gl: WebGL2RenderingContext,
  size: number,
  data: Uint8Array
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error("WebGL2 テクスチャ作成に失敗しました。");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    size,
    size,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    data
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}

function tileHashTex(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileNoiseTex(x: number, y: number, period: number, seed: number): number {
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

  const a = tileHashTex(x0, y0, seed);
  const b = tileHashTex(x1, y0, seed);
  const c = tileHashTex(x0, y1, seed);
  const d = tileHashTex(x1, y1, seed);
  return a + (b - a) * ux + (c - a + (a - b - c + d) * ux) * uy;
}
