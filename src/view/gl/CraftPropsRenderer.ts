import { WORK_AREA_BOUNDS } from "../../model/SpacePacketEngine.js";
import { DrawMeshFn, GlStagePalette, MaterialSpec } from "./GlMaterials.js";
import { isSphereInFrustumMat4 } from "./Mat4.js";
import { ProceduralTextureSet } from "./ProceduralTextures.js";
import { BasicMeshLibrary } from "./SceneMeshes.js";

export type DrawDecalFn = (
  tx: number,
  ty: number,
  tz: number,
  sx: number,
  sz: number,
  alpha: number
) => void;

/**
 * 校庭の工作素材・学校備品（段ボール＆ガムテープ・ポリバケツ・木の看板・カラーコーン）と
 * 接地コンタクト AO デカールの描画モジュール
 */
export function drawSchoolCraftPropsCp(
  drawMesh: DrawMeshFn,
  drawDecal: DrawDecalFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  pal: GlStagePalette,
  teamSize: number,
  craftStep: number,
  useCull: boolean,
  frustum: Float32Array
): void {
  const box = meshes.box;
  const cyl = meshes.cylinder;
  const craft = meshes.craft;

  if (craftStep < 3) return;

  const vis = (x: number, y: number, z: number, r: number) =>
    !useCull || isSphereInFrustumMat4(frustum, x, y, z, r);

  const cardboardMat: MaterialSpec = {
    albedo: [0.635, 0.486, 0.325],
    roughness: 0.89,
    metalness: 0.0,
    sss: 0.0,
    sheen: 0.1,
    sheenTint: [0.76, 0.64, 0.48],
    cavityStrength: 0.75,
    normalScale: 0.52,
    tex: tex.cardboard,
    uvScale: 2.0,
    texWeight: 0.85,
  };
  const tapeMat: MaterialSpec = {
    albedo: [0.765, 0.725, 0.62],
    roughness: 0.64,
    metalness: 0.0,
    sss: 0.0,
    sheen: 0.04,
    cavityStrength: 0.7,
    normalScale: 0.38,
    tex: tex.tape,
    uvScale: 2.0,
    texWeight: 0.85,
  };
  const woodMat: MaterialSpec = {
    albedo: [0.565, 0.398, 0.252],
    roughness: 0.84,
    metalness: 0.0,
    sss: 0.0,
    sheen: 0.05,
    sheenTint: [0.78, 0.66, 0.52],
    cavityStrength: 0.82,
    normalScale: 0.64,
    tex: tex.wood,
    uvScale: 2.2,
    texWeight: 0.82,
  };
  const paperMat: MaterialSpec = {
    albedo: [0.935, 0.916, 0.872],
    roughness: 0.91,
    metalness: 0.0,
    sss: 0.18,
    sssTint: [0.98, 0.94, 0.86],
    sheen: 0.26,
    sheenTint: [0.96, 0.94, 0.9],
    cavityStrength: 0.55,
    normalScale: 0.36,
    tex: tex.paper,
    uvScale: 2.0,
    texWeight: 0.78,
  };
  const polyBlueMat: MaterialSpec = {
    albedo: [0.215, 0.485, 0.745],
    roughness: 0.32,
    metalness: 0.0,
    sss: 0.14,
    sssTint: [0.45, 0.72, 0.95],
    cavityStrength: 0.4,
    normalScale: 0.16,
    tex: tex.poly,
    uvScale: 2.0,
    texWeight: 0.38,
  };
  const coneRedMat: MaterialSpec = {
    albedo: [0.885, 0.275, 0.115],
    roughness: 0.3,
    metalness: 0.0,
    sss: 0.1,
    cavityStrength: 0.4,
    normalScale: 0.16,
    tex: tex.poly,
    uvScale: 2.0,
    texWeight: 0.35,
  };
  const coneBaseMat: MaterialSpec = {
    albedo: [0.16, 0.17, 0.19],
    roughness: 0.78,
    metalness: 0.0,
    sss: 0.0,
    cavityStrength: 0.5,
    normalScale: 0.35,
    tex: tex.ground,
    uvScale: 2.0,
    texWeight: 0.5,
  };
  const coneWhiteBandMat: MaterialSpec = {
    albedo: [0.95, 0.96, 0.98],
    roughness: 0.22,
    metalness: 0.0,
    sss: 0.0,
    cavityStrength: 0.2,
    normalScale: 0.1,
    tex: tex.poly,
    uvScale: 2.0,
    texWeight: 0.2,
  };
  const steelWireMat: MaterialSpec = {
    albedo: [0.665, 0.695, 0.735],
    roughness: 0.28,
    metalness: 0.85,
    sss: 0.0,
    cavityStrength: 0.6,
    normalScale: 0.25,
    tex: tex.steel,
    uvScale: 2.0,
    texWeight: 0.7,
  };

  // 1. 段ボール箱積み（空きスペース配置：4人版は中央通路脇、5人版は保管帯前方脇）
  const cardboardStacks: Array<[number, number, number, number]> = teamSize === 4
    ? [[466, 392, 0.22, 0.92], [255, 342, 0.24, 0.92]]
    : [[408, 346, 0.22, 0.92], [745, 342, -0.26, 0.92]];
  for (const [cx, cz, rot, sc] of cardboardStacks) {
    if (!vis(cx, 16, cz, 38)) continue;
    drawMesh(box, cx, 11 * sc, cz, 0, rot, 0, 34 * sc, 22 * sc, 26 * sc, cardboardMat, false, true);
    drawMesh(box, cx, 22.3 * sc, cz, 0, rot, 0, 34.4 * sc, 1.0 * sc, 5.5 * sc, tapeMat, false, false);
    drawMesh(box, cx, 22.2 * sc, cz, 0, rot, 0, 5.5 * sc, 1.0 * sc, 26.4 * sc, tapeMat, false, false);
    drawMesh(box, cx + 4 * sc, 29 * sc, cz - 2 * sc, 0, rot + 0.32, 0, 22 * sc, 14 * sc, 18 * sc, cardboardMat, false, true);
    drawMesh(box, cx + 4 * sc, 36.2 * sc, cz - 2 * sc, 0, rot + 0.32, 0, 22.4 * sc, 0.9 * sc, 4.2 * sc, tapeMat, false, false);
    if (craftStep >= 4) {
      drawDecal(cx, 0.22, cz, 44 * sc, 36 * sc, 0.34);
    }
  }

  // 2. 青い学校用ポリバケツ
  const buckets: Array<[number, number]> = teamSize === 4
    ? [[536, 396], [296, 344], [694, 336]]
    : [[592, 346], [296, 344], [694, 336]];
  for (const [bx, bz] of buckets) {
    if (!vis(bx, 11, bz, 22)) continue;
    drawMesh(craft.polyBucket, bx, 10.5, bz, 0, 0, 0, 19, 21, 19, polyBlueMat, false, true);
    drawMesh(cyl, bx, 19.5, bz + 8.5, 0, 0, Math.PI * 0.5, 1.1, 17, 1.1, steelWireMat, false, false);
    if (craftStep >= 4) {
      drawDecal(bx, 0.22, bz, 24, 24, 0.32);
    }
  }

  // 3. 木の看板（木箱越しに視認できる高め脚柱）
  const signs: Array<[number, number, number]> = [
    [378, 326, 0.16],
    [622, 326, -0.16],
  ];
  for (const [sx, sz, srot] of signs) {
    if (!vis(sx, 30, sz, 48)) continue;
    drawMesh(box, sx - 16 * Math.cos(srot), 28, sz + 16 * Math.sin(srot), 0, srot, 0, 4.5, 56, 4.5, woodMat, false, true);
    drawMesh(box, sx + 16 * Math.cos(srot), 28, sz - 16 * Math.sin(srot), 0, srot, 0, 4.5, 56, 4.5, woodMat, false, true);
    for (let row = 0; row < 3; row++) {
      drawMesh(box, sx, 36 + row * 8.2, sz, 0, srot, 0, 42, 7.6, 2.4, woodMat, false, true);
    }
    drawMesh(box, sx, 44, sz + 1.5, 0, srot, 0, 28, 17, 0.6, paperMat, false, false);
    drawMesh(box, sx, 52.5, sz + 1.9, 0, srot, 0, 10, 2.4, 0.7, tapeMat, false, false);
    drawMesh(box, sx, 57.5, sz, 0, srot, 0, 44, 2.6, 4.2, {
      albedo: pal.lit, roughness: 0.88, metalness: 0, sss: 0.28, sheen: 0.26, normalScale: 0.35, tex: tex.snow,
    }, false, false);
    if (craftStep >= 4) {
      drawDecal(sx, 0.22, sz, 46, 18, 0.3);
    }
  }

  // 4. 赤いカラーコーン（作業エリア境界・自軍城前脇）
  const cones: Array<[number, number]> = [
    [352, 338],
    [648, 338],
    [WORK_AREA_BOUNDS.left - 18, WORK_AREA_BOUNDS.bottom + 10],
    [WORK_AREA_BOUNDS.right + 18, WORK_AREA_BOUNDS.bottom + 10],
  ];
  for (const [kx, kz] of cones) {
    if (!vis(kx, 14, kz, 22)) continue;
    drawMesh(box, kx, 1.8, kz, 0, 0, 0, 20, 3.6, 20, coneBaseMat, false, true);
    drawMesh(craft.trafficCone, kx, 16, kz, 0, 0, 0, 15.5, 25, 15.5, coneRedMat, false, true);
    drawMesh(cyl, kx, 18.5, kz, 0, 0, 0, 9.8, 5.2, 9.8, coneWhiteBandMat, false, false);
    if (craftStep >= 4) {
      drawDecal(kx, 0.22, kz, 24, 24, 0.34);
    }
  }
}
