import assert from "node:assert/strict";
import test from "node:test";
import { DeterministicPrng } from "../src/model/DeterministicPrng.js";
import {
  ALLY_WALL_Y,
  ENEMY_CASTLE_Y,
  ENEMY_WALL_Y,
  FrontlineAIController,
  WALL_BUILD_SNOW_COST,
  WALL_REINFORCE_SNOW_COST,
} from "../src/model/FrontlineAIController.js";
import {
  FP_PLAYER_BOUNDS,
  FP_PITCH_MAX,
  FP_PITCH_MIN,
  FirstPersonController,
} from "../src/model/FirstPersonController.js";
import { SnowPhysicsEngine } from "../src/model/SnowPhysicsEngine.js";
import { WORK_AREA_BOUNDS } from "../src/model/SpacePacketEngine.js";
import { Projectile } from "../src/model/types.js";
import { StageDataRepository } from "../src/repository/StageDataRepository.js";
import { GameViewModel } from "../src/viewmodel/GameViewModel.js";

test("クラス名差し替えと4人版/5人版の役割分担・個人保管場所生成が設定通りに機能する", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);

  // 4人版＋カスタムクラス名差し替え
  vm.startStage("stage_1_standard", 101, {
    allyClassName: "2年5組",
    enemyClassName: "2年1組",
    teamSize: 4,
  });
  const s4 = vm.getUiState();
  assert.equal(s4.allyCastle.className, "2年5組");
  assert.equal(s4.enemyCastle.className, "2年1組");
  assert.equal(s4.teamSize, 4);
  assert.equal(s4.allies.length, 4);
  assert.equal(s4.enemies.length, 4);
  assert.equal(s4.allies.filter((u) => u.role === "THROWER").length, 1);
  assert.equal(s4.allies.filter((u) => u.role === "MAKER").length, 1);
  assert.equal(s4.allies.filter((u) => u.role === "WALL_BUILDER").length, 1);
  assert.equal(s4.allies.filter((u) => u.role === "WALL_REINFORCER").length, 1);
  for (const unit of [...s4.allies, ...s4.enemies]) {
    assert.ok(unit.storage, "全クラスメイトが個人保管場所を持つこと");
    assert.equal(unit.storage.snowAmount, 0, "初期保管雪は0であること");
    assert.equal(unit.ammoQueue.length, 0, "初期弾薬は0であること");
  }

  // 5人版（投げる係×2＋他1人ずつ）
  vm.setTeamSizeOverride(5);
  vm.startStage("stage_1_standard", 102);
  const s5 = vm.getUiState();
  assert.equal(s5.teamSize, 5);
  assert.equal(s5.allies.length, 5);
  assert.equal(s5.enemies.length, 5);
  assert.equal(s5.allies.filter((u) => u.role === "THROWER").length, 2);
  assert.equal(s5.allies.filter((u) => u.role === "MAKER").length, 1);
  assert.equal(s5.allies.filter((u) => u.role === "WALL_BUILDER").length, 1);
  assert.equal(s5.allies.filter((u) => u.role === "WALL_REINFORCER").length, 1);
});

test("雪の流れが一本化され、空保管場所では投げず、収集→配布→作る係→投げる係で投擲される", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 202, { teamSize: 4 });

  // 何も配らない状態では弾も作られず投げられない
  for (let i = 0; i < 60; i++) {
    vm.tick(0.05);
  }
  assert.equal(vm.getUiState().stats.craftedCount, 0);
  assert.equal(vm.getUiState().stats.thrownCount, 0);
  assert.equal(vm.getUiState().facilities.length, 0, "G3旧設備は無効（常に空）");

  // フィールドの雪グリッドから採取して、作る係へ配布
  const maker = vm.getUiState().allies.find((u) => u.role === "MAKER")!;
  const scooped = vm.scoopAt(400, WORK_AREA_BOUNDS.top + 40, 45);
  assert.equal(scooped, true);
  assert.ok(vm.getUiState().carrier.snowAmount >= 40);

  const distributed = vm.distributeToStorage(maker.id);
  assert.equal(distributed, true);
  assert.ok(maker.storage.snowAmount >= 40);
  assert.equal(vm.getUiState().carrier.snowAmount, 0);

  // 作る係が玉にしてパスし、投げる係が投擲するまで進める
  for (let i = 0; i < 120; i++) {
    vm.tick(0.05);
  }
  const after = vm.getUiState();
  assert.ok(after.stats.craftedCount >= 1, "作る係が保管雪から雪玉を作ること");
  assert.ok(after.stats.thrownCount >= 1, "投げる係が受け取った雪玉を投擲すること");
});

test("個人保管場所の温度管理：擦ると温まり溶け、溶けた後に仰いで冷ますと凍って氷玉になる", () => {
  const physics = new SnowPhysicsEngine();

  // 1. パウダー雪：そのままでは CRUMBLE、擦って摩擦熱と温度を上げると OPTIMAL
  const powderStorage = physics.createStorage(-7.5, 0.28, 40);
  assert.equal(powderStorage.moistureState, "DRY_POWDER");
  assert.equal(physics.evaluateStorageSnowball(powderStorage).phase, "CRUMBLE");

  for (let i = 0; i < 5; i++) {
    physics.rubStorage(powderStorage, 0.8);
  }
  assert.equal(powderStorage.moistureState, "PACKABLE");
  assert.equal(physics.evaluateStorageSnowball(powderStorage).phase, "OPTIMAL");

  // 2. 擦り続けると雪が溶ける（hasMelted = true, moistureState = MELTED）
  let melted = false;
  for (let i = 0; i < 15; i++) {
    if (physics.rubStorage(powderStorage, 0.8).meltedNow) melted = true;
  }
  assert.equal(melted, true, "擦り続けると融解イベントが発火すること");
  assert.equal(powderStorage.hasMelted, true);
  assert.equal(powderStorage.moistureState, "MELTED");

  // 3. 溶けたあとにうちわで仰いで冷ますと凍って氷玉（FROZEN_ICE -> ICE）になる
  let froze = false;
  for (let i = 0; i < 10; i++) {
    if (physics.fanStorage(powderStorage, 0.8).frozeNow) froze = true;
  }
  assert.equal(froze, true, "溶けたあとに冷ますと凍結イベントが発火すること");
  assert.equal(powderStorage.moistureState, "FROZEN_ICE");
  const iceSpec = physics.craftSnowballFromStorage(powderStorage, 18);
  assert.ok(iceSpec !== null);
  assert.equal(iceSpec!.phase, "ICE");

  // 4. 一度も溶けていない雪を冷やしても氷（FROZEN_ICE）にはならない
  const dryOnlyStorage = physics.createStorage(-2.0, 0.5, 40);
  assert.equal(dryOnlyStorage.hasMelted, false);
  for (let i = 0; i < 12; i++) {
    const res = physics.fanStorage(dryOnlyStorage, 0.8);
    assert.equal(res.frozeNow, false);
  }
  assert.ok(dryOnlyStorage.moistureState !== "FROZEN_ICE");
});

test("氷玉は反則ゲームオーバーにならず、自軍城壁に実ダメージを与えつつ敵へ高威力で届く諸刃仕様", () => {
  const repo = new StageDataRepository();
  const stage = repo.createStageConfig("stage_1_standard", {
    teamSize: 4,
    enemyLogisticsInterval: 99,
  });
  const physics = new SnowPhysicsEngine();
  const ai = new FrontlineAIController(physics);
  const prng = new DeterministicPrng(303);
  const bf = ai.createBattlefield(stage, prng, 4);

  // 全区画に敵壁がある状態にし、味方の投げる係が氷玉を中央へ投擲（自軍中央壁＋敵中央壁を通過）
  bf.enemyWalls[0].hp = stage.wallBaseMaxHp;
  bf.enemyWalls[2].hp = stage.wallBaseMaxHp;
  const allyCenterWall = bf.allyWalls[1];
  assert.ok(allyCenterWall.hp > 0);
  const beforeAllyWallHp = allyCenterWall.hp;

  const enemyCenterWall = bf.enemyWalls[1];
  assert.ok(enemyCenterWall.hp > 0);
  const beforeEnemyWallHp = enemyCenterWall.hp;

  const thrower = bf.allies.find((u) => u.role === "THROWER")!;
  const iceSpec = physics.buildSpec("ICE", 1.18, 95, "MAKER", 1.0);
  thrower.ammoQueue.push(iceSpec);
  thrower.throwCooldown = 0;

  const projectiles: Projectile[] = [];
  let totalFriendlyWallDmg = 0;
  for (let i = 0; i < 80; i++) {
    const ev = ai.step(
      stage,
      bf.allyCastle,
      bf.enemyCastle,
      bf.allyWalls,
      bf.enemyWalls,
      bf.allies,
      bf.enemies,
      projectiles,
      [],
      { x: 0, y: 0 },
      prng,
      0.05
    );
    totalFriendlyWallDmg += ev.friendlyWallDamage;
  }

  assert.ok(
    allyCenterWall.hp < beforeAllyWallHp && totalFriendlyWallDmg > 0,
    "氷玉が射線上の自軍城壁に実ダメージを与えること"
  );
  assert.ok(
    enemyCenterWall.hp < beforeEnemyWallHp,
    "氷玉が敵城壁にも高威力ダメージを与えること"
  );
  assert.equal(
    beforeEnemyWallHp - enemyCenterWall.hp,
    Math.min(beforeEnemyWallHp, 85),
    "氷玉の敵城壁ダメージが最高威力(85)であること"
  );

  // ViewModel 上でも氷玉投擲で反則ゲームオーバーにならないことを確認
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 304, { teamSize: 4, enemyLogisticsInterval: 99 });
  const maker = vm.getUiState().allies.find((u) => u.role === "MAKER")!;
  vm.scoopAt(400, WORK_AREA_BOUNDS.top + 40, 40);
  vm.distributeToStorage(maker.id);
  for (let i = 0; i < 12; i++) vm.rubStorage(maker.id, 0.8);
  for (let i = 0; i < 10; i++) vm.fanStorage(maker.id, 0.8);
  assert.equal(maker.storage.moistureState, "FROZEN_ICE");
  for (let i = 0; i < 80; i++) vm.tick(0.05);
  assert.equal(vm.getUiState().phase, "PLAYING", "氷玉を投げても反則にならないこと");
  assert.ok(
    vm.getUiState().stats.friendlyWallDamage > 0,
    "ViewModel統計にも自軍城壁への諸刃ダメージが記録されること"
  );
});

test("城壁の構築・強化、2段構え防御（開口区画から城本体被弾）、城陥落による勝敗が機能する", () => {
  const repo = new StageDataRepository();
  const stage = repo.createStageConfig("stage_1_standard", {
    teamSize: 4,
    castleMaxHp: 100,
    wallBaseMaxHp: 100,
    enemyLogisticsInterval: 99,
  });
  const physics = new SnowPhysicsEngine();
  const ai = new FrontlineAIController(physics);
  const prng = new DeterministicPrng(404);
  const bf = ai.createBattlefield(stage, prng, 4);

  // 1. 城壁を作る係・強化する係に雪を配ると、左区画構築＆中央区画強化が実行される
  const builder = bf.allies.find((u) => u.role === "WALL_BUILDER")!;
  const reinforcer = bf.allies.find((u) => u.role === "WALL_REINFORCER")!;
  physics.depositToStorage(builder.storage, WALL_BUILD_SNOW_COST + 6, -1.0, 0.55);
  physics.depositToStorage(reinforcer.storage, WALL_REINFORCE_SNOW_COST + 30, -1.0, 0.55);
  assert.equal(bf.allyWalls[0].hp, 0, "開幕の左区画は未構築であること");
  const initialCenterLevel = bf.allyWalls[1].reinforceLevel;
  const initialCenterHp = bf.allyWalls[1].hp;

  const projectiles: Projectile[] = [];
  for (let i = 0; i < 100; i++) {
    ai.step(
      stage,
      bf.allyCastle,
      bf.enemyCastle,
      bf.allyWalls,
      bf.enemyWalls,
      bf.allies,
      bf.enemies,
      projectiles,
      [],
      { x: 0, y: 0 },
      prng,
      0.05
    );
  }
  assert.ok(bf.allyWalls[0].hp > 0, "城壁を作る係が未構築区画に城壁を構築すること");
  assert.ok(
    bf.allyWalls[1].hp > initialCenterHp || bf.allyWalls[1].reinforceLevel > initialCenterLevel,
    "城壁を強化する係が既存壁を修理・強化すること"
  );

  // 2. 2段構え検証：敵中央壁が残っていれば壁に当たり、壁が崩れた左開口区画からは城本体へ直撃
  const blockedShot: Projectile = {
    id: "test_blocked",
    kind: "ENEMY_SHOT",
    x: bf.allyWalls[1].x,
    y: ALLY_WALL_Y - 12,
    vx: 0,
    vy: 280,
    z: 18,
    vz: 80,
    spec: physics.buildSpec("OPTIMAL", 0.72, 92, "MAKER", 1.0),
    ageSec: 0,
    maxAgeSec: 2,
    crumbled: false,
  };
  const allyHpBefore = bf.allyCastle.hp;
  const allyWallBefore = bf.allyWalls[1].hp;
  ai.step(
    stage,
    bf.allyCastle,
    bf.enemyCastle,
    bf.allyWalls,
    bf.enemyWalls,
    bf.allies,
    bf.enemies,
    [blockedShot],
    [],
    { x: 0, y: 0 },
    prng,
    0.05
  );
  assert.ok(bf.allyWalls[1].hp < allyWallBefore, "壁が残っている区画は壁が受け止めること");
  assert.equal(bf.allyCastle.hp, allyHpBefore, "壁が受け止めた弾は城本体を傷つけないこと");

  // 開口区画（敵左壁 hp=0）から敵城へ直撃する弾
  bf.enemyWalls[0].hp = 0;
  const openShot: Projectile = {
    id: "test_open",
    kind: "ALLY_SHOT",
    x: bf.enemyWalls[0].x,
    y: ENEMY_WALL_Y + 6,
    vx: 0,
    vy: -400,
    z: 18,
    vz: 120,
    spec: physics.buildSpec("OPTIMAL", 0.72, 92, "MAKER", 1.0),
    ageSec: 0,
    maxAgeSec: 2,
    crumbled: false,
  };
  const openProjectiles = [openShot];
  let dealt = 0;
  for (let i = 0; i < 20; i++) {
    const ev = ai.step(
      stage,
      bf.allyCastle,
      bf.enemyCastle,
      bf.allyWalls,
      bf.enemyWalls,
      bf.allies,
      bf.enemies,
      openProjectiles,
      [],
      { x: 0, y: 0 },
      prng,
      0.05
    );
    dealt += ev.enemyCastleDamageDealt;
  }
  assert.ok(dealt > 0 && bf.enemyCastle.hp < stage.castleMaxHp, "開口区画から城本体に実ダメージが入ること");
  assert.ok(ENEMY_CASTLE_Y < ENEMY_WALL_Y, "敵城は敵城壁の背後にあること");

  // 3. ViewModel の勝敗判定（敵城HP=0でVICTORY、自城HP=0でGAME_OVER）
  const vmWin = new GameViewModel(repo);
  vmWin.startStage("stage_1_standard", 501, {
    castleMaxHp: 20,
    enemyLogisticsInterval: 99,
    teamSize: 4,
  });
  const winState = vmWin.getUiState();
  winState.enemyWalls[0].hp = 0;
  winState.enemyWalls[1].hp = 0;
  winState.enemyWalls[2].hp = 0;
  const winMaker = winState.allies.find((u) => u.role === "MAKER")!;
  vmWin.scoopAt(400, WORK_AREA_BOUNDS.top + 40, 30);
  vmWin.distributeToStorage(winMaker.id);
  for (let i = 0; i < 160; i++) {
    vmWin.tick(0.05);
    if (vmWin.getUiState().phase === "VICTORY") break;
  }
  assert.equal(vmWin.getUiState().phase, "VICTORY", "相手城陥落で勝利になること");

  const vmLose = new GameViewModel(repo);
  vmLose.startStage("stage_1_standard", 502, {
    castleMaxHp: 20,
    enemyLogisticsInterval: 0.4,
    teamSize: 4,
  });
  const loseState = vmLose.getUiState();
  loseState.allyWalls[0].hp = 0;
  loseState.allyWalls[1].hp = 0;
  loseState.allyWalls[2].hp = 0;
  for (let i = 0; i < 240; i++) {
    vmLose.tick(0.05);
    if (vmLose.getUiState().phase === "GAME_OVER") break;
  }
  assert.equal(vmLose.getUiState().phase, "GAME_OVER", "自軍城陥落で敗北になること");
  assert.equal(vmLose.getUiState().gameOverReason, "ALLY_CASTLE_FELL");
});

test("一人称プレイヤーのWASD歩行移動（Yaw基準・自陣境界クランプ）と視点回転（Pitchクランプ）が機能する", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 601, { teamSize: 4, enemyLogisticsInterval: 99 });

  const startX = vm.getUiState().player.x;
  const startY = vm.getUiState().player.y;

  // 北向き(yaw=0)で前進(W) → y減少、右移動(D) → x増加
  vm.setPlayerMove(1, 0);
  for (let i = 0; i < 10; i++) vm.tick(0.05);
  assert.ok(vm.getUiState().player.y < startY, "北向き前進でy座標が減少すること");

  vm.setPlayerMove(0, 1);
  for (let i = 0; i < 10; i++) vm.tick(0.05);
  assert.ok(vm.getUiState().player.x > startX, "北向き右移動でx座標が増加すること");

  // 境界クランプ確認（極端に走っても自陣範囲外に出ない）
  vm.setPlayerMove(1, 0);
  for (let i = 0; i < 120; i++) vm.tick(0.05);
  assert.ok(vm.getUiState().player.y >= FP_PLAYER_BOUNDS.minY, "自軍壁より前へ抜けないこと");

  vm.setPlayerMove(-1, -1);
  for (let i = 0; i < 200; i++) vm.tick(0.05);
  assert.ok(vm.getUiState().player.y <= FP_PLAYER_BOUNDS.maxY, "下端境界を超えないこと");
  assert.ok(vm.getUiState().player.x >= FP_PLAYER_BOUNDS.minX, "左端境界を超えないこと");

  // 視点回転 Pitch クランプ確認
  vm.rotatePlayer(0.2, 5.0);
  assert.equal(vm.getUiState().player.pitch, FP_PITCH_MAX);
  vm.rotatePlayer(-0.2, -10.0);
  assert.equal(vm.getUiState().player.pitch, FP_PITCH_MIN);
});

test("一人称視線レイキャストで雪セル採取→個人保管木箱へ配布→こする融解→扇ぐ氷結が機能する", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 602, { teamSize: 4 });

  // 足元の雪セル（8×3）へ視線を下げてフォーカスし、採取を実行
  vm.setPlayerMove(0, 0);
  vm.rotatePlayer(0, -0.75);
  let focus = vm.getUiState().player.focusTarget;
  assert.equal(focus.kind, "SNOW_CELL", "足元を見下ろすと雪セルがフォーカスされること");

  vm.selectTool("SCOOP_AND_DISTRIBUTE");
  assert.equal(vm.useFocusedTarget(), true, "視線先雪セルから採取できること");
  assert.equal(vm.useFocusedTarget(), true, "追加採取できること");
  assert.ok(vm.getUiState().carrier.snowAmount >= 35);

  // 作る係（slotOrder=1）の個人保管木箱方向を向いてフォーカスし、配布→こする→扇ぐ
  const maker = vm.getUiState().allies.find((u) => u.role === "MAKER")!;
  // 初期位置 x=500, y=495 から slotOrder=1（x約390, y約394）方向を向く
  vm.rotatePlayer(-0.82, 0.56);
  focus = vm.getUiState().player.focusTarget;
  assert.equal(focus.kind, "STORAGE", "個人保管木箱を見つめるとSTORAGEがフォーカスされること");
  if (focus.kind !== "STORAGE") return;

  const targetSlot = focus.slotOrder;
  const targetAlly = vm.getUiState().allies.find((u) => u.slotOrder === targetSlot)!;
  assert.equal(vm.useFocusedTarget(), true, "視線先の個人保管木箱へ配布できること");
  assert.ok(targetAlly.storage.snowAmount >= 35);

  // こする（融解まで）
  vm.selectTool("RUB_WARM");
  for (let i = 0; i < 14; i++) {
    vm.useFocusedTarget(0.8);
  }
  assert.equal(targetAlly.storage.hasMelted, true, "一人称の視線こすり操作で融解すること");
  assert.equal(targetAlly.storage.moistureState, "MELTED");

  // 扇ぐ（凍結＝氷結まで）
  vm.selectTool("FAN_COOL");
  for (let i = 0; i < 12; i++) {
    vm.useFocusedTarget(0.8);
  }
  assert.equal(targetAlly.storage.moistureState, "FROZEN_ICE", "溶けた雪を扇いで氷結すること");
  assert.ok(maker.id.length > 0);
});

test("狙って投げるチャージ投擲は雪の流れ一本化を守り、強弱初速差と氷玉諸刃が機能する", () => {
  const repo = new StageDataRepository();
  const vm = new GameViewModel(repo);
  vm.startStage("stage_1_standard", 603, { teamSize: 4, enemyLogisticsInterval: 99 });

  // 1. 弾薬0の初期状態では無から玉を作れない
  assert.equal(vm.getAvailableAmmoCount(), 0);
  assert.equal(vm.startPlayerThrowCharge(), false, "弾切れ時はチャージ投擲不可");
  assert.equal(vm.getUiState().player.heldBall, null);

  // 2. 弱チャージと強チャージの初速差を直接確認
  const fp = new FirstPersonController();
  const pWeak = fp.createInitialState();
  pWeak.heldBall = {
    id: "t_weak",
    phase: "OPTIMAL",
    density: 0.72,
    mass: 0.4,
    dragCoeff: 0.22,
    qualityScore: 90,
    sizeScale: 1,
    source: "MAKER",
  };
  pWeak.isChargingThrow = true;
  pWeak.throwCharge = 0.1;
  const weakProj = fp.releaseThrowCharge(pWeak)!;

  const pStrong = fp.createInitialState();
  pStrong.heldBall = { ...weakProj.spec, id: "t_strong" };
  pStrong.isChargingThrow = true;
  pStrong.throwCharge = 1.0;
  const strongProj = fp.releaseThrowCharge(pStrong)!;
  assert.ok(
    Math.hypot(strongProj.vx, strongProj.vy) > Math.hypot(weakProj.vx, weakProj.vy),
    "強チャージは弱チャージより水平初速が大きいこと"
  );

  // 3. 作る係→THROWER→プレイヤー引き取り→キャンセル返却（弾数保存）
  const maker = vm.getUiState().allies.find((u) => u.role === "MAKER")!;
  vm.scoopAt(400, WORK_AREA_BOUNDS.top + 40, 45);
  vm.distributeToStorage(maker.id);
  for (let i = 0; i < 12; i++) vm.rubStorage(maker.id, 0.8);
  for (let i = 0; i < 10; i++) vm.fanStorage(maker.id, 0.8);
  assert.equal(maker.storage.moistureState, "FROZEN_ICE");

  // 作る係が氷玉を製作してTHROWERへパスするまで進める（AIが即投げ切る前に確保）
  let ammoReady = false;
  for (let i = 0; i < 80; i++) {
    vm.tick(0.05);
    if (vm.getAvailableAmmoCount() > 0) {
      ammoReady = true;
      break;
    }
  }
  assert.equal(ammoReady, true, "作る係から氷玉がTHROWERへ装填されること");

  const beforeCount = vm.getAvailableAmmoCount();
  assert.equal(vm.startPlayerThrowCharge(), true, "装填済み雪玉を引き取ってチャージ開始できること");
  assert.equal(vm.getUiState().player.heldBall?.phase, "ICE");
  assert.equal(vm.getAvailableAmmoCount(), beforeCount, "引き取り中も合計弾数が保存されること");

  // キャンセル時は弾数が消えず返却される
  vm.cancelPlayerThrowCharge();
  assert.equal(vm.getUiState().player.heldBall, null);
  assert.equal(vm.getAvailableAmmoCount(), beforeCount, "キャンセル返却で弾数が保存されること");

  // 再度チャージ→フルチャージ発射で自軍中央壁へ氷玉諸刃ダメージが入りつつ敵側へ届く
  const allyWallBefore = vm.getUiState().allyWalls[1].hp;
  assert.equal(vm.startPlayerThrowCharge(), true);
  for (let i = 0; i < 20; i++) vm.tick(0.05);
  assert.equal(vm.releasePlayerThrow(), true, "チャージ解放でプレイヤー投擲が発射されること");
  for (let i = 0; i < 80; i++) vm.tick(0.05);
  assert.ok(
    vm.getUiState().allyWalls[1].hp < allyWallBefore,
    "後方からのプレイヤー氷玉投擲でも自軍壁に実ダメージ（諸刃）が適用されること"
  );
  assert.equal(vm.getUiState().phase, "PLAYING", "氷玉投擲で反則退場にならないこと");
});
