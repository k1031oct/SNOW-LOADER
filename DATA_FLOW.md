# DATA_FLOW.md（SNOW LOADER 要塞×無法雪玉・一人称視点パワーディフェンス データフロー定義）

本ドキュメントは `SNOW LOADER` の実装における **Source of Truth（唯一の正解）** です。  
すべてのコードは本ドキュメントのツリー構造および MVVM + Repository の責務分離と一致させること。

---

## 1. 全体アーキテクチャ・データフロー（ツリー構造）

| 階層 / ノード | コンポーネント名 | 入力（Input） | 処理内容（Process） | 出力（Output） |
| :--- | :--- | :--- | :--- | :--- |
| **Root (UI / View)** | `HudView` / `StrategyOverlayView` / `SpecialStripView` / `SecondaryOverlaysView` / `FirstPersonWorldRenderer` / `FirstPersonOverlayRenderer` / `InputController` / `SoundSynthesizer` | ユーザー操作（マウス視点 / WASD歩行 / `[1〜4]` ツール / `Z〜B` 必殺任意発動 / `Tab`/`P`/`Esc` 戦略開閉 / 配置5枠スワップ / 設定 / テーマ）, `GameUiState` | 入力イベントを ViewModel 公開メソッドへ変換。WebGL2 MRT 5パス（ShadowMap → G-Buffer［色+`reflectivity`/法線+`roughness`/Depth24］→ `SS_COMPOSITE`［SSAO+Contact Shadows+SSR］→ 深度blit → 透過/体積光/火炎 → Viewmodel）＋ 戦略画面（時間停止オーバーレイ）＋ 必殺技ストリップ（`.special-btn`）＋ 既存4ツール（`.tool-btn`）へ描画。 | `PlayerAction` → ViewModel, 映像・2系統バスWeb Audio出力 |
| └─ **ViewModel** | `GameViewModel` + `TelemetryRingBuffer` | `PlayerAction`, 経過時間 `dt`, `StageConfig`, `allyFortressStyle`, `strategyOpen` | フレーム更新の統括。**`strategyOpen === true` 時は `tick()` を完全停止**。**`assignUnitToSlot()` は `strategyOpen` 時のみ許可**。設定永続化・`SoundCue`（26種・敵側 `volumeScale: 0.62`）配信。 | `GameUiState` → View, `highScores` / `UserPrefs` → Repository |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Repository** | `StageDataRepository` | `stageId`, `overrides`, スコア記録, `UserPrefs` 更新 | 3ステージ定義（敵要塞スタイル変化：`stage_1: BALANCED`, `stage_2: FORTIFIED`, `stage_3: AGGRESSIVE`）、`localStorage` 永続化（ハイスコアキー `snow_loader_power_defense_high_scores_v1` 無改変＋設定キー `snow_loader_prefs_v1`）。 | `StageConfig`, `HighScoreMap`, `UserPrefs` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 要塞カタログ** | `FortressStyleCatalog` | `FortressStyleId`, `slotIndex` | 要塞スタイル3種（壁HP倍率・初期HP/氷比率・`iceRatioBonus`・築城速度・配置5枠計15枠・標高・各倍率）の単一正本定義と合成計算。 | `FortressStyleDef`, `FortressSlotSpec`, 実効倍率 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 空間物質場** | `PayloadFieldEngine` | `CastleWallSection`, 純粋物理入力（`heatFlux` / `blastPressure` / `snowScoopFlux` / `coolPulse`）, `dt` | **相性表ゼロ・連続物理演算**。正本4変数（`snowMass`, `iceMass`, `meltWaterMass`, `temperatureC`）から空隙率 $\epsilon$・熱浸透 $\kappa$・脆性 $\beta$・硬度 $H$ を導出。`SnowPhysicsEngine.FREEZE_TEMP_C (-1.0℃)` で再凍結。`fortressStage (0..5)` 算出と `MeltPuddle` 同期。 | 質量保存済み壁状態, `WallPhysicsMetrics`, `FortressStageLevel` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 無法必殺技** | `SpecialPayloadCatalog` / `SpecialPayloadPhysics` / `SpecialPayloadController` | `CombatUnit[]`, `oppWalls`, `activePayloads`, `elapsedSec`, `enemyAutoSpecial` | 4種ペイロード（爆薬 `55/14s`・子犬 `65/16s`・火炎ドローン `75/18s`・大氷玉 `40/11s`+`FROZEN_ICE`必須）のスペック/判定（`Catalog`）・物理更新と物理量投入（`Physics`）・2系統発動統括（`Controller`: 自律は開幕6s以降・任意は `.special-btn`/`Z〜B`）。 | 更新済み `ActivePayload[]`, `SpecialStepEventsSc` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 一人称** | `FirstPersonController` | `FirstPersonPlayerState`, 移動/視点入力, `SpacePacketGrid`, `allies`, `dt` | WASD歩行・Yaw/Pitch回転・3D視線レイキャスト（木箱優先→雪セル）・チャージ投擲（`ammoQueue → heldBall` 引き取り/返却）。 | `FirstPersonPlayerState`, `Projectile` |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 空間** | `SpacePacketEngine` | `SpacePacketGrid`, 吹雪フロー, `dt` | 8×3雪セルの温湿度・積雪・吹き溜まり、個人保管場所スロット座標（配置枠変更でも不動）を提供。 | `SpacePacketGrid`, 採取雪 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **Domain: 物理** | `SnowPhysicsEngine` | 採取雪, `SnowStorage`, 擦り摩擦熱, うちわ冷却 | 融解（`1.6℃`）→凍結（`-1.0℃`・未溶解は凍らない）の状態遷移と雪玉相・品質算出。 | `SnowStorage`, `SnowballSpec` |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **Domain: 対戦AI** | `FrontlineAIController` | 両軍 `SnowCastle` / `CastleWallSection[]` / `CombatUnit[]`, `allyFortressStyle`, `dt` | スタイル・5枠座標/標高適用、役割行動、敵簡易兵站AI、通常弾道、氷玉諸刃（自軍壁 `-32`）、2段構え防御、`syncWallMassWithHpPf` 同期。 | `Projectile[]`, 城壁/城HP変化, `fortressStage` |

---

## 2. 新規コア処理フロー

### 2.1 戦略画面（時間停止）＆配置変更ガード
1. `Tab` / `KeyP` / 条件付き `Esc` / 上部「戦略[Tab]」押下で `GameViewModel.setStrategyOpen(true)`。
2. Pointer Lock 自動解除、移動/ドラッグ/チャージ入力クリア（`heldBall` 返却）、`SoundSynthesizer.setWorldPaused(true)`（`sfxWorldGain` 40ms遮断、UI音4種のみ許可）。
3. `tick(dt)` は `strategyOpen === true` の間シミュレーション・経過時間・CD・物質場を完全停止。
4. `assignUnitToSlot(unitId, targetSlotIndex)` は `strategyOpen && phase === "PLAYING"` でのみ成功し、ユニットの `homeX / y / elevation / 行動倍率` を切り替える（保管木箱 `slotOrder` は不変）。

### 2.2 空間演算による創発相性（相性表ゼロ）
- **火炎ドローン (`heatFlux`)**: 多孔質熱浸透係数 $\kappa(\epsilon)$ により高空隙の雪壁を氷壁より高速融解し、`meltWaterMass` / `MeltPuddle`（SSR反射水たまり）を生成。
- **爆薬入り雪玉 (`blastPressure`)**: 脆性破壊係数 $\beta(\epsilon, \phi_i, T)$ により低空隙の氷壁を大破砕し、雪壁は空隙緩衝で衝撃を吸収。
- **雪食い子犬 (`snowScoopFlux`)**: 実効硬度 $H(\phi_i, \epsilon, \phi_w, T)$ と上限 `0.95` から雪基質を優先摂食し、氷比率が高い硬い壁は食べられない。

### 2.3 WebGL2 MRT 5パス描画パイプライン（RTX 4060 / 1280×720 / 60fps目標）
- **Pass 0**: `1024×1024` 5-tap PCF ShadowMap（`drawBuffers([NONE])`）。
- **Pass 1**: MRT 1パス（`COLOR0`: リニアHDR色 + `reflectivity`, `COLOR1`: ビュー空間法線 + `roughness`, `DEPTH24`）。太陽 Key + 北天寒色 Sky Rim（7500K〜8500K）+ 暖色 Point Lights（最大6灯：爆薬 `2800K`・火炎 `2200K`・ランタン `2500K`）。紙/雪/布は `reflectivity=0.0`、氷は `0.58〜0.86`、溶け水は `0.82〜0.94`。
- **Pass 2**: `SS_COMPOSITE` 1パス（8-tap SSAO + 12-step Contact Shadows + `reflectivity <= 0.02` 早期スキップ付き 20-step SSR + 4-step 二分探索 + Fresnel Schlick + 空気遠視 + ACES Filmic）。
- **Pass 3**: 深度 `blitFramebuffer` 後の透過デカール・火炎二重コーン・体積光（**`WET 0.15/3 > STANDARD 0.095/3 > POWDER 0.045/2`** 厳守）。
- **Pass 4**: Depth Clear 後の一人称手元ビューモデル。

---

## 3. 永続化スキーマ（`localStorage`）
- `snow_loader_power_defense_high_scores_v1`（既存無改変）：ステージ別最高スコア
- `snow_loader_prefs_v1`（新規）：`{ themeMode: "system" | "dark" | "light", soundMuted: boolean, allyFortressStyle: "BALANCED" | "AGGRESSIVE" | "FORTIFIED", guideSeen: boolean }`
