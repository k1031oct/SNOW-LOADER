# ④ 実装作業記録（一人称視点化ラウンド）

- **日付**: 2026-12-30
- **担当**: ④ 実装（`docs/team/role-4-implementation.md`）
- **正本入力**: `01-intake-plan.md`, `01-role-instructions.md`, `02-game-design.md`, `03-art-design.md`, `DATA_FLOW.md`
- **基準コミット**: `83ac4f5`（`docs/team/` 無改変初回コミット）
- **注記**: 途中 `docs/team/TEAM.md` に入った 1 行の外部追記（クォータ測定定義の補足）は一切巻き戻さずそのまま保全している。

---

## 1. 実装変更ファイル一覧と責務

| ファイル | 区分 | 行数 | 変更内容・責務 |
| :--- | :---: | :---: | :--- |
| `DATA_FLOW.md` | 更新 | — | 先行更新。一人称視点アーキテクチャ（`FirstPersonController` / WebGL2 `gl/*` / 城壁 3 区画 HUD / `GameUiState.player` / `selectedTool` 4 ツール化）をツリー型テーブルで反映 |
| `DEVELOPMENT_PLAN.md` / `README.md` | 更新 | — | 計画・操作方法・モジュールツリーを一人称視点仕様へ更新 |
| `src/model/types.ts` | 更新 | 442 | `PlayerTool` に `AIM_THROW` 追加、`HandActionKind` / `FocusTarget` / `FirstPersonPlayerState` / `GraphicsFlags` 定義、`GameUiState.player` 追加 |
| `src/model/FirstPersonController.ts` | 新規 | 403 | WASD 歩行（Yaw 基準・自陣境界 `x:[56,944], y:[260,608]` クランプ）、Yaw/Pitch 回転（Pitch `[-1.15, 1.0]`）、3D 視線レイキャスト（個人保管木箱優先 → 雪セル 8×3・リーチ `195`）、`THROWER.ammoQueue → heldBall` 引き取り・キャンセル返却・チャージ投擲（`0.85s`、`0.48〜1.26×`） |
| `src/model/FrontlineAIController.ts` | 更新 | 1056 | 自陣後方（`y=350..608`）からのプレイヤー投擲弾が発射直後に消滅しないよう、範囲外消滅上限を `p.y > 350` → `p.y > 630` へ拡張（G-FP6。他仕様・確定数値は完全不変） |
| `src/viewmodel/GameViewModel.ts` | 更新 | 720 | `FirstPersonController` 統合、`setPlayerMove` / `rotatePlayer` / `setPointerLocked` / `useFocusedTarget` / `startPlayerThrowCharge` / `cancelPlayerThrowCharge` / `releasePlayerThrow` / `getAvailableAmmoCount` 追加、手元 `handAction` 連動、`SoundCue` に `CHARGE`/`THROW`/`NO_AMMO` 追加 |
| `src/view/gl/Mat4.ts` | 新規 | 193 | 列優先 4×4 行列演算・透視投影・`lookAt`・ワールド→スクリーン投影 |
| `src/view/gl/PbrShaders.ts` | 新規 | 343 | WebGL2 GLSL ES 3.00 シェーダー（AP・Cook-Torrance GGX PBR・スクリーン微分法線バンプ・半球光・疑似 SSS・ACES Filmic・体積光ライトシャフトコーン・スカイドーム） |
| `src/view/gl/ProceduralTextures.ts` | 新規 | 198 | 外部画像ゼロのプロシージャルアルベド＆法線マップ（雪・圧雪壁・氷・木・コンクリート・ウール布・凍土） |
| `src/view/gl/GlMaterials.ts` | 新規 | 236 | ステージ雪質別パレット＆ライティング値、相別／水分状態別 PBR マテリアル変換（`03-art-design.md` §4.3 準拠） |
| `src/view/gl/SceneMeshes.ts` | 新規 | 176 | 基本 3D プリミティブ（直方体・球・円柱・円錐・ライトシャフト・スカイキューブ） |
| `src/view/gl/WorldEnvironmentRenderer.ts` | 新規 | 434 | 雪原・動的 8×3 積雪セル・遠景 3 階建て校舎＋時計塔＋板塀＋裸木・コの字自軍雪の城（パラペット高 20＋左右本丸櫓）・敵雪の城（5 連胸壁）・城壁 3 区画（損傷 3 段階×Lv.0〜3、物理幅 `210` と整合する視覚幅 `202`）・個人保管木箱 4 状態 |
| `src/view/gl/WorldActorsRenderer.ts` | 新規 | 320 | 近距離立体 3D クラスメイト（1:3.2 頭身・帽子/マフラー/冬コート/腕脚/役割別小道具・状態モーション）、飛翔雪玉・3D エフェクト、一人称手と腕の 3D ビューモデル（全 7 状態） |
| `src/view/FirstPersonWorldRenderer.ts` | 新規 | 391 | WebGL2 統括レンダラー、Uniform 束縛、スカイドーム・体積光・深度クリア L4 ビューモデル制御、`?ap=&pbr=&vol=&bench=` 切替、`window.__snowLoaderBench`（直近 60 フレーム実 wall-clock FPS + CPU 描画時間）公開 |
| `src/view/FirstPersonOverlayRenderer.ts` | 新規 | 277 | 2D オーバーレイ Canvas（鋭角クロスヘア・チャージゲージ・視線先 1 行情報・ワールド投影ラベル・降雪演出） |
| `src/view/InputController.ts` | 更新 | 217 | Pointer Lock 試行＋非ロック時右ドラッグ/Q・E 回転、WASD/矢印移動、`1〜4`/ホイール切替、左クリック長押し作業、右クリック/`Space`/`F`/`[4]`左長押しチャージ投擲 |
| `src/view/SoundSynthesizer.ts` | 更新 | 146 | `CHARGE` / `THROW` / `NO_AMMO` 効果音追加 |
| `src/view/HudView.ts` | 更新 | 340 | 城壁 3 区画ステータス HUD（敵・自軍それぞれの左・中・右・Lv・開口表示＋城 HP）、同寸 4 ボックスボトムメニュー、ライト/ダーク/システム連動テーマ、操作ガイド再表示、黒板スレート＋花丸 SVG リザルト維持（ミニマップなし・見下ろし切替なし） |
| `src/main.ts` | 更新 | 92 | WebGL2 + オーバーレイ 2 層結線、`?bench=1` 固定カメラ比較モード、実フレーム間隔 `rawFrameMs` の計測受け渡し |
| `index.html` / `styles.css` | 更新 | — | インライン SVG favicon 追加（404 解消）、`DESIGN.md` 準拠（`border-radius: 0`・`border: none`・テーブル行区切りも `border-collapse: separate; border-spacing: 0 2px;` でボーダー完全排除・明度差色面） |
| `tests/snow_loader.test.ts` | 更新 | — | 既存 5 テストを維持し、新規一人称テスト 3 件（歩行＆視点クランプ、視線レイ採取→配布→融解→氷結、チャージ投擲の一本化遵守・強弱速度差・氷玉諸刃）を追加 |

※`LogisticsCraftEngine.ts` / `FacilityPainter.ts` / 旧 2D `GameCanvasRenderer.ts` / `SnowScenery.ts` は他ファイル参照保護と G3 方針に従い削除せず保持（実行ループからは切り離し済み）。

---

## 2. 設計書との軽微調整・判断記録（特例なし）

1. **開幕カメラ位置 `y=495`（`FirstPersonController.ts`）**: `01-intake-plan.md` 初期案の `y=344` ではなく、`03-art-design.md` ベンチマークカメラと整合する `y=495, eyeHeight=44, pitch=-0.06` を採用し、開幕 1 秒から手前の個人保管木箱群・コの字自軍城越しの城壁 3 区画・敵城・時計塔を一望できる構成に統一した。
2. **城壁視覚幅 `202`（`WorldEnvironmentRenderer.ts`）**: 物理当たり判定幅 `WALL_SECTION_WIDTH = 210`（`FrontlineAIController.ts` 正本）との見た目ズレを防ぐため、視覚幅 `202`（区画隙間 `8`）に統一した（`03-art-design.md` 例示 `146` より物理整合性を優先）。
3. **モジュール分割リファクタリング**: 初回実装で `FirstPersonWorldRenderer.ts` が `1568` 行になったため、描画結果・ロジックを一切変えずに `GlMaterials.ts` / `WorldEnvironmentRenderer.ts` / `WorldActorsRenderer.ts` / `FirstPersonWorldRenderer.ts`（`236〜434` 行）へ分割し、`role-4-implementation.md` の分割目安に準拠した。

---

## 3. 自己点検記録（必須 4 項目）

### 3.1 テスト実行結果
- `npm run typecheck` (`tsc --noEmit`): **PASS（終了コード `0`）**
- `npm test` (`tsc -p tsconfig.test.json && node --test dist-test/tests/*.test.js`): **PASS（`tests 8 / pass 8 / fail 0`、`161.45 ms`）**
- `node --check dist/web/assets/index.js`: **PASS（終了コード `0`、単一 IIFE 結合衝突なし）**

### 3.2 ビルド可否
- `npm run build` (`node scripts/build-web.mjs`): **PASS（終了コード `0`、`dist/web/` 生成完了）**
- 外部 npm 依存追加なし（標準 WebGL2 API のみ）。

### 3.3 画面確認結果（描画手法 1 項目ずつの固定カメラ比較＆実測 FPS）

検証環境：Headless Chrome (`1280×720`) / `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`（ソフトウェア GL）。直近 60 フレームの実 wall-clock rAF 間隔と CPU 描画時間を分離計測（`screenshots/metrics.json`）。

| ステップ | クエリ / 手法 | 画像 | `avgFps` | `avgFrameMs` | `p95FrameMs` | `cpuMs` | 直前比 FPS 差 | 採否・理由 |
| :---: | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Step 0** | `?bench=1&ap=0&pbr=0&vol=0`（Baseline） | `screenshots/01_baseline.png` | `7.78` | `128.61` | `150.0` | `0.57` | — | 基準 |
| **Step 1** | `?bench=1&ap=1&pbr=0&vol=0`（**+空気遠視**） | `screenshots/02_ap.png` | `7.78` | `128.61` | `133.4` | `0.58` | **`±0.00%`** | **Keep（採用）**：遠景校舎の青灰色霞と彩度減衰で奥行き・スケール感が劇的に向上し、コスト増ゼロ |
| **Step 2** | `?bench=1&ap=1&pbr=1&vol=0`（**+PBR**） | `screenshots/03_pbr.png` | `7.14` | `140.00` | `150.0` | `0.58` | **`-8.23%`** | **Keep（採用）**：10% 予算内。氷壁 Lv.3 の艶・木目・圧雪ブロック・布織目が ACES Filmic と共に質感分離 |
| **Step 3** | `?bench=1&ap=1&pbr=1&vol=1`（**+体積光**） | `screenshots/04_vol.png` | `6.96` | `143.61` | `150.0` | `0.59` | **`-2.52%`** | **Keep（デフォルト採用）**：10% 予算内。時計塔左右への斜め光束が明瞭で白飛びなし。デフォルト `vol=true` へ反映 |

- **他ステージ代表確認（AP+PBR）**:
  - `stage_2_powder_blizzard`: `6.77 fps` (`147.70 ms`) — `screenshots/stage_stage_2_powder_blizzard.png`（暗寒色・濃霞確認）
  - `stage_3_wet_spring`: `6.74 fps` (`148.36 ms`) — `screenshots/stage_stage_3_wet_spring.png`（晴天暖白・青空確認）
- **対象外・見送り手法**:
  - Planar Reflections（平面反射）：常設の Hero 水面・鏡面床がないため対象外。
  - Cinematic Depth of Field（被写界深度）：①一人称での近距離手元作業と遠方城壁 3 区画の同時視認性阻害、②歩行・旋回に伴う酔い誘発、③高ポストプロセス負荷の 3 点から見送り。

#### 視覚検証で発見・修正した不具合（内部手直し 1 ラウンド分）
1. **手元ビューモデルの袖・リブ・手袋の分離**: 回転基準の平行移動ずれを修正し、手首→肩へ結ぶ `drawArmChain` に置換。
2. **遠景時計塔文字盤の埋没**: 文字盤を `schoolZ+74` → `schoolZ+76` へ出し、長針・短針（`schoolZ+79.5`）を追加。
3. **FPS 計測の `dt` 50ms クランプ**: クランプ前の `rawFrameMs` と `renderCpuMs` を分離計測するよう修正。
4. **体積光の視認性**: `STANDARD` の `shaftOpacity` を `0.048` → `0.14`・3 層に調整し、比較画像で明瞭かつ白飛びしない範囲へ設定。
5. **ベンチ時の通知・大パーティクル干渉**: `bench=1` 時は一時通知・エフェクトをクリアし、作業球サイズも縮小。
6. **うちわの藍フチ枠ズレ**: 白面と同一中心・厚み薄めで外周 2mm を見せる形状に修正（`play_final_fan.png` で確認済み）。
7. **`/favicon.ico` 404 コンソールエラー**: インライン SVG favicon を `index.html` に追加し、最終検証で `ERRORS: 0` / `FAILED_URLS: []` を確認。
8. **操作ガイドへの `Esc` 解除明記**: Pointer Lock 解除手順をガイド表に追記。

### 3.4 指示のチェック項目（`01-intake-plan.md` C1〜C12）ごとの実施有無

| ID | チェック項目 | 実施 | 備考 |
| :---: | :--- | :---: | :--- |
| C1 | `docs/team/` を無改変のまま最初のコミットに含めた | 実施済 | コミット `83ac4f5` |
| C2 | 現行仕組み（城壁 3 区画・4〜5 人役割・一本化・温度管理・氷玉諸刃・敵簡易 AI）維持 | 実施済 | 既存単体テスト 5 件すべて pass |
| C3 | 一人称視点への完全置換（見下ろし切替なし・ミニマップなし） | 実施済 | DOM 監査 `hasMinimap:false`, `hasTopdown:false` |
| C4 | マウス視点・移動キー歩行・狙って投げる（チャージ強弱）動作 | 実施済 | 単体テスト 6・8 pass＋実プレイ確認 |
| C5 | 雪かき・配布・こする・扇ぐ・チャージ等の手元作業が手と腕として視界に入る | 実施済 | `play_02`〜`play_04` / `play_final_fan` / `play_final_scoop` |
| C6 | 城壁 3 区画の状態表示 HUD で全体把握を代替（`DESIGN.md` 準拠） | 実施済 | `toolRadius:0px`, `border:none`, ボーダー完全排除 |
| C7 | ブラウザ版も一人称に揃え、タッチ操作は次ラウンドへ切り出し | 実施済 | `01-intake-plan.md` G-FP4、`guide-note` 明記 |
| C8 | 敵 AI 高度化・数値バランス調整を含めず、テストは既存破綻確認＋一人称動作に限定 | 実施済 | 確定数値不変 |
| C9 | 自分の手と腕・近距離他キャラの 3D 作り込み（外部全身モデル不要） | 実施済 | 1:3.2 頭身・帽子/マフラー/コート/小道具 |
| C10 | 空気遠視・PBR を 1 項目ずつ比較撮影＆FPS 計測（体積光採否・DOF 見送り） | 実施済 | `01`〜`04` PNG＋実測 FPS 記録 |
| C11 | `DATA_FLOW.md` がツリー型テーブルでコードと 1 対 1 一致 | 実施済 | 分割後 `gl/*` 名まで反映済み |
| C12 | 自己点検 4 項目と測定値記録、報告書コミット＆メール二重報告 | ⑦で実施 | ⑥レビュー通過後に⑦で実行 |
