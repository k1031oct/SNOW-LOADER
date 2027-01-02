import { ALLY_WALL_Y, ENEMY_WALL_Y } from "./FrontlineAIController.js";
import {
  AUTO_SPECIAL_GRACE_SEC_SC,
  canFireSpecialSc,
  SPECIAL_PAYLOAD_SPECS_SC,
  SpecialStepEventsSc,
} from "./SpecialPayloadCatalog.js";
import {
  stepExplosivePayloadPs,
  stepFlameDronePayloadPs,
  stepPuppyPayloadPs,
  stepSuperIcePayloadPs,
} from "./SpecialPayloadPhysics.js";
import {
  ActivePayload,
  CastleWallSection,
  CombatUnit,
  SnowCastle,
  VisualEffect,
} from "./types.js";

/**
 * 無法ペイロードの発動・チャージ更新・物理ステップ呼び出しを統括するコントローラー
 * （相性表ゼロ：実処理は SpecialPayloadPhysics 経由で空間物質場へ物理量のみ投入する）
 */
export class SpecialPayloadController {
  private nextId = 1;
  private nextFxId = 1;

  public reset(): void {
    this.nextId = 1;
    this.nextFxId = 1;
  }

  /**
   * 指定ユニットの必殺技を発動し ActivePayload を生成する（条件未達なら null）
   */
  public tryTrigger(
    unit: CombatUnit,
    oppWalls: readonly CastleWallSection[],
    activePayloads: ActivePayload[],
    effects: VisualEffect[],
    strategyOpen: boolean,
    isPlaying: boolean
  ): { triggered: boolean; reason: string; payload?: ActivePayload } {
    const check = canFireSpecialSc(unit, strategyOpen, isPlaying);
    if (!check.ok) {
      return { triggered: false, reason: check.reason };
    }

    const sp = unit.special;
    unit.storage.snowAmount = Math.max(0, unit.storage.snowAmount - sp.snowCost);
    if (unit.storage.snowAmount < 0.5) {
      unit.storage.snowAmount = 0;
      unit.storage.hasMelted = false;
      unit.storage.vibrationEnergy = 0;
    }
    sp.chargeSec = 0;
    sp.readyNotified = false;
    sp.firedCount += 1;

    const target = pickTargetWallSc(oppWalls);
    const kind = sp.payloadKind;
    const isAlly = unit.team === "ALLY";
    const startZ = 20 + unit.elevation * 0.6;
    const dirY = isAlly ? -1 : 1;

    let payload: ActivePayload;
    if (kind === "EXPLOSIVE_SNOWBALL" || kind === "SUPER_ICE_BALL") {
      const speed = kind === "SUPER_ICE_BALL" ? 420 : 360;
      const dx = target.x - unit.x;
      const dy = target.y - unit.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      payload = {
        id: `sp_${this.nextId++}`,
        team: unit.team,
        kind,
        ownerUnitId: unit.id,
        x: unit.x,
        y: unit.y + dirY * 14,
        z: startZ,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        vz: kind === "SUPER_ICE_BALL" ? 115 : 135,
        hp: 100,
        maxHp: 100,
        remainSec: 3.2,
        maxDurationSec: 3.2,
        animPhase: 0,
        targetSlotIndex: target.slotIndex,
        totalMassRemoved: 0,
        isAttackingWall: false,
        hasDetonated: false,
        piercedOwnWall: false,
        piercedEnemyWall: false,
        soundTimerSec: 0,
      };
    } else if (kind === "SNOW_EATER_PUPPY") {
      payload = {
        id: `sp_${this.nextId++}`,
        team: unit.team,
        kind,
        ownerUnitId: unit.id,
        x: unit.x,
        y: unit.y + dirY * 16,
        z: 10,
        vx: 0,
        vy: dirY * 155,
        vz: 0,
        hp: 80,
        maxHp: 80,
        remainSec: 6.0,
        maxDurationSec: 6.0,
        animPhase: 0,
        targetSlotIndex: target.slotIndex,
        totalMassRemoved: 0,
        isAttackingWall: false,
        hasDetonated: false,
        soundTimerSec: 0,
      };
    } else {
      payload = {
        id: `sp_${this.nextId++}`,
        team: unit.team,
        kind,
        ownerUnitId: unit.id,
        x: unit.x,
        y: unit.y + dirY * 14,
        z: 66,
        vx: 0,
        vy: dirY * 140,
        vz: 0,
        hp: 100,
        maxHp: 100,
        remainSec: 5.5,
        maxDurationSec: 5.5,
        animPhase: 0,
        targetSlotIndex: target.slotIndex,
        totalMassRemoved: 0,
        isAttackingWall: false,
        hasDetonated: false,
        soundTimerSec: 0,
      };
    }

    activePayloads.push(payload);
    effects.push(
      this.makeFx(
        kind === "FLAME_DRONE"
          ? "FLAME_MELT"
          : kind === "SNOW_EATER_PUPPY"
            ? "PUPPY_CHOMP"
            : kind === "SUPER_ICE_BALL"
              ? "SUPER_ICE_HIT"
              : "SPECIAL_BLAST",
        unit.x,
        unit.y,
        `${SPECIAL_PAYLOAD_SPECS_SC[kind].shortName}発射!`,
        kind === "SUPER_ICE_BALL" ? "#5cb8e6" : "#f07442",
        0.8
      )
    );
    return { triggered: true, reason: "発動", payload };
  }

  /**
   * 1フレームの必殺技チャージ進行・自律発動・稼働中ペイロード更新
   */
  public step(
    elapsedSec: number,
    allies: CombatUnit[],
    enemies: CombatUnit[],
    allyWalls: CastleWallSection[],
    enemyWalls: CastleWallSection[],
    allyCastle: SnowCastle,
    enemyCastle: SnowCastle,
    activePayloads: ActivePayload[],
    effects: VisualEffect[],
    enemyAutoSpecial: boolean,
    dt: number
  ): SpecialStepEventsSc {
    const ev: SpecialStepEventsSc = {
      readyCues: [],
      firedCues: [],
      detonateCues: [],
      puppyChompCues: [],
      puppyBounceCues: [],
      flameJetCues: [],
      iceShatterCues: [],
      enemyCastleDamage: 0,
      allyCastleDamage: 0,
      friendlyWallDamage: 0,
      totalMassRemoved: 0,
      specialsFired: 0,
    };

    // 1. チャージ進行＆自律発動
    this.stepUnitCharges(allies, enemyWalls, activePayloads, effects, elapsedSec, true, dt, ev);
    this.stepUnitCharges(
      enemies,
      allyWalls,
      activePayloads,
      effects,
      elapsedSec,
      enemyAutoSpecial,
      dt,
      ev
    );

    const makeFx = (
      kind: VisualEffect["kind"],
      x: number,
      y: number,
      label: string,
      color: string,
      maxAgeSec: number
    ) => this.makeFx(kind, x, y, label, color, maxAgeSec);

    // 2. 稼働中ペイロード更新
    for (let i = activePayloads.length - 1; i >= 0; i--) {
      const p = activePayloads[i];
      p.remainSec -= dt;
      p.animPhase += dt;
      p.soundTimerSec = Math.max(0, p.soundTimerSec - dt);

      const isAlly = p.team === "ALLY";
      const ownWalls = isAlly ? allyWalls : enemyWalls;
      const oppWalls = isAlly ? enemyWalls : allyWalls;
      const oppUnits = isAlly ? enemies : allies;
      const oppCastle = isAlly ? enemyCastle : allyCastle;
      const ownWallY = isAlly ? ALLY_WALL_Y : ENEMY_WALL_Y;
      const oppWallY = isAlly ? ENEMY_WALL_Y : ALLY_WALL_Y;

      if (p.kind === "EXPLOSIVE_SNOWBALL") {
        stepExplosivePayloadPs(p, oppWalls, oppUnits, oppCastle, effects, ev, makeFx, dt);
      } else if (p.kind === "SUPER_ICE_BALL") {
        stepSuperIcePayloadPs(p, ownWalls, oppWalls, oppCastle, ownWallY, oppWallY, effects, ev, makeFx, dt);
      } else if (p.kind === "SNOW_EATER_PUPPY") {
        stepPuppyPayloadPs(p, oppWalls, oppCastle, oppWallY, effects, ev, makeFx, dt);
      } else {
        stepFlameDronePayloadPs(p, oppWalls, oppCastle, oppWallY, effects, ev, makeFx, dt);
      }

      if (p.remainSec <= 0 || p.hasDetonated || p.hp <= 0) {
        activePayloads.splice(i, 1);
      }
    }

    return ev;
  }

  private stepUnitCharges(
    units: CombatUnit[],
    oppWalls: readonly CastleWallSection[],
    activePayloads: ActivePayload[],
    effects: VisualEffect[],
    elapsedSec: number,
    allowAuto: boolean,
    dt: number,
    ev: SpecialStepEventsSc
  ): void {
    for (const u of units) {
      if (u.downSec > 0) continue;
      const sp = u.special;
      if (sp.chargeSec < sp.cooldownSec) {
        sp.chargeSec = Math.min(sp.cooldownSec, sp.chargeSec + dt);
      }
      if (sp.chargeSec >= sp.cooldownSec && !sp.readyNotified) {
        sp.readyNotified = true;
        ev.readyCues.push({ team: u.team, unitId: u.id });
      }
      if (
        allowAuto &&
        sp.autoFire &&
        elapsedSec >= AUTO_SPECIAL_GRACE_SEC_SC &&
        sp.chargeSec >= sp.cooldownSec
      ) {
        const res = this.tryTrigger(u, oppWalls, activePayloads, effects, false, true);
        if (res.triggered) {
          ev.firedCues.push({ team: u.team, kind: sp.payloadKind });
          if (u.team === "ALLY") ev.specialsFired += 1;
        }
      }
    }
  }

  private makeFx(
    kind: VisualEffect["kind"],
    x: number,
    y: number,
    label: string,
    color: string,
    maxAgeSec: number
  ): VisualEffect {
    return {
      id: `spfx_${this.nextFxId++}`,
      kind,
      x,
      y,
      label,
      color,
      ageSec: 0,
      maxAgeSec,
    };
  }
}

function pickTargetWallSc(oppWalls: readonly CastleWallSection[]): { x: number; y: number; slotIndex: number } {
  const alive = oppWalls.filter((w) => w.hp > 0).sort((a, b) => b.hp - a.hp);
  if (alive.length > 0) {
    return { x: alive[0].x, y: alive[0].y, slotIndex: alive[0].slotIndex };
  }
  return { x: oppWalls[1]?.x ?? 500, y: oppWalls[1]?.y ?? ENEMY_WALL_Y, slotIndex: 1 };
}
