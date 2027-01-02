import { deriveWallPhysicsPf } from "../../model/PayloadFieldEngine.js";
import {
  getStorageSlotBounds,
  GRID_COLS,
  GRID_ROWS,
  WORK_AREA_BOUNDS,
} from "../../model/SpacePacketEngine.js";
import { CastleWallSection, GameUiState } from "../../model/types.js";
import { StaticBatchBuilderCm } from "./CraftMeshes.js";
import { DrawDecalFn, drawSchoolCraftPropsCp } from "./CraftPropsRenderer.js";
import { drawFortressStructureFr, drawWallMeltPoolsFr } from "./FortressRenderer.js";
import {
  DrawMeshFn,
  GlStagePalette,
  hexToRgbGl,
  MaterialSpec,
  moistureToMaterialGl,
} from "./GlMaterials.js";
import { isSphereInFrustumMat4 } from "./Mat4.js";
import { ProceduralTextureSet, TexturePair } from "./ProceduralTextures.js";
import { BasicMeshLibrary, GlMesh } from "./SceneMeshes.js";
import { SnowFieldMeshSf } from "./SnowFieldMesh.js";

/** Step 5 静的背景バッチ統合メッシュ */
export interface StaticSceneryBatchesWe {
  concreteMain: GlMesh;
  concreteShade: GlMesh;
  glassDark: GlMesh;
  glassLit: GlMesh;
  roofSnow: GlMesh;
  woodFence: GlMesh;
  trees: GlMesh;
  clockFace: GlMesh;
  clockHands: GlMesh;
}

export function createStaticSceneryBatchesWe(gl: WebGL2RenderingContext): StaticSceneryBatchesWe {
  const bConcrete = new StaticBatchBuilderCm();
  const bConcreteShade = new StaticBatchBuilderCm();
  const bGlassDark = new StaticBatchBuilderCm();
  const bGlassLit = new StaticBatchBuilderCm();
  const bRoofSnow = new StaticBatchBuilderCm();
  const bFence = new StaticBatchBuilderCm();
  const bTrees = new StaticBatchBuilderCm();
  const bClockFace = new StaticBatchBuilderCm();
  const bClockHands = new StaticBatchBuilderCm();

  const schoolZ = -220;
  bConcrete.addRawBox(500, 110, schoolZ, 0, 0, 0, 1180, 220, 110, 6);
  bRoofSnow.addRawBox(500, 226, schoolZ, 0, 0, 0, 1196, 12, 120, 5);

  for (let fl = 0; fl < 3; fl++) {
    const wy = 48 + fl * 62;
    bConcrete.addRawBox(500, wy - 20, schoolZ + 58, 0, 0, 0, 1186, 6, 10, 6);
    for (let i = 0; i < 14; i++) {
      const wx = -20 + i * 80;
      if (Math.abs(wx - 500) < 64) continue;
      const lit = (i * 7 + fl * 3) % 5 === 0;
      (lit ? bGlassLit : bGlassDark).addRawBox(wx, wy, schoolZ + 55.5, 0, 0, 0, 48, 30, 3, 1);
    }
  }

  bConcreteShade.addRawBox(500, 155, schoolZ + 12, 0, 0, 0, 112, 310, 120, 6);
  bRoofSnow.addRawBox(500, 316, schoolZ + 12, 0, 0, 0, 124, 14, 132, 5);
  bClockFace.addRawCylinder(500, 250, schoolZ + 76, Math.PI * 0.5, 0, 0, 56, 5, 56, 1);
  bClockHands.addRawBox(500, 258, schoolZ + 79.5, 0, 0, 0, 3.2, 18, 2.0, 1);
  bClockHands.addRawBox(506, 249, schoolZ + 79.5, 0, 0, -1.1, 3.6, 13, 2.0, 1);

  bFence.addRawBox(-16, 26, 240, 0, 0, 0, 12, 52, 820, 8);
  bRoofSnow.addRawBox(-16, 54, 240, 0, 0, 0, 16, 5, 824, 5);
  bFence.addRawBox(1016, 26, 240, 0, 0, 0, 12, 52, 820, 8);
  bRoofSnow.addRawBox(1016, 54, 240, 0, 0, 0, 16, 5, 824, 5);

  const treePositions: Array<[number, number, number]> = [
    [40, -60, 145], [130, -100, 125], [880, -90, 130], [965, -50, 155],
    [-55, 110, 135], [1055, 140, 138], [-55, 360, 128], [1055, 380, 132],
  ];
  for (const [tx, tz, th] of treePositions) {
    bTrees.addRawCylinder(tx, th * 0.34, tz, 0, 0, 0, th * 0.09, th * 0.68, th * 0.09, 3);
    bTrees.addRawCylinder(tx - th * 0.14, th * 0.72, tz, 0, 0, 0.55, th * 0.05, th * 0.42, th * 0.05, 3);
    bTrees.addRawCylinder(tx + th * 0.15, th * 0.75, tz, 0, 0, -0.5, th * 0.045, th * 0.4, th * 0.045, 3);
    bRoofSnow.addRawBox(tx - th * 0.14, th * 0.8, tz, 0, 0, 0.55, th * 0.04, 3, th * 0.25, 2);
  }

  return {
    concreteMain: bConcrete.build(gl),
    concreteShade: bConcreteShade.build(gl),
    glassDark: bGlassDark.build(gl),
    glassLit: bGlassLit.build(gl),
    roofSnow: bRoofSnow.build(gl),
    woodFence: bFence.build(gl),
    trees: bTrees.build(gl),
    clockFace: bClockFace.build(gl),
    clockHands: bClockHands.build(gl),
  };
}

/**
 * 校庭雪原・連続ハイトフィールド雪面・遠景校舎/時計塔/板塀/裸木・城・城壁3区画・保管木箱の3D描画
 */
export function drawGroundAndSnowCellsGl(
  drawMesh: DrawMeshFn,
  drawSnowField: (mesh: SnowFieldMeshSf, mat: MaterialSpec) => void,
  snowField: SnowFieldMeshSf,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  craftStep: number
): void {
  const box = meshes.box;

  // 広域校庭雪原（外周まで続く地平線）
  drawMesh(box, 500, -1.5, 250, 0, 0, 0, 2600, 3, 2200, {
    albedo: pal.lit,
    roughness: craftStep >= 1 ? 0.88 : 0.82,
    metalness: 0.0,
    sss: craftStep >= 1 ? 0.3 : 0.28,
    sheen: craftStep >= 1 ? 0.28 : 0.0,
    sheenTint: [0.92, 0.96, 1.0],
    cavityStrength: 0.35,
    normalScale: 0.38,
    tex: tex.snow,
    uvScale: 16,
    texWeight: 0.58,
  });

  // 陣地境界ライン（踏み固めた圧雪帯）
  drawMesh(box, 500, 0.3, 182, 0, 0, 0, 960, 0.8, 8, {
    albedo: pal.shade,
    roughness: craftStep >= 1 ? 0.58 : 0.9,
    metalness: 0.0,
    sss: 0.16,
    sheen: craftStep >= 1 ? 0.1 : 0.0,
    cavityStrength: 0.55,
    normalScale: 0.42,
    tex: craftStep >= 1 ? tex.packedSnow : tex.ground,
    uvScale: 10,
  });

  if (craftStep === 0) {
    // Baseline: 従来の独立8×3箱型雪セル
    const waW = WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left;
    const waD = WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top;
    const waX = (WORK_AREA_BOUNDS.left + WORK_AREA_BOUNDS.right) * 0.5;
    const waZ = (WORK_AREA_BOUNDS.top + WORK_AREA_BOUNDS.bottom) * 0.5;
    drawMesh(box, waX, 0.2, waZ, 0, 0, 0, waW + 8, 0.6, waD + 8, {
      albedo: [0.24, 0.25, 0.27], roughness: 0.92, metalness: 0, sss: 0, normalScale: 0.45, tex: tex.ground, uvScale: 8, texWeight: 0.8,
    });
    const cellW = waW / GRID_COLS;
    const cellD = waD / GRID_ROWS;
    const focus = state.player.focusTarget;
    for (const cell of state.packets.cells) {
      const f = Math.max(0, Math.min(1, cell.snowDepth / 100));
      const h = 0.6 + f * 9.5;
      const cx = WORK_AREA_BOUNDS.left + (cell.col + 0.5) * cellW;
      const cz = WORK_AREA_BOUNDS.top + (cell.row + 0.5) * cellD;
      const isFocused = focus.kind === "SNOW_CELL" && focus.col === cell.col && focus.row === cell.row;
      const isWet = cell.temperatureC >= 0.8 || cell.humidity >= 0.72;
      const isPowder = cell.temperatureC <= -3.5 || cell.humidity <= 0.42;
      const cellColor: [number, number, number] = isWet ? [0.86, 0.89, 0.92] : isPowder ? [0.91, 0.95, 1.0] : pal.lit;
      if (f > 0.06) {
        drawMesh(box, cx, h * 0.5, cz, 0, 0, 0, cellW - 2.5, h, cellD - 2.5, {
          albedo: cellColor, roughness: isWet ? 0.48 : 0.82, metalness: 0, sss: isWet ? 0.22 : 0.28,
          normalScale: isWet ? 0.45 : 0.35, tex: tex.snow, uvScale: 2, texWeight: 0.65,
          emissive: isFocused ? 0.16 : 0, emissiveColor: [0.35, 0.72, 0.98],
        });
      }
    }
    return;
  }

  // Step 1+: 連続ハイトフィールド雪面（ダーティ更新間引き・1ドローコール）
  snowField.updateIfDirty(state.packets);
  const focus = state.player.focusTarget;
  drawSnowField(snowField, {
    albedo: pal.lit,
    roughness: 0.86,
    metalness: 0.0,
    sss: 0.28,
    sheen: 0.24,
    sheenTint: [0.92, 0.96, 1.0],
    cavityStrength: 0.45,
    normalScale: 0.42,
    tex: tex.snow,
    uvScale: 2.0,
    texWeight: 0.68,
  });

  // 視線フォーカス中の雪セルには控えめな縁取りハイライト板を表示（視認性確保）
  if (focus.kind === "SNOW_CELL") {
    const waW = WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left;
    const waD = WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top;
    const cellW = waW / GRID_COLS;
    const cellD = waD / GRID_ROWS;
    const cell = state.packets.cells[focus.row * GRID_COLS + focus.col];
    const f = cell ? Math.max(0, Math.min(1, cell.snowDepth / 100)) : 0;
    const cx = WORK_AREA_BOUNDS.left + (focus.col + 0.5) * cellW;
    const cz = WORK_AREA_BOUNDS.top + (focus.row + 0.5) * cellD;
    drawMesh(box, cx, 0.8 + f * 9.0, cz, 0, 0, 0, cellW - 10, 0.4, cellD - 10, {
      albedo: [0.45, 0.8, 1.0], roughness: 0.6, metalness: 0, sss: 0.2, normalScale: 0.1,
      tex: tex.snow, texWeight: 0.1, alpha: 0.35, emissive: 0.18, emissiveColor: [0.35, 0.72, 0.98],
    });
  }
}

export function drawSchoolAndSceneryGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  pal: GlStagePalette,
  batches: StaticSceneryBatchesWe | null,
  useBatches: boolean
): void {
  const concreteMat: MaterialSpec = {
    albedo: pal.wall, roughness: 0.9, metalness: 0.0, sss: 0.0, cavityStrength: 0.6, normalScale: 0.45, tex: tex.concrete, uvScale: 6, texWeight: 0.72,
  };
  const concreteShadeMat: MaterialSpec = { ...concreteMat, albedo: pal.wallShade };
  const glassMat: MaterialSpec = {
    albedo: [0.22, 0.3, 0.38], roughness: 0.14, metalness: 0.0, sss: 0.0, normalScale: 0.05, tex: tex.ice, uvScale: 1, texWeight: 0.15, reflectivity: 0.4,
  };
  const glassLitMat: MaterialSpec = {
    ...glassMat, albedo: [0.95, 0.82, 0.56], emissive: 0.35, emissiveColor: [0.95, 0.75, 0.35],
  };
  const roofSnowMat: MaterialSpec = {
    albedo: pal.lit, roughness: 0.86, metalness: 0.0, sss: 0.28, sheen: 0.22, normalScale: 0.32, tex: tex.snow, uvScale: 5,
  };
  const woodFenceMat: MaterialSpec = {
    albedo: [pal.tree[0] * 1.15, pal.tree[1] * 1.15, pal.tree[2] * 1.15],
    roughness: 0.86, metalness: 0.0, sss: 0.0, cavityStrength: 0.75, normalScale: 0.62, tex: tex.wood, uvScale: 8,
  };
  const treeMat: MaterialSpec = {
    albedo: pal.tree, roughness: 0.91, metalness: 0.0, sss: 0.0, cavityStrength: 0.7, normalScale: 0.65, tex: tex.wood, uvScale: 3,
  };
  const clockFaceMat: MaterialSpec = {
    albedo: [0.94, 0.92, 0.88], roughness: 0.65, metalness: 0.0, sss: 0.0, normalScale: 0.08, tex: tex.concrete, texWeight: 0.08,
  };
  const handMat: MaterialSpec = {
    albedo: [0.14, 0.16, 0.2], roughness: 0.5, metalness: 0.2, sss: 0, normalScale: 0, tex: tex.concrete, texWeight: 0,
  };

  if (useBatches && batches) {
    // Step 5: 静的背景を9ドローコールへ統合（uvScale=1.0で事前焼込UV使用）
    const identityDraw = (mesh: GlMesh, mat: MaterialSpec, castShadow = true) =>
      drawMesh(mesh, 0, 0, 0, 0, 0, 0, 1, 1, 1, { ...mat, uvScale: 1 }, false, castShadow);
    identityDraw(batches.concreteMain, concreteMat, true);
    identityDraw(batches.concreteShade, concreteShadeMat, true);
    identityDraw(batches.glassDark, glassMat, false);
    identityDraw(batches.glassLit, glassLitMat, false);
    identityDraw(batches.roofSnow, roofSnowMat, false);
    identityDraw(batches.woodFence, woodFenceMat, true);
    identityDraw(batches.trees, treeMat, true);
    identityDraw(batches.clockFace, clockFaceMat, false);
    identityDraw(batches.clockHands, handMat, false);
    return;
  }

  // Step 0..4: 個別メッシュ描画（最適化比較用）
  const box = meshes.box;
  const cyl = meshes.cylinder;
  const schoolZ = -220;
  drawMesh(box, 500, 110, schoolZ, 0, 0, 0, 1180, 220, 110, concreteMat, false, true);
  drawMesh(box, 500, 226, schoolZ, 0, 0, 0, 1196, 12, 120, roofSnowMat, false, false);

  for (let fl = 0; fl < 3; fl++) {
    const wy = 48 + fl * 62;
    drawMesh(box, 500, wy - 20, schoolZ + 58, 0, 0, 0, 1186, 6, 10, concreteMat, false, false);
    for (let i = 0; i < 14; i++) {
      const wx = -20 + i * 80;
      if (Math.abs(wx - 500) < 64) continue;
      const lit = (i * 7 + fl * 3) % 5 === 0;
      drawMesh(box, wx, wy, schoolZ + 55.5, 0, 0, 0, 48, 30, 3, lit ? glassLitMat : glassMat, false, false);
    }
  }

  drawMesh(box, 500, 155, schoolZ + 12, 0, 0, 0, 112, 310, 120, concreteShadeMat, false, true);
  drawMesh(box, 500, 316, schoolZ + 12, 0, 0, 0, 124, 14, 132, roofSnowMat, false, false);
  drawMesh(cyl, 500, 250, schoolZ + 76, Math.PI * 0.5, 0, 0, 56, 5, 56, clockFaceMat, false, false);
  drawMesh(box, 500, 258, schoolZ + 79.5, 0, 0, 0, 3.2, 18, 2.0, handMat, false, false);
  drawMesh(box, 506, 249, schoolZ + 79.5, 0, 0, -1.1, 3.6, 13, 2.0, handMat, false, false);

  drawMesh(box, -16, 26, 240, 0, 0, 0, 12, 52, 820, woodFenceMat, false, true);
  drawMesh(box, -16, 54, 240, 0, 0, 0, 16, 5, 824, roofSnowMat, false, false);
  drawMesh(box, 1016, 26, 240, 0, 0, 0, 12, 52, 820, woodFenceMat, false, true);
  drawMesh(box, 1016, 54, 240, 0, 0, 0, 16, 5, 824, roofSnowMat, false, false);

  const treePositions: Array<[number, number, number]> = [
    [40, -60, 145], [130, -100, 125], [880, -90, 130], [965, -50, 155],
    [-55, 110, 135], [1055, 140, 138], [-55, 360, 128], [1055, 380, 132],
  ];
  for (const [tx, tz, th] of treePositions) {
    drawMesh(cyl, tx, th * 0.34, tz, 0, 0, 0, th * 0.09, th * 0.68, th * 0.09, treeMat, false, true);
    drawMesh(cyl, tx - th * 0.14, th * 0.72, tz, 0, 0, 0.55, th * 0.05, th * 0.42, th * 0.05, treeMat, false, true);
    drawMesh(cyl, tx + th * 0.15, th * 0.75, tz, 0, 0, -0.5, th * 0.045, th * 0.4, th * 0.045, treeMat, false, true);
    drawMesh(box, tx - th * 0.14, th * 0.8, tz, 0, 0, 0.55, th * 0.04, 3, th * 0.25, roofSnowMat, false, false);
  }
}

export function drawCastlesAndWallsGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  clock: number,
  craftStep: number,
  visualStep = 4
): void {
  const box = meshes.box;
  const cyl = meshes.cylinder;
  const wave = Math.sin(clock * 3.1) * 0.14;

  const snowCastleMat: MaterialSpec = {
    albedo: pal.lit, roughness: 0.66, metalness: 0.0, sss: 0.22,
    sheen: craftStep >= 1 ? 0.15 : 0.0, cavityStrength: 0.78, normalScale: 0.55,
    tex: tex.wall, uvScale: 5.5, texWeight: 0.72,
  };
  const flagClothMat = (albedo: [number, number, number]): MaterialSpec => ({
    albedo, roughness: 0.91, metalness: 0, sss: 0.14, sheen: craftStep >= 3 ? 0.22 : 0,
    cavityStrength: 0.5, normalScale: 0.34, tex: craftStep >= 3 ? tex.paper : tex.wool,
  });

  // 敵雪の城（5連胸壁＋左右角塔＋大旗）
  const ec = state.enemyCastle;
  const eHpR = Math.max(0, ec.hp / Math.max(1, ec.maxHp));
  drawMesh(box, ec.x, 26, ec.y, 0, 0, 0, ec.width * 0.86, 52, 42, {
    ...snowCastleMat, albedo: eHpR > 0.35 ? pal.lit : [0.76, 0.8, 0.86],
  }, false, true);
  for (let i = 0; i < 5; i++) {
    const mx = ec.x - 220 + i * 110;
    drawMesh(box, mx, 64, ec.y, 0, 0, 0, 62, 26, 44, snowCastleMat, false, true);
  }
  drawMesh(box, ec.x - 295, 48, ec.y, 0, 0, 0, 56, 96, 56, snowCastleMat, false, true);
  drawMesh(box, ec.x + 295, 48, ec.y, 0, 0, 0, 56, 96, 56, snowCastleMat, false, true);
  drawMesh(cyl, ec.x, 98, ec.y, 0, 0, 0, 3.5, 62, 3.5, {
    albedo: [0.35, 0.38, 0.42], roughness: 0.42, metalness: 0.65, sss: 0, normalScale: 0.25, tex: tex.steel,
  });
  drawMesh(box, ec.x + 26, 114, ec.y, 0, wave, 0, 48, 24, 2.5, flagClothMat([0.137, 0.431, 0.659]));

  // コの字自軍雪の城（目線高44より低いパラペット高20＋左右本丸櫓タレット）
  const ac = state.allyCastle;
  const parapetMat: MaterialSpec = { ...snowCastleMat, tex: tex.packedSnow, uvScale: 12.0, roughness: 0.68 };
  drawMesh(box, ac.x, 10, ac.y, 0, 0, 0, 650, 20, 14, parapetMat, false, true);
  drawMesh(box, 175, 10, ac.y + 31, 0, 0, 0, 14, 20, 62, parapetMat, false, true);
  drawMesh(box, 825, 10, ac.y + 31, 0, 0, 0, 14, 20, 62, parapetMat, false, true);
  for (const tx of [175, 825]) {
    drawMesh(box, tx, 32, ac.y + 12, 0, 0, 0, 48, 64, 48, snowCastleMat, false, true);
    drawMesh(box, tx, 66, ac.y + 12, 0, 0, 0, 56, 8, 56, { ...snowCastleMat, roughness: 0.82 });
    drawMesh(cyl, tx, 84, ac.y + 12, 0, 0, 0, 3, 38, 3, {
      albedo: [0.35, 0.38, 0.42], roughness: 0.42, metalness: 0.65, sss: 0, normalScale: 0.25, tex: tex.steel,
    });
    drawMesh(box, tx + 18, 94, ac.y + 12, 0, -wave, 0, 34, 18, 2.2, flagClothMat([0.788, 0.251, 0.157]));
  }

  for (const wall of state.enemyWalls) drawWallSectionGl(drawMesh, meshes, tex, wall, clock, craftStep, visualStep);
  for (const wall of state.allyWalls) drawWallSectionGl(drawMesh, meshes, tex, wall, clock, craftStep, visualStep);

  // visualStep=3 でも溶け水たまりSSR反射を比較できるよう先に溶け水たまりを描画
  if (visualStep >= 3) {
    drawWallMeltPoolsFr(drawMesh, meshes, tex, state.meltPuddles);
  }
  // visualStep=4: 過剰要塞 Stage 0〜5（高架氷アーチ・双頭尖塔）＆スタイル別造形
  if (visualStep >= 4) {
    drawFortressStructureFr(drawMesh, meshes, tex, state, pal, clock);
  }
}

function drawWallSectionGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  wall: CastleWallSection,
  clock: number,
  craftStep: number,
  visualStep: number
): void {
  const box = meshes.box;
  const visW = wall.width - 8;

  if (wall.hp <= 0) {
    drawMesh(box, wall.x, 2.2, wall.y, 0, 0, 0, visW * 0.9, 4.4, 14, {
      albedo: [0.78, 0.83, 0.88], roughness: 0.82, metalness: 0, sss: 0.18, normalScale: 0.5, tex: tex.snow,
    });
    const pulse = 0.2 + Math.sin(clock * 7.5) * 0.15;
    drawMesh(box, wall.x, 1.0, wall.y, 0, 0, 0, visW, 2.0, 6, {
      albedo: [0.722, 0.161, 0.141], roughness: 0.6, metalness: 0, sss: 0, normalScale: 0.1, tex: tex.concrete,
      emissive: wall.team === "ALLY" ? 0.55 + pulse : 0.28 + pulse * 0.6,
      emissiveColor: wall.team === "ALLY" ? [0.9, 0.2, 0.18] : [0.22, 0.68, 0.95],
    });
    return;
  }

  const hpRatio = Math.max(0, wall.hp / Math.max(1, wall.maxHp));
  const lvSpecs: Array<{
    albedo: [number, number, number]; r: number; sss: number; sheen: number; n: number; tex: TexturePair;
  }> = [
    { albedo: [0.92, 0.942, 0.965], r: 0.66, sss: 0.22, sheen: 0.15, n: 0.55, tex: tex.wall },
    { albedo: [0.835, 0.898, 0.958], r: 0.5, sss: 0.28, sheen: 0.1, n: 0.48, tex: tex.wall },
    { albedo: [0.71, 0.845, 0.948], r: 0.34, sss: 0.38, sheen: 0.04, n: 0.35, tex: tex.ice },
    { albedo: [0.545, 0.788, 0.933], r: 0.22, sss: 0.48, sheen: 0.0, n: 0.26, tex: tex.ice },
  ];
  const wm = deriveWallPhysicsPf(wall);
  const spec = lvSpecs[Math.min(3, Math.max(0, wall.reinforceLevel))];
  const isIcy = wall.reinforceLevel >= 2 || wm.iceFraction >= 0.25;
  const wallRefl = visualStep >= 3 && isIcy ? Math.min(0.86, 0.56 + wm.iceFraction * 0.28 + wall.reinforceLevel * 0.04) : 0.0;
    const wallMat: MaterialSpec = {
    albedo: wm.iceFraction > 0.45 ? [0.28, 0.62, 0.88] : spec.albedo,
    roughness: visualStep >= 3 && isIcy ? Math.max(0.06, 0.16 - wm.iceFraction * 0.09) : spec.r,
    metalness: 0,
    sss: spec.sss,
    sssTint: isIcy ? [0.58, 0.9, 1.0] : [0.84, 0.93, 1.0],
    sheen: craftStep >= 1 && !isIcy ? spec.sheen : 0,
    cavityStrength: 0.78,
    normalScale: isIcy ? 0.24 : spec.n,
    tex: isIcy ? tex.ice : spec.tex,
    uvScale: 3.2,
    texWeight: 0.74,
    reflectivity: wallRefl,
    iceFlag: isIcy ? 1.0 : 0.0,
  };

  if (craftStep === 0) {
    const hScale = hpRatio > 0.66 ? 1.0 : hpRatio > 0.33 ? 0.78 : 0.48;
    const wallH = 34 * hScale;
    drawMesh(box, wall.x, wallH * 0.5, wall.y, 0, 0, 0, visW, wallH, 18, wallMat, false, true);
  } else {
    // M5解消：損傷3段階ブロック欠け＋崩壊雪塊造形
    const baseH = 14;
    drawMesh(box, wall.x, baseH * 0.5, wall.y, 0, 0, 0, visW, baseH, 19, wallMat, false, true);
    if (hpRatio > 0.33) {
      if (hpRatio > 0.66) {
        drawMesh(box, wall.x, baseH + 10, wall.y, 0, 0, 0, visW * 0.98, 20, 17, wallMat, false, true);
      } else {
        // 中破：中央欠損・左右段差
        drawMesh(box, wall.x - visW * 0.28, baseH + 8, wall.y, 0, 0, 0, visW * 0.4, 16, 17, wallMat, false, true);
        drawMesh(box, wall.x + visW * 0.28, baseH + 6, wall.y, 0, 0, 0, visW * 0.38, 12, 17, wallMat, false, true);
      }
    } else {
      // 大破：手前に崩壊雪塊散乱
      for (let d = 0; d < 3; d++) {
        const dx = wall.x - 45 + d * 45;
        drawMesh(box, dx, 3.2, wall.y + 15, 0.2, d * 0.7, 0.15, 16, 6.5, 12, wallMat, false, true);
      }
    }
  }

  const topY = hpRatio > 0.66 ? 34 : hpRatio > 0.33 ? 28 : 14;
  if (wall.reinforceLevel >= 2) {
    const count = wall.reinforceLevel === 3 ? 8 : 4;
    for (let i = 0; i < count; i++) {
      const ix = wall.x - visW * 0.42 + (i / Math.max(1, count - 1)) * visW * 0.84;
      drawMesh(meshes.cone, ix, topY + 4, wall.y, Math.PI, 0, 0, 6, 8, 6, {
        albedo: [0.58, 0.86, 0.98], roughness: 0.08, metalness: 0.0, sss: 0.58, sssTint: [0.58, 0.9, 1.0], normalScale: 0.2, tex: tex.ice,
        reflectivity: visualStep >= 3 ? 0.82 : 0.0, iceFlag: 1.0,
      });
    }
  }
}

export function drawStorageBoxesGl(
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
  const box = meshes.box;
  const focus = state.player.focusTarget;

  for (const unit of state.allies) {
    const b = getStorageSlotBounds(unit.slotOrder, state.teamSize);
    const cx = b.left + b.width * 0.5;
    const cz = b.top + b.height * 0.5;
    if (useCull && !isSphereInFrustumMat4(frustum, cx, 12, cz, 85)) continue;

    const bw = Math.min(b.width - 12, 120);
    const bd = Math.min(b.height - 12, 56);
    const bh = 22;
    const s = unit.storage;
    const isFocused = focus.kind === "STORAGE" && focus.slotOrder === unit.slotOrder;
    const focusCol: [number, number, number] =
      state.selectedTool === "RUB_WARM"
        ? [0.95, 0.45, 0.15]
        : state.selectedTool === "FAN_COOL"
          ? [0.25, 0.72, 0.98]
          : [0.16, 0.75, 0.48];

    // M9解消：Step 3+では木箱全体の過発光を抑え(0.22->0.05)、上縁ハイライトで示す
    const woodMat: MaterialSpec = {
      albedo: s.hasMelted ? [0.345, 0.242, 0.155] : [0.565, 0.398, 0.252],
      roughness: s.hasMelted ? 0.42 : 0.84,
      metalness: 0.0,
      sss: 0.0,
      sheen: craftStep >= 3 ? 0.05 : 0.0,
      cavityStrength: 0.82,
      normalScale: 0.64,
      tex: tex.wood,
      uvScale: 2.2,
      texWeight: 0.82,
      emissive: isFocused ? (craftStep >= 3 ? 0.05 : 0.22) : 0.0,
      emissiveColor: focusCol,
    };

    drawMesh(box, cx, 2, cz, 0, 0, 0, bw, 4, bd, woodMat, false, true);
    drawMesh(box, cx, bh * 0.5, cz - bd * 0.5 + 2, 0, 0, 0, bw, bh, 4, woodMat, false, true);
    drawMesh(box, cx, bh * 0.5, cz + bd * 0.5 - 2, 0, 0, 0, bw, bh, 4, woodMat, false, true);
    drawMesh(box, cx - bw * 0.5 + 2, bh * 0.5, cz, 0, 0, 0, 4, bh, bd, woodMat, false, true);
    drawMesh(box, cx + bw * 0.5 - 2, bh * 0.5, cz, 0, 0, 0, 4, bh, bd, woodMat, false, true);

    if (craftStep >= 3) {
      // 四隅の縦当て木＋角補修布ガムテープ
      const cornerMat = { ...woodMat, albedo: s.hasMelted ? [0.29, 0.2, 0.12] as [number, number, number] : [0.47, 0.32, 0.19] as [number, number, number] };
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          drawMesh(box, cx + sx * (bw * 0.5 - 1.5), bh * 0.5, cz + sz * (bd * 0.5 - 1.5), 0, 0, 0, 5.5, bh + 0.8, 5.5, cornerMat, false, false);
        }
      }
      drawMesh(box, cx - bw * 0.5 + 2, bh - 3, cz + bd * 0.5 - 2, 0, 0.78, 0, 8, 4.5, 8, {
        albedo: [0.765, 0.725, 0.62], roughness: 0.64, metalness: 0, sss: 0, cavityStrength: 0.7, normalScale: 0.38, tex: tex.tape, texWeight: 0.85,
      });
      if (isFocused) {
        // 控えめな上縁枠ハイライト
        drawMesh(box, cx, bh + 0.6, cz + bd * 0.5 - 2, 0, 0, 0, bw + 1, 1.2, 4.5, {
          albedo: focusCol, roughness: 0.6, metalness: 0, sss: 0, normalScale: 0, tex: tex.paper, texWeight: 0.1, emissive: 0.45, emissiveColor: focusCol,
        });
      }
    }

    const fill = Math.max(0, Math.min(1, s.snowAmount / Math.max(1, s.maxCapacity)));
    if (fill > 0.02) {
      const snowH = 3 + fill * (bh + 1.5);
      const snowMat = moistureToMaterialGl(s.moistureState, pal, tex);
      drawMesh(box, cx, 4 + snowH * 0.5, cz, 0, 0, 0, bw - 9, snowH, bd - 9, snowMat);
      if (s.moistureState === "FROZEN_ICE") {
        drawMesh(meshes.cone, cx - bw * 0.16, 4 + snowH + 5, cz, 0, 0.4, 0.15, 14, 12, 14, snowMat);
        drawMesh(meshes.cone, cx + bw * 0.18, 4 + snowH + 4, cz + 4, 0, -0.3, -0.2, 12, 10, 12, snowMat);
      }
    }

    // 前面の紙ラベル（画用紙質感）
    drawMesh(box, cx, bh * 0.5, cz + bd * 0.5 + 0.8, 0, 0, 0, bw * 0.5, 6.5, 1.4, {
      albedo: hexToRgbGl(unit.accentColor), roughness: 0.91, metalness: 0, sss: 0.1, sheen: craftStep >= 3 ? 0.2 : 0,
      normalScale: 0.34, tex: craftStep >= 3 ? tex.paper : tex.wool, texWeight: 0.45,
    });

    if (craftStep >= 4) {
      drawDecal(cx, 0.22, cz, bw + 14, bd + 14, 0.28);
    }
  }

  drawSchoolCraftPropsCp(drawMesh, drawDecal, meshes, tex, pal, state.teamSize, craftStep, useCull, frustum);
}
