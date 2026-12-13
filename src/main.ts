import { StageDataRepository } from "./repository/StageDataRepository.js";
import { GameCanvasRenderer } from "./view/GameCanvasRenderer.js";
import { HudView } from "./view/HudView.js";
import { InputController } from "./view/InputController.js";
import { SoundSynthesizer } from "./view/SoundSynthesizer.js";
import { GameViewModel } from "./viewmodel/GameViewModel.js";

/**
 * SNOW LOADER エントリーポイント
 * MVVM + Repository の各層を結線し、requestAnimationFrame ループを開始する。
 */
function bootstrap(): void {
  const canvas = document.getElementById("game-canvas") as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error("#game-canvas が見つかりません。");
  }

  const repository = new StageDataRepository();
  const viewModel = new GameViewModel(repository);
  const sound = new SoundSynthesizer();
  const renderer = new GameCanvasRenderer(canvas);
  const input = new InputController(canvas, viewModel, sound);
  const hud = new HudView(viewModel);

  let latestState = viewModel.getUiState();
  viewModel.subscribe((state) => {
    latestState = state;
    hud.render(state);
  });
  viewModel.subscribeSound((cue) => {
    sound.play(cue);
  });

  let prevTime = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    viewModel.tick(dt);
    renderer.render(latestState, input.pointer, dt);
    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

bootstrap();
