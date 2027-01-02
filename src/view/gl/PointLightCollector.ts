import { ALLY_CASTLE_Y, ENEMY_CASTLE_Y } from "../../model/FrontlineAIController.js";
import { GameUiState } from "../../model/types.js";

/** 最大6灯の暖色 Point Light 配列（シェーダー定数と整合） */
export interface CollectedPointLightsPl {
  count: number;
  posRadius: Float32Array;
  colorInt: Float32Array;
}

/**
 * 優先順位（爆薬閃光 2800K → 火炎ドローン 2200K → 要塞ランタン 2500K）で
 * 最大 6 灯の暖色 Point Lights を収集する純粋ユーティリティ
 */
export function collectPointLightsPl(
  state: GameUiState,
  camPos: [number, number, number],
  clock: number
): CollectedPointLightsPl {
  const posRadius = new Float32Array(24);
  const colorInt = new Float32Array(24);
  let count = 0;

  const push = (
    x: number,
    y: number,
    z: number,
    radius: number,
    r: number,
    g: number,
    b: number,
    intensity: number
  ) => {
    if (count >= 6) return;
    const o = count * 4;
    posRadius[o] = x;
    posRadius[o + 1] = y;
    posRadius[o + 2] = z;
    posRadius[o + 3] = radius;
    colorInt[o] = r;
    colorInt[o + 1] = g;
    colorInt[o + 2] = b;
    colorInt[o + 3] = intensity;
    count += 1;
  };

  // 1 (高): 爆薬閃光（2800K、0.45s 減衰）
  for (const fx of state.effects) {
    if (fx.kind !== "SPECIAL_BLAST" || fx.ageSec > 0.45) continue;
    const t = Math.max(0, Math.min(1, fx.ageSec / 0.45));
    const intensity = 5.8 * Math.pow(1 - t, 2.2);
    push(fx.x, 34, fx.y, 220, 1.0, 0.68, 0.36, intensity);
  }

  // 2 (高): 火炎ドローン（2200K、12Hz+29Hz 揺らぎ）
  for (const p of state.activePayloads) {
    if (p.kind !== "FLAME_DRONE") continue;
    const flicker = 1 + (Math.sin(clock * 75) * 0.08 + Math.sin(clock * 182) * 0.04);
    const radius = p.isAttackingWall ? 205 : 165;
    const intensity = (p.isAttackingWall ? 4.4 : 3.2) * flicker;
    push(p.x, Math.max(24, p.z - 6), p.y + (p.team === "ALLY" ? -12 : 12), radius, 1.0, 0.47, 0.14, intensity);
  }

  // 3 (中): 要塞ランタン（2500K、カメラに近い順）
  const lanterns: Array<[number, number, number]> = [
    [220, 62, ENEMY_CASTLE_Y + 26],
    [780, 62, ENEMY_CASTLE_Y + 26],
    [182, 58, ALLY_CASTLE_Y + 12],
    [818, 58, ALLY_CASTLE_Y + 12],
  ];
  lanterns.sort(
    (a, b) =>
      Math.hypot(a[0] - camPos[0], a[2] - camPos[2]) -
      Math.hypot(b[0] - camPos[0], b[2] - camPos[2])
  );
  const lFlicker = 1 + Math.sin(clock * 22) * 0.06;
  for (const [lx, ly, lz] of lanterns) {
    push(lx, ly, lz, 115, 1.0, 0.56, 0.2, 1.25 * lFlicker);
  }

  return { count, posRadius, colorInt };
}
