# DATA_FLOW.md（SNOW LOADER 一人称視点パワーディフェンス データフロー定義）

本ドキュメントは `SNOW LOADER` の実装における **Source of Truth（唯一の正解）** です。  
すべてのコードは本ドキュメントのツリー構造および MVVM + Repository の責務分離と一致させること。

---

## 1. 全体アーキテクチャ・データフロー（ツリー構造）

| 階層 / ノード | コンポーネント名 | 入力（Input） | 処理内容（Process） | 出力（Output） |
| :--- | :--- | :--- | :--- | :--- |
| **Root (UI / View)** | `HudView` / `FirstPersonWorldRenderer` / `FirstPersonOverlayRenderer` / `InputController` | ユーザー操作（マウス視点移動 / WASD歩行 / 視線先クリック / 右クリック・Space・F・`[4]` チャージ投擲 / ツール切替 `1〜4` / テーマ切替）, `GameUiState` | 入力イベントを一人称アクション・兵站管理アクションへ変換し ViewModel へ通知。`GameUiState` を WebGL2 3D 世界（空気遠視・PBR・任意体積光・一人称手と腕ビューモデル・近距離 3D キャラ・コの字自軍城・敵城・城壁 3 区画・保管木箱・凹凸 8×3 雪セル）＋ 2D 照準オーバーレイ ＋ 城壁 3 区画 HUD（ミニマップ・見下ろし切替なし）へ描画。 | `PlayerAction` → ViewModel, 映像・音声出力 |
| └─ **ViewModel** | `GameViewModel` | `PlayerAction`, 経過時間 `dt`, `StageConfig`, `teamSizeOverride` | フレーム更新の統括。`FirstPersonController` と各 Domain Engine へ委譲し、不変スナップショット `GameUiState` を生成・配信。 | `GameUiState` → View, ベストスコア → Repository |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Repository** | `StageDataRepository` | `stageId`, `overrides`（クラス名・人数等）, スコア記録要求 | 3 ステージ（相手クラス「〇年△組」×環境×4人版/5人版）の設定提供・差し替え、`localStorage` へのハイスコア保存。 | `StageConfig`, `HighScoreMap` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 一人称** | `FirstPersonController` | `FirstPersonPlayerState`, 移動/視点入力, `SpacePacketGrid`, `allies`, `teamSize`, `dt` | WASD 歩行（Yaw 基準・自陣範囲クランプ）、Yaw/Pitch 回転（Pitch クランプ）、3D 視線レイキャスト（個人保管箱優先→雪セル 8×3・リーチ `195`）、チャージ強弱（`0.0〜1.0`）、完成雪玉の `ammoQueue → heldBall` 引き取り・キャンセル返却・弾道発射生成。 | 更新済み `FirstPersonPlayerState`, `FocusTarget`, `Projectile` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 空間** | `SpacePacketEngine` | `SpacePacketGrid`, 吹雪フロー $\vec{P}$, `dt` | フィールド各セル（8×3）の温度・湿度・積雪量を更新。吹雪による雪の侵食・吹き溜まり、個人保管場所スロットの座標判定を提供。 | 更新済み `SpacePacketGrid`, 採取雪（温湿度） |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 物理** | `SnowPhysicsEngine` | 採取雪（温湿度）, `SnowStorage`, 擦り摩擦熱 $U_{\text{vib}}$, うちわ冷却 | 運搬雪と保管雪の加重平均、擦る（温度↑・融解）→仰ぐ（温度↓・凍結）の状態遷移、雪玉相（`CRUMBLE`/`LIGHT`/`OPTIMAL`/`HEAVY`/`ICE`）と品質 `[0..100]` を算出。 | 更新済み `CarrierState` / `SnowStorage`, `SnowballSpec` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 旧設備（無効化）** | `LogisticsCraftEngine` | （G3 方針により実行ループから切り離し保持） | 旧トング製造機・転がしレーン・ミニストーブ・扇風機のコードのみ保持し、UI・入力・自動供給ループでは無効化。 | なし（未呼び出し） |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **Domain: 対戦AI** | `FrontlineAIController` | 両軍 `SnowCastle` / `CastleWallSection[]` / `CombatUnit[]`（4人版/5人版）, 吹雪フロー $\vec{P}$, `dt` | 役割分担行動（投げる/作る/壁を作る/壁を強化する）、敵簡易兵站AI、投げ合い弾道（フィールド全域 `y <= 630` 対応）、氷玉の諸刃判定（自軍壁 `-32`）、城壁→城本体の 2 段構え被弾、城陥落判定。 | `Projectile[]`, 城壁/城HP変化, 勝敗イベント |

---

## 2. コア処理詳細フロー

### 2.1 雪の流れの一本化＋一人称投擲供給フロー（G-FP1）

| ステップ | 担当モジュール | データ変換 / 判定ルール |
| :--- | :--- | :--- |
| **1. フィールド採取** | `InputController` → `GameViewModel` → `FirstPersonController` / `SpacePacketEngine` | 視線レイがリーチ `195` 以内の雪セル（8×3）に当たっている状態で `[1]` 左クリックすると積雪を引き出し、温湿度がそのまま反映された生雪を `CarrierState` に保持。 |
| └─ **2. 個人保管場所へ配布** | `InputController` → `GameViewModel` → `SnowPhysicsEngine` | 視線レイがリーチ `195` 以内の味方個人保管木箱に当たっている状態で `[1]` 左クリックすると `CarrierState` の雪を配布。グリッドからの直接雪玉供給・無からの応急玉生成は廃止。 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **3. 玉づくり（作る係）** | `FrontlineAIController` → `SnowPhysicsEngine` | `MAKER` が自身の `SnowStorage`（不足時は同陣営 `THROWER` の保管雪を引き取り）を消費して `SnowballSpec` を生成し、最も弾数が少ない `THROWER` へパス（`PASS_TO_THROWER`）。 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **4A. 投擲（投げる係 AI）** | `FrontlineAIController` | `THROWER` は自身の `ammoQueue` にある雪玉のみを相手陣の城壁・クラスメイト・城へ投擲。弾切れ中は投げない。 |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **4B. 狙って投げる（プレイヤー）** | `FirstPersonController` → `GameViewModel` | `[4]` 左クリックまたは右クリック / `Space` / `F` 長押しでチャージ開始時、生存中かつ残弾最多の味方 `THROWER.ammoQueue` 先頭から 1 球を `player.heldBall` へ引き取り（弾切れ時は不可）。離上でチャージ量 `c ∈ [0..1]`（初速倍率 `0.48..1.26`）とカメラ `(yaw, pitch)` に応じた `ALLY_SHOT` を発射。中断時は `heldBall` を生存 `THROWER` へ返却する。 |

### 2.2 個人保管場所の温度管理・溶け/凍結状態遷移フロー

| ステップ | 操作 / 入力 | 物理・状態遷移ルール |
| :--- | :--- | :--- |
| **1. 初期状態（採取時）** | `depositToStorage()` | 採取したセルの温湿度を加重平均で取り込む。低温・低湿（`POWDER`）のままでは `DRY_POWDER`。既に `MELT_TEMP_C`（`1.6℃`）以上なら `hasMelted = true`, `MELTED`。 |
| └─ **2. こする（加温・融解）** | `RUB_WARM` → `rubStorage()` | 保管箱に視線を合わせてこすると摩擦熱 $U_{\text{vib}}$ と温度が上昇（微加湿）。パウダー雪が適正温度/摩擦熱に届けば `PACKABLE`（極上玉）。擦り続けて `1.6℃` 以上になると溶けて `hasMelted = true`, `moistureState = "MELTED"`。 |
| └─ **3. 扇ぐ（冷却・凍結）** | `FAN_COOL` → `fanStorage()` | 保管箱に視線を合わせてうちわで扇ぐと温度が低下。一度溶けた雪（`hasMelted === true`）を `FREEZE_TEMP_C`（`-1.0℃`）以下まで冷ますと **`FROZEN_ICE`（氷）** に相転移。溶けていない雪を冷やしても氷にはならない。 |
| └─ **4. 雪玉の相・品質評価** | `evaluateStorageSnowball()` | 作る係が玉にする瞬間の保管雪状態から算出：<br>・`DRY_POWDER`: **`CRUMBLE`（品質0・0.16sで空中分解）**<br>・`PACKABLE`（理想帯）: **`OPTIMAL`（品質85〜100・最適弾道・高威力・硬直0.65s）**<br>・`PACKABLE`（低温乾燥寄り）: **`LIGHT`（品質60・横風ドリフト大）**<br>・`MELTED` または `PACKABLE`（高温湿潤寄り）: **`HEAVY`（品質46〜56・重力560で途中落下しやすい）**<br>・`FROZEN_ICE`: **`ICE`（品質95・最高威力・高貫通・自軍壁への諸刃ダメージ32）** |

### 2.3 クラスメイト役割分担・城壁2段構え・氷玉の諸刃フロー

| 項目 | 設定 / 判定ルール |
| :--- | :--- |
| **人数パターン（設定データ切替）** | **4人版**: `THROWER`×1, `MAKER`×1, `WALL_BUILDER`×1, `WALL_REINFORCER`×1<br>**5人版**: `THROWER`×2, `MAKER`×1, `WALL_BUILDER`×1, `WALL_REINFORCER`×1 |
| └─ **城壁（`WALL_BUILDER`）** | 城前面の 3 区画（左 `x=240`・中 `x=500`・右 `x=760`）のうち崩落/未構築区画（`hp <= 0`）を自身の `SnowStorage`（消費 `24`）から構築。 |
| └─ **城壁強化（`WALL_REINFORCER`）** | 既存区画（`hp > 0`）の修理・強化レベル上昇（最大 `Lv.3`、消費 `20`）。氷雪を使うと補強量が伸びる。 |
| └─ **2段構え防御** | 相手弾が城壁ラインを通過する際、区画に壁が残っていれば壁が受け止めて HP を減少。壁が崩れた開口区画からの弾のみが城本体（`SnowCastle`）へ直撃。 |
| └─ **氷玉の諸刃（反則廃止）** | `ICE` 投擲による反則退場は廃止。射線上の自軍城壁に当たると壁に実ダメージ（`32`）を与えて通り抜け、敵側には最高威力・高貫通（敵壁を破壊し切れば奥の城へ貫通）。 |
| └─ **敵クラスの簡易兵站AI** | `enemyLogisticsInterval` ごとに敵クラスメイトの保管場所へフィールド温湿度の雪を配布し、敵 `MAKER` の `DRY_POWDER` を擦り、`MELTED` を仰ぐ簡易温度管理を実行。 |

### 2.4 一人称 3D 描画パイプライン・HUD 代替フロー

| 階層 | モジュール | データ変換 / 描画内容 |
| :--- | :--- | :--- |
| **1. 座標変換** | `FirstPersonWorldRenderer` / `gl/Mat4` | 論理座標 `(x:0..1000, y:0..640, z:height)` を WebGL2 右手系 `(worldX=x, worldY=z, worldZ=y)` へ 1:1 対応。視錐台 6 平面・太陽正射影行列を算出。 |
| └─ **2. 描画パス** | `PbrShaders` / `ProceduralTextures` / `CraftTextureRecipes` / `GlMaterials` / `SceneMeshes` / `CraftMeshes` / `SnowFieldMesh` / `WorldEnvironmentRenderer` / `WorldActorsRenderer` | ShadowMap パス（`1024×1024` 5-tap PCF）→ L0 3 オクターブ冬空スカイドーム → L1 静的バッチ遠景校舎/時計塔/裸木/板塀 → L2 連続ハイトフィールド雪面 `33×13`・圧雪城壁 3 区画・保管木箱・学校備品（段ボール/ポリバケツ/木の看板/カラーコーン）・近距離 3D キャラ（衣装造形＋顔スタイライズ維持）・握り雪玉（**12 素材 PBR［Cavity AO + 局所 Roughness + Charlie Sheen + 疑似 SSS + ACES］**・**空気遠視**・**体積光**）→ L3 降雪/煙/冷気/接地 AO → L4 手元ビューモデル（毛糸手袋＋ウール袖＋塗装剥がれスコップ＋竹骨画用紙小判型うちわ）。`?craftStep=0..5` 段階切替および静的バッチ・視錐台カリング・2 段階 LOD・ダーティ更新間引き・動的 DPR 最適化を搭載。 |
| └─ **3. オーバーレイ & HUD** | `FirstPersonOverlayRenderer` / `HudView` | 鋭角クロスヘア、チャージゲージ、視線フォーカス情報、ワールド投影ミニラベル。**城壁 3 区画ステータス HUD（敵・自軍それぞれの左/中/右 HP・Lv・開口赤警告）** と同寸 4 ボックスボトムメニュー（`DESIGN.md` 準拠：`border-radius: 0`・枠線なし色面・ライト/ダーク/システム連動テーマ）。ミニマップ・見下ろし切替なし。 |

### 2.5 勝敗・スコアリングデータフロー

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
* `packets`: `SpacePacketGrid`（8×3 の雪グリッド・吹雪ベクトル）
* `carrier`: `CarrierState`（プレイヤーが集めて運搬中の生雪）
* `selectedTool`: `"SCOOP_AND_DISTRIBUTE" | "RUB_WARM" | "FAN_COOL" | "AIM_THROW"`
* `player`: `FirstPersonPlayerState`（位置 `x, y, eyeHeight`・歩調 `bobPhase`・視線 `yaw, pitch`・移動入力・チャージ状態 `isChargingThrow, throwCharge`・保持玉 `heldBall`・視線対象 `focusTarget`・手元アニメ `handAction, handAnimSec`・Pointer Lock 状態 `pointerLocked`）
* `allyCastle` / `enemyCastle`: 両陣営の `SnowCastle`（クラス名・耐久）
* `allyWalls` / `enemyWalls`: 両陣営前面の `CastleWallSection[]`（3区画・強化レベル）
* `allies` / `enemies`: 役割分担と個人保管場所 `storage: SnowStorage` を持つ `CombatUnit[]`
* `projectiles`: 飛翔中のパス弾・投擲弾（`PASS_TO_THROWER` / `ALLY_SHOT` / `ENEMY_SHOT`）
* `facilities`: レガシー互換のため空配列（G3 無効化）
* `effects` / `notifications`: 演出パーティクル・戦場ログ
* `stats` / `scoreBreakdown`: 製作数・投擲数・平均品質・自軍壁被害・城壁構築/強化数・城ダメージ・スコア内訳
