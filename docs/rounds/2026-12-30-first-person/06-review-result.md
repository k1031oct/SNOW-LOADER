# ⑥ レビュー結果報告書（一人称視点化ラウンド）

- **日付**: 2026-12-30
- **担当**: ⑥ レビュー（`docs/team/role-6-review.md`）
- **対象コミット**: `c337b67`（基準初回コミット `83ac4f5`）
- **審査対象文書**: `01-intake-plan.md`, `01-role-instructions.md`, `02-game-design.md`, `03-art-design.md`, `04-implementation-log.md`, `05-test-report.md`, `screenshots/metrics.json`, `screenshots/*.png`, `DATA_FLOW.md`, `docs/team/TEAM.md`, `docs/team/DESIGN.md`
- **本レビュー側の独立検証**: `npm run typecheck` / `npm test` / `npm run build` / `node --check dist/web/assets/index.js` を再実行し、すべて終了コード `0`・`8/8 pass`（`158.439 ms`）を確認済み（作業ツリーはクリーン）。

---

## 1. 判定結論

- **判定**: **差し戻し**（軽微な証跡更新＋正本整合のみ。コア実装・テスト・ビルド・デザイン言語準拠は高水準）
- **自己点検欠落数（実数）**: **`0` 件**
  - `04-implementation-log.md` §3 に ①テスト結果 ②ビルド可否 ③画面確認 ④チェック項目 C1〜C12 の実施有無 の 4 カテゴリすべてが記載済み（C12 は手順上「⑦で実施」と明記）。
  - ※ただし「記載項目の欠落＝0 件」とは別に、**記載内容とリポジトリ証跡ファイル（`screenshots/metrics.json`）の内容・鮮度不一致**、および **③アート設計書の正本値と実装値の不一致** を確認したため、基準不一致として差し戻す。

---

## 2. 審査項目別 照合結果テーブル

| # | 審査項目 | 照合基準 | 確認結果（事実） | 判定 |
| :---: | :--- | :--- | :--- | :---: |
| 1 | **自己点検記録の照合** | `04-implementation-log.md` に ①テスト結果 ②ビルド可否 ③画面確認 ④C1〜C12 実施有無が揃っていること | 4 カテゴリすべて記載あり（欠落 **`0` 件**）。ただし §3.3 の `ERRORS: 0` と `05-test-report.md` の `7.84 fps` / `1.62 ms` を裏付ける最新 `metrics.json` が未更新（重度指摘 **R1**）。またファイル行数表が実ファイル（`ReadAllLines`）と 1〜13 行差あり（軽微 **M1**）。 | 要修正（証跡） |
| 2 | **`docs/team/` 保全と差分審査** | 初回コミット `83ac4f5` の無改変、スコープ外変更・特例回避・ミニマップ/見下ろし切替混入なし | `git diff 83ac4f5 -- docs/team/` は `TEAM.md` 1 行のみ（クォータ消費定義の追記）。**ユーザー側編集の保全**であることを確認し、`04-implementation-log.md` 冒頭にも保全明記あり。`FrontlineAIController.ts` 差分は `p.y > 350` → `p.y > 630` の 1 箇所のみ（G-FP6 準拠）。`SnowPhysicsEngine.ts` / `SpacePacketEngine.ts` / `StageDataRepository.ts` / `LogisticsCraftEngine.ts` は無改変。ミニマップ・見下ろし切替モードの混入なし（DOM / ソース検索確認済）。 | 合格 |
| 3 | **設計一致：`DATA_FLOW.md`** | ツリー構造と実コード・`GameUiState` の 1 対 1 一致 | View / ViewModel / Repository / Domain 各層（`FirstPersonController`、`gl/*`、`GameUiState.player`、`selectedTool` 4 ツール、G3 無効化 `facilities: []`）が実コードと一致。ただし `FirstPersonOverlayRenderer.ts` が View 層から `SnowPhysicsEngine` を直接生成、`main.ts` ベンチ分岐が `GameUiState` を直接 mutate している点は軽微な原則乖離（**M2 / M3**）。 | 合格（軽微指摘あり） |
| 4 | **設計一致：`02-game-design.md`** | 仕組み・確定値/仮置き区分・雪の流れ一本化（G-FP1）・`game-design-principles` / `game-feel` | 確定値（温度閾値・ダメージ・雪コスト・城壁3区画・諸刃32・4/5人編成）は完全維持。仮置き値（速度 `185`、リーチ `195`、Pitch `[-1.15, 1.0]`、フルチャージ `0.85s`、初速倍率 `0.48〜1.26`、Y上限 `630`）も実装一致。G-FP1（`ammoQueue → heldBall`、弾切れ拒否、キャンセル返却、合計弾数保存）は単体テスト 8 で裏付けあり。なお右クリックの投擲/非ロック視点ドラッグ兼用による誤発射リスクは改善提案（**M4**）。 | 合格（改善提案あり） |
| 5 | **設計一致：`03-art-design.md`（描画手法・FPS）** | AP / PBR 数値、1 項目ずつ固定カメラ比較と 60 フレーム FPS 計測、体積光 10% 予算判定、DOF 見送り理由、正本値一致 | AP（`fogDensity` `0.00145/0.00235/0.00125`、彩度減衰最大 72%、コントラスト圧縮、霞カラー、ビューモデル除外）および PBR 素材数値表（新雪/濡れ雪/壁Lv.0〜3/氷玉/木箱乾燥・融解/コンクリート/布、ACES Filmic）は実装と一致。`01_baseline`〜`04_vol` PNG 4 枚・`stage_*` 2 枚の固定カメラ比較あり、AP `±0.00%` / PBR `-8.23%` / VOL `-2.52%`（SwiftShader）で `metrics.json` と一致。平面反射対象外・DOF 見送り 3 理由も明記。**ただし体積光 `STANDARD` 値が正本 `0.048 / 2層 / #dce8f5` に対し実装 `0.14 / 3層 / #f0f5ff相当` で約 2.9 倍に乖離し、晴天 `WET` (`0.085`) より濃い逆転あり（重度指摘 R2）。** | **差し戻し（R2）** |
| 6 | **設計一致：`DESIGN.md`（UI）** | 鋭角（`border-radius: 0`）・枠線なし色面・情報最小限・テーマ対応・同寸 4 ボックス・黒板スレート＋花丸 SVG | `styles.css` は `* { border-radius: 0; }`、`box-shadow` 0 件、ボタン `border: none`、テーブルは `border-collapse: separate; border-spacing: 0 2px;` で枠線完全排除。ライト/ダーク/システム連動テーマ、城壁 3 区画 HUD（開口赤警告＋Lv濃度）、同寸 4 ボックス（`repeat(4, 1fr)`, `56px`）、黒板スレート＋花丸 SVG を確認。ただし右上リンク数（設計 3 項目 vs 実装 4 項目）・ガイド初回自動表示の有無は軽微差（**M5**）。 | 合格（軽微差あり） |
| 7 | **コード品質・分割・命名** | `gl/*` 分割後の行数、命名規約、外部依存ゼロ、重複排除、単一 IIFE 衝突ゼロ | 外部 CDN / npm / 外部画像・3D モデル参照ゼロ（`index.html` SVG favicon のみ）。`gl/*` は `178〜443` 行、`FirstPersonWorldRenderer.ts` `395` 行、`FirstPersonOverlayRenderer.ts` `287` 行、`HudView.ts` `344` 行、`InputController.ts` `222` 行と適切に分割。`node --check dist/web/assets/index.js` で結合衝突ゼロ。一方 `FirstPersonController.ts` と `FrontlineAIController.ts` で弾相別 `baseSpeed` が重複定義（**M6**）。 | 合格（改善提案あり） |
| 8 | **テスト・ビルド裏付け** | `c337b67` での再ビルド・再テスト整合、既存 5 ＋ 新規 3 ＝ 8 件 pass | 本レビューで再実行し `typecheck=0`、`test=0`（既存 5＋新規 3＝**8 pass / 0 fail**、`158.439 ms`）、`build=0`、`node --check=0` を確認。`04`/`05` の記録（`161.45 ms`）と整合。**ただし `gl/*` 分割（`21:39:09〜10`）と `styles.css` 更新（`21:38:01`）が最終スクショ（`21:35:11〜16`）および `metrics.json`（`21:33:52`）より後のため、分割後の画面再確認証跡が欠けている（重度指摘 R1 に統合）。** | **差し戻し（R1）** |

---

## 3. 指摘事項一覧

### 3.1 重度指摘（差し戻し理由）

#### R1: 最終検証証跡（`screenshots/metrics.json`）の陳腐化・記録との矛盾、およびリファクタリング後の画面再確認不足
- **該当役割**: **④ 実装 / ⑤ テスト**
- **根拠・事実**:
  1. `04-implementation-log.md` §3.3 視覚検証#7 および `05-test-report.md` §2.1・§3 B5 は「最終検証で `ERRORS: 0` / `FAILED_URLS: []`」「デフォルト `vol=true`」「実プレイ時 `7.84 fps` / CPU 描画 `1.62 ms`」と記載している。しかしコミット `c337b67` の `docs/rounds/2026-12-30-first-person/screenshots/metrics.json`（更新時刻 `21:33:52`）には以下が残ったままであり、**記録とリポジトリ証跡が矛盾している**:
     - `errors`: `"console.error: Failed to load resource: the server responded with a status of 404 (Not Found)"` が **2 件残存**。
     - `play.bench.flags.volumetricLighting`: **`false`**（デフォルト `true` 採択前の状態）。
     - `play.bench.avgFps`: **`6.62`** / `avgRenderCpuMs`: **`2.48`**（`7.84 fps` / `1.62 ms` を裏付ける JSON 証跡がリポジトリに存在しない）。
  2. ファイル更新時刻を照合した結果、最終スクショ `play_final_fan.png`（`21:35:11`）・`play_final_scoop.png`（`21:35:16`）の **後** に、`styles.css`（`21:38:01`）と `GlMaterials.ts` / `WorldEnvironmentRenderer.ts` / `WorldActorsRenderer.ts` / `FirstPersonWorldRenderer.ts` の **モジュール分割リファクタリング（`21:39:09〜10`）** が行われている。`npm run typecheck` / `test` / `build` / `node --check` は分割後コードで通っている（本レビューでも再実行確認済み）が、**分割・CSS 最終編集後のブラウザ画面再確認および `metrics.json` 再生成**が記録されていない。
- **差し戻し解除条件（最小対応）**:
  - 現行 `dist/web/`（`gl/*` 分割・`styles.css` 最終修正反映済み）でヘッドレス比較＋実プレイ確認を再実行し、`screenshots/metrics.json` を最新結果（`errors: []`、`play.bench.flags.volumetricLighting: true`、最新 FPS）へ上書き保存し、`04-implementation-log.md` / `05-test-report.md` の数値と完全一致させること。
  - 必要に応じ `play_final_*.png`（または分割後確認用の代表 1〜2 枚）と `04_vol.png`（R2 で値を変更した場合）を最新状態で撮り直すこと。

#### R2: 体積光（`STANDARD`）パラメータの `03-art-design.md` 正本と実装の不一致・晴天との逆転
- **該当役割**: **③ アートデザイン / ④ 実装**
- **根拠・事実**:
  - 正本 `03-art-design.md` §4.4 では、体積光は `WET`（晴天）：`#fff6e0` / `baseOpacity = 0.085` / 3 層、`STANDARD`（薄曇り）：`#dce8f5` / `baseOpacity = 0.048` / 2 層、`POWDER`（厳寒曇天）：`#a8c2e0` / `baseOpacity = 0.028` / 2 層 と定義されている。
  - 一方、実装 `src/view/gl/GlMaterials.ts`（49〜51 行目）では `STANDARD` が **`shaftColor: [0.94, 0.96, 1.0]`（`#f0f5ff` 相当）/ `shaftOpacity: 0.14`（設計値の約 2.9 倍）/ `shaftCount: 3`** となっている。その結果、**薄曇り `STANDARD`（`0.14`）が晴天 `WET`（`0.085`）より濃い** 逆転状態が生じている。
  - `04-implementation-log.md` §3.3 視覚検証#4 に変更事実のメモはあるが、`03-art-design.md` 側の正本は未更新であり、基準（③設計書）とコードが不一致のまま残っている。
- **差し戻し解除条件（最小対応）**:
  - ③が `STANDARD` の適正値（例: 視認性優先で `0.14` 相当を採択し `WET` も整合調整するか、`0.048〜0.06` 前後へ戻すか）を確定して `03-art-design.md` §4.4 を更新し、④が `GlMaterials.ts`（必要なら `04_vol.png`）を一致させること。

---

### 3.2 軽微指摘・改善提案（差し戻し条件にはしないが次ラウンドまでに解消推奨）

| ID | 区分 | 該当箇所 | 内容 |
| :---: | :---: | :--- | :--- |
| **M1** | 軽微 | `04-implementation-log.md` §1 | 行数表が実ファイル行数（`ReadAllLines` 基準）より 1〜13 行少ない（例：`FirstPersonController.ts` 記載 `403` vs 実測 `414`、`PbrShaders.ts` 記載 `343` vs 実測 `356`、`WorldEnvironmentRenderer.ts` 記載 `434` vs 実測 `443`、`GameViewModel.ts` 記載 `720` vs 実測 `729`、`types.ts` 記載 `442` vs 実測 `443`、`main.ts` 記載 `92` vs 実測 `97`）。Windows PowerShell 5.1 の `Get-Content` による UTF-8 BOM なし改行誤解釈の影響と見られる。再提出時に正確な行数へ合わせると良い。 |
| **M2** | 軽微 | `src/main.ts` L64-75 | `?bench=1` モードで `st = viewModel.getUiState()` の `allyWalls[1]` / `enemyWalls[1]` / `effects` / `notifications` をエントリーポイント層から直接書き換えている。撮影専用分岐のため実プレイ影響はないが、`DATA_FLOW.md` §3 の「View 層は読み取り専用」原則に沿い、ベンチ初期盤面生成は `GameViewModel` の専用メソッドへ移すのが望ましい。 |
| **M3** | 軽微 | `src/view/FirstPersonOverlayRenderer.ts` L16 | View 層が Domain の `new SnowPhysicsEngine()` を直接生成して `evaluateStorageSnowball(s)` を呼んでいる。予測雪玉相は `GameViewModel` 経由で `GameUiState` へ含める構成が MVVM 原則上よりクリーン。 |
| **M4** | 改善提案 | `src/view/InputController.ts` L78-87, L128-136 | 非ロック時に右クリックが「即時チャージ投擲」と「右ドラッグ視点移動」を兼ねているため、弾薬所持中に視点を振って離すと意図せず発射してしまう可能性がある。非ロック時の視点回転は中ボタン／左ドラッグ（対象外）／`Q・E` に分離するか、一定移動量以上のドラッグを投擲キャンセル扱いにすると操作事故を防げる。 |
| **M5** | 軽微 | `03-art-design.md` §2.2, §3.3, §3.5, §5.2, §5.5 | 以下は実装の簡易化・微差として次回以降に正本または実装を揃えると良い：(a) うちわ紙面は「扁平楕円」→ 実装は角型 `box`、(b) 城壁損傷の「欠け・クラック帯・U字崩壊＋散乱ブロック」→ 実装は高さ係数変化のみ、(c) 8×3 雪セルは「連続ハイトフィールド」→ 実装は独立 `box` で採取後に黒い隙間帯が見える（`play_final_scoop.png`）、(d) 右上リンクは「最大 3 項目」→ 実装は 4 項目（`テーマ`/`操作`/`音 ON`/`タイトル`）、(e) 初回起動時ガイド自動表示は未実装（`操作` リンクからの再表示は可）、(f) 城壁視覚幅（`03-art-design.md` `146` vs 物理整合 `202`）と開幕カメラ `y=495`（`01-intake-plan.md` 初期案 `344` vs 採用 `495`）は `04-implementation-log.md` §2 で理由記載済なので正本設計書へも逆反映を推奨。 |
| **M6** | 改善提案 | `src/model/FirstPersonController.ts` L286-293 / `FrontlineAIController.ts` L969-976 | 弾相別 `baseSpeed`（`ICE: 390, OPTIMAL: 340, HEAVY: 210, else: 270`）が 2 ファイルに重複定義されている。共通ヘルパーへ集約することで保守性が高まる。 |
| **M7** | 改善提案 | `tests/snow_loader.test.ts` テスト 7 | `assert.ok(maker.id.length > 0)` の代わりに、`assert.equal(targetAlly.id, maker.id)` のように狙った保管箱が `MAKER` であることを直接検証するとテスト意図がより明確になる。 |
| **M8** | 改善提案 | `05-test-report.md` §4 | 未検証事項（実機 GPU 60 fps、物理マウス Pointer Lock 長時間操作感、Web Audio 聴感、リザルト黒板画面の実ブラウザ遷移キャプチャ、タッチ操作）を省略せず誠実に記載している点は良好。次ラウンドまたは実機確認時にリザルト画面の実ブラウザキャプチャを追加すると完全性が増す。 |

---

## 4. `docs/delegation/antigravity-lessons.md`（やらかし集）追記候補

初回ラウンドのため未作成の `docs/delegation/antigravity-lessons.md` に対し、本差し戻しから以下の 3 点を追記候補として抽出する。

1. **最終検証後のコード修正（モジュール分割・CSS 修正含む）は、証跡（`metrics.json`・スクショ）も必ず取り直す**
   - 事象：最終スクショ（`21:35`）・`metrics.json`（`21:33`）の後に `styles.css`（`21:38`）と `gl/*` 分割（`21:39`）を行い、`metrics.json` 内に修正前の `404 console.error` 2 件や旧フラグ `vol: false` が残ったまま「`ERRORS: 0`」と報告された。
   - 再発防止：コミット直前の最終コードに対して必ず機械検証と `metrics.json` 保存をセットで再実行し、報告書内の数値は必ず最新 JSON から転記する。
2. **実装中の見た目パラメータ調整（体積光強度など）は、設計書正本（`03-art-design.md`）側も同時に更新し、他ステージとの相対整合を確認する**
   - 事象：薄曇り `STANDARD` の体積光強度を `0.048` → `0.14`（3 層）へ上げた際、正本設計書が未更新のまま残り、晴天 `WET`（`0.085`）より濃く逆転した。
   - 再発防止：調整時は必ず正本設計書の該当行を更新し、同カテゴリのステージ間大小関係（晴天 ≧ 薄曇り ≧ 厳寒曇天）を点検する。
3. **PowerShell 5.1 の `Get-Content` で UTF-8（BOM なし）日本語ファイルの行数を数えない**
   - 事象：`Get-Content` により改行数が実ファイル（`ReadAllLines`）より 1〜13 行少なく記録された。
   - 再発防止：行数計測は `[System.IO.File]::ReadAllLines($path).Count` や Node/Git 由来コマンド（`git diff --stat` 等）を使用する。

---

## 5. 良かった点（維持すべき基準）

- `docs/team/TEAM.md` へのユーザー側 1 行追記を巻き戻さず正確に保全した。
- 既存仕組み（`FrontlineAIController.ts` 1 行変更のみ、その他モデル無改変）と単体テスト 8/8 pass・ビルド・単一 IIFE 結合を破綻なく完遂した。
- `DESIGN.md` のデザイン原則（`border-radius: 0`、枠線なし色面、同寸 4 ボックスボトムメニュー、ライト/ダーク/システム連動テーマ、ミニマップ・見下ろし切替なし）を非常に高い精度で実装した。
- 空気遠視・PBR・体積光それぞれの固定カメラ比較画像（`01_baseline`〜`04_vol`）は視覚差が極めて明瞭であり、DOF 見送り理由・未検証事項の明記も誠実。
- `gl/*` モジュール分割により、`FirstPersonWorldRenderer.ts` 肥大化を解消して見通し良く整理した。

---

**次アクション**: R1（④・⑤）・R2（③・④）を最小修正のうえ、⑥へ再レビュー提出すること。R1・R2 解消を確認でき次第、⑦（報告書コミット＆Muse 宛メール送信）へ進行可能。
