/**
 * SNOW LOADER パワーディフェンス コア型定義
 * DATA_FLOW.md の定義と1対1で対応するドメイン・UI状態モデル。
 */

/** 2次元ベクトル */
export interface Vec2 {
  x: number;
  y: number;
}

/** 陣営区分 */
export type TeamSide = "ALLY" | "ENEMY";

/** クラスメイトの役割分担 */
export type ClassmateRole = "THROWER" | "MAKER" | "WALL_BUILDER" | "WALL_REINFORCER";

/** 編成人数パターン（4人版／5人版） */
export type TeamSizeVariant = 4 | 5;

/** 個人保管場所の水分・相状態 */
export type StorageMoistureState = "DRY_POWDER" | "PACKABLE" | "MELTED" | "FROZEN_ICE";

/** 雪質区分 */
export type SnowQualityKind = "STANDARD" | "POWDER" | "WET";

/** 圧縮・状態遷移後の雪玉の相 */
export type SnowballPhase = "CRUMBLE" | "LIGHT" | "OPTIMAL" | "HEAVY" | "ICE";

/** ゲーム進行フェーズ */
export type GamePhase = "TITLE" | "PLAYING" | "VICTORY" | "GAME_OVER";

/** ゲームオーバー理由 */
export type GameOverReason = "NONE" | "ALLY_CASTLE_FELL";

/** プレイヤーが選択中の兵站・投擲ツール */
export type PlayerTool = "SCOOP_AND_DISTRIBUTE" | "RUB_WARM" | "FAN_COOL" | "AIM_THROW";

/** 一人称手元ビューモデルのアクション種別 */
export type HandActionKind =
  | "IDLE"
  | "SCOOP"
  | "DISTRIBUTE"
  | "RUB"
  | "FAN"
  | "CHARGE"
  | "THROW";

/** 一人称視線レイキャストが捉えたフォーカス対象 */
export type FocusTarget =
  | { kind: "NONE" }
  | {
      kind: "STORAGE";
      slotOrder: number;
      unitId: string;
      hitX: number;
      hitY: number;
      distance: number;
    }
  | {
      kind: "SNOW_CELL";
      col: number;
      row: number;
      hitX: number;
      hitY: number;
      distance: number;
    };

/** 一人称視点プレイヤーの状態（座標正本は Model/ViewModel 層） */
export interface FirstPersonPlayerState {
  /** 論理X座標 (0..1000) */
  x: number;
  /** 論理Y座標＝3D奥行Z (0..640) */
  y: number;
  /** 目線高 (worldY) */
  eyeHeight: number;
  /** 歩行ボビング位相 (rad) */
  bobPhase: number;
  /** 水平視線角 (rad, 0 が北=-Y/敵陣方向, +が右旋回) */
  yaw: number;
  /** 垂直視線角 (rad, +が上向き, -が下向き) */
  pitch: number;
  /** 前後移動入力 (-1..+1) */
  moveForward: number;
  /** 左右移動入力 (-1..+1) */
  moveRight: number;
  /** 投擲チャージ中フラグ */
  isChargingThrow: boolean;
  /** 投擲チャージ進捗 (0.0..1.0) */
  throwCharge: number;
  /** 手元に引き取った完成雪玉（THROWER.ammoQueue由来） */
  heldBall: SnowballSpec | null;
  /** 視線レイキャストのフォーカス対象 */
  focusTarget: FocusTarget;
  /** 手元ビューモデルのモーション状態 */
  handAction: HandActionKind;
  /** 一時手元モーションの残り時間 (秒) */
  handAnimSec: number;
  /** Pointer Lock 中フラグ */
  pointerLocked: boolean;
  /** 最後のカメラ揺れ強さ (0..1) */
  recoilShake: number;
  /** 弾切れ拒否フィードバック残り時間 (秒) */
  noAmmoFlashSec: number;
}

/** 描画手法の段階切替フラグ（?ap=0|1&pbr=0|1&vol=0|1） */
export interface GraphicsFlags {
  atmosphericPerspective: boolean;
  pbr: boolean;
  volumetricLighting: boolean;
}

/** 空間パケット1セルの物理状態（4D_SpaceEngine 概念準拠） */
export interface SpacePacketCell {
  col: number;
  row: number;
  /** 気温 (℃): 例 -12 ~ +4 */
  temperatureC: number;
  /** 相対湿度 (0.0 ~ 1.0) */
  humidity: number;
  /** 積雪量 (0.0 ~ 100.0) */
  snowDepth: number;
  /** 局所吹雪運動量フロー P */
  windFlow: Vec2;
  /** 設備による温度オフセット表示用（G3: 旧設備無効化のため通常0） */
  tempModifier: number;
  /** 設備による湿度オフセット表示用（G3: 旧設備無効化のため通常0） */
  humidityModifier: number;
}

/** プレイヤー作業エリア（手前下段）の空間パケットグリッド */
export interface SpacePacketGrid {
  cols: number;
  rows: number;
  cells: SpacePacketCell[];
  /** 基準環境気温 (℃) */
  ambientTempC: number;
  /** 基準環境湿度 (0.0 ~ 1.0) */
  ambientHumidity: number;
  /** 現在の戦場全体の吹雪運動量フロー P */
  globalWind: Vec2;
  /** 吹雪強度 (0.0 ~ 1.0) */
  blizzardIntensity: number;
}

/** 個人保管場所スロットの矩形領域 */
export interface StorageSlotBounds {
  slotOrder: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** クラスメイト1人ごとの雪の保管場所 */
export interface SnowStorage {
  /** 現在の貯蔵量 (0 ~ maxCapacity) */
  snowAmount: number;
  /** 最大貯蔵容量 */
  maxCapacity: number;
  /** 保管雪の温度 (℃) */
  temperatureC: number;
  /** 保管雪の湿度 (0.0 ~ 1.0) */
  humidity: number;
  /** 擦り操作で蓄積された摩擦熱・内部振動エネルギー U_vib (0.0 ~ 1.5) */
  vibrationEnergy: number;
  /** 一度溶けたことがあるか（溶けた後に冷ますと凍結＝氷になる） */
  hasMelted: boolean;
  /** 現在の水分・相状態 */
  moistureState: StorageMoistureState;
}

/** プレイヤーがフィールドからかき集めて運搬している生雪 */
export interface CarrierState {
  /** 配布可能な雪を保持しているか */
  hasSnow: boolean;
  /** 現在の運搬雪量 (0 ~ 100) */
  snowAmount: number;
  /** 運搬雪の加重平均気温 (℃) */
  temperatureC: number;
  /** 運搬雪の加重平均湿度 (0.0 ~ 1.0) */
  humidity: number;
  /** 現在の雪質分類 */
  snowKind: SnowQualityKind;
}

/** 完成・供給される雪玉の物理パラメータ */
export interface SnowballSpec {
  id: string;
  /** 相転移結果 */
  phase: SnowballPhase;
  /** 密度 (0.0 ~ 1.5, 0.58~0.86が適正、1.05以上で氷玉) */
  density: number;
  /** 質量 (kg 相当: 0.1 ~ 1.2) */
  mass: number;
  /** 空気抵抗係数 (0.1 ~ 1.0) */
  dragCoeff: number;
  /** 品質スコア (0 ~ 100) */
  qualityScore: number;
  /** 半径倍率 */
  sizeScale: number;
  /** 生成元（無からの応急生成は廃止） */
  source: "MAKER" | "PLAYER" | "PRESS_MACHINE" | "ROLLING_LANE";
}

/** 既存物理互換用の手元圧縮状態（レガシー API 用） */
export interface CraftingState {
  hasSnow: boolean;
  snowAmount: number;
  temperatureC: number;
  humidity: number;
  isCompressing: boolean;
  compressSec: number;
  density: number;
  vibrationEnergy: number;
  previewPhase: SnowballPhase;
  previewQuality: number;
  snowKind: SnowQualityKind;
}

/** 雪の城（両陣営の本丸・耐久がライフ） */
export interface SnowCastle {
  team: TeamSide;
  /** クラス名（例: 3年2組、設定データで差し替え可能） */
  className: string;
  x: number;
  y: number;
  width: number;
  hp: number;
  maxHp: number;
}

/** 城前面の城壁区画（崩れた区画から城本体が狙われる2段構え） */
export interface CastleWallSection {
  id: string;
  team: TeamSide;
  /** 区画インデックス (0: 左, 1: 中央, 2: 右) */
  slotIndex: number;
  x: number;
  y: number;
  width: number;
  hp: number;
  maxHp: number;
  /** 強化レベル (0 ~ 3) */
  reinforceLevel: number;
}

/** 兵站自動化設備種別（G3 方針により本ラウンドでは無効化・型保持） */
export type FacilityKind = "PRESS_MACHINE" | "ROLLING_LANE" | "STOVE" | "FAN";

/** 配置された兵站設備（G3 レガシー型保持） */
export interface Facility {
  id: string;
  kind: FacilityKind;
  x: number;
  y: number;
  cooldownSec: number;
  intervalSec: number;
  rollingProgress: number;
  rollingScale: number;
}

/** 設備カタログ項目（G3 レガシー型保持） */
export interface FacilityCatalogItem {
  kind: FacilityKind;
  name: string;
  description: string;
  snowCost: number;
  intervalSec: number;
}

/** 旧雪壁（G3 レガシー型保持） */
export interface SnowWall {
  id: string;
  x: number;
  y: number;
  width: number;
  hp: number;
  maxHp: number;
}

/** クラスメイトユニット（役割分担・個人保管場所を保持） */
export interface CombatUnit {
  id: string;
  team: TeamSide;
  role: ClassmateRole;
  /** 陣営内での表示・保管場所スロット番号 (0..teamSize-1) */
  slotOrder: number;
  name: string;
  x: number;
  y: number;
  /** 担当定位置 X */
  homeX: number;
  vx: number;
  hp: number;
  maxHp: number;
  /** 被弾による一時ダウン残り時間 (秒) */
  downSec: number;
  /** ノックバック硬直タイマー (秒) */
  stunSec: number;
  /** 投擲クールダウン (秒) */
  throwCooldown: number;
  /** 役割作業進捗 (0.0 ~ 1.0: 玉づくり/城壁構築/城壁強化) */
  workProgress: number;
  /** 投げる係が保持している受け取り済み雪玉キュー */
  ammoQueue: SnowballSpec[];
  /** 個人雪保管場所（貯蔵量・温度・溶け/凍結状態） */
  storage: SnowStorage;
  /** キャラクターの見た目カラー */
  accentColor: string;
}

/** 飛翔中の雪玉（作る係→投げる係パス／両陣営の投擲弾） */
export interface Projectile {
  id: string;
  kind: "PASS_TO_THROWER" | "ALLY_SHOT" | "ENEMY_SHOT";
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 擬似高度（放物線演出・過重落下判定用） */
  z: number;
  vz: number;
  spec: SnowballSpec;
  targetUnitId?: string;
  targetSlotIndex?: number;
  ageSec: number;
  maxAgeSec: number;
  /** 空中分解演出用 */
  crumbled: boolean;
  /** 氷玉の諸刃判定済みフラグ（自軍城壁への実ダメージ二重適用防止） */
  piercedOwnWall?: boolean;
  /** 氷玉の敵城壁貫通済みフラグ（二重適用防止） */
  piercedEnemyWall?: boolean;
}

/** 画面演出パーティクル */
export interface VisualEffect {
  id: string;
  kind:
    | "HIT"
    | "CRUMBLE"
    | "KNOCKBACK"
    | "ICE_FRIENDLY_FIRE"
    | "WALL_BLOCK"
    | "WALL_BUILD"
    | "CASTLE_HIT"
    | "RUB_HEAT"
    | "FAN_COOL"
    | "PASS_SPARK";
  x: number;
  y: number;
  label?: string;
  color: string;
  ageSec: number;
  maxAgeSec: number;
}

/** クラス対抗ステージ定義（相手クラス名・人数・環境差を設定データで差し替え可能） */
export interface StageConfig {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  /** 自軍クラス名（例: 3年2組） */
  allyClassName: string;
  /** 敵クラス名（例: 3年1組） */
  enemyClassName: string;
  /** 編成人数パターン（4人版 / 5人版） */
  teamSize: TeamSizeVariant;
  /** 両軍の雪の城の最大耐久 */
  castleMaxHp: number;
  /** 城壁区画の初期最大耐久 */
  wallBaseMaxHp: number;
  /** 敵クラス簡易兵站AIの判断間隔 (秒) */
  enemyLogisticsInterval: number;
  snowKind: SnowQualityKind;
  ambientTempC: number;
  ambientHumidity: number;
  baseWind: Vec2;
  blizzardIntensity: number;
  initialSnowDepth: number;
  /** ステージ攻略のヒント */
  strategyHint: string;
}

/** スコア内訳 */
export interface ScoreBreakdown {
  castleDamageDealt: number;
  damagePoints: number;
  averageQuality: number;
  qualityPoints: number;
  castleIntegrityBonus: number;
  totalScore: number;
}

/** 戦場通知ログ */
export interface BattleNotification {
  id: string;
  text: string;
  tone: "INFO" | "GOOD" | "WARN" | "DANGER";
  ageSec: number;
}

/** View層へ渡される読み取り専用のUI状態スナップショット */
export interface GameUiState {
  phase: GamePhase;
  gameOverReason: GameOverReason;
  stage: StageConfig;
  stages: StageConfig[];
  highScores: Record<string, number>;
  teamSize: TeamSizeVariant;
  teamSizeOverride: TeamSizeVariant | null;
  elapsedSec: number;
  packets: SpacePacketGrid;
  carrier: CarrierState;
  selectedTool: PlayerTool;
  player: FirstPersonPlayerState;
  allyCastle: SnowCastle;
  enemyCastle: SnowCastle;
  allyWalls: CastleWallSection[];
  enemyWalls: CastleWallSection[];
  allies: CombatUnit[];
  enemies: CombatUnit[];
  projectiles: Projectile[];
  /** G3 無効化のため常に空配列 */
  facilities: Facility[];
  effects: VisualEffect[];
  notifications: BattleNotification[];
  stats: {
    craftedCount: number;
    thrownCount: number;
    averageQuality: number;
    friendlyWallDamage: number;
    wallsBuilt: number;
    wallsReinforced: number;
    castleDamageDealt: number;
    allyCastleDamageTaken: number;
  };
  scoreBreakdown: ScoreBreakdown;
  soundMuted: boolean;
}
