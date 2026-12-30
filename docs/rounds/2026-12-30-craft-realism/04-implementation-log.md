# ④ 実装作業記録（工作素材写実化＋最適化ラウンド）

- **日付**: 2026-12-30
- **担当**: ④ 実装（`docs/team/role-4-implementation.md`）
- **開始前保全タグ**: `pre-craft-realism-4f5b74b`（`4f5b74b`）
- **正本入力**: `01-intake-plan.md`, `01-role-instructions.md`, `02-game-design.md`, `03-art-design.md`, `DATA_FLOW.md`, `docs/delegation/antigravity-lessons.md`

---

## 1. 変更・新規ファイル一覧と責務（Node.js 改行ベース実測行数）

| ファイル | 区分 | 行数 | 変更内容・責務 |
| :--- | :---: | :---: | :--- |
| `DATA_FLOW.md` / `DEVELOPMENT_PLAN.md` / `README.md` | 更新 | — | 3D工作素材描画パイプライン・最適化・新規 `gl/*` モジュールを反映 |
| `docs/delegation/antigravity-lessons.md` | 新規 | 15 | 前回レビュー教訓 L1〜L3 を記録 |
| `src/view/gl/Mat4.ts` | 更新 | 255 | `orthoMat4`（太陽正射影）、`extractFrustumPlanesMat4` / `isSphereInFrustumMat4`（視錐台カリング）を追加 |
| `src/view/gl/PbrShaders.ts` | 更新 | 489 | `albedoTex.a` Cavity AO、`normalTex.b` 局所 Roughness、Charlie 近似 `uSheen`、連続雪面 4 状態ブレンド、1024px 5-tap PCF シャドウ、3 オクターブ冬空散乱、接地 AO デカールシェーダ |
| `src/view/gl/CraftTextureRecipes.ts` | 新規 | 262 | 12 素材（新雪・圧雪・溶け雪・圧雪城壁・氷・杉木板・段ボール・布ガムテープ・画用紙・竹・ポリ・毛糸ニット・メルトンウール・塗装剥がれスチール）＋コンクリート・凍土の RGBA 2 枚パック生成レシピ |
| `src/view/gl/ProceduralTextures.ts` | 更新 | 148 | 16 種テクスチャペア生成＋`EXT_texture_filter_anisotropic`（最大 8x）適用 |
| `src/view/gl/GlMaterials.ts` | 更新 | 283 | `sheen`/`sheenTint`/`cavityStrength` 追加、12 素材 PBR 正本値適用（体積光 `WET 0.15/3 > STANDARD 0.095/3 > POWDER 0.045/2` 厳守） |
| `src/view/gl/CraftMeshes.ts` | 新規 | 351 | 小判型 16 角形うちわ・曲げ皿スコップ・中空ポリバケツ・カラーコーン・握り凹凸雪玉・接地デカール板・`StaticBatchBuilderCm` |
| `src/view/gl/SceneMeshes.ts` | 更新 | 183 | `CraftMeshLibrary` 統合 |
| `src/view/gl/SnowFieldMesh.ts` | 新規 | 218 | `33×13` 連続ハイトフィールド雪面＋外周スカート＋踏み固め動線＋ダーティ更新間引き（1 ドローコール） |
| `src/view/gl/CraftPropsRenderer.ts` | 新規 | 228 | 段ボール＆布ガムテープ・青いポリバケツ・木の看板・赤いカラーコーン（白反射帯）・接地 AO デカール |
| `src/view/gl/WorldEnvironmentRenderer.ts` | 更新 | 531 | 静的背景 9 ドローコールバッチ統合（`StaticSceneryBatchesWe`）、連続雪面呼び出し、城壁損傷 3 段ブロック＋つらら、木箱当て木/テープ/紙ラベル＋M9 過発光抑制（`emissive 0.05`） |
| `src/view/gl/WorldActorsRenderer.ts` | 更新 | 424 | クラスメイト衣装（リブ毛糸帽・フリンジマフラー・トグルボタン・ゴム長靴・顔スタイライズ維持）、2 段階 LOD・視錐台カリング、手元毛糸手袋・ウール袖・スコップ・放射竹骨和紙小判型うちわ |
| `src/view/FirstPersonWorldRenderer.ts` | 更新 | 637 | `?craftStep=0..5` 段階制御、1024px シャドウマップ FBO パス、動的 DPR 調整（51fps 未満で段階低下・60fps 安定で `1.0` 復帰）、`drawCalls`/`triangles`/`resolutionScale` 計測公開 |

- **保護対象ファイル（`src/model/`, `src/repository/`, `src/viewmodel/`, `HudView.ts`, `InputController.ts`, `styles.css`, `index.html`, `docs/team/`）**: `git diff 4f5b74b` **0 行**。

---

## 2. 視覚検証中に発見・解消した改善点

1. **袖口リブの白ドット抑制**: 暗いネイビー袖口に高 `sheen`＋強 `knit` 法線が乗って白い点々に光っていたため、`wool`＋落ち着いた `sheen: 0.22` へ調整。
2. **スコップ皿先の接地・厚み改善**: 刃を薄くし、柄先端に自然に繋がる角度・位置へ修正。
3. **自軍城パラペットの縦縞解消**: 横長パラペットの UV 引き伸ばしを `packedSnow`＋`uvScale: 12.0` で解消。
4. **学校備品の固定カメラ視認性**: カラーコーン・ポリバケツ・木の看板・段ボールを校庭補給・城壁脇の自然な視界内にも配置。
5. **うちわ竹骨の扇状配置と動的解像度復帰条件**: 竹骨 5 本を扇形に広げ、60fps VSync 環境でも `resolutionScale` が `1.0` へ正しく復帰するようヒステリシス閾値を修正（`avgMs <= 17.0` で復帰）。

---

## 3. 自己点検記録（必須 4 項目）

### 3.1 テスト実行結果
- `npm run typecheck`: **PASS（終了コード `0`）**
- `npm test`: **PASS（`tests 8 / pass 8 / fail 0`、`152.79 ms`）**
- `node --check dist/web/assets/index.js`: **PASS（終了コード `0`）**
- `git diff 4f5b74b -- src/model/ src/repository/ src/viewmodel/ src/view/HudView.ts src/view/InputController.ts styles.css index.html docs/team/`: **空（0 行差分）**

### 3.2 ビルド可否
- `npm run build` (`scripts/build-web.mjs`): **PASS（終了コード `0`、`dist/web/` 生成完了、外部 CC0/npm 依存ゼロ）**

### 3.3 画面確認結果（最新 `screenshots/metrics.json` `2026-12-30T15:31:32.816Z` 完全準拠）

計測環境：Windows 実機 **NVIDIA GeForce RTX 4060**（`ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)`）、`1280×720`、直近 60 フレーム実測。

| Step | ID / ファイル | `avgFps` | `avgFrameMs` | `p95FrameMs` | `cpuMs` | `drawCalls` | `triangles` | 採否・確認内容 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **Step 0** | `00_baseline.png` | `60.00` | `16.67` | `16.8` | `2.98` | `333` | `18192` | 基準 |
| **Step 1** | `01_snow_pbr.png` | `59.99` | `16.67` | `16.8` | `1.27` | `312` | `18696` | **Keep**：連続雪面＋圧雪/溶け雪PBR＋損傷ブロック城壁 |
| **Step 2** | `02_viewmodel_tools.png` | `60.00` | `16.67` | `16.8` | `1.16` | `312` | `18732` | **Keep**：毛糸手袋＋ウール袖＋塗装剥がれスコップ（直線連結）＋小判型竹骨うちわ |
| **Step 3** | `03_craft_props.png` | `60.00` | `16.67` | `16.8` | `1.32` | `408` | `21694` | **Keep**：杉木箱（横3段木目・当て木・テープ・紙ラベル）＋M9過発光抑制＋学校備品（段ボール・ポリバケツ・木の看板・カラーコーン）＋衣装 |
| **Step 4** | `04_sky_shadow.png` | `60.00` | `16.67` | `16.8` | `2.39` | `562` | `21356` | **Keep**：冬空3オクターブ散乱＋1024px 5-tap PCF影（`cullFace(BACK)`修正済み）＋接地AO |
| **Step 5** | `05_optimized.png` | **`60.01`** | **`16.67`** | `16.8` | **`1.26`** | **`362`** | **`17446`** | **Keep（採用）**：静的バッチ＋カリング＋LOD＋ダーティ間引き＋動的DPR。Step 4比で `drawCalls` **-35.6%**・`cpuMs` **-47.3%** 削減し **60fps 目標達成** |

- 3 ステージ代表（`craftStep=5`）：`stage_2_powder_blizzard` **`60.00 fps`** (`cpuMs 1.06`, `drawCalls 428`) ／ `stage_3_wet_spring` **`59.99 fps`** (`cpuMs 1.26`, `drawCalls 429`)。
- 実プレイ（`craftStep=5`）：**`59.99 fps`** (`avgFrameMs 16.67`, `cpuMs 5.36`, `drawCalls 352`, `resolutionScale 1.0`, `errors: []`, `failedUrls: []`)。

### 3.4 指示のチェック項目（C1〜C12）実施有無

| ID | チェック項目 | 実施 | 備考 |
| :---: | :--- | :---: | :--- |
| C1 | 開始前保全タグ `pre-craft-realism-4f5b74b` 付与 | 実施済 | `4f5b74b` へ注釈付きタグ作成 |
| C2 | ゲーム仕組み・数値（`model`/`repository`/`viewmodel`）無改変 | 実施済 | `git diff 4f5b74b` 空確認 |
| C3 | `docs/team/` 無改変維持 | 実施済 | `git diff 4f5b74b` 空確認 |
| C4 | 雪の質感・連続ハイトフィールド実装と比較検証 | 実施済 | Step 1 で確認 |
| C5 | 手元の作業と道具の素材質感実装と比較検証 | 実施済 | Step 2＋`play_02`〜`04` |
| C6 | 小物・衣装・備品の工作素材質感実装と比較検証 | 実施済 | Step 3 で確認 |
| C7 | 空と光（冬空散乱・ソフトシャドウ・接地AO）・顔スタイライズ維持 | 実施済 | Step 4 で確認 |
| C8 | 描画最適化実装・実機 60fps 目標（30fps未満却下）達成 | 実施済 | Step 5 で `60.01 fps` 達成 |
| C9 | 1手法ずつ固定カメラ比較＆FPS計測を `metrics.json` に記録 | 実施済 | `00`〜`05` 全記録 |
| C10 | `DATA_FLOW.md` 一致・全ビルド＆テスト通過 | 実施済 | 終了コード 0 |
| C11 | ⑥独立レビュー合格判定 | ⑥で実施 | — |
| C12 | 自己点検 4 項目・測定値記録・二重報告 | ⑦で実施 | — |
