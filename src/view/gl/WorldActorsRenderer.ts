import { CombatUnit, GameUiState } from "../../model/types.js";
import { DrawDecalFn } from "./CraftPropsRenderer.js";
import {
  DrawMeshFn,
  GlStagePalette,
  hexToRgbGl,
  MaterialSpec,
  phaseToMaterialGl,
} from "./GlMaterials.js";
import { isSphereInFrustumMat4 } from "./Mat4.js";
import { ProceduralTextureSet } from "./ProceduralTextures.js";
import { BasicMeshLibrary } from "./SceneMeshes.js";

/**
 * 近距離 3D クラスメイト（衣装造形＋顔スタイライズ維持）・握り雪玉・3Dエフェクト・
 * 一人称手と腕の工作素材ビューモデル（毛糸手袋・ウール袖・スコップ・竹骨和紙うちわ）の描画群
 */
export function drawCharactersGl(
  drawMesh: DrawMeshFn,
  drawDecal: DrawDecalFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  clock: number,
  craftStep: number,
  useCull: boolean,
  useLod: boolean,
  frustum: Float32Array,
  camPos: [number, number, number]
): void {
  for (const unit of state.enemies) {
    if (useCull && !isSphereInFrustumMat4(frustum, unit.x, 26, unit.y, 40)) continue;
    const dist = Math.hypot(unit.x - camPos[0], unit.y - camPos[2]);
    const lowDetail = useLod && dist > 320;
    drawCharacterModelGl(drawMesh, drawDecal, meshes, tex, unit, true, pal, clock, craftStep, lowDetail);
  }
  for (const unit of state.allies) {
    if (useCull && !isSphereInFrustumMat4(frustum, unit.x, 26, unit.y, 40)) continue;
    const dist = Math.hypot(unit.x - camPos[0], unit.y - camPos[2]);
    const lowDetail = useLod && dist > 320;
    drawCharacterModelGl(drawMesh, drawDecal, meshes, tex, unit, false, pal, clock, craftStep, lowDetail);
  }
}

function drawCharacterModelGl(
  drawMesh: DrawMeshFn,
  drawDecal: DrawDecalFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  unit: CombatUnit,
  isEnemy: boolean,
  pal: GlStagePalette,
  clock: number,
  craftStep: number,
  lowDetail: boolean
): void {
  const box = meshes.box;
  const sphere = meshes.sphere;
  const cyl = meshes.cylinder;

  const isDown = unit.downSec > 0;
  const isStun = unit.stunSec > 0;
  const working = unit.role !== "THROWER" && unit.workProgress > 0.02 && !isDown;
  const breath = isDown ? 0 : Math.sin(clock * 2.4 + unit.slotOrder) * 0.8;
  const walkSwing = isDown ? 0 : Math.sin(clock * 8.0 + unit.slotOrder) * (Math.abs(unit.vx) > 2 ? 0.45 : 0.08);
  const workSwing = working ? Math.sin(clock * 15.0) * 0.55 : 0;
  const facing = isEnemy ? 0 : Math.PI;
  const flash = isStun ? 0.45 : 0.0;

  const useCraft = craftStep >= 3;
  const woolTex = useCraft ? tex.wool : tex.wool;
  const knitTex = useCraft ? tex.knit : tex.wool;

  const fabricCoat: MaterialSpec = {
    albedo: isEnemy ? [0.272, 0.26, 0.285] : [0.155, 0.208, 0.292],
    roughness: 0.92,
    metalness: 0,
    sss: 0,
    sheen: useCraft ? 0.42 : 0,
    sheenTint: [0.52, 0.58, 0.68],
    cavityStrength: 0.62,
    normalScale: 0.5,
    tex: woolTex,
    uvScale: 3.5,
    texWeight: 0.8,
    emissive: flash,
    emissiveColor: [1, 1, 1],
  };
  const fabricHat: MaterialSpec = {
    albedo: isEnemy ? [0.135, 0.42, 0.615] : [0.805, 0.295, 0.16],
    roughness: 0.94,
    metalness: 0,
    sss: 0,
    sheen: useCraft ? 0.68 : 0,
    sheenTint: isEnemy ? [0.45, 0.72, 0.9] : [0.95, 0.65, 0.52],
    cavityStrength: 0.88,
    normalScale: 0.68,
    tex: knitTex,
    uvScale: 3.0,
    texWeight: 0.86,
    emissive: flash,
    emissiveColor: [1, 1, 1],
  };
  const fabricScarf: MaterialSpec = {
    albedo: isEnemy ? [0.42, 0.361, 0.647] : [0.851, 0.573, 0.22],
    roughness: 0.94,
    metalness: 0,
    sss: 0,
    sheen: useCraft ? 0.6 : 0,
    sheenTint: [0.95, 0.85, 0.68],
    cavityStrength: 0.85,
    normalScale: 0.62,
    tex: knitTex,
    uvScale: 2.5,
    texWeight: 0.85,
  };
  // 人物の顔は学園スタイライズを維持（写実テクスチャは狙わない）
  const skinMat: MaterialSpec = {
    albedo: [0.922, 0.816, 0.745],
    roughness: 0.78,
    metalness: 0,
    sss: 0.14,
    sssTint: [1.0, 0.65, 0.56],
    normalScale: 0.1,
    tex: tex.snow,
    texWeight: 0.08,
  };
  const pantsMat: MaterialSpec = {
    albedo: isEnemy ? [0.157, 0.165, 0.188] : [0.114, 0.149, 0.2],
    roughness: 0.9,
    metalness: 0,
    sss: 0,
    sheen: useCraft ? 0.22 : 0,
    normalScale: 0.4,
    tex: woolTex,
  };

  const baseX = unit.x;
  const baseZ = unit.y;
  const baseY = unit.elevation + (isDown ? 7.5 : breath);
  const bodyRoll = isDown ? Math.PI * 0.45 : 0;
  const bodyPitch = isStun ? -0.35 : working ? 0.18 : 0;

  if (craftStep >= 4) {
    drawDecal(baseX, unit.elevation + 0.22, baseZ, 26, 22, 0.34);
  } else {
    drawMesh(cyl, baseX, unit.elevation + 0.25, baseZ, 0, 0, 0, 22, 0.4, 20, {
      albedo: [0.1, 0.15, 0.22], roughness: 0.95, metalness: 0, sss: 0, normalScale: 0, tex: tex.ground, texWeight: 0,
    });
  }

  // 脚・ゴム長靴
  drawMesh(cyl, baseX - 4.5, baseY + 8, baseZ, walkSwing, facing, bodyRoll, 5.8, 16, 5.8, pantsMat, false, true);
  drawMesh(cyl, baseX + 4.5, baseY + 8, baseZ, -walkSwing, facing, bodyRoll, 5.8, 16, 5.8, pantsMat, false, true);
  const bootMat: MaterialSpec = {
    albedo: isEnemy ? [0.12, 0.13, 0.15] : [0.35, 0.24, 0.17],
    roughness: useCraft ? 0.34 : 0.9,
    metalness: 0,
    sss: 0,
    normalScale: 0.18,
    tex: useCraft ? tex.poly : tex.wool,
    texWeight: 0.35,
  };
  drawMesh(box, baseX - 4.5, baseY + 2.2, baseZ + (isEnemy ? 1.5 : -1.5), 0, facing, bodyRoll, 6.2, 4.4, 8.5, bootMat);
  drawMesh(box, baseX + 4.5, baseY + 2.2, baseZ + (isEnemy ? 1.5 : -1.5), 0, facing, bodyRoll, 6.2, 4.4, 8.5, bootMat);

  // 冬コート胴体（肩・裾・前立て・トグルボタン）
  drawMesh(box, baseX, baseY + 24, baseZ, bodyPitch, facing, bodyRoll, 17, 17, 11.5, fabricCoat, false, true);
  drawMesh(box, baseX, baseY + 15.5, baseZ, bodyPitch, facing, bodyRoll, 19.5, 5, 13, fabricCoat, false, true);
  drawMesh(box, baseX, baseY + 23.5, baseZ + (isEnemy ? 6.0 : -6.0), bodyPitch, facing, bodyRoll, 3.2, 16, 1.2, {
    ...fabricCoat, albedo: isEnemy ? [0.19, 0.18, 0.21] : [0.11, 0.15, 0.22],
  });
  if (useCraft && !lowDetail) {
    const toggleMat: MaterialSpec = {
      albedo: [0.56, 0.38, 0.22], roughness: 0.82, metalness: 0, sss: 0, normalScale: 0.5, tex: tex.wood,
    };
    const btnZ = baseZ + (isEnemy ? 6.8 : -6.8);
    for (let b = 0; b < 3; b++) {
      drawMesh(cyl, baseX, baseY + 19 + b * 4.5, btnZ, 0, facing, Math.PI * 0.5, 1.1, 3.2, 1.1, toggleMat);
    }
  }

  // マフラー（首リング＋垂れ尾）
  drawMesh(cyl, baseX, baseY + 33, baseZ, 0, facing, bodyRoll, 12.2, 4.2, 12.2, fabricScarf);
  drawMesh(
    box, baseX + 3.5, baseY + 26, baseZ + (isEnemy ? 6.5 : -6.5),
    0, facing, Math.sin(clock * 4 + unit.slotOrder) * 0.2,
    3.5, isEnemy ? 6.5 : 10.5, 2.2, fabricScarf
  );

  // 頭部・簡略目・毛糸帽（折り返しリブ付き）・ポンポン
  drawMesh(sphere, baseX, baseY + 40, baseZ, bodyPitch, facing, bodyRoll, 12.8, 12.2, 12.4, skinMat, false, true);
  const eyeZ = baseZ + (isEnemy ? 5.8 : -5.8);
  const eyeMat: MaterialSpec = {
    albedo: [0.11, 0.13, 0.16], roughness: 0.4, metalness: 0, sss: 0, normalScale: 0, tex: tex.concrete, texWeight: 0,
  };
  drawMesh(box, baseX - 2.6, baseY + 39.8, eyeZ, 0, facing, 0, 1.5, 2.0, 1.0, eyeMat);
  drawMesh(box, baseX + 2.6, baseY + 39.8, eyeZ, 0, facing, 0, 1.5, 2.0, 1.0, eyeMat);

  drawMesh(sphere, baseX, baseY + 44.5, baseZ, 0, facing, bodyRoll, 13.8, 8.6, 13.4, fabricHat, false, true);
  if (useCraft && !lowDetail) {
    drawMesh(cyl, baseX, baseY + 42.6, baseZ, 0, facing, bodyRoll, 14.3, 2.8, 13.9, {
      ...fabricHat, albedo: isEnemy ? [0.1, 0.34, 0.52] : [0.68, 0.22, 0.12],
    });
  }
  drawMesh(sphere, baseX, baseY + 49.5, baseZ, 0, facing, bodyRoll, 4.0, 4.0, 4.0, {
    ...fabricHat, albedo: isEnemy ? [0.78, 0.82, 0.86] : [0.96, 0.96, 0.98],
  });

  // 両腕と毛糸手袋＋役割別小道具
  const armFwd = isEnemy ? 1 : -1;
  drawMesh(cyl, baseX - 11.5, baseY + 25, baseZ + armFwd * 2, -walkSwing, facing, 0.15, 5, 13, 5, fabricCoat);
  drawMesh(cyl, baseX + 11.5, baseY + 25, baseZ + armFwd * 3, walkSwing + workSwing, facing, -0.15, 5, 13, 5, fabricCoat);

  if (isDown) return;
  const ballMesh = craftStep >= 1 ? meshes.craft.gripBall : sphere;
  if (unit.role === "THROWER" && unit.ammoQueue.length > 0) {
    drawMesh(ballMesh, baseX + 12, baseY + 28, baseZ + armFwd * 9, 0, 0, 0, 6.8, 6.8, 6.8, phaseToMaterialGl(unit.ammoQueue[0].phase, pal, tex));
  } else if (unit.role === "MAKER") {
    drawMesh(ballMesh, baseX, baseY + 24, baseZ + armFwd * 9.5, 0, clock * 2, 0, 7.2, 7.2, 7.2, {
      albedo: pal.lit, roughness: 0.72, metalness: 0, sss: 0.28, sheen: craftStep >= 1 ? 0.2 : 0, normalScale: 0.35, tex: tex.snow,
    });
  } else if (unit.role === "WALL_BUILDER") {
    drawMesh(box, baseX + 13, baseY + 24, baseZ + armFwd * 10, workSwing, facing, 0, 5.5, 8.0, 1.5, {
      albedo: [0.665, 0.695, 0.735], roughness: 0.32, metalness: 0.8, sss: 0, normalScale: 0.26, tex: useCraft ? tex.steel : tex.concrete,
    });
  } else if (unit.role === "WALL_REINFORCER") {
    drawMesh(useCraft ? meshes.craft.polyBucket : cyl, baseX + 13, baseY + 23, baseZ + armFwd * 9.5, workSwing * 0.6, facing, 0, 7.5, 9.0, 7.5, {
      albedo: [0.215, 0.485, 0.745], roughness: 0.32, metalness: 0.0, sss: 0.14, normalScale: 0.16, tex: useCraft ? tex.poly : tex.ice,
    });
  }
}

export function drawProjectilesAndFxGl(
  drawMesh: DrawMeshFn,
  drawDecal: DrawDecalFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  craftStep: number,
  useCull: boolean,
  frustum: Float32Array
): void {
  const sphere = meshes.sphere;
  const ballMesh = craftStep >= 1 ? meshes.craft.gripBall : sphere;

  for (const p of state.projectiles) {
    const r = (p.kind === "PASS_TO_THROWER" ? 4.8 : 6.6) * p.spec.sizeScale;
    const py = Math.max(3, p.z * 0.65 + 14);
    if (useCull && !isSphereInFrustumMat4(frustum, p.x, py, p.y, r * 2)) continue;
    drawMesh(ballMesh, p.x, py, p.y, 0, 0, 0, r * 2, r * 2, r * 2, phaseToMaterialGl(p.spec.phase, pal, tex), false, true);
    if (craftStep >= 4) {
      drawDecal(p.x, 0.22, p.y, r * 2.4, r * 2.4, 0.26);
    } else {
      drawMesh(meshes.cylinder, p.x, 0.3, p.y, 0, 0, 0, r * 1.8, 0.3, r * 1.8, {
        albedo: [0.1, 0.16, 0.24], roughness: 0.95, metalness: 0, sss: 0, normalScale: 0, tex: tex.ground, texWeight: 0,
      });
    }
  }

  for (const fx of state.effects) {
    const life = fx.ageSec / Math.max(0.05, fx.maxAgeSec);
    if (life >= 1) continue;
    const isWorkFx = fx.kind === "RUB_HEAT" || fx.kind === "FAN_COOL" || fx.kind === "PASS_SPARK";
    const fxY = isWorkFx ? 29 + fx.ageSec * 22 : 18 + fx.ageSec * 16;
    if (useCull && !isSphereInFrustumMat4(frustum, fx.x, fxY, fx.y, 12)) continue;
    const col = hexToRgbGl(fx.color);
    const s = isWorkFx ? 1.8 + (1 - life) * 2.2 : 3.2 + (1 - life) * 4.5;
    drawMesh(sphere, fx.x, fxY, fx.y, 0, 0, 0, s, s, s, {
      albedo: col, roughness: 0.85, metalness: 0, sss: 0.2, normalScale: 0, tex: tex.snow, emissive: 0.35 * (1 - life), emissiveColor: col,
    });
  }
}

/**
 * L4: 一人称手と腕の工作素材ビューモデル（毛糸手袋＋ウール袖＋塗装剥がれスコップ＋竹骨画用紙小判型うちわ）
 */
export function drawFirstPersonViewmodelGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  clock: number,
  craftStep: number
): void {
  const box = meshes.box;
  const sphere = meshes.sphere;
  const cyl = meshes.cylinder;
  const p = state.player;
  const moving = Math.hypot(p.moveForward, p.moveRight) > 0.05;
  const bobX = moving ? Math.sin(p.bobPhase) * 0.015 : 0;
  const bobY = moving ? -Math.abs(Math.cos(p.bobPhase)) * 0.018 : Math.sin(clock * 2.1) * 0.004;

  let lx = -0.34 + bobX, ly = -0.26 + bobY, lz = -0.58;
  let lrx = 0.1, lry = 0.22, lrz = -0.08;
  let rx = 0.34 + bobX, ry = -0.26 + bobY, rz = -0.58;
  let rrx = 0.1, rry = -0.22, rrz = 0.08;

  const action = p.handAction;
  if (action === "SCOOP") {
    const t = Math.sin((1 - p.handAnimSec / 0.36) * Math.PI);
    lx = -0.24; ly = -0.22 + t * 0.07; lz = -0.6 - t * 0.1;
    rx = 0.24; ry = -0.22 + t * 0.09; rz = -0.56 - t * 0.14;
    rrx = 0.22 - t * 0.55;
  } else if (action === "DISTRIBUTE") {
    const t = Math.sin((1 - p.handAnimSec / 0.32) * Math.PI);
    lx = -0.17; ly = -0.2 - t * 0.04; lz = -0.58 - t * 0.2;
    rx = 0.17; ry = -0.2 - t * 0.04; rz = -0.58 - t * 0.2;
  } else if (action === "RUB") {
    const osc = Math.sin(clock * Math.PI * 2 * 3.8);
    lx = -0.085; ly = -0.18 + osc * 0.028; lz = -0.54 - osc * 0.015;
    lry = 0.9; lrz = -0.15;
    rx = 0.085; ry = -0.18 - osc * 0.028; rz = -0.54 + osc * 0.015;
    rry = -0.9; rrz = 0.15;
  } else if (action === "FAN") {
    const osc = Math.sin(clock * Math.PI * 2 * 3.2);
    rx = 0.26; ry = -0.18; rz = -0.56;
    rry = -0.25 + osc * 0.48; rrz = 0.22 - osc * 0.22;
  } else if (action === "CHARGE") {
    const c = p.throwCharge;
    const vib = c > 0.35 ? Math.sin(clock * Math.PI * 2 * 19) * 0.007 * ((c - 0.35) / 0.65) : 0;
    lx = -0.22; ly = -0.18; lz = -0.62; lry = 0.52;
    rx = 0.32 + vib; ry = -0.14 + c * 0.07 + vib; rz = -0.46 + c * 0.14;
    rrx = -0.24 - c * 0.25; rry = -0.18; rrz = 0.2;
  } else if (action === "THROW") {
    const t = 1 - Math.min(1, p.handAnimSec / 0.44);
    const swing = Math.sin(Math.min(1, t * 2.2) * Math.PI * 0.5);
    rx = 0.32 - swing * 0.22; ry = -0.12 - swing * 0.12; rz = -0.38 - swing * 0.44;
    rrx = -0.38 + swing * 1.1;
  }

  const useVmCraft = craftStep >= 2;
  const sleeveMat: MaterialSpec = {
    albedo: [0.155, 0.208, 0.292], roughness: 0.92, metalness: 0, sss: 0,
    sheen: useVmCraft ? 0.42 : 0, sheenTint: [0.52, 0.58, 0.68], cavityStrength: 0.62,
    normalScale: 0.5, tex: tex.wool, uvScale: 3.5, texWeight: 0.8,
  };
  const cuffMat: MaterialSpec = {
    albedo: [0.106, 0.141, 0.2], roughness: 0.92, metalness: 0, sss: 0,
    sheen: useVmCraft ? 0.22 : 0, sheenTint: [0.45, 0.52, 0.62], cavityStrength: 0.55,
    normalScale: 0.35, tex: tex.wool, uvScale: 2.5, texWeight: 0.7,
  };
  const gloveMat: MaterialSpec = {
    albedo: [0.655, 0.255, 0.172], roughness: 0.94, metalness: 0, sss: 0,
    sheen: useVmCraft ? 0.68 : 0, sheenTint: [0.95, 0.72, 0.62], cavityStrength: 0.88,
    normalScale: 0.68, tex: useVmCraft ? tex.knit : tex.wool, uvScale: 3.2, texWeight: 0.86,
  };

  const drawArmChain = (hx: number, hy: number, hz: number, arx: number, ary: number, arz: number, sideSign: number) => {
    const sx = sideSign * 0.52, sy = -0.52, sz = -0.12;
    const dx = hx - sx, dy = hy - sy, dz = hz - sz;
    const len = Math.max(0.1, Math.hypot(dx, dy, dz));
    const yawArm = Math.atan2(-dx, -dz);
    const pitchArm = Math.atan2(dy, Math.hypot(dx, dz));
    drawMesh(box, (sx + hx) * 0.5, (sy + hy) * 0.5, (sz + hz) * 0.5, pitchArm, yawArm, 0, 0.115, 0.115, len * 0.92, sleeveMat, true);
    drawMesh(box, hx - (dx / len) * 0.055, hy - (dy / len) * 0.055, hz - (dz / len) * 0.055, pitchArm, yawArm, 0, 0.126, 0.126, 0.058, cuffMat, true);
    drawMesh(sphere, hx, hy, hz, arx, ary, arz, 0.108, 0.076, 0.145, gloveMat, true);
    drawMesh(sphere, hx - sideSign * 0.046, hy + 0.012, hz - 0.022, arx, ary, arz, 0.038, 0.046, 0.064, gloveMat, true);
  };

  drawArmChain(lx, ly, lz, lrx, lry, lrz, -1);
  drawArmChain(rx, ry, rz, rrx, rry, rrz, 1);

  if (state.selectedTool === "SCOOP_AND_DISTRIBUTE" && action !== "CHARGE" && action !== "THROW") {
    const scPitch = rrx;
    const scYaw = rry * 0.5;
    const fwdX = -Math.sin(scYaw) * Math.cos(scPitch);
    const fwdY = Math.sin(scPitch);
    const fwdZ = -Math.cos(scYaw) * Math.cos(scPitch);
    const shaftDist = 0.2;
    const bladeDist = 0.41;
    drawMesh(cyl, rx + fwdX * shaftDist, ry + fwdY * shaftDist, rz + fwdZ * shaftDist, scPitch + Math.PI * 0.5, scYaw, rrz * 0.3, 0.02, 0.42, 0.02, {
      albedo: [0.565, 0.398, 0.252], roughness: 0.84, metalness: 0, sss: 0, cavityStrength: 0.82, normalScale: 0.64, tex: tex.wood, uvScale: 2,
    }, true);
    if (useVmCraft) {
      drawMesh(meshes.craft.scoopBlade, rx + fwdX * bladeDist, ry + fwdY * bladeDist, rz + fwdZ * bladeDist, scPitch + 0.05, scYaw, rrz * 0.3, 0.16, 0.052, 0.145, {
        albedo: [0.34, 0.41, 0.49], roughness: 0.36, metalness: 0.58, sss: 0, cavityStrength: 0.6, normalScale: 0.26, tex: tex.steel, texWeight: 0.72,
      }, true);
    } else {
      drawMesh(box, rx + fwdX * bladeDist, ry + fwdY * bladeDist, rz + fwdZ * bladeDist, scPitch + 0.05, scYaw, rrz * 0.3, 0.16, 0.025, 0.14, {
        albedo: [0.604, 0.639, 0.678], roughness: 0.38, metalness: 0.72, sss: 0, normalScale: 0.22, tex: tex.concrete,
      }, true);
    }

    if (state.carrier.hasSnow) {
      const sc = 0.075 + Math.min(1, state.carrier.snowAmount / 100) * 0.075;
      drawMesh(craftStep >= 1 ? meshes.craft.gripBall : sphere, 0, -0.2 + bobY, -0.6, 0, clock * 0.6, 0, sc * 1.4, sc * 1.15, sc * 1.35, {
        albedo: pal.lit, roughness: 0.88, metalness: 0, sss: 0.3, sheen: craftStep >= 1 ? 0.28 : 0, normalScale: 0.38, tex: tex.snow,
      }, true);
    }
  }

  if (state.selectedTool === "FAN_COOL" || action === "FAN") {
    const bambooMat: MaterialSpec = {
      albedo: [0.765, 0.642, 0.425], roughness: 0.52, metalness: 0, sss: 0, cavityStrength: 0.55, normalScale: 0.42, tex: useVmCraft ? tex.bamboo : tex.wood,
    };
    drawMesh(cyl, rx - 0.01, ry + 0.05, rz - 0.06, rrx + 0.25, rry, rrz, 0.018, 0.16, 0.018, bambooMat, true);
    if (useVmCraft) {
      const paperMat: MaterialSpec = {
        albedo: [0.935, 0.916, 0.872], roughness: 0.91, metalness: 0, sss: 0.18, sssTint: [0.98, 0.94, 0.86],
        sheen: 0.26, sheenTint: [0.96, 0.94, 0.9], cavityStrength: 0.55, normalScale: 0.36, tex: tex.paper, uvScale: 2.0, texWeight: 0.78,
      };
      // 小判型和紙面＋藍縁＋放射竹骨
      drawMesh(meshes.craft.ovalFan, rx - 0.02, ry + 0.15, rz - 0.09, rrx, rry, rrz, 0.205, 0.185, 0.008, paperMat, true);
      drawMesh(meshes.craft.ovalFan, rx - 0.02, ry + 0.15, rz - 0.09, rrx, rry, rrz, 0.218, 0.198, 0.005, {
        ...paperMat, albedo: [0.176, 0.345, 0.49], sss: 0.04, sheen: 0.15,
      }, true);
      for (let b = -2; b <= 2; b++) {
        const ang = -b * 0.24;
        const bx = rx - 0.02 + Math.sin(ang) * 0.055;
        const by = ry + 0.135;
        drawMesh(box, bx, by, rz - 0.083, rrx, rry, rrz + ang, 0.005, 0.125, 0.004, bambooMat, true);
      }
    } else {
      drawMesh(box, rx - 0.02, ry + 0.15, rz - 0.09, rrx, rry, rrz, 0.21, 0.18, 0.014, {
        albedo: [0.929, 0.914, 0.875], roughness: 0.9, metalness: 0, sss: 0.08, normalScale: 0.32, tex: tex.wool,
      }, true);
      drawMesh(box, rx - 0.02, ry + 0.15, rz - 0.09, rrx, rry, rrz, 0.222, 0.192, 0.008, {
        albedo: [0.176, 0.345, 0.49], roughness: 0.88, metalness: 0, sss: 0, normalScale: 0.2, tex: tex.wool,
      }, true);
    }
  }

  if (p.heldBall && action !== "THROW") {
    drawMesh(craftStep >= 1 ? meshes.craft.gripBall : sphere, rx - 0.03, ry + 0.075, rz - 0.07, 0, clock, 0, 0.15, 0.15, 0.15, phaseToMaterialGl(p.heldBall.phase, pal, tex), true);
  }
}
