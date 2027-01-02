# DEVELOPMENT_PLAN.md（SNOW LOADER 開発計画）

`docs/rounds/2026-12-31-baka-fortress/01-intake-plan.md` に基づき、9役の新正本チーム体制（①〜⑨）で **馬鹿ゲー化（要塞×無法雪玉）ラウンド** を実施します（基点コミット `90eb355` / 開始前保全タグ `pre-baka-round`）。

---

## 本ラウンドの重点方針

- **面白さの核**: 「過剰に積み上がる雪氷要塞（`Stage 0〜5`・3スタイル・配置5枠）」×「空間演算の場から相性が創発する4種の無法雪玉」＋「時間停止を伴う戦略画面」。
- **既存コアループ維持**: 雪採取→個人貯蔵→温度管理（`1.6℃`融解→`-1.0℃`氷結）→作る→投げる、城壁3区画＋核、氷玉諸刃（`-32`）、既存8テストを無破壊維持。
- **3D必須基礎**: 光源設計（太陽+北天寒色リム+最大6灯暖色Point）、スクリーンスペース影（8-tap SSAO + 12-step Contact Shadows）、氷と溶け水のスクリーンスペース反射（SSR 20+4 step）。RTX 4060 / `1280×720` / `60fps` 目標（`30fps` 未満却下）。

---

## 9役進行一覧

| 役割 | 正本成果物（`docs/rounds/2026-12-31-baka-fortress/`） |
| :--- | :--- |
| ① 受け取りと分担計画 | `01-intake-plan.md`, `01-role-instructions.md` |
| ② ゲームデザイン | `02-game-design.md`, `02-screen-structure.md` |
| ③ アート・サウンド | `03-art-design.md`, `03-sound-design.md` |
| ④ アーキテクチャ | `04-architecture.md` |
| ⑤ 実装 | `src/**`, `tests/baka_fortress.test.ts`, `DATA_FLOW.md`, `05-implementation-log.md` |
| ⑥ テスト | `06-test-report.md`, `screenshots/v00..v04_*.png`, `screenshots/play_*.png`, `metrics.json` |
| ⑦ レビュー | `07-review-result.md` |
| ⑧ ビルド／配布 | `dist/web/`, `dist/win-64/SnowLoader.exe`, `08-release-record.md`, タグ＆Push |
| ⑨ 報告 | `docs/delegation/metrics-ledger.md`, `docs/baka-fortress-report-2026-12-31.md`, Gmail報告 |

---

## 本ラウンド対象外（未検証として明記）
- タッチ操作
- 敵AIの高度化・数値バランスの最終詰め
