# DEVELOPMENT_PLAN.md（SNOW LOADER 開発計画）

`docs/power-defense-instruction-2026-12-30.md` に基づき、`SNOW LOADER` をクラス対抗の雪合戦パワーディフェンス（タワーディフェンス）へ骨格転換します。

---

## 開発方針

* **Data-Flow Driven**: 実装に先立ち [DATA_FLOW.md](./DATA_FLOW.md) を更新し、全モジュールの入出力をツリー構造に一致させる。
* **MVVM + Repository 厳守**:
  * `StageDataRepository`: クラス対抗ステージ設定（クラス名・人数・環境差）・ハイスコア永続化
  * `GameViewModel` + `GameUiState`: 画面状態・兵站管理操作・ゲームループの統括
  * `View` 層: 描画・入力取得・効果音再生のみを担い、物理・勝敗ロジックを持たない
* **G3 旧設備の扱い**: トング製造機・転がしレーン・ミニストーブ・扇風機のコード（`LogisticsCraftEngine.ts` / `FacilityPainter.ts`）は削除せず保持し、UI・入力・ViewModel の自動供給ループから無効化する。後継は「作る係」と「擦る/うちわで仰ぐ」操作。

---

## 今回ラウンド（骨格転換）タスク一覧

| ステップ | 対象範囲 | 主な成果物 | 完了条件 |
| :--- | :--- | :--- | :--- |
| **Step 1: 設計更新** | データフロー・計画・README | `DATA_FLOW.md`, `DEVELOPMENT_PLAN.md`, `README.md` | 新仕様のツリー構造と責務を確定 |
| **Step 2: ドメイン型・物理** | 保管場所・温度操作・溶け/凍結 | `types.ts`, `SpacePacketEngine.ts`, `SnowPhysicsEngine.ts` | 採取→配布→擦る（溶ける）→仰ぐ（凍る）の状態遷移が動作 |
| **Step 3: 戦闘AI・ステージ** | 城と城壁2段構え・役割分担・4/5人版・諸刃氷玉・敵簡易兵站AI | `FrontlineAIController.ts`, `StageDataRepository.ts` | 投げ合い・城壁防御・諸刃氷玉・城陥落勝敗が機能 |
| **Step 4: ViewModel・UI** | 兵站操作ツール・個人保管場所表示・城と壁描画 | `GameViewModel.ts`, `view/*`, `index.html`, `styles.css` | 3ツール操作と2層Canvas描画が機能 |
| **Step 5: 検証・報告** | 単体テスト刷新・ビルド・報告書・メール戻り | `tests/snow_loader.test.ts`, `docs/power-defense-report-2026-12-30.md` | `typecheck` / `test` / `build` / バンドル構文検査が全件パス |

---

## 次ラウンド以降（本ラウンド対象外）

* 各役割・雪玉・城壁の数値バランス作り込み
* クラスメイト人物のキャラクターグラフィック作り込み
* 敵クラス兵站AIの高度化（状況に応じた温度戦略・狙い分け）
* 新規ステージの追加、PC同期後の Windows exe 再構築
