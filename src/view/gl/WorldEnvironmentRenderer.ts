import {
  getStorageSlotBounds,
  GRID_COLS,
  GRID_ROWS,
  WORK_AREA_BOUNDS,
} from "../../model/SpacePacketEngine.js";
import { CastleWallSection, GameUiState } from "../../model/types.js";
import {
  DrawMeshFn,
  GlStagePalette,
  hexToRgbGl,
  MaterialSpec,
  moistureToMaterialGl,
} from "./GlMaterials.js";
import { ProceduralTextureSet, TexturePair } from "./ProceduralTextures.js";
import { BasicMeshLibrary } from "./SceneMeshes.js";

/**
 * 校庭雪原・動的 8×3 積雪セル・遠景校舎/時計塔/板塀/裸木・城・城壁 3 区画・保管木箱の 3D 描画群
 */
export function drawGroundAndSnowCellsGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette
): void {
  const box = meshes.box;

  // 広域校庭雪原（外周まで続く地平線）
  drawMesh(box, 500, -1.5, 250, 0, 0, 0, 2600, 3, 2200, {
    albedo: pal.lit,
    roughness: 0.82,
    metalness: 0.0,
    sss: 0.28,
    normalScale: 0.35,
    tex: tex.snow,
    uvScale: 16,
    texWeight: 0.55,
  });

  // 陣地境界ライン（踏み固めた溝）
  drawMesh(box, 500, 0.3, 182, 0, 0, 0, 960, 0.8, 6, {
    albedo: pal.shade,
    roughness: 0.9,
    metalness: 0.0,
    sss: 0.1,
    normalScale: 0.3,
    tex: tex.ground,
    uvScale: 10,
  });

  // 作業エリア下地の凍った土／アスファルト
  const waW = WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left;
  const waD = WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top;
  const waX = (WORK_AREA_BOUNDS.left + WORK_AREA_BOUNDS.right) * 0.5;
  const waZ = (WORK_AREA_BOUNDS.top + WORK_AREA_BOUNDS.bottom) * 0.5;
  drawMesh(box, waX, 0.2, waZ, 0, 0, 0, waW + 8, 0.6, waD + 8, {
    albedo: [0.24, 0.25, 0.27],
    roughness: 0.92,
    metalness: 0.0,
    sss: 0.0,
    normalScale: 0.45,
    tex: tex.ground,
    uvScale: 8,
    texWeight: 0.8,
  });

  // 動的凹凸 8×3 積雪セル
  const cellW = waW / GRID_COLS;
  const cellD = waD / GRID_ROWS;
  const focus = state.player.focusTarget;
  for (const cell of state.packets.cells) {
    const f = Math.max(0, Math.min(1, cell.snowDepth / 100));
    const h = 0.6 + f * 9.5;
    const cx = WORK_AREA_BOUNDS.left + (cell.col + 0.5) * cellW;
    const cz = WORK_AREA_BOUNDS.top + (cell.row + 0.5) * cellD;
    const isFocused =
      focus.kind === "SNOW_CELL" && focus.col === cell.col && focus.row === cell.row;

    const isWet = cell.temperatureC >= 0.8 || cell.humidity >= 0.72;
    const isPowder = cell.temperatureC <= -3.5 || cell.humidity <= 0.42;
    const cellColor: [number, number, number] = isWet
      ? [0.86, 0.89, 0.92]
      : isPowder
        ? [0.91, 0.95, 1.0]
        : pal.lit;

    if (f > 0.06) {
      drawMesh(box, cx, h * 0.5, cz, 0, 0, 0, cellW - 2.5, h, cellD - 2.5, {
        albedo: cellColor,
        roughness: isWet ? 0.48 : 0.82,
        metalness: 0.0,
        sss: isWet ? 0.22 : 0.28,
        normalScale: isWet ? 0.45 : 0.35,
        tex: tex.snow,
        uvScale: 2,
        texWeight: 0.65,
        emissive: isFocused ? 0.16 : 0.0,
        emissiveColor: [0.35, 0.72, 0.98],
      });
    }
  }
}

export function drawSchoolAndSceneryGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  pal: GlStagePalette
): void {
  const box = meshes.box;
  const cyl = meshes.cylinder;
  const schoolZ = -220;

  const concreteMat: MaterialSpec = {
    albedo: pal.wall,
    roughness: 0.9,
    metalness: 0.0,
    sss: 0.0,
    normalScale: 0.45,
    tex: tex.concrete,
    uvScale: 6,
    texWeight: 0.72,
  };
  const glassMat: MaterialSpec = {
    albedo: [0.22, 0.3, 0.38],
    roughness: 0.14,
    metalness: 0.0,
    sss: 0.0,
    normalScale: 0.05,
    tex: tex.ice,
    uvScale: 1,
    texWeight: 0.15,
  };
  const roofSnowMat: MaterialSpec = {
    albedo: pal.lit,
    roughness: 0.82,
    metalness: 0.0,
    sss: 0.28,
    normalScale: 0.3,
    tex: tex.snow,
    uvScale: 5,
  };

  // 校舎本体と屋上積雪
  drawMesh(box, 500, 110, schoolZ, 0, 0, 0, 1180, 220, 110, concreteMat);
  drawMesh(box, 500, 226, schoolZ, 0, 0, 0, 1196, 12, 120, roofSnowMat);

  // 窓列（3階）
  for (let fl = 0; fl < 3; fl++) {
    const wy = 48 + fl * 62;
    drawMesh(box, 500, wy - 20, schoolZ + 58, 0, 0, 0, 1186, 6, 10, concreteMat);
    for (let i = 0; i < 14; i++) {
      const wx = -20 + i * 80;
      if (Math.abs(wx - 500) < 64) continue;
      const lit = (i * 7 + fl * 3) % 5 === 0;
      drawMesh(
        box,
        wx,
        wy,
        schoolZ + 55.5,
        0,
        0,
        0,
        48,
        30,
        3,
        lit
          ? { ...glassMat, albedo: [0.95, 0.82, 0.56], emissive: 0.35, emissiveColor: [0.95, 0.75, 0.35] }
          : glassMat
      );
    }
  }

  // 中央時計塔・文字盤（前面 schoolZ+72 より手前 schoolZ+76 に配置）・長針/短針
  drawMesh(box, 500, 155, schoolZ + 12, 0, 0, 0, 112, 310, 120, {
    ...concreteMat,
    albedo: pal.wallShade,
  });
  drawMesh(box, 500, 316, schoolZ + 12, 0, 0, 0, 124, 14, 132, roofSnowMat);
  drawMesh(cyl, 500, 250, schoolZ + 76, Math.PI * 0.5, 0, 0, 56, 5, 56, {
    albedo: [0.94, 0.92, 0.88],
    roughness: 0.65,
    metalness: 0.0,
    sss: 0.0,
    normalScale: 0.08,
    tex: tex.concrete,
    texWeight: 0.08,
  });
  const handMat: MaterialSpec = {
    albedo: [0.14, 0.16, 0.2],
    roughness: 0.5,
    metalness: 0.2,
    sss: 0,
    normalScale: 0,
    tex: tex.concrete,
    texWeight: 0,
  };
  drawMesh(box, 500, 258, schoolZ + 79.5, 0, 0, 0, 3.2, 18, 2.0, handMat);
  drawMesh(box, 506, 249, schoolZ + 79.5, 0, 0, -1.1, 3.6, 13, 2.0, handMat);

  // 左右の外周板塀＋雪笠
  const woodFenceMat: MaterialSpec = {
    albedo: [pal.tree[0] * 1.12, pal.tree[1] * 1.12, pal.tree[2] * 1.12],
    roughness: 0.88,
    metalness: 0.0,
    sss: 0.0,
    normalScale: 0.6,
    tex: tex.wood,
    uvScale: 8,
  };
  drawMesh(box, -16, 26, 240, 0, 0, 0, 12, 52, 820, woodFenceMat);
  drawMesh(box, -16, 54, 240, 0, 0, 0, 16, 5, 824, roofSnowMat);
  drawMesh(box, 1016, 26, 240, 0, 0, 0, 12, 52, 820, woodFenceMat);
  drawMesh(box, 1016, 54, 240, 0, 0, 0, 16, 5, 824, roofSnowMat);

  // 冬の裸木（Y字分岐）
  const treeMat: MaterialSpec = {
    albedo: pal.tree,
    roughness: 0.91,
    metalness: 0.0,
    sss: 0.0,
    normalScale: 0.65,
    tex: tex.wood,
    uvScale: 3,
  };
  const treePositions: Array<[number, number, number]> = [
    [40, -60, 145], [130, -100, 125], [880, -90, 130], [965, -50, 155],
    [-55, 110, 135], [1055, 140, 138], [-55, 360, 128], [1055, 380, 132],
  ];
  for (const [tx, tz, th] of treePositions) {
    drawMesh(cyl, tx, th * 0.34, tz, 0, 0, 0, th * 0.09, th * 0.68, th * 0.09, treeMat);
    drawMesh(cyl, tx - th * 0.14, th * 0.72, tz, 0, 0, 0.55, th * 0.05, th * 0.42, th * 0.05, treeMat);
    drawMesh(cyl, tx + th * 0.15, th * 0.75, tz, 0, 0, -0.5, th * 0.045, th * 0.4, th * 0.045, treeMat);
    drawMesh(box, tx - th * 0.14, th * 0.8, tz, 0, 0, 0.55, th * 0.04, 3, th * 0.25, roofSnowMat);
  }
}

export function drawCastlesAndWallsGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  clock: number
): void {
  const box = meshes.box;
  const cyl = meshes.cylinder;
  const wave = Math.sin(clock * 3.1) * 0.14;

  const snowCastleMat: MaterialSpec = {
    albedo: pal.lit,
    roughness: 0.68,
    metalness: 0.0,
    sss: 0.24,
    normalScale: 0.5,
    tex: tex.wall,
    uvScale: 6,
    texWeight: 0.65,
  };

  // 敵雪の城（5連胸壁＋左右角塔＋大旗）
  const ec = state.enemyCastle;
  const eHpR = Math.max(0, ec.hp / Math.max(1, ec.maxHp));
  drawMesh(box, ec.x, 26, ec.y, 0, 0, 0, ec.width * 0.86, 52, 42, {
    ...snowCastleMat,
    albedo: eHpR > 0.35 ? pal.lit : [0.76, 0.8, 0.86],
  });
  for (let i = 0; i < 5; i++) {
    const mx = ec.x - 220 + i * 110;
    drawMesh(box, mx, 64, ec.y, 0, 0, 0, 62, 26, 44, snowCastleMat);
  }
  drawMesh(box, ec.x - 295, 48, ec.y, 0, 0, 0, 56, 96, 56, snowCastleMat);
  drawMesh(box, ec.x + 295, 48, ec.y, 0, 0, 0, 56, 96, 56, snowCastleMat);
  drawMesh(cyl, ec.x, 98, ec.y, 0, 0, 0, 3.5, 62, 3.5, {
    albedo: [0.22, 0.24, 0.28], roughness: 0.5, metalness: 0.5, sss: 0, normalScale: 0.2, tex: tex.wood,
  });
  drawMesh(box, ec.x + 26, 114, ec.y, 0, wave, 0, 48, 24, 2.5, {
    albedo: [0.137, 0.431, 0.659], roughness: 0.9, metalness: 0, sss: 0.08, normalScale: 0.32, tex: tex.fabric,
  });

  // コの字自軍雪の城（目線高44より低いパラペット高20＋左右本丸櫓タレット）
  const ac = state.allyCastle;
  drawMesh(box, ac.x, 10, ac.y, 0, 0, 0, 650, 20, 14, snowCastleMat);
  drawMesh(box, 175, 10, ac.y + 31, 0, 0, 0, 14, 20, 62, snowCastleMat);
  drawMesh(box, 825, 10, ac.y + 31, 0, 0, 0, 14, 20, 62, snowCastleMat);
  for (const tx of [175, 825]) {
    drawMesh(box, tx, 32, ac.y + 12, 0, 0, 0, 48, 64, 48, snowCastleMat);
    drawMesh(box, tx, 66, ac.y + 12, 0, 0, 0, 56, 8, 56, { ...snowCastleMat, roughness: 0.82 });
    drawMesh(cyl, tx, 84, ac.y + 12, 0, 0, 0, 3, 38, 3, {
      albedo: [0.22, 0.24, 0.28], roughness: 0.5, metalness: 0.5, sss: 0, normalScale: 0.2, tex: tex.wood,
    });
    drawMesh(box, tx + 18, 94, ac.y + 12, 0, -wave, 0, 34, 18, 2.2, {
      albedo: [0.788, 0.251, 0.157], roughness: 0.9, metalness: 0, sss: 0.08, normalScale: 0.32, tex: tex.fabric,
    });
  }

  // 城壁3区画（両軍・物理当たり判定幅210と整合する視覚幅202）
  for (const wall of state.enemyWalls) drawWallSectionGl(drawMesh, meshes, tex, wall, clock);
  for (const wall of state.allyWalls) drawWallSectionGl(drawMesh, meshes, tex, wall, clock);
}

function drawWallSectionGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  wall: CastleWallSection,
  clock: number
): void {
  const box = meshes.box;
  const visW = wall.width - 8;

  if (wall.hp <= 0) {
    drawMesh(box, wall.x, 2.2, wall.y, 0, 0, 0, visW * 0.9, 4.4, 14, {
      albedo: [0.78, 0.83, 0.88], roughness: 0.82, metalness: 0, sss: 0.18, normalScale: 0.5, tex: tex.snow,
    });
    const pulse = 0.2 + Math.sin(clock * 7.5) * 0.15;
    drawMesh(box, wall.x, 1.0, wall.y, 0, 0, 0, visW, 2.0, 6, {
      albedo: [0.722, 0.161, 0.141],
      roughness: 0.6,
      metalness: 0,
      sss: 0,
      normalScale: 0.1,
      tex: tex.concrete,
      emissive: wall.team === "ALLY" ? 0.55 + pulse : 0.28 + pulse * 0.6,
      emissiveColor: wall.team === "ALLY" ? [0.9, 0.2, 0.18] : [0.22, 0.68, 0.95],
    });
    return;
  }

  const hpRatio = Math.max(0, wall.hp / Math.max(1, wall.maxHp));
  const hScale = hpRatio > 0.66 ? 1.0 : hpRatio > 0.33 ? 0.78 : 0.48;
  const wallH = 34 * hScale;

  const lvSpecs: Array<{
    albedo: [number, number, number];
    r: number;
    sss: number;
    n: number;
    tex: TexturePair;
  }> = [
    { albedo: [0.929, 0.949, 0.969], r: 0.68, sss: 0.2, n: 0.55, tex: tex.wall },
    { albedo: [0.839, 0.902, 0.961], r: 0.5, sss: 0.28, n: 0.48, tex: tex.wall },
    { albedo: [0.714, 0.847, 0.949], r: 0.34, sss: 0.38, n: 0.35, tex: tex.ice },
    { albedo: [0.545, 0.788, 0.933], r: 0.22, sss: 0.48, n: 0.24, tex: tex.ice },
  ];
  const spec = lvSpecs[Math.min(3, Math.max(0, wall.reinforceLevel))];

  drawMesh(box, wall.x, wallH * 0.5, wall.y, 0, 0, 0, visW, wallH, 18, {
    albedo: spec.albedo,
    roughness: spec.r,
    metalness: 0.0,
    sss: spec.sss,
    sssTint: wall.reinforceLevel >= 2 ? [0.62, 0.9, 1.0] : [0.86, 0.94, 1.0],
    normalScale: spec.n,
    tex: spec.tex,
    uvScale: 3,
    texWeight: 0.72,
  });

  if (wall.reinforceLevel >= 2) {
    const count = wall.reinforceLevel === 3 ? 8 : 4;
    for (let i = 0; i < count; i++) {
      const ix = wall.x - visW * 0.42 + (i / Math.max(1, count - 1)) * visW * 0.84;
      drawMesh(meshes.cone, ix, wallH + 4, wall.y, Math.PI, 0, 0, 6, 8, 6, {
        albedo: [0.65, 0.88, 0.98],
        roughness: 0.12,
        metalness: 0.0,
        sss: 0.55,
        sssTint: [0.62, 0.9, 1.0],
        normalScale: 0.18,
        tex: tex.ice,
      });
    }
  }
}

export function drawStorageBoxesGl(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette
): void {
  const box = meshes.box;
  const focus = state.player.focusTarget;

  for (const unit of state.allies) {
    const b = getStorageSlotBounds(unit.slotOrder, state.teamSize);
    const cx = b.left + b.width * 0.5;
    const cz = b.top + b.height * 0.5;
    const bw = Math.min(b.width - 12, 120);
    const bd = Math.min(b.height - 12, 56);
    const bh = 22;
    const s = unit.storage;
    const isFocused = focus.kind === "STORAGE" && focus.slotOrder === unit.slotOrder;

    const woodMat: MaterialSpec = {
      albedo: s.hasMelted ? [0.34, 0.24, 0.15] : [0.549, 0.388, 0.247],
      roughness: s.hasMelted ? 0.42 : 0.86,
      metalness: 0.0,
      sss: 0.0,
      normalScale: 0.6,
      tex: tex.wood,
      uvScale: 2,
      emissive: isFocused ? 0.22 : 0.0,
      emissiveColor:
        state.selectedTool === "RUB_WARM"
          ? [0.95, 0.45, 0.15]
          : state.selectedTool === "FAN_COOL"
            ? [0.25, 0.72, 0.98]
            : [0.16, 0.75, 0.48],
    };

    drawMesh(box, cx, 2, cz, 0, 0, 0, bw, 4, bd, woodMat);
    drawMesh(box, cx, bh * 0.5, cz - bd * 0.5 + 2, 0, 0, 0, bw, bh, 4, woodMat);
    drawMesh(box, cx, bh * 0.5, cz + bd * 0.5 - 2, 0, 0, 0, bw, bh, 4, woodMat);
    drawMesh(box, cx - bw * 0.5 + 2, bh * 0.5, cz, 0, 0, 0, 4, bh, bd, woodMat);
    drawMesh(box, cx + bw * 0.5 - 2, bh * 0.5, cz, 0, 0, 0, 4, bh, bd, woodMat);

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

    drawMesh(box, cx, bh * 0.5, cz + bd * 0.5 + 0.8, 0, 0, 0, bw * 0.5, 6, 1.4, {
      albedo: hexToRgbGl(unit.accentColor),
      roughness: 0.72,
      metalness: 0,
      sss: 0,
      normalScale: 0.1,
      tex: tex.fabric,
      texWeight: 0.25,
    });
  }
}
