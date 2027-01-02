import assert from "node:assert/strict";
import test from "node:test";
import { FORTRESS_STYLES_FS } from "../src/model/FortressStyleCatalog.js";
import {
  applyBlastPressurePf,
  applyHeatFluxPf,
  applyScoopFluxPf,
  deriveWallPhysicsPf,
  initWallMaterialPf,
  stepWallFieldPf,
} from "../src/model/PayloadFieldEngine.js";
import { WORK_AREA_BOUNDS } from "../src/model/SpacePacketEngine.js";
import {
  AUTO_SPECIAL_GRACE_SEC_SC,
  SPECIAL_PAYLOAD_SPECS_SC,
} from "../src/model/SpecialPayloadCatalog.js";
import { CastleWallSection } from "../src/model/types.js";
import { StageDataRepository } from "../src/repository/StageDataRepository.js";
import { SoundSynthesizer } from "../src/view/SoundSynthesizer.js";
import { GameViewModel } from "../src/viewmodel/GameViewModel.js";

function makeTestWallBf(iceRatio: number, tempC = -1.5, totalHp = 100): CastleWallSection {
  const w: CastleWallSection = {
    id: `tw_${iceRatio}`,
    team: "ENEMY",
    slotIndex: 1,
    x: 500,
    y: 122,
    width: 210,
    hp: totalHp,
    maxHp: 200,
    reinforceLevel: 0,
    snowMass: 0,
    iceMass: 0,
    meltWaterMass: 0,
    temperatureC: tempC,
  };
  initWallMaterialPf(w, iceRatio, tempC);
  return w;
}

test("要塞スタイル3種のデータ定義とステージごとの敵要塞スタイル変化・設定永続化が機能する", () => {
  const repo = new StageDataRepository();
  const stages = repo.getStages();
  assert.equal(stages[0].enemyFortressStyle, "BALANCED");
  assert.equal(stages[1].enemyFortressStyle, "FORTIFIED");
  assert.equal(stages[2].enemyFortressStyle, "AGGRESSIVE");

  for (const id of ["BALANCED", "AGGRESSIVE", "FORTIFIED"] as const) {
    const s = FORTRESS_STYLES_FS[id];
    assert.equal(s.slots.length, 5, `${id} は配置5枠を持つこと`);
  }

  const vm = new GameViewModel(repo);
  vm.setAllyFortressStyle("FORTIFIED");
  vm.updatePrefs({ themeMode: "dark", soundMuted: true });
  const loadedPrefs = repo.loadPrefs();
  assert.equal(loadedPrefs.allyFortressStyle, "FORTIFIED");
  assert.equal(loadedPrefs.themeMode, "dark");
  assert.equal(loadedPrefs.soundMuted, true);

  vm.startStage("stage_2_powder_blizzard", 701, { teamSize: 5 });
  const s = vm.getUiState();
  assert.equal(s.allyFortressStyle, "FORTIFIED");
  assert.equal(s.enemyFortressStyle, "FORTIFIED");
  assert.ok(s.allyFortressStage >= 1, "FORTIFIED 開幕は要塞化段階が立ち上がっていること");
  assert.ok(s.allyWalls[1].maxHp > 110, "FORTIFIED は壁HP倍率 1.35 が効くこと");
  assert.ok(s.allyWalls[1].iceMass > 0, "FORTIFIED は初期氷質量を持つこと");
});

test("戦略画面は戦闘時間を完全停止し、配置変更は戦略画面内でのみ許可される", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 702, { teamSize: 4 }, "BALANCED");

  const unit = vm.getUiState().allies[0];
  const initialSlot = unit.assignedSlotIndex;
  // 戦略画面が閉じている間は配置変更が拒否されること
  assert.equal(vm.assignUnitToSlot(unit.id, 4), false);
  assert.equal(vm.getUiState().allies[0].assignedSlotIndex, initialSlot);

  // 時間を進める
  vm.tick(0.05);
  const tBefore = vm.getUiState().elapsedSec;
  assert.ok(tBefore > 0);

  // 戦略画面を開く → 時間完全停止
  assert.equal(vm.setStrategyOpen(true), true);
  for (let i = 0; i < 40; i++) {
    vm.tick(0.05);
  }
  assert.equal(vm.getUiState().elapsedSec, tBefore, "戦略画面中は戦闘時間が1ミリ秒も進まないこと");

  // 戦略画面中なら空き枠4への移動とスワップが成功すること（保管箱slotOrderは不変）
  const origSlotOrder = unit.slotOrder;
  assert.equal(vm.assignUnitToSlot(unit.id, 4), true);
  assert.equal(unit.assignedSlotIndex, 4);
  assert.equal(unit.elevation, 8, "配置枠移動に標高が連動すること");
  assert.equal(unit.slotOrder, origSlotOrder, "個人保管木箱の slotOrder は不動であること");

  const maker = vm.getUiState().allies.find((u) => u.role === "MAKER")!;
  const makerOldSlot = maker.assignedSlotIndex;
  assert.equal(vm.assignUnitToSlot(unit.id, makerOldSlot), true);
  assert.equal(unit.assignedSlotIndex, makerOldSlot);
  assert.equal(maker.assignedSlotIndex, 4);

  // 閉じると時間再開・再び配置変更不可
  assert.equal(vm.setStrategyOpen(false), true);
  assert.equal(vm.assignUnitToSlot(unit.id, 0), false);
  vm.tick(0.05);
  assert.ok(vm.getUiState().elapsedSec > tBefore);
});

test("無法必殺技4種は雪コスト・クールダウン・氷結条件・自律と任意の両系統で動作する", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 703, { teamSize: 4, enemyLogisticsInterval: 99 });

  const allies = vm.getUiState().allies;
  assert.equal(allies.find((u) => u.role === "THROWER")?.special.payloadKind, "EXPLOSIVE_SNOWBALL");
  assert.equal(allies.find((u) => u.role === "MAKER")?.special.payloadKind, "FLAME_DRONE");
  assert.equal(allies.find((u) => u.role === "WALL_BUILDER")?.special.payloadKind, "SNOW_EATER_PUPPY");
  assert.equal(allies.find((u) => u.role === "WALL_REINFORCER")?.special.payloadKind, "SUPER_ICE_BALL");

  // 1. 任意発動テスト（autoFire=false にして手動発射）
  const thrower = allies.find((u) => u.role === "THROWER")!;
  vm.setUnitAutoFire(thrower.id, false);
  // チャージ0の初期状態では発動不可
  assert.equal(vm.triggerUnitSpecial(thrower.id), false);

  // チャージ満了まで進める（雪0ではまだ撃てない）
  for (let i = 0; i < Math.ceil(15 / 0.05); i++) vm.tick(0.05);
  assert.equal(vm.triggerUnitSpecial(thrower.id), false, "雪コスト不足では発動不可");

  // 雪を供給して任意発動
  vm.scoopAt(400, WORK_AREA_BOUNDS.top + 40, 70);
  vm.distributeToStorage(thrower.id, 70);
  const snowBefore = thrower.storage.snowAmount;
  assert.equal(vm.triggerUnitSpecial(thrower.id), true, "任意発動が成功すること");
  assert.equal(
    Math.round(snowBefore - thrower.storage.snowAmount),
    SPECIAL_PAYLOAD_SPECS_SC.EXPLOSIVE_SNOWBALL.snowCost,
    "雪コスト55が消費されること"
  );
  assert.equal(thrower.special.chargeSec, 0, "発動後にクールダウンが0にリセットされること");

  // 2. 大氷玉は FROZEN_ICE 条件が必須
  const reinforcer = allies.find((u) => u.role === "WALL_REINFORCER")!;
  vm.setUnitAutoFire(reinforcer.id, false);
  reinforcer.special.chargeSec = reinforcer.special.cooldownSec;
  reinforcer.storage.snowAmount = 60;
  reinforcer.storage.hasMelted = false;
  reinforcer.storage.temperatureC = -1.5;
  reinforcer.storage.moistureState = "PACKABLE";
  assert.equal(vm.triggerUnitSpecial(reinforcer.id), false, "未氷結状態では大氷玉は発動不可");
  reinforcer.storage.hasMelted = true;
  reinforcer.storage.moistureState = "FROZEN_ICE";
  assert.equal(vm.triggerUnitSpecial(reinforcer.id), true, "氷結状態なら大氷玉が発動可能");

  // 3. 自律発動テスト（autoFire=true, elapsedSec >= 6.0）
  const builder = allies.find((u) => u.role === "WALL_BUILDER")!;
  vm.setUnitAutoFire(builder.id, true);
  builder.special.chargeSec = builder.special.cooldownSec;
  builder.storage.snowAmount = 80;
  assert.ok(vm.getUiState().elapsedSec >= AUTO_SPECIAL_GRACE_SEC_SC);
  const firedBefore = builder.special.firedCount;
  vm.tick(0.05);
  assert.equal(builder.special.firedCount, firedBefore + 1, "条件成立時に自律発動すること");
});

test("相性表なし空間演算から火炎・爆薬・子犬の相性が連続物理として創発する", () => {
  // (a) 火炎熱流束: 雪壁を氷壁の 2.5 倍以上速く溶かし溶け水を生成する
  const snowHeat = makeTestWallBf(0.0, -1.5, 100);
  const iceHeat = makeTestWallBf(0.85, -1.5, 100);
  const snowMelted = applyHeatFluxPf(snowHeat, 42.0, 16.0, 0.5);
  const iceMelted = applyHeatFluxPf(iceHeat, 42.0, 16.0, 0.5);
  assert.ok(
    snowMelted >= iceMelted * 2.5,
    `火炎融解比が2.5倍以上であること (snow=${snowMelted.toFixed(2)}, ice=${iceMelted.toFixed(2)})`
  );
  assert.ok(snowHeat.meltWaterMass > 0, "融解分が meltWaterMass へ保存移行されること");

  // (b) 爆薬衝撃波: 氷壁を雪壁の 3.0 倍以上破砕し、雪壁は衝撃を吸収する
  const snowBlast = makeTestWallBf(0.0, -1.5, 100);
  const iceBlast = makeTestWallBf(0.85, -1.5, 100);
  const snowShattered = applyBlastPressurePf(snowBlast, 25, 0.4);
  const iceShattered = applyBlastPressurePf(iceBlast, 25, 0.4);
  assert.ok(
    iceShattered >= snowShattered * 3.0,
    `爆薬破砕比が3.0倍以上であること (ice=${iceShattered.toFixed(2)}, snow=${snowShattered.toFixed(2)})`
  );

  // (c) 子犬摂食: 雪壁は速く食べられるが氷壁は硬くてほとんど食べられない
  const snowPuppy = makeTestWallBf(0.0, -1.5, 100);
  const icePuppy = makeTestWallBf(0.85, -1.5, 100);
  const snowEaten = applyScoopFluxPf(snowPuppy, 38.0, 1.0);
  const iceEaten = applyScoopFluxPf(icePuppy, 38.0, 1.0);
  assert.ok(snowEaten > 20, `雪壁は速く食べられること (${snowEaten.toFixed(2)})`);
  assert.equal(iceEaten, 0, `高氷比率壁は硬くて食べられないこと (${iceEaten.toFixed(2)})`);
  assert.ok(deriveWallPhysicsPf(icePuppy).hardness > 0.95);

  // (d) 溶け水が -1.0℃ 以下で再凍結して iceMass へ戻ること（SnowPhysicsEngine 閾値共有）
  const refreezeWall = makeTestWallBf(0.0, -4.0, 60);
  refreezeWall.meltWaterMass = 20;
  const iceBefore = refreezeWall.iceMass;
  for (let i = 0; i < 20; i++) {
    stepWallFieldPf(refreezeWall, -4.0, 0.1);
  }
  assert.ok(refreezeWall.iceMass > iceBefore, "氷点下では溶け水が氷へ再凍結すること");
});

test("サウンド時間停止ゲートは戦闘・連続音を遮断し戦略UI音4種のみ許可する", () => {
  const s = new SoundSynthesizer();
  s.setWorldPaused(true);
  assert.equal(s.isCueAllowed("STRATEGY_OPEN"), true);
  assert.equal(s.isCueAllowed("STRATEGY_CLOSE"), true);
  assert.equal(s.isCueAllowed("SLOT_ASSIGN"), true);
  assert.equal(s.isCueAllowed("UI_TOGGLE"), true);
  assert.equal(s.isCueAllowed("RUB"), false);
  assert.equal(s.isCueAllowed("FLAME_DRONE_JET"), false);
  assert.equal(s.isCueAllowed("PUPPY_CHOMP"), false);
  assert.equal(s.isCueAllowed("EXPLOSIVE_DETONATE"), false);

  s.setWorldPaused(false);
  assert.equal(s.isCueAllowed("FLAME_DRONE_JET"), true);
  s.setMuted(true);
  assert.equal(s.isCueAllowed("STRATEGY_OPEN"), false);
});
