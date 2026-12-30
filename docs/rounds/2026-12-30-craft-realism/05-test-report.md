# ⑤ テスト結果報告書（工作素材写実化＋最適化ラウンド）

- **日付**: 2026-12-30
- **担当**: ⑤ テスト（`docs/team/role-5-test.md`）
- **最新証跡**: `docs/rounds/2026-12-30-craft-realism/screenshots/metrics.json`（`capturedAt: "2026-12-30T15:31:32.816Z"`）

---

## 1. 自動テスト・ビルド・非破壊境界検証

| 検証項目 | コマンド | 結果 | 詳細 |
| :--- | :--- | :---: | :--- |
| TypeScript 型チェック | `npm run typecheck` | **PASS** | 終了コード `0` |
| 単体テスト | `npm test` | **PASS** | **8 / 8 pass、0 fail**（`152.79 ms`） |
| Web バンドルビルド | `npm run build` | **PASS** | 終了コード `0`、`dist/web/` 生成完了 |
| 単一 IIFE 構文検査 | `node --check dist/web/assets/index.js` | **PASS** | 終了コード `0`、名前衝突なし |
| ゲームロジック・UI・規約無改変 | `git diff 4f5b74b -- src/model/ src/repository/ src/viewmodel/ src/view/HudView.ts src/view/InputController.ts styles.css index.html docs/team/` | **PASS** | 出力 **0 行**（完全不変） |

---

## 2. 実機 GPU 実プレイ検証（RTX 4060 / 1280×720）

- **GPU レンダラ**: `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- **実プレイ計測（`craftStep=5`）**: **`59.99 fps`**（`avgFrameMs: 16.67`, `p95FrameMs: 16.8`, `avgRenderCpuMs: 5.36`, `drawCalls: 352`, `triangles: 17724`, `resolutionScale: 1`）

### 画面・機能確認項目

| 確認項目 | 確認スクリーンショット | 結果 | 所見 |
| :--- | :--- | :---: | :--- |
| タイトル＆ライブ3D背景 | `play_01_title.png` | **PASS** | 鋭角・枠線なし色面 UI と背景の木箱・カラーコーン・雪面が正常表示 |
| `[1]` スコップ雪かき＆連続雪面 | `play_02_scoop_snow.png` | **PASS** | 連続ハイトフィールド雪面の自然な凹凸、塗装剥がれスコップ皿、杉木箱ガムテープ、カラーコーンを確認 |
| `[2]` 毛糸手袋こすり | `play_03_rub_glove.png` | **PASS** | 毛糸編み目手袋＋ウール袖が画面下端に収まり中央照準を遮らないことを確認 |
| `[3]` 竹骨和紙小判型うちわ | `play_04_fan_uchiwa.png` | **PASS** | 16角形小判型和紙・藍縁・放射竹骨5本・竹柄の工作質感が明瞭 |
| `[4]` 投げる＆DOM監査 | `play_05_aim_throw.png` | **PASS** | `hasMinimapWord: false`, `hasTopdownToggleWord: false`, `hasWebGL2: true`, `toolBtnCount: 4`, `toolRadius: "0px"`, `toolBorderWidth: "0px"` |
| 3 ステージ雪質差 | `stage_stage_2_powder_blizzard.png`, `stage_stage_3_wet_spring.png` | **PASS** | 厳寒パウダー（`60.00 fps`）と春先湿雪晴天（`59.99 fps`）で雪・空・体積光が正常描画 |
| 実行時エラー | `metrics.json` `errors`, `failedUrls` | **PASS** | `errors: []`, `failedUrls: []`（完全 0 件） |

---

## 3. 未検証事項

- **物理マウスによる Pointer Lock 長時間操作感**（ヘッドレス検証のため）
- **Web Audio API 効果音の聴感**
- **リザルト画面（`VICTORY` / `GAME_OVER`）の本ラウンド版実ブラウザ遷移スクリーンショット**（勝敗ロジック自体は単体テスト 5 で検証済み、UI コード `HudView.ts` / `styles.css` は `4f5b74b` から 0 行無改変）
- **タッチ操作（モバイル）**: 前回計画通り対象外
