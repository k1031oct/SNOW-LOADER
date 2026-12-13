import { DeterministicPrng } from "./DeterministicPrng.js";
import { SnowPhysicsEngine } from "./SnowPhysicsEngine.js";
import {
  CombatUnit,
  Projectile,
  SnowballSpec,
  SnowWall,
  StageConfig,
  Vec2,
  VisualEffect,
} from "./types.js";

/** 前線AI更新の結果イベント */
export interface FrontlineStepEvents {
  defeatedEnemyNames: string[];
  allyDamageTaken: number;
  foulIceBallBy: string | null;
  hitCount: number;
  knockbackCount: number;
  crumbleCount: number;
  wallBlockCount: number;
}

const ALLY_NAMES = ["番長タロウ", "エースミサキ", "眼鏡ケンジ"];
const ALLY_COLORS = ["#3b82f6", "#0ea5e9", "#6366f1"];
const ENEMY_NAMES = [
  "生徒会・赤鬼",
  "雪組・風魔",
  "スキー部主将",
  "書記・氷室",
  "保健委員",
  "帰宅部エース",
];

/**
 * 前線AI対戦コントローラー（FirstGamePackage AIController 準拠）
 * 味方AI vs 敵AI の自律戦闘と、供給雪玉の物理パラメータ（質量・密度・空気抵抗・相）の戦場反映を司る。
 */
export class FrontlineAIController {
  private nextUnitId = 1;
  private nextProjId = 1;
  private nextEffectId = 1;
  private enemySpawnTimer = 0;

  constructor(private readonly physicsEngine: SnowPhysicsEngine) {}

  /** ステージ開始時の初期味方・敵ユニットを生成する */
  public createInitialUnits(
    stage: StageConfig,
    prng: DeterministicPrng
  ): { allies: CombatUnit[]; enemies: CombatUnit[]; remainingSpawns: number } {
    this.enemySpawnTimer = 1.6;
    const allies: CombatUnit[] = [];
    for (let i = 0; i < stage.allyCount; i++) {
      const spacing = 720 / Math.max(1, stage.allyCount);
      const x = 140 + spacing * (i + 0.5);
      allies.push({
        id: `ally_${this.nextUnitId++}`,
        team: "ALLY",
        name: ALLY_NAMES[i % ALLY_NAMES.length],
        x,
        y: 268,
        vx: prng.range(-25, 25),
        hp: 100,
        maxHp: 100,
        throwCooldown: 0.9 + i * 0.4,
        stunSec: 0,
        ammoQueue: [
          this.physicsEngine.buildSpec("OPTIMAL", 0.72, 82, "EMERGENCY", 1.0),
        ],
        isFouledOut: false,
        accentColor: ALLY_COLORS[i % ALLY_COLORS.length],
      });
    }

    const initialEnemies = Math.min(3, stage.enemyWaveCount);
    const enemies: CombatUnit[] = [];
    for (let i = 0; i < initialEnemies; i++) {
      enemies.push(this.spawnEnemyUnit(stage, prng, i));
    }

    return {
      allies,
      enemies,
      remainingSpawns: Math.max(0, stage.enemyWaveCount - initialEnemies),
    };
  }

  /** プレイヤーまたは自動化設備から味方AIへ雪玉をトス飛翔させる */
  public launchTossToAlly(
    projectiles: Projectile[],
    allies: readonly CombatUnit[],
    originX: number,
    originY: number,
    targetX: number,
    spec: SnowballSpec
  ): CombatUnit | null {
    const aliveAllies = allies.filter((a) => a.hp > 0 && !a.isFouledOut);
    if (aliveAllies.length === 0) return null;

    // フリック先のX座標に最も近い生存味方をターゲットに選定
    let best = aliveAllies[0];
    let bestDist = Math.abs(best.x - targetX);
    for (const ally of aliveAllies) {
      const d = Math.abs(ally.x - targetX);
      if (d < bestDist) {
        best = ally;
        bestDist = d;
      }
    }

    const travelSec = 0.42;
    const vx = (best.x - originX) / travelSec;
    const vy = (best.y - originY) / travelSec;

    projectiles.push({
      id: `proj_${this.nextProjId++}`,
      kind: "TOSS_TO_ALLY",
      x: originX,
      y: originY,
      vx,
      vy,
      z: 0,
      vz: 180,
      spec,
      targetUnitId: best.id,
      ageSec: 0,
      maxAgeSec: travelSec,
      crumbled: false,
    });

    return best;
  }

  /**
   * 前線AI・弾道・衝突・ウェーブ増援を1フレーム更新する
   */
  public step(
    stage: StageConfig,
    allies: CombatUnit[],
    enemies: CombatUnit[],
    remainingSpawnsRef: { count: number },
    projectiles: Projectile[],
    walls: SnowWall[],
    effects: VisualEffect[],
    wind: Vec2,
    prng: DeterministicPrng,
    dt: number
  ): FrontlineStepEvents {
    const events: FrontlineStepEvents = {
      defeatedEnemyNames: [],
      allyDamageTaken: 0,
      foulIceBallBy: null,
      hitCount: 0,
      knockbackCount: 0,
      crumbleCount: 0,
      wallBlockCount: 0,
    };

    // 1. 敵ウェーブ増援
    const aliveEnemies = enemies.filter((e) => e.hp > 0);
    if (remainingSpawnsRef.count > 0 && aliveEnemies.length < 4) {
      this.enemySpawnTimer -= dt;
      if (this.enemySpawnTimer <= 0) {
        enemies.push(this.spawnEnemyUnit(stage, prng, enemies.length));
        remainingSpawnsRef.count -= 1;
        this.enemySpawnTimer = Math.max(1.5, stage.enemyThrowInterval * 0.95);
      }
    }

    // 2. 味方AIの移動・投擲
    for (const ally of allies) {
      if (ally.hp <= 0 || ally.isFouledOut) continue;

      if (ally.stunSec > 0) {
        ally.stunSec = Math.max(0, ally.stunSec - dt);
      } else {
        this.updateUnitStrafe(ally, 85, 915, prng, dt);
      }

      ally.throwCooldown -= dt;
      const targets = enemies.filter((e) => e.hp > 0);
      if (ally.throwCooldown <= 0 && targets.length > 0) {
        // 供給された雪玉を優先使用（弾切れ時は低速で応急玉を自作）
        let spec: SnowballSpec;
        if (ally.ammoQueue.length > 0) {
          spec = ally.ammoQueue.shift()!;
          ally.throwCooldown = 0.85;
        } else {
          spec = this.physicsEngine.buildSpec("LIGHT", 0.44, 38, "EMERGENCY", 0.9);
          ally.throwCooldown = 2.4;
        }

        // 【仕様準拠】氷玉（凶器）を味方が投げた瞬間に反則退場！
        if (spec.phase === "ICE") {
          ally.isFouledOut = true;
          events.foulIceBallBy = ally.name;
          effects.push(
            this.createEffect("ICE_FOUL", ally.x, ally.y - 24, "反則退場！氷玉！", "#ef4444", 1.5)
          );
          return events;
        }

        const target = this.pickNearestTarget(ally, targets);
        this.fireBall(projectiles, "ALLY_SHOT", ally, target, spec);
      }
    }

    // 3. 敵AIの移動・投擲
    const aliveAllies = allies.filter((a) => a.hp > 0 && !a.isFouledOut);
    for (const enemy of enemies) {
      if (enemy.hp <= 0) continue;

      if (enemy.stunSec > 0) {
        enemy.stunSec = Math.max(0, enemy.stunSec - dt);
      } else {
        this.updateUnitStrafe(enemy, 90, 910, prng, dt);
      }

      enemy.throwCooldown -= dt;
      if (enemy.throwCooldown <= 0 && aliveAllies.length > 0) {
        const target = this.pickNearestTarget(enemy, aliveAllies);
        const enemySpec = this.physicsEngine.buildSpec("STANDARD" as never, 0.7, 70, "EMERGENCY", 1.0);
        // 敵の通常雪玉は OPTIMAL よりやや弱い標準弾
        enemySpec.phase = "LIGHT";
        enemySpec.dragCoeff = 0.25;
        this.fireBall(projectiles, "ENEMY_SHOT", enemy, target, enemySpec);
        enemy.throwCooldown = stage.enemyThrowInterval * prng.range(0.8, 1.25);
      }
    }

    // 4. 飛翔体（トス＆投擲弾）の物理更新と着弾判定
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.ageSec += dt;

      if (p.kind === "TOSS_TO_ALLY") {
        // プレイヤー→味方AIへのトス
        const targetAlly = allies.find((a) => a.id === p.targetUnitId && a.hp > 0);
        if (targetAlly) {
          const remain = Math.max(0.05, p.maxAgeSec - p.ageSec);
          p.vx = (targetAlly.x - p.x) / remain;
          p.vy = (targetAlly.y - p.y) / remain;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z = Math.sin(Math.min(1, p.ageSec / p.maxAgeSec) * Math.PI) * 58;

        if (p.ageSec >= p.maxAgeSec) {
          if (targetAlly && targetAlly.hp > 0 && !targetAlly.isFouledOut) {
            // キュー上限は6発（溢れた古い玉は破棄）
            if (targetAlly.ammoQueue.length >= 6) {
              targetAlly.ammoQueue.shift();
            }
            targetAlly.ammoQueue.push(p.spec);
            effects.push(
              this.createEffect(
                "TOSS_SPARK",
                targetAlly.x,
                targetAlly.y - 18,
                p.spec.phase === "OPTIMAL" ? "極上装填!" : p.spec.phase === "ICE" ? "危険:氷玉!" : "装填",
                p.spec.phase === "ICE" ? "#ef4444" : p.spec.phase === "OPTIMAL" ? "#10b981" : "#38bdf8",
                0.75
              )
            );
          }
          projectiles.splice(i, 1);
        }
        continue;
      }

      // 崩れ玉（CRUMBLE）は発射直後に空中分解する（0ダメージ）
      if (p.kind === "ALLY_SHOT" && p.spec.phase === "CRUMBLE" && p.ageSec >= 0.16) {
        events.crumbleCount += 1;
        effects.push(this.createEffect("CRUMBLE", p.x, p.y, "空中分解!", "#94a3b8", 0.7));
        projectiles.splice(i, 1);
        continue;
      }

      // 横風（吹雪フロー P）の影響: 軽量玉（dragCoeff大）ほど大きく流される
      const windAccelX = wind.x * p.spec.dragCoeff * 1.65;
      p.vx += windAccelX * dt;

      // 重力（高度 z の減衰）: 過重玉（HEAVY）は重すぎて前線手前で落下する
      const gravity = p.spec.phase === "HEAVY" ? 560 : 210;
      p.vz -= gravity * dt;
      p.z += p.vz * dt;

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // 過重玉の途中落下判定
      if (p.z < 0 && p.kind === "ALLY_SHOT" && p.spec.phase === "HEAVY") {
        effects.push(this.createEffect("CRUMBLE", p.x, p.y, "重すぎて届かない!", "#f59e0b", 0.8));
        projectiles.splice(i, 1);
        continue;
      }

      // 雪壁（バリケード）による敵雪玉の吸収・遮断
      if (p.kind === "ENEMY_SHOT") {
        const hitWall = walls.find(
          (w) =>
            w.hp > 0 &&
            Math.abs(p.y - (w.y - 54)) < 26 &&
            Math.abs(p.x - w.x) < w.width * 0.55
        );
        if (hitWall) {
          hitWall.hp = Math.max(0, hitWall.hp - 18);
          events.wallBlockCount += 1;
          effects.push(this.createEffect("WALL_BLOCK", p.x, p.y, "雪壁ガード!", "#38bdf8", 0.65));
          projectiles.splice(i, 1);
          continue;
        }
      }

      // 味方弾 → 敵ユニット着弾判定
      if (p.kind === "ALLY_SHOT") {
        const hitEnemy = enemies.find(
          (e) => e.hp > 0 && Math.hypot(e.x - p.x, e.y - p.y) < 26 * p.spec.sizeScale
        );
        if (hitEnemy) {
          const baseDmg =
            p.spec.phase === "OPTIMAL"
              ? 46 * p.spec.sizeScale
              : p.spec.phase === "HEAVY"
                ? 28 * p.spec.sizeScale
                : 20 * p.spec.sizeScale;
          const damage = Math.round(baseDmg);
          hitEnemy.hp = Math.max(0, hitEnemy.hp - damage);
          events.hitCount += 1;

          // 極上玉は確定ノックバック＋硬直
          if (p.spec.phase === "OPTIMAL") {
            hitEnemy.y = Math.max(58, hitEnemy.y - 14 * p.spec.sizeScale);
            hitEnemy.stunSec = 0.65;
            events.knockbackCount += 1;
            effects.push(
              this.createEffect(
                "KNOCKBACK",
                hitEnemy.x,
                hitEnemy.y - 16,
                `極上HIT -${damage}!`,
                "#10b981",
                0.85
              )
            );
          } else {
            effects.push(
              this.createEffect("HIT", hitEnemy.x, hitEnemy.y - 14, `-${damage}`, "#e2e8f0", 0.65)
            );
          }

          if (hitEnemy.hp <= 0) {
            events.defeatedEnemyNames.push(hitEnemy.name);
          }
          projectiles.splice(i, 1);
          continue;
        }
      }

      // 敵弾 → 味方ユニット着弾判定
      if (p.kind === "ENEMY_SHOT") {
        const hitAlly = allies.find(
          (a) => a.hp > 0 && !a.isFouledOut && Math.hypot(a.x - p.x, a.y - p.y) < 24
        );
        if (hitAlly) {
          const damage = 14;
          hitAlly.hp = Math.max(0, hitAlly.hp - damage);
          events.allyDamageTaken += damage;
          effects.push(
            this.createEffect("HIT", hitAlly.x, hitAlly.y - 14, `-${damage}`, "#f97316", 0.7)
          );
          projectiles.splice(i, 1);
          continue;
        }
      }

      // 画面外・寿命切れ
      if (p.ageSec >= p.maxAgeSec || p.y < 20 || p.y > 350 || p.x < -40 || p.x > 1040) {
        projectiles.splice(i, 1);
      }
    }

    // 5. 演出パーティクル寿命更新
    for (let i = effects.length - 1; i >= 0; i--) {
      effects[i].ageSec += dt;
      if (effects[i].ageSec >= effects[i].maxAgeSec) {
        effects.splice(i, 1);
      }
    }

    return events;
  }

  private spawnEnemyUnit(
    stage: StageConfig,
    prng: DeterministicPrng,
    index: number
  ): CombatUnit {
    return {
      id: `enemy_${this.nextUnitId++}`,
      team: "ENEMY",
      name: ENEMY_NAMES[index % ENEMY_NAMES.length],
      x: prng.range(140, 860),
      y: prng.range(78, 128),
      vx: prng.range(-55, 55),
      hp: stage.enemyHp,
      maxHp: stage.enemyHp,
      throwCooldown: stage.enemyThrowInterval * prng.range(0.6, 1.3),
      stunSec: 0,
      ammoQueue: [],
      isFouledOut: false,
      accentColor: "#ef4444",
    };
  }

  private updateUnitStrafe(
    unit: CombatUnit,
    minX: number,
    maxX: number,
    prng: DeterministicPrng,
    dt: number
  ): void {
    unit.x += unit.vx * dt;
    if (unit.x < minX) {
      unit.x = minX;
      unit.vx = Math.abs(unit.vx) + 12;
    } else if (unit.x > maxX) {
      unit.x = maxX;
      unit.vx = -Math.abs(unit.vx) - 12;
    } else if (prng.next() < dt * 0.7) {
      unit.vx = prng.range(-55, 55);
    }
    // ノックバックで下がった敵はゆっくり前線へ戻る
    if (unit.team === "ENEMY" && unit.y < 105) {
      unit.y += 12 * dt;
    }
  }

  private pickNearestTarget(source: CombatUnit, candidates: CombatUnit[]): CombatUnit {
    let best = candidates[0];
    let bestDist = Math.hypot(best.x - source.x, best.y - source.y);
    for (const c of candidates) {
      const d = Math.hypot(c.x - source.x, c.y - source.y);
      if (d < bestDist) {
        best = c;
        bestDist = d;
      }
    }
    return best;
  }

  private fireBall(
    projectiles: Projectile[],
    kind: "ALLY_SHOT" | "ENEMY_SHOT",
    shooter: CombatUnit,
    target: CombatUnit,
    spec: SnowballSpec
  ): void {
    const dx = target.x - shooter.x;
    const dy = target.y - shooter.y;
    const dist = Math.max(1, Math.hypot(dx, dy));

    // 過重玉は初速が低く重いため届きにくい、極上玉は高速直進
    const speed =
      kind === "ENEMY_SHOT"
        ? 235
        : spec.phase === "OPTIMAL"
          ? 360
          : spec.phase === "HEAVY"
            ? 210
            : 270;

    projectiles.push({
      id: `proj_${this.nextProjId++}`,
      kind,
      x: shooter.x,
      y: shooter.y + (kind === "ALLY_SHOT" ? -16 : 16),
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      z: 16,
      vz: spec.phase === "HEAVY" ? 135 : 95,
      spec,
      ageSec: 0,
      maxAgeSec: 2.2,
      crumbled: false,
    });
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
