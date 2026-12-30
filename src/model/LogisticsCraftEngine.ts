import { SnowPhysicsEngine } from "./SnowPhysicsEngine.js";
import { SpacePacketEngine, WORK_AREA_BOUNDS } from "./SpacePacketEngine.js";
import {
  Facility,
  FacilityKind,
  SnowballSpec,
  SnowWall,
  SpacePacketGrid,
} from "./types.js";

/** 自動設備が生成した雪玉の出力イベント */
export interface AutoProducedBall {
  originX: number;
  originY: number;
  spec: SnowballSpec;
}

/**
 * 兵站自動化クラフト・雪壁エンジン（レガシー保持）
 *
 * 【G3 方針による無効化】
 * パワーディフェンス化に伴い、トング製造機・転がしレーン・ミニストーブ・扇風機は
 * グリッド直結の自動供給と環境改変の役割を終えたため、本ラウンドでは
 * UI・入力・GameViewModel の実行ループから無効化している（コードのみ保持）。
 * 後継は「作る係／城壁を作る係／城壁を強化する係」と「擦る／うちわで仰ぐ」操作。
 */
export class LogisticsCraftEngine {
  private nextFacilityId = 1;
  private nextWallId = 1;

  constructor(
    private readonly spaceEngine: SpacePacketEngine,
    private readonly physicsEngine: SnowPhysicsEngine
  ) {}

  /** 作業エリア内に設備を配置する */
  public placeFacility(
    facilities: Facility[],
    kind: FacilityKind,
    x: number,
    y: number,
    intervalSec: number
  ): Facility | null {
    // 作業エリア内に収める
    if (
      x < WORK_AREA_BOUNDS.left + 20 ||
      x > WORK_AREA_BOUNDS.right - 20 ||
      y < WORK_AREA_BOUNDS.top + 18 ||
      y > WORK_AREA_BOUNDS.bottom - 18
    ) {
      return null;
    }

    // 既存設備との近接重複を防止
    for (const f of facilities) {
      if (Math.hypot(f.x - x, f.y - y) < 58) {
        return null;
      }
    }

    const facility: Facility = {
      id: `fac_${this.nextFacilityId++}`,
      kind,
      x,
      y,
      cooldownSec: intervalSec * 0.4,
      intervalSec,
      rollingProgress: 0,
      rollingScale: 0.7,
    };
    facilities.push(facility);
    return facility;
  }

  /** 前線と作業エリアの境界付近に正圧クッション「雪壁（バリケード）」を構築する */
  public buildSnowWall(walls: SnowWall[], x: number): SnowWall | null {
    const clampedX = Math.max(95, Math.min(905, x));
    const wallY = 332; // 前線味方の少し手前〜防御ライン

    // 既存の雪壁と重なりすぎないかチェック（重なる場合は補修として回復）
    for (const w of walls) {
      if (Math.abs(w.x - clampedX) < 76) {
        if (w.hp < w.maxHp) {
          w.hp = w.maxHp;
          return w;
        }
        return null;
      }
    }

    const wall: SnowWall = {
      id: `wall_${this.nextWallId++}`,
      x: clampedX,
      y: wallY,
      width: 96,
      hp: 100,
      maxHp: 100,
    };
    walls.push(wall);
    return wall;
  }

  /**
   * 自動化設備（製造機・坂道転がしレーン）の生産サイクルを更新する
   * ※ ストーブ／扇風機の環境影響は SpacePacketEngine.step() で適用済み
   */
  public stepFacilities(
    facilities: Facility[],
    grid: SpacePacketGrid,
    dt: number
  ): AutoProducedBall[] {
    const produced: AutoProducedBall[] = [];

    for (const f of facilities) {
      if (f.kind === "PRESS_MACHINE") {
        f.cooldownSec -= dt;
        if (f.cooldownSec <= 0) {
          f.cooldownSec = f.intervalSec;
          const scooped = this.spaceEngine.scoopSnow(grid, f.x, f.y, 16);
          if (scooped && scooped.scooped >= 8) {
            const kind = this.physicsEngine.classifySnowKind(
              scooped.temperatureC,
              scooped.humidity
            );
            // 製造機は安全制御付き（氷玉にはしない）だが、環境が悪いと品質が落ちる
            let density = 0.72;
            let quality = 86;
            let phase: SnowballSpec["phase"] = "OPTIMAL";

            if (kind === "POWDER") {
              // パウダースノーのままでは固まりにくい（ストーブで温めると極上化）
              density = 0.5;
              quality = 62;
              phase = "LIGHT";
            } else if (kind === "WET") {
              // ベチャ雪のままでは重くなりやすい（扇風機で冷やすと極上化）
              density = 0.89;
              quality = 68;
              phase = "HEAVY";
            }

            const spec = this.physicsEngine.buildSpec(
              phase,
              density,
              quality,
              "PRESS_MACHINE",
              1.0
            );
            produced.push({ originX: f.x, originY: f.y - 14, spec });
          }
        }
      } else if (f.kind === "ROLLING_LANE") {
        // 坂道転がしレーン: 転がしながら周囲の雪を吸収し雪だるま式に成長
        f.rollingProgress += dt / f.intervalSec;
        const sample = this.spaceEngine.getCellAt(grid, f.x, f.y);
        const snowRichness = sample ? Math.min(1, sample.snowDepth / 55) : 0.6;
        f.rollingScale = 0.7 + f.rollingProgress * (0.85 * snowRichness);

        if (f.rollingProgress >= 1.0) {
          f.rollingProgress = 0;
          const scooped = this.spaceEngine.scoopSnow(grid, f.x, f.y, 24);
          if (scooped && scooped.scooped >= 10) {
            const kind = this.physicsEngine.classifySnowKind(
              scooped.temperatureC,
              scooped.humidity
            );
            // 転がしレーンは大型・高威力の極上玉を生成（パウダースノーはやや軽め）
            const scale = Math.max(1.2, Math.min(1.55, f.rollingScale));
            const phase: SnowballSpec["phase"] = kind === "POWDER" ? "LIGHT" : "OPTIMAL";
            const density = kind === "POWDER" ? 0.56 : 0.76;
            const quality = kind === "POWDER" ? 74 : 95;
            const spec = this.physicsEngine.buildSpec(
              phase,
              density,
              quality,
              "ROLLING_LANE",
              scale
            );
            produced.push({ originX: f.x, originY: f.y - 26, spec });
          }
          f.rollingScale = 0.7;
        }
      }
    }

    return produced;
  }

  /** 耐久が0になった雪壁を除去する */
  public cleanupDestroyedWalls(walls: SnowWall[]): void {
    for (let i = walls.length - 1; i >= 0; i--) {
      if (walls[i].hp <= 0) {
        walls.splice(i, 1);
      }
    }
  }
}
