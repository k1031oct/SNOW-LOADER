# DEVELOPMENT_PLAN.md（SNOW LOADER 開発計画）

`docs/rounds/2026-12-30-craft-realism/01-intake-plan.md` に基づき、役割分担チーム制（①〜⑦）の 2 回目ラウンドとして `SNOW LOADER` 一人称視点版の **工作素材様式のままの写実性最大化＋描画最適化** を実施します（開始前保全タグ：`pre-craft-realism-4f5b74b`）。

---

## 開発方針

* **Data-Flow Driven**: 実装に先立ち [DATA_FLOW.md](./DATA_FLOW.md) を更新し、全モジュールの入出力をツリー構造に一致させる。
* **変えないもの（0行差分維持）**: `src/model/**`、`src/repository/**`、`src/viewmodel/**`、UI/入力（`HudView.ts` / `InputController.ts` / `styles.css` / `index.html`）、`docs/team/**` の仕組み・数値は一切変更しない。
* **触るもの**: `src/view/FirstPersonWorldRenderer.ts` および `src/view/gl/**` のみ。外部 CC0 アセットは使わず、12 素材プロシージャル RGBA 2 枚パック（Cavity AO + 局所 Roughness + Charlie Sheen + ShadowMap PCF）と描画最適化（静的バッチ統合・視錐台カリング・2 段階 LOD・ダーティ更新間引き・動的 DPR）を実装する。

---

## 今回ラウンド（工作素材写実化＋最適化）タスク一覧

| 役割 | 対象範囲 | 主な成果物 | 完了条件 |
| :--- | :--- | :--- | :--- |
| **① 受け取りと計画** | 保全タグ・やらかし集・計画 | `pre-craft-realism-4f5b74b`, `antigravity-lessons.md`, `01-*.md` | タグ付与・計画確定 |
| **② ゲームデザイン** | 不変保護・視認性・体験原則 | `02-game-design.md` | 不変境界・視認性要件確定 |
| **③ アートデザイン** | 12素材PBR・造形・空/影・最適化 | `03-art-design.md` | 具体数値・Step 0〜5 手順確定 |
| **④ 実装** | `DATA_FLOW.md` / `src/view/gl/*` / `FirstPersonWorldRenderer.ts` | 実装コード、`04-implementation-log.md`、`screenshots/00..05_*.png` | `typecheck`/`test`/`build`/バンドル検査＋Step 0〜5 実機GPU計測 |
| **⑤ テスト** | 不変確認・実機プレイ・DOM監査 | `05-test-report.md`、`screenshots/play_*.png` | 全テスト通過・実機60fps目標・エラー0件 |
| **⑥ レビュー** | 自己点検照合・視覚検収・差分審査 | `06-review-result.md` | 合格判定（欠落ゼロ） |
| **⑦ 報告** | 報告書コミット＋Muse宛メール送信 | `docs/craft-realism-report-2026-12-30.md` | コミット＆メール二重報告完了 |

---

## 次ラウンド以降（本ラウンド対象外）

* タッチ操作の視点移動・仮想パッド・マルチタッチチャージ投擲（G-FP4 として独立切り出し）
* 数値バランス調整・仮置き一人称パラメータの追い込み
* 敵クラス兵站AIの高度化・新ステージ追加
* 外部 DCC 全身モデル化の要否検討、PC同期後の Windows exe 再構築
