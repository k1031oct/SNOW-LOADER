# ⑧ ビルド／配布記録（馬鹿ゲー化：要塞×無法雪玉ラウンド）

- **日付**: 2027-01-02（ラウンドディレクトリ: `2026-12-31-baka-fortress`）
- **担当**: ⑧ ビルド／配布（`docs/team/role-8-release.md` 準拠）
- **入力**: `07-review-result.md`（判定: **合格**、差し戻しなし）
- **版数／タグ**:
  - アプリケーション版数: **`v0.1.0`**（`package.json` 準拠）
  - 開始前保全タグ（注釈付き）: **`pre-baka-round`** → `90eb355`（`docs/team/` 9役新正本パック）
  - 本ラウンド完了タグ（注釈付き）: **`baka-round-2026-12-31`**（本配布記録を含む検収合格コミットへ付与・`origin` へ push）
- **配布先**: ローカル配布ビルド（`dist/web/`, `dist/win-64/SnowLoader.exe`）＋ GitHub `origin`（`k1031oct/SNOW-LOADER` `main` ブランチ＆両タグ反映）。itch.io 等の外部公開アップロードは本ラウンド指示で未指定のため実施しない。

---

## 1. ビルド成果物と実測サイズ

- **Web ビルドコマンド**: `npm run build`（`scripts/build-web.mjs`）→ **PASS**
- **Windows スタンドアロンビルドコマンド**: `npm run build:win`（`scripts/build-win.mjs`, `.NET 10` + `WebView2 1.0.2903.40`, `--self-contained true`）→ **PASS（終了コード 0）**
  - 備考: `dotnet publish` 時に既存の `Microsoft.Web.WebView2.Wpf.dll` 参照に由来する `WindowsBase` バージョン競合警告（`MSB3277`）が出力されたが、ビルド・起動ともに正常完了（既存構成由来のため本ラウンドでは変更せず）。

| 成果物 | パス | 実測サイズ | 構文／整合確認 |
| :--- | :--- | :---: | :--- |
| Web HTML | `dist/web/index.html` | `14,943 bytes` | 生成確認済み |
| Web JS（単一IIFE） | `dist/web/assets/index.js` | `431,519 bytes` | `node --check` **PASS（EXIT 0）** |
| Web CSS | `dist/web/assets/styles.css` | `20,614 bytes` | 生成確認済み |
| Windows 実行ファイル | `dist/win-64/SnowLoader.exe` | `52,134,481 bytes`（**49.72 MB**） | 生成・起動確認済み |
| OSS ライセンス表記 | `dist/win-64/LICENSE.txt`（およびルート `LICENSE.txt`） | `1,384 bytes` | 生成確認済み |

---

## 2. 起動確認結果（通し確認）

| 対象 | 検証方法 | 結果 |
| :--- | :--- | :---: |
| **Web バンドル (`dist/web/`)** | Chrome Headless + D3D11 実機 **NVIDIA GeForce RTX 4060**（`1280×720`）で `?visualStep=0..4`・3ステージ・タイトル→開戦→戦略画面（時間停止）→クレジット/AI開示画面を通し検証（`metrics.json`: `2027-01-02T14:55:44.172Z`） | **PASS**（`errors: []`, `failedUrls: []`, `59.99〜60.03 fps`） |
| **Windows スタンドアロン (`dist/win-64/SnowLoader.exe`)** | `Start-Process` 起動 → 3秒待機して生存判定 → `Stop-Process` でクリーン終了 | **PASS**（`ExeAlive=True PID=33672 ExitCode=RUNNING`、即時クラッシュなし） |

---

## 3. 配布前チェック（権利・ライセンス・AI開示）

| チェック項目 | 結果 | 詳細・根拠 |
| :--- | :---: | :--- |
| **外部画像・3D・テクスチャ素材** | **PASS（問題なし）** | 12素材（サブ種別含む16テクスチャペア）PBR、全3Dメッシュ（過剰要塞・無法ペイロード4種・工作小物）、アプリアイコン（`desktop/app.ico`）すべて**100%プロシージャル生成**。外部 CC0 / 商用アセットの同梱ゼロ。 |
| **外部音声素材** | **PASS（問題なし）** | 全26種の効果音は Web Audio API によるプロシージャル合成のみ（`07-review-result.md` にて `.mp3/.wav/.ogg/fetch/data:audio` 混入ゼロ確認済み）。 |
| **OSS ランタイム帰属表示** | **PASS** | `Microsoft.NETCore.App / System.Windows.Forms`（**MIT License**）および `Microsoft.Web.WebView2 1.0.2903.40`（**BSD-style Redistribution License**）を `LICENSE.txt`・`dist/win-64/LICENSE.txt` およびゲーム内クレジット画面 `#credits-overlay`（`play_05_credits_ai.png`）の双方に記載済み。 |
| **AI 利用開示要件** | **PASS** | ゲーム内クレジット画面 `#credits-overlay`（タイトル画面＆戦略画面の双方から到達可能）に「設計文書・コード実装・プロシージャル描画アルゴリズムの制作補助に生成AIを使用。第三者著作物・外部学習画像・音声アセットは同梱していません。」と明記済み。 |
| **`docs/team/**` 無改変** | **PASS** | `git diff pre-baka-round -- docs/team/` = **0行**。 |
| **不要・機密ファイル混入なし** | **PASS** | `dist/` / `dist-test/` / `desktop/publish_out/` は管理外（`git status` 確認済み）。秘密鍵・APIトークンのハードコードなし。 |

---

## 4. PC 同期・Git Push・タグ反映記録

- **リモート**: `origin`（`k1031oct/SNOW-LOADER`）
- **コミット・タグ反映手順**:
  1. 本ラウンド全成果物（コード・テスト・設計・実装/テスト/レビュー/配布記録・スクリーンショット）を `main` へ日本語コミットメッセージでコミット。
  2. 注釈付きタグ `baka-round-2026-12-31` を付与。
  3. `git push origin main` および `git push origin pre-baka-round baka-round-2026-12-31` を実行。
  4. 続く ⑨ 工程で `metrics-ledger.md` および `docs/baka-fortress-report-2026-12-31.md` をコミット＆最終 `git push origin main` し、`HEAD === origin/main`・`git status` clean・`git ls-remote --tags origin` での両タグ存在を確認する（push漏れ再発防止）。
