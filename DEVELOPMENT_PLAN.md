# DEVELOPMENT_PLAN.md（SNOW LOADER 開発計画）

企画仕様書「本格雪合戦・雪玉供給係（SNOW LOADER）」に基づき、テスト版プロトタイプを3フェーズで段階構築します。

---

## 開発方針

* **Data-Flow Driven**: 実装に先立ち [DATA_FLOW.md](./DATA_FLOW.md) を定義し、全モジュールの入出力をツリー構造に一致させる。
* **MVVM + Repository 厳守**:
  * `StageDataRepository`: ステージ設定・設備カタログ・スコア永続化
  * `GameViewModel` + `GameUiState`: 画面状態・操作イベント・ゲームループの統括
  * `View` 層: 描画・入力取得・効果音再生のみを担い、物理・勝敗ロジックを持たない
* **ゼロ依存テスト版ビルド**: 外部パッケージのダウンロードに依存せず、TypeScript（ES Modules）＋ HTML5 Canvas ＋ Web Audio API ＋ Node.js 標準テストランナーで即座に検証・プレイ可能な構成とする。

---

## フェーズ別タスク一覧

| フェーズ | 対象範囲 | 主な成果物 | 完了条件 |
| :--- | :--- | :--- | :--- |
| **Phase 0: 設計** | 仕様整理・データフロー設計 | `README.md`, `DEVELOPMENT_PLAN.md`, `DATA_FLOW.md` | 全データフローとMVVM責務の確定 |
| **Phase 1: 空間・AI基盤** | 2層構造フィールド・PRNG・前線AI対戦 | `types.ts`, `DeterministicPrng.ts`, `FrontlineAIController.ts` | 味方AIと敵AIが前線で自律対戦し、供給された雪玉で攻撃できる |
| **Phase 2: 物理・相転移** | 空間パケット・摩擦熱圧縮・吹雪・雪壁 | `SpacePacketEngine.ts`, `SnowPhysicsEngine.ts` | パウダースノー／ベチャ雪の相転移（崩れ・極上・氷玉）と吹雪変動が機能する |
| **Phase 3: 設備・UI・検証** | 3ステージ・自動化設備・2層Canvas UI・テスト | `LogisticsCraftEngine.ts`, `StageDataRepository.ts`, `GameViewModel.ts`, `view/*`, `tests/*` | 3ステージ＆設備4種（製造機・転がしレーン・ストーブ・扇風機）＋雪壁が動作し、ビルド・単体テストが全件パス |

---

## テスト版検証チェックリスト

* [ ] TypeScript コンパイルエラーがゼロであること（`npm run build`）
* [ ] 物理相転移テスト（パウダースノー摩擦熱固化、ベチャ雪の氷玉相転移、適正密度判定）がパスすること
* [ ] 戦場反映テスト（過重の飛距離不足、軽量の横風ドリフト、極上玉のノックバック、氷玉の反則退場ゲームオーバー）がパスすること
* [ ] スコア計算式 `(敵撃破数 × 500) + (平均品質スコア[0..100] × 20) + ノーダメージ・無反則ボーナス` が仕様通りであること
* [ ] ブラウザ上で操作（雪かきドラッグ・長押し圧縮・フリックトス・雪壁構築・設備設置）が直感的に機能すること
