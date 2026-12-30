# DEVELOPMENT_PLAN.md（SNOW LOADER 開発計画）

`docs/rounds/2026-12-30-first-person/01-intake-plan.md` に基づき、役割分担チーム制（①〜⑦）の初回ラウンドとして `SNOW LOADER` の見下ろし視点を **一人称視点（WebGL2 3D）** へ完全置換します。

---

## 開発方針

* **Data-Flow Driven**: 実装に先立ち [DATA_FLOW.md](./DATA_FLOW.md) を更新し、全モジュールの入出力をツリー構造に一致させる。
* **MVVM + Repository 厳守**:
  * `StageDataRepository`: クラス対抗ステージ設定（クラス名・人数・環境差）・ハイスコア永続化
  * `FirstPersonController`: 一人称歩行・視点回転・視線レイキャスト・チャージ投擲（弾薬引き取り・返却・発射）
  * `GameViewModel` + `GameUiState`: 画面状態・兵站管理・一人称操作・ゲームループの統括
  * `View` 層: WebGL2 3D 描画・2D オーバーレイ・入力取得・効果音再生・城壁 3 区画 HUD（`DESIGN.md` 準拠）
* **変えないもの（現行維持）**: 城壁 3 区画・4〜5 人役割分担・雪の流れ一本化・個人保管場所の温度管理（こする→溶ける→扇ぐ→氷玉）・氷玉の諸刃性（自軍壁 `-32`）・敵簡易兵站AI。
* **G3 旧設備の扱い**: 従来通り `LogisticsCraftEngine.ts` / `FacilityPainter.ts` / 2D `GameCanvasRenderer.ts` / `SnowScenery.ts` は他参照を壊さず保持し、実行経路は一人称 3D へ置き換える。

---

## 今回ラウンド（一人称視点化）タスク一覧

| 役割 | 対象範囲 | 主な成果物 | 完了条件 |
| :--- | :--- | :--- | :--- |
| **① 受け取りと計画** | 指示整理・ギャップ洗い出し・役割分担 | `docs/rounds/2026-12-30-first-person/01-*.md` | 計画確定・`docs/team/` 無改変初回コミット |
| **② ゲームデザイン** | 一人称操作・チャージ投擲・3区画HUD情報・設計原則・game-feel | `02-game-design.md` | 確定/仮置き分離、4原則と手触り設計完了 |
| **③ アートデザイン** | 3D造形・手元ビューモデル・空気遠視/PBR/任意体積光・`DESIGN.md` UI | `03-art-design.md` | 専門手法名と数値・段階比較手順を確定 |
| **④ 実装** | `DATA_FLOW.md` / `src/model/FirstPersonController.ts` / `src/view/gl/*` / `FirstPersonWorldRenderer.ts` / `FirstPersonOverlayRenderer.ts` / `HudView.ts` / `InputController.ts` / テスト | 実装コード、`04-implementation-log.md`、`screenshots/01..04_*.png` | `typecheck`/`test`/`build`/バンドル検査＋1項目ずつスクショ比較＆FPS記録 |
| **⑤ テスト** | 既存仕組み破綻確認＋一人称実プレイ検証 | `05-test-report.md`、`screenshots/play_*.png` | 全テスト通過・実プレイ検証・エラー0件 |
| **⑥ レビュー** | 自己点検照合・差分審査・設計一致確認 | `06-review-result.md` | 合格判定（欠落ゼロ） |
| **⑦ 報告** | 報告書コミット＋Muse宛メール送信＋測定値集計 | `docs/first-person-report-2026-12-30.md` | コミット＆メール二重報告完了 |

---

## 次ラウンド以降（本ラウンド対象外）

* タッチ操作の視点移動・仮想パッド・マルチタッチチャージ投擲（G-FP4 として独立切り出し）
* 数値バランス調整・仮置き一人称パラメータの追い込み
* 敵クラス兵站AIの高度化・新ステージ追加
* 外部 DCC 全身モデル化の要否検討、PC同期後の Windows exe 再構築
