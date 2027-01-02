import { getFortressStyleFs } from "../../model/FortressStyleCatalog.js";
import { deriveWallPhysicsPf } from "../../model/PayloadFieldEngine.js";
import { CastleWallSection, GameUiState, MeltPuddle, SnowCastle } from "../../model/types.js";
import { DrawMeshFn, GlStagePalette, MaterialSpec } from "./GlMaterials.js";
import { ProceduralTextureSet } from "./ProceduralTextures.js";
import { BasicMeshLibrary } from "./SceneMeshes.js";

/**
 * 過剰要塞（fortressStage 0〜5）・スタイル別造形（AGGRESSIVE/FORTIFIED/BALANCED）・
 * 溶け水たまり（SSR明示反射対象）を描画する専用レンダラー
 * - 高架氷アーチ回廊の下端を y>=64 に保ち、一人称視線高 44 を絶対に遮らない
 * - 紙/雪/木は reflectivity=0.0 維持、氷=0.58..0.86、溶け水=0.85..0.94
 */
export function drawFortressStructureFr(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  clock: number
): void {
  drawOneCastleFr(drawMesh, meshes, tex, state.enemyCastle, state.enemyWalls, pal, clock, true);
  drawOneCastleFr(drawMesh, meshes, tex, state.allyCastle, state.allyWalls, pal, clock, false);
  drawWallMeltPoolsFr(drawMesh, meshes, tex, state.meltPuddles);
}

/** 城壁直前・直下に広がる溶け水たまり薄盤（SSR最優先反射対象） */
export function drawWallMeltPoolsFr(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  puddles: readonly MeltPuddle[]
): void {
  for (const p of puddles) {
    if (p.waterMass < 0.8) continue;
    const poolMat: MaterialSpec = {
      albedo: [0.18, 0.36, 0.56],
      roughness: 0.04,
      metalness: 0.0,
      sss: 0.14,
      sssTint: [0.55, 0.84, 1.0],
      sheen: 0.0,
      cavityStrength: 0.2,
      normalScale: 0.18,
      tex: tex.slush,
      uvScale: 2.0,
      texWeight: 0.22,
      reflectivity: 0.92,
      waterRipple: 1.0,
    };
    drawMesh(meshes.cylinder, p.x, 0.72, p.y, 0, 0, 0, p.radius * 2.15, 0.85, p.radius * 1.25, poolMat);
    // 縁の薄い水膜リング
    drawMesh(meshes.cylinder, p.x + 12, 0.52, p.y + 6, 0, 0.2, 0, p.radius * 1.55, 0.55, p.radius * 0.92, {
      ...poolMat,
      roughness: 0.06,
      reflectivity: 0.87,
    });
  }
}

function drawOneCastleFr(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  castle: SnowCastle,
  walls: readonly CastleWallSection[],
  pal: GlStagePalette,
  clock: number,
  isEnemy: boolean
): void {
  const box = meshes.box;
  const cyl = meshes.cylinder;
  const cone = meshes.cone;
  const stage = castle.fortressStage;
  const styleId = castle.fortressStyle;
  const style = getFortressStyleFs(styleId);
  const cx = castle.x;
  const cz = castle.y;
  const zSign = isEnemy ? 1 : -1;

  // Stage ごとの氷マテリアル連続パラメータ（濃い氷藍〜シアン高反射で空バックに鮮やかに抜ける）
  const iceMix = Math.min(1, stage / 5);
  const iceMat: MaterialSpec = {
    albedo: [0.22 + iceMix * 0.04, 0.58 + iceMix * 0.08, 0.88],
    roughness: 0.15 - iceMix * 0.09,
    metalness: 0.0,
    sss: 0.35 + iceMix * 0.2,
    sssTint: [0.45, 0.82, 1.0],
    sheen: 0.0,
    cavityStrength: 0.55,
    normalScale: 0.28,
    tex: tex.ice,
    uvScale: 3.0,
    texWeight: 0.58,
    emissive: stage >= 5 ? 0.06 : 0.02,
    emissiveColor: [0.16, 0.58, 0.9],
    reflectivity: 0.6 + iceMix * 0.26,
    iceFlag: 1.0,
  };
  const woodMat: MaterialSpec = {
    albedo: [0.55, 0.39, 0.24],
    roughness: 0.84,
    metalness: 0.0,
    sss: 0.0,
    cavityStrength: 0.78,
    normalScale: 0.6,
    tex: tex.wood,
    uvScale: 2.5,
    reflectivity: 0.0,
  };
  const snowMat: MaterialSpec = {
    albedo: pal.lit,
    roughness: 0.82,
    metalness: 0.0,
    sss: 0.26,
    sheen: 0.22,
    cavityStrength: 0.5,
    normalScale: 0.4,
    tex: tex.snow,
    uvScale: 3.0,
    reflectivity: 0.0,
  };
  const lanternGlow: MaterialSpec = {
    albedo: [1.0, 0.72, 0.36],
    roughness: 0.3,
    metalness: 0.0,
    sss: 0.0,
    normalScale: 0.0,
    tex: tex.paper,
    texWeight: 0.1,
    emissive: 1.4,
    emissiveColor: [1.0, 0.62, 0.24],
    reflectivity: 0.0,
  };

  // --- スタイル別の配置台座（高台・掩体壕）---
  for (const slot of style.slots) {
    if (slot.elevation <= 0) continue;
    const sz = (isEnemy ? 88 - slot.yOffset : 278 + slot.yOffset);
    const platMat = styleId === "FORTIFIED" ? iceMat : woodMat;
    drawMesh(box, slot.x, slot.elevation * 0.5, sz, 0, 0, 0, 42, slot.elevation, 34, platMat, false, true);
    if (styleId === "AGGRESSIVE") {
      // カタパルト高台の木組みアーム＆黄赤テープ縁
      drawMesh(box, slot.x, slot.elevation + 1.2, sz + zSign * 16, 0, 0, 0, 44, 2.4, 3.2, {
        albedo: [0.85, 0.29, 0.12], roughness: 0.75, metalness: 0, sss: 0, normalScale: 0.2, tex: tex.tape, reflectivity: 0.0,
      });
    }
  }

  // --- スタイル別の象徴造形 ---
  if (styleId === "AGGRESSIVE") {
    // 巨大スプーン式雪玉カタパルトアーム（左右2基）
    const swing = Math.sin(clock * 2.2 + (isEnemy ? 1 : 0)) * 0.18;
    for (const sx of [cx - 235, cx + 235]) {
      drawMesh(box, sx, 46, cz + zSign * 26, -0.45 + swing, 0, 0, 8, 52, 6, woodMat, false, true);
      drawMesh(meshes.craft.polyBucket, sx, 72, cz + zSign * 18, 0.2 + swing, 0, 0, 18, 12, 18, {
        albedo: [0.22, 0.48, 0.74], roughness: 0.34, metalness: 0, sss: 0.12, normalScale: 0.2, tex: tex.poly, reflectivity: 0.15,
      });
    }
  } else if (styleId === "FORTIFIED") {
    // 多角氷稜堡（斜め45°に突き出す厚氷バスティオン）
    for (const sx of [cx - 295, cx + 295]) {
      drawMesh(box, sx, 38, cz + zSign * 30, 0, Math.PI * 0.25, 0, 62, 76, 62, iceMat, false, true);
    }
  }

  // --- 城壁3区画の Stage 1+ 追加工作ディテール ---
  for (const wall of walls) {
    if (wall.hp <= 0) continue;
    const wm = deriveWallPhysicsPf(wall);
    const visW = wall.width - 8;
    const wallTopY = wall.hp / Math.max(1, wall.maxHp) > 0.66 ? 34 : 26;

    // クレネル銃眼（Stage 1+ または氷高比率）
    if (stage >= 1 || wm.iceFraction > 0.2) {
      const crenelMat = wm.iceFraction > 0.35 ? iceMat : snowMat;
      for (let i = -2; i <= 2; i++) {
        drawMesh(box, wall.x + i * 38, wallTopY + 5, wall.y, 0, 0, 0, 18, 10, 14, crenelMat, false, true);
      }
    }

    // 氷バットレス（控え壁、Stage 2+ または氷壁）
    if (stage >= 2 || wm.iceFraction > 0.4) {
      for (const side of [-1, 1]) {
        drawMesh(
          box,
          wall.x + side * (visW * 0.36),
          14,
          wall.y + zSign * 14,
          zSign * 0.62,
          0,
          0,
          12,
          30,
          16,
          iceMat,
          false,
          true
        );
      }
    }
  }

  // --- Stage 1+: 雪玉ピラミッド（左右翼）---
  if (stage >= 1) {
    const layers = stage >= 3 ? 3 : 2;
    for (const px of [cx - 335, cx + 335]) {
      const pz = cz + zSign * 44;
      for (let ly = 0; ly < layers; ly++) {
        const n = layers - ly;
        for (let ix = 0; ix < n; ix++) {
          const ox = (ix - (n - 1) * 0.5) * 11;
          drawMesh(meshes.craft.gripBall, px + ox, 5.5 + ly * 9.5, pz, 0, 0, 0, 10.5, 10.5, 10.5, snowMat);
        }
      }
    }
  }

  // --- Stage 2+: 要塞ランタン（暖色2500K光源の見た目）---
  if (stage >= 2 || isEnemy) {
    const lxOff = isEnemy ? [220, 780] : [182, 818];
    const lz = isEnemy ? cz + 26 : cz + 12;
    const ly = isEnemy ? 62 : 58;
    for (const lx of lxOff) {
      drawMesh(box, lx, ly - 5, lz, 0, 0, 0, 11, 2, 11, woodMat);
      drawMesh(box, lx, ly, lz, 0, 0, 0, 8, 9, 8, lanternGlow);
      drawMesh(box, lx, ly + 5.5, lz, 0, 0, 0, 12, 2.2, 12, woodMat);
    }
  }

  // --- Stage 4+: 一人称視線高44を跨ぐ高架氷アーチ回廊（下端 y>=64 〜 115）---
  if (stage >= 4) {
    const archZ = isEnemy ? cz + 16 : cz + 12;
    const span = 295;
    const segs = 11;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const ang = Math.PI * t;
      const ax = cx + Math.cos(ang) * span;
      const ay = 66 + Math.sin(ang) * 44; // 中央下端 >= 64 を厳守（視線高44クリアランス確保）
      const rotZ = ang - Math.PI * 0.5;
      drawMesh(box, ax, ay, archZ, 0, 0, rotZ, 54, 15, 28, iceMat, false, true);
    }
    // 上部の透明氷欄干・槍旗
    drawMesh(box, cx, 116, archZ, 0, 0, 0, 440, 6, 30, iceMat, false, true);
    for (let i = -3; i <= 3; i++) {
      drawMesh(box, cx + i * 64, 126, archZ, 0, 0, 0, 16, 14, 12, iceMat, false, true);
    }
    // 左右支柱角塔のかさ上げ（視線外側のみ）
    for (const tx of [cx - 295, cx + 295]) {
      drawMesh(box, tx, 60, archZ, 0, 0, 0, 56, 120, 56, iceMat, false, true);
    }
  }

  // --- Stage 5: 双頭氷晶尖塔（高さ 115〜188、完全過剰SSR反射）---
  if (stage >= 5) {
    const spireZ = isEnemy ? cz + 12 : cz + 12;
    const spireXs = [cx - 185, cx + 185];
    for (const sx of spireXs) {
      drawMesh(cyl, sx, 134, spireZ, 0, clock * 0.08, 0, 34, 48, 34, iceMat, false, true);
      drawMesh(cone, sx, 174, spireZ, 0, 0, 0, 36, 46, 36, iceMat, false, true);
      // 斜め結晶クラスタ
      drawMesh(cone, sx - 20, 142, spireZ + 8, 0.25, 0.4, 0.55, 16, 34, 16, iceMat);
      drawMesh(cone, sx + 22, 140, spireZ - 6, -0.2, -0.3, -0.5, 14, 30, 14, iceMat);
    }
    // 中央王冠クリスタル
    drawMesh(cone, cx, 146, spireZ, 0, clock * 0.2, 0, 26, 44, 26, {
      ...iceMat,
      roughness: 0.06,
      reflectivity: 0.88,
      emissive: 0.16,
    });
  }
}
