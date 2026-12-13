/**
 * SNOW LOADER コア型定義
 * DATA_FLOW.md の定義と1対1で対応するドメイン・UI状態モデル。
 */

/** 2次元ベクトル */
export interface Vec2 {
  x: number;
  y: number;
}

/** 雪質区分 */
export type SnowQualityKind = "STANDARD" | "POWDER" | "WET";

/** 圧縮・相転移後の雪玉の相 */
export type SnowballPhase = "CRUMBLE" | "LIGHT" | "OPTIMAL" | "HEAVY" | "ICE";

/** ゲーム進行フェーズ */
export type GamePhase = "TITLE" | "PLAYING" | "VICTORY" | "GAME_OVER";

/** ゲームオーバー理由 */
export type GameOverReason = "NONE" | "FOUL_ICE_BALL" | "ALLIES_WIPED";

/** プレイヤーが選択中の操作ツール */
export type PlayerTool =
  | "CRAFT"
  | "WALL"
  | "PRESS_MACHINE"
  | "ROLLING_LANE"
  | "STOVE"
  | "FAN";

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
  /** 設備による温度オフセット表示用 */
  tempModifier: number;
  /** 設備による湿度オフセット表示用 */
  humidityModifier: number;
}

/** プレイヤー作業エリア（手前）の空間パケットグリッド */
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

/** 完成・供給される雪玉の物理パラメータ */
export interface SnowballSpec {
  id: string;
  /** 相転移結果 */
  phase: SnowballPhase;
  /** 密度 (0.0 ~ 1.5, 0.55~0.85が適正、1.05以上で氷玉) */
  density: number;
  /** 質量 (kg 相当: 0.1 ~ 1.2) */
  mass: number;
  /** 空気抵抗係数 (0.1 ~ 1.0) */
  dragCoeff: number;
  /** 品質スコア (0 ~ 100) */
  qualityScore: number;
  /** 半径倍率（転がしレーンで大型化） */
  sizeScale: number;
  /** 生成元（手動 or 設備） */
  source: "PLAYER" | "PRESS_MACHINE" | "ROLLING_LANE" | "EMERGENCY";
}

/** プレイヤーが現在手元で握っている雪の加工状態 */
export interface CraftingState {
  /** 雪を集めているか・保持しているか */
  hasSnow: boolean;
  /** 集めた雪の量 (0 ~ 100) */
  snowAmount: number;
  /** 手元雪の加重平均気温 (℃) */
  temperatureC: number;
  /** 手元雪の加重平均湿度 (0.0 ~ 1.0) */
  humidity: number;
  /** 現在長押し圧縮中か */
  isCompressing: boolean;
  /** 圧縮時間 (秒) */
  compressSec: number;
  /** 現在の密度 (0.0 ~ 1.5) */
  density: number;
  /** 摩擦熱・内部振動エネルギー U_vib (0.0 ~ 1.5) */
  vibrationEnergy: number;
  /** リアルタイム予測の相 */
  previewPhase: SnowballPhase;
  /** リアルタイム予測の品質スコア (0 ~ 100) */
  previewQuality: number;
  /** 現在の雪質ラベル */
  snowKind: SnowQualityKind;
}

/** 兵站クラフト設備種別 */
export type FacilityKind = "PRESS_MACHINE" | "ROLLING_LANE" | "STOVE" | "FAN";

/** 配置された兵站設備 */
export interface Facility {
  id: string;
  kind: FacilityKind;
  /** ワールド座標 (論理座標: 0..1000 x 0..640) */
  x: number;
  y: number;
  /** 動作タイマー (秒) */
  cooldownSec: number;
  /** 動作周期 (秒) */
  intervalSec: number;
  /** 転がしレーン上の成長中雪玉進捗 (0.0 ~ 1.0) */
  rollingProgress: number;
  /** 現在の成長倍率 */
  rollingScale: number;
}

/** 設備カタログ項目 */
export interface FacilityCatalogItem {
  kind: FacilityKind;
  name: string;
  description: string;
  snowCost: number;
  intervalSec: number;
}

/** 雪壁（バリケード） */
export interface SnowWall {
  id: string;
  x: number;
  y: number;
  width: number;
  hp: number;
  maxHp: number;
}

/** 前線AIユニット（味方／敵） */
export interface CombatUnit {
  id: string;
  team: "ALLY" | "ENEMY";
  name: string;
  x: number;
  y: number;
  vx: number;
  hp: number;
  maxHp: number;
  /** 投擲クールダウン (秒) */
  throwCooldown: number;
  /** ノックバック硬直タイマー (秒) */
  stunSec: number;
  /** 味方が保持している供給雪玉キュー */
  ammoQueue: SnowballSpec[];
  /** 反則退場フラグ */
  isFouledOut: boolean;
  /** キャラクターの見た目カラー */
  accentColor: string;
}

/** 飛翔中の雪玉（プレイヤーからのトス／前線AIの投擲） */
export interface Projectile {
  id: string;
  kind: "TOSS_TO_ALLY" | "ALLY_SHOT" | "ENEMY_SHOT";
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 擬似高度（放物線演出・過重落下判定用） */
  z: number;
  vz: number;
  spec: SnowballSpec;
  targetUnitId?: string;
  ageSec: number;
  maxAgeSec: number;
  /** 空中分解演出用 */
  crumbled: boolean;
}

/** 画面演出パーティクル */
export interface VisualEffect {
  id: string;
  kind: "HIT" | "CRUMBLE" | "KNOCKBACK" | "ICE_FOUL" | "WALL_BLOCK" | "TOSS_SPARK";
  x: number;
  y: number;
  label?: string;
  color: string;
  ageSec: number;
  maxAgeSec: number;
}

/** ステージ定義 */
export interface StageConfig {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  snowKind: SnowQualityKind;
  ambientTempC: number;
  ambientHumidity: number;
  baseWind: Vec2;
  blizzardIntensity: number;
  initialSnowDepth: number;
  initialSnowStock: number;
  allyCount: number;
  enemyWaveCount: number;
  enemyHp: number;
  enemyThrowInterval: number;
  /** ステージ攻略のヒント */
  strategyHint: string;
}

/** スコア内訳 */
export interface ScoreBreakdown {
  defeatedEnemies: number;
  defeatPoints: number;
  averageQuality: number;
  qualityPoints: number;
  noDamageNoFoulBonus: number;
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
  elapsedSec: number;
  packets: SpacePacketGrid;
  crafting: CraftingState;
  snowStock: number;
  selectedTool: PlayerTool;
  allies: CombatUnit[];
  enemies: CombatUnit[];
  remainingEnemySpawns: number;
  projectiles: Projectile[];
  facilities: Facility[];
  walls: SnowWall[];
  effects: VisualEffect[];
  notifications: BattleNotification[];
  stats: {
    defeatedEnemies: number;
    totalEnemies: number;
    suppliedCount: number;
    averageQuality: number;
    allyDamageTaken: number;
    foulOccurred: boolean;
  };
  scoreBreakdown: ScoreBreakdown;
  soundMuted: boolean;
}
