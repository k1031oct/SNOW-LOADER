import {
  ClassmateRole,
  CombatUnit,
  SpecialPayloadKind,
  TeamSide,
  UnitSpecialState,
} from "./types.js";

/** 無法ペイロード4種の正本スペック（02-game-design.md §4.1 確定値＋仮置き挙動定数） */
export interface SpecialPayloadSpec {
  kind: SpecialPayloadKind;
  name: string;
  shortName: string;
  snowCost: number;
  cooldownSec: number;
  requiresFrozenIce: boolean;
  summary: string;
}

export const SPECIAL_PAYLOAD_SPECS_SC: Record<SpecialPayloadKind, SpecialPayloadSpec> = {
  EXPLOSIVE_SNOWBALL: {
    kind: "EXPLOSIVE_SNOWBALL",
    name: "爆薬入り雪玉",
    shortName: "爆薬",
    snowCost: 55,
    cooldownSec: 14.0,
    requiresFrozenIce: false,
    summary: "衝撃波で氷を大破砕",
  },
  SNOW_EATER_PUPPY: {
    kind: "SNOW_EATER_PUPPY",
    name: "雪食い子犬",
    shortName: "子犬",
    snowCost: 65,
    cooldownSec: 16.0,
    requiresFrozenIce: false,
    summary: "雪を速食・氷は硬い",
  },
  FLAME_DRONE: {
    kind: "FLAME_DRONE",
    name: "火炎放射自律ドローン",
    shortName: "火炎",
    snowCost: 75,
    cooldownSec: 18.0,
    requiresFrozenIce: false,
    summary: "熱流で雪を速融解",
  },
  SUPER_ICE_BALL: {
    kind: "SUPER_ICE_BALL",
    name: "必殺・大氷玉",
    shortName: "大氷",
    snowCost: 40,
    cooldownSec: 11.0,
    requiresFrozenIce: true,
    summary: "氷結必須・高貫通諸刃",
  },
};

/** 自律発動の開幕猶予秒数（既存8単体テスト互換保証） */
export const AUTO_SPECIAL_GRACE_SEC_SC = 6.0;

/** 必殺技ステップで返却するイベント集計 */
export interface SpecialStepEventsSc {
  readyCues: Array<{ team: TeamSide; unitId: string }>;
  firedCues: Array<{ team: TeamSide; kind: SpecialPayloadKind }>;
  detonateCues: Array<{ team: TeamSide }>;
  puppyChompCues: Array<{ team: TeamSide }>;
  puppyBounceCues: Array<{ team: TeamSide }>;
  flameJetCues: Array<{ team: TeamSide }>;
  iceShatterCues: Array<{ team: TeamSide }>;
  enemyCastleDamage: number;
  allyCastleDamage: number;
  friendlyWallDamage: number;
  totalMassRemoved: number;
  specialsFired: number;
}

/**
 * 役割とロール内連番から初期必殺技状態を割り当てる
 * 4人版: THROWER[0]->爆薬, MAKER->火炎, WALL_BUILDER->子犬, WALL_REINFORCER->大氷
 * 5人版: THROWER[1]->爆薬
 */
export function createInitialSpecialStateSc(
  role: ClassmateRole,
  _roleIndex: number
): UnitSpecialState {
  const kind: SpecialPayloadKind =
    role === "MAKER"
      ? "FLAME_DRONE"
      : role === "WALL_BUILDER"
        ? "SNOW_EATER_PUPPY"
        : role === "WALL_REINFORCER"
          ? "SUPER_ICE_BALL"
          : "EXPLOSIVE_SNOWBALL";
  const spec = SPECIAL_PAYLOAD_SPECS_SC[kind];
  return {
    payloadKind: kind,
    chargeSec: 0,
    cooldownSec: spec.cooldownSec,
    snowCost: spec.snowCost,
    requiresFrozenIce: spec.requiresFrozenIce,
    autoFire: true,
    readyNotified: false,
    firedCount: 0,
  };
}

/** 必殺技発動可否の単一共通5条件判定 */
export function canFireSpecialSc(
  unit: CombatUnit,
  strategyOpen: boolean,
  isPlaying: boolean
): { ok: boolean; reason: string } {
  if (!isPlaying || strategyOpen) {
    return { ok: false, reason: "停止中" };
  }
  if (unit.downSec > 0 || unit.stunSec > 0) {
    return { ok: false, reason: "ダウン中" };
  }
  const sp = unit.special;
  if (sp.chargeSec < sp.cooldownSec) {
    const pct = Math.floor((sp.chargeSec / Math.max(0.1, sp.cooldownSec)) * 100);
    return { ok: false, reason: `${pct}%` };
  }
  if (unit.storage.snowAmount < sp.snowCost) {
    return { ok: false, reason: "雪不足" };
  }
  if (sp.requiresFrozenIce && unit.storage.moistureState !== "FROZEN_ICE") {
    return { ok: false, reason: "氷待ち" };
  }
  return { ok: true, reason: "準備OK" };
}
