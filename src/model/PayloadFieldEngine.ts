import { SnowPhysicsEngine } from "./SnowPhysicsEngine.js";
import {
  CastleWallSection,
  FortressStageLevel,
  MeltPuddle,
  WallPhysicsMetrics,
} from "./types.js";

/** 微小安定化定数 */
const EPS_PF = 1e-4;
/** 過剰要塞化段階の昇格しきい値（02-game-design.md §3.2 仮置き） */
const STAGE_THRESHOLDS_PF: readonly number[] = [0, 0.95, 2.2, 3.8, 5.6, 7.6];
/** 降格ヒステリシス幅 */
const STAGE_HYSTERESIS_PF = 0.25;
/** 子犬の機械的噛み切り上限硬度（仮置き） */
export const PUPPY_BITE_HARDNESS_CAP_PF = 0.95;

/**
 * 空間物質場エンジン（相性表ゼロ・連続物理演算のみで創発相性を生む正本エンジン）
 * - 城壁の正本4変数: snowMass, iceMass, meltWaterMass, temperatureC
 * - 導出物性: 空隙率 ε、多孔質熱浸透係数 κ、脆性破壊係数 β、実効硬度 H
 * - 融解・再凍結しきい値は SnowPhysicsEngine の定数を共有（二重定義禁止）
 */
export function initWallMaterialPf(
  wall: CastleWallSection,
  initialIceRatio: number,
  ambientTempC: number
): void {
  const clampedIce = clampPf(initialIceRatio, 0, 0.85);
  const hp = Math.max(0, wall.hp);
  wall.iceMass = hp * clampedIce;
  wall.snowMass = hp * (1 - clampedIce);
  wall.meltWaterMass = 0;
  wall.temperatureC = ambientTempC;
}

/**
 * 既存コードや単体テストが wall.hp を直接書き換えた場合でも、物質場質量を整合させる単一同期ゲート
 */
export function syncWallMassWithHpPf(
  wall: CastleWallSection,
  iceRatioBonus = 0
): void {
  const currentSolid = Math.max(0, wall.snowMass) + Math.max(0, wall.iceMass);
  const targetHp = clampPf(wall.hp, 0, wall.maxHp);

  if (targetHp <= 0) {
    wall.snowMass = 0;
    wall.iceMass = 0;
    wall.hp = 0;
    return;
  }

  if (Math.abs(currentSolid - targetHp) < 0.01) {
    return;
  }

  if (currentSolid <= EPS_PF) {
    const iceRatio = clampPf(iceRatioBonus, 0, 0.85);
    wall.iceMass = targetHp * iceRatio;
    wall.snowMass = targetHp * (1 - iceRatio);
    return;
  }

  if (targetHp < currentSolid) {
    // 削減時は現在比率を保ったまま縮小
    const ratio = targetHp / currentSolid;
    wall.snowMass *= ratio;
    wall.iceMass *= ratio;
  } else {
    // 増加（構築・補強）時は bonus を考慮して氷/雪へ加算
    const added = targetHp - currentSolid;
    const iceShare = clampPf(iceRatioBonus, 0, 0.85);
    wall.iceMass += added * iceShare;
    wall.snowMass += added * (1 - iceShare);
  }
}

/**
 * 氷雪補強時に総質量を保ったまま氷比率を押し上げる（上限 0.85）
 */
export function enrichWallIceRatioPf(wall: CastleWallSection, boostAmount: number): void {
  const total = Math.max(0, wall.snowMass) + Math.max(0, wall.iceMass);
  if (total <= EPS_PF || boostAmount <= 0) return;
  const maxIce = total * 0.85;
  const convert = Math.min(wall.snowMass, Math.max(0, maxIce - wall.iceMass), total * boostAmount);
  wall.snowMass -= convert;
  wall.iceMass += convert;
}

/**
 * 壁区画の正本4変数から連続物性を導出する（単一正本計算・相性分岐ゼロ）
 */
export function deriveWallPhysicsPf(wall: CastleWallSection): WallPhysicsMetrics {
  const snow = Math.max(0, wall.snowMass);
  const ice = Math.max(0, wall.iceMass);
  const water = Math.max(0, wall.meltWaterMass);
  const solidMass = snow + ice;
  const totalMass = solidMass + water;

  const iceFraction = solidMass > EPS_PF ? ice / solidMass : 0;
  const waterFraction = totalMass > EPS_PF ? water / totalMass : 0;

  // 空隙率 ε: 雪は多孔質(0.68)、氷は緻密(0.04)、溶け水が隙間を埋める
  const porosity = clampPf(
    0.04 * iceFraction + 0.68 * (1 - iceFraction) - 0.55 * waterFraction,
    0.02,
    0.78
  );

  // 多孔質熱浸透係数 κ: 高空隙の雪ほど熱風が内部浸透する
  const thermalConductivity = 0.12 + 1.33 * Math.pow(porosity, 1.15);

  // 脆性破壊係数 β: 低空隙×高氷分率×極寒ほど衝撃で粉々に割れる
  const coldFactor = clampPf(1.0 + Math.max(0, -wall.temperatureC) / 14.0, 1.0, 1.5);
  const brittleness =
    (0.18 + 2.42 * (1 - porosity) * Math.pow(iceFraction, 0.9)) * coldFactor;

  // 実効硬度 H: 氷×低温ほど硬く、含水で軟化
  const hardness = clampPf(
    0.22 +
      1.38 * iceFraction * (1 - porosity) * (1 + Math.max(0, -wall.temperatureC) / 20.0) -
      0.18 * waterFraction,
    0.1,
    1.8
  );

  return {
    solidMass,
    iceFraction,
    waterFraction,
    porosity,
    thermalConductivity,
    brittleness,
    hardness,
  };
}

/**
 * 熱流束の連続応答（火炎ドローン等）：多孔質熱浸透 κ に応じて雪が急速融解し溶け水が増加
 * 返り値: 融解した質量
 */
export function applyHeatFluxPf(
  wall: CastleWallSection,
  heatFlux: number,
  tempRisePerSec: number,
  dt: number
): number {
  if (heatFlux <= 0 || dt <= 0) return 0;
  syncWallMassWithHpPf(wall);
  const m = deriveWallPhysicsPf(wall);
  wall.temperatureC = clampPf(wall.temperatureC + tempRisePerSec * dt, -20, 90);
  if (m.solidMass <= EPS_PF) return 0;

  const latentEff = 1.0 + 0.35 * m.iceFraction;
  const meltMass = Math.min(m.solidMass, (heatFlux * m.thermalConductivity * dt) / latentEff);
  removeSolidMassRatioPf(wall, meltMass, m.iceFraction);
  wall.meltWaterMass += meltMass;
  commitSolidHpPf(wall);
  return meltMass;
}

/**
 * 爆風衝撃圧の連続応答（爆薬入り雪玉・大氷玉）：低空隙の氷ほど脆性破壊係数 β で大破砕
 * 返り値: 破砕除去された質量
 */
export function applyBlastPressurePf(
  wall: CastleWallSection,
  blastPressure: number,
  tempPulseC: number
): number {
  if (blastPressure <= 0) return 0;
  syncWallMassWithHpPf(wall);
  const m = deriveWallPhysicsPf(wall);
  wall.temperatureC = clampPf(wall.temperatureC + tempPulseC, -20, 90);
  if (m.solidMass <= EPS_PF) return 0;

  const shatterMass = Math.min(m.solidMass, blastPressure * (0.28 + 1.0 * m.brittleness));
  removeSolidMassRatioPf(wall, shatterMass, m.iceFraction);
  commitSolidHpPf(wall);
  return shatterMass;
}

/**
 * 機械的摂食の連続応答（雪食い子犬）：実効硬度 H に応じて柔らかい雪基質だけを食べる
 * 返り値: 摂食除去された質量
 */
export function applyScoopFluxPf(
  wall: CastleWallSection,
  scoopFlux: number,
  dt: number,
  hardnessCap = PUPPY_BITE_HARDNESS_CAP_PF
): number {
  if (scoopFlux <= 0 || dt <= 0) return 0;
  syncWallMassWithHpPf(wall);
  const m = deriveWallPhysicsPf(wall);
  if (m.solidMass <= EPS_PF) return 0;

  const biteEff = Math.pow(Math.max(0, 1 - m.hardness / Math.max(0.1, hardnessCap)), 1.4);
  const eatMass = Math.min(m.solidMass, scoopFlux * biteEff * dt);
  if (eatMass <= EPS_PF) return 0;

  // 柔らかい雪基質から優先的に削り取り、硬い氷核は残りやすくする
  const snowWeight = 1 - m.iceFraction;
  const iceWeight = m.iceFraction * (0.22 / Math.max(0.22, m.hardness));
  const denom = Math.max(EPS_PF, snowWeight + iceWeight);
  const snowEat = Math.min(wall.snowMass, eatMass * (snowWeight / denom));
  const iceEat = Math.min(wall.iceMass, Math.max(0, eatMass - snowEat));

  wall.snowMass = Math.max(0, wall.snowMass - snowEat);
  wall.iceMass = Math.max(0, wall.iceMass - iceEat);
  commitSolidHpPf(wall);
  return snowEat + iceEat;
}

/**
 * 冷熱パルス（大氷玉等）：温度を急冷し、溶け水の再凍結を促す
 */
export function applyCoolPulsePf(wall: CastleWallSection, tempDeltaC: number): void {
  wall.temperatureC = clampPf(wall.temperatureC + tempDeltaC, -20, 90);
}

/**
 * 1フレームの物質場緩和（外気温度収束・溶け水排水・氷点下での再凍結）
 */
export function stepWallFieldPf(
  wall: CastleWallSection,
  ambientTempC: number,
  dt: number
): void {
  syncWallMassWithHpPf(wall);
  const relax = Math.min(1, dt * 0.14);
  wall.temperatureC += (ambientTempC - wall.temperatureC) * relax;

  // 溶け水の自然排水
  if (wall.meltWaterMass > 0) {
    wall.meltWaterMass = Math.max(0, wall.meltWaterMass * (1 - Math.min(0.5, 0.08 * dt)));
    if (wall.meltWaterMass < 0.05) {
      wall.meltWaterMass = 0;
    }
  }

  // SnowPhysicsEngine.FREEZE_TEMP_C (-1.0℃) 以下で溶け水が連続的に氷へ再凍結
  if (wall.temperatureC <= SnowPhysicsEngine.FREEZE_TEMP_C && wall.meltWaterMass > 0) {
    const freezeMass = Math.min(wall.meltWaterMass, wall.meltWaterMass * 0.22 * dt + 0.15 * dt);
    wall.meltWaterMass = Math.max(0, wall.meltWaterMass - freezeMass);
    if (wall.hp > 0) {
      const freeCap = Math.max(0, wall.maxHp - (wall.snowMass + wall.iceMass));
      wall.iceMass += Math.min(freezeMass, freeCap);
      commitSolidHpPf(wall);
    }
  }
}

/**
 * 壁区画の溶け水質量と MeltPuddle 表示配列を同期する（SSR反射用）
 */
export function syncMeltPuddlesPf(
  puddles: MeltPuddle[],
  allyWalls: readonly CastleWallSection[],
  enemyWalls: readonly CastleWallSection[]
): void {
  const allWalls = [...enemyWalls, ...allyWalls];
  for (const wall of allWalls) {
    const id = `puddle_${wall.id}`;
    const existing = puddles.find((p) => p.id === id);
    if (wall.meltWaterMass >= 1.2) {
      const radius = clampPf(26 + Math.sqrt(wall.meltWaterMass) * 7.5, 26, 98);
      const offsetY = wall.team === "ALLY" ? -20 : 20;
      if (existing) {
        existing.waterMass = wall.meltWaterMass;
        existing.radius = radius;
        existing.temperatureC = wall.temperatureC;
      } else {
        puddles.push({
          id,
          slotIndex: wall.slotIndex,
          team: wall.team,
          x: wall.x,
          y: wall.y + offsetY,
          radius,
          waterMass: wall.meltWaterMass,
          temperatureC: wall.temperatureC,
        });
      }
    } else if (existing) {
      const idx = puddles.indexOf(existing);
      if (idx >= 0) puddles.splice(idx, 1);
    }
  }
}

/**
 * 陣営全体の要塞化スコア F と平均氷比率を算出する（02-game-design.md §3.1）
 */
export function computeFortressScorePf(
  walls: readonly CastleWallSection[],
  wallBaseMaxHp: number
): { score: number; averageIceRatio: number } {
  const hpSum = walls.reduce((acc, w) => acc + Math.max(0, w.hp), 0);
  const hNorm = clampPf(hpSum / Math.max(1, 3 * wallBaseMaxHp), 0, 1.6);
  const rSum = walls.reduce((acc, w) => acc + Math.max(0, w.reinforceLevel), 0);
  const iceSum = walls.reduce((acc, w) => acc + Math.max(0, w.iceMass), 0);
  const solidSum = walls.reduce(
    (acc, w) => acc + Math.max(0, w.snowMass) + Math.max(0, w.iceMass),
    0
  );
  const avgIce = solidSum > EPS_PF ? iceSum / solidSum : 0;
  return {
    score: 2.5 * hNorm + 0.45 * rSum + 2.0 * avgIce,
    averageIceRatio: avgIce,
  };
}

/**
 * ヒステリシス付き（昇格即時・降格 -0.25）で要塞化段階 Stage 0〜5 を更新する
 */
export function updateFortressStagePf(
  currentStage: FortressStageLevel,
  walls: readonly CastleWallSection[],
  wallBaseMaxHp: number
): { stage: FortressStageLevel; score: number; averageIceRatio: number } {
  const { score, averageIceRatio } = computeFortressScorePf(walls, wallBaseMaxHp);
  let next: number = currentStage;
  while (next < 5 && score >= STAGE_THRESHOLDS_PF[next + 1]) {
    next += 1;
  }
  while (next > 0 && score < STAGE_THRESHOLDS_PF[next] - STAGE_HYSTERESIS_PF) {
    next -= 1;
  }
  return {
    stage: next as FortressStageLevel,
    score,
    averageIceRatio,
  };
}

function removeSolidMassRatioPf(
  wall: CastleWallSection,
  amount: number,
  iceFraction: number
): void {
  const snowCut = Math.min(wall.snowMass, amount * (1 - iceFraction));
  const iceCut = Math.min(wall.iceMass, amount * iceFraction);
  wall.snowMass = Math.max(0, wall.snowMass - snowCut);
  wall.iceMass = Math.max(0, wall.iceMass - iceCut);
  const leftover = amount - (snowCut + iceCut);
  if (leftover > EPS_PF) {
    if (wall.snowMass >= leftover) wall.snowMass -= leftover;
    else {
      const rem = leftover - wall.snowMass;
      wall.snowMass = 0;
      wall.iceMass = Math.max(0, wall.iceMass - rem);
    }
  }
}

function commitSolidHpPf(wall: CastleWallSection): void {
  const solid = Math.max(0, wall.snowMass) + Math.max(0, wall.iceMass);
  wall.hp = clampPf(Math.round(solid), 0, wall.maxHp);
  if (wall.hp <= 0) {
    wall.snowMass = 0;
    wall.iceMass = 0;
  }
}

function clampPf(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
