import { ALLY_WALL_Y, ENEMY_WALL_Y } from "./FrontlineAIController.js";
import {
  applyBlastPressurePf,
  applyCoolPulsePf,
  applyHeatFluxPf,
  applyScoopFluxPf,
  PUPPY_BITE_HARDNESS_CAP_PF,
} from "./PayloadFieldEngine.js";
import { SpecialStepEventsSc } from "./SpecialPayloadCatalog.js";
import {
  ActivePayload,
  CastleWallSection,
  CombatUnit,
  SnowCastle,
  VisualEffect,
} from "./types.js";

/** ペイロードエフェクト生成コールバック型 */
export type PayloadFxFactoryPs = (
  kind: VisualEffect["kind"],
  x: number,
  y: number,
  label: string,
  color: string,
  maxAgeSec: number
) => VisualEffect;

/** 爆薬入り雪玉の飛翔・起爆・衝撃圧投入（相性表なし） */
export function stepExplosivePayloadPs(
  p: ActivePayload,
  oppWalls: CastleWallSection[],
  oppUnits: CombatUnit[],
  oppCastle: SnowCastle,
  effects: VisualEffect[],
  ev: SpecialStepEventsSc,
  makeFx: PayloadFxFactoryPs,
  dt: number
): void {
  const prevY = p.y;
  p.vz -= 185 * dt;
  p.z = Math.max(4, p.z + p.vz * dt);
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  const isAlly = p.team === "ALLY";
  const oppWallY = isAlly ? ENEMY_WALL_Y : ALLY_WALL_Y;
  const hitWall = oppWalls.find(
    (w) =>
      w.hp > 0 &&
      Math.abs(p.x - w.x) <= w.width * 0.52 &&
      Math.min(prevY, p.y) - 18 <= oppWallY &&
      Math.max(prevY, p.y) + 18 >= oppWallY
  );
  const hitCastle = isAlly
    ? p.y <= oppCastle.y + 24
    : p.y >= oppCastle.y - 24;

  if (!hitWall && !hitCastle && p.remainSec > 0.08) return;

  p.hasDetonated = true;
  p.lastBlastRadius = 165;
  ev.detonateCues.push({ team: p.team });

  // 爆風半径 r=165 以内へ距離減衰付き衝撃圧 blastPressure=135 を投入（相性表なし）
  for (const w of oppWalls) {
    if (w.hp <= 0) continue;
    const dist = Math.hypot(w.x - p.x, w.y - p.y);
    if (dist <= 165) {
      const weight = Math.max(0, 1 - dist / 165);
      const removed = applyBlastPressurePf(w, 135 * Math.max(0.35, weight), 0.4);
      ev.totalMassRemoved += removed;
    }
  }
  for (const u of oppUnits) {
    if (u.downSec > 0) continue;
    const dist = Math.hypot(u.x - p.x, u.y - p.y);
    if (dist <= 165) {
      const weight = Math.max(0, 1 - dist / 165);
      u.hp = Math.max(0, u.hp - Math.round(55 * weight));
      u.stunSec = Math.max(u.stunSec, 0.8);
      if (u.hp <= 0) u.downSec = 4.5;
    }
  }
  if (hitCastle) {
    oppCastle.hp = Math.max(0, oppCastle.hp - 72);
    if (isAlly) ev.enemyCastleDamage += 72;
    else ev.allyCastleDamage += 72;
  }

  effects.push(makeFx("SPECIAL_BLAST", p.x, p.y, "爆薬起爆!", "#ff8a3d", 0.9));
}

/** 必殺・大氷玉の飛翔・諸刃判定・貫通衝撃圧＆冷熱パルス投入 */
export function stepSuperIcePayloadPs(
  p: ActivePayload,
  ownWalls: CastleWallSection[],
  oppWalls: CastleWallSection[],
  oppCastle: SnowCastle,
  ownWallY: number,
  oppWallY: number,
  effects: VisualEffect[],
  ev: SpecialStepEventsSc,
  makeFx: PayloadFxFactoryPs,
  dt: number
): void {
  const prevY = p.y;
  p.vz -= 195 * dt;
  p.z = Math.max(8, p.z + p.vz * dt);
  p.x += p.vx * dt;
  p.y += p.vy * dt;

  const isAlly = p.team === "ALLY";

  // 大氷玉の諸刃判定（自軍壁 -52）
  if (!p.piercedOwnWall && crossedYPs(prevY, p.y, ownWallY, 18)) {
    const ownWall = ownWalls.find((w) => w.hp > 0 && Math.abs(p.x - w.x) <= w.width * 0.5);
    if (ownWall) {
      p.piercedOwnWall = true;
      ownWall.hp = Math.max(0, ownWall.hp - 52);
      applyCoolPulsePf(ownWall, -4.5);
      if (isAlly) ev.friendlyWallDamage += 52;
      effects.push(
        makeFx("ICE_FRIENDLY_FIRE", p.x, ownWallY, "大氷諸刃-52!", "#ef4444", 0.95)
      );
    }
  }

  // 相手城壁貫通破砕＋冷熱パルス（溶け水再凍結促進）
  if (!p.piercedEnemyWall && crossedYPs(prevY, p.y, oppWallY, 20)) {
    const oppWall = oppWalls.find((w) => w.hp > 0 && Math.abs(p.x - w.x) <= w.width * 0.54);
    if (oppWall) {
      p.piercedEnemyWall = true;
      const removed = applyBlastPressurePf(oppWall, 105, -4.5);
      ev.totalMassRemoved += removed;
      ev.iceShatterCues.push({ team: p.team });
      effects.push(
        makeFx("SUPER_ICE_HIT", p.x, oppWallY, `大氷貫通-${Math.round(removed)}`, "#5cb8e6", 0.9)
      );
    }
  }

  const hitCastle = isAlly ? p.y <= oppCastle.y + 24 : p.y >= oppCastle.y - 24;
  if (hitCastle) {
    const dmg = p.piercedEnemyWall ? 88 : 125;
    oppCastle.hp = Math.max(0, oppCastle.hp - dmg);
    if (isAlly) ev.enemyCastleDamage += dmg;
    else ev.allyCastleDamage += dmg;
    p.hasDetonated = true;
    ev.iceShatterCues.push({ team: p.team });
    effects.push(
      makeFx("SUPER_ICE_HIT", p.x, oppCastle.y, `城へ大氷-${dmg}!`, "#5cb8e6", 1.0)
    );
  }
}

/** 雪食い子犬の接近移動・雪摂食流量投入（硬度キャップにより氷は硬くて食べられない） */
export function stepPuppyPayloadPs(
  p: ActivePayload,
  oppWalls: CastleWallSection[],
  oppCastle: SnowCastle,
  oppWallY: number,
  effects: VisualEffect[],
  ev: SpecialStepEventsSc,
  makeFx: PayloadFxFactoryPs,
  dt: number
): void {
  const targetWall = oppWalls
    .filter((w) => w.hp > 0)
    .sort((a, b) => b.snowMass + b.iceMass - (a.snowMass + a.iceMass))[0];
  const tx = targetWall ? targetWall.x : oppCastle.x;
  const ty = targetWall ? oppWallY + (p.team === "ALLY" ? 18 : -18) : oppCastle.y;
  const dx = tx - p.x;
  const dy = ty - p.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 26) {
    p.vx = (dx / dist) * 155;
    p.vy = (dy / dist) * 155;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z = 8 + Math.abs(Math.sin(p.animPhase * 9.0)) * 7.5;
    p.isAttackingWall = false;
    return;
  }

  p.vx = 0;
  p.vy = 0;
  p.isAttackingWall = true;

  if (targetWall) {
    const eaten = applyScoopFluxPf(targetWall, 38.0, dt, PUPPY_BITE_HARDNESS_CAP_PF);
    p.totalMassRemoved += eaten;
    ev.totalMassRemoved += eaten;
    if (p.soundTimerSec <= 0) {
      p.soundTimerSec = 0.24;
      if (eaten > 0.05) {
        ev.puppyChompCues.push({ team: p.team });
        effects.push(makeFx("PUPPY_CHOMP", p.x, p.y, "もぐもぐ!", "#f0e4cc", 0.45));
      } else {
        ev.puppyBounceCues.push({ team: p.team });
        effects.push(makeFx("WALL_BLOCK", p.x, p.y, "硬くて噛めない!", "#8ad8ff", 0.55));
      }
    }
    if (p.totalMassRemoved >= 110) {
      p.remainSec = 0;
    }
  } else {
    oppCastle.hp = Math.max(0, oppCastle.hp - 45);
    if (p.team === "ALLY") ev.enemyCastleDamage += 45;
    else ev.allyCastleDamage += 45;
    ev.puppyChompCues.push({ team: p.team });
    effects.push(makeFx("PUPPY_CHOMP", p.x, oppCastle.y, "城かじり-45!", "#fbbf24", 0.8));
    p.remainSec = 0;
  }
}

/** 火炎放射自律ドローンの巡回・熱流束投入（空隙率に応じて雪を高速融解） */
export function stepFlameDronePayloadPs(
  p: ActivePayload,
  oppWalls: CastleWallSection[],
  oppCastle: SnowCastle,
  oppWallY: number,
  effects: VisualEffect[],
  ev: SpecialStepEventsSc,
  makeFx: PayloadFxFactoryPs,
  dt: number
): void {
  const hoverY = oppWallY + (p.team === "ALLY" ? 54 : -54);
  const patrolX = 500 + Math.sin(p.animPhase * 1.45) * 280;
  const dx = patrolX - p.x;
  const dy = hoverY - p.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 14) {
    const stepSpd = Math.min(140, dist * 4);
    p.vx = (dx / dist) * stepSpd;
    p.vy = (dy / dist) * stepSpd;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
  p.z = 64 + Math.sin(p.animPhase * 5.2) * 3.5;

  let meltedAny = false;
  for (const w of oppWalls) {
    if (w.hp <= 0) continue;
    if (Math.hypot(w.x - p.x, w.y - p.y) <= 130) {
      const melted = applyHeatFluxPf(w, 42.0, 16.0, dt);
      p.totalMassRemoved += melted;
      ev.totalMassRemoved += melted;
      if (melted > 0.01) meltedAny = true;
    }
  }
  p.isAttackingWall = meltedAny;

  if (!oppWalls.some((w) => w.hp > 0)) {
    const castleDmg = 8 * dt;
    oppCastle.hp = Math.max(0, oppCastle.hp - castleDmg);
    if (p.team === "ALLY") ev.enemyCastleDamage += castleDmg;
    else ev.allyCastleDamage += castleDmg;
    p.isAttackingWall = true;
  }

  if (p.isAttackingWall && p.soundTimerSec <= 0) {
    p.soundTimerSec = 0.28;
    ev.flameJetCues.push({ team: p.team });
    effects.push(makeFx("FLAME_MELT", p.x, oppWallY, "融解!", "#ff8a3d", 0.45));
  }
}

function crossedYPs(prevY: number, currY: number, lineY: number, tol: number): boolean {
  return lineY >= Math.min(prevY, currY) - tol && lineY <= Math.max(prevY, currY) + tol;
}
