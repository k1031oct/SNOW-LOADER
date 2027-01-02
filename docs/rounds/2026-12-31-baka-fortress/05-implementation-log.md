# ⑤ 実装作業記録・自己点検（馬鹿ゲー化：要塞×無法雪玉ラウンド）

- **日付**: 2027-01-02（ラウンドディレクトリ: `2026-12-31-baka-fortress`）
- **担当**: ⑤ 実装（`docs/team/role-5-implementation.md` 準拠）
- **基準タグ**: `pre-baka-round`（`90eb355`、`docs/team/` 9役新正本パック）
- **正本参照**: `01-intake-plan.md`, `02-game-design.md`, `02-screen-structure.md`, `03-art-design.md`, `03-sound-design.md`, `04-architecture.md`, `DATA_FLOW.md`

---

## 1. 実装概要

1. **要塞スタイル3種・敵スタイル変化・配置5枠**: `FortressStyleCatalog.ts` に `BALANCED` / `AGGRESSIVE` / `FORTIFIED` の3スタイルと各5枠（計15枠）を単一正本定義。敵要塞スタイルをステージごと（`stage_1: BALANCED`, `stage_2: FORTIFIED`, `stage_3: AGGRESSIVE`）に変化させ、自陣スタイルと `themeMode` / `soundMuted` / `guideSeen` を `localStorage`（`snow_loader_prefs_v1`）へ永続化した（既存ハイスコアキー `snow_loader_power_defense_high_scores_v1` は無改変）。
2. **時間停止を伴う戦略画面と配置変更ガード**: `StrategyOverlayView.ts` を一人称本編とは別レイヤーの時間停止オーバーレイ（`#strategy-overlay`）として実装。開いている間は `GameViewModel.tick()`・チャージ・物理・連続音を完全停止し、`assignUnitToSlot()` は `strategyOpen && phase === "PLAYING"` でのみ許可（保管木箱 `slotOrder` は不変）。戦況分析は両陣営の城壁区画HP/素材（雪・氷・溶け水・温度）・導出物性（$\epsilon,\beta,H$）・要塞化段階・個人貯蔵・必殺チャージ状況・敵スタイルの表示に徹した。
3. **無法必殺技4種（自律＋任意）と相性表ゼロの空間創発物理**:
   - `PayloadFieldEngine.ts`: 壁区画ごとの正本4変数（`snowMass`, `iceMass`, `meltWaterMass`, `temperatureC`）から空隙率 $\epsilon$・熱浸透 $\kappa$・脆性 $\beta$・硬度 $H$ を導出し、連続物理式のみで構成。`SnowPhysicsEngine` の融解・再凍結定数（`-1.0℃`）を共有。
   - 300行目安に沿って `SpecialPayloadCatalog.ts`（スペック・初期状態・共通5条件判定）、`SpecialPayloadPhysics.ts`（4種ペイロードの飛翔・着弾・純粋物理量投入）、`SpecialPayloadController.ts`（クラス本体・発動・自律発火統括）の3ファイルに分割。
4. **必須3D基礎（光源・SS影・SSR）と過剰要塞・無法造形・サウンド拡張**:
   - `PbrShaders.ts` + `PointLightCollector.ts`: 太陽Key + 北天寒色Sky Rim（`7500K〜8500K`）+ 暖色Point Light 最大6灯（爆薬 `2800K` / 火炎 `2200K` / ランタン `2500K`、距離減衰 `1 + 0.0018*d^2`・リニア化対応）。
   - `GbufferPassController.ts` + `PostProcessShaders.ts`: MRT 1パス（`COLOR0`: リニアHDR色+`reflectivity`、`COLOR1`: ビュー空間法線+`roughness`、`DEPTH24`、`RGBA16F`／`RGBA8` 自動フォールバック）＋ `SS_COMPOSITE` 1パス（8-tap SSAO + 12-step Contact Shadows + `reflectivity <= 0.02` 早期スキップ付き 20-step SSR + 4-step 二分探索 + ACES）。紙/雪/布は `reflectivity=0.0`、氷と溶け水は高反射。
   - `FortressRenderer.ts`: `Stage 0〜5` の過剰要塞（高架氷アーチ・双頭尖塔）と溶け水たまり（SSR対象）を描画。
   - `PayloadActorsRenderer.ts`: 爆薬入り雪玉・雪食い子犬・火炎放射自律ドローン・必殺大氷玉の工作3D造形を描画。
   - `SoundSynthesizer.ts`: 2系統バス（`sfxWorldGain` / `sfxUiGain`）+ Compressor、新規9キュー追加（計26種）、時間停止中の戦闘音遮断（UI 4種のみ許可）。
5. **UI不具合修正・最終ポリッシュ**:
   - `SpecialStripView.ts` がユニット数のみで DOM 再構築判定していたため、開戦時（`ally_1..4` → `ally_9..12` の同人数遷移）に旧IDが残り「停止中」で凍結していた不具合を `unitKey`（`id:payloadKind` 連結）比較へ修正。
   - 1回目目視で確認した赤カラーコーン白ピンク飛び（ポイントライト色リニア化・減衰 `0.0018`・リム減衰）、高架氷アーチ白霞み（空気遠視開始距離調整・濃い氷藍アルベド）、戦略画面の縦スクロール（余白引き締め）、初回シェーダコンパイル10フレームの計測除外を反映済み。`03-art-design.md` の減衰式係数も `0.0018` に同時更新済み（L2対策）。

---

## 2. 変更・新規ファイル一覧（Node.js 実測行数：L3準拠）

計測方法: `fs.readFileSync(file, "utf8").split(/\r?\n/).length`（PowerShell `Get-Content` 不使用）。

| 区分 | ファイルパス | 実測行数 | 主な内容 |
| :---: | :--- | :---: | :--- |
| NEW | `src/model/FortressStyleCatalog.ts` | 302 | スタイル3種・配置5枠計15枠・ステージ別敵スタイル |
| NEW | `src/model/PayloadFieldEngine.ts` | 370 | 空間物質場4変数・導出物性・連続物理応答・`fortressStage` 算出 |
| NEW | `src/model/SpecialPayloadCatalog.ts` | 133 | 無法4種スペック・初期状態生成・共通5条件判定 |
| NEW | `src/model/SpecialPayloadPhysics.ts` | 273 | 無法4種の飛翔・着弾・純粋物理量投入（相性表ゼロ） |
| NEW | `src/model/SpecialPayloadController.ts` | 315 | `SpecialPayloadController` クラス本体（2系統発動・進行） |
| NEW | `src/viewmodel/TelemetryRingBuffer.ts` | 26 | 観測イベントメモリリングバッファ |
| NEW | `src/view/StrategyOverlayView.ts` | 224 | 時間停止戦略画面（配置5枠・戦況分析・自律ON/OFF） |
| NEW | `src/view/SpecialStripView.ts` | 83 | 下部必殺技ストリップ（`.special-btn`、`unitKey` 修正済み） |
| NEW | `src/view/SecondaryOverlaysView.ts` | 193 | ローディング・ガイド・設定・クレジット/AI開示・WebGL2エラー |
| NEW | `src/view/gl/PostProcessShaders.ts` | 298 | `SS_COMPOSITE`（SSAO + Contact Shadows + SSR + ACES） |
| NEW | `src/view/gl/GbufferPassController.ts` | 215 | MRT FBO・`RGBA16F`/`RGBA8` 切替・`drawBuffers`・深度 `blit` |
| NEW | `src/view/gl/PointLightCollector.ts` | 83 | 暖色ポイントライト最大6灯の優先収集 |
| NEW | `src/view/gl/FortressRenderer.ts` | 275 | 要塞 `Stage 0〜5`（高架氷アーチ・双頭尖塔）・溶け水たまり |
| NEW | `src/view/gl/PayloadActorsRenderer.ts` | 213 | 無法4種3D工作造形・火炎コーン |
| NEW | `tests/baka_fortress.test.ts` | 229 | 新規5単体テスト（スタイル・戦略停止・必殺・創発相性・音ゲート） |
| MOD | `src/model/types.ts` | 613 | ドメイン型・`UserPrefs`・`GameUiState` 拡張 |
| MOD | `src/model/FrontlineAIController.ts` | 1186 | スタイル/5枠適用・`syncWallMassWithHpPf` フック |
| MOD | `src/repository/StageDataRepository.ts` | 253 | ステージ別敵スタイル・`snow_loader_prefs_v1` 永続化 |
| MOD | `src/viewmodel/GameViewModel.ts` | 984 | 戦略停止・配置ガード・必殺API・物質場・`SoundCue` 26種 |
| MOD | `src/view/SoundSynthesizer.ts` | 294 | 2系統バス+Compressor・新規9キュー・`setWorldPaused` |
| MOD | `src/view/HudView.ts` | 419 | スタイル3択・敵スタイル・`Stage`・`.tool-btn` 4個維持 |
| MOD | `src/view/InputController.ts` | 268 | `Tab`/`P`/`Esc` 戦略開閉・`Z〜B` 任意必殺・停止中抑止 |
| MOD | `src/view/FirstPersonWorldRenderer.ts` | 759 | `?visualStep=0..4` / `?ssr=0|1`、MRT 5パス、初回10F計測除外 |
| MOD | `src/view/gl/GlMaterials.ts` | 309 | `reflectivity`・リム光パラメータ（`WET > STANDARD > POWDER` 維持） |
| MOD | `src/view/gl/Mat4.ts` | 302 | 逆行列（`uInvProj` 復元用）追加 |
| MOD | `src/view/gl/PbrShaders.ts` | 566 | MRT/Forward 共通コア・RimLight・PointLight 6灯・リニア化 |
| MOD | `src/view/gl/WorldActorsRenderer.ts` | 431 | `elevation` 反映・`reflectivity` 出力 |
| MOD | `src/view/gl/WorldEnvironmentRenderer.ts` | 557 | `FortressRenderer` 委譲・氷/溶け水反映 |
| MOD | `src/main.ts` | 153 | WebGL2エラー捕捉・`?bench=1` 初期展示・`worldPaused` 同期 |
| MOD | `index.html` / `styles.css` | 241 / 1137 | 戦略画面・必殺ストリップ・サブオーバーレイ DOM/鋭角色面CSS |
| MOD | `DATA_FLOW.md` / `DEVELOPMENT_PLAN.md` / `README.md` | 50 / 34 / 29 | 正本ドキュメント同期（3ファイル分割構成反映済み） |

- **単一IIFEバンドラ互換確認**: `export { ... }` / `export default` / `export enum` / 循環 `import` ゼロ。`node --check dist/web/assets/index.js` 通過済み。
- **保護対象確認**: `git diff pre-baka-round -- docs/team/` は出力 **0行**（無改変）。

---

## 3. 自己点検の記録（検収必須4項目）

### (1) テストの実行結果
- `npm run typecheck` (`tsc --noEmit`): **PASS（終了コード 0）**
- `npm test` (`tests/baka_fortress.test.ts` + `tests/snow_loader.test.ts`): **PASS（13 / 13 pass, 0 fail, 208.03 ms）**
- `node --check dist/web/assets/index.js`: **PASS（終了コード 0）**
- `git diff pre-baka-round -- docs/team/`: **PASS（差分 0 行）**

### (2) ビルドの可否
- `npm run build` (`scripts/build-web.mjs`): **PASS**（`dist/web/` 生成完了）
- `npm run build:win`（`SnowLoader.exe`）: ⑦独立レビュー合格後の⑧工程で実行・起動確認予定。

### (3) 画面確認の結果
- 実機 **NVIDIA GeForce RTX 4060 / `1280×720`** にて最終コード状態から `capture-baka.mjs` をフル再実行し（`2027-01-02T14:55:44.172Z`）、`errors: []` / `failedUrls: []` を確認。
- 目視確認済みPNG: `v00_baseline.png`, `v01_lighting.png`, `v02_ss_shadows.png`, `v03_ssr_ice_water.png`, `v04_fortress_payloads.png`, `v04_ssr_off.png`, `stage_2_powder_blizzard.png`, `stage_3_wet_spring.png`, `play_01_title_styles.png`, `play_02_strategy_screen.png`, `play_03_excessive_fortress.png`, `play_05_credits_ai.png`。
  - 赤カラーコーン: 白ピンク飛び解消し朱赤＋白反射帯に改善。
  - 高架氷アーチ・双頭尖塔: `v04` / `stage_2` / `stage_3` とも霞まず濃い氷藍の質感で立体表示。
  - 氷壁・溶け水たまり SSR: `v03`（中央差分 `23.62%`）・`v04`（中央差分 `35.01%`）で `v04_ssr_off` と明瞭な鏡面反射差を目視確認。
  - 戦略画面: `1280×720` に縦スクロールバーなしで収まり、`timeBefore: 1.6s === timeAfter: 1.6s`（完全停止）、`slotButtons: 5`。
  - 必殺技ストリップ: `play_03` で `8% / 雪55`, `6% / 雪75`, `7% / 雪65`, `11% / 雪40` を表示（「停止中」凍結解消確認済み）。

### (4) チェック項目ごとの実施有無（`01-intake-plan.md` C1〜C15）

| ID | 項目 | 実施有無 | 根拠・状態 |
| :---: | :--- | :---: | :--- |
| C1 | `git pull` で `90eb355` 確認、`pre-baka-round` タグ付与 | **実施済** | `pre-baka-round` → `90eb355` 確認済み |
| C2 | 既存コアループ・数値・既存8単体テスト無破壊維持 | **実施済** | `tests/snow_loader.test.ts` 8/8 PASS（全13/13 PASS） |
| C3 | `docs/team/**` 無改変維持 | **実施済** | `git diff pre-baka-round -- docs/team/` 0行 |
| C4 | ①隙間洗い出し（不足成果物5観点）記録 | **実施済** | `01-intake-plan.md` §2〜§3 |
| C5 | ②画面構成表と仕様・創発物理・計測設計確定 | **実施済** | `02-game-design.md`, `02-screen-structure.md` |
| C6 | ③光源・SS影・SSR・過剰要塞・音設計確定 | **実施済** | `03-art-design.md`（L2同期済）, `03-sound-design.md` |
| C7 | ④要塞・配置・必殺・物質場・MRT/SSR構造確定 | **実施済** | `04-architecture.md`（3分割同期済）, `DATA_FLOW.md` |
| C8 | 自陣スタイル3択とステージ別敵スタイル変化 | **実施済** | `play_01_title_styles.png`, `baka_fortress.test.ts` #1 |
| C9 | 時間停止戦略画面・戦略画面内限定配置変更・分析表示 | **実施済** | `play_02_strategy_screen.png`, `strategyPauseCheck.frozen=true`, #2 |
| C10 | 必殺技4種の自律/任意両系統・雪コスト+CD制御 | **実施済** | `play_03_excessive_fortress.png`, `domAudit.playSpecialTexts`, #3 |
| C11 | 相性表なし空間演算による創発相性の定量実証 | **実施済** | `06-test-report.md` §2（火炎4.97x / 爆薬5.17x / 子犬26.28 vs 0.00） |
| C12 | `?visualStep=0..4` 1手法ずつ比較＆RTX 4060 60fps目標 | **実施済** | 全ステップ `59.99〜60.03 fps`, SSR中央差分 `23.62%` / `35.01%` |
| C13 | `typecheck`, `test`, `build`, `node --check`, `build:win` | **実施済** | 全5コマンド PASS、`SnowLoader.exe` (49.72 MB) 起動確認済み（`08-release-record.md`） |
| C14 | ⑦独立レビュー「合格」判定 | **実施済** | `07-review-result.md` にて **合格**（一発合格・差し戻しなし） |
| C15 | ⑧権利・AI開示チェック・Push/タグ、⑨実測クォータ台帳・報告・メール | **実施中** | ⑧権利・AI開示・`08-release-record.md` 完了。続けて Push/タグ・⑨報告/メールを実施 |
