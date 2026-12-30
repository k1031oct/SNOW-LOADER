import { StageDataRepository } from "./repository/StageDataRepository.js";
import { FirstPersonOverlayRenderer } from "./view/FirstPersonOverlayRenderer.js";
import { FirstPersonWorldRenderer } from "./view/FirstPersonWorldRenderer.js";
import { HudView } from "./view/HudView.js";
import { InputController } from "./view/InputController.js";
import { SoundSynthesizer } from "./view/SoundSynthesizer.js";
import { GameViewModel } from "./viewmodel/GameViewModel.js";

/**
 * SNOW LOADER 一人称視点エントリーポイント
 * MVVM + Repository の各層を結線し、WebGL2 3D + 2D オーバーレイ描画ループを開始する。
 * URLクエリ ?bench=1&stage=<id>&seed=<n>&ap=0|1&pbr=0|1&vol=0|1 で手法比較計測が可能。
 */
function bootstrap(): void {
  const glCanvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  const overlayCanvas = document.getElementById("overlay-canvas") as HTMLCanvasElement | null;
  if (!glCanvas || !overlayCanvas) {
    throw new Error("#game-canvas または #overlay-canvas が見つかりません。");
  }

  const repository = new StageDataRepository();
  const viewModel = new GameViewModel(repository);
  const sound = new SoundSynthesizer();
  const worldRenderer = new FirstPersonWorldRenderer(glCanvas);
  const overlayRenderer = new FirstPersonOverlayRenderer(overlayCanvas);
  const input = new InputController(glCanvas, viewModel, sound);
  const hud = new HudView(viewModel);

  let latestState = viewModel.getUiState();
  viewModel.subscribe((state) => {
    latestState = state;
    hud.render(state);
  });
  viewModel.subscribeSound((cue) => {
    sound.play(cue);
  });

  // 描画手法比較ベンチマークモード（固定カメラ＋指定ステージ即開始）
  if (worldRenderer.benchMode) {
    const params = new URLSearchParams(window.location.search);
    const stageId = params.get("stage") ?? "stage_1_standard";
    const seed = Number(params.get("seed") ?? "777");
    viewModel.startStage(stageId, seed);
    // 保管木箱の見栄え差（乾燥／溶け履歴／氷結）を比較撮影で一望できるよう初期デモ雪を配置
    const st = viewModel.getUiState();
    const maker = st.allies.find((u) => u.role === "MAKER");
    const builder = st.allies.find((u) => u.role === "WALL_BUILDER");
    const reinforcer = st.allies.find((u) => u.role === "WALL_REINFORCER");
    if (maker) {
      viewModel.scoopAt(400, 500, 60);
      viewModel.distributeToStorage(maker.id);
      for (let i = 0; i < 12; i++) viewModel.rubStorage(maker.id, 0.8);
      for (let i = 0; i < 10; i++) viewModel.fanStorage(maker.id, 0.8);
    }
    if (builder) {
      viewModel.scoopAt(560, 500, 48);
      viewModel.distributeToStorage(builder.id);
    }
    if (reinforcer) {
      viewModel.scoopAt(700, 500, 55);
      viewModel.distributeToStorage(reinforcer.id);
      for (let i = 0; i < 10; i++) viewModel.rubStorage(reinforcer.id, 0.7);
    }
    // 味方壁を一部Lv.2/Lv.3にして氷結差を比較可能にする（実プレイ側ロジックは不変）
    if (st.allyWalls[1]) {
      st.allyWalls[1].reinforceLevel = 3;
      st.allyWalls[1].hp = st.allyWalls[1].maxHp;
    }
    if (st.enemyWalls[1]) {
      st.enemyWalls[1].reinforceLevel = 1;
      st.enemyWalls[1].hp = Math.round(st.enemyWalls[1].maxHp * 0.6);
    }
    // 比較画像の視界を邪魔しないようベンチ中は一時通知とエフェクトを消去
    st.effects.length = 0;
    st.notifications.length = 0;
    hud.render(st);
  }

  let prevTime = performance.now();
  const loop = (now: number) => {
    const rawFrameMs = Math.max(0.1, now - prevTime);
    const dt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000));
    prevTime = now;

    if (!worldRenderer.benchMode) {
      input.update(dt);
      viewModel.tick(dt);
    }
    worldRenderer.render(latestState, dt, rawFrameMs);
    overlayRenderer.render(latestState, worldRenderer.viewProj, worldRenderer.benchMode, dt);
    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

bootstrap();
