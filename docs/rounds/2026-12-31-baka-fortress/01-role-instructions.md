# ① 各役割への指示書（馬鹿ゲー化：要塞×無法雪玉ラウンド）

正本ルールは `docs/team/TEAM.md` および各 `role-*.md`、本計画は `01-intake-plan.md` に従う。

---

## ② ゲームデザイン への指示
- **参照**: `docs/team/role-2-game-design.md`, `docs/team/skills/game-design-principles.md`, `01-intake-plan.md`, `src/model/types.ts`, `src/model/FrontlineAIController.ts`, `src/model/SnowPhysicsEngine.ts`, `src/repository/StageDataRepository.ts`
- **完成形の例**:
  - `02-game-design.md`: 要塞スタイル3種テーブル（確定値/仮置き明記）、配置5枠特性、無法ペイロード4種（雪コスト・CD・自律/任意）、空間物質場による創発相性モデル（数式と根拠）、設計原則の適用/見送り記録、game-feel 設計、計測イベント設計。
  - `02-screen-structure.md`: 常設棚卸しリスト全項目（起動/ローディング、タイトル・編成、操作ガイド、設定、本編HUD、**戦略画面［時間停止オーバーレイ］**、ポーズ、リザルト、クレジット・ライセンス・AI開示、エラー・復帰状態）の一覧・役割・遷移・必須要素・見送り理由。
- **やらないこと**: 見た目・描画手法・SE波形の決定（③の担当）、実装コードの変更、相性表のハードコード指定。

## ③ アート・サウンド への指示
- **参照**: `docs/team/role-3-art-design.md`, `docs/team/skills/graphics-techniques.md`, `docs/team/DESIGN.md`, `01-intake-plan.md`, `src/view/gl/GlMaterials.ts`, `src/view/gl/PbrShaders.ts`, `src/view/SoundSynthesizer.ts`
- **完成形の例**:
  - `03-art-design.md`: 必須3基礎（光源設計：色温度・灯数、SS影：SSAO＋Contact Shadowsのタップ数・半径・バイアス、SSR：氷と溶け水の roughness/reflectivity・レイマーチ手順）、過剰要塞化 `Stage 0〜5` の3D造形（視線高44を跨ぐ高架氷アーチ高64〜115含む）、無法4種工作3D造形、戦略画面・編成UIの `DESIGN.md` 色面仕様、`?visualStep=0..4` 比較手順。
  - `03-sound-design.md`: 既存SE＋新規SE（戦略開閉・配置変更・チャージ完了・無法4種）の鳴動条件・合成パラメータ・音量バランス方針、時間停止中の制御。
- **やらないこと**: ゲームルール・コスト数値の決定（②の担当）、マット単色での氷/溶け水妥協、体積光ステージ順 `WET > STANDARD > POWDER` の逆転（L2）、実装コードの変更。

## ④ アーキテクチャ への指示
- **参照**: `docs/team/role-4-architecture.md`, `DATA_FLOW.md`, `01-intake-plan.md`, ②③の全成果物、`scripts/build-web.mjs`
- **完成形の例**:
  - `04-architecture.md`: MVVM + Repository 境界図、正本データの単一配置（`FortressStyleCatalog.ts` / `PayloadFieldEngine.ts` / `GameViewModel.ts`）、新規/変更ファイルの分割計画（1ファイル300行目安・単一IIFEバンドラ互換規約）、既存8テストを壊さない移行手順、MRT 1パス＋SSAO/ContactShadow/SSR 1パスで 60fps 予算を守る描画アーキテクチャ。
- **やらないこと**: 実装コードの作成、既存構造の全面作り直し、相性表・重複正本の導入。

## ⑤ 実装 への指示
- **参照**: `docs/team/role-5-implementation.md`, `docs/delegation/antigravity-lessons.md`, ②③④の成果物、`DATA_FLOW.md`
- **仕様としてのテスト**:
  - 既存8テスト（`tests/snow_loader.test.ts`）がすべてPASS。
  - 新規テスト（`tests/baka_fortress.test.ts`）で要塞スタイル3種・敵スタイル変化、戦略画面時間停止＆配置変更制限、必殺技4種（コスト・CD・氷条件・自律/任意）、連続物理創発（火炎: 雪融解 ≥ 氷融解×2.5、爆薬: 氷破砕 ≥ 雪破砕×3.0、子犬: 雪摂食 >> 氷摂食）がPASS。
- **やらないこと**: 相性表ハードコード、`export { ... }` / `export default` の使用、`docs/team/**` の変更、自己点検記録なしでの完了扱い。

## ⑥ テスト への指示
- **完成形の例**: `06-test-report.md` と `screenshots/`（`v00`〜`v04`, `play_01`〜`play_05`, `metrics.json`）。最終コード修正後にフル再生成し（L1）、実機 RTX 4060 / 1280×720 で全ステップ `30fps` 以上・`60fps` 目標、`errors: []`、`failedUrls: []`、SSR ON/OFF 反射画素差分、`DESIGN.md` 監査値を記録する。
- **やらないこと**: テスト側でのバグ修正、未実施確認の「確認済み」記載。

## ⑦ レビュー への指示
- **参照**: `docs/team/role-7-review.md`, `docs/delegation/antigravity-lessons.md`, ①〜⑥の全成果物
- **完成形の例**: `07-review-result.md`（判定：合格／差し戻し、自己点検4項目照合、差分審査、②③④設計一致・SSR実反射目視確認、性能予算照合、コード品質評価、差し戻し理由またはやらかし集追記候補）。
- **やらないこと**: 自分でコードを直して合格にすること、記録欠落の見逃し。

## ⑧ ビルド／配布 への指示
- **完成形の例**: `08-release-record.md`（`dist/web/`・`dist/win-64/SnowLoader.exe` ビルドと起動確認、ライセンス・権利・AI開示チェック結果、完了タグ付与、`git push origin main` およびタグ反映確認）。
- **やらないこと**: ビルドエラーの自己修正（⑤へ戻す）、push 確認省略。

## ⑨ 報告 への指示
- **完成形の例**: `docs/delegation/metrics-ledger.md`（**クォータ消費を `transcript.jsonl` 実測数値で記録**、検収通過成果物あたり消費算出）、`docs/baka-fortress-report-2026-12-31.md` コミット＆Push、`k1031oct2000@muse.ai` 宛メール（件名 `[SNOW LOADER] 馬鹿ゲー化ラウンド報告`）送信。
- **やらないこと**: 定性表現のみのクォータ記載、未検証事項の省略、複数成果物の混載。
