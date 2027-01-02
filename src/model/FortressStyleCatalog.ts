import { FortressSlotSpec, FortressStyleDef, FortressStyleId } from "./types.js";

/**
 * 要塞スタイル3種・配置5枠（計15枠）・ステージ別敵スタイルの単一正本カタログ
 * （02-game-design.md §2 および 04-architecture.md §2 準拠）
 */
export const FORTRESS_STYLES_FS: Record<FortressStyleId, FortressStyleDef> = {
  BALANCED: {
    id: "BALANCED",
    name: "均衡型（二段雪氷櫓）",
    shortName: "均衡",
    summary: "二段雪氷櫓・王道バランス",
    wallHpMultiplier: 1.0,
    initialHpRatios: [0.0, 0.75, 0.0],
    initialIceRatios: [0.0, 0.0, 0.0],
    iceRatioBonus: 0.0,
    buildSpeedMultiplier: 1.0,
    slots: [
      {
        id: "bal_0",
        slotIndex: 0,
        label: "中央砲台",
        x: 500,
        yOffset: 0,
        elevation: 0,
        throwRateMultiplier: 1.0,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.0,
        reinforceSpeedMultiplier: 1.0,
        damageTakenMultiplier: 1.0,
      },
      {
        id: "bal_1",
        slotIndex: 1,
        label: "左前線工房",
        x: 375,
        yOffset: 0,
        elevation: 0,
        throwRateMultiplier: 1.0,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.0,
        reinforceSpeedMultiplier: 1.0,
        damageTakenMultiplier: 1.0,
      },
      {
        id: "bal_2",
        slotIndex: 2,
        label: "右前線工兵",
        x: 625,
        yOffset: 0,
        elevation: 0,
        throwRateMultiplier: 1.0,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.0,
        reinforceSpeedMultiplier: 1.0,
        damageTakenMultiplier: 1.0,
      },
      {
        id: "bal_3",
        slotIndex: 3,
        label: "右翼補強座",
        x: 875,
        yOffset: 0,
        elevation: 0,
        throwRateMultiplier: 1.0,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.0,
        reinforceSpeedMultiplier: 1.0,
        damageTakenMultiplier: 1.0,
      },
      {
        id: "bal_4",
        slotIndex: 4,
        label: "左翼予備台",
        x: 165,
        yOffset: 4,
        elevation: 8,
        throwRateMultiplier: 1.08,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.08,
        reinforceSpeedMultiplier: 1.0,
        damageTakenMultiplier: 0.95,
      },
    ],
  },
  AGGRESSIVE: {
    id: "AGGRESSIVE",
    name: "攻撃特化（カタパルト高台）",
    shortName: "攻撃",
    summary: "カタパルト高台・薄壁速射",
    wallHpMultiplier: 0.85,
    initialHpRatios: [0.25, 0.55, 0.25],
    initialIceRatios: [0.1, 0.15, 0.1],
    iceRatioBonus: 0.1,
    buildSpeedMultiplier: 0.9,
    slots: [
      {
        id: "agg_0",
        slotIndex: 0,
        label: "中央突撃砲台",
        x: 500,
        yOffset: -20,
        elevation: 28,
        throwRateMultiplier: 1.28,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 0.9,
        reinforceSpeedMultiplier: 0.9,
        damageTakenMultiplier: 1.15,
      },
      {
        id: "agg_1",
        slotIndex: 1,
        label: "前線高速工房",
        x: 385,
        yOffset: -8,
        elevation: 12,
        throwRateMultiplier: 1.05,
        makerSpeedMultiplier: 1.22,
        buildSpeedMultiplier: 0.95,
        reinforceSpeedMultiplier: 0.95,
        damageTakenMultiplier: 1.05,
      },
      {
        id: "agg_2",
        slotIndex: 2,
        label: "遊撃工兵座",
        x: 615,
        yOffset: -8,
        elevation: 12,
        throwRateMultiplier: 1.05,
        makerSpeedMultiplier: 1.1,
        buildSpeedMultiplier: 1.05,
        reinforceSpeedMultiplier: 1.0,
        damageTakenMultiplier: 1.05,
      },
      {
        id: "agg_3",
        slotIndex: 3,
        label: "右翼高架砲台",
        x: 760,
        yOffset: -18,
        elevation: 26,
        throwRateMultiplier: 1.25,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 0.9,
        reinforceSpeedMultiplier: 0.9,
        damageTakenMultiplier: 1.15,
      },
      {
        id: "agg_4",
        slotIndex: 4,
        label: "左翼高架砲台",
        x: 240,
        yOffset: -18,
        elevation: 26,
        throwRateMultiplier: 1.25,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 0.9,
        reinforceSpeedMultiplier: 0.9,
        damageTakenMultiplier: 1.15,
      },
    ],
  },
  FORTIFIED: {
    id: "FORTIFIED",
    name: "防御特化（多角氷稜堡）",
    shortName: "防御",
    summary: "多角氷稜堡・厚氷築城型",
    wallHpMultiplier: 1.35,
    initialHpRatios: [0.55, 0.95, 0.55],
    initialIceRatios: [0.25, 0.4, 0.25],
    iceRatioBonus: 0.25,
    buildSpeedMultiplier: 1.2,
    slots: [
      {
        id: "for_0",
        slotIndex: 0,
        label: "本丸天守砲座",
        x: 500,
        yOffset: 18,
        elevation: 34,
        throwRateMultiplier: 1.08,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.0,
        reinforceSpeedMultiplier: 1.15,
        damageTakenMultiplier: 0.72,
      },
      {
        id: "for_1",
        slotIndex: 1,
        label: "左内郭工房",
        x: 330,
        yOffset: 12,
        elevation: 14,
        throwRateMultiplier: 0.92,
        makerSpeedMultiplier: 1.12,
        buildSpeedMultiplier: 1.18,
        reinforceSpeedMultiplier: 1.15,
        damageTakenMultiplier: 0.78,
      },
      {
        id: "for_2",
        slotIndex: 2,
        label: "右内郭工兵場",
        x: 670,
        yOffset: 12,
        elevation: 14,
        throwRateMultiplier: 0.92,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.3,
        reinforceSpeedMultiplier: 1.25,
        damageTakenMultiplier: 0.78,
      },
      {
        id: "for_3",
        slotIndex: 3,
        label: "右外郭防壁座",
        x: 805,
        yOffset: 6,
        elevation: 4,
        throwRateMultiplier: 0.95,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.22,
        reinforceSpeedMultiplier: 1.28,
        damageTakenMultiplier: 0.8,
      },
      {
        id: "for_4",
        slotIndex: 4,
        label: "左外郭防壁座",
        x: 195,
        yOffset: 6,
        elevation: 4,
        throwRateMultiplier: 0.95,
        makerSpeedMultiplier: 1.0,
        buildSpeedMultiplier: 1.22,
        reinforceSpeedMultiplier: 1.28,
        damageTakenMultiplier: 0.8,
      },
    ],
  },
};

/** 選択順一覧 */
export const FORTRESS_STYLE_ORDER_FS: readonly FortressStyleId[] = [
  "BALANCED",
  "AGGRESSIVE",
  "FORTIFIED",
];

/** ステージごとの敵要塞スタイル正本対応表（確定値） */
export const STAGE_ENEMY_STYLE_MAP_FS: Record<string, FortressStyleId> = {
  stage_1_standard: "BALANCED",
  stage_2_powder_blizzard: "FORTIFIED",
  stage_3_wet_spring: "AGGRESSIVE",
};

/** 有効な要塞スタイルIDか検証し、不正値は BALANCED を返す */
export function normalizeFortressStyleIdFs(value: unknown): FortressStyleId {
  if (value === "AGGRESSIVE" || value === "FORTIFIED" || value === "BALANCED") {
    return value;
  }
  return "BALANCED";
}

/** IDから要塞スタイル定義を取得する */
export function getFortressStyleFs(styleId: FortressStyleId): FortressStyleDef {
  return FORTRESS_STYLES_FS[styleId] ?? FORTRESS_STYLES_FS.BALANCED;
}

/** スタイルとスロット番号から配置枠定義を取得する */
export function getSlotSpecFs(
  styleId: FortressStyleId,
  slotIndex: number
): FortressSlotSpec {
  const style = getFortressStyleFs(styleId);
  const idx = Math.max(0, Math.min(4, Math.floor(slotIndex)));
  return style.slots[idx];
}

/** ユニットの現在配置枠から実効行動倍率を合成する（単一正本計算） */
export function resolveUnitSlotMultipliersFs(
  styleId: FortressStyleId,
  slotIndex: number
): {
  throwRate: number;
  makerSpeed: number;
  buildSpeed: number;
  reinforceSpeed: number;
  damageTaken: number;
} {
  const style = getFortressStyleFs(styleId);
  const slot = getSlotSpecFs(styleId, slotIndex);
  return {
    throwRate: slot.throwRateMultiplier,
    makerSpeed: slot.makerSpeedMultiplier,
    buildSpeed: style.buildSpeedMultiplier * slot.buildSpeedMultiplier,
    reinforceSpeed: style.buildSpeedMultiplier * slot.reinforceSpeedMultiplier,
    damageTaken: Math.max(0.5, slot.damageTakenMultiplier),
  };
}
