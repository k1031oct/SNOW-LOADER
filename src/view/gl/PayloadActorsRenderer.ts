import { ActivePayload, GameUiState } from "../../model/types.js";
import { DrawDecalFn } from "./CraftPropsRenderer.js";
import { DrawMeshFn, GlStagePalette, MaterialSpec } from "./GlMaterials.js";
import { ProceduralTextureSet } from "./ProceduralTextures.js";
import { BasicMeshLibrary } from "./SceneMeshes.js";

/**
 * 無法ペイロード4種の工作 3D 造形レンダラー（03-art-design.md §4 準拠）
 * - Pass 1 (opaque=true): MRT G-Buffer へ不透明本体を描画（大氷玉はスリット結晶コアで不透明両立）
 * - Pass 3 (opaque=false): 火炎ドローン二重火炎コーンなど透過/加算演出を描画
 */
export function drawActivePayloadsPa(
  drawMesh: DrawMeshFn,
  drawDecal: DrawDecalFn | null,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  state: GameUiState,
  pal: GlStagePalette,
  clock: number,
  opaquePass: boolean
): void {
  for (const p of state.activePayloads) {
    if (opaquePass) {
      if (drawDecal) {
        drawDecal(p.x, 0.28, p.y, 26, 26, 0.3);
      }
      if (p.kind === "EXPLOSIVE_SNOWBALL") drawExplosivePa(drawMesh, meshes, tex, p, pal, clock);
      else if (p.kind === "SNOW_EATER_PUPPY") drawPuppyPa(drawMesh, meshes, tex, p, pal, clock);
      else if (p.kind === "FLAME_DRONE") drawFlameDroneOpaquePa(drawMesh, meshes, tex, p, clock);
      else drawSuperIceBallPa(drawMesh, meshes, tex, p, clock);
    } else if (p.kind === "FLAME_DRONE" && p.isAttackingWall) {
      drawFlameDroneJetPa(drawMesh, meshes, tex, p, clock);
    }
  }
}

function drawExplosivePa(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  p: ActivePayload,
  pal: GlStagePalette,
  clock: number
): void {
  const py = Math.max(8, p.z * 0.72 + 12);
  drawMesh(meshes.craft.gripBall, p.x, py, p.y, clock * 3, clock * 2, 0, 17, 17, 17, {
    albedo: pal.lit, roughness: 0.58, metalness: 0, sss: 0.24, sheen: 0.14, normalScale: 0.45, tex: tex.packedSnow, reflectivity: 0.0,
  }, false, true);

  // 赤画用紙ダイナマイト筒×2（十字留め）
  const redPaper: MaterialSpec = {
    albedo: [0.8, 0.16, 0.14], roughness: 0.91, metalness: 0, sss: 0.08, sheen: 0.26, normalScale: 0.34, tex: tex.paper, reflectivity: 0.0,
  };
  drawMesh(meshes.cylinder, p.x + 5, py + 4, p.y, 0.4, 0.3, 0.5, 5.5, 18, 5.5, redPaper);
  drawMesh(meshes.cylinder, p.x - 5, py + 3, p.y, -0.3, -0.2, -0.5, 5.5, 18, 5.5, redPaper);
  // 布ガムテープ帯
  drawMesh(meshes.box, p.x, py, p.y, 0, clock * 2, 0, 19, 3.8, 19, {
    albedo: [0.76, 0.72, 0.6], roughness: 0.64, metalness: 0, sss: 0, normalScale: 0.36, tex: tex.tape, reflectivity: 0.0,
  });
  // 導火線火花
  const pulse = 0.8 + Math.sin(clock * 40) * 0.4;
  drawMesh(meshes.sphere, p.x, py + 13, p.y, 0, 0, 0, 4.5 * pulse, 4.5 * pulse, 4.5 * pulse, {
    albedo: [1.0, 0.85, 0.4], roughness: 0.4, metalness: 0, sss: 0, normalScale: 0, tex: tex.paper, texWeight: 0, emissive: 1.4, emissiveColor: [1.0, 0.65, 0.2], reflectivity: 0.0,
  });
}

function drawPuppyPa(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  p: ActivePayload,
  pal: GlStagePalette,
  clock: number
): void {
  const py = Math.max(8, p.z);
  const face = p.team === "ALLY" ? Math.PI : 0;
  const chompNod = p.isAttackingWall ? Math.sin(clock * 28) * 0.42 : Math.sin(clock * 9) * 0.1;
  const wag = Math.sin(clock * 20) * 0.5;

  const feltBrown: MaterialSpec = {
    albedo: [0.62, 0.4, 0.22], roughness: 0.94, metalness: 0, sss: 0, sheen: 0.62, cavityStrength: 0.85, normalScale: 0.6, tex: tex.wool, reflectivity: 0.0,
  };
  const feltCream: MaterialSpec = {
    ...feltBrown, albedo: [0.94, 0.89, 0.8],
  };
  const snowShell: MaterialSpec = {
    albedo: pal.lit, roughness: 0.88, metalness: 0, sss: 0.3, sheen: 0.28, normalScale: 0.38, tex: tex.snow, reflectivity: 0.0,
  };

  // 雪殻スーツ（胴体を包む）
  drawMesh(meshes.craft.gripBall, p.x, py + 4, p.y, 0, face, 0, 22, 16, 20, snowShell, false, true);
  // フェルト茶白子犬ボディ＆丸頭
  const fwdZ = p.team === "ALLY" ? -8 : 8;
  drawMesh(meshes.box, p.x, py + 7, p.y + fwdZ * 0.3, 0, face, 0, 12, 11, 14, feltBrown, false, true);
  drawMesh(meshes.sphere, p.x, py + 13, p.y + fwdZ, chompNod, face, 0, 14, 13, 14, feltCream, false, true);
  // 焦茶垂れ耳×2
  drawMesh(meshes.box, p.x - 7.5, py + 13, p.y + fwdZ, chompNod, face, 0.35 + wag * 0.15, 3.8, 9.5, 5.2, feltBrown);
  drawMesh(meshes.box, p.x + 7.5, py + 13, p.y + fwdZ, chompNod, face, -0.35 - wag * 0.15, 3.8, 9.5, 5.2, feltBrown);
  // マズル＋ボタン鼻＋丸目
  const noseZ = p.y + fwdZ + (p.team === "ALLY" ? -7.2 : 7.2);
  drawMesh(meshes.sphere, p.x, py + 11.5, noseZ, 0, 0, 0, 3.2, 2.8, 3.2, {
    albedo: [0.08, 0.08, 0.1], roughness: 0.22, metalness: 0, sss: 0, normalScale: 0, tex: tex.poly, texWeight: 0.1, reflectivity: 0.25,
  });
  // 振りしっぽ
  drawMesh(meshes.cylinder, p.x + wag * 4, py + 12, p.y - fwdZ * 0.85, 0.4, face, wag, 3.2, 9.5, 3.2, feltBrown);
}

function drawFlameDroneOpaquePa(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  p: ActivePayload,
  clock: number
): void {
  const py = p.z;
  const yaw = p.team === "ALLY" ? Math.PI : 0;
  const cardboardMat: MaterialSpec = {
    albedo: [0.68, 0.54, 0.38], roughness: 0.89, metalness: 0, sss: 0, cavityStrength: 0.72, normalScale: 0.52, tex: tex.cardboard, reflectivity: 0.0,
  };
  const steelMat: MaterialSpec = {
    albedo: [0.58, 0.62, 0.68], roughness: 0.28, metalness: 0.85, sss: 0, normalScale: 0.22, tex: tex.steel, reflectivity: 0.36,
  };
  const tankMat: MaterialSpec = {
    albedo: [0.77, 0.15, 0.12], roughness: 0.3, metalness: 0, sss: 0, normalScale: 0.16, tex: tex.poly, reflectivity: 0.2,
  };
  const brassMat: MaterialSpec = {
    albedo: [0.81, 0.63, 0.26], roughness: 0.24, metalness: 0.9, sss: 0, normalScale: 0.18, tex: tex.steel, reflectivity: 0.42,
  };

  // 段ボールコア胴体＋十字ガムテープ
  drawMesh(meshes.box, p.x, py, p.y, 0, yaw, 0, 22, 11, 18, cardboardMat, false, true);
  drawMesh(meshes.box, p.x, py + 5.7, p.y, 0, yaw, 0, 22.5, 1.0, 4.0, {
    albedo: [0.78, 0.73, 0.6], roughness: 0.64, metalness: 0, sss: 0, normalScale: 0.3, tex: tex.tape, reflectivity: 0.0,
  });
  // X字4本アーム＆回転プロペラ4基
  const arms: Array<[number, number]> = [[-14, -12], [14, -12], [-14, 12], [14, 12]];
  for (const [ax, az] of arms) {
    drawMesh(meshes.cylinder, p.x + ax * 0.5, py + 2, p.y + az * 0.5, Math.PI * 0.5, Math.atan2(ax, az), 0, 2.2, 22, 2.2, steelMat);
    drawMesh(meshes.box, p.x + ax, py + 5, p.y + az, 0, clock * 28, 0, 14, 1.2, 2.4, steelMat);
  }
  // 腹下赤燃料タンク＆真鍮ノズル
  const nz = p.y + (p.team === "ALLY" ? -14 : 14);
  drawMesh(meshes.cylinder, p.x, py - 9, p.y, Math.PI * 0.5, 0, 0, 10.4, 16, 10.4, tankMat, false, true);
  drawMesh(meshes.cone, p.x, py - 9, nz, p.team === "ALLY" ? -Math.PI * 0.5 : Math.PI * 0.5, 0, 0, 6.5, 10, 6.5, brassMat);
}

function drawFlameDroneJetPa(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  p: ActivePayload,
  clock: number
): void {
  const dirZ = p.team === "ALLY" ? -1 : 1;
  const flick = 1.0 + Math.sin(clock * 46) * 0.16;
  drawMesh(meshes.cone, p.x, p.z - 22, p.y + dirZ * 32, dirZ * -0.95, 0, 0, 18 * flick, 46 * flick, 18 * flick, {
    albedo: [1.0, 0.39, 0.1], roughness: 0.4, metalness: 0, sss: 0, normalScale: 0, tex: tex.paper, texWeight: 0, alpha: 0.62, emissive: 1.8, emissiveColor: [1.0, 0.4, 0.08], reflectivity: 0.0,
  });
  drawMesh(meshes.cone, p.x, p.z - 16, p.y + dirZ * 24, dirZ * -0.95, 0, 0, 10 * flick, 28 * flick, 10 * flick, {
    albedo: [1.0, 0.95, 0.68], roughness: 0.3, metalness: 0, sss: 0, normalScale: 0, tex: tex.paper, texWeight: 0, alpha: 0.78, emissive: 2.2, emissiveColor: [1.0, 0.9, 0.5], reflectivity: 0.0,
  });
}

function drawSuperIceBallPa(
  drawMesh: DrawMeshFn,
  meshes: BasicMeshLibrary,
  tex: ProceduralTextureSet,
  p: ActivePayload,
  clock: number
): void {
  const py = Math.max(14, p.z * 0.78 + 14);
  const iceShell: MaterialSpec = {
    albedo: [0.6, 0.88, 1.0],
    roughness: 0.06,
    metalness: 0.0,
    sss: 0.65,
    sssTint: [0.5, 0.9, 1.0],
    normalScale: 0.18,
    tex: tex.ice,
    uvScale: 2.5,
    texWeight: 0.45,
    emissive: 0.14,
    emissiveColor: [0.25, 0.78, 1.0],
    reflectivity: 0.86,
    iceFlag: 1.0,
  };
  const coreMat: MaterialSpec = {
    ...iceShell,
    emissive: 0.65,
    reflectivity: 0.92,
    albedo: [0.45, 0.9, 1.0],
  };
  // 不透明 MRT 整合: スリット隙間付き外殻＋高輝度結晶コア
  drawMesh(meshes.craft.gripBall, p.x, py, p.y, clock * 1.4, clock * 2.1, 0, 32, 32, 32, iceShell, false, true);
  drawMesh(meshes.box, p.x, py, p.y, -clock * 2.2, clock * 2.8, Math.PI * 0.25, 24, 24, 24, coreMat);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + clock * 1.4;
    drawMesh(
      meshes.cone,
      p.x + Math.cos(ang) * 16,
      py + Math.sin(ang * 2) * 5,
      p.y + Math.sin(ang) * 16,
      0.5,
      -ang,
      Math.PI * 0.35,
      8,
      14,
      8,
      iceShell
    );
  }
}
