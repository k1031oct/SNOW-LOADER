import assert from "node:assert/strict";
import test from "node:test";
import { SnowPhysicsEngine } from "../src/model/SnowPhysicsEngine.js";
import { SpacePacketEngine } from "../src/model/SpacePacketEngine.js";
import { StageDataRepository } from "../src/repository/StageDataRepository.js";
import { GameViewModel } from "../src/viewmodel/GameViewModel.js";

test("パウダースノーは摩擦熱 U_vib 不足で崩れ玉(0点)、十分な長押し圧縮で極上玉になる", () => {
  const physics = new SnowPhysicsEngine();
  const state = physics.createEmptyCraftingState(-8.0, 0.25);
  physics.addScoopedSnow(state, 70, -8.0, 0.25);
  state.isCompressing = true;

  // 短時間圧縮: U_vib 不足のため崩れ玉（0点）
  physics.stepCompression(state, 0.35);
  assert.equal(state.previewPhase, "CRUMBLE");
  assert.equal(state.previewQuality, 0);

  // 継続して長押し圧縮: U_vib が蓄積し適正密度に到達して極上玉になる
  let reachedOptimal = false;
  for (let i = 0; i < 40; i++) {
    physics.stepCompression(state, 0.1);
    if (state.previewPhase === "OPTIMAL") {
      reachedOptimal = true;
      assert.ok(state.previewQuality >= 75);
      break;
    }
  }
  assert.equal(reachedOptimal, true, "パウダースノーが摩擦熱圧縮で極上玉に到達すること");
});

test("ベチャ雪は握りすぎると臨界密度を超えて氷玉(ICE)へ相転移する", () => {
  const physics = new SnowPhysicsEngine();
  const state = physics.createEmptyCraftingState(2.2, 0.88);
  physics.addScoopedSnow(state, 70, 2.2, 0.88);
  state.isCompressing = true;

  for (let i = 0; i < 30; i++) {
    physics.stepCompression(state, 0.1);
  }
  assert.equal(state.previewPhase, "ICE");
  assert.equal(state.previewQuality, 0);
});

test("ミニストーブと扇風機が周辺空間パケットの温度・湿度を局所制御する", () => {
  const repo = new StageDataRepository();
  const space = new SpacePacketEngine();
  const powderStage = repo.getStageById("stage_2_powder_blizzard");
  const grid = space.createGrid(powderStage);

  const stove = {
    id: "fac_stove",
    kind: "STOVE" as const,
    x: 300,
    y: 480,
    cooldownSec: 0,
    intervalSec: 0,
    rollingProgress: 0,
    rollingScale: 1,
  };

  const beforeCell = space.getCellAt(grid, 300, 480)!;
  const beforeTemp = beforeCell.temperatureC;
  const beforeHum = beforeCell.humidity;

  for (let i = 0; i < 40; i++) {
    space.step(grid, [stove], i * 0.05, 0.05, powderStage.baseWind);
  }

  const afterCell = space.getCellAt(grid, 300, 480)!;
  assert.ok(afterCell.temperatureC > beforeTemp + 3.0, "ストーブ周辺が加温されること");
  assert.ok(afterCell.humidity > beforeHum + 0.1, "ストーブ周辺が加湿されること");
});

test("氷玉を供給して味方が投げると反則退場(FOUL_ICE_BALL)でゲームオーバーになる", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_3_wet_spring", 42);

  // ベチャ雪をかき集めて過圧縮（氷玉化）
  vm.scoopAt(400, 480, 60);
  vm.beginCompression();
  for (let i = 0; i < 50; i++) {
    vm.tick(0.05);
  }
  assert.equal(vm.getUiState().crafting.previewPhase, "ICE");

  // 味方へトス
  const tossed = vm.tossCraftedSnowball(400, 480, 500);
  assert.equal(tossed, true);

  // トス着弾〜味方投擲までシミュレーションを進める
  for (let i = 0; i < 120; i++) {
    vm.tick(0.05);
    if (vm.getUiState().phase === "GAME_OVER") break;
  }

  const finalState = vm.getUiState();
  assert.equal(finalState.phase, "GAME_OVER");
  assert.equal(finalState.gameOverReason, "FOUL_ICE_BALL");
  assert.equal(finalState.stats.foulOccurred, true);
});

test("雪玉製造機・坂道転がしレーンを設置すると自動で雪玉が供給される", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 99);

  // 製造機を設置
  vm.selectTool("PRESS_MACHINE");
  const placed = vm.placeSelectedBuild(300, 480);
  assert.equal(placed, true);

  // 生産サイクル分だけ時間を進める
  for (let i = 0; i < 80; i++) {
    vm.tick(0.05);
  }

  const state = vm.getUiState();
  assert.ok(state.stats.suppliedCount >= 1, "製造機から自動で雪玉が供給されること");
  assert.ok(state.scoreBreakdown.qualityPoints > 0, "品質スコアが加算されること");
});
