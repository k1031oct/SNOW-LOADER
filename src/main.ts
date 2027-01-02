import { StageDataRepository } from "./repository/StageDataRepository.js";
import { FirstPersonOverlayRenderer } from "./view/FirstPersonOverlayRenderer.js";
import { FirstPersonWorldRenderer } from "./view/FirstPersonWorldRenderer.js";
import { HudView } from "./view/HudView.js";
import { InputController } from "./view/InputController.js";
import { SoundSynthesizer } from "./view/SoundSynthesizer.js";
import { GameViewModel } from "./viewmodel/GameViewModel.js";

/**
 * SNOW LOADER 一人称視点エントリーポイント
 * MVVM + Repository の各層を結線し、WebGL2 MRT/SSR + 2D オーバーレイ描画ループを開始する。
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
  const hud = new HudView(viewModel);
  hud.secondary.setLoadingVisible(true);

  const worldRenderer = new FirstPersonWorldRenderer(glCanvas);
  if (worldRenderer.initErrorMessage) {
    hud.secondary.showWebglError(worldRenderer.initErrorMessage);
    return;
  }

  const overlayRenderer = new FirstPersonOverlayRenderer(overlayCanvas);
  const input = new InputController(glCanvas, viewModel, sound, () => hud.secondary.closeActive());
  hud.secondary.setLoadingVisible(false);

  let latestState = viewModel.getUiState();
  sound.setMuted(latestState.soundMuted);
  viewModel.subscribe((state) => {
    latestState = state;
    sound.setMuted(state.soundMuted);
    sound.setWorldPaused(state.phase === "PLAYING" && state.strategyOpen);
    hud.render(state);
  });
  viewModel.subscribeSound((cue, options) => {
    sound.play(cue, options);
  });

  // 描画手法比較ベンチマークモード（固定カメラ・氷結壁＆溶け水たまり＆過剰要塞＆無法ペイロード展示）
  if (worldRenderer.benchMode) {
    const params = new URLSearchParams(window.location.search);
    const stageId = params.get("stage") ?? "stage_1_standard";
    const seed = Number(params.get("seed") ?? "777");
    const benchStyle = (params.get("allyStyle") as "BALANCED" | "AGGRESSIVE" | "FORTIFIED") ?? "BALANCED";
    viewModel.startStage(stageId, seed, undefined, benchStyle);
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
    // 氷壁＋溶け水たまり＋過剰要塞化（SSR反射・接触影・高架氷アーチの比較対象を視界内に配置）
    for (const w of st.enemyWalls) {
      w.hp = w.maxHp;
      w.reinforceLevel = 3;
      w.iceMass = w.maxHp * 0.78;
      w.snowMass = w.maxHp * 0.22;
      w.meltWaterMass = 48;
    }
    if (st.allyWalls[1]) {
      st.allyWalls[1].reinforceLevel = 3;
      st.allyWalls[1].hp = st.allyWalls[1].maxHp;
      st.allyWalls[1].iceMass = st.allyWalls[1].maxHp * 0.72;
      st.allyWalls[1].snowMass = st.allyWalls[1].maxHp * 0.28;
      st.allyWalls[1].meltWaterMass = 56;
    }
    st.meltPuddles.push(
      { id: "bp_1", slotIndex: 1, team: "ALLY", x: 500, y: 295, radius: 98, waterMass: 64, temperatureC: 2.0 },
      { id: "bp_2", slotIndex: 0, team: "ENEMY", x: 340, y: 162, radius: 90, waterMass: 52, temperatureC: 2.4 },
      { id: "bp_3", slotIndex: 2, team: "ENEMY", x: 660, y: 162, radius: 90, waterMass: 52, temperatureC: 2.4 },
      { id: "bp_4", slotIndex: 1, team: "ALLY", x: 500, y: 404, radius: 74, waterMass: 42, temperatureC: 2.2 }
    );
    if (worldRenderer.visualStep >= 4) {
      st.enemyCastle.fortressStage = 5;
      st.enemyCastle.iceRatio = 0.85;
      st.enemyFortressStage = 5;
      st.allyCastle.fortressStage = 2;
      st.allyFortressStage = 2;
      st.activePayloads.push(
        {
          id: "bp_drone", team: "ALLY", kind: "FLAME_DRONE", ownerUnitId: "d",
          x: 610, y: 180, z: 68, vx: 0, vy: 0, vz: 0, hp: 100, maxHp: 100,
          remainSec: 5, maxDurationSec: 5, animPhase: 0.4, targetSlotIndex: 2,
          totalMassRemoved: 10, isAttackingWall: true, hasDetonated: false, soundTimerSec: 0,
        },
        {
          id: "bp_puppy", team: "ALLY", kind: "SNOW_EATER_PUPPY", ownerUnitId: "p",
          x: 410, y: 175, z: 10, vx: 0, vy: 0, vz: 0, hp: 80, maxHp: 80,
          remainSec: 5, maxDurationSec: 5, animPhase: 0.2, targetSlotIndex: 1,
          totalMassRemoved: 10, isAttackingWall: true, hasDetonated: false, soundTimerSec: 0,
        },
        {
          id: "bp_exp", team: "ALLY", kind: "EXPLOSIVE_SNOWBALL", ownerUnitId: "e",
          x: 315, y: 196, z: 48, vx: 0, vy: 0, vz: 0, hp: 100, maxHp: 100,
          remainSec: 2, maxDurationSec: 2, animPhase: 0.3, targetSlotIndex: 0,
          totalMassRemoved: 0, isAttackingWall: false, hasDetonated: false, soundTimerSec: 0,
        },
        {
          id: "bp_ice", team: "ALLY", kind: "SUPER_ICE_BALL", ownerUnitId: "i",
          x: 495, y: 210, z: 54, vx: 0, vy: 0, vz: 0, hp: 100, maxHp: 100,
          remainSec: 2, maxDurationSec: 2, animPhase: 0.1, targetSlotIndex: 1,
          totalMassRemoved: 0, isAttackingWall: false, hasDetonated: false, soundTimerSec: 0,
        }
      );
    }
    st.effects.length = 0;
    st.notifications.length = 0;
    latestState = st;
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
