# DATA_FLOW.md（SNOW LOADER データフロー定義）

本ドキュメントは `SNOW LOADER` の実装における **Source of Truth（唯一の正解）** です。  
すべてのコードは本ドキュメントのツリー構造および MVVM + Repository の責務分離と一致させること。

---

## 1. 全体アーキテクチャ・データフロー（ツリー構造）

| 階層 / ノード | コンポーネント名 | 入力（Input） | 処理内容（Process） | 出力（Output） |
| :--- | :--- | :--- | :--- | :--- |
| **Root (UI / View)** | `HudView` / `GameCanvasRenderer` / `InputController` | ユーザー操作（ドラッグ/長押し/フリック/クリック）, `GameUiState` | 入力イベントを意図（Action）へ変換しViewModelへ通知。`GameUiState` を2層CanvasとHUDへ描画。 | `PlayerAction` → ViewModel, 映像・音声出力 |
| └─ **ViewModel** | `GameViewModel` | `PlayerAction`, 経過時間 `dt`, `StageConfig` | フレーム更新の統括。各Domain Engineへ委譲し、不変スナップショット `GameUiState` を生成・配信。 | `GameUiState` → View, ベストスコア → Repository |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Repository** | `StageDataRepository` | `stageId`, スコア記録要求 | 3ステージの環境初期値・設備カタログの提供、`localStorage` へのハイスコア保存。 | `StageConfig`, `FacilityCatalog`, `HighScoreMap` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 空間** | `SpacePacketEngine` | `SpacePacketGrid`, 吹雪フロー $\vec{P}$, 設備の熱・風影響, `dt` | 各セルの温度・湿度・積雪量を更新。吹雪による雪の侵食・吹き溜まり、ストーブ／扇風機の局所環境変化を演算。 | 更新済み `SpacePacketGrid` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 物理** | `SnowPhysicsEngine` | 採取パケット（温度・湿度）, 圧縮時間, 蓄積摩擦熱 $U_{\text{vib}}$ | 圧縮率・密度・内部振動 $U_{\text{vib}}$ から相転移（`CRUMBLE` / `LIGHT` / `OPTIMAL` / `HEAVY` / `ICE`）と品質スコア `[0..100]` を算出。 | `SnowballSpec`（質量・密度・空気抵抗・相・品質） |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 兵站** | `LogisticsCraftEngine` | `Facility[]`, `SpacePacketGrid`, プレイヤー雪在庫, `dt` | 設備配置、手動製造機の自動生産、坂道転がしレーンの雪だるま成長、雪壁（バリケード）の構築・耐久管理。 | 自動生成 `SnowballSpec[]`, 環境修飾値, `SnowWall[]` |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **Domain: 前線AI** | `FrontlineAIController` | 味方/敵 `CombatUnit[]`, 供給された `SnowballSpec`, 吹雪フロー $\vec{P}$, `SnowWall[]`, `dt` | 味方・敵AIの移動・投擲・弾道物理（飛距離・横風ドリフト・雪壁吸収）・着弾ダメージ・ノックバック・氷玉反則判定。 | `Projectile[]`, 撃破数・被弾数・勝敗/反則イベント |

---

## 2. コア処理詳細フロー

### 2.1 雪かき → 熱圧縮 → 相転移 → トス供給フロー

| ステップ | 担当モジュール | データ変換 / 判定ルール |
| :--- | :--- | :--- |
| **1. 雪かき（収集）** | `InputController` → `GameViewModel` → `SpacePacketEngine` | プレイヤーエリアのドラッグ座標に該当する空間パケットから積雪量を引き出し、手元の作業雪（温度・湿度を加重平均）として保持。 |
| └─ **2. 熱圧縮（加工）** | `GameViewModel` → `SnowPhysicsEngine` | 長押し時間 `dt` に応じて圧縮圧力を加算し、摩擦熱（内部振動 $U_{\text{vib}}$）と密度 $\rho$ をリアルタイム更新。 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **パウダースノー判定** | `SnowPhysicsEngine` | 低温・低湿（水分不足）の場合、$U_{\text{vib}}$ が融解再凍結閾値未満で離すと **`CRUMBLE`（崩れ玉・品質0）**。閾値以上で適正密度に達すると **`OPTIMAL`（極上玉）**。 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **ベチャ雪判定** | `SnowPhysicsEngine` | 高温・高湿の場合、圧縮速度が速く即座に固まるが、密度 $\rho$ が臨界値 $\rho_{\text{ice}}$ を超えると **`ICE`（氷玉・凶器）** に相転移。 |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **中間品質判定** | `SnowPhysicsEngine` | 密度が低すぎる場合は **`LIGHT`（軽量玉：風影響大）**、高すぎる（氷玉手前）場合は **`HEAVY`（過重玉：飛距離不足）** として品質スコア `[0..100]` を算出。 |
| └─ **3. トス（供給）** | `InputController` → `GameViewModel` → `FrontlineAIController` | フリック方向にある味方AIユニットへ `SnowballSpec` を飛翔・装填。手元雪をリセットし、供給履歴（品質平均計算用）へ記録。 |

### 2.2 前線AI戦闘 ＆ 雪玉物理パラメータ反映フロー

| ステップ | 担当モジュール | データ変換 / 判定ルール |
| :--- | :--- | :--- |
| **1. 装填・投擲判断** | `FrontlineAIController` | 味方AIは供給された雪玉を優先使用（弾切れ時は低品質な応急玉を低速生成）。 |
| └─ **2. 氷玉反則チェック** | `FrontlineAIController` | 装填された雪玉の相が `ICE` の場合、味方AIが投擲した瞬間に **反則退場（ゲームオーバー）** イベントを発火。 |
| └─ **3. 弾道物理演算** | `FrontlineAIController` | 雪玉パラメータを弾道へ適用：<br>・`CRUMBLE`: 発射直後に空中分解（ダメージ0）<br>・`HEAVY`: 重力過大により前線手前で落下（射程不足）<br>・`LIGHT`: 吹雪の横風 $\vec{P}_x$ で大きくドリフト<br>・`OPTIMAL`: 最適弾道で直進、着弾時最大ダメージ＋確定ノックバック |
| └─ **4. 雪壁（バリケード）遮断** | `FrontlineAIController` ↔ `LogisticsCraftEngine` | 敵AIからの投擲雪玉がプレイヤー構築済みの `SnowWall` に衝突した場合、運動エネルギーを吸収して弾を消滅させ、雪壁耐久を減少。 |

### 2.3 自動化クラフト（兵站ビルド）データフロー

| 設備種別 | 担当モジュール | 動作フロー |
| :--- | :--- | :--- |
| **手動雪玉製造機（トング型）** | `LogisticsCraftEngine` | 配置セルの空間パケットから雪を自動採取 → 一定サイクルで標準〜良質（過圧縮しない安全制御付き）の雪玉を生成 → 最も近い味方AIへ自動トス。 |
| └─ **坂道転がしレーン** | `LogisticsCraftEngine` | レーン始点で小雪玉を生成し、転がしながら経路上の積雪を吸収して雪だるま式に成長（質量・威力アップ）→ 終端から前線へ大型雪玉を発射。 |
| └─ **ミニストーブ** | `LogisticsCraftEngine` → `SpacePacketEngine` | 半径内の空間パケットの温度を上昇・適度に加湿。パウダースノーの固化効率を劇的に改善。 |
| └─ **扇風機** | `LogisticsCraftEngine` → `SpacePacketEngine` | 半径内の空間パケットの湿度を低下・冷却。ベチャ雪の氷玉相転移リスクを抑制。 |

### 2.4 スコアリング・勝敗判定データフロー

| 判定種別 | 算出式 / 条件 | 遷移先状態 |
| :--- | :--- | :--- |
| **最終スコア** | $(\text{敵撃破数} \times 500) + (\text{平均品質スコア}[0..100] \times 20) + \text{ノーダメージ・無反則ボーナス}(1500)$ | `GameUiState.scoreBreakdown` |
| └─ **ステージクリア** | 規定ウェーブの敵AIをすべて撃破 | `phase = "VICTORY"` → `StageDataRepository.saveHighScore()` |
| └─ **ゲームオーバー（反則）** | 味方AIが `ICE`（氷玉）を投擲 | `phase = "GAME_OVER"`, `gameOverReason = "FOUL_ICE_BALL"` |
| └─ **ゲームオーバー（全滅）** | 前線の味方AIが全滅 | `phase = "GAME_OVER"`, `gameOverReason = "ALLIES_WIPED"` |

---

## 3. State 定義（`GameUiState`）

`GameViewModel` が単一の状態ソースとして管理し、View 層は読み取り専用で参照する。

* `phase`: `"TITLE" | "PLAYING" | "VICTORY" | "GAME_OVER"`
* `stage`: 現在の `StageConfig`
* `elapsedSec`: 経過時間
* `packets`: `SpacePacketGrid`（温度・湿度・積雪・吹雪ベクトル）
* `crafting`: プレイヤーが現在握っている雪の状態（量・温度・湿度・密度・$U_{\text{vib}}$・予測相・予測品質）
* `snowStock`: かき集めた余剰雪ストック（設備ビルド・雪壁構築コスト）
* `allies` / `enemies`: 前線AIユニット配列
* `projectiles`: 飛翔中の雪玉・トス中雪玉
* `facilities`: 配置済み兵站設備
* `walls`: 構築済み雪壁（バリケード）
* `selectedTool`: `"CRAFT" | "WALL" | "PRESS_MACHINE" | "ROLLING_LANE" | "STOVE" | "FAN"`
* `stats`: 撃破数・供給数・平均品質・被弾数・反則フラグ・スコア内訳
* `notifications`: 戦場ログ（例：「極上玉ヒット！」「吹雪が強まった！」「氷玉で反則退場！」）
