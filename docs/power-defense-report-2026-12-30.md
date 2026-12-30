# SNOW LOADER パワーディフェンス化 完了報告書（戻り）

- **日付**: 2026-12-30
- **対象リポジトリ**: `k1031oct/SNOW-LOADER`（`main` ブランチ）
- **ベースコミット**: `9f594a1`（`origin/main` へ fast-forward 同期の上、ローカル未コミットの写実描画ファイル `SnowScenery.ts` / `FacilityPainter.ts` を保全して改修）
- **根拠指示書**: `docs/power-defense-instruction-2026-12-30.md`

---

## 1. 変更点の概要

本ラウンド（骨格転換）として、`SNOW LOADER` を「グリッドから直接雪玉をトス供給するウェーブ型」から、**クラス対抗・雪合戦タワーディフェンス（投げ合い）** へ転換しました。

### 1.1 ゲーム構造・対戦形式・データフロー
| 領域 | 変更内容 | 主な担当ファイル |
| :--- | :--- | :--- |
| **設計（Source of Truth）** | パワーディフェンス版データフロー（ツリー構造）、開発計画、README を刷新 | `DATA_FLOW.md`, `DEVELOPMENT_PLAN.md`, `README.md` |
| **クラス対抗・城と勝敗** | 対戦名を「〇年△組」（例: `3年2組` vs `3年1組`）で設定データ化（`createStageConfig()` の `overrides` で差し替え可能）。ウェーブ進軍型を廃止し、両陣営が投げ合って相手の雪の城（`SnowCastle`）を削り合う形式へ変更。敵城 HP 0 で勝利、自城 HP 0 で敗北（`ALLY_CASTLE_FELL`）。 | `src/model/types.ts`, `src/repository/StageDataRepository.ts`, `src/viewmodel/GameViewModel.ts` |
| **城壁と城の2段構え** | 両陣営前面に 3 区画（左 `x=240`・中 `x=500`・右 `x=760`）の `CastleWallSection` を配置。開幕は中央区画のみ初期構築済み（75%）、左右は開口。壁が残る区画は壁が弾を受け止め、崩れた開口区画からの弾が城本体へ直撃。 | `src/model/FrontlineAIController.ts`, `src/view/GameCanvasRenderer.ts` |
| **役割分担・人数2パターン** | `4人版`（投げる係×1・作る係×1・城壁を作る係×1・城壁を強化する係×1）と `5人版`（投げる係×2＋他各1）を設定データおよびタイトル画面トグルで選択可能に実装。 | `src/model/FrontlineAIController.ts`, `src/view/HudView.ts`, `index.html` |
| **雪の流れの一本化** | グリッドから前線への直接トスおよび無からの応急玉生成を廃止。流れを **フィールドの雪（`SpacePacketGrid`）→ プレイヤーが収集（`CarrierState`）→ 各自の保管場所（`SnowStorage`）へ配布 → 作る係が玉化 → 投げる係が投擲** に一本化。 | `src/model/SpacePacketEngine.ts`, `src/model/FrontlineAIController.ts`, `src/viewmodel/GameViewModel.ts` |
| **個人保管場所と温度管理** | クラスメイト全員に `SnowStorage`（貯蔵量・温度・湿度・摩擦熱 `vibrationEnergy`・溶け履歴 `hasMelted`・水分状態 `moistureState`）を付与。**擦る（`RUB_WARM`）** と摩擦熱と温度が上昇し融点 `1.6℃` で融解（`MELTED`）、**うちわで仰ぐ（`FAN_COOL`）** と温度が低下し、**一度溶けた雪が `-1.0℃` 以下に冷えると凍結（`FROZEN_ICE` → `ICE` 玉）**。未溶解の雪は冷やしても凍結しない。 | `src/model/SnowPhysicsEngine.ts`, `src/viewmodel/GameViewModel.ts`, `src/view/InputController.ts` |
| **氷玉（反則廃止・諸刃化）** | 氷玉投擲による反則退場ゲームオーバーを廃止。最高威力（城壁 `85` / ユニット `75` / 城 `78`［敵壁貫通後 `48`］）・高貫通とし、射線上の自軍城壁に当たると壁に実ダメージ（`32`）が入る諸刃仕様へ変更。 | `src/model/FrontlineAIController.ts`, `src/view/GameCanvasRenderer.ts` |
| **敵簡易兵站AI（G1）** | `enemyLogisticsInterval` ごとに敵クラスメイトの保管場所へ優先順位付きでフィールド温湿度の雪を配布し、敵 `MAKER` の `DRY_POWDER` を擦り、`MELTED` を仰ぐ簡易温度管理を実装。 | `src/model/FrontlineAIController.ts` |
| **UI・描画・効果音** | 2層構造を維持し、奥に両陣営の城・城壁3区画・役割ユニット、手前上段に個人保管場所4/5枠、下段に8×3雪グリッドを配置。ツールバーを `[1] 雪かき＆配布` / `[2] 擦る` / `[3] うちわ` の3ボタンへ変更。既存リザルト画面の黒板スレート＆花丸スタンプ演出を維持し、効果音に `RUB` / `FAN` / `FREEZE` / `CASTLE_HIT` 等を追加。 | `src/view/GameCanvasRenderer.ts`, `src/view/SnowScenery.ts`, `src/view/InputController.ts`, `src/view/HudView.ts`, `src/view/SoundSynthesizer.ts`, `index.html`, `styles.css` |

---

## 2. G3（旧設備4種）の扱い

トング製造機（`PRESS_MACHINE`）・坂道転がしレーン（`ROLLING_LANE`）・ミニストーブ（`STOVE`）・扇風機（`FAN`）は、最小差分かつ将来の再利用・参照可能性を残すため、以下の通り **コード保持＋実行経路無効化** で対応しました。

- **保持したコード**: `src/model/LogisticsCraftEngine.ts`、`src/view/FacilityPainter.ts`、`src/model/types.ts` 内の旧設備・旧雪壁型、`src/repository/StageDataRepository.ts` 内の `facilityCatalog`（コメントで「G3 方針で無効化済み」と明記）。
- **無効化した箇所**: `GameViewModel` の更新ループから `LogisticsCraftEngine.stepFacilities` を切り離し（`GameUiState.facilities` は常に空配列）、`InputController` と `HudView` のツールバー・配置UIから旧設備選択・配置を削除。
- **後継機能**: 玉づくりは「作る係」のクラスメイト、温度上昇・低下は個人保管場所への「擦る」「うちわで仰ぐ」操作へ置き換えています。

---

## 3. 検証・テスト結果

### 3.1 実行コマンドと結果
| コマンド | 結果 | 備考 |
| :--- | :--- | :--- |
| `npm run typecheck` (`tsc --noEmit`) | PASS（終了コード `0`） | 型エラーゼロ |
| `npm test` (`tsc -p tsconfig.test.json && node --test dist-test/tests/*.test.js`) | PASS（`tests 5 / pass 5 / fail 0`、161.48ms） | 新仕様の全5スイートが合格 |
| `npm run build` (`node scripts/build-web.mjs`) | PASS（終了コード `0`） | `dist/web/` 生成完了 |
| `node --check dist/web/assets/index.js` | PASS（終了コード `0`） | 単一IIFEバンドルの構文・識別子衝突なし |

### 3.2 単体テスト一覧（`tests/snow_loader.test.ts`）
1. クラス名差し替えと4人版/5人版の役割分担・個人保管場所生成が設定通りに機能する
2. 雪の流れが一本化され、空保管場所では投げず、収集→配布→作る係→投げる係で投擲される
3. 個人保管場所の温度管理：擦ると温まり溶け、溶けた後に仰いで冷ますと凍って氷玉になる（未溶解雪は冷やしても凍らない）
4. 氷玉は反則ゲームオーバーにならず、自軍城壁に実ダメージを与えつつ敵へ高威力で届く諸刃仕様
5. 城壁の構築・強化、2段構え防御（開口区画から城本体被弾）、城陥落による勝敗が機能する

### 3.3 テスト中に検出・修正した不具合
- 初回テスト実行時、支援役 `MAKER` の定位置 `homeX = 290` が左開口区画（`x = 240`）から中央の `THROWER`（`x = 500`）へ向かう直線の射線上に重なり、`MAKER` が弾を吸って連続スタン／敵城へ届くはずの弾が遮られていたことを発見。
- 左右開口区画の射線を塞がない位置（`MAKER = 375`, `WALL_BUILDER = 625`, `WALL_REINFORCER = 875`, 5人版 `THROWER = 430 / 570`）へ修正し、全5テストが合格しました。

---

## 4. 自己確認の記録

- [x] `docs/power-defense-instruction-2026-12-30.md` を全文確認してから着手
- [x] `DATA_FLOW.md` をツリー型テーブルで先行更新し、実装ロジックと一致させた
- [x] クラス名（「〇年△組」）が設定データ・オーバーライドで差し替え可能
- [x] 両陣営に雪の城があり、投げ合いにより城の陥落で勝敗が決まる
- [x] 4役割のクラスメイト（4人版／5人版）と個人保管場所（貯蔵量・温度・溶け/凍結）を実装
- [x] 画面を擦る→温度上昇・融解、うちわで仰ぐ→温度低下、溶けた後に冷ます→凍結（氷玉）を実装
- [x] グリッド直接供給・無からの応急玉生成を廃止し、雪の流れを一本化
- [x] 氷玉の反則退場を廃止し、最高威力・高貫通＋自軍城壁への実ダメージ（諸刃）を実装
- [x] 敵側の簡易兵站AIを実装（G1）
- [x] 旧設備4種の扱い（G3）を本報告書に明記
- [x] `typecheck` / `test` / `build` / バンドル構文検証をすべて通過
- [ ] 次ラウンド送り（本スコープ外）: 数値バランスの作り込み、キャラクター見た目、敵AI高度化、新ステージ追加、PC同期後の Windows exe 再構築
