# ⑥ テスト結果・実機GPU計測報告書（馬鹿ゲー化：要塞×無法雪玉ラウンド）

- **日付**: 2027-01-02（ラウンドディレクトリ: `2026-12-31-baka-fortress`）
- **担当**: ⑥ テスト（`docs/team/role-6-test.md` 準拠）
- **証跡正本**: `docs/rounds/2026-12-31-baka-fortress/screenshots/metrics.json`（`capturedAt: 2027-01-02T14:55:44.172Z`）
- **再撮影遵守（L1）**: `SpecialStripView.ts` 修正・`SpecialPayload` 3ファイル分割・`03-art-design.md` L2同期後の最終コード状態から `npm run build` → `capture-baka.mjs` をフル再実行して生成。

---

## 1. 自動テスト結果（13 / 13 PASS）

- **コマンド**: `npm test`（`tsc -p tsconfig.test.json && node --test dist-test/tests/*.test.js`）
- **結果**: **`13 pass, 0 fail, 0 cancelled, 0 skipped`（所要 `208.0282 ms`）**

| # | 種別 | テスト内容 | 結果 | 所要時間 |
| :---: | :---: | :--- | :---: | :---: |
| 1 | 新規 | 要塞スタイル3種のデータ定義とステージごとの敵要塞スタイル変化・設定永続化が機能する | **PASS** | `4.3393 ms` |
| 2 | 新規 | 戦略画面は戦闘時間を完全停止し、配置変更は戦略画面内でのみ許可される | **PASS** | `3.9485 ms` |
| 3 | 新規 | 無法必殺技4種は雪コスト・クールダウン・氷結条件・自律と任意の両系統で動作する | **PASS** | `17.3767 ms` |
| 4 | 新規 | 相性表なし空間演算から火炎・爆薬・子犬の相性が連続物理として創発する | **PASS** | `0.6982 ms` |
| 5 | 新規 | サウンド時間停止ゲートは戦闘・連続音を遮断し戦略UI音4種のみ許可する | **PASS** | `0.2372 ms` |
| 6 | 既存 | クラス名差し替えと4人版/5人版の役割分担・個人保管場所生成が設定通りに機能する | **PASS** | `4.0646 ms` |
| 7 | 既存 | 雪の流れが一本化され、空保管場所では投げず、収集→配布→作る係→投げる係で投擲される | **PASS** | `16.4502 ms` |
| 8 | 既存 | 個人保管場所の温度管理：擦ると温まり溶け、溶けた後に仰いで冷ますと凍って氷玉になる | **PASS** | `0.4331 ms` |
| 9 | 既存 | 氷玉は反則ゲームオーバーにならず、自軍城壁に実ダメージを与えつつ敵へ高威力で届く諸刃仕様 | **PASS** | `7.2042 ms` |
| 10 | 既存 | 城壁の構築・強化、2段構え防御（開口区画から城本体被弾）、城陥落による勝敗が機能する | **PASS** | `8.0122 ms` |
| 11 | 既存 | 一人称プレイヤーのWASD歩行移動（Yaw基準・自陣境界クランプ）と視点回転（Pitchクランプ）が機能する | **PASS** | `14.4187 ms` |
| 12 | 既存 | 一人称視線レイキャストで雪セル採取→個人保管木箱へ配布→こする融解→扇ぐ氷結が機能する | **PASS** | `0.8657 ms` |
| 13 | 既存 | 狙って投げるチャージ投擲は雪の流れ一本化を守り、強弱初速差と氷玉諸刃が機能する | **PASS** | `7.929 ms` |

---

## 2. 創発相性の定量実証（相性表ハードコードなし）

`PayloadFieldEngine.ts`（`deriveWallPhysicsPf` / `applyHeatFluxPf` / `applyBlastPressurePf` / `applyScoopFluxPf`）に対し、同一初期質量 `100`・温度 `-1.5℃` の **雪壁（`iceRatio=0.0`）** と **氷壁（`iceRatio=0.85`）** へ同一物理入力を投入した実測値（`measure-stats.mjs` 出力）：

| 物理入力（ペイロード対応） | 導出物性（雪壁 vs 氷壁） | 雪壁の減少量 | 氷壁の減少量 | 創発比率 | 判定基準 | 結果 |
| :--- | :--- | :---: | :---: | :---: | :--- | :---: |
| **熱流束**（火炎ドローン）<br>`heatFlux=42.0, dt=0.5s` | 空隙率 $\epsilon$: `0.680` vs `0.136`<br>熱浸透 $\kappa$: `0.974` vs `0.254` | **`20.44`**<br>（`meltWaterMass: 20.44`） | **`4.11`**<br>（`meltWaterMass: 4.11`） | **雪が氷の `4.97倍`** | `雪 ≥ 氷 × 2.5` | **PASS** |
| **衝撃圧**（爆薬入り雪玉）<br>`blastPressure=25.0` | 脆性 $\beta$: `0.199` vs `2.199` | **`11.98`** | **`61.98`** | **氷が雪の `5.17倍`** | `氷 ≥ 雪 × 3.0` | **PASS** |
| **摂食流量**（雪食い子犬）<br>`scoopFlux=38.0, dt=1.0s, cap=0.95` | 実効硬度 $H$: `0.220` vs `1.309` | **`26.28`** | **`0.00`** | **雪のみ速食・氷不可** | 雪 `> 20`・氷 `= 0` | **PASS** |

- 加えて、`-4.0℃` の氷点下環境で `meltWaterMass=20` が `stepWallFieldPf` により `iceMass` へ再凍結すること（`SnowPhysicsEngine` 閾値 `-1.0℃` 共有）もテスト #4 で確認済み。
- **相性表なし確認**: `SpecialPayloadCatalog.ts` / `SpecialPayloadPhysics.ts` / `PayloadFieldEngine.ts` にペイロード種別×素材種のハードコード分岐テーブルは一切存在しない。

---

## 3. 実機 GPU 計測（RTX 4060 / `1280×720`）

- **計測環境**: `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 (0x00002882) Direct3D11 vs_5_0 ps_5_0, D3D11)`
- **解像度**: `1280×720`（`resolutionScale: 1` 固定、`useFloatGbuffer: true`）
- **性能予算**: 目標 **`60fps`** ／ 差し戻し下限 **`30fps`**
- **エラー・欠落URL**: **`errors: []` / `failedUrls: []`**

### 3.1 `?visualStep=0..4` 1手法ずつ比較計測

| Step | ファイル | `visualStep` | `ssrEnabled` | `samples` | `avgFps` | `avgFrameMs` | `p95FrameMs` | `avgRenderCpuMs` | `drawCalls` | `triangles` | 判定 |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Baseline | `v00_baseline.png` | `0` | `true` | `37` | **`60.02`** | `16.66` | `16.8` | `6.4` | `388` | `18298` | 基準 |
| 光源設計 | `v01_lighting.png` | `1` | `true` | `40` | **`60.01`** | `16.66` | `17.1` | `5.49` | `388` | `18298` | **PASS** |
| SS影 | `v02_ss_shadows.png` | `2` | `true` | `31` | **`60.03`** | `16.66` | `16.7` | `5.67` | `389` | `18299` | **PASS** |
| SSR (ON) | `v03_ssr_ice_water.png` | `3` | `true` | `41` | **`60`** | `16.67` | `16.8` | `6.46` | `397` | `18683` | **PASS** |
| SSR (OFF) | `v03_ssr_off.png` | `3` | `false` | `41` | **`60`** | `16.67` | `16.8` | `4.92` | `397` | `18683` | 比較基準 |
| 過剰要塞+無法4種 (ON) | `v04_fortress_payloads.png` | `4` | `true` | `40` | **`60`** | `16.67` | `16.8` | `6.57` | `597` | `30247` | **PASS** |
| 過剰要塞+無法4種 (OFF) | `v04_ssr_off.png` | `4` | `false` | `41` | **`60.02`** | `16.66` | `16.8` | `5.01` | `597` | `30247` | 比較基準 |

### 3.2 ステージ別・実プレイ計測

| 対象 | ファイル | `samples` | `avgFps` | `avgFrameMs` | `p95FrameMs` | `avgRenderCpuMs` | `drawCalls` | `triangles` | 判定 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 第2戦（吹雪・5人・防御型） | `stage_2_powder_blizzard.png` | `41` | **`60`** | `16.67` | `16.8` | `6.28` | `696` | `32207` | **PASS** |
| 第3戦（春・5人・攻撃型） | `stage_3_wet_spring.png` | `42` | **`60.01`** | `16.66` | `16.9` | `4.44` | `762` | `35821` | **PASS** |
| 実プレイ（第1戦・防御型） | `play_03_excessive_fortress.png` | `60` | **`59.99`** | `16.67` | `16.8` | `5.4` | `433` | `19871` | **PASS** |

- **体積光ステージ順点検（L2）**: `volumetricCheck` = `WET (0.15 / 3)` > `STANDARD (0.095 / 3)` > `POWDER (0.045 / 2)`（正本通り）。

---

## 4. SSR 反射画素差分・戦略停止・DOM 監査

### 4.1 SSR ON/OFF 画素差分（氷・溶け水の非マット証明）

| 比較ペア | 全体変化率 (`fullChangedPct`) | 全体平均RGB差 (`fullMeanRgbDiff`) | 中央城壁・水領域変化率 (`centerChangedPct`) | 中央平均RGB差 (`centerMeanRgbDiff`) | 判定 |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `v03_ssr_off` ↔ `v03_ssr_ice_water` | **`18.74%`** | `7.16` | **`23.62%`** | `9.97` | **PASS** |
| `v04_ssr_off` ↔ `v04_fortress_payloads` | **`23.82%`** | `8.52` | **`35.01%`** | `13.35` | **PASS** |

> 氷壁・高架氷アーチ・溶け水たまりが単色マット描画ではなく、周囲の人物・校舎・空・暖色光を SSR 反射していることを定量的かつ目視で確認済み。

### 4.2 戦略画面時間停止チェック & DOM 監査（`DESIGN.md`）

| 監査項目 | 実測値 | 期待条件 | 判定 |
| :--- | :---: | :---: | :---: |
| `strategyPauseCheck.timeBefore` / `timeAfter` | `1.6s` / `1.6s` | 同一値（`frozen: true`） | **PASS** |
| `strategyPauseCheck.slotButtons` | `5` | `5` 枠 | **PASS** |
| `domAudit.toolBtnCount` | `4` | `4` 個厳密維持 | **PASS** |
| `domAudit.specialBtnCount` | `4` | 4人版4個（5人版は5個目視確認） | **PASS** |
| `domAudit.toolRadius` / `toolBorderWidth` | `0px` / `0px` | 鋭角・枠線なし | **PASS** |
| `domAudit.stratRadius` / `stratBorderWidth` | `0px` / `0px` | 鋭角・枠線なし | **PASS** |
| `domAudit.hasMinimapWord` / `hasTopdownWord` | `false` / `false` | ミニマップ・見下ろしなし | **PASS** |
| `domAudit.hasWebGL2` | `true` | `true` | **PASS** |
| `domAudit.playSpecialTexts` | `["8% / 雪55", "6% / 雪75", "7% / 雪65", "11% / 雪40"]` | 「停止中」でなく稼働中 | **PASS** |

---

## 5. 未検証事項（正直な記載）

1. **タッチ操作（モバイル）**: 本ラウンドの対象外として未検証（指示書 §7）。
2. **敵AIの高度化とバランス調整の最終形**: 仕組み（敵スタイル変化・敵必殺共通基盤・`enemyAutoSpecial` 既定OFF）まで完了。数値の最終詰めは次ラウンド送り（指示書 §7）。
3. **物理マウスによる Pointer Lock 長時間連続操作感**: Chrome Headless 環境での検証のため未検証。
4. **実スピーカーでの Web Audio 効果音26種の聴感**: 時間停止ゲートとキュー許可制御は単体テスト #5 で確認済みだが、音質・バランス聴感は未検証。
5. **リザルト画面（`VICTORY` / `GAME_OVER`）の実ブラウザ遷移スクリーンショット**: 勝敗決着・城陥落ロジック自体は既存単体テスト #10 で検証済み。
