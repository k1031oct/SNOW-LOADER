# ④ 実装作業記録（一人称視点化ラウンド・R1/R2 差し戻し解消版）

- **日付**: 2026-12-30
- **担当**: ④ 実装（`docs/team/role-4-implementation.md`）
- **正本入力**: `01-intake-plan.md`, `01-role-instructions.md`, `02-game-design.md`, `03-art-design.md`, `06-review-result.md`（R1/R2 差し戻し指摘）, `DATA_FLOW.md`
- **基準コミット**: `83ac4f5`（`docs/team/` 無改変初回コミット）
- **注記**: 途中 `docs/team/TEAM.md` に入った 1 行の外部追記（クォータ測定定義の補足）は一切巻き戻さずそのまま保全している。

---

## 1. 実装変更ファイル一覧と責務（正確な改行ベース行数）

| ファイル | 区分 | 行数 | 変更内容・責務 |
| :--- | :---: | :---: | :--- |
| `DATA_FLOW.md` | 更新 | — | 先行更新。一人称視点アーキテクチャ（`FirstPersonController` / WebGL2 `gl/*` / 城壁 3 区画 HUD / `GameUiState.player` / `selectedTool` 4 ツール化）をツリー型テーブルで反映 |
| `DEVELOPMENT_PLAN.md` / `README.md` | 更新 | — | 計画・操作方法・モジュールツリーを一人称視点仕様へ更新 |
| `src/model/types.ts` | 更新 | 444 | `PlayerTool` に `AIM_THROW` 追加、`HandActionKind` / `FocusTarget` / `FirstPersonPlayerState` / `GraphicsFlags` 定義、`GameUiState.player` 追加 |
| `src/model/FirstPersonController.ts` | 新規 | 415 | WASD 歩行（Yaw 基準・自陣境界 `x:[56,944], y:[260,608]` クランプ）、Yaw/Pitch 回転（Pitch `[-1.15, 1.0]`）、3D 視線レイキャスト（個人保管木箱優先 → 雪セル 8×3・リーチ `195`）、`THROWER.ammoQueue → heldBall` 引き取り・キャンセル返却・チャージ投擲（`0.85s`、`0.48〜1.26×`） |
| `src/model/FrontlineAIController.ts` | 更新 | 1083 | 自陣後方（`y=350..608`）からのプレイヤー投擲弾が発射直後に消滅しないよう、範囲外消滅上限を `p.y > 350` → `p.y > 630` へ拡張（G-FP6。他仕様・確定数値は完全不変） |
| `src/viewmodel/GameViewModel.ts` | 更新 | 730 | `FirstPersonController` 統合、`setPlayerMove` / `rotatePlayer` / `setPointerLocked` / `useFocusedTarget` / `startPlayerThrowCharge` / `cancelPlayerThrowCharge` / `releasePlayerThrow` / `getAvailableAmmoCount` 追加、手元 `handAction` 連動、`SoundCue` に `CHARGE`/`THROW`/`NO_AMMO` 追加 |
| `src/view/gl/Mat4.ts` | 新規 | 196 | 列優先 4×4 行列演算・透視投影・`lookAt`・ワールド→スクリーン投影 |
| `src/view/gl/PbrShaders.ts` | 新規 | 357 | WebGL2 GLSL ES 3.00 シェーダー（AP・Cook-Torrance GGX PBR・スクリーン微分法線バンプ・半球光・疑似 SSS・ACES Filmic・体積光ライトシャフトコーン・スカイドーム） |
| `src/view/gl/ProceduralTextures.ts` | 新規 | 203 | 外部画像ゼロのプロシージャルアルベド＆法線マップ（雪・圧雪壁・氷・木・コンクリート・ウール布・凍土） |
| `src/view/gl/GlMaterials.ts` | 新規 | 237 | ステージ雪質別パレット＆ライティング値（R2 解消：`WET 0.15/3層 > STANDARD 0.095/3層 > POWDER 0.045/2層` を `03-art-design.md` §4.4 と完全一致化）、相別／水分状態別 PBR マテリアル変換 |
| `src/view/gl/SceneMeshes.ts` | 新規 | 179 | 基本 3D プリミティブ（直方体・球・円柱・円錐・ライトシャフト・スカイキューブ） |
| `src/view/gl/WorldEnvironmentRenderer.ts` | 新規 | 444 | 雪原・動的 8×3 積雪セル・遠景 3 階建て校舎＋時計塔＋板塀＋裸木・コの字自軍雪の城（パラペット高 20＋左右本丸櫓）・敵雪の城（5 連胸壁）・城壁 3 区画（損傷 3 段階×Lv.0〜3、物理幅 `210` と整合する視覚幅 `202`）・個人保管木箱 4 状態 |
| `src/view/gl/WorldActorsRenderer.ts` | 新規 | 325 | 近距離立体 3D クラスメイト（1:3.2 頭身・帽子/マフラー/冬コート/腕脚/役割別小道具・状態モーション）、飛翔雪玉・3D エフェクト、一人称手と腕の 3D ビューモデル（全 7 状態） |
| `src/view/FirstPersonWorldRenderer.ts` | 新規 | 396 | WebGL2 統括レンダラー、Uniform 束縛、スカイドーム・体積光・深度クリア L4 ビューモデル制御、`?ap=&pbr=&vol=&bench=` 切替、`window.__snowLoaderBench` 公開 |
| `src/view/FirstPersonOverlayRenderer.ts` | 新規 | 288 | 2D オーバーレイ Canvas（鋭角クロスヘア・チャージゲージ・視線先 1 行情報・ワールド投影ラベル・降雪演出） |
| `src/view/InputController.ts` | 更新 | 223 | Pointer Lock 試行＋非ロック時右ドラッグ/Q・E 回転、WASD/矢印移動、`1〜4`/ホイール切替、左クリック長押し作業、右クリック/`Space`/`F`/`[4]`左長押しチャージ投擲 |
| `src/view/SoundSynthesizer.ts` | 更新 | 148 | `CHARGE` / `THROW` / `NO_AMMO` 効果音追加 |
| `src/view/HudView.ts` | 更新 | 345 | 城壁 3 区画ステータス HUD（敵・自軍それぞれの左・中・右・Lv・開口表示＋城 HP）、同寸 4 ボックスボトムメニュー、ライト/ダーク/システム連動テーマ、操作ガイド再表示、黒板スレート＋花丸 SVG リザルト維持 |
| `src/main.ts` | 更新 | 98 | WebGL2 + オーバーレイ 2 層結線、`?bench=1` 固定カメラ比較モード、実フレーム間隔 `rawFrameMs` の計測受け渡し |
| `index.html` / `styles.css` | 更新 | — | インライン SVG favicon 追加（404 解消）、`DESIGN.md` 準拠（`border-radius: 0`・`border: none`・テーブル行区切りも `border-collapse: separate; border-spacing: 0 2px;` でボーダー完全排除・明度差色面） |
| `tests/snow_loader.test.ts` | 更新 | — | 既存 5 テストを維持し、新規一人称テスト 3 件を追加 |

※行数計測は `fs.readFileSync(f,'utf8').split(/\r?\n/).length`（Node.js 実測・M1 解消）。  
※`LogisticsCraftEngine.ts` / `FacilityPainter.ts` / 旧 2D `GameCanvasRenderer.ts` / `SnowScenery.ts` は他ファイル参照保護と G3 方針に従い削除せず保持（実行ループからは切り離し済み）。

---

## 2. 設計書との調整・⑥差し戻し解消記録

1. **開幕カメラ位置 `y=495`**: `03-art-design.md` ベンチマークカメラと整合する `y=495, eyeHeight=44, pitch=-0.06` を採用し、開幕 1 秒から保管木箱群・コの字自軍城越しの城壁 3 区画・敵城・時計塔を一望可能にした。
2. **城壁視覚幅 `202`**: 物理当たり判定幅 `WALL_SECTION_WIDTH = 210` との見た目ズレを防ぐため、視覚幅 `202`（区画隙間 `8`）に統一。
3. **⑥レビュー差し戻し R1 解消**: `gl/*` 分割・`styles.css` 最終修正・R2 修正後の現行 `dist/web/` に対して `capture-fp.mjs` をフル再実行し、`screenshots/metrics.json`（`capturedAt: "2026-12-30T12:47:22.193Z"`）および全比較／プレイ PNG を最新状態へ再生成して完全同期した。
4. **⑥レビュー差し戻し R2 解消**: `03-art-design.md` §4.4 正本と `src/view/gl/GlMaterials.ts` の体積光パラメータを、`WET`（晴天 `#fff6e0` / `0.15` / 3層）＞ `STANDARD`（薄曇り `#dce8f5` / `0.095` / 3層）＞ `POWDER`（厳寒曇天 `#a8c2e0` / `0.045` / 2層）へ完全一致させた。

---

## 3. 自己点検記録（必須 4 項目）

### 3.1 テスト実行結果
- `npm run typecheck` (`tsc --noEmit`): **PASS（終了コード `0`）**
- `npm test` (`tsc -p tsconfig.test.json && node --test dist-test/tests/*.test.js`): **PASS（`tests 8 / pass 8 / fail 0`、`162.30 ms`）**
- `node --check dist/web/assets/index.js`: **PASS（終了コード `0`、単一 IIFE 結合衝突なし）**

### 3.2 ビルド可否
- `npm run build` (`node scripts/build-web.mjs`): **PASS（終了コード `0`、`dist/web/` 生成完了）**
- 外部 npm 依存追加なし（標準 WebGL2 API のみ）。

### 3.3 画面確認結果（最新 `screenshots/metrics.json` `2026-12-30T12:47:22.193Z` 完全準拠）

検証環境：Headless Chrome (`1280×720`) / `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`（ソフトウェア GL）。直近 60 フレームの実 wall-clock rAF 間隔と CPU 描画時間を分離計測。

| ステップ | クエリ / 手法 | 画像 | `avgFps` | `avgFrameMs` | `p95FrameMs` | `cpuMs` | 直前比 FPS 差 | 採否・理由 |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Step 0** | `?bench=1&ap=0&pbr=0&vol=0`（Baseline） | `screenshots/01_baseline.png` | `7.11` | `140.56` | `150.1` | `0.61` | — | 基準 |
| **Step 1** | `?bench=1&ap=1&pbr=0&vol=0`（**+空気遠視**） | `screenshots/02_ap.png` | `7.16` | `139.72` | `150.1` | `0.60` | **`+0.70%`** | **Keep（採用）**：青灰色霞と彩度減衰で奥行き・スケール感が劇的に向上（計測誤差範囲で負荷増ゼロ） |
| **Step 2** | `?bench=1&ap=1&pbr=1&vol=0`（**+PBR**） | `screenshots/03_pbr.png` | `6.65` | `150.28` | `166.7` | `0.82` | **`-7.12%`** | **Keep（採用）**：10% 予算内。氷壁・木目・圧雪ブロック・布織目が ACES Filmic と共に質感分離 |
| **Step 3** | `?bench=1&ap=1&pbr=1&vol=1`（**+体積光**） | `screenshots/04_vol.png` | `6.16` | `162.22` | `183.3` | `0.63` | **`-7.37%`** | **Keep（デフォルト採用）**：10% 予算内。時計塔左右の斜め光束が明瞭かつ白飛びなし（`WET > STANDARD > POWDER` 整合済み） |

- **他ステージ代表確認（AP+PBR）**:
  - `stage_2_powder_blizzard`: `6.15 fps` (`162.69 ms`, CPU `1.18 ms`) — `screenshots/stage_stage_2_powder_blizzard.png`
  - `stage_3_wet_spring`: `6.00 fps` (`166.69 ms`, CPU `0.72 ms`) — `screenshots/stage_stage_3_wet_spring.png`
- **実プレイ最終計測**: `flags: {atmosphericPerspective:true, pbr:true, volumetricLighting:true}`, `avgFps: 5.75`, `avgFrameMs: 173.89`, `avgRenderCpuMs: 1.63`, `errors: []`, `failedUrls: []`。
- **対象外・見送り手法**: Planar Reflections（Hero 水面なしのため対象外）、Cinematic Depth of Field（同時視認性阻害・酔い・高負荷の 3 点から見送り）。

### 3.4 指示のチェック項目（`01-intake-plan.md` C1〜C12）ごとの実施有無

| ID | チェック項目 | 実施 | 備考 |
| :---: | :--- | :---: | :--- |
| C1 | `docs/team/` を無改変のまま最初のコミットに含めた | 実施済 | コミット `83ac4f5` |
| C2 | 現行仕組み（城壁 3 区画・4〜5 人役割・一本化・温度管理・氷玉諸刃・敵簡易 AI）維持 | 実施済 | 既存単体テスト 5 件すべて pass |
| C3 | 一人称視点への完全置換（見下ろし切替なし・ミニマップなし） | 実施済 | `hasMinimapWord:false`, `hasTopdownToggleWord:false` |
| C4 | マウス視点・移動キー歩行・狙って投げる（チャージ強弱）動作 | 実施済 | 単体テスト 6・8 pass＋実プレイ確認 |
| C5 | 雪かき・配布・こする・扇ぐ・チャージ等の手元作業が手と腕として視界に入る | 実施済 | `play_02`〜`play_04` / `play_final_fan` / `play_final_scoop` |
| C6 | 城壁 3 区画の状態表示 HUD で全体把握を代替（`DESIGN.md` 準拠） | 実施済 | `toolRadius:"0px"`, `toolBorderWidth:"0px"`, ボーダー完全排除 |
| C7 | ブラウザ版も一人称に揃え、タッチ操作は次ラウンドへ切り出し | 実施済 | `01-intake-plan.md` G-FP4、`guide-note` 明記 |
| C8 | 敵 AI 高度化・数値バランス調整を含めず、テストは既存破綻確認＋一人称動作に限定 | 実施済 | 確定数値不変 |
| C9 | 自分の手と腕・近距離他キャラの 3D 作り込み（外部全身モデル不要） | 実施済 | 1:3.2 頭身・帽子/マフラー/コート/小道具 |
| C10 | 空気遠視・PBR を 1 項目ずつ比較撮影＆FPS 計測（体積光採否・DOF 見送り） | 実施済 | `01`〜`04` PNG＋最新 `metrics.json` 記録 |
| C11 | `DATA_FLOW.md` がツリー型テーブルでコードと 1 対 1 一致 | 実施済 | 分割後 `gl/*` 名まで反映済み |
| C12 | 自己点検 4 項目と測定値記録、報告書コミット＆メール二重報告 | ⑦で実施 | ⑥再レビュー合格後に⑦で実行 |
