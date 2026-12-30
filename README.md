# SNOW LOADER（一人称視点・クラス対抗 雪合戦パワーディフェンス）

『RULER FLICK』の「シュール学園」冬の校庭決戦を舞台にした、**一人称視点（WebGL2 3D）のクラス対抗・雪合戦タワーディフェンス（兵站管理 × 温度・相転移物理シミュレーション）** です。

プレイヤーは自陣の校庭に立ち、城壁 3 区画越しに相手クラスと向き合います。フィールドの雪を集めて仲間ひとりひとりの個人保管木箱へ配り、**手でこすって温める（溶かす）／うちわで扇いで冷ます（溶けた雪を凍らせる）** 温度管理で戦況を動かしながら、完成した雪玉を自ら **チャージ投擲** して敵城壁の開口部や雪の城を狙います。

## 現在の状態

- 2026-12-30（第2回ラウンド）: 役割分担チーム制（`docs/team/TEAM.md`）2回目として、ゲームの仕組み・数値を完全に維持したまま **工作素材様式の写実性最大化＋描画最適化** を実装（12 素材プロシージャル PBR［Cavity AO / 局所 Roughness / Charlie Sheen］・連続ハイトフィールド雪面・竹骨和紙小判型うちわ・塗装剥がれスコップ・毛糸手袋・学校備品・1024px 5-tap PCF 太陽ソフトシャドウ・静的バッチ/カリング/2段階LOD/ダーティ間引き/動的DPR）。詳細は [docs/rounds/2026-12-30-craft-realism/](./docs/rounds/2026-12-30-craft-realism/) を参照。
- 2026-12-30（第1回ラウンド）: 見下ろし視点を **一人称視点（WebGL2 3D＋空気遠視＋PBR）へ完全置換**。詳細は [DATA_FLOW.md](./DATA_FLOW.md)・[DEVELOPMENT_PLAN.md](./DEVELOPMENT_PLAN.md)・[docs/rounds/2026-12-30-first-person/](./docs/rounds/2026-12-30-first-person/) を参照。

## コア機能（現行維持＋一人称化）

1. **完全一人称視点と城壁 3 区画 HUD**
   * プレイ中ずっと一人称視点（見下ろし切替なし・ミニマップなし）。
   * 全体把握は、画面上部の **城壁 3 区画ステータス HUD**（自軍・敵軍それぞれの左・中・右の耐久／強化 `Lv.0〜3`／開口警告＋城耐久）で代替。
   * 描画は標準 WebGL2（外部依存ゼロ）で **空気遠視（Atmospheric Perspective）** と **PBR（物理ベース質感）** を搭載。UI は `docs/team/DESIGN.md`（鋭角・枠線なし色面・ライト/ダーク/システムテーマ切替）に準拠。
2. **クラス対抗・投げ合いディフェンス（2段構え）**
   * 対戦は「〇年△組」同士（例: `3年2組` vs `3年1組`）。
   * 4 人版／5 人版の役割分担（投げる係・作る係・城壁を作る係・城壁を強化する係）を維持。
3. **雪の流れの一本化・個人保管場所・温度管理**
   * 流れ: **フィールドの雪 → プレイヤーが集める → 各自の保管木箱へ配る → 作る係が玉にする → 投げる係（またはプレイヤーが引き取って）投げる**。
   * **こする** と摩擦熱と温度が上昇し `1.6℃` 以上で融解（`MELTED`）、一度溶けた雪を **うちわで扇いで** `-1.0℃` 以下に冷ますと凍結（`FROZEN_ICE` → 諸刃の `ICE` 玉）。未溶解雪は冷やしても凍らない。
4. **氷玉（反則廃止・諸刃仕様）**
   * 最高威力・高貫通の切り札だが、射線上の自軍城壁に当たると実ダメージ（`32`）が入る。

## 操作方法（マウス／キーボード）

* **歩行移動**: `WASD` または矢印キー（`↑↓←→`）
* **視点移動**: キャンバスクリックでマウス視点（Pointer Lock）。解除中・非対応時は右ドラッグ（または `Q`/`E` キー）で回転
* **`[1] 雪かき・配布`**: 雪セル（8×3）を見て左クリックで収集、個人保管木箱を見て左クリックで配布
* **`[2] こする`**: 個人保管木箱を見て左クリック（押下継続可）で加温・融解
* **`[3] 扇ぐ`**: 個人保管木箱を見て左クリック（押下継続可）で冷却・凍結
* **`[4] 狙って投げる`**: 左クリック（または他ツール中の **右クリック / `Space` / `F`**）長押しでチャージ、離して発射（弾切れ時は投擲不可）
* ※タッチ操作（視点スワイプ・仮想移動パッド等）は次ラウンド送り。

## アーキテクチャ

MVVM（Model-View-ViewModel）+ Repository パターン。

```text
src/
├─ model/
│  ├─ types.ts                 # 城・城壁・役割・個人保管場所・一人称 State 型定義
│  ├─ DeterministicPrng.ts     # 決定論的疑似乱数生成器
│  ├─ FirstPersonController.ts # 一人称歩行・視点回転・視線レイキャスト・チャージ投擲
│  ├─ SpacePacketEngine.ts     # 空間パケット（温湿度・積雪・吹雪）・保管箱領域定義
│  ├─ SnowPhysicsEngine.ts     # 運搬雪・保管場所の融解/凍結状態遷移・相転移評価
│  ├─ LogisticsCraftEngine.ts  # 旧設備エンジン（G3 方針でコード保持・無効化）
│  └─ FrontlineAIController.ts # 役割分担AI・敵簡易兵站AI・弾道・諸刃氷玉・城壁/城判定
├─ repository/
│  └─ StageDataRepository.ts   # クラス対抗3ステージ定義・差し替え・ベストスコア保存
├─ viewmodel/
│  └─ GameViewModel.ts         # ゲームループ・一人称操作・兵站操作・勝敗判定
└─ view/
   ├─ gl/
   │  ├─ Mat4.ts                     # 4x4 行列・投影ユーティリティ
   │  ├─ PbrShaders.ts               # WebGL2 GLSL 300 es シェーダー（AP / PBR / 体積光）
   │  ├─ ProceduralTextures.ts       # 雪・氷・木・コンクリートのプロシージャル法線/質感
   │  ├─ GlMaterials.ts              # ステージパレット・PBRマテリアル変換ユーティリティ
   │  ├─ SceneMeshes.ts              # 基本プリミティブメッシュ生成
   │  ├─ WorldEnvironmentRenderer.ts # 雪原・動的8×3雪セル・校舎・城・城壁・保管木箱
   │  └─ WorldActorsRenderer.ts      # 近距離3Dキャラ・弾・エフェクト・一人称手と腕
   ├─ FirstPersonWorldRenderer.ts    # WebGL2 一人称 3D 統括レンダラー＆ベンチ計測フック
   ├─ FirstPersonOverlayRenderer.ts # 2D 照準・チャージ・投影ラベル・吹雪オーバーレイ
   ├─ InputController.ts            # Pointer Lock/ドラッグ視点・WASD・4ツール・チャージ入力
   ├─ HudView.ts                    # 城壁3区画HUD・同寸4ボックス・テーマ切替・リザルト
   ├─ SoundSynthesizer.ts           # Web Audio API 効果音合成
   ├─ GameCanvasRenderer.ts / SnowScenery.ts / FacilityPainter.ts # レガシー参照保持（未使用）
```

## 起動方法

```powershell
npm run typecheck  # TypeScript 型チェック
npm test           # 単体テスト実行
npm run build      # Web バンドルビルド（dist/web/）
npm run serve      # ローカルサーバー起動（http://127.0.0.1:8080）
```
