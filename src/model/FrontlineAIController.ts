import { DeterministicPrng } from "./DeterministicPrng.js";
import {
  getFortressStyleFs,
  getSlotSpecFs,
  resolveUnitSlotMultipliersFs,
} from "./FortressStyleCatalog.js";
import {
  enrichWallIceRatioPf,
  initWallMaterialPf,
  stepWallFieldPf,
  syncWallMassWithHpPf,
  updateFortressStagePf,
} from "./PayloadFieldEngine.js";
import { SnowPhysicsEngine } from "./SnowPhysicsEngine.js";
import { createInitialSpecialStateSc } from "./SpecialPayloadCatalog.js";
import {
  CastleWallSection,
  ClassmateRole,
  CombatUnit,
  FortressStyleId,
  Projectile,
  SnowballSpec,
  SnowCastle,
  StageConfig,
  TeamSide,
  TeamSizeVariant,
  Vec2,
  VisualEffect,
} from "./types.js";

/** 役割ごとの雪消費量定数 */
export const BALL_SNOW_COST = 18;
export const WALL_BUILD_SNOW_COST = 24;
export const WALL_REINFORCE_SNOW_COST = 20;

/** 城・城壁・クラスメイトの論理座標定数（奥エリア 0..348） */
export const WALL_SLOT_XS = [240, 500, 760] as const;
export const WALL_SECTION_WIDTH = 210;
export const CASTLE_WIDTH = 680;
export const ENEMY_CASTLE_Y = 56;
export const ENEMY_UNIT_Y = 88;
export const ENEMY_WALL_Y = 122;
export const ALLY_WALL_Y = 242;
export const ALLY_UNIT_Y = 278;
export const ALLY_CASTLE_Y = 318;

/** 編成人数パターンに対応する役割リストを返す（4人版／5人版） */
export function getRolesForTeamSize(teamSize: TeamSizeVariant): ClassmateRole[] {
  if (teamSize === 5) {
    return ["THROWER", "THROWER", "MAKER", "WALL_BUILDER", "WALL_REINFORCER"];
  }
  return ["THROWER", "MAKER", "WALL_BUILDER", "WALL_REINFORCER"];
}

/** 役割の日本語表示ラベル */
export function getRoleLabel(role: ClassmateRole): string {
  switch (role) {
    case "THROWER":
      return "投げる係";
    case "MAKER":
      return "作る係";
    case "WALL_BUILDER":
      return "城壁を作る係";
    case "WALL_REINFORCER":
      return "城壁を強化する係";
  }
}

/** 役割の短縮ラベル */
export function getRoleShortLabel(role: ClassmateRole): string {
  switch (role) {
    case "THROWER":
      return "投げる";
    case "MAKER":
      return "作る";
    case "WALL_BUILDER":
      return "壁作り";
    case "WALL_REINFORCER":
      return "壁強化";
  }
}

/** 対戦ステップで発生するイベント集計 */
export interface FrontlineStepEvents {
  craftedSpecs: SnowballSpec[];
  thrownCount: number;
  enemyCastleDamageDealt: number;
  allyCastleDamageTaken: number;
  friendlyWallDamage: number;
  wallsBuilt: number;
  wallsReinforced: number;
  hitCount: number;
  knockbackCount: number;
  crumbleCount: number;
  wallBlockCount: number;
  iceFriendlyFireCount: number;
}

const ALLY_NAMES: Record<ClassmateRole, string[]> = {
  THROWER: ["タロウ", "ミサキ"],
  MAKER: ["ケンジ"],
  WALL_BUILDER: ["ハナコ"],
  WALL_REINFORCER: ["ダイスケ"],
};

const ENEMY_NAMES: Record<ClassmateRole, string[]> = {
  THROWER: ["アカオニ", "フウマ"],
  MAKER: ["ヒムロ"],
  WALL_BUILDER: ["イワタ"],
  WALL_REINFORCER: ["ゴンドウ"],
};

const ALLY_ROLE_COLORS: Record<ClassmateRole, string> = {
  THROWER: "#2563eb",
  MAKER: "#0ea5e9",
  WALL_BUILDER: "#14b8a6",
  WALL_REINFORCER: "#6366f1",
};

const ENEMY_ROLE_COLORS: Record<ClassmateRole, string> = {
  THROWER: "#dc2626",
  MAKER: "#ea580c",
  WALL_BUILDER: "#be123c",
  WALL_REINFORCER: "#9333ea",
};

/**
 * クラス対抗・雪合戦タワーディフェンス対戦コントローラー
 * - 両陣営に雪の城・前面3区画の城壁・役割分担クラスメイト（4人版／5人版）を配置。
 * - 雪の流れは「個人保管場所 → 作る係 → 投げる係」に一本化（無からの応急玉は廃止）。
 * - 氷玉（ICE）の反則退場は廃止し、最高威力・高貫通＋自軍城壁への実ダメージ（諸刃）として扱う。
 * - 敵クラスの兵站は一定の判断間隔で動く簡易AIで回す。
 */
export class FrontlineAIController {
  private nextUnitId = 1;
  private nextProjId = 1;
  private nextEffectId = 1;
  private enemyLogisticsTimer = 0;
  /** 氷玉などの貫通弾が同一ユニットへ複数フレーム当たるのを防ぐ記録 */
  private readonly projectileHitUnits = new Map<string, Set<string>>();

  constructor(private readonly physicsEngine: SnowPhysicsEngine) {}

  /** ステージ開始時の両陣営（城・城壁3区画・役割分担クラスメイト・要塞スタイル・5枠初期配置）を生成する */
  public createBattlefield(
    stage: StageConfig,
    prng: DeterministicPrng,
    teamSizeOverride?: TeamSizeVariant | null,
    allyFortressStyle: FortressStyleId = "BALANCED"
  ): {
    teamSize: TeamSizeVariant;
    allyCastle: SnowCastle;
    enemyCastle: SnowCastle;
    allyWalls: CastleWallSection[];
    enemyWalls: CastleWallSection[];
    allies: CombatUnit[];
    enemies: CombatUnit[];
  } {
    const teamSize: TeamSizeVariant = teamSizeOverride ?? stage.teamSize;
    const enemyStyle: FortressStyleId = stage.enemyFortressStyle ?? "BALANCED";
    this.enemyLogisticsTimer = Math.min(0.6, stage.enemyLogisticsInterval * 0.3);
    this.projectileHitUnits.clear();

    const allyWalls = this.createWallsForTeam("ALLY", ALLY_WALL_Y, stage, allyFortressStyle);
    const enemyWalls = this.createWallsForTeam("ENEMY", ENEMY_WALL_Y, stage, enemyStyle);
    const allySt = updateFortressStagePf(0, allyWalls, stage.wallBaseMaxHp);
    const enemySt = updateFortressStagePf(0, enemyWalls, stage.wallBaseMaxHp);

    const allyCastle: SnowCastle = {
      team: "ALLY",
      className: stage.allyClassName,
      x: 500,
      y: ALLY_CASTLE_Y,
      width: CASTLE_WIDTH,
      hp: stage.castleMaxHp,
      maxHp: stage.castleMaxHp,
      fortressStyle: allyFortressStyle,
      fortressStage: allySt.stage,
      iceRatio: allySt.averageIceRatio,
    };

    const enemyCastle: SnowCastle = {
      team: "ENEMY",
      className: stage.enemyClassName,
      x: 500,
      y: ENEMY_CASTLE_Y,
      width: CASTLE_WIDTH,
      hp: stage.castleMaxHp,
      maxHp: stage.castleMaxHp,
      fortressStyle: enemyStyle,
      fortressStage: enemySt.stage,
      iceRatio: enemySt.averageIceRatio,
    };

    const allies = this.createUnitsForTeam("ALLY", teamSize, stage, prng, allyFortressStyle);
    const enemies = this.createUnitsForTeam("ENEMY", teamSize, stage, prng, enemyStyle);

    return {
      teamSize,
      allyCastle,
      enemyCastle,
      allyWalls,
      enemyWalls,
      allies,
      enemies,
    };
  }

  /** ユニットへ指定配置枠の座標・標高を反映する（個人保管箱座標は不変） */
  public applyUnitSlotTransform(
    unit: CombatUnit,
    styleId: FortressStyleId,
    slotIndex: number
  ): void {
    const slot = getSlotSpecFs(styleId, slotIndex);
    unit.assignedSlotIndex = slot.slotIndex;
    unit.homeX = slot.x;
    unit.x = slot.x;
    unit.y = unit.team === "ALLY" ? ALLY_UNIT_Y + slot.yOffset : ENEMY_UNIT_Y - slot.yOffset;
    unit.elevation = slot.elevation;
  }

  /**
   * 対戦1フレーム更新（敵簡易兵站AI → 役割行動 → 弾道・氷玉諸刃・2段構え被弾 → 演出更新）
   */
  public step(
    stage: StageConfig,
    allyCastle: SnowCastle,
    enemyCastle: SnowCastle,
    allyWalls: CastleWallSection[],
    enemyWalls: CastleWallSection[],
    allies: CombatUnit[],
    enemies: CombatUnit[],
    projectiles: Projectile[],
    effects: VisualEffect[],
    wind: Vec2,
    prng: DeterministicPrng,
    dt: number
  ): FrontlineStepEvents {
    const events: FrontlineStepEvents = {
      craftedSpecs: [],
      thrownCount: 0,
      enemyCastleDamageDealt: 0,
      allyCastleDamageTaken: 0,
      friendlyWallDamage: 0,
      wallsBuilt: 0,
      wallsReinforced: 0,
      hitCount: 0,
      knockbackCount: 0,
      crumbleCount: 0,
      wallBlockCount: 0,
      iceFriendlyFireCount: 0,
    };

    // 1. 全クラスメイトの個人保管場所を環境温度へ緩やかに緩和
    for (const unit of allies) {
      this.physicsEngine.stepStorageAmbient(
        unit.storage,
        stage.ambientTempC,
        stage.ambientHumidity,
        dt
      );
    }
    for (const unit of enemies) {
      this.physicsEngine.stepStorageAmbient(
        unit.storage,
        stage.ambientTempC,
        stage.ambientHumidity,
        dt
      );
    }

    // 1.5 城壁物質場の同期と外気熱緩和・排水・再凍結
    for (const w of allyWalls) {
      stepWallFieldPf(w, stage.ambientTempC, dt);
    }
    for (const w of enemyWalls) {
      stepWallFieldPf(w, stage.ambientTempC, dt);
    }

    // 2. 敵クラスの簡易兵站AI（配布＋簡易温度管理）
    this.enemyLogisticsTimer -= dt;
    if (this.enemyLogisticsTimer <= 0) {
      this.enemyLogisticsTimer = stage.enemyLogisticsInterval;
      this.stepEnemyLogisticsAI(stage, enemies, enemyWalls);
    }

    // 3. 両陣営の役割分担クラスメイト行動更新
    this.stepTeamUnits(
      "ALLY",
      stage,
      allyCastle.fortressStyle,
      allies,
      allyWalls,
      enemyWalls,
      enemyCastle,
      projectiles,
      effects,
      prng,
      dt,
      events
    );
    this.stepTeamUnits(
      "ENEMY",
      stage,
      enemyCastle.fortressStyle,
      enemies,
      enemyWalls,
      allyWalls,
      allyCastle,
      projectiles,
      effects,
      prng,
      dt,
      events
    );

    // 4. 飛翔体（パス弾・投擲弾）の物理更新と着弾・貫通・諸刃判定
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.ageSec += dt;

      if (p.kind === "PASS_TO_THROWER") {
        this.stepPassProjectile(p, allies, enemies, effects, projectiles, i, dt);
        continue;
      }

      // 崩れ玉（CRUMBLE）は発射直後に空中分解する（ダメージ0）
      if (p.spec.phase === "CRUMBLE" && p.ageSec >= 0.16) {
        events.crumbleCount += 1;
        effects.push(this.createEffect("CRUMBLE", p.x, p.y, "空中分解!", "#94a3b8", 0.7));
        this.removeProjectile(projectiles, i);
        continue;
      }

      const prevY = p.y;

      // 横風（吹雪フロー P）の影響: 軽量玉（dragCoeff大）ほど大きくドリフト
      const windAccelX = wind.x * p.spec.dragCoeff * 1.65;
      p.vx += windAccelX * dt;

      // 重力（高度 z の減衰）: 過重玉（HEAVY）は重すぎて相手城壁の手前で落下する
      const gravity = p.spec.phase === "HEAVY" ? 560 : 180;
      p.vz -= gravity * dt;
      p.z += p.vz * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // 過重玉の途中落下判定
      if (p.z < 0 && p.spec.phase === "HEAVY") {
        effects.push(this.createEffect("CRUMBLE", p.x, p.y, "重すぎて落下!", "#f59e0b", 0.8));
        this.removeProjectile(projectiles, i);
        continue;
      }

      const isAllyShot = p.kind === "ALLY_SHOT";
      const ownWalls = isAllyShot ? allyWalls : enemyWalls;
      const oppWalls = isAllyShot ? enemyWalls : allyWalls;
      const oppUnits = isAllyShot ? enemies : allies;
      const oppCastle = isAllyShot ? enemyCastle : allyCastle;
      const ownWallY = isAllyShot ? ALLY_WALL_Y : ENEMY_WALL_Y;
      const oppWallY = isAllyShot ? ENEMY_WALL_Y : ALLY_WALL_Y;
      const castleHitLineY = isAllyShot ? ENEMY_CASTLE_Y + 18 : ALLY_CASTLE_Y - 18;

      // 4-A. 【氷玉の諸刃判定】射線上の自軍城壁に実ダメージ（反則は廃止）
      if (p.spec.phase === "ICE" && !p.piercedOwnWall) {
        if (crossedLineY(prevY, p.y, ownWallY, 16)) {
          const ownWall = ownWalls.find(
            (w) => w.hp > 0 && Math.abs(p.x - w.x) <= w.width * 0.5
          );
          if (ownWall) {
            p.piercedOwnWall = true;
            const selfWallDmg = 32;
            ownWall.hp = Math.max(0, ownWall.hp - selfWallDmg);
            syncWallMassWithHpPf(ownWall);
            events.iceFriendlyFireCount += 1;
            if (isAllyShot) {
              events.friendlyWallDamage += selfWallDmg;
            }
            effects.push(
              this.createEffect(
                "ICE_FRIENDLY_FIRE",
                p.x,
                ownWallY,
                `諸刃!自軍壁-${selfWallDmg}`,
                "#ef4444",
                0.95
              )
            );
          }
        }
      }

      // 4-B. 【2段構え・第1段】相手城壁区画による防御判定
      if (crossedLineY(prevY, p.y, oppWallY, 16) && !p.piercedEnemyWall) {
        const oppWall = oppWalls.find(
          (w) => w.hp > 0 && Math.abs(p.x - w.x) <= w.width * 0.5
        );
        if (oppWall) {
          const wallDmg = computeWallDamage(p.spec);
          const hpBefore = oppWall.hp;
          oppWall.hp = Math.max(0, oppWall.hp - wallDmg);
          syncWallMassWithHpPf(oppWall);
          events.wallBlockCount += 1;

          if (p.spec.phase === "ICE" && hpBefore <= wallDmg) {
            // 氷玉は壁を破壊し切ればそのまま奥の城へ高貫通！
            p.piercedEnemyWall = true;
            effects.push(
              this.createEffect(
                "WALL_BLOCK",
                p.x,
                oppWallY,
                `氷貫通!-${wallDmg}`,
                "#38bdf8",
                0.85
              )
            );
          } else {
            effects.push(
              this.createEffect(
                "WALL_BLOCK",
                p.x,
                oppWallY,
                oppWall.hp <= 0 ? "城壁崩落!" : `壁ガード-${wallDmg}`,
                oppWall.hp <= 0 ? "#f59e0b" : "#38bdf8",
                0.75
              )
            );
            this.removeProjectile(projectiles, i);
            continue;
          }
        }
      }

      // 4-C. 相手クラスメイトへの被弾判定
      const hitUnit = oppUnits.find((u) => {
        if (u.downSec > 0) return false;
        const alreadyHit = this.projectileHitUnits.get(p.id);
        if (alreadyHit && alreadyHit.has(u.id)) return false;
        return Math.hypot(u.x - p.x, u.y - p.y) < 19 * p.spec.sizeScale;
      });
      if (hitUnit) {
        let hitSet = this.projectileHitUnits.get(p.id);
        if (!hitSet) {
          hitSet = new Set<string>();
          this.projectileHitUnits.set(p.id, hitSet);
        }
        hitSet.add(hitUnit.id);

        const hitOwnerCastle = isAllyShot ? enemyCastle : allyCastle;
        const slotMul = resolveUnitSlotMultipliersFs(
          hitOwnerCastle.fortressStyle,
          hitUnit.assignedSlotIndex
        );
        const dmg = Math.round(computeUnitDamage(p.spec) * slotMul.damageTaken);
        hitUnit.hp = Math.max(0, hitUnit.hp - dmg);
        events.hitCount += 1;

        if (p.spec.phase === "OPTIMAL" || p.spec.phase === "ICE") {
          hitUnit.stunSec = 0.65;
          events.knockbackCount += 1;
          effects.push(
            this.createEffect(
              "KNOCKBACK",
              hitUnit.x,
              hitUnit.y - 16,
              p.spec.phase === "ICE" ? `氷直撃-${dmg}!` : `極上HIT-${dmg}!`,
              p.spec.phase === "ICE" ? "#67e8f9" : "#10b981",
              0.8
            )
          );
        } else {
          effects.push(
            this.createEffect("HIT", hitUnit.x, hitUnit.y - 14, `-${dmg}`, "#e2e8f0", 0.65)
          );
        }

        if (hitUnit.hp <= 0) {
          hitUnit.downSec = 4.5;
        }

        // 氷玉以外はユニット着弾で消滅（氷玉は奥の城まで貫通）
        if (p.spec.phase !== "ICE") {
          this.removeProjectile(projectiles, i);
          continue;
        }
      }

      // 4-D. 【2段構え・第2段】相手雪の城（本丸）への直撃判定
      const hitCastleLine = isAllyShot ? p.y <= castleHitLineY : p.y >= castleHitLineY;
      if (hitCastleLine && Math.abs(p.x - oppCastle.x) <= oppCastle.width * 0.5) {
        const castleDmg = computeCastleDamage(p.spec, Boolean(p.piercedEnemyWall));
        oppCastle.hp = Math.max(0, oppCastle.hp - castleDmg);
        if (isAllyShot) {
          events.enemyCastleDamageDealt += castleDmg;
        } else {
          events.allyCastleDamageTaken += castleDmg;
        }
        effects.push(
          this.createEffect(
            "CASTLE_HIT",
            p.x,
            oppCastle.y,
            p.spec.phase === "ICE" ? `城へ氷弾 -${castleDmg}!` : `城へ直撃 -${castleDmg}!`,
            isAllyShot ? "#fbbf24" : "#f87171",
            0.95
          )
        );
        this.removeProjectile(projectiles, i);
        continue;
      }

      // 画面外・寿命切れ（一人称の後方 y=350..608 からの投擲弾が即消滅しないよう y 上限を 630 に拡張）
      if (p.ageSec >= p.maxAgeSec || p.y < 10 || p.y > 630 || p.x < -40 || p.x > 1040) {
        this.removeProjectile(projectiles, i);
      }
    }

    // 5. 演出パーティクル寿命更新
    for (let i = effects.length - 1; i >= 0; i--) {
      effects[i].ageSec += dt;
      if (effects[i].ageSec >= effects[i].maxAgeSec) {
        effects.splice(i, 1);
      }
    }

    // 6. 要塞化段階 Stage 0〜5 の単方向投影更新
    const allySt = updateFortressStagePf(allyCastle.fortressStage, allyWalls, stage.wallBaseMaxHp);
    allyCastle.fortressStage = allySt.stage;
    allyCastle.iceRatio = allySt.averageIceRatio;
    const enemySt = updateFortressStagePf(enemyCastle.fortressStage, enemyWalls, stage.wallBaseMaxHp);
    enemyCastle.fortressStage = enemySt.stage;
    enemyCastle.iceRatio = enemySt.averageIceRatio;

    return events;
  }

  private createWallsForTeam(
    team: TeamSide,
    y: number,
    stage: StageConfig,
    styleId: FortressStyleId
  ): CastleWallSection[] {
    const style = getFortressStyleFs(styleId);
    const maxHp = Math.round(stage.wallBaseMaxHp * style.wallHpMultiplier);
    return WALL_SLOT_XS.map((x, slotIndex) => {
      const hpRatio = style.initialHpRatios[slotIndex] ?? 0;
      const iceRatio = style.initialIceRatios[slotIndex] ?? 0;
      const wall: CastleWallSection = {
        id: `wall_${team.toLowerCase()}_${slotIndex}`,
        team,
        slotIndex,
        x,
        y,
        width: WALL_SECTION_WIDTH,
        hp: Math.round(maxHp * hpRatio),
        maxHp,
        reinforceLevel: 0,
        snowMass: 0,
        iceMass: 0,
        meltWaterMass: 0,
        temperatureC: stage.ambientTempC,
      };
      initWallMaterialPf(wall, iceRatio, stage.ambientTempC);
      return wall;
    });
  }

  private createUnitsForTeam(
    team: TeamSide,
    teamSize: TeamSizeVariant,
    stage: StageConfig,
    prng: DeterministicPrng,
    styleId: FortressStyleId
  ): CombatUnit[] {
    const roles = getRolesForTeamSize(teamSize);
    const namePools = team === "ALLY" ? ALLY_NAMES : ENEMY_NAMES;
    const colorPool = team === "ALLY" ? ALLY_ROLE_COLORS : ENEMY_ROLE_COLORS;
    const usedCounts: Record<ClassmateRole, number> = {
      THROWER: 0,
      MAKER: 0,
      WALL_BUILDER: 0,
      WALL_REINFORCER: 0,
    };

    return roles.map((role, slotOrder) => {
      const idx = usedCounts[role]++;
      const nameList = namePools[role];
      // 4人版: slots[0..3]、5人版: slots[0..4] へ初期配置（BALANCED時は既存座標と完全一致）
      const initSlotIdx =
        role === "THROWER"
          ? idx === 0
            ? 0
            : 4
          : role === "MAKER"
            ? 1
            : role === "WALL_BUILDER"
              ? 2
              : 3;
      const slot = getSlotSpecFs(styleId, initSlotIdx);
      const y = team === "ALLY" ? ALLY_UNIT_Y + slot.yOffset : ENEMY_UNIT_Y - slot.yOffset;

      return {
        id: `${team.toLowerCase()}_${this.nextUnitId++}`,
        team,
        role,
        slotOrder,
        name: nameList[idx % nameList.length],
        x: slot.x,
        y,
        homeX: slot.x,
        vx: prng.range(-18, 18),
        hp: 100,
        maxHp: 100,
        downSec: 0,
        stunSec: 0,
        throwCooldown: 0.4 + idx * 0.25,
        workProgress: 0,
        ammoQueue: [],
        storage: this.physicsEngine.createStorage(
          stage.ambientTempC,
          stage.ambientHumidity,
          0
        ),
        accentColor: colorPool[role],
        assignedSlotIndex: slot.slotIndex,
        elevation: slot.elevation,
        special: createInitialSpecialStateSc(role, idx),
      };
    });
  }

  /**
   * 敵クラスの簡易兵站AI（G1 抽象化）
   * 一定間隔で敵クラスメイトの保管場所へ雪を配布し、作る係の保管雪を簡易に温度管理する。
   */
  private stepEnemyLogisticsAI(
    stage: StageConfig,
    enemies: CombatUnit[],
    enemyWalls: CastleWallSection[]
  ): void {
    const hasMissingWall = enemyWalls.some((w) => w.hp <= 0);
    const hasWeakWall = enemyWalls.some(
      (w) => w.hp > 0 && (w.hp < w.maxHp || w.reinforceLevel < 3)
    );

    // 1回の判断で2名分（各24）の雪を優先順位に従って配布
    for (let grant = 0; grant < 2; grant++) {
      const maker = enemies.find(
        (u) => u.role === "MAKER" && u.storage.snowAmount < BALL_SNOW_COST * 2
      );
      const builder = hasMissingWall
        ? enemies.find(
            (u) => u.role === "WALL_BUILDER" && u.storage.snowAmount < WALL_BUILD_SNOW_COST
          )
        : undefined;
      const reinforcer = hasWeakWall
        ? enemies.find(
            (u) => u.role === "WALL_REINFORCER" && u.storage.snowAmount < WALL_REINFORCE_SNOW_COST
          )
        : undefined;
      const fallback = enemies.find(
        (u) => u.storage.snowAmount < u.storage.maxCapacity - 10
      );

      const target = maker ?? builder ?? reinforcer ?? fallback;
      if (target) {
        this.physicsEngine.depositToStorage(
          target.storage,
          24,
          stage.ambientTempC,
          stage.ambientHumidity
        );
      }
    }

    // 敵の作る係の保管雪を簡易的に温度調整（極端な乾燥／融解を補正）
    const maker = enemies.find((u) => u.role === "MAKER");
    if (maker && maker.storage.snowAmount > 0) {
      if (maker.storage.moistureState === "DRY_POWDER") {
        this.physicsEngine.rubStorage(maker.storage, 0.8);
      } else if (maker.storage.moistureState === "MELTED") {
        this.physicsEngine.fanStorage(maker.storage, 0.7);
      }
    }
  }

  /**
   * 陣営内の各役割クラスメイトの行動を1フレーム更新する
   */
  private stepTeamUnits(
    team: TeamSide,
    stage: StageConfig,
    styleId: FortressStyleId,
    teamUnits: CombatUnit[],
    ownWalls: CastleWallSection[],
    oppWalls: CastleWallSection[],
    oppCastle: SnowCastle,
    projectiles: Projectile[],
    effects: VisualEffect[],
    prng: DeterministicPrng,
    dt: number,
    events: FrontlineStepEvents
  ): void {
    const isAlly = team === "ALLY";
    const style = getFortressStyleFs(styleId);
    const baseWallMax = Math.round(stage.wallBaseMaxHp * style.wallHpMultiplier);
    const throwers = teamUnits.filter((u) => u.role === "THROWER");

    for (const unit of teamUnits) {
      // ダウン回復処理
      if (unit.downSec > 0) {
        unit.downSec = Math.max(0, unit.downSec - dt);
        if (unit.downSec === 0) {
          unit.hp = Math.round(unit.maxHp * 0.65);
        }
        continue;
      }

      if (unit.stunSec > 0) {
        unit.stunSec = Math.max(0, unit.stunSec - dt);
        continue;
      }

      const slotMul = resolveUnitSlotMultipliersFs(styleId, unit.assignedSlotIndex);

      switch (unit.role) {
        case "MAKER": {
          // 自身の保管雪が不足している場合、同陣営の投げる係の保管場所から雪を引き取る
          if (unit.storage.snowAmount < BALL_SNOW_COST) {
            const donor = throwers.find((t) => t.storage.snowAmount >= BALL_SNOW_COST);
            if (donor) {
              this.transferSnowBetweenStorages(donor.storage, unit.storage, BALL_SNOW_COST);
            }
          }

          const receiver = this.pickThrowerForPass(throwers);
          if (unit.storage.snowAmount >= BALL_SNOW_COST && receiver) {
            unit.workProgress += (dt / 1.15) * slotMul.makerSpeed;
            if (unit.workProgress >= 1.0) {
              unit.workProgress = 0;
              const spec = this.physicsEngine.craftSnowballFromStorage(
                unit.storage,
                BALL_SNOW_COST
              );
              if (spec) {
                if (isAlly) {
                  events.craftedSpecs.push(spec);
                }
                this.launchPassToThrower(projectiles, unit, receiver, spec);
              }
            }
          } else {
            unit.workProgress = Math.max(0, unit.workProgress - dt * 0.5);
          }
          break;
        }

        case "THROWER": {
          this.updateThrowerPatrol(unit, prng, dt);
          unit.throwCooldown -= dt * slotMul.throwRate;
          if (unit.throwCooldown <= 0 && unit.ammoQueue.length > 0) {
            const spec = unit.ammoQueue.shift()!;
            const target = this.pickThrowTarget(oppWalls, oppCastle);
            this.fireBall(
              projectiles,
              isAlly ? "ALLY_SHOT" : "ENEMY_SHOT",
              unit,
              target.x,
              target.y,
              target.slotIndex,
              spec
            );
            unit.throwCooldown = 0.9;
            if (isAlly) {
              events.thrownCount += 1;
            }
          }
          break;
        }

        case "WALL_BUILDER": {
          const emptyWall = ownWalls.find((w) => w.hp <= 0);
          if (emptyWall && unit.storage.snowAmount >= WALL_BUILD_SNOW_COST) {
            // 対象区画付近へ移動
            unit.x += (emptyWall.x - unit.x) * Math.min(1, dt * 4);
            unit.workProgress += (dt / 1.8) * slotMul.buildSpeed;
            if (unit.workProgress >= 1.0) {
              unit.workProgress = 0;
              const stateSnapshot = unit.storage.moistureState;
              unit.storage.snowAmount = Math.max(
                0,
                unit.storage.snowAmount - WALL_BUILD_SNOW_COST
              );
              if (unit.storage.snowAmount < 0.5) {
                unit.storage.snowAmount = 0;
                unit.storage.hasMelted = false;
                unit.storage.vibrationEnergy = 0;
              }
              this.physicsEngine.updateStorageMoistureState(unit.storage);

              emptyWall.reinforceLevel = 0;
              if (stateSnapshot === "FROZEN_ICE") {
                emptyWall.maxHp = baseWallMax + 20;
                emptyWall.hp = emptyWall.maxHp;
                syncWallMassWithHpPf(emptyWall, Math.min(0.85, 0.55 + style.iceRatioBonus));
              } else if (stateSnapshot === "DRY_POWDER") {
                emptyWall.maxHp = baseWallMax;
                emptyWall.hp = Math.round(baseWallMax * 0.75);
                syncWallMassWithHpPf(emptyWall, style.iceRatioBonus);
              } else {
                emptyWall.maxHp = baseWallMax;
                emptyWall.hp = emptyWall.maxHp;
                syncWallMassWithHpPf(emptyWall, style.iceRatioBonus);
              }

              if (isAlly) {
                events.wallsBuilt += 1;
              }
              effects.push(
                this.createEffect(
                  "WALL_BUILD",
                  emptyWall.x,
                  emptyWall.y,
                  stateSnapshot === "FROZEN_ICE" ? "氷壁構築!" : "城壁構築!",
                  "#38bdf8",
                  0.85
                )
              );
            }
          } else {
            unit.x += (unit.homeX - unit.x) * Math.min(1, dt * 2.5);
            unit.workProgress = Math.max(0, unit.workProgress - dt * 0.5);
          }
          break;
        }

        case "WALL_REINFORCER": {
          const targetWall = this.pickWallToReinforce(ownWalls);
          if (targetWall && unit.storage.snowAmount >= WALL_REINFORCE_SNOW_COST) {
            unit.x += (targetWall.x - unit.x) * Math.min(1, dt * 4);
            unit.workProgress += (dt / 1.6) * slotMul.reinforceSpeed;
            if (unit.workProgress >= 1.0) {
              unit.workProgress = 0;
              const isIceSnow = unit.storage.moistureState === "FROZEN_ICE";
              unit.storage.snowAmount = Math.max(
                0,
                unit.storage.snowAmount - WALL_REINFORCE_SNOW_COST
              );
              if (unit.storage.snowAmount < 0.5) {
                unit.storage.snowAmount = 0;
                unit.storage.hasMelted = false;
                unit.storage.vibrationEnergy = 0;
              }
              this.physicsEngine.updateStorageMoistureState(unit.storage);

              let label = "壁修理!";
              const iceShare = isIceSnow ? Math.min(0.85, 0.55 + style.iceRatioBonus) : style.iceRatioBonus;
              if (targetWall.hp >= targetWall.maxHp - 8 && targetWall.reinforceLevel < 3) {
                targetWall.reinforceLevel += 1;
                targetWall.maxHp += 35;
                targetWall.hp = Math.min(targetWall.maxHp, targetWall.hp + 40);
                syncWallMassWithHpPf(targetWall, iceShare);
                enrichWallIceRatioPf(targetWall, isIceSnow ? 0.25 : style.iceRatioBonus + 0.08);
                label = `強化 Lv.${targetWall.reinforceLevel}!`;
              } else {
                const heal = isIceSnow ? 60 : 45;
                targetWall.hp = Math.min(targetWall.maxHp, targetWall.hp + heal);
                syncWallMassWithHpPf(targetWall, iceShare);
                if (isIceSnow) enrichWallIceRatioPf(targetWall, 0.22);
                label = isIceSnow ? `氷補強 +${heal}` : `修理 +${heal}`;
              }

              if (isAlly) {
                events.wallsReinforced += 1;
              }
              effects.push(
                this.createEffect("WALL_BUILD", targetWall.x, targetWall.y, label, "#818cf8", 0.8)
              );
            }
          } else {
            unit.x += (unit.homeX - unit.x) * Math.min(1, dt * 2.5);
            unit.workProgress = Math.max(0, unit.workProgress - dt * 0.5);
          }
          break;
        }
      }
    }
  }

  private transferSnowBetweenStorages(
    from: CombatUnit["storage"],
    to: CombatUnit["storage"],
    amount: number
  ): void {
    const move = Math.min(amount, from.snowAmount, to.maxCapacity - to.snowAmount);
    if (move <= 0) return;

    const prevTo = to.snowAmount;
    const nextTo = prevTo + move;
    const transferTemp = from.temperatureC;
    const transferHum = from.humidity;
    const transferVib = from.vibrationEnergy;
    const transferMelted = from.hasMelted;

    from.snowAmount = Math.max(0, from.snowAmount - move);
    if (from.snowAmount < 0.5) {
      from.snowAmount = 0;
      from.hasMelted = false;
      from.vibrationEnergy = 0;
    }
    this.physicsEngine.updateStorageMoistureState(from);

    if (prevTo < 2) {
      to.temperatureC = transferTemp;
      to.humidity = transferHum;
      to.vibrationEnergy = transferVib;
      to.hasMelted = transferMelted;
    } else {
      to.temperatureC = (to.temperatureC * prevTo + transferTemp * move) / nextTo;
      to.humidity = (to.humidity * prevTo + transferHum * move) / nextTo;
      to.vibrationEnergy = (to.vibrationEnergy * prevTo + transferVib * move) / nextTo;
      if (transferMelted && move >= prevTo) {
        to.hasMelted = true;
      }
    }
    to.snowAmount = nextTo;
    this.physicsEngine.updateStorageMoistureState(to);
  }

  private pickThrowerForPass(throwers: CombatUnit[]): CombatUnit | null {
    const candidates = throwers.filter((t) => t.downSec <= 0 && t.ammoQueue.length < 6);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.ammoQueue.length - b.ammoQueue.length);
    return candidates[0];
  }

  private launchPassToThrower(
    projectiles: Projectile[],
    maker: CombatUnit,
    thrower: CombatUnit,
    spec: SnowballSpec
  ): void {
    const travelSec = 0.28;
    projectiles.push({
      id: `proj_${this.nextProjId++}`,
      kind: "PASS_TO_THROWER",
      x: maker.x,
      y: maker.y,
      vx: (thrower.x - maker.x) / travelSec,
      vy: (thrower.y - maker.y) / travelSec,
      z: 8,
      vz: 110,
      spec,
      targetUnitId: thrower.id,
      ageSec: 0,
      maxAgeSec: travelSec,
      crumbled: false,
    });
  }

  private stepPassProjectile(
    p: Projectile,
    allies: CombatUnit[],
    enemies: CombatUnit[],
    effects: VisualEffect[],
    projectiles: Projectile[],
    index: number,
    dt: number
  ): void {
    const target =
      allies.find((u) => u.id === p.targetUnitId) ??
      enemies.find((u) => u.id === p.targetUnitId);

    if (target) {
      const remain = Math.max(0.05, p.maxAgeSec - p.ageSec);
      p.vx = (target.x - p.x) / remain;
      p.vy = (target.y - p.y) / remain;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z = Math.sin(Math.min(1, p.ageSec / p.maxAgeSec) * Math.PI) * 32;

    if (p.ageSec >= p.maxAgeSec) {
      if (target && target.downSec <= 0) {
        if (target.ammoQueue.length >= 6) {
          target.ammoQueue.shift();
        }
        target.ammoQueue.push(p.spec);
        if (target.team === "ALLY") {
          const label =
            p.spec.phase === "ICE"
              ? "氷玉(諸刃)装填!"
              : p.spec.phase === "OPTIMAL"
                ? "極上装填!"
                : "装填";
          effects.push(
            this.createEffect(
              "PASS_SPARK",
              target.x,
              target.y - 18,
              label,
              p.spec.phase === "ICE" ? "#67e8f9" : p.spec.phase === "OPTIMAL" ? "#10b981" : "#38bdf8",
              0.65
            )
          );
        }
      }
      this.removeProjectile(projectiles, index);
    }
  }

  private pickThrowTarget(
    oppWalls: CastleWallSection[],
    oppCastle: SnowCastle
  ): { x: number; y: number; slotIndex: number } {
    const broken = oppWalls.find((w) => w.hp <= 0);
    if (broken) {
      return { x: broken.x, y: oppCastle.y, slotIndex: broken.slotIndex };
    }
    const weakest = [...oppWalls].sort((a, b) => a.hp - b.hp)[0];
    return { x: weakest.x, y: weakest.y, slotIndex: weakest.slotIndex };
  }

  private pickWallToReinforce(ownWalls: CastleWallSection[]): CastleWallSection | null {
    const alive = ownWalls.filter((w) => w.hp > 0);
    // 1. 損傷している壁を優先修理
    const damaged = alive.filter((w) => w.hp < w.maxHp - 8).sort((a, b) => a.hp - b.hp);
    if (damaged.length > 0) return damaged[0];
    // 2. 強化レベルが上限未満の壁を優先強化
    const upgradable = alive
      .filter((w) => w.reinforceLevel < 3 || w.hp < w.maxHp)
      .sort((a, b) => a.reinforceLevel - b.reinforceLevel);
    return upgradable[0] ?? null;
  }

  private updateThrowerPatrol(
    unit: CombatUnit,
    prng: DeterministicPrng,
    dt: number
  ): void {
    const minX = unit.homeX - 36;
    const maxX = unit.homeX + 36;
    unit.x += unit.vx * dt;
    if (unit.x < minX) {
      unit.x = minX;
      unit.vx = Math.abs(unit.vx) + 10;
    } else if (unit.x > maxX) {
      unit.x = maxX;
      unit.vx = -Math.abs(unit.vx) - 10;
    } else if (prng.next() < dt * 0.65) {
      unit.vx = prng.range(-28, 28);
    }
  }

  private fireBall(
    projectiles: Projectile[],
    kind: "ALLY_SHOT" | "ENEMY_SHOT",
    shooter: CombatUnit,
    targetX: number,
    targetY: number,
    targetSlotIndex: number,
    spec: SnowballSpec
  ): void {
    const dx = targetX - shooter.x;
    const dy = targetY - shooter.y;
    const dist = Math.max(1, Math.hypot(dx, dy));

    const speed =
      spec.phase === "ICE"
        ? 390
        : spec.phase === "OPTIMAL"
          ? 340
          : spec.phase === "HEAVY"
            ? 210
            : 270;

    projectiles.push({
      id: `proj_${this.nextProjId++}`,
      kind,
      x: shooter.x,
      y: shooter.y + (kind === "ALLY_SHOT" ? -14 : 14),
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      z: 18 + shooter.elevation * 0.6,
      vz: spec.phase === "HEAVY" ? 105 : 125,
      spec,
      targetSlotIndex,
      ageSec: 0,
      maxAgeSec: 2.6,
      crumbled: false,
      piercedOwnWall: false,
      piercedEnemyWall: false,
    });
  }

  private removeProjectile(projectiles: Projectile[], index: number): void {
    const [removed] = projectiles.splice(index, 1);
    if (removed) {
      this.projectileHitUnits.delete(removed.id);
    }
  }

  private createEffect(
    kind: VisualEffect["kind"],
    x: number,
    y: number,
    label: string,
    color: string,
    maxAgeSec: number
  ): VisualEffect {
    return {
      id: `fx_${this.nextEffectId++}`,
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

function computeUnitHomeX(
  role: ClassmateRole,
  roleIndex: number,
  teamSize: TeamSizeVariant
): number {
  switch (role) {
    case "THROWER":
      if (teamSize === 5) {
        return roleIndex === 0 ? 430 : 570;
      }
      return 500;
    case "MAKER":
      // 左右開口区画(240/760)の射線を塞がない中央区画寄りの後方位置
      return 375;
    case "WALL_BUILDER":
      return 625;
    case "WALL_REINFORCER":
      return 875;
  }
}

function crossedLineY(prevY: number, currY: number, lineY: number, tolerance: number): boolean {
  const minY = Math.min(prevY, currY) - tolerance;
  const maxY = Math.max(prevY, currY) + tolerance;
  return lineY >= minY && lineY <= maxY;
}

function computeWallDamage(spec: SnowballSpec): number {
  const base =
    spec.phase === "ICE"
      ? 85
      : spec.phase === "OPTIMAL"
        ? 42
        : spec.phase === "HEAVY"
          ? 26
          : 20;
  return Math.round(base * spec.sizeScale);
}

function computeUnitDamage(spec: SnowballSpec): number {
  const base =
    spec.phase === "ICE"
      ? 75
      : spec.phase === "OPTIMAL"
        ? 46
        : spec.phase === "HEAVY"
          ? 26
          : 22;
  return Math.round(base * spec.sizeScale);
}

function computeCastleDamage(spec: SnowballSpec, piercedEnemyWall: boolean): number {
  if (spec.phase === "ICE") {
    return Math.round((piercedEnemyWall ? 48 : 78) * spec.sizeScale);
  }
  const base = spec.phase === "OPTIMAL" ? 38 : spec.phase === "HEAVY" ? 24 : 18;
  return Math.round(base * spec.sizeScale);
}
