# DATA_FLOW.md（SNOW LOADER パワーディフェンス データフロー定義）

本ドキュメントは `SNOW LOADER` の実装における **Source of Truth（唯一の正解）** です。  
すべてのコードは本ドキュメントのツリー構造および MVVM + Repository の責務分離と一致させること。

---

## 1. 全体アーキテクチャ・データフロー（ツリー構造）

| 階層 / ノード | コンポーネント名 | 入力（Input） | 処理内容（Process） | 出力（Output） |
| :--- | :--- | :--- | :--- | :--- |
| **Root (UI / View)** | `HudView` / `GameCanvasRenderer` / `InputController` | ユーザー操作（雪かきドラッグ/保管場所への配布/擦る/うちわで仰ぐ/ツール選択）, `GameUiState` | 入力イベントを兵站管理アクションへ変換し ViewModel へ通知。`GameUiState` を 2 層 Canvas（奥=敵陣・城・壁・前線、手前=保管場所・雪グリッド）と HUD へ描画。 | `PlayerAction` → ViewModel, 映像・音声出力 |
| └─ **ViewModel** | `GameViewModel` | `PlayerAction`, 経過時間 `dt`, `StageConfig`, `teamSizeOverride` | フレーム更新の統括。各 Domain Engine へ委譲し、不変スナップショット `GameUiState` を生成・配信。 | `GameUiState` → View, ベストスコア → Repository |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Repository** | `StageDataRepository` | `stageId`, `overrides`（クラス名・人数等）, スコア記録要求 | 3 ステージ（相手クラス「〇年△組」×環境×4人版/5人版）の設定提供・差し替え、`localStorage` へのハイスコア保存。 | `StageConfig`, `HighScoreMap` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 空間** | `SpacePacketEngine` | `SpacePacketGrid`, 吹雪フロー $\vec{P}$, `dt` | フィールド各セルの温度・湿度・積雪量を更新。吹雪による雪の侵食・吹き溜まり、個人保管場所スロットの座標判定を提供。 | 更新済み `SpacePacketGrid`, 採取雪（温湿度） |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 物理** | `SnowPhysicsEngine` | 採取雪（温湿度）, `SnowStorage`, 擦り摩擦熱 $U_{\text{vib}}$, うちわ冷却 | 運搬雪と保管雪の加重平均、擦る（温度↑・融解）→仰ぐ（温度↓・凍結）の状態遷移、雪玉相（`CRUMBLE`/`LIGHT`/`OPTIMAL`/`HEAVY`/`ICE`）と品質 `[0..100]` を算出。 | 更新済み `CarrierState` / `SnowStorage`, `SnowballSpec` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 旧設備（無効化）** | `LogisticsCraftEngine` | （G3 方針により本ラウンドでは実行ループから切り離し） | 旧トング製造機・転がしレーン・ミニストーブ・扇風機のコードのみ保持し、UI・入力・自動供給ループでは無効化（後継は作る係および擦る/仰ぐ操作）。 | なし（本ラウンドでは未呼び出し） |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **Domain: 対戦AI** | `FrontlineAIController` | 両軍 `SnowCastle` / `CastleWallSection[]` / `CombatUnit[]`（4人版/5人版）, 吹雪フロー $\vec{P}$, `dt` | 役割分担行動（投げる/作る/壁を作る/壁を強化する）、敵簡易兵站AI、投げ合い弾道、氷玉の諸刃判定、城壁→城本体の 2 段構え被弾、城陥落判定。 | `Projectile[]`, 城壁/城HP変化, 勝敗イベント |

---

## 2. コア処理詳細フロー

### 2.1 雪の流れの一本化フロー（グリッド直接供給の廃止）

| ステップ | 担当モジュール | データ変換 / 判定ルール |
| :--- | :--- | :--- |
| **1. フィールド採取** | `InputController` → `GameViewModel` → `SpacePacketEngine` | 手前下段の `SpacePacketGrid`（8×3）をドラッグして積雪を引き出し、採取地点の温湿度がそのまま反映された生雪を `CarrierState` に保持。 |
| └─ **2. 個人保管場所へ配布** | `InputController` → `GameViewModel` → `SnowPhysicsEngine` | クリック/ドロップで対象クラスメイトの `SnowStorage` へ `CarrierState` の雪を配布。グリッドから前線へ直接雪玉をトスする経路、および無からの応急玉生成は廃止。 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **3. 玉づくり（作る係）** | `FrontlineAIController` → `SnowPhysicsEngine` | `MAKER` が自身の `SnowStorage`（不足時は同陣営 `THROWER` の `SnowStorage` から引き取り）の雪を消費して `SnowballSpec` を生成し、最も弾数が少ない `THROWER` へパス（`PASS_TO_THROWER`）。 |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **4. 投擲（投げる係）** | `FrontlineAIController` | `THROWER` は自身の `ammoQueue` にある雪玉のみを相手陣の城壁・クラスメイト・城へ投擲。弾切れ中は投げない。 |

### 2.2 個人保管場所の温度管理・溶け/凍結状態遷移フロー

| ステップ | 操作 / 入力 | 物理・状態遷移ルール |
| :--- | :--- | :--- |
| **1. 初期状態（採取時）** | `depositToStorage()` | 採取したセルの温湿度を加重平均で取り込む。低温・低湿（`POWDER`）のままでは `DRY_POWDER`。既に `MELT_TEMP_C`（`1.6℃`）以上なら `hasMelted = true`, `MELTED`。 |
| └─ **2. 擦る（加温・融解）** | `RUB_WARM` → `rubStorage()` | 保管場所を擦ると摩擦熱 $U_{\text{vib}}$ と温度が上昇（微加湿）。パウダー雪が適正温度/摩擦熱に届けば `PACKABLE`（極上玉）。擦り続けて `1.6℃` 以上になると溶けて `hasMelted = true`, `moistureState = "MELTED"`。 |
| └─ **3. うちわで仰ぐ（冷却・凍結）** | `FAN_COOL` → `fanStorage()` | 保管場所を仰ぐと温度が低下。一度溶けた雪（`hasMelted === true`）を `FREEZE_TEMP_C`（`-1.0℃`）以下まで冷ますと **`FROZEN_ICE`（氷）** に相転移。溶けていない雪を冷やしても氷にはならない。 |
| └─ **4. 雪玉の相・品質評価** | `evaluateStorageSnowball()` | 作る係が玉にする瞬間の保管雪状態から算出：<br>・`DRY_POWDER`: **`CRUMBLE`（品質0・空中分解）**<br>・`PACKABLE`（理想帯）: **`OPTIMAL`（品質85〜100・最適弾道・高威力・硬直）**<br>・`PACKABLE`（低温乾燥寄り）: **`LIGHT`（品質60・横風ドリフト大）**<br>・`MELTED` または `PACKABLE`（高温湿潤寄り）: **`HEAVY`（品質46〜56・飛距離不足）**<br>・`FROZEN_ICE`: **`ICE`（品質95・最高威力・高貫通・自軍壁への諸刃ダメージ）** |

### 2.3 クラスメイト役割分担・城壁2段構え・氷玉の諸刃フロー

| 項目 | 設定 / 判定ルール |
| :--- | :--- |
| **人数パターン（設定データ切替）** | **4人版**: `THROWER`×1, `MAKER`×1, `WALL_BUILDER`×1, `WALL_REINFORCER`×1<br>**5人版**: `THROWER`×2, `MAKER`×1, `WALL_BUILDER`×1, `WALL_REINFORCER`×1 |
| └─ **城壁（`WALL_BUILDER`）** | 城前面の 3 区画（左・中・右）のうち崩落/未構築区画（`hp <= 0`）を自身の `SnowStorage` を消費して構築。 |
| └─ **城壁強化（`WALL_REINFORCER`）** | 既存区画（`hp > 0`）の修理・強化レベル上昇（最大 `Lv.3`）。氷雪を使うと補強量が伸びる。 |
| └─ **2段構え防御** | 相手弾が城壁ラインを通過する際、区画に壁が残っていれば壁が受け止めて HP を減少。壁が崩れた開口区画からの弾のみが城本体（`SnowCastle`）へ直撃。 |
| └─ **氷玉の諸刃（反則廃止）** | `ICE` 投擲による反則退場は廃止。射線上の自軍城壁に当たると壁に実ダメージ（`32`）を与えて通り抜け、敵側には最高威力・高貫通（敵壁を破壊し切れば奥の城へ貫通）。 |
| └─ **敵クラスの簡易兵站AI** | `enemyLogisticsInterval` ごとに敵クラスメイトの保管場所へフィールド温湿度の雪を配布し、敵 `MAKER` の `DRY_POWDER` を擦り、`MELTED` を仰ぐ簡易温度管理を実行。 |

### 2.4 勝敗・スコアリングデータフロー

| 判定種別 | 算出式 / 条件 | 遷移先状態 |
| :--- | :--- | :--- |
| **最終スコア** | $(\text{敵城への累計ダメージ} \times 10) + (\text{平均品質スコア}[0..100] \times 20) + \text{自城無傷ボーナス}(1000)$ | `GameUiState.scoreBreakdown` |
| └─ **勝利** | `enemyCastle.hp <= 0`（相手の雪の城を陥落） | `phase = "VICTORY"` → `StageDataRepository.saveHighScore()` |
| └─ **敗北** | `allyCastle.hp <= 0`（自軍の雪の城が陥落） | `phase = "GAME_OVER"`, `gameOverReason = "ALLY_CASTLE_FELL"` |

---

## 3. State 定義（`GameUiState`）

`GameViewModel` が単一の状態ソースとして管理し、View 層は読み取り専用で参照する。

* `phase`: `"TITLE" | "PLAYING" | "VICTORY" | "GAME_OVER"`
* `gameOverReason`: `"NONE" | "ALLY_CASTLE_FELL"`
* `stage`: 現在の `StageConfig`（`allyClassName` / `enemyClassName` / `teamSize` / `castleMaxHp` / `wallBaseMaxHp` / 環境パラメータ）
* `teamSize` / `teamSizeOverride`: 有効な編成人数（`4 | 5`）と UI 上書き選択
* `elapsedSec`: 経過時間
* `packets`: `SpacePacketGrid`（下段 8×3 の雪グリッド・吹雪ベクトル）
* `carrier`: `CarrierState`（プレイヤーが集めて運搬中の生雪）
* `selectedTool`: `"SCOOP_AND_DISTRIBUTE" | "RUB_WARM" | "FAN_COOL"`
* `allyCastle` / `enemyCastle`: 両陣営の `SnowCastle`（クラス名・耐久）
* `allyWalls` / `enemyWalls`: 両陣営前面の `CastleWallSection[]`（3区画・強化レベル）
* `allies` / `enemies`: 役割分担と個人保管場所 `storage: SnowStorage` を持つ `CombatUnit[]`
* `projectiles`: 飛翔中のパス弾・投擲弾（`PASS_TO_THROWER` / `ALLY_SHOT` / `ENEMY_SHOT`）
* `facilities`: レガシー互換のため空配列（G3 無効化）
* `effects` / `notifications`: 演出パーティクル・戦場ログ
* `stats` / `scoreBreakdown`: 製作数・投擲数・平均品質・自軍壁被害・城壁構築/強化数・城ダメージ・スコア内訳
