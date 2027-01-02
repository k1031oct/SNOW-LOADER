import { SnowballPhase, SnowQualityKind, StorageMoistureState } from "../../model/types.js";
import { ProceduralTextureSet, TexturePair } from "./ProceduralTextures.js";
import { GlMesh } from "./SceneMeshes.js";

/** ステージ雪質別のパレット＆空気遠視・ライティング値（体積光正本値 WET>STANDARD>POWDER 厳守） */
export interface GlStagePalette {
  skyTop: [number, number, number];
  skyLow: [number, number, number];
  cloud: [number, number, number];
  cloudAmount: number;
  lit: [number, number, number];
  shade: [number, number, number];
  wall: [number, number, number];
  wallShade: [number, number, number];
  tree: [number, number, number];
  sunDir: [number, number, number];
  sunColor: [number, number, number];
  sunIntensity: number;
  rimDir: [number, number, number];
  rimColor: [number, number, number];
  rimIntensity: number;
  hemiSky: [number, number, number];
  hemiGround: [number, number, number];
  hemiIntensity: number;
  hazeColor: [number, number, number];
  fogDensity: number;
  contrastCompMax: number;
  shaftColor: [number, number, number];
  shaftOpacity: number;
  shaftCount: number;
}

export const GL_STAGE_PALETTES: Record<SnowQualityKind, GlStagePalette> = {
  STANDARD: {
    skyTop: [0.439, 0.525, 0.627],
    skyLow: [0.808, 0.847, 0.886],
    cloud: [0.886, 0.906, 0.929],
    cloudAmount: 0.75,
    lit: [0.98, 0.984, 0.992],
    shade: [0.588, 0.671, 0.796],
    wall: [0.702, 0.675, 0.627],
    wallShade: [0.522, 0.498, 0.471],
    tree: [0.29, 0.259, 0.239],
    sunDir: [-0.48, 0.72, 0.5],
    sunColor: [1.0, 0.99, 0.97],
    sunIntensity: 1.55,
    rimDir: [0.25, 0.42, -0.87],
    rimColor: [0.72, 0.85, 1.0],
    rimIntensity: 0.52,
    hemiSky: [0.62, 0.702, 0.8],
    hemiGround: [0.714, 0.745, 0.78],
    hemiIntensity: 0.85,
    hazeColor: [0.737, 0.792, 0.855],
    fogDensity: 0.00145,
    contrastCompMax: 0.58,
    shaftColor: [0.863, 0.91, 0.961], // #dce8f5
    shaftOpacity: 0.095,
    shaftCount: 3,
  },
  POWDER: {
    skyTop: [0.227, 0.298, 0.408],
    skyLow: [0.549, 0.62, 0.714],
    cloud: [0.502, 0.569, 0.667],
    cloudAmount: 0.85,
    lit: [0.886, 0.925, 0.98],
    shade: [0.439, 0.549, 0.722],
    wall: [0.498, 0.518, 0.549],
    wallShade: [0.337, 0.361, 0.408],
    tree: [0.208, 0.216, 0.251],
    sunDir: [-0.62, 0.54, 0.57],
    sunColor: [0.86, 0.93, 1.0],
    sunIntensity: 1.25,
    rimDir: [0.22, 0.38, -0.9],
    rimColor: [0.65, 0.81, 1.0],
    rimIntensity: 0.62,
    hemiSky: [0.424, 0.518, 0.659],
    hemiGround: [0.502, 0.565, 0.643],
    hemiIntensity: 0.78,
    hazeColor: [0.518, 0.588, 0.69],
    fogDensity: 0.00235,
    contrastCompMax: 0.66,
    shaftColor: [0.659, 0.761, 0.878], // #a8c2e0
    shaftOpacity: 0.045,
    shaftCount: 2,
  },
  WET: {
    skyTop: [0.329, 0.573, 0.8],
    skyLow: [0.808, 0.894, 0.949],
    cloud: [0.98, 0.984, 0.988],
    cloudAmount: 0.6,
    lit: [1.0, 0.988, 0.961],
    shade: [0.612, 0.698, 0.808],
    wall: [0.804, 0.765, 0.694],
    wallShade: [0.592, 0.553, 0.502],
    tree: [0.329, 0.282, 0.251],
    sunDir: [-0.38, 0.8, 0.46],
    sunColor: [1.0, 0.96, 0.88],
    sunIntensity: 1.9,
    rimDir: [0.28, 0.46, -0.84],
    rimColor: [0.78, 0.89, 1.0],
    rimIntensity: 0.42,
    hemiSky: [0.643, 0.784, 0.91],
    hemiGround: [0.784, 0.776, 0.745],
    hemiIntensity: 0.75,
    hazeColor: [0.769, 0.847, 0.91],
    fogDensity: 0.00125,
    contrastCompMax: 0.48,
    shaftColor: [1.0, 0.965, 0.878], // #fff6e0
    shaftOpacity: 0.15,
    shaftCount: 3,
  },
};

export interface MaterialSpec {
  albedo: [number, number, number];
  roughness: number;
  metalness: number;
  sss: number;
  sssTint?: [number, number, number];
  sheen?: number;
  sheenTint?: [number, number, number];
  cavityStrength?: number;
  normalScale: number;
  tex: TexturePair;
  uvScale?: number;
  texWeight?: number;
  alpha?: number;
  emissive?: number;
  emissiveColor?: [number, number, number];
  /** SSR反射率 (0.0=非反射早期スキップ, 氷=0.58..0.86, 溶け水=0.82..0.94) */
  reflectivity?: number;
  /** 1.0=溶け水波紋法線あり */
  waterRipple?: number;
  /** 1.0=氷 Fresnel 補助強化 */
  iceFlag?: number;
}

export type DrawMeshFn = (
  mesh: GlMesh,
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  sx: number,
  sy: number,
  sz: number,
  mat: MaterialSpec,
  isViewmodel?: boolean,
  castShadow?: boolean
) => void;

export function phaseToMaterialGl(
  phase: SnowballPhase,
  pal: GlStagePalette,
  tex: ProceduralTextureSet
): MaterialSpec {
  switch (phase) {
    case "ICE":
      return {
        albedo: [0.54, 0.825, 0.96],
        roughness: 0.08,
        metalness: 0.0,
        sss: 0.58,
        sssTint: [0.58, 0.9, 1.0],
        sheen: 0.0,
        cavityStrength: 0.45,
        normalScale: 0.2,
        tex: tex.ice,
        uvScale: 2.5,
        texWeight: 0.55,
        emissive: 0.06,
        emissiveColor: [0.35, 0.78, 0.98],
        reflectivity: 0.82,
        iceFlag: 1.0,
      };
    case "HEAVY":
      return {
        albedo: [0.735, 0.796, 0.855],
        roughness: 0.14,
        metalness: 0.0,
        sss: 0.2,
        sssTint: [0.75, 0.86, 0.94],
        sheen: 0.04,
        cavityStrength: 0.65,
        normalScale: 0.42,
        tex: tex.slush,
        uvScale: 2.2,
        texWeight: 0.74,
        reflectivity: 0.42,
        waterRipple: 0.5,
      };
    case "OPTIMAL":
      return {
        albedo: [0.855, 0.896, 0.948],
        roughness: 0.58,
        metalness: 0.0,
        sss: 0.24,
        sssTint: [0.8, 0.9, 0.98],
        sheen: 0.12,
        sheenTint: [0.88, 0.93, 0.99],
        cavityStrength: 0.55,
        normalScale: 0.46,
        tex: tex.packedSnow,
        uvScale: 2.4,
        texWeight: 0.68,
      };
    case "LIGHT":
    case "CRUMBLE":
      return {
        albedo: pal.lit,
        roughness: 0.88,
        metalness: 0.0,
        sss: 0.3,
        sssTint: [0.84, 0.93, 1.0],
        sheen: 0.28,
        sheenTint: [0.92, 0.96, 1.0],
        cavityStrength: 0.35,
        normalScale: 0.38,
        tex: tex.snow,
        uvScale: 2.5,
        texWeight: 0.58,
      };
  }
}

export function moistureToMaterialGl(
  state: StorageMoistureState,
  pal: GlStagePalette,
  tex: ProceduralTextureSet
): MaterialSpec {
  switch (state) {
    case "FROZEN_ICE":
      return {
        albedo: [0.54, 0.825, 0.96],
        roughness: 0.07,
        metalness: 0.0,
        sss: 0.58,
        sssTint: [0.58, 0.9, 1.0],
        sheen: 0.0,
        cavityStrength: 0.45,
        normalScale: 0.18,
        tex: tex.ice,
        uvScale: 2.5,
        texWeight: 0.55,
        emissive: 0.08,
        emissiveColor: [0.3, 0.75, 0.98],
        reflectivity: 0.84,
        iceFlag: 1.0,
      };
    case "MELTED":
      return {
        albedo: [0.64, 0.74, 0.84],
        roughness: 0.05,
        metalness: 0.0,
        sss: 0.2,
        sssTint: [0.75, 0.86, 0.94],
        sheen: 0.0,
        cavityStrength: 0.55,
        normalScale: 0.26,
        tex: tex.slush,
        uvScale: 3.0,
        texWeight: 0.65,
        reflectivity: 0.88,
        waterRipple: 1.0,
      };
    case "DRY_POWDER":
      return {
        albedo: [0.935, 0.96, 0.992],
        roughness: 0.88,
        metalness: 0.0,
        sss: 0.3,
        sssTint: [0.84, 0.93, 1.0],
        sheen: 0.28,
        sheenTint: [0.92, 0.96, 1.0],
        cavityStrength: 0.35,
        normalScale: 0.38,
        tex: tex.snow,
        uvScale: 3.0,
        texWeight: 0.62,
      };
    case "PACKABLE":
      return {
        albedo: pal.lit,
        roughness: 0.58,
        metalness: 0.0,
        sss: 0.24,
        sssTint: [0.8, 0.9, 0.98],
        sheen: 0.12,
        sheenTint: [0.88, 0.93, 0.99],
        cavityStrength: 0.55,
        normalScale: 0.46,
        tex: tex.packedSnow,
        uvScale: 3.0,
        texWeight: 0.68,
      };
  }
}

export function hexToRgbGl(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return [0.9, 0.92, 0.95];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}
