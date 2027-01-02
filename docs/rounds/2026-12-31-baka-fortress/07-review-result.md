# ⑦ レビュー結果（馬鹿ゲー化：要塞×無法雪玉ラウンド）

- **審査日**: 2027-01-02（ラウンドディレクトリ: `2026-12-31-baka-fortress`）
- **担当**: ⑦ レビュー（`docs/team/role-7-review.md` 準拠・独立サブエージェント審査）
- **判定**: **合格**
- **引き継ぎ先**: ⑧ ビルド／配布（`dist/win-64/SnowLoader.exe` ビルド・起動確認・権利/AI開示チェック・タグ・Git Push）
- **レビュー側のソース／正本編集有無**: **なし**（作成ファイルは本 `07-review-result.md` のみ）

---

## 1. 判定サマリー

⑤実装の自己点検4項目（テスト・ビルド・画面確認・C1〜C15実施有無）の欠落ゼロ、`docs/team/**` 無改変、相性表ハードコードゼロ、単一IIFE互換違反ゼロ、独立再実行（`typecheck` / `npm test` 13/13 PASS / `node --check`）、②③④設計および `DATA_FLOW.md` との整合（L2含む）、`metrics.json` と `06-test-report.md` の完全一致（L1）、Node.js 行数実測と `05-implementation-log.md` の完全一致（L3）、ならびに実機 RTX 4060 / `1280×720` の全指定PNG目視確認（**氷壁・高架氷アーチ・溶け水たまりの SSR 実反射を確認**）がすべて基準を満たしたため、**合格** と判定する。

なお、不合格ゲートには該当しない軽微な改善候補（§4）および次ラウンド送り・未検証事項（§5）を記録し、⑧以降の工程および次ラウンド計画へ引き継ぐ。

---

## 2. 審査観点ごとの照合表

### 2.1 ⑤ 自己点検4項目（`05-implementation-log.md` §3）

| 項目 | 確認結果 | 判定 |
| :--- | :--- | :---: |
| **(1) テストの実行結果** | `npm run typecheck` PASS、`npm test`（13/13 pass, 0 fail, 208.03 ms）、`node --check dist/web/assets/index.js` PASS、`git diff pre-baka-round -- docs/team/` 0行を記載。独立再実行とも一致。 | **合格** |
| **(2) ビルドの可否** | `npm run build` PASS（`dist/web/` 生成完了）を記載。`npm run build:win` は⑦合格後の⑧工程で実施予定と明記（順序上正当）。 | **合格** |
| **(3) 画面確認の結果** | 実機 RTX 4060 / `1280×720`、`capturedAt: 2027-01-02T14:55:44.172Z`、`errors: []`、`failedUrls: []`、主要12枚の目視結果（赤コーン・高架氷アーチ・SSR・戦略画面・必殺ストリップ）を記載。 | **合格** |
| **(4) C1〜C15 実施有無** | C1〜C12 実施済、C13 Web 4種PASS（`build:win` は⑧次工程）、C14〜C15 次工程として15項目すべて明記。欠落ゼロ。 | **合格** |

### 2.2 差分審査・禁止事項・独立テスト再実行

| 観点 | 検証コマンド／対象 | 実測結果 | 判定 |
| :--- | :--- | :--- | :---: |
| **`docs/team/**` 無改変** | `git diff pre-baka-round -- docs/team/`（注釈付きタグ `cd9395d` → `90eb355`） | 出力 **0 行**（完全無改変） | **合格** |
| **スコープ外改変** | `git status --short` / `git diff --stat pre-baka-round` | 変更19ファイル・新規16項目（`src/**`, `tests/baka_fortress.test.ts`, `index.html`, `styles.css`, `DATA_FLOW.md`, `DEVELOPMENT_PLAN.md`, `README.md`, 本ラウンド文書・証跡）のみ。`docs/team/**` や無関係領域の混入なし。 | **合格** |
| **相性表ハードコード禁止** | `PayloadFieldEngine.ts`, `SpecialPayloadCatalog.ts`, `SpecialPayloadPhysics.ts`, `SpecialPayloadController.ts` 全行精読 | ペイロード種×素材種のテーブルや分岐ゼロ。熱流束・衝撃圧・摂食流量・冷熱パルスの連続物理量のみを空間物質場（`snowMass`, `iceMass`, `meltWaterMass`, `temperatureC`）へ投入し、$\epsilon, \kappa, \beta, H$ から創発。 | **合格** |
| **単一IIFEバンドラ互換** | `src/**/*.ts` 全走査（正規表現＋依存グラフ） | `export { ... }` / `export default` / `export enum` / `export *` / サイドエフェクト `import` すべて **0 件**。本ラウンド新規・変更モジュールによる循環 `import` **0 件**（`SceneMeshes.ts <-> CraftMeshes.ts` のみ `pre-baka-round` 以前からの既存構造・変更なし）。 | **合格** |
| **外部音声混入なし** | `SoundSynthesizer.ts` 走査 | `.mp3` / `.wav` / `.ogg` / `fetch(` / `data:audio` 検出ゼロ（Web Audio プロシージャル合成のみ）。 | **合格** |
| **独立再実行 (`typecheck` / `test` / `node --check`)** | ⑦環境で単独実行 | `npm run typecheck`: **EXIT 0**<br>`node --check dist/web/assets/index.js`: **EXIT 0**<br>`npm test`: **13 / 13 pass, 0 fail（279.6413 ms）**（既存8 + 新規5） | **合格** |
| **新規ファイル300行目安** | `FortressStyleCatalog.ts` (302), `PayloadFieldEngine.ts` (370), `SpecialPayloadController.ts` (315) 等 | 300行超過3本はいずれも単一責務で凝集度が高い（15枠カタログ定義、物質場連続物理+同期+Stage判定、必殺発動統括）。`SpecialPayload` 系はすでに3分割済み（133 / 273 / 315行）。妥当と判断。 | **合格** |

### 2.3 設計との一致（②③④・`DATA_FLOW.md`・L2対策）

| 正本 | 照合結果 | 判定 |
| :--- | :--- | :---: |
| **`02-game-design.md`** | 要塞スタイル3種（`BALANCED` / `AGGRESSIVE` / `FORTIFIED`）と配置5枠15件、ステージ別敵スタイル（`stage_1: BALANCED`, `stage_2: FORTIFIED`, `stage_3: AGGRESSIVE`）、`Stage 0〜5` ヒステリシス `0.25`、必殺4種スペック（爆薬 `55/14s`, 子犬 `65/16s`, 火炎 `75/18s`, 大氷 `40/11s`+`FROZEN_ICE` 必須）、自律猶予 `6.0s`・`autoFire` 初期ON・大氷玉諸刃 `-52`、`snow_loader_prefs_v1` 永続化・既存 `snow_loader_power_defense_high_scores_v1` 無改変がすべてコードと一致。 | **合格** |
| **`02-screen-structure.md`** | ローディング・タイトル編成・操作ガイド（初回+任意・`?bench=1`抑止）・設定・本編HUD（`.tool-btn` 4個維持 + `.special-btn` 分離）・戦略画面（時間停止・ポーズ統合・配置5枠・正本状態分析）・クレジット/ライセンス/AI開示・WebGL2エラーフォールバックが実装と一致。 | **合格** |
| **`03-art-design.md`（L2対策）** | `PbrShaders.ts` のポイントライト減衰係数 **`0.0018`**・リニア化、北天リム光減衰係数 **`0.45`**、`PostProcessShaders.ts` の空気遠視立ち上がり `smoothstep(260.0, 1180.0, viewDist)` / `120.0`、`FortressRenderer.ts` の氷藍 `[0.22..0.26, 0.58..0.66, 0.88]`・溶け水 `[0.18, 0.36, 0.56]` が同時更新・完全一致。体積光ステージ順 **`WET (0.15 / 3) > STANDARD (0.095 / 3) > POWDER (0.045 / 2)`** も `GlMaterials.ts`・`metrics.json` で厳密一致。 | **合格** |
| **`03-sound-design.md`** | 2系統バス（`sfxWorldGain` / `sfxUiGain`）+ `DynamicsCompressorNode`（`-12dB / knee 10 / ratio 6`）+ `masterGain`、全26キュー、`setWorldPaused` 40msランプ遮断、UI音4種ホワイトリスト、敵側 `volumeScale: 0.62` が一致。 | **合格** |
| **`04-architecture.md` / `DATA_FLOW.md`** | 責務境界・単方向データフロー・3ファイル分割（`SpecialPayloadCatalog.ts` / `SpecialPayloadPhysics.ts` / `SpecialPayloadController.ts`）・MRT 5パス構造（`GbufferPassController` / `PostProcessShaders` / `PointLightCollector` / `FortressRenderer` / `PayloadActorsRenderer`）が一致。 | **合格** |

### 2.4 性能予算・証跡一致（L1対策）

`docs/rounds/2026-12-31-baka-fortress/screenshots/metrics.json` と `06-test-report.md` を Node.js スクリプトで突合検証した。

| 項目 | 検証結果 | 判定 |
| :--- | :--- | :---: |
| **`capturedAt` / `renderer` / `resolution`** | `2027-01-02T14:55:44.172Z` / `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)` / `1280×720` が一致。 | **合格** |
| **全ステップ・ステージ・`playBench` 数値** | `v00`〜`v04`・`v03_ssr_off`・`v04_ssr_off`・`stage_2`・`stage_3`・`playBench` の全7指標（`samples`, `avgFps`, `avgFrameMs`, `p95FrameMs`, `avgRenderCpuMs`, `drawCalls`, `triangles`）で **不一致 0 件**。 | **合格** |
| **SSR 画素差分 (`ssrDiff`)** | `visualStep3`（全体 `18.74%` / 平均差 `7.16` / 中央 `23.62%` / 平均差 `9.97`）、`visualStep4`（全体 `23.82%` / 平均差 `8.52` / 中央 `35.01%` / 平均差 `13.35`）で **不一致 0 件**。 | **合格** |
| **フレームレート予算** | 全ステップ・全ステージで **`59.99〜60.03 fps`**（下限ゲート `30fps` に対し大幅余裕、`60fps` 目標達成）。`p95FrameMs` も `16.7〜17.1ms`。 | **合格** |
| **エラー・欠落URL・停止・DOM監査** | `errors: []`, `failedUrls: []`, `strategyPauseCheck`: `timeBefore="1.6s"`, `timeAfter="1.6s"`, `frozen: true`, `slotButtons: 5`, `domAudit`: `toolBtnCount=4`, `specialBtnCount=4`, `toolRadius="0px"`, `toolBorderWidth="0px"`, `stratRadius="0px"`, `stratBorderWidth="0px"`, `hasMinimapWord=false`, `hasTopdownWord=false`, `hasWebGL2=true`, `playSpecialTexts=["8% / 雪55","6% / 雪75","7% / 雪65","11% / 雪40"]`。 | **合格** |
| **`volumetricCheck`（L2）** | `WET (0.15 / 3) > STANDARD (0.095 / 3) > POWDER (0.045 / 2)` を実データ確認。 | **合格** |

### 2.5 行数一致確認（L3対策）

計測コマンド: `fs.readFileSync(f, 'utf8').split(/\r?\n/).length`（Node.js 実測）。

| 確認対象 | 照合結果 | 判定 |
| :--- | :--- | :---: |
| `05-implementation-log.md` §2 表（単一記載29ファイル＋まとめ記載5ファイル） | 全34ファイル実測し、**不一致 0 件**。<br>抜粋: `FortressStyleCatalog.ts`=`302`, `PayloadFieldEngine.ts`=`370`, `SpecialPayloadCatalog.ts`=`133`, `SpecialPayloadPhysics.ts`=`273`, `SpecialPayloadController.ts`=`315`, `FortressRenderer.ts`=`275`, `PostProcessShaders.ts`=`298`, `GbufferPassController.ts`=`215`, `StrategyOverlayView.ts`=`224`, `SpecialStripView.ts`=`83`, `SecondaryOverlaysView.ts`=`193`, `SoundSynthesizer.ts`=`294`。 | **合格** |

---

## 3. スクリーンショット直接目視確認結果

`read_file` にて指定10枚（`v00_baseline.png`, `v03_ssr_ice_water.png`, `v04_fortress_payloads.png`, `v04_ssr_off.png`, `play_01_title_styles.png`, `play_02_strategy_screen.png`, `play_03_excessive_fortress.png`, `stage_2_powder_blizzard.png`, `stage_3_wet_spring.png`, `play_05_credits_ai.png`）に加え、`v01_lighting.png`, `v02_ss_shadows.png`, `v03_ssr_off.png`, `play_04_unruly_payloads.png` の計14枚を直接確認した。

| 画像 | 目視確認ポイントと所見 | 判定 |
| :--- | :--- | :---: |
| `v00_baseline.png` / `v01` / `v02` | Baseline（Forward描画）から `v01`（光源設計）・`v02`（SSAO+Contact Shadows）への段階差分を確認。`v02` では段ボール積み底・木箱縁・足元の接地影が締まっている。 | **OK** |
| `v03_ssr_ice_water.png` ↔ `v03_ssr_off.png` | **溶け水たまりが非マットで SSR 実反射していることを明確に確認**。OFF は暗いフラットな青単色だが、ON では空・校舎・手前キャラクター・赤い帽子が波紋付きで鮮明に映り込み、氷壁側にも反射濃淡が出ている。 | **OK** |
| `v04_fortress_payloads.png` ↔ `v04_ssr_off.png` | **高架氷アーチ（視線高44クリアランス確保）・双頭氷晶尖塔・氷壁・溶け水たまりすべてで SSR の明確な差を確認**。OFF の平板な青水色に対し、ON では周囲の空色・校舎・赤ランタン・火炎ドローン周辺が映り込み、工作3D火炎ドローン（段ボール胴体＋赤タンク＋二重火炎コーン）も明瞭。 | **OK** |
| `play_01_title_styles.png` | 編成人数トグル、自陣要塞スタイル3択（均衡/攻撃/防御）、各ステージカードの敵要塞スタイル表示（均衡/防御/攻撃）、操作ガイド・設定・クレジット/AI開示リンクが鋭角・枠線なしの色面で整然と表示。 | **OK** |
| `play_02_strategy_screen.png` | `1280×720` に**縦スクロールバーなしで完全に収まっている**。左側に5枠配置ボード（4人版＝4名＋空き枠1枠）と必殺技自律ON/OFFトグル4行、右側に戦況分析表（雪/氷/水・温度・ε/β/H）、下段にポーズ統合ナビと「戦場へ戻る [Tab / Esc]」が明瞭。 | **OK** |
| `play_03_excessive_fortress.png` | 防御型高台（本丸天守砲座）上にタロウが立ち、自陣/敵陣の `S2`/`S0` と壁氷比率を表示。**必殺技ストリップが稼働中（`9% / 雪55`, `7% / 雪75`, `8% / 雪65`, `11% / 雪40`）で「停止中」凍結は解消済み**（※撮影フレームの1%進行により `metrics.json` 取得時点の `8/6/7/11%` より+1%進行しているが正常動作）。 | **OK** |
| `stage_2_powder_blizzard.png` | 5人版・厳寒吹雪の暗青空、`敵 S5` の高架氷アーチ＆双頭氷晶尖塔が霞まず明瞭。下部 `.special-btn` が5枠（`Z〜B`）、既存 `.tool-btn` が4個のまま正常分離。 | **OK** |
| `stage_3_wet_spring.png` | 5人版・春の晴天の明るい空と体積光シャフト、攻撃型の赤テープ付きカタパルト高台上に味方が配置され、敵 `S5` の過剰氷要塞が映えている。 | **OK** |
| `play_05_credits_ai.png` | タイトル・外部素材不使用（プロシージャル生成）・`.NET / WebView2` ライセンス・**AI利用開示**が明記され、「閉じる」導線も鋭角・枠線なしで視認性良好。 | **OK** |

---

## 4. 軽微観察事項（差し戻しなし・次ラウンド改善候補）

いずれも本ラウンドの合格ゲートを割らない軽微事項であり、修正は次ラウンド以降の任意改善とする。

1. **赤カラーコーンの彩度（見た目）**: `v00_baseline.png`（Forward）の鮮やかな朱赤と比較すると、`v03`〜`v04`・`stage_2`・`stage_3` の赤カラーコーンは白ピンク飛びこそ解消されているものの、寒色リム光・トーンマップ／空気遠視の重畳でやや淡いサーモンピンク寄りに見える。次ラウンドで赤画用紙／ポリ素材の彩度またはリム光寄与を微調整する余地がある。
2. **`play_05_credits_ai.png` の左列ラベル折り返し（UI）**: クレジット表の左列幅がやや狭く、「3D / テクスチャ / 音」が「チャ / 音」、「OSS ライセンス (exe版)」が「ス (exe版)」で途中改行されている。`white-space: nowrap` または列幅調整で見栄えが向上する。
3. **`GameViewModel` 操作メソッドの防御的ガード**: `tick()`, `assignUnitToSlot()`, `triggerUnitSpecial()` は確実に `strategyOpen` ガード済みで、UI 経由も `InputController.ts` で抑止されている。ただし `useFocusedTarget()`, `startPlayerThrowCharge()`, `scoopAt()`, `distributeToStorage()`, `rubStorage()`, `fanStorage()` 本体にも `if (this.strategyOpen) return false;` を置くとより堅牢になる。また `InputController.ts` の `Esc` で戦略画面を開く経路にも `pressedKeys.clear()` 等を揃えておくと一貫する。
4. **`TelemetryRingBuffer` のペイロード構造化**: `02-game-design.md` §8.1 の詳細8イベントスキーマに対し、現実装は簡易イベント名（`STYLE_SELECTED`, `PREFS_SAVED`, `STRATEGY_TOGGLED`, `SLOT_ASSIGNED`, `SPECIAL_FIRED`, `STAGE_CHANGED`）＋文字列ペイロードで記録。次ラウンドで KPI 集計を本格化する際に構造化オブジェクトへ拡張するとよい。
5. **ドキュメント間の軽微な画像ファイル名表記差**: `03-art-design.md` §6.1 の例示名（`v04_baka_fortress.png`, `play_02_strategy_pause.png` 等）と、実出力／`06-test-report.md` のファイル名（`v04_fortress_payloads.png`, `play_02_strategy_screen.png` 等）に命名表記差がある（証跡自体は揃っている）。
6. **既存モジュール間の循環参照（スコープ外）**: `src/view/gl/SceneMeshes.ts <-> CraftMeshes.ts` に `pre-baka-round` 以前から存在する循環 `import` がある（本ラウンド変更ゼロ、将来のリファクタ候補）。

---

## 5. 差し戻し理由／やらかし集追記候補

- **差し戻し理由**: **なし（合格）**
- **`docs/delegation/antigravity-lessons.md` 追記候補**: 本ラウンドは差し戻しなしのため新規追記は必須ではない。参考知見として、`SpecialStripView.ts` でユニット数のみで DOM 再構築判定を行い同人数遷移時に旧IDが残留していた不具合（⑤にて `unitKey` 比較へ修正済・再撮影済）は、他リストUI実装時にも汎用的に注意すべきパターンである。
- **未検証事項の引き継ぎ（⑧・⑨へ）**:
  - `npm run build:win`（`SnowLoader.exe` ビルド・起動確認）は⑧で実施予定。
  - タッチ操作・敵AI高度化／バランス最終形は本ラウンド対象外。
  - 物理マウスの Pointer Lock 長時間連続操作感・実スピーカーでの26種SE聴感・リザルト画面実ブラウザ遷移スクリーンショットは未検証のまま⑨報告書へ正直に明記すること。
