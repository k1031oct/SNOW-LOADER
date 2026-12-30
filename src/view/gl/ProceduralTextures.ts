import { CraftTexKind, sampleCraftTexelCt } from "./CraftTextureRecipes.js";

/**
 * WebGL2 12素材プロシージャル RGBA 2枚パック生成（外部画像ファイル不使用）
 * - albedo: RGB = 素材色斑, A = Cavity AO
 * - normal: RG = 法線 xy, B = 局所Roughness乗数, A = MicroHeight
 */
export interface TexturePair {
  albedo: WebGLTexture;
  normal: WebGLTexture;
}

export interface ProceduralTextureSet {
  snow: TexturePair;
  packedSnow: TexturePair;
  slush: TexturePair;
  wall: TexturePair;
  ice: TexturePair;
  wood: TexturePair;
  cardboard: TexturePair;
  tape: TexturePair;
  paper: TexturePair;
  bamboo: TexturePair;
  poly: TexturePair;
  knit: TexturePair;
  wool: TexturePair;
  steel: TexturePair;
  concrete: TexturePair;
  ground: TexturePair;
}

export function createProceduralTextureSet(
  gl: WebGL2RenderingContext
): ProceduralTextureSet {
  const anisoExt = gl.getExtension("EXT_texture_filter_anisotropic") as
    | { MAX_TEXTURE_MAX_ANISOTROPY_EXT: number; TEXTURE_MAX_ANISOTROPY_EXT: number }
    | null;
  const maxAniso = anisoExt
    ? Math.min(8, Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1)
    : 1;

  return {
    snow: bakePairPt(gl, 128, "snow", anisoExt, maxAniso),
    packedSnow: bakePairPt(gl, 128, "packedSnow", anisoExt, maxAniso),
    slush: bakePairPt(gl, 128, "slush", anisoExt, maxAniso),
    wall: bakePairPt(gl, 128, "wall", anisoExt, maxAniso),
    ice: bakePairPt(gl, 128, "ice", anisoExt, maxAniso),
    wood: bakePairPt(gl, 128, "wood", anisoExt, maxAniso),
    cardboard: bakePairPt(gl, 128, "cardboard", anisoExt, maxAniso),
    tape: bakePairPt(gl, 128, "tape", anisoExt, maxAniso),
    paper: bakePairPt(gl, 128, "paper", anisoExt, maxAniso),
    bamboo: bakePairPt(gl, 128, "bamboo", anisoExt, maxAniso),
    poly: bakePairPt(gl, 128, "poly", anisoExt, maxAniso),
    knit: bakePairPt(gl, 128, "knit", anisoExt, maxAniso),
    wool: bakePairPt(gl, 128, "wool", anisoExt, maxAniso),
    steel: bakePairPt(gl, 128, "steel", anisoExt, maxAniso),
    concrete: bakePairPt(gl, 128, "concrete", anisoExt, maxAniso),
    ground: bakePairPt(gl, 128, "ground", anisoExt, maxAniso),
  };
}

function bakePairPt(
  gl: WebGL2RenderingContext,
  size: number,
  kind: CraftTexKind,
  anisoExt: { TEXTURE_MAX_ANISOTROPY_EXT: number } | null,
  maxAniso: number
): TexturePair {
  const height = new Float32Array(size * size);
  const roughBuf = new Uint8Array(size * size);
  const albedoData = new Uint8Array(size * size * 4);
  const normalData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const s = sampleCraftTexelCt(kind, x, y, size);
      const idx = y * size + x;
      height[idx] = s.h;
      roughBuf[idx] = s.roughMap;
      const p = idx * 4;
      albedoData[p] = s.r;
      albedoData[p + 1] = s.g;
      albedoData[p + 2] = s.b;
      albedoData[p + 3] = s.cavity;
    }
  }

  const strength =
    kind === "knit"
      ? 2.8
      : kind === "wall" || kind === "wood" || kind === "cardboard"
        ? 2.4
        : kind === "ice" || kind === "steel"
          ? 1.9
          : 1.7;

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
      const idx = y * size + x;
      const p = idx * 4;
      normalData[p] = Math.round((nx * 0.5 + 0.5) * 255);
      normalData[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normalData[p + 2] = roughBuf[idx];
      normalData[p + 3] = Math.max(0, Math.min(255, Math.round(height[idx] * 255)));
    }
  }

  return {
    albedo: uploadRgbaTexPt(gl, size, albedoData, anisoExt, maxAniso),
    normal: uploadRgbaTexPt(gl, size, normalData, anisoExt, maxAniso),
  };
}

function uploadRgbaTexPt(
  gl: WebGL2RenderingContext,
  size: number,
  data: Uint8Array,
  anisoExt: { TEXTURE_MAX_ANISOTROPY_EXT: number } | null,
  maxAniso: number
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error("WebGL2 テクスチャ作成に失敗しました。");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  if (anisoExt && maxAniso > 1) {
    gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, maxAniso);
  }
  gl.generateMipmap(gl.TEXTURE_2D);
  return tex;
}
