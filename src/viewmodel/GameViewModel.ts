import { DeterministicPrng } from "../model/DeterministicPrng.js";
import { FrontlineAIController } from "../model/FrontlineAIController.js";
import { LogisticsCraftEngine } from "../model/LogisticsCraftEngine.js";
import { SnowPhysicsEngine } from "../model/SnowPhysicsEngine.js";
import { SpacePacketEngine } from "../model/SpacePacketEngine.js";
import {
  BattleNotification,
  CombatUnit,
  CraftingState,
  Facility,
  FacilityCatalogItem,
  FacilityKind,
  GameOverReason,
  GamePhase,
  GameUiState,
  PlayerTool,
  Projectile,
  ScoreBreakdown,
  SnowWall,
  SpacePacketGrid,
  StageConfig,
  VisualEffect,
} from "../model/types.js";
import { SNOW_WALL_COST, StageDataRepository } from "../repository/StageDataRepository.js";

/** View 側へ通知する効果音トリガー */
export type SoundCue =
  | "SCOOP"
  | "COMPRESS_TICK"
  | "ICE_WARNING"
  | "TOSS"
  | "HIT"
  | "KNOCKBACK"
  | "CRUMBLE"
  | "FOUL_WHISTLE"
  | "BUILD"
  | "WALL_BLOCK"
  | "VICTORY";

export type StateListener = (state: GameUiState) => void;
export type SoundListener = (cue: SoundCue) => void;

/**
 * ゲーム全体の状態管理と更新ループを統括する ViewModel
 * （MVVM + Repository パターン準拠）
 */
export class GameViewModel {
  private readonly spaceEngine = new SpacePacketEngine();
  private readonly physicsEngine = new SnowPhysicsEngine();
  private readonly logisticsEngine = new LogisticsCraftEngine(
    this.spaceEngine,
    this.physicsEngine
  );
  private readonly frontlineAI = new FrontlineAIController(this.physicsEngine);

  private phase: GamePhase = "TITLE";
  private gameOverReason: GameOverReason = "NONE";
  private stage: StageConfig;
  private elapsedSec = 0;
  private packets: SpacePacketGrid;
  private crafting: CraftingState;
  private snowStock = 0;
  private selectedTool: PlayerTool = "CRAFT";
  private allies: CombatUnit[] = [];
  private enemies: CombatUnit[] = [];
  private remainingEnemySpawns = { count: 0 };
  private projectiles: Projectile[] = [];
  private facilities: Facility[] = [];
  private walls: SnowWall[] = [];
  private effects: VisualEffect[] = [];
  private notifications: BattleNotification[] = [];
  private prng = new DeterministicPrng(20261213);

  private defeatedEnemies = 0;
  private suppliedQualities: number[] = [];
  private allyDamageTaken = 0;
  private foulOccurred = false;
  private soundMuted = false;

  private nextNoticeId = 1;
  private compressSoundAcc = 0;

  private readonly stateListeners = new Set<StateListener>();
  private readonly soundListeners = new Set<SoundListener>();

  constructor(private readonly repository: StageDataRepository) {
    this.stage = this.repository.getStages()[0];
    this.packets = this.spaceEngine.createGrid(this.stage);
    this.crafting = this.physicsEngine.createEmptyCraftingState(
      this.stage.ambientTempC,
      this.stage.ambientHumidity
    );
  }

  /** UI状態の購読登録 */
  public subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.getUiState());
    return () => this.stateListeners.delete(listener);
  }

  /** 効果音トリガーの購読登録 */
  public subscribeSound(listener: SoundListener): () => void {
    this.soundListeners.add(listener);
    return () => this.soundListeners.delete(listener);
  }

  /** 設備カタログを取得する */
  public getFacilityCatalog(): FacilityCatalogItem[] {
    return this.repository.getFacilityCatalog();
  }

  /** 指定ステージでゲームを開始する */
  public startStage(stageId: string, seed = Date.now()): void {
    this.stage = this.repository.getStageById(stageId);
    this.prng = new DeterministicPrng(seed);
    this.phase = "PLAYING";
    this.gameOverReason = "NONE";
    this.elapsedSec = 0;
    this.packets = this.spaceEngine.createGrid(this.stage);
    this.crafting = this.physicsEngine.createEmptyCraftingState(
      this.stage.ambientTempC,
      this.stage.ambientHumidity
    );
    this.snowStock = this.stage.initialSnowStock;
    this.selectedTool = "CRAFT";
    this.projectiles = [];
    this.facilities = [];
    this.walls = [];
    this.effects = [];
    this.notifications = [];
    this.defeatedEnemies = 0;
    this.suppliedQualities = [];
    this.allyDamageTaken = 0;
    this.foulOccurred = false;

    const initial = this.frontlineAI.createInitialUnits(this.stage, this.prng);
    this.allies = initial.allies;
    this.enemies = initial.enemies;
    this.remainingEnemySpawns = { count: initial.remainingSpawns };

    this.pushNotice(`${this.stage.title} 開始！ ${this.stage.strategyHint}`, "INFO");
    this.emitState();
  }

  /** タイトル画面へ戻る */
  public returnToTitle(): void {
    this.phase = "TITLE";
    this.emitState();
  }

  /** ツール（握り／雪壁／各種設備）を切り替える */
  public selectTool(tool: PlayerTool): void {
    this.selectedTool = tool;
    if (tool !== "CRAFT") {
      this.crafting.isCompressing = false;
    }
    this.emitState();
  }

  /** 音声ミュートを切り替える */
  public toggleMute(): void {
    this.soundMuted = !this.soundMuted;
    this.emitState();
  }

  /**
   * ドラッグによる雪かき（収集）
   * 空間パケットから雪を採取し、手元の作業雪および余剰雪ストック（設備・雪壁用）へ加算する。
   */
  public scoopAt(x: number, y: number, amount = 14): boolean {
    if (this.phase !== "PLAYING") return false;
    const res = this.spaceEngine.scoopSnow(this.packets, x, y, amount);
    if (!res || res.scooped <= 0.5) return false;

    this.physicsEngine.addScoopedSnow(
      this.crafting,
      res.scooped,
      res.temperatureC,
      res.humidity
    );
    // かき集めた雪の一部は余剰雪ストックにも蓄積（設備・雪壁ビルド用）
    this.snowStock = Math.min(300, this.snowStock + res.scooped * 0.45);
    this.emitSound("SCOOP");
    return true;
  }

  /** 長押しによる圧縮開始 */
  public beginCompression(): void {
    if (this.phase !== "PLAYING" || !this.crafting.hasSnow) return;
    this.crafting.isCompressing = true;
    this.compressSoundAcc = 0;
  }

  /** 長押しによる圧縮終了 */
  public endCompression(): void {
    this.crafting.isCompressing = false;
  }

  /**
   * フリック／スワイプによる前線味方へのトス供給
   */
  public tossCraftedSnowball(originX: number, originY: number, targetX: number): boolean {
    if (this.phase !== "PLAYING" || !this.crafting.hasSnow) return false;

    this.crafting.isCompressing = false;
    const spec = this.physicsEngine.finalizeSnowball(this.crafting, "PLAYER", 1.0);
    const targetAlly = this.frontlineAI.launchTossToAlly(
      this.projectiles,
      this.allies,
      originX,
      originY,
      targetX,
      spec
    );

    if (!targetAlly) return false;

    this.suppliedQualities.push(spec.qualityScore);
    if (spec.phase === "OPTIMAL") {
      this.pushNotice(`極上玉 (品質${spec.qualityScore}) を ${targetAlly.name} へトス！`, "GOOD");
    } else if (spec.phase === "ICE") {
      this.pushNotice(`危険！氷玉を ${targetAlly.name} へ供給してしまった！`, "DANGER");
    } else if (spec.phase === "CRUMBLE") {
      this.pushNotice("圧縮不足！崩れ玉になってしまった…", "WARN");
    }

    // 手元をリセット
    this.crafting = this.physicsEngine.createEmptyCraftingState(
      this.packets.ambientTempC,
      this.packets.ambientHumidity
    );
    this.emitSound("TOSS");
    this.emitState();
    return true;
  }

  /** 選択中のビルドツールで設備または雪壁を配置する */
  public placeSelectedBuild(x: number, y: number): boolean {
    if (this.phase !== "PLAYING") return false;

    if (this.selectedTool === "WALL") {
      if (this.snowStock < SNOW_WALL_COST) {
        this.pushNotice(`雪ストック不足（雪壁には ${SNOW_WALL_COST} 必要）`, "WARN");
        this.emitState();
        return false;
      }
      const built = this.logisticsEngine.buildSnowWall(this.walls, x);
      if (!built) {
        this.pushNotice("その位置の雪壁はすでに満タンです。", "INFO");
        return false;
      }
      this.snowStock -= SNOW_WALL_COST;
      this.pushNotice("正圧雪壁（バリケード）を構築！", "GOOD");
      this.emitSound("BUILD");
      this.emitState();
      return true;
    }

    if (this.selectedTool === "CRAFT") return false;

    const kind = this.selectedTool as FacilityKind;
    const spec = this.repository.getFacilitySpec(kind);
    if (this.snowStock < spec.snowCost) {
      this.pushNotice(`雪ストック不足（${spec.name} には ${spec.snowCost} 必要）`, "WARN");
      this.emitState();
      return false;
    }

    const placed = this.logisticsEngine.placeFacility(
      this.facilities,
      kind,
      x,
      y,
      spec.intervalSec
    );
    if (!placed) {
      this.pushNotice("作業エリア内の空きスペースに配置してください。", "WARN");
      return false;
    }

    this.snowStock -= spec.snowCost;
    this.pushNotice(`${spec.name} を設置しました！`, "GOOD");
    this.emitSound("BUILD");
    this.emitState();
    return true;
  }

  /**
   * 1フレーム分のシミュレーション更新（DATA_FLOW.md のツリー順に実行）
   */
  public tick(rawDt: number): void {
    if (this.phase !== "PLAYING") return;

    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsedSec += dt;

    // 1. 空間パケット更新（吹雪フロー・ストーブ／扇風機の影響）
    this.spaceEngine.step(
      this.packets,
      this.facilities,
      this.elapsedSec,
      dt,
      this.stage.baseWind
    );

    // 2. 手元の熱圧縮・摩擦熱 U_vib 更新
    const prevPreview = this.crafting.previewPhase;
    this.physicsEngine.stepCompression(this.crafting, dt);
    if (this.crafting.isCompressing) {
      this.compressSoundAcc += dt;
      if (this.compressSoundAcc >= 0.14) {
        this.compressSoundAcc = 0;
        this.emitSound("COMPRESS_TICK");
      }
      if (prevPreview !== "ICE" && this.crafting.previewPhase === "ICE") {
        this.emitSound("ICE_WARNING");
        this.pushNotice("警告：密度臨界！氷玉（反則）に相転移しました！", "DANGER");
      }
    }

    // 3. 自動化設備の生産・自動トス
    const produced = this.logisticsEngine.stepFacilities(this.facilities, this.packets, dt);
    for (const item of produced) {
      const target = this.frontlineAI.launchTossToAlly(
        this.projectiles,
        this.allies,
        item.originX,
        item.originY,
        item.originX,
        item.spec
      );
      if (target) {
        this.suppliedQualities.push(item.spec.qualityScore);
      }
    }

    // 4. 前線AI戦闘・弾道・雪壁ガード更新
    const events = this.frontlineAI.step(
      this.stage,
      this.allies,
      this.enemies,
      this.remainingEnemySpawns,
      this.projectiles,
      this.walls,
      this.effects,
      this.packets.globalWind,
      this.prng,
      dt
    );

    this.logisticsEngine.cleanupDestroyedWalls(this.walls);

    if (events.defeatedEnemyNames.length > 0) {
      this.defeatedEnemies += events.defeatedEnemyNames.length;
      for (const name of events.defeatedEnemyNames) {
        this.pushNotice(`${name} を撃破！ (+500pt)`, "GOOD");
      }
    }
    this.allyDamageTaken += events.allyDamageTaken;

    if (events.knockbackCount > 0) this.emitSound("KNOCKBACK");
    else if (events.hitCount > 0) this.emitSound("HIT");
    if (events.crumbleCount > 0) this.emitSound("CRUMBLE");
    if (events.wallBlockCount > 0) this.emitSound("WALL_BLOCK");

    // 5. 通知ログ寿命更新
    for (let i = this.notifications.length - 1; i >= 0; i--) {
      this.notifications[i].ageSec += dt;
      if (this.notifications[i].ageSec > 5.0) {
        this.notifications.splice(i, 1);
      }
    }

    // 6. 勝敗・ゲームオーバー判定
    if (events.foulIceBallBy) {
      this.foulOccurred = true;
      this.phase = "GAME_OVER";
      this.gameOverReason = "FOUL_ICE_BALL";
      this.pushNotice(
        `反則退場！${events.foulIceBallBy} が氷玉を投げてしまった！`,
        "DANGER"
      );
      this.emitSound("FOUL_WHISTLE");
      this.emitState();
      return;
    }

    const aliveAllies = this.allies.filter((a) => a.hp > 0 && !a.isFouledOut).length;
    if (aliveAllies === 0) {
      this.phase = "GAME_OVER";
      this.gameOverReason = "ALLIES_WIPED";
      this.pushNotice("前線の味方が全滅してしまった…", "DANGER");
      this.emitState();
      return;
    }

    const aliveEnemies = this.enemies.filter((e) => e.hp > 0).length;
    if (aliveEnemies === 0 && this.remainingEnemySpawns.count === 0) {
      this.phase = "VICTORY";
      const breakdown = this.computeScoreBreakdown();
      this.repository.saveHighScore(this.stage.id, breakdown.totalScore);
      this.pushNotice(`勝利！最終スコア ${breakdown.totalScore} pt`, "GOOD");
      this.emitSound("VICTORY");
      this.emitState();
      return;
    }

    this.emitState();
  }

  /**
   * 企画仕様書準拠のスコア計算式:
   * 最終スコア = (味方チームの敵撃破数 × 500) + (供給雪玉の平均品質スコア[0..100] × 20) + ノーダメージ・無反則ボーナス
   */
  public computeScoreBreakdown(): ScoreBreakdown {
    const defeatPoints = this.defeatedEnemies * 500;
    const avgQuality =
      this.suppliedQualities.length > 0
        ? Math.round(
            this.suppliedQualities.reduce((sum, q) => sum + q, 0) /
              this.suppliedQualities.length
          )
        : 0;
    const qualityPoints = avgQuality * 20;
    const noDamageNoFoulBonus =
      this.allyDamageTaken === 0 && !this.foulOccurred ? 1500 : 0;

    return {
      defeatedEnemies: this.defeatedEnemies,
      defeatPoints,
      averageQuality: avgQuality,
      qualityPoints,
      noDamageNoFoulBonus,
      totalScore: defeatPoints + qualityPoints + noDamageNoFoulBonus,
    };
  }

  /** 現在の UI 状態スナップショットを返す */
  public getUiState(): GameUiState {
    const scoreBreakdown = this.computeScoreBreakdown();
    return {
      phase: this.phase,
      gameOverReason: this.gameOverReason,
      stage: this.stage,
      stages: this.repository.getStages(),
      highScores: this.repository.loadHighScores(),
      elapsedSec: this.elapsedSec,
      packets: this.packets,
      crafting: { ...this.crafting },
      snowStock: Math.floor(this.snowStock),
      selectedTool: this.selectedTool,
      allies: this.allies,
      enemies: this.enemies,
      remainingEnemySpawns: this.remainingEnemySpawns.count,
      projectiles: this.projectiles,
      facilities: this.facilities,
      walls: this.walls,
      effects: this.effects,
      notifications: this.notifications,
      stats: {
        defeatedEnemies: this.defeatedEnemies,
        totalEnemies: this.stage.enemyWaveCount,
        suppliedCount: this.suppliedQualities.length,
        averageQuality: scoreBreakdown.averageQuality,
        allyDamageTaken: this.allyDamageTaken,
        foulOccurred: this.foulOccurred,
      },
      scoreBreakdown,
      soundMuted: this.soundMuted,
    };
  }

  private pushNotice(text: string, tone: BattleNotification["tone"]): void {
    this.notifications.unshift({
      id: `note_${this.nextNoticeId++}`,
      text,
      tone,
      ageSec: 0,
    });
    if (this.notifications.length > 4) {
      this.notifications.pop();
    }
  }

  private emitState(): void {
    const snapshot = this.getUiState();
    for (const listener of this.stateListeners) {
      listener(snapshot);
    }
  }

  private emitSound(cue: SoundCue): void {
    if (this.soundMuted) return;
    for (const listener of this.soundListeners) {
      listener(cue);
    }
  }
}
