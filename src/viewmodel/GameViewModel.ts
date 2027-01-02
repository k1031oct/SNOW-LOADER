import { DeterministicPrng } from "../model/DeterministicPrng.js";
import { FirstPersonController } from "../model/FirstPersonController.js";
import { normalizeFortressStyleIdFs } from "../model/FortressStyleCatalog.js";
import { FrontlineAIController, getRoleLabel } from "../model/FrontlineAIController.js";
import { syncMeltPuddlesPf } from "../model/PayloadFieldEngine.js";
import { SnowPhysicsEngine } from "../model/SnowPhysicsEngine.js";
import {
  getStorageSlotBounds,
  hitTestStorageSlot,
  SpacePacketEngine,
} from "../model/SpacePacketEngine.js";
import { SPECIAL_PAYLOAD_SPECS_SC } from "../model/SpecialPayloadCatalog.js";
import { SpecialPayloadController } from "../model/SpecialPayloadController.js";
import {
  ActivePayload,
  BattleNotification,
  CarrierState,
  CastleWallSection,
  CombatUnit,
  FacilityCatalogItem,
  FirstPersonPlayerState,
  FortressStageLevel,
  FortressStyleId,
  GameOverReason,
  GamePhase,
  GameUiState,
  MeltPuddle,
  PlayerTool,
  Projectile,
  ScoreBreakdown,
  SnowCastle,
  SpacePacketGrid,
  StageConfig,
  TeamSizeVariant,
  UserPrefs,
  VisualEffect,
} from "../model/types.js";
import { StageDataRepository } from "../repository/StageDataRepository.js";
import { TelemetryRingBuffer } from "./TelemetryRingBuffer.js";

/** View 側へ通知する効果音トリガー（既存17種＋新規9種＝計26種） */
export type SoundCue =
  | "SCOOP"
  | "DISTRIBUTE"
  | "RUB"
  | "FAN"
  | "MELT"
  | "FREEZE"
  | "CHARGE"
  | "THROW"
  | "NO_AMMO"
  | "CASTLE_HIT"
  | "HIT"
  | "KNOCKBACK"
  | "CRUMBLE"
  | "WALL_BLOCK"
  | "WALL_BUILD"
  | "VICTORY"
  | "DEFEAT"
  | "STRATEGY_OPEN"
  | "STRATEGY_CLOSE"
  | "SLOT_ASSIGN"
  | "UI_TOGGLE"
  | "SPECIAL_READY"
  | "EXPLOSIVE_DETONATE"
  | "PUPPY_CHOMP"
  | "FLAME_DRONE_JET"
  | "GIANT_ICE_SHATTER";

export interface SoundCueOptions {
  volumeScale?: number;
}

export type StateListener = (state: GameUiState) => void;
export type SoundListener = (cue: SoundCue, options?: SoundCueOptions) => void;

/**
 * パワーディフェンス全体の状態管理と更新ループを統括する ViewModel
 * （MVVM + Repository パターン準拠）
 *
 * - プレイヤーは兵站の管理者：フィールドの雪を集め、各自の保管場所へ配り、擦る／仰ぐで温度管理する。
 * - グリッドからの直接雪玉供給および G3 旧設備（製造機・レーン・ストーブ・扇風機）は無効化。
 */
export class GameViewModel {
  private readonly spaceEngine = new SpacePacketEngine();
  private readonly physicsEngine = new SnowPhysicsEngine();
  private readonly frontlineAI = new FrontlineAIController(this.physicsEngine);
  private readonly specialCtrl = new SpecialPayloadController();
  private readonly fpController = new FirstPersonController();
  private readonly telemetry = new TelemetryRingBuffer();

  private phase: GamePhase = "TITLE";
  private gameOverReason: GameOverReason = "NONE";
  private stage: StageConfig;
  private prefs: UserPrefs;
  private teamSize: TeamSizeVariant;
  private teamSizeOverride: TeamSizeVariant | null = null;
  private allyFortressStyle: FortressStyleId;
  private strategyOpen = false;
  private elapsedSec = 0;
  private packets: SpacePacketGrid;
  private carrier: CarrierState;
  private selectedTool: PlayerTool = "SCOOP_AND_DISTRIBUTE";
  private player: FirstPersonPlayerState;

  private allyCastle: SnowCastle;
  private enemyCastle: SnowCastle;
  private allyWalls: CastleWallSection[] = [];
  private enemyWalls: CastleWallSection[] = [];
  private allies: CombatUnit[] = [];
  private enemies: CombatUnit[] = [];
  private projectiles: Projectile[] = [];
  private activePayloads: ActivePayload[] = [];
  private meltPuddles: MeltPuddle[] = [];
  private effects: VisualEffect[] = [];
  private notifications: BattleNotification[] = [];
  private prng = new DeterministicPrng(20261230);

  private craftedQualities: number[] = [];
  private thrownCount = 0;
  private friendlyWallDamage = 0;
  private wallsBuilt = 0;
  private wallsReinforced = 0;
  private castleDamageDealt = 0;
  private allyCastleDamageTaken = 0;
  private specialsFired = 0;
  private maxAllyFortressStage: FortressStageLevel = 0;
  private maxEnemyFortressStage: FortressStageLevel = 0;
  private payloadMassRemoved = 0;
  private soundMuted = false;

  private nextNoticeId = 1;
  private nextVmEffectId = 1;
  private lastRubSoundAt = -1;
  private lastFanSoundAt = -1;

  private readonly stateListeners = new Set<StateListener>();
  private readonly soundListeners = new Set<SoundListener>();

  constructor(private readonly repository: StageDataRepository) {
    this.prefs = this.repository.loadPrefs();
    this.soundMuted = this.prefs.soundMuted;
    this.allyFortressStyle = this.prefs.allyFortressStyle;
    this.stage = this.repository.getStages()[0];
    this.teamSize = this.stage.teamSize;
    this.packets = this.spaceEngine.createGrid(this.stage);
    this.carrier = this.physicsEngine.createEmptyCarrier(
      this.stage.ambientTempC,
      this.stage.ambientHumidity
    );
    const initial = this.frontlineAI.createBattlefield(
      this.stage,
      this.prng,
      null,
      this.allyFortressStyle
    );
    this.allyCastle = initial.allyCastle;
    this.enemyCastle = initial.enemyCastle;
    this.allyWalls = initial.allyWalls;
    this.enemyWalls = initial.enemyWalls;
    this.allies = initial.allies;
    this.enemies = initial.enemies;
    this.maxAllyFortressStage = this.allyCastle.fortressStage;
    this.maxEnemyFortressStage = this.enemyCastle.fortressStage;
    this.player = this.fpController.createInitialState();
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

  /** 旧設備カタログ（G3 方針で無効化・互換保持） */
  public getFacilityCatalog(): FacilityCatalogItem[] {
    return this.repository.getFacilityCatalog();
  }

  /** 編成人数オーバーライド（4人版 / 5人版 / ステージ標準）を設定する */
  public setTeamSizeOverride(size: TeamSizeVariant | null): void {
    this.teamSizeOverride = size;
    if (this.phase === "TITLE") {
      this.teamSize = size ?? this.stage.teamSize;
    }
    this.emitState();
  }

  /** 指定ステージでゲームを開始する（overrides でクラス名・人数・敵スタイル等を差し替え可能） */
  public startStage(
    stageId: string,
    seed = Date.now(),
    overrides?: Partial<StageConfig>,
    allyStyleOverride?: FortressStyleId
  ): void {
    this.stage = this.repository.createStageConfig(stageId, overrides);
    const effectiveSize = overrides?.teamSize ?? this.teamSizeOverride ?? this.stage.teamSize;
    this.stage.teamSize = effectiveSize;
    const effectiveAllyStyle = allyStyleOverride
      ? normalizeFortressStyleIdFs(allyStyleOverride)
      : this.allyFortressStyle;
    this.prng = new DeterministicPrng(seed);
    this.phase = "PLAYING";
    this.gameOverReason = "NONE";
    this.strategyOpen = false;
    this.elapsedSec = 0;
    this.packets = this.spaceEngine.createGrid(this.stage);
    this.carrier = this.physicsEngine.createEmptyCarrier(
      this.stage.ambientTempC,
      this.stage.ambientHumidity
    );
    this.selectedTool = "SCOOP_AND_DISTRIBUTE";
    this.player = this.fpController.createInitialState();
    this.projectiles = [];
    this.activePayloads = [];
    this.meltPuddles = [];
    this.effects = [];
    this.notifications = [];
    this.craftedQualities = [];
    this.thrownCount = 0;
    this.friendlyWallDamage = 0;
    this.wallsBuilt = 0;
    this.wallsReinforced = 0;
    this.castleDamageDealt = 0;
    this.allyCastleDamageTaken = 0;
    this.specialsFired = 0;
    this.payloadMassRemoved = 0;
    this.lastRubSoundAt = -1;
    this.lastFanSoundAt = -1;
    this.specialCtrl.reset();
    this.telemetry.clear();

    const initial = this.frontlineAI.createBattlefield(
      this.stage,
      this.prng,
      effectiveSize,
      effectiveAllyStyle
    );
    this.teamSize = initial.teamSize;
    this.allyCastle = initial.allyCastle;
    this.enemyCastle = initial.enemyCastle;
    this.allyWalls = initial.allyWalls;
    this.enemyWalls = initial.enemyWalls;
    this.allies = initial.allies;
    this.enemies = initial.enemies;
    this.maxAllyFortressStage = this.allyCastle.fortressStage;
    this.maxEnemyFortressStage = this.enemyCastle.fortressStage;
    syncMeltPuddlesPf(this.meltPuddles, this.allyWalls, this.enemyWalls);

    this.pushNotice(
      `${this.stage.allyClassName} vs ${this.stage.enemyClassName}（${this.teamSize}人版）開戦！`,
      "INFO"
    );
    this.pushNotice(this.stage.strategyHint, "INFO");
    this.player.focusTarget = this.fpController.computeFocusTarget(
      this.player,
      this.spaceEngine,
      this.packets,
      this.allies,
      this.teamSize
    );
    this.emitState();
  }

  /** 自陣要塞スタイルを選択・永続化する */
  public setAllyFortressStyle(styleId: FortressStyleId): void {
    const normalized = normalizeFortressStyleIdFs(styleId);
    this.allyFortressStyle = normalized;
    this.prefs = this.repository.savePrefs({ allyFortressStyle: normalized });
    this.telemetry.record("STYLE_SELECTED", this.elapsedSec, normalized);
    this.emitSound("UI_TOGGLE");
    this.emitState();
  }

  /** ユーザー設定を部分更新し永続化する */
  public updatePrefs(patch: Partial<UserPrefs>): void {
    this.prefs = this.repository.savePrefs(patch);
    this.soundMuted = this.prefs.soundMuted;
    if (patch.allyFortressStyle !== undefined) {
      this.allyFortressStyle = this.prefs.allyFortressStyle;
    }
    this.telemetry.record("PREFS_SAVED", this.elapsedSec, JSON.stringify(patch));
    this.emitState();
  }

  /** 初回ガイド視聴済みを記録する */
  public markGuideSeen(): void {
    if (!this.prefs.guideSeen) {
      this.prefs = this.repository.savePrefs({ guideSeen: true });
      this.emitState();
    }
  }

  /** 時間停止を伴う戦略画面を開閉する */
  public setStrategyOpen(open: boolean): boolean {
    if (this.phase !== "PLAYING" && open) return false;
    if (this.strategyOpen === open) return false;

    this.strategyOpen = open;
    if (open) {
      this.fpController.cancelThrowCharge(this.player, this.allies);
      this.fpController.setMoveInput(this.player, 0, 0);
      this.player.pointerLocked = false;
      this.emitSound("STRATEGY_OPEN");
    } else {
      this.emitSound("STRATEGY_CLOSE");
    }
    this.telemetry.record("STRATEGY_TOGGLED", this.elapsedSec, open ? "OPEN" : "CLOSE");
    this.emitState();
    return true;
  }

  /** 戦略画面開閉トグル */
  public toggleStrategyOpen(): boolean {
    return this.setStrategyOpen(!this.strategyOpen);
  }

  /**
   * 配置枠の変更（戦略画面表示中のみ許可・4人版は空き枠移動/スワップ、5人版はスワップ）
   */
  public assignUnitToSlot(unitId: string, targetSlotIndex: number): boolean {
    if (!this.strategyOpen || this.phase !== "PLAYING") return false;
    if (targetSlotIndex < 0 || targetSlotIndex > 4) return false;
    const unit = this.allies.find((u) => u.id === unitId);
    if (!unit) return false;
    if (unit.assignedSlotIndex === targetSlotIndex) return true;

    const occupant = this.allies.find((u) => u.assignedSlotIndex === targetSlotIndex);
    const oldSlot = unit.assignedSlotIndex;
    this.frontlineAI.applyUnitSlotTransform(unit, this.allyCastle.fortressStyle, targetSlotIndex);
    if (occupant) {
      this.frontlineAI.applyUnitSlotTransform(occupant, this.allyCastle.fortressStyle, oldSlot);
    }
    this.telemetry.record("SLOT_ASSIGNED", this.elapsedSec, `${unit.name}->slot${targetSlotIndex}`);
    this.emitSound("SLOT_ASSIGN");
    this.emitState();
    return true;
  }

  /** ユニットごとの必殺技自律発動 ON/OFF を切り替える */
  public setUnitAutoFire(unitId: string, autoFire: boolean): boolean {
    const unit = this.allies.find((u) => u.id === unitId);
    if (!unit) return false;
    unit.special.autoFire = autoFire;
    this.emitSound("UI_TOGGLE");
    this.emitState();
    return true;
  }

  /** プレイヤーによる任意必殺技発動（戦略画面停止中は発射しない） */
  public triggerUnitSpecial(unitIdOrSlot: string | number): boolean {
    if (this.phase !== "PLAYING" || this.strategyOpen) return false;
    const unit = this.findAllyUnit(unitIdOrSlot);
    if (!unit) return false;

    const res = this.specialCtrl.tryTrigger(
      unit,
      this.enemyWalls,
      this.activePayloads,
      this.effects,
      this.strategyOpen,
      this.phase === "PLAYING"
    );
    if (!res.triggered) {
      this.pushNotice(
        `${unit.name} [${SPECIAL_PAYLOAD_SPECS_SC[unit.special.payloadKind].shortName}]: ${res.reason}`,
        "WARN"
      );
      this.emitSound("NO_AMMO");
      this.emitState();
      return false;
    }

    this.specialsFired += 1;
    this.telemetry.record("SPECIAL_FIRED", this.elapsedSec, `MANUAL:${unit.special.payloadKind}`);
    this.pushNotice(
      `${unit.name}が『${SPECIAL_PAYLOAD_SPECS_SC[unit.special.payloadKind].name}』を発動！`,
      "GOOD"
    );
    this.emitSound("THROW");
    this.emitState();
    return true;
  }

  /** テレメトリスナップショットを取得する */
  public getTelemetrySnapshot() {
    return this.telemetry.getSnapshot();
  }

  /** タイトル画面へ戻る */
  public returnToTitle(): void {
    this.fpController.cancelThrowCharge(this.player, this.allies);
    this.fpController.setMoveInput(this.player, 0, 0);
    this.player.pointerLocked = false;
    this.strategyOpen = false;
    this.phase = "TITLE";
    this.emitState();
  }

  /** プレイヤーの兵站・投擲ツールを切り替える */
  public selectTool(tool: PlayerTool): void {
    if (tool !== "AIM_THROW" && this.player.isChargingThrow) {
      this.fpController.cancelThrowCharge(this.player, this.allies);
    }
    this.selectedTool = tool;
    this.emitState();
  }

  /** 一人称移動入力を設定する（WASD / 矢印キー） */
  public setPlayerMove(forward: number, right: number): void {
    this.fpController.setMoveInput(this.player, forward, right);
  }

  /** 一人称視線角を回転させる（マウス移動 / Q・E） */
  public rotatePlayer(deltaYaw: number, deltaPitch: number): void {
    if (this.phase !== "PLAYING") return;
    this.fpController.rotateCamera(this.player, deltaYaw, deltaPitch);
    this.player.focusTarget = this.fpController.computeFocusTarget(
      this.player,
      this.spaceEngine,
      this.packets,
      this.allies,
      this.teamSize
    );
  }

  /** Pointer Lock 状態を更新する */
  public setPointerLocked(locked: boolean): void {
    this.player.pointerLocked = locked;
    this.emitState();
  }

  /** 視線フォーカス先へ現在選択中のツールを実行する */
  public useFocusedTarget(intensity = 0.5): boolean {
    if (this.phase !== "PLAYING") return false;
    const focus = this.player.focusTarget;

    if (this.selectedTool === "SCOOP_AND_DISTRIBUTE") {
      if (focus.kind === "SNOW_CELL") {
        return this.scoopAt(focus.hitX, focus.hitY, 20);
      }
      if (focus.kind === "STORAGE") {
        if (this.carrier.hasSnow) {
          return this.distributeToStorage(focus.slotOrder);
        }
        this.pushNotice("運搬雪がありません。雪面を見て左クリックで集めよう。", "INFO");
        this.fpController.triggerHandAction(this.player, "SCOOP", 0.24);
        this.emitState();
        return false;
      }
      return false;
    }

    if (this.selectedTool === "RUB_WARM") {
      if (focus.kind === "STORAGE") {
        return this.rubStorage(focus.slotOrder, intensity);
      }
      this.fpController.triggerHandAction(this.player, "RUB", 0.25);
      this.emitState();
      return false;
    }

    if (this.selectedTool === "FAN_COOL") {
      if (focus.kind === "STORAGE") {
        return this.fanStorage(focus.slotOrder, intensity);
      }
      this.fpController.triggerHandAction(this.player, "FAN", 0.28);
      this.emitState();
      return false;
    }

    return false;
  }

  /** 一人称チャージ投擲を開始する（THROWER.ammoQueue から1球引き取り） */
  public startPlayerThrowCharge(): boolean {
    if (this.phase !== "PLAYING") return false;
    const ok = this.fpController.beginThrowCharge(this.player, this.allies);
    if (!ok) {
      this.pushNotice("投擲用の雪玉がありません！作る係の保管箱へ雪を配ろう。", "WARN");
      this.emitSound("NO_AMMO");
      this.emitState();
      return false;
    }
    this.emitSound("CHARGE");
    this.emitState();
    return true;
  }

  /** 一人称チャージ投擲をキャンセルして手元の雪玉を味方 THROWER へ返却する */
  public cancelPlayerThrowCharge(): void {
    this.fpController.cancelThrowCharge(this.player, this.allies);
    this.emitState();
  }

  /** 一人称チャージ投擲を解放して発射する */
  public releasePlayerThrow(): boolean {
    if (this.phase !== "PLAYING") return false;
    const proj = this.fpController.releaseThrowCharge(this.player);
    if (!proj) return false;

    this.projectiles.push(proj);
    this.thrownCount += 1;
    this.emitSound("THROW");
    this.emitState();
    return true;
  }

  /** 味方 THROWER の共有残弾数（手元保持分を含む）を返す */
  public getAvailableAmmoCount(): number {
    return (
      this.fpController.countAvailableThrowerAmmo(this.allies) +
      (this.player.heldBall ? 1 : 0)
    );
  }

  /** 音声ミュートを切り替える（localStorage 永続化） */
  public toggleMute(): void {
    this.updatePrefs({ soundMuted: !this.soundMuted });
  }

  /**
   * フィールド（下段グリッド）から雪を集めて運搬雪（carrier）に加える
   */
  public scoopAt(x: number, y: number, amount = 18): boolean {
    if (this.phase !== "PLAYING") return false;
    if (this.carrier.snowAmount >= 100) return false;
    const res = this.spaceEngine.scoopSnow(this.packets, x, y, amount);
    if (!res || res.scooped <= 0.5) return false;

    const added = this.physicsEngine.addScoopedToCarrier(
      this.carrier,
      res.scooped,
      res.temperatureC,
      res.humidity
    );
    if (added <= 0) return false;

    this.fpController.triggerHandAction(this.player, "SCOOP", 0.36);
    this.emitSound("SCOOP");
    this.emitState();
    return true;
  }

  /**
   * 運搬雪（carrier）を対象味方クラスメイトの個人保管場所へ配布する
   */
  public distributeToStorage(unitIdOrSlot: string | number, amount?: number): boolean {
    if (this.phase !== "PLAYING" || !this.carrier.hasSnow) return false;
    const unit = this.findAllyUnit(unitIdOrSlot);
    if (!unit) return false;

    const reqAmount = amount !== undefined ? Math.min(amount, this.carrier.snowAmount) : this.carrier.snowAmount;
    const deposited = this.physicsEngine.depositToStorage(
      unit.storage,
      reqAmount,
      this.carrier.temperatureC,
      this.carrier.humidity
    );
    if (deposited <= 0) {
      this.pushNotice(`${unit.name} の保管場所は満杯です。`, "WARN");
      this.emitState();
      return false;
    }

    this.carrier.snowAmount = Math.max(0, this.carrier.snowAmount - deposited);
    if (this.carrier.snowAmount < 0.5) {
      this.carrier = this.physicsEngine.createEmptyCarrier(
        this.packets.ambientTempC,
        this.packets.ambientHumidity
      );
    } else {
      this.carrier.hasSnow = this.carrier.snowAmount >= 5;
    }

    const slot = getStorageSlotBounds(unit.slotOrder, this.teamSize);
    this.pushEffect(
      "PASS_SPARK",
      slot.left + slot.width * 0.5,
      slot.top + 12,
      `+${Math.round(deposited)}雪`,
      "#38bdf8",
      0.65
    );
    this.fpController.triggerHandAction(this.player, "DISTRIBUTE", 0.32);
    this.emitSound("DISTRIBUTE");
    this.emitState();
    return true;
  }

  /** キャンバス座標から該当する個人保管場所へ配布する */
  public distributeAt(x: number, y: number, amount?: number): boolean {
    const slotOrder = hitTestStorageSlot(x, y, this.teamSize);
    if (slotOrder < 0) return false;
    return this.distributeToStorage(slotOrder, amount);
  }

  /**
   * 対象味方の個人保管場所を「擦る」：摩擦熱と温度が上昇し、擦り続けると雪が溶ける
   */
  public rubStorage(unitIdOrSlot: string | number, intensity = 0.35): boolean {
    if (this.phase !== "PLAYING") return false;
    const unit = this.findAllyUnit(unitIdOrSlot);
    if (!unit || unit.storage.snowAmount <= 0) return false;

    const result = this.physicsEngine.rubStorage(unit.storage, intensity);
    this.fpController.triggerHandAction(this.player, "RUB", 0.32);
    const slot = getStorageSlotBounds(unit.slotOrder, this.teamSize);
    this.pushEffect(
      "RUB_HEAT",
      slot.left + slot.width * 0.5,
      slot.top + 18,
      result.meltedNow ? "融解!溶けた!" : "擦る 熱↑",
      result.meltedNow ? "#f59e0b" : "#fb923c",
      0.5
    );

    if (result.meltedNow) {
      this.pushNotice(
        `${unit.name}（${getRoleLabel(unit.role)}）の雪が溶けた！うちわで冷ますと氷になる！`,
        "WARN"
      );
      this.emitSound("MELT");
    } else if (this.elapsedSec - this.lastRubSoundAt >= 0.14) {
      this.lastRubSoundAt = this.elapsedSec;
      this.emitSound("RUB");
    }

    this.emitState();
    return true;
  }

  /** キャンバス座標上で保管場所を擦る（ドラッグ距離に応じて強度を算出） */
  public rubAt(x: number, y: number, dragDistancePx: number): boolean {
    const slotOrder = hitTestStorageSlot(x, y, this.teamSize);
    if (slotOrder < 0) return false;
    const intensity = Math.max(0.2, Math.min(0.95, dragDistancePx / 32));
    return this.rubStorage(slotOrder, intensity);
  }

  /**
   * 対象味方の個人保管場所を「うちわで仰ぐ」：温度が低下し、溶けた雪は凍って氷になる
   */
  public fanStorage(unitIdOrSlot: string | number, intensity = 0.5): boolean {
    if (this.phase !== "PLAYING") return false;
    const unit = this.findAllyUnit(unitIdOrSlot);
    if (!unit || unit.storage.snowAmount <= 0) return false;

    const result = this.physicsEngine.fanStorage(unit.storage, intensity);
    this.fpController.triggerHandAction(this.player, "FAN", 0.34);
    const slot = getStorageSlotBounds(unit.slotOrder, this.teamSize);
    this.pushEffect(
      "FAN_COOL",
      slot.left + slot.width * 0.5,
      slot.top + 18,
      result.frozeNow ? "凍結!氷になった!" : "冷やす 温度↓",
      result.frozeNow ? "#67e8f9" : "#38bdf8",
      result.frozeNow ? 0.9 : 0.5
    );

    if (result.frozeNow) {
      this.pushNotice(
        `雪が凍って氷になった！氷玉は最高威力だが自軍壁にも当たる諸刃！`,
        "DANGER"
      );
      this.emitSound("FREEZE");
    } else if (this.elapsedSec - this.lastFanSoundAt >= 0.16) {
      this.lastFanSoundAt = this.elapsedSec;
      this.emitSound("FAN");
    }

    this.emitState();
    return true;
  }

  /** キャンバス座標上で保管場所をうちわで仰ぐ */
  public fanAt(x: number, y: number, intensity = 0.55): boolean {
    const slotOrder = hitTestStorageSlot(x, y, this.teamSize);
    if (slotOrder < 0) return false;
    return this.fanStorage(slotOrder, intensity);
  }

  /**
   * 1フレーム分のシミュレーション更新（戦略画面表示中は完全時間停止）
   */
  public tick(rawDt: number): void {
    if (this.phase !== "PLAYING" || this.strategyOpen) return;

    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsedSec += dt;

    // 1. 空間パケット更新（G3 旧設備は未呼び出しのため facilities=[]）
    this.spaceEngine.step(this.packets, [], this.elapsedSec, dt, this.stage.baseWind);

    // 1.5 一人称プレイヤー状態（歩行・ボブ・チャージ・視線レイ）更新
    this.fpController.step(
      this.player,
      this.spaceEngine,
      this.packets,
      this.allies,
      this.teamSize,
      dt
    );

    const prevAllyStage = this.allyCastle.fortressStage;
    const prevEnemyStage = this.enemyCastle.fortressStage;

    // 2. クラス対抗対戦AI・役割行動・弾道・城壁・城更新
    const events = this.frontlineAI.step(
      this.stage,
      this.allyCastle,
      this.enemyCastle,
      this.allyWalls,
      this.enemyWalls,
      this.allies,
      this.enemies,
      this.projectiles,
      this.effects,
      this.packets.globalWind,
      this.prng,
      dt
    );

    // 2.5 無法ペイロード必殺技チャージ・自律発動・物質場投入
    const spEvents = this.specialCtrl.step(
      this.elapsedSec,
      this.allies,
      this.enemies,
      this.allyWalls,
      this.enemyWalls,
      this.allyCastle,
      this.enemyCastle,
      this.activePayloads,
      this.effects,
      Boolean(this.stage.enemyAutoSpecial),
      dt
    );
    syncMeltPuddlesPf(this.meltPuddles, this.allyWalls, this.enemyWalls);

    for (const spec of events.craftedSpecs) {
      this.craftedQualities.push(spec.qualityScore);
    }
    this.thrownCount += events.thrownCount;
    this.friendlyWallDamage += events.friendlyWallDamage + spEvents.friendlyWallDamage;
    this.wallsBuilt += events.wallsBuilt;
    this.wallsReinforced += events.wallsReinforced;
    this.castleDamageDealt += events.enemyCastleDamageDealt + Math.round(spEvents.enemyCastleDamage);
    this.allyCastleDamageTaken += events.allyCastleDamageTaken + Math.round(spEvents.allyCastleDamage);
    this.specialsFired += spEvents.specialsFired;
    this.payloadMassRemoved += spEvents.totalMassRemoved;

    if (this.allyCastle.fortressStage > this.maxAllyFortressStage) {
      this.maxAllyFortressStage = this.allyCastle.fortressStage;
    }
    if (this.enemyCastle.fortressStage > this.maxEnemyFortressStage) {
      this.maxEnemyFortressStage = this.enemyCastle.fortressStage;
    }
    if (this.allyCastle.fortressStage !== prevAllyStage) {
      this.telemetry.record("STAGE_CHANGED", this.elapsedSec, `ALLY:${this.allyCastle.fortressStage}`);
    }
    if (this.enemyCastle.fortressStage !== prevEnemyStage) {
      this.telemetry.record("STAGE_CHANGED", this.elapsedSec, `ENEMY:${this.enemyCastle.fortressStage}`);
    }

    for (const r of spEvents.readyCues) {
      if (r.team === "ALLY") this.emitSound("SPECIAL_READY");
    }
    for (const f of spEvents.firedCues) {
      this.telemetry.record("SPECIAL_FIRED", this.elapsedSec, `${f.team}:${f.kind}`);
      this.emitSound("THROW", f.team === "ENEMY" ? { volumeScale: 0.62 } : undefined);
    }
    for (const d of spEvents.detonateCues) {
      this.emitSound("EXPLOSIVE_DETONATE", d.team === "ENEMY" ? { volumeScale: 0.62 } : undefined);
    }
    for (const c of spEvents.puppyChompCues) {
      this.emitSound("PUPPY_CHOMP", c.team === "ENEMY" ? { volumeScale: 0.62 } : undefined);
    }
    for (const b of spEvents.puppyBounceCues) {
      this.emitSound("WALL_BLOCK", b.team === "ENEMY" ? { volumeScale: 0.62 } : undefined);
    }
    for (const j of spEvents.flameJetCues) {
      this.emitSound("FLAME_DRONE_JET", j.team === "ENEMY" ? { volumeScale: 0.62 } : undefined);
    }
    for (const s of spEvents.iceShatterCues) {
      this.emitSound("GIANT_ICE_SHATTER", s.team === "ENEMY" ? { volumeScale: 0.62 } : undefined);
    }

    if (events.enemyCastleDamageDealt > 0 || events.allyCastleDamageTaken > 0) {
      this.emitSound("CASTLE_HIT");
    } else if (events.knockbackCount > 0) {
      this.emitSound("KNOCKBACK");
    } else if (events.hitCount > 0) {
      this.emitSound("HIT");
    }
    if (events.crumbleCount > 0) this.emitSound("CRUMBLE");
    if (events.wallBlockCount > 0) this.emitSound("WALL_BLOCK");
    if (events.wallsBuilt > 0 || events.wallsReinforced > 0) this.emitSound("WALL_BUILD");

    if (events.iceFriendlyFireCount > 0) {
      this.pushNotice("氷玉が自軍の城壁を削った（諸刃ダメージ）！", "WARN");
    }

    // 3. 通知ログ寿命更新
    for (let i = this.notifications.length - 1; i >= 0; i--) {
      this.notifications[i].ageSec += dt;
      if (this.notifications[i].ageSec > 5.0) {
        this.notifications.splice(i, 1);
      }
    }

    // 4. 勝敗判定（相手の城を落とせば勝ち／自軍の城が落ちれば負け）
    if (this.enemyCastle.hp <= 0) {
      this.phase = "VICTORY";
      const breakdown = this.computeScoreBreakdown();
      this.repository.saveHighScore(this.stage.id, breakdown.totalScore);
      this.pushNotice(
        `勝利！${this.enemyCastle.className}の城を落とした！（${breakdown.totalScore} pt）`,
        "GOOD"
      );
      this.emitSound("VICTORY");
      this.emitState();
      return;
    }

    if (this.allyCastle.hp <= 0) {
      this.phase = "GAME_OVER";
      this.gameOverReason = "ALLY_CASTLE_FELL";
      this.pushNotice(
        `敗北…${this.allyCastle.className}の城が落ちてしまった…`,
        "DANGER"
      );
      this.emitSound("DEFEAT");
      this.emitState();
      return;
    }

    this.emitState();
  }

  /**
   * パワーディフェンス スコア計算式:
   * (敵城ダメージ × 10) + (平均品質スコア[0..100] × 20) + 自城無傷ボーナス(1000)
   */
  public computeScoreBreakdown(): ScoreBreakdown {
    const damagePoints = this.castleDamageDealt * 10;
    const avgQuality =
      this.craftedQualities.length > 0
        ? Math.round(
            this.craftedQualities.reduce((sum, q) => sum + q, 0) /
              this.craftedQualities.length
          )
        : 0;
    const qualityPoints = avgQuality * 20;
    const castleIntegrityBonus = this.allyCastleDamageTaken === 0 ? 1000 : 0;

    return {
      castleDamageDealt: this.castleDamageDealt,
      damagePoints,
      averageQuality: avgQuality,
      qualityPoints,
      castleIntegrityBonus,
      totalScore: damagePoints + qualityPoints + castleIntegrityBonus,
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
      prefs: { ...this.prefs },
      teamSize: this.teamSize,
      teamSizeOverride: this.teamSizeOverride,
      allyFortressStyle: this.phase === "TITLE" ? this.allyFortressStyle : this.allyCastle.fortressStyle,
      enemyFortressStyle:
        this.phase === "TITLE" ? this.stage.enemyFortressStyle : this.enemyCastle.fortressStyle,
      allyFortressStage: this.allyCastle.fortressStage,
      enemyFortressStage: this.enemyCastle.fortressStage,
      strategyOpen: this.strategyOpen,
      elapsedSec: this.elapsedSec,
      packets: this.packets,
      carrier: { ...this.carrier },
      selectedTool: this.selectedTool,
      player: {
        ...this.player,
        heldBall: this.player.heldBall ? { ...this.player.heldBall } : null,
        focusTarget: { ...this.player.focusTarget },
      },
      allyCastle: { ...this.allyCastle },
      enemyCastle: { ...this.enemyCastle },
      allyWalls: this.allyWalls,
      enemyWalls: this.enemyWalls,
      allies: this.allies,
      enemies: this.enemies,
      projectiles: this.projectiles,
      activePayloads: this.activePayloads,
      meltPuddles: this.meltPuddles,
      // G3 方針により旧設備は本ラウンドでは無効（常に空配列）
      facilities: [],
      effects: this.effects,
      notifications: this.notifications,
      stats: {
        craftedCount: this.craftedQualities.length,
        thrownCount: this.thrownCount,
        averageQuality: scoreBreakdown.averageQuality,
        friendlyWallDamage: this.friendlyWallDamage,
        wallsBuilt: this.wallsBuilt,
        wallsReinforced: this.wallsReinforced,
        castleDamageDealt: this.castleDamageDealt,
        allyCastleDamageTaken: this.allyCastleDamageTaken,
        specialsFired: this.specialsFired,
        maxAllyFortressStage: this.maxAllyFortressStage,
        maxEnemyFortressStage: this.maxEnemyFortressStage,
        payloadMassRemoved: Math.round(this.payloadMassRemoved),
      },
      scoreBreakdown,
      soundMuted: this.soundMuted,
    };
  }

  private findAllyUnit(unitIdOrSlot: string | number): CombatUnit | undefined {
    if (typeof unitIdOrSlot === "number") {
      return this.allies.find((u) => u.slotOrder === unitIdOrSlot);
    }
    return this.allies.find((u) => u.id === unitIdOrSlot);
  }

  private pushEffect(
    kind: VisualEffect["kind"],
    x: number,
    y: number,
    label: string,
    color: string,
    maxAgeSec: number
  ): void {
    this.effects.push({
      id: `vmfx_${this.nextVmEffectId++}`,
      kind,
      x,
      y,
      label,
      color,
      ageSec: 0,
      maxAgeSec,
    });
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

  private emitSound(cue: SoundCue, options?: SoundCueOptions): void {
    if (this.soundMuted) return;
    for (const listener of this.soundListeners) {
      listener(cue, options);
    }
  }
}
