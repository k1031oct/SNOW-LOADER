# ④ アーキテクチャ設計書（馬鹿ゲー化：要塞×無法雪玉ラウンド）

- **対象タイトル**: `SNOW LOADER`（一人称視点・クラス対抗 雪合戦パワーディフェンス）
- **担当役割**: ④ アーキテクチャ（`docs/team/role-4-architecture.md`）
- **作成日**: 2026-12-31
- **基点コミット**: `90eb355`（保全タグ `pre-baka-round`）
- **入力正本**: `DATA_FLOW.md`, `scripts/build-web.mjs`, `01-intake-plan.md`, `01-role-instructions.md`, `02-game-design.md`, `02-screen-structure.md`, `03-art-design.md`, `03-sound-design.md`, `src/model/types.ts`, `src/viewmodel/GameViewModel.ts`, `src/view/FirstPersonWorldRenderer.ts`, `src/view/HudView.ts`, `src/view/InputController.ts`, `src/view/SoundSynthesizer.ts`, `src/repository/StageDataRepository.ts`
- **役割境界**: 本書はモジュール構成・正本データ配置・データフロー・分割方針・単一 IIFE 互換規約・移行手順・描画パイプライン構造・②③間不整合の統一確定を定義する。ゲームバランス数値の決定（②）、見た目／波形設計（③）、コード実装およびルート `DATA_FLOW.md` 本体の編集（⑤）は行わない。

---

## 1. MVVM + Repository モジュール構成・境界・依存方向

既存の MVVM + Repository 構造（`90eb355`）を正として維持し、新規の要塞スタイル・配置5枠・空間物質場・無法ペイロード4種・戦略画面・MRT/SSR パイプラインを**責務別の薄い追加モジュール**として載せる。全面作り直しは行わない。

### 1.1 全体依存方向図（循環 `import` 禁止）

```mermaid
flowchart TD
    Main["src/main.ts (起動・ループ結線)"]

    subgraph ViewLayer["View 層 (DOM / 入力 / WebGL2 / Web Audio)"]
        Input["InputController.ts"]
        Hud["HudView.ts"]
        StratView["StrategyOverlayView.ts [新規]"]
        SpecView["SpecialStripView.ts [新規]"]
        SecView["SecondaryOverlaysView.ts [新規]"]
        Overlay["FirstPersonOverlayRenderer.ts"]
        Sound["SoundSynthesizer.ts"]
        World["FirstPersonWorldRenderer.ts"]

        subgraph GlLayer["View/GL サブ層"]
            Gbuf["GbufferPassController.ts [新規]"]
            PostSh["PostProcessShaders.ts [新規]"]
            PbrSh["PbrShaders.ts"]
            Mat["GlMaterials.ts"]
            LightCol["PointLightCollector.ts [新規]"]
            EnvRen["WorldEnvironmentRenderer.ts"]
            FortRen["FortressRenderer.ts [新規]"]
            ActRen["WorldActorsRenderer.ts"]
            PayRen["PayloadActorsRenderer.ts [新規]"]
            Meshes["SceneMeshes.ts / CraftMeshes.ts / SnowFieldMesh.ts"]
            Tex["ProceduralTextures.ts / CraftTextureRecipes.ts"]
        end
    end

    subgraph VmLayer["ViewModel 層 (状態統括・不変スナップショット)"]
        Vm["GameViewModel.ts"]
        Tel["TelemetryRingBuffer.ts [新規]"]
    end

    subgraph RepoLayer["Repository 層 (永続化・設定供給)"]
        Repo["StageDataRepository.ts"]
    end

    subgraph ModelLayer["Model / Domain 層 (純粋計算・DOM/WebGL 非依存)"]
        Types["types.ts"]
        FortCat["FortressStyleCatalog.ts [新規]"]
        PayField["PayloadFieldEngine.ts [新規]"]
        SpecCtrl["SpecialPayloadController.ts [新規]"]
        SnowPhys["SnowPhysicsEngine.ts"]
        Space["SpacePacketEngine.ts"]
        FpCtrl["FirstPersonController.ts"]
        Ai["FrontlineAIController.ts"]
        Prng["DeterministicPrng.ts"]
    end

    Main --> Repo
    Main --> Vm
    Main --> Input
    Main --> Hud
    Main --> Sound
    Main --> World
    Main --> Overlay

    Input --> Vm
    Input --> Sound
    Hud --> Vm
    Hud --> StratView
    Hud --> SpecView
    Hud --> SecView
    StratView --> Vm
    SpecView --> Vm
    SecView --> Vm
    Sound -.型のみ.-> Vm
    Overlay --> Types

    World --> Gbuf
    World --> PbrSh
    World --> Mat
    World --> LightCol
    World --> EnvRen
    World --> FortRen
    World --> ActRen
    World --> PayRen
    World --> Meshes
    World --> Tex
    Gbuf --> PostSh
    EnvRen --> FortRen
    FortRen --> PayField
    FortRen --> FortCat
    FortRen --> Mat
    PayRen --> Mat
    ActRen --> Mat
    LightCol --> Types

    Vm --> Repo
    Vm --> Tel
    Vm --> FortCat
    Vm --> PayField
    Vm --> SpecCtrl
    Vm --> SnowPhys
    Vm --> Space
    Vm --> FpCtrl
    Vm --> Ai
    Vm --> Prng

    Repo --> FortCat
    Repo --> Types
    Ai --> SnowPhys
    Ai --> PayField
    Ai --> FortCat
    SpecCtrl --> PayField
    SpecCtrl --> FortCat
    PayField --> FortCat
    FortCat --> Types
    SnowPhys --> Types
    Space --> Types
    FpCtrl --> Space
    FpCtrl --> Types
```

### 1.2 レイヤー境界・禁止事項

| 階層 | 許可される依存先 | 禁止事項 |
| :--- | :--- | :--- |
| **Model / Domain**（`src/model/**`） | `src/model/**` のみ（DAG 厳守） | DOM・`window`・`localStorage`・WebGL・Web Audio・ViewModel への依存。相性表（ペイロード種×素材種別テーブルや分岐）の保持。 |
| **Repository**（`src/repository/**`） | `src/model/types.ts`, `src/model/FortressStyleCatalog.ts` | DOM 操作、ゲームループ処理、View 層への依存。 |
| **ViewModel**（`src/viewmodel/**`） | `src/model/**`, `src/repository/**`, `TelemetryRingBuffer.ts` | DOM・Canvas・WebGL・`localStorage` 直接アクセス（永続化は必ず `StageDataRepository` 経由）。 |
| **View / Sound**（`src/view/**`） | `GameViewModel`（公開アクションと購読のみ）、`src/model/types.ts`、純粋な参照関数（`FortressStyleCatalog`・`PayloadFieldEngine` の導出値読取・`SpacePacketEngine` 座標） | ゲーム状態の直接書き換え、`localStorage` 直接読み書き、シミュレーション計算（ダメージ・融解量・CD 減算）の複製。 |
| **View / GL**（`src/view/gl/**`） | `src/view/gl/**`、読取専用 `GameUiState` と純粋導出関数（`deriveWallPhysicsPf`, `getFortressStyleFs` 等） | `GameViewModel` の保持、ゲーム状態の書き換え、マット単色の氷・溶け水フォールバック。 |

---

## 2. 正本データ・正本計算の単一配置表（重複禁止）

| 情報／計算 | 唯一の正本ファイル（Single Source of Truth） | 主な公開 API（例） | 他モジュールでの扱い（重複禁止） |
| :--- | :--- | :--- | :--- |
| **コア型定義・UI状態型** | `src/model/types.ts` | `FortressStyleId`, `FortressSlotSpec`, `SpecialPayloadKind`, `ActivePayload`, `WallPhysicsMetrics`, `UserPrefs`, `GameUiState` ほか | 各層は `types.ts` から `import` し、ローカル再定義を禁止 |
| **要塞スタイル3種・配置5枠（計15枠）・実効倍率合成** | `src/model/FortressStyleCatalog.ts` [新規] | `FORTRESS_STYLES_FS`, `STAGE_ENEMY_STYLE_MAP_FS`, `getFortressStyleFs()`, `getSlotSpecFs()`, `resolveUnitSlotMultipliersFs()` | `HudView`・`StrategyOverlayView`・`FortressRenderer`・`FrontlineAIController` はすべてここから参照。座標・係数の直書き禁止 |
| **空間物質場4変数・導出物性 ($\epsilon, \kappa, \beta, H$)・物理入力応答・再凍結/排水・要塞化スコア $F$** | `src/model/PayloadFieldEngine.ts` [新規] | `initWallMaterialPf()`, `syncWallMassWithHpPf()`, `deriveWallPhysicsPf()`, `applyHeatFluxPf()`, `applyBlastPressurePf()`, `applyScoopFluxPf()`, `applyCoolPulsePf()`, `stepWallFieldPf()`, `computeFortressScorePf()`, `updateFortressStagePf()` | `StrategyOverlayView` の戦況分析数値も `FortressRenderer` の氷ブレンド/溶け水面積も、**必ず `deriveWallPhysicsPf()` と `wall.*Mass` の読取のみ**で表示。独自計算禁止 |
| **無法ペイロード4種スペック（コスト/CD/割当）・2系統発動判定・活動エンティティ更新** | `src/model/SpecialPayloadController.ts` [新規] | `SPECIAL_PAYLOAD_SPECS_SC`, `assignUnitPayloadsSc()`, `canFireSpecialSc()`, `tryTriggerSpecialSc()`, `stepPayloadsSc()` | 物理場への作用は `PayloadFieldEngine` への物理量（`heatFlux`, `blastPressure`, `snowScoopFlux`, `coolPulse`）投入のみ。相性分岐禁止 |
| **既存雪温湿度・融解/凍結判定** | `src/model/SnowPhysicsEngine.ts` | `rubStorage()`, `fanStorage()`, `craftSnowballFromStorage()`（既存維持） | `FREEZE_TEMP_C = -1.0` / `MELT_TEMP_C = 1.6` を `PayloadFieldEngine` 側でも `import` して共有し、閾値二重管理を禁止 |
| **既存対戦AI・通常弾道・城壁2段構え** | `src/model/FrontlineAIController.ts` | `createBattlefield()`, `step()`, `applySlotAssignments()`（小拡張） | 初期壁作成・壁構築・壁強化・通常弾被弾直後に `syncWallMassWithHpPf()` を呼び出し、`hp` と質量を単一整合 |
| **ゲーム進行統括・時間停止ガード・`SoundCue` 発火** | `src/viewmodel/GameViewModel.ts` | `setStrategyOpen()`, `assignUnitToSlot()`, `setUnitAutoFire()`, `triggerUnitSpecial()`, `updatePrefs()`, `markGuideSeen()`, `tick()`, `getUiState()` | View 層から `tick()` 抑止や配置スワップを行わず、必ず ViewModel 公開メソッド経由で実行 |
| **ローカル観測イベント記録** | `src/viewmodel/TelemetryRingBuffer.ts` [新規] | `record()`, `getSnapshot()`, `clear()` | `02-game-design.md` §8.1 の8イベントをメモリ上リングバッファ（上限200件）へ記録。外部送信なし |
| **ステージ設定・`localStorage` 永続化** | `src/repository/StageDataRepository.ts` | `getStages()`, `createStageConfig()`, `loadHighScores()`, `saveHighScore()`, `loadPrefs()`, `savePrefs()` | `localStorage` キー `snow_loader_power_defense_high_scores_v1` と `snow_loader_prefs_v1` を触る唯一のファイル |
| **戦略画面（時間停止オーバーレイ）描画** | `src/view/StrategyOverlayView.ts` [新規] | `render(state)`, `isOpen()` | 配置5枠操作・戦況分析・`autoFire` 切替・ポーズ統合導線を担当。表示数値は正本読取専用 |
| **必殺技ストリップ（`.special-btn`）描画** | `src/view/SpecialStripView.ts` [新規] | `render(state)` | `.tool-btn`（4個厳守）とは別クラス・別帯で管理 |
| **起動ローディング・初回ガイド・設定・クレジット/AI開示・WebGL2エラー** | `src/view/SecondaryOverlaysView.ts` [新規] | `renderLoading()`, `renderError()`, `openOverlay()`, `closeOverlay()`, `syncPrefs()` | サブ画面開閉と `data-mode` 統括（`HudView` と単一協調） |
| **PBR マテリアル＆`reflectivity` 正本・体積光ステージ順** | `src/view/gl/GlMaterials.ts` | `GL_STAGE_PALETTES`, `MaterialSpec`（`reflectivity?` 追加） | 紙/段ボール/雪/布の `reflectivity = 0.0`、氷/溶け水の `reflectivity`、および体積光 **`WET > STANDARD > POWDER`（L2）** の唯一の正本 |
| **MRT/Forward 共通 PBR シェーダー** | `src/view/gl/PbrShaders.ts` | `PBR_VERT_SRC`, `PBR_MRT_FRAG_SRC`, `PBR_FWD_FRAG_SRC` ほか | GLSL 本体を共通関数文字列から 1 箇所で生成し、2出力 MRT 版と 1出力 Forward 版のロジック重複を禁止 |
| **SSAO + Contact Shadows + SSR 合成シェーダー** | `src/view/gl/PostProcessShaders.ts` [新規] | `SS_COMPOSITE_VERT_SRC`, `SS_COMPOSITE_FRAG_SRC` | 8-tap SSAO・12-step CS・20-step SSR + 4-step 二分探索・Fresnel・波紋・早期スキップ・ACES を単一パス定義 |
| **MRT G-Buffer FBO & `drawBuffers` 制御** | `src/view/gl/GbufferPassController.ts` [新規] | `ensureBuffers()`, `beginGbufferPass()`, `runCompositeAndBlitDepth()`, `getStats()` | `EXT_color_buffer_float` 判定、`RGBA8` フォールバック、`checkFramebufferStatus`、深度 `blitFramebuffer` を一括管理 |
| **暖色ポイントライト優先収集（最大6灯）** | `src/view/gl/PointLightCollector.ts` [新規] | `collectPointLightsPl()` | 爆薬閃光 → 火炎ドローン → 近いランタンの順で最大6灯へクランプ（シェーダー側定数と整合） |
| **過剰要塞 `fortressStage 0〜5`・3スタイル・溶け水たまり描画** | `src/view/gl/FortressRenderer.ts` [新規] | `drawFortressStructureFr()`, `drawWallMeltPoolsFr()` | `WorldEnvironmentRenderer.ts` から呼び出し。高架氷アーチ（下端 `y>=64`）・双頭尖塔・スタイル別造形を単一担当 |
| **無法ペイロード4種 3D 工作造形・軌跡・閃光** | `src/view/gl/PayloadActorsRenderer.ts` [新規] | `drawActivePayloadsPa()` | `FirstPersonWorldRenderer.ts`（Pass 1 不透明本体＋Pass 3 透過火炎コーン/粒子）から呼び出し |

---

## 3. 一本化されたデータフロー（入力 → 変換 → 保存 → 表示）

### 3.1 コアフロー全体ツリー（新規6経路）

| 階層 / 経路 | 入力（Input） | 変換 / ガード / 計算（Process） | 保存（State / Storage） | 表示 / 音出力（Output） |
| :--- | :--- | :--- | :--- | :--- |
| **1. 要塞スタイル選択** | タイトル画面スタイル3択ボタン（または設定画面の既定スタイル） | `GameViewModel.setAllyFortressStyle(styleId)` が `FortressStyleId` を検証。`phase === "TITLE"` 時または次戦から自陣へ適用。敵スタイルは `STAGE_ENEMY_STYLE_MAP_FS[stage.id]` で自動決定（`stage_1: BALANCED`, `stage_2: FORTIFIED`, `stage_3: AGGRESSIVE`）。 | `StageDataRepository.savePrefs()`（`snow_loader_prefs_v1.allyFortressStyle`）＆開戦時 `allyFortressStyle` / `enemyFortressStyle` 確定 | タイトルカード反転表示、ステージカード敵スタイル表示、開戦時3D要塞＆5枠初期座標反映 |
| **2. 戦略画面時間停止＆配置変更ガード** | `Tab` / `P` / 条件付き `Esc` / 上部「戦略」リンク、スロット選択・移動/スワップ操作 | ① `setStrategyOpen(true)` → Pointer Lock 強制解除、移動・左/右ドラッグ・チャージ入力クリア（`heldBall` は生存 `THROWER` へ返却）、`SoundSynthesizer.setWorldPaused(true)`。<br>② `tick(dt)` 冒頭で `if (this.phase !== "PLAYING" \|\| this.strategyOpen) return;` により完全時間停止。<br>③ **`assignUnitToSlot(unitId, slotIndex)` 冒頭ガード**: `if (!this.strategyOpen \|\| this.phase !== "PLAYING") return false;` により戦略画面外からの配置変更を構造的に不可能化。<br>④ 4人版は空き枠移動・スワップ可、5人版はスワップのみ。**個人保管木箱 `STORAGE_STRIP_BOUNDS` の位置は変更せず**、ユニットの `homeX / y / elevation / 実効倍率` とペイロード発射起点のみ更新。 | `GameViewModel.strategyOpen`, `allies[i].assignedSlotIndex`, `homeX`, `y`, `elevation` | `StrategyOverlayView`（冷色ティント＋5枠ボード＋物質場分析表）、`SLOT_ASSIGN`（`sfxUiGain`）、`STRATEGY_OPEN`/`CLOSE`（`sfxUiGain`）。連続戦闘音は遮断 |
| **3. 必殺技2系統発動** | ① 自律: `tick(dt)` 内で `elapsedSec >= 6.0 && autoFire && !strategyOpen`<br>② 任意: `.special-btn` クリックまたは `Z/X/C/V/B` キー（`strategyOpen === false` 時） | `SpecialPayloadController.canFireSpecialSc()` が共通5条件を単一判定：①`phase === "PLAYING" && !strategyOpen` ②`downSec<=0 && stunSec<=0` ③`chargeSec >= cooldownSec` ④`storage.snowAmount >= snowCost` ⑤`SUPER_ICE_BALL` のみ `storage.moistureState === "FROZEN_ICE"`。<br>発火時に担当ユニット `storage.snowAmount -= snowCost`, `chargeSec = 0` とし、`ActivePayload` を生成。開幕時は全ユニット `chargeSec = 0`（既存8テスト保護）。条件未達での任意押下は発射せず不足理由通知のみ。 | `CombatUnit.special`（`payloadKind`, `chargeSec`, `cooldownSec`, `autoFire`, `readyNotified`）, `activePayloads[]`, `TelemetryRingBuffer` | `SpecialStripView`（`.special-btn` チャージバー・左帯強調・不足理由）、`PayloadActorsRenderer`、満了瞬間 `SPECIAL_READY`、発動/着弾 SE |
| **4. 空間物質場からの相性創発** | 通常弾・壁構築/強化・`ActivePayload` からの純粋物理入力（`heatFlux`, `blastPressure`, `snowScoopFlux`, `coolPulse`） | `PayloadFieldEngine` が **相性表なし・分岐なし** で連続計算：<br>└─ `syncWallMassWithHpPf()`（直接 `hp` 変化時整合）<br>&nbsp;&nbsp;&nbsp;&nbsp;├─ `deriveWallPhysicsPf()` → $\phi_i, \phi_w, \epsilon, \kappa, \beta, H$<br>&nbsp;&nbsp;&nbsp;&nbsp;├─ 熱流束 → $\Delta m_{\text{melt}} = \min(M_s, q_{\text{in}}\kappa dt / L_{\text{eff}})$、`meltWaterMass` へ質量保存移行<br>&nbsp;&nbsp;&nbsp;&nbsp;├─ 爆風圧 → $\Delta m_{\text{blast}} = \min(M_s, P_b (0.28 + \beta))$、固相破砕<br>&nbsp;&nbsp;&nbsp;&nbsp;├─ 摂食流 → $\Delta m_{\text{eat}} = \min(M_s, q_{\text{eat}} \max(0, 1 - H/0.95)^{1.4} dt)$、雪基質優先除去<br>&nbsp;&nbsp;&nbsp;&nbsp;└─ `stepWallFieldPf()` → 環境熱緩和・自然排水・$T \le -1.0℃$ で `meltWaterMass → iceMass` 再凍結<br>→ `wall.hp = clamp(round(snowMass + iceMass), 0, wall.maxHp)` 同期＆ `updateFortressStagePf()`（ヒステリシス `-0.25` で `fortressStage 0〜5` 更新）。 | `CastleWallSection` 上の `snowMass`, `iceMass`, `meltWaterMass`, `temperatureC` と陣営別 `allyFortressStage` / `enemyFortressStage` | `StrategyOverlayView` 戦況分析表、`FortressRenderer`（氷比率ブレンド・溶け水たまり拡大・つらら・Tier 0〜5 造形）、`GbufferPassController` SSR 映り込み |
| **5. `SoundCue` 接続・時間停止抑止** | `GameViewModel.emitSound(cue, opts)` または戦略UI操作 | `GameViewModel` が `soundMuted` を確認し `SoundListener(cue, { volumeScale })` へ配信。敵陣側ペイロードは `volumeScale: 0.62`。<br>`SoundSynthesizer` は **2系統バス**（`sfxWorldGain` / `sfxUiGain`）→ `DynamicsCompressorNode` → `masterGain` 構造で、`worldPaused === true` 時は `sfxWorldGain` を 40ms で `0.0` へランプダウンし、戦闘/作業/ペイロード系キューを即時破棄（復帰時バーストなし）。 | `SoundSynthesizer.worldPaused`, ミュート状態は `snow_loader_prefs_v1.soundMuted` | Web Audio API 有限長ワンショット合成音（常駐ループ不使用、外部音声アセットゼロ） |
| **6. `localStorage` 永続化** | テーマ切替・音ミュート・既定自陣スタイル選択・初回ガイド「閉じる」・勝敗スコア保存 | すべて `GameViewModel` → `StageDataRepository` の単一経路で読み書き。`try/catch` で例外安全に囲い、利用不可環境・破損JSON時はメモリキャッシュと既定値へ安全フォールバック。既存ハイスコアキーは完全無改変。 | ・`snow_loader_power_defense_high_scores_v1`（既存無改変）<br>・`snow_loader_prefs_v1`（`UserPrefs` 単一JSON） | 起動時に `themeMode`（`document.documentElement.dataset.theme`）・`soundMuted`・`allyFortressStyle`・`guideSeen` を全UIへ即時反映 |

### 3.2 `Esc` キーおよびオーバーレイ優先順位（競合防止ツリー）

| 優先順 | 条件 | 処理内容 |
| :---: | :--- | :--- |
| **1** | `document.pointerLockElement` が存在 | ブラウザ標準の Pointer Lock 解除に委譲（戦略画面は誤開閉しない） |
| **└─ 2** | `player.isChargingThrow === true` | `cancelPlayerThrowCharge()` で `heldBall` を生存 `THROWER` へ返却 |
| &nbsp;&nbsp;&nbsp;&nbsp;├─ **3** | `SecondaryOverlaysView`（ガイド / 設定 / クレジット）が開いている | 該当サブオーバーレイを閉じる（初回ガイドなら `guideSeen = true` 保存） |
| &nbsp;&nbsp;&nbsp;&nbsp;└─ **4** | `phase === "PLAYING"` | `viewModel.setStrategyOpen(!strategyOpen)` で戦略画面をトグル |

> ※ `Tab` と `KeyP` は `phase === "PLAYING"` 中にサブオーバーレイを閉じて戦略画面を直接トグル（`preventDefault()` でフォーカス離脱を防止）。

---

## 4. ファイル分割方針と単一 IIFE バンドラ互換規約

### 4.1 単一 IIFE バンドラ（`scripts/build-web.mjs`）絶対互換規約

`scripts/build-web.mjs` は `tsc` 出力（`dist/**/*.js`）を相対 `import` の DFS 順で連結し、単一の `(() => { "use strict"; ... })();` スコープへ出力する。以下5規約を違反すると**`npm run build` または実行時 `SyntaxError` / `ReferenceError` で必ず落ちる**ため、⑤実装・⑦レビューで必須検査する。

| # | 絶対規約 | 理由（`scripts/build-web.mjs` の実挙動） |
| :---: | :--- | :--- |
| **1** | **`export { ... }`・`export default`・`export * from`・`export enum` 絶対禁止** | 除去正規表現は `export (class\|function\|const\|let\|var\|async function)` の 6 種のみ。それ以外は IIFE 内に `export` が残り即 `SyntaxError`。 |
| **2** | **サイドエフェクトのみの `import "./foo.js";` 禁止** | 相対 `import` 除去正規表現が `from` 句を必須としているため、残存して実行不能になる。 |
| **3** | **循環 `import` 絶対禁止** | DFS の `visited` チェックのみで循環検知がなく、順序逆転による TDZ / `ReferenceError` が発生する。 |
| **4** | **トップレベル識別子の衝突回避（モジュール固有サフィックス付与）** | 全ファイルのトップレベル宣言（**非 `export` の `const` / `let` / `function` / `class` も含む**）が同一スコープに並ぶ。新規・変更モジュールは既存慣習（`Sf`, `We`, `Cm`, `Cp`）に合わせて **末尾サフィックス** を必ず付与する。 |
| **5** | **型専用定義は `export interface` / `export type` のみ** | `tsc` コンパイル後の `.js` から完全消去されるため IIFE 衝突ゼロ。相対 `import` パスはすべて `.js` 拡張子を付与する。 |

### 4.2 ファイル構成・分割計画（新規 1ファイル 300行目安）

| 区分 | ファイルパス | 固有サフィックス | 行数目安 / 現行実測 | 主な責務 |
| :--- | :--- | :---: | :---: | :--- |
| **新規** | `src/model/FortressStyleCatalog.ts` | `Fs` | ~220行 | スタイル3種・配置5枠15件・ステージ別敵スタイル・倍率合成 |
| **新規** | `src/model/PayloadFieldEngine.ts` | `Pf` | ~240行 | 物質場4変数・導出物性・連続応答式・緩和/再凍結・`syncWallMassWithHpPf`・`fortressStage` 算出 |
| **新規** | `src/model/SpecialPayloadCatalog.ts` | `Sc` | ~130行 | 無法4種スペック表・初期状態生成・2系統発動の共通5条件判定（`canFireSpecialSc`） |
| **新規** | `src/model/SpecialPayloadPhysics.ts` | `Ps` | ~225行 | 無法4種の飛翔・着弾・空間物質場への純粋物理量投入（相性表ゼロ） |
| **新規** | `src/model/SpecialPayloadController.ts` | `Sc` | ~270行 | `SpecialPayloadController` クラス本体（発動・チャージ進行・自律発火統括） |
| **新規** | `src/viewmodel/TelemetryRingBuffer.ts` | `Tm` | ~110行 | 観測イベント8種のメモリ記録リングバッファ |
| **新規** | `src/view/StrategyOverlayView.ts` | `So` | ~280行 | 戦略画面（配置5枠操作・物質場戦況分析・`autoFire`・ポーズ統合） |
| **新規** | `src/view/SpecialStripView.ts` | `Sp` | ~180行 | 必殺技ストリップ（`.special-btn`・チャージバー・不足通知） |
| **新規** | `src/view/SecondaryOverlaysView.ts` | `Ov` | ~280行 | ローディング・初回ガイド・設定・クレジット/AI開示・WebGL2エラー |
| **新規** | `src/view/gl/PostProcessShaders.ts` | `Pp` | ~280行 | `SS_COMPOSITE`（SSAO + Contact Shadows + SSR + ACES）GLSL |
| **新規** | `src/view/gl/GbufferPassController.ts` | `Gb` | ~260行 | MRT FBO・Float/RGBA8 切替・`drawBuffers`・深度 `blitFramebuffer`・`?ssr=0\|1` |
| **新規** | `src/view/gl/PointLightCollector.ts` | `Pl` | ~140行 | 暖色 Point Light 最大6灯の優先収集・減衰/揺らぎ算出 |
| **新規** | `src/view/gl/FortressRenderer.ts` | `Fr` | ~300行 | 要塞 `Stage 0〜5`（高架アーチ・双頭尖塔）・スタイル造形・溶け水たまり |
| **新規** | `src/view/gl/PayloadActorsRenderer.ts` | `Pa` | ~280行 | 無法4種 3D 工作造形・爆風閃光・火炎コーン・氷破砕片 |
| **小拡張** | `src/model/types.ts` | 既存維持 | 443 → ~570行 | 新規ドメイン型・`UserPrefs`・`GameUiState` 拡張フィールド |
| **小拡張** | `src/model/FrontlineAIController.ts` | 既存維持 | 1082 → ~1140行 | 全面分割せず、初期スタイル/5枠適用と `syncWallMassWithHpPf` 呼び出しフックのみ追加 |
| **小拡張** | `src/repository/StageDataRepository.ts` | 既存維持 | 185 → ~250行 | `snow_loader_prefs_v1` の `loadPrefs()` / `savePrefs()` 追加 |
| **小拡張** | `src/viewmodel/GameViewModel.ts` | 既存維持 | 729 → ~880行 | 戦略停止・配置ガード・必殺API・物質場進行・設定保存・`SoundCue` 拡張 |
| **小拡張** | `src/view/SoundSynthesizer.ts` | 既存維持 | 147 → ~295行 | 2系統バス + Compressor・新規9キュー・`setWorldPaused()`・`volumeScale` |
| **小拡張** | `src/view/HudView.ts` | 既存維持 | 344 → ~410行 | サブビュー統括・スタイル3択・敵スタイル表示・`fortressStage` 表示・`.tool-btn` 4個維持 |
| **小拡張** | `src/view/InputController.ts` | 既存維持 | 222 → ~290行 | `Tab`/`P`/`Esc` 優先制御、`Z/X/C/V/B` 任意必殺、戦略画面中入力抑止 |
| **小拡張** | `src/view/FirstPersonWorldRenderer.ts` | 既存維持 | 635 → ~690行 | `?visualStep=0..4` / `?ssr=0\|1`、MRT 5パスオーケストレーションへ差し替え（実処理は `Gb`/`Pl`/`Fr`/`Pa` へ委譲） |
| **小拡張** | `src/view/gl/GlMaterials.ts` / `PbrShaders.ts` / `WorldEnvironmentRenderer.ts` / `WorldActorsRenderer.ts` | 既存維持 | 既存＋数十行 | `reflectivity`・リム光/ポイントライト・MRT/Forward 共通生成・`drawFortressStructureFr` 呼出 |
| **小拡張** | `src/main.ts`, `index.html`, `styles.css` | 既存維持 | 最小差分 | WebGL2 初期化失敗捕捉、ローディング遷移、検証モード（`?bench=1&visualStep=...`）初期盤面、新規オーバーレイ DOM/トークン |

> ※ `FrontlineAIController.ts`（1082行）や `GameViewModel.ts`（729行）等の既存大ファイルは「現状を正として変える部分だけを設計する」原則に従い全面解体せず、**新規機能だけを 300 行目安の新モジュールへ分離**して肥大化を抑える。なお `WorldEnvironmentRenderer.ts` の城壁描画本体を `FortressRenderer.ts` へ委譲する際も、旧 `visualStep=0` 比較描画との互換を保つ。

---

## 5. 既存構造（`90eb355`）からの非破壊移行手順・テスト互換保証

### 5.1 既存8単体テスト（`tests/snow_loader.test.ts`）互換保証チェック

| 既存テストの前提・検証項目 | 構造上の保証方法 |
| :--- | :--- |
| **開幕デフォルト `BALANCED`**（壁HP倍率 `1.0`, 初期HP比率 `[0, 0.75, 0]`, 初期氷比率 `[0, 0, 0]`, `iceRatioBonus = 0.0`, `buildSpeedMultiplier = 1.0`） | `GameViewModel` および `StageDataRepository.loadPrefs()` の既定 `allyFortressStyle` を `"BALANCED"` 固定。4人版初期座標（`500, 375, 625, 875`）と `STORAGE_STRIP_BOUNDS` を完全維持。 |
| **開幕時の必殺チャージ `0.0`・自律猶予 `6.0s`** | `assignUnitPayloadsSc()` で初期 `chargeSec = 0`。`canFireSpecialSc()` の自律判定に `elapsedSec >= 6.0` をハード保証。 |
| **`enemyAutoSpecial` デフォルト無効** | 敵陣の無法ペイロード自律発火は既定 `false` のため、短時間の既存単体テスト・通常攻略バランスへ予期せぬ弾が割り込まない。 |
| **`wall.hp` 直接書き換え耐性（`syncWallMassWithHpPf`）** | 既存テストが `winState.enemyWalls[0].hp = 0` 等と直接代入しても、`FrontlineAIController.step` / `stepWallFieldPf` の入口で `syncWallMassWithHpPf()` が `snowMass`/`iceMass` を実 `hp` へ自動追随同期する。 |
| **通常氷玉諸刃 `-32`・敵壁 `85` 厳密値** | 通常弾・通常氷玉の被弾処理は既存ロジックのまま維持し、`hp` 変化量だけを `syncWallMassWithHpPf()` で物質場へ同期（`before - after === 85` が崩れない）。 |
| **下部ドック `.tool-btn` 4個厳密維持** | 既存 `#tool-bar` 内の `.tool-btn` 4個は無変更。必殺技ストリップは `#special-strip` 内の `.special-btn` として完全分離。 |
| **既存ハイスコアキー無改変** | `snow_loader_power_defense_high_scores_v1` はキー名・スキーマとも無変更。 |

### 5.2 段階的移行手順（⑤実装順序・途中状態・ロールバック）

| 手順 | 作業内容 | 途中状態（確認ポイント） | 戻し方 |
| :---: | :--- | :--- | :--- |
| **Step A** | `src/model/types.ts` 拡張 ＋ `FortressStyleCatalog.ts` ＋ `PayloadFieldEngine.ts` ＋ `SpecialPayloadController.ts` 追加（単体で完結） | 既存ゲーム動作に一切影響なし。`tsc --noEmit` 通過。 | 新規3ファイル削除＋`types.ts` 復元 |
| **Step B** | `StageDataRepository.ts`（`UserPrefs`）＋ `FrontlineAIController.ts`（スタイル/5枠/質量同期フック）＋ `TelemetryRingBuffer.ts` ＋ `GameViewModel.ts` 拡張 | **`npm test`（既存8テスト）がすべて PASS** した状態を確認。 | 該当変更のみ `git checkout -- <file>` |
| **Step C** | `SoundSynthesizer.ts`（2系統バス＋新規9キュー＋時間停止ゲート） | 既存17 SE 無劣化。ミュート・`setWorldPaused` 論理検証可。 | 同上 |
| **Step D** | `GlMaterials.ts` / `PbrShaders.ts` / `PointLightCollector.ts` / `PostProcessShaders.ts` / `GbufferPassController.ts` 実装 → `FirstPersonWorldRenderer.ts` へ `?visualStep=0..4` 結線 | `?visualStep=0` が前ラウンド同等、`?visualStep=1..3` で光源・SS影・SSR が1手法ずつ起動・実測可。 | `?visualStep=0` 指定で即時旧経路切り分け可 |
| **Step E** | `FortressRenderer.ts` ＋ `PayloadActorsRenderer.ts` 実装 → `?visualStep=4` 結線 | 要塞 `Stage 0〜5`（高架アーチ・双頭尖塔）＆無法4種造形が完成。 | `?visualStep=3` で切り分け可 |
| **Step F** | `index.html` / `styles.css` / `StrategyOverlayView.ts` / `SpecialStripView.ts` / `SecondaryOverlaysView.ts` / `HudView.ts` / `InputController.ts` / `main.ts` 結線 | 全画面遷移・時間停止・配置変更・設定永続化・WebGL2エラーDOM・`?bench=1` が通し動作。 | 全体差し戻しは保全タグ `pre-baka-round`（`90eb355`） |
| **Step G** | `tests/baka_fortress.test.ts` 追加 ＋ `DATA_FLOW.md` / `DEVELOPMENT_PLAN.md` / `README.md` 同時更新（L2） ＋ 全ビルド検証（`typecheck`, `test`, `build`, `node --check dist/web/assets/index.js`） | 全テスト PASS・単一 IIFE バンドル構文OK。 | — |

---

## 6. 性能予算を担保する WebGL2 MRT + `SS_COMPOSITE` 描画構造

**予算目標**: Windows 実機 **NVIDIA GeForce RTX 4060** / **`1280×720`** / **`60fps` 目標（`16.67ms/frame`）** / **`30fps` 未満（`33.33ms/frame`）差し戻しゲート**。

### 6.1 1フレーム描画パスと `drawBuffers` 切替設計

WebGL2 仕様上、デフォルトフレームバッファへ `drawBuffers([gl.COLOR_ATTACHMENT0])` を呼ぶと `INVALID_OPERATION` になること、および半透明描画が G-Buffer の法線/`reflectivity` を破壊する事故を防ぐため、`drawBuffers` 切替と深度転送を `GbufferPassController.ts` に一元化する。

| パス | バインド先 FBO | `drawBuffers` 設定 | 使用シェーダー / Depth 制御 | 描画対象と予算根拠 |
| :---: | :--- | :--- | :--- | :--- |
| **Pass 0**<br>Shadow Map | `shadowFbo`<br>(`1024×1024`, `DEPTH_COMPONENT24`) | `[gl.NONE]`<br>＋ `readBuffer(gl.NONE)` | `shadowProg` / Depth Write ON | 既存太陽正射影シャドウマップ（前フレームまたは初回二重構築で0遅延）。 |
| **Pass 1**<br>MRT G-Buffer<br>**（1パス）** | `gbufferFbo`<br>（Canvas 等倍）<br>・`COLOR0`: RGB=リニアHDR色, A=`reflectivity`<br>・`COLOR1`: RGB=ビュー空間法線 `Nv`, A=`roughness`<br>・`DEPTH`: `DEPTH_COMPONENT24` | `[gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]` | `skyProg`（`reflectivity=0`, Depth Write OFF）→ `pbrMrtProg`（Depth Write ON, Blend **OFF**） | 不透明シーンすべて（雪原・校舎静的バッチ・城壁/要塞 `Stage 0〜5`・溶け水たまり薄盤・キャラ・不透明大氷玉・無法4種本体）。**`uPointCount <= 6`、`dFdx/dFdy` 法線擾乱**を 1 パス内で完了。 |
| **Pass 2**<br>`SS_COMPOSITE`<br>**（1パス）** | `null`（デフォルト FBO） | `[gl.BACK]` | `ssCompositeProg`（フルスクリーン三角形1枚, Depth Test OFF, Depth Write OFF） | ① 8-tap 半球 SSAO ② 12-step 太陽 Contact Shadows ③ **20-step SSR + 4-step 二分探索（`if (reflectivity <= 0.02) skip;` で 70〜85% 画素を即スキップ）** ④ 空気遠視 ⑤ ACES + Gamma 1/2.2。 |
| **深度転送** | READ: `gbufferFbo` → DRAW: `null` | — | `gl.blitFramebuffer(..., gl.DEPTH_BUFFER_BIT, gl.NEAREST)` | Pass 1 の深度をデフォルト FBO へ等倍転送し、Pass 3 透過物を壁・高架氷アーチで正しく遮蔽。 |
| **Pass 3**<br>透過・加算 | `null`（デフォルト FBO） | `[gl.BACK]` | `decalProg` / `volProg` / `pbrFwdProg`（Depth Test ON, Depth Write **OFF**） | 接地 AO デカール、体積光シャフト（`WET > STANDARD > POWDER`）、火炎ドローン二重火炎コーン、蒸気・雪飛沫・爆風リング。 |
| **Pass 4**<br>手元 Viewmodel | `null`（デフォルト FBO） | `[gl.BACK]` | `gl.clear(DEPTH_BUFFER_BIT)` → `pbrFwdProg`（1出力） | 毛糸手袋・ウール袖・スコップ・竹骨画用紙うちわ。SSAO/CS/SSR の自己遮蔽・端滲みから完全分離。 |

> ※ **`visualStep === 0`（baseline 比較用）** または FBO 初期化不可の極端な環境では、Pass 1 を `null` + `[gl.BACK]` + `pbrFwdProg` の 1 パス直接描画へ切り替え（`blit` と `SS_COMPOSITE` をスキップ）、`03-art-design.md` §6.1 の厳密比較と障害耐性を両立する。

### 6.2 `EXT_color_buffer_float` 有無両対応 & FBO 安全性

| 判定結果 | `COLOR_ATTACHMENT0` / `COLOR_ATTACHMENT1` 形式 | HDR 受け渡し方式 | SSR / SS 影 | 失敗時フェイルセーフ |
| :--- | :--- | :--- | :---: | :--- |
| **`EXT_color_buffer_float` 有効**（RTX 4060 実機想定） | `RGBA16F` / `HALF_FLOAT`（`NEAREST` / `CLAMP_TO_EDGE`） | リニア HDR をそのまま格納（`uHdrEncode = 0.0`） | **完全 ON** | `checkFramebufferStatus !== FRAMEBUFFER_COMPLETE` 時は下段 `RGBA8` へ自動降格 |
| **未対応**（一部ソフトウェア／旧環境） | `RGBA8` / `UNSIGNED_BYTE`（`NEAREST` / `CLAMP_TO_EDGE`） | `pbrMrtProg` で Reinhard 圧縮 `c / (1.0 + c)`（`uHdrEncode = 1.0`）格納、`SS_COMPOSITE` で `c / max(1.0 - c, 0.001)` 復号 | **完全 ON**（オフにしない） | 万一 MRT 自体が不完全ならコンソール警告のうえ Forward 直接描画へ安全縮退（白画面防止） |
| **`canvas.getContext("webgl2") === null` または必須シェーダーリンク失敗** | — | ループ起動中止 | — | `SecondaryOverlaysView.renderError()` で案内 DOM 表示 |

- **解像度変更時のリーク防止**: `resize()` で Canvas 物理サイズが変化した時のみ `gbufferFbo` アタッチテクスチャを破棄・再確保し、`gl.deleteTexture` を確実に呼ぶ。

### 6.3 60fps 担保・予算超過時の最適化レバー（`03-art-design.md` §6.3 整合）

1. **早期スキップ**: `reflectivity <= 0.02` のピクセル（雪・紙・段ボール・木・ニット・ウール・空＝画面の大半）で SSR の 20-step レイマーチ＋二分探索＋3-tap ぼかしを完全にスキップ。
2. **固定長ループ＋帯域節約**: Position G-Buffer を持たず `DEPTH_COMPONENT24` + `uInvProj` からビュー空間座標を復元（VRAM 帯域 33% 削減）。SSAO 8-tap・CS 12-step・SSR 20+4-step すべて定数回数上限。
3. **不透明化**: 大氷玉の内部結晶コアは外殻スリット構造で不透明 MRT 1パスに収め、重なり透過レイヤーを増やさない。
4. **動的 DPR ガード**: `?bench=1` 中は `resolutionScale = 1.0` 固定。実プレイ中のみ既存ロジックで `0.75〜1.0` 自動調整。
5. **万一 RTX 4060 / `1280×720` で `avgFps < 54` または直前比 `-10%` 超が出た場合の構造的逃げ道（実装時 Adjust 案）**:
   - 第1候補: `SSAO + Contact Shadows` をハーフ解像度（`640×360`）オフスクリーンで算出して合成（SSR のみフル解像度維持で氷・溶け水反射の鋭さを死守）。
   - 第2候補: `PointLightCollector` の距離カリング閾値を厳密化し、フラグメントでの無効ポイントライト演算をスキップ。
   - **`avgFps < 30.0` を割った手法は採用せず①へ差し戻す。**

---

## 7. ②③間・既存コード間の不整合統一・確定一覧

| # | 論点 | ②／③／既存の差異 | ④で確定した統一仕様（唯一の正本） |
| :---: | :--- | :--- | :--- |
| **1** | **無法ペイロード4種の識別子** | ②/①: `SNOW_EATER_PUPPY`, `GIANT_ICEBALL` 無し(`SUPER_ICE_BALL`)<br>③: `SNOW_PUPPY`, `GIANT_ICEBALL` | 正本 `SpecialPayloadKind` は **`"EXPLOSIVE_SNOWBALL" \| "SNOW_EATER_PUPPY" \| "FLAME_DRONE" \| "SUPER_ICE_BALL"`**。③の造形・SEはこれに1:1対応（`SNOW_PUPPY→SNOW_EATER_PUPPY`, `GIANT_ICEBALL→SUPER_ICE_BALL`）。 |
| **2** | **`SoundCue` 名と音量スケール引数** | 既存17種固定、③で新規9キュー推奨＋敵側 `×0.62` | 既存17種＋新規9種（`STRATEGY_OPEN`, `STRATEGY_CLOSE`, `SLOT_ASSIGN`, `UI_TOGGLE`, `SPECIAL_READY`, `EXPLOSIVE_DETONATE`, `PUPPY_CHOMP`, `FLAME_DRONE_JET`, `GIANT_ICE_SHATTER`）＝**計26種**。`SoundListener = (cue: SoundCue, options?: { volumeScale?: number }) => void`（既存1引数リスナー互換）。 |
| **3** | **要塞化段階の用語** | ②: `Stage 0〜5`<br>③: `Stage / Tier 0〜5` | 状態名・コード識別子は **`fortressStage: 0\|1\|2\|3\|4\|5`**、UI表示は **`Stage 0〜5`**。③の `Tier 0〜5` は `fortressStage 0〜5` の造形参照同義語として扱う。 |
| **4** | **敵必殺技デフォルト有無** | ②: デフォルト無効<br>③: 敵発動時の音量 `×0.62` 記載 | `StageConfig` / 初期化設定の **`enemyAutoSpecial` は既定 `false`（無効）**。ただし `SpecialPayloadController`・`PayloadActorsRenderer`・`SoundSynthesizer`（`volumeScale: 0.62`）は `team: "ENEMY"` も共通処理できるよう一般化しておく。 |
| **5** | **`localStorage` キーと初回ガイドフラグ** | 文書間で `guideSeen` / `themeMode` / `soundMuted` / `allyFortressStyle` が分散 | ハイスコア **`snow_loader_power_defense_high_scores_v1`**（無改変）＋ 設定 **`snow_loader_prefs_v1`**（`UserPrefs`: `{ themeMode, soundMuted, allyFortressStyle, guideSeen }` 既定 `{ "system", false, "BALANCED", false }`）に統合。`?bench=1` または `?skipGuide=1` 時は初回ガイド自動表示を抑止し、自動検証誤停止を防止。 |
| **6** | **上部 HUD のテーマ・音ボタン vs 設定画面** | ②画面構成表: 「戦略/設定/操作/タイトル」中心<br>既存 `index.html`: `#btn-theme`, `#btn-mute` あり | 既存 `#btn-theme`, `#btn-mute`, `#btn-guide`, `#btn-back-title` を維持しつつ **`#btn-strategy`, `#btn-settings` を追加**。全操作が単一 `UserPrefs`（`StageDataRepository`）へ直結し二重状態を排除。 |
| **7** | **`GamePhase` と `data-mode`** | 既存 `phase`: 4値<br>③: `data-mode` に `strategy/result/guide/credits` | **`GamePhase` は `"TITLE" \| "PLAYING" \| "VICTORY" \| "GAME_OVER"` の4値を維持**。戦略開閉は `GameViewModel.strategyOpen: boolean`、サブ画面は `SecondaryOverlaysView` の `activeOverlay: "NONE" \| "GUIDE" \| "SETTINGS" \| "CREDITS"`。`document.body.dataset.mode` は単一関数 `resolveBodyMode()` で `"guide" \| "settings" \| "credits" \| "strategy" \| "result" \| "title" \| "playing"` へ射影。 |
| **8** | **比較クエリ `?craftStep` vs `?visualStep` vs `?ssr`** | 既存: `?craftStep=0..5`<br>③: `?visualStep=0..4`, `?ssr=0\|1` | `?visualStep`（既定 `4`）と `?ssr`（既定 `1`）を新設。`?visualStep` 指定時は `craftStep = 5` 固定として `03-art-design.md` §6.1 の5段階を比較。未指定時は `?craftStep` の既存挙動を保持。 |
| **9** | **既存 `syncWallMassWithHpPf` の位置づけ** | 既存コードに未存在、プロンプト指定関数 | `src/model/PayloadFieldEngine.ts` の正本関数 `syncWallMassWithHpPf(wall, style?, iceRatioHint?)` として定義し、通常ダメージ・壁構築/強化・既存テストでの直接 `wall.hp` 代入を物理物質場へ整合させる単一ゲートとする。 |
| **10** | **大氷玉の透過 vs MRT 深度整合** | ③ §4 記述に「`alpha 0.78` またはソリッド高反射」の併記 | 不透明 MRT 1パスでの SSR 深度破綻を防ぐため、**不透明外殻＋スリット内部結晶コア（`alpha: 1.0`）** を確定仕様とする。 |

---

## 8. 付録：⑤実装時に同時更新すべきルート文書差分方針

本ラウンドでは ④ はルート `DATA_FLOW.md` / `DEVELOPMENT_PLAN.md` を直接編集せず、⑤実装が以下をコードと同時更新する（L2 厳守）：

1. **`DATA_FLOW.md`**:
   - セクション1のツリーに `FortressStyleCatalog` / `PayloadFieldEngine` / `SpecialPayloadController` / `TelemetryRingBuffer` / `StrategyOverlayView` / `SpecialStripView` / `SecondaryOverlaysView` / `GbufferPassController` / `FortressRenderer` / `PayloadActorsRenderer` / `PostProcessShaders` / `PointLightCollector` を追記。
   - セクション2に「要塞スタイル・配置5枠・戦略画面時間停止」「無法ペイロード2系統発動」「空間物質場の創発物理」「WebGL2 MRT + `SS_COMPOSITE` 5パス」を追記。
   - セクション3の `GameUiState` 定義に `allyFortressStyle`, `enemyFortressStyle`, `allyFortressStage`, `enemyFortressStage`, `strategyOpen`, `selectedSlotUnitId`, `activePayloads`, `userPrefs`（または `themeMode`/`guideSeen` 反映）, `enemyAutoSpecial` と、`CombatUnit.special` / `CastleWallSection` 物質場4変数を追記。
2. **`DEVELOPMENT_PLAN.md` / `README.md`**:
   - 操作ガイド（`Tab/P` 戦略画面、`Z/X/C/V/B` 必殺任意発動、設定・クレジット/AI開示）と `?visualStep=0..4` / `?ssr=0|1` 検証コマンド、ライセンス・AI開示概要を同期。
3. **⑤実装・⑥テストへの申し送り（`metrics.json` 拡張）**:
   - `FirstPersonWorldRenderer` の `window.__snowLoaderBench` に `visualStep`, `ssrEnabled`, `gbufferFormat`（`"RGBA16F" | "RGBA8"`）, `extColorBufferFloat`, `minFps`, `frameMsP95` を含め、⑥が `03-art-design.md` §6.2 の SSR 画素差分と `WET > STANDARD > POWDER` アサートを機械検証できるようにする。
