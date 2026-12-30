import { ALLY_WALL_Y } from "./FrontlineAIController.js";
import { getStorageSlotBounds, SpacePacketEngine } from "./SpacePacketEngine.js";
import {
  CombatUnit,
  FirstPersonPlayerState,
  FocusTarget,
  HandActionKind,
  Projectile,
  SnowballSpec,
  SpacePacketGrid,
  TeamSizeVariant,
} from "./types.js";

/** 一人称操作の仮置き定数（02-game-design.md §4.2 準拠・調整対象） */
export const FP_PLAYER_BOUNDS = {
  minX: 56,
  maxX: 944,
  minY: ALLY_WALL_Y + 18, // 260（自軍壁の背後まで接近可能）
  maxY: 608,
} as const;

export const FP_START_X = 500;
/** 開始位置: 手前に個人保管木箱群(354..434)、奥にコの字自軍城・壁3区画・敵城・校舎が一望できる位置 */
export const FP_START_Y = 495;
export const FP_EYE_HEIGHT = 44;
export const FP_PITCH_MIN = -1.15;
export const FP_PITCH_MAX = 1.0;
export const FP_MOVE_SPEED = 185;
export const FP_WORK_REACH = 195;
export const FP_FULL_CHARGE_SEC = 0.85;
export const FP_CHARGE_SPEED_MIN = 0.48;
export const FP_CHARGE_SPEED_MAX = 1.26;
export const FP_STORAGE_BOX_TOP_Y = 24;
export const FP_GROUND_HIT_Y = 4;

/**
 * 一人称視点プレイヤーの移動・視点・視線レイキャスト・チャージ投擲を制御するドメインエンジン
 * - 無から雪玉は作らない（G-FP1：味方 THROWER.ammoQueue の完成玉を 1 球引き取って投擲）。
 * - キャンセル時は heldBall を味方 THROWER へ返却し、合計弾数を保存する。
 */
export class FirstPersonController {
  private nextPlayerProjId = 1;

  /** 開幕時の一人称プレイヤー状態を生成する */
  public createInitialState(): FirstPersonPlayerState {
    return {
      x: FP_START_X,
      y: FP_START_Y,
      eyeHeight: FP_EYE_HEIGHT,
      bobPhase: 0,
      yaw: 0,
      pitch: -0.06,
      moveForward: 0,
      moveRight: 0,
      isChargingThrow: false,
      throwCharge: 0,
      heldBall: null,
      focusTarget: { kind: "NONE" },
      handAction: "IDLE",
      handAnimSec: 0,
      pointerLocked: false,
      recoilShake: 0,
      noAmmoFlashSec: 0,
    };
  }

  /** 移動入力（-1..+1）を設定する */
  public setMoveInput(player: FirstPersonPlayerState, forward: number, right: number): void {
    player.moveForward = clampFp(forward, -1, 1);
    player.moveRight = clampFp(right, -1, 1);
  }

  /** カメラ角度を回転させる（Pitch はクランプ） */
  public rotateCamera(
    player: FirstPersonPlayerState,
    deltaYaw: number,
    deltaPitch: number
  ): void {
    player.yaw = wrapYawFp(player.yaw + deltaYaw);
    player.pitch = clampFp(player.pitch + deltaPitch, FP_PITCH_MIN, FP_PITCH_MAX);
  }

  /** 一時手元モーションを起動する */
  public triggerHandAction(
    player: FirstPersonPlayerState,
    action: HandActionKind,
    durationSec: number
  ): void {
    player.handAction = action;
    player.handAnimSec = Math.max(0.05, durationSec);
  }

  /** 1フレーム更新：歩行移動・ヘッドボブ・チャージ進行・減衰・視線レイキャスト */
  public step(
    player: FirstPersonPlayerState,
    spaceEngine: SpacePacketEngine,
    packets: SpacePacketGrid,
    allies: readonly CombatUnit[],
    teamSize: TeamSizeVariant,
    dt: number
  ): void {
    // 1. 水平移動（yaw=0 は北＝論理 -Y 方向、右は +X 方向）
    const rawF = player.moveForward;
    const rawR = player.moveRight;
    const inputLen = Math.hypot(rawF, rawR);
    if (inputLen > 0.01) {
      const nf = rawF / Math.max(1, inputLen);
      const nr = rawR / Math.max(1, inputLen);
      const forwardX = Math.sin(player.yaw);
      const forwardY = -Math.cos(player.yaw);
      const rightX = Math.cos(player.yaw);
      const rightY = Math.sin(player.yaw);

      const moveX = (forwardX * nf + rightX * nr) * FP_MOVE_SPEED * dt;
      const moveY = (forwardY * nf + rightY * nr) * FP_MOVE_SPEED * dt;

      player.x = clampFp(player.x + moveX, FP_PLAYER_BOUNDS.minX, FP_PLAYER_BOUNDS.maxX);
      player.y = clampFp(player.y + moveY, FP_PLAYER_BOUNDS.minY, FP_PLAYER_BOUNDS.maxY);
      player.bobPhase = (player.bobPhase + dt * 9.5) % (Math.PI * 2);
    }

    // 2. チャージ進行
    if (player.isChargingThrow && player.heldBall) {
      player.throwCharge = Math.min(1, player.throwCharge + dt / FP_FULL_CHARGE_SEC);
      player.handAction = "CHARGE";
    }

    // 3. 手元一時アニメ・反動・弾切れ表示の減衰
    if (player.handAnimSec > 0) {
      player.handAnimSec = Math.max(0, player.handAnimSec - dt);
      if (player.handAnimSec === 0) {
        player.handAction = player.isChargingThrow ? "CHARGE" : "IDLE";
      }
    } else if (!player.isChargingThrow && player.handAction !== "IDLE") {
      player.handAction = "IDLE";
    }

    if (player.recoilShake > 0) {
      player.recoilShake = Math.max(0, player.recoilShake - dt * 3.8);
    }
    if (player.noAmmoFlashSec > 0) {
      player.noAmmoFlashSec = Math.max(0, player.noAmmoFlashSec - dt);
    }

    // 4. 3D 視線レイキャスト（個人保管箱優先 → 雪セル 8×3）
    player.focusTarget = this.computeFocusTarget(player, spaceEngine, packets, allies, teamSize);
  }

  /**
   * 画面中央の視線方向へレイを飛ばし、個人保管箱（優先）または雪セルとの交差を返す
   */
  public computeFocusTarget(
    player: FirstPersonPlayerState,
    spaceEngine: SpacePacketEngine,
    packets: SpacePacketGrid,
    allies: readonly CombatUnit[],
    teamSize: TeamSizeVariant
  ): FocusTarget {
    const ox = player.x;
    const oy = player.eyeHeight;
    const oz = player.y;

    const cosP = Math.cos(player.pitch);
    const dx = Math.sin(player.yaw) * cosP;
    const dy = Math.sin(player.pitch);
    const dz = -Math.cos(player.yaw) * cosP;

    // 1. 個人保管箱（3D AABB）との最短交差を探索
    let bestStorage: FocusTarget = { kind: "NONE" };
    let bestStorageDist = FP_WORK_REACH + 1;

    for (const unit of allies) {
      const b = getStorageSlotBounds(unit.slotOrder, teamSize);
      const tHit = rayIntersectAabbFp(
        ox,
        oy,
        oz,
        dx,
        dy,
        dz,
        b.left,
        0,
        b.top,
        b.left + b.width,
        FP_STORAGE_BOX_TOP_Y,
        b.top + b.height
      );
      if (tHit !== null && tHit >= 0 && tHit <= FP_WORK_REACH && tHit < bestStorageDist) {
        bestStorageDist = tHit;
        bestStorage = {
          kind: "STORAGE",
          slotOrder: unit.slotOrder,
          unitId: unit.id,
          hitX: ox + dx * tHit,
          hitY: oz + dz * tHit,
          distance: tHit,
        };
      }
    }

    if (bestStorage.kind === "STORAGE") {
      return bestStorage;
    }

    // 2. 地面雪セル平面 (worldY = FP_GROUND_HIT_Y) との交差判定
    if (dy < -0.02) {
      const tGround = (FP_GROUND_HIT_Y - oy) / dy;
      if (tGround >= 0 && tGround <= FP_WORK_REACH) {
        const hitX = ox + dx * tGround;
        const hitZ = oz + dz * tGround;
        const cell = spaceEngine.getCellAt(packets, hitX, hitZ);
        if (cell) {
          return {
            kind: "SNOW_CELL",
            col: cell.col,
            row: cell.row,
            hitX,
            hitY: hitZ,
            distance: tGround,
          };
        }
      }
    }

    return { kind: "NONE" };
  }

  /**
   * 投擲チャージ開始（味方 THROWER.ammoQueue から 1 球引き取り。弾切れ時は false）
   */
  public beginThrowCharge(
    player: FirstPersonPlayerState,
    allies: readonly CombatUnit[]
  ): boolean {
    if (player.isChargingThrow && player.heldBall) {
      return true;
    }

    if (!player.heldBall) {
      const donor = this.pickThrowerWithMostAmmo(allies);
      if (!donor || donor.ammoQueue.length === 0) {
        player.noAmmoFlashSec = 0.7;
        player.recoilShake = Math.max(player.recoilShake, 0.2);
        this.triggerHandAction(player, "IDLE", 0.08);
        return false;
      }
      player.heldBall = donor.ammoQueue.shift()!;
    }

    player.isChargingThrow = true;
    player.throwCharge = 0.08;
    player.handAction = "CHARGE";
    return true;
  }

  /**
   * 投擲キャンセル（heldBall を生存中の残弾最少 THROWER 先頭へ返却して弾数保存）
   */
  public cancelThrowCharge(
    player: FirstPersonPlayerState,
    allies: readonly CombatUnit[]
  ): void {
    player.isChargingThrow = false;
    player.throwCharge = 0;

    if (player.heldBall) {
      const receiver = this.pickThrowerWithLeastAmmo(allies);
      if (receiver) {
        receiver.ammoQueue.unshift(player.heldBall);
        player.heldBall = null;
      }
    }

    if (player.handAction === "CHARGE") {
      player.handAction = "IDLE";
    }
  }

  /**
   * チャージ解放で ALLY_SHOT 弾道を生成する（未チャージ／弾なしは null）
   */
  public releaseThrowCharge(player: FirstPersonPlayerState): Projectile | null {
    if (!player.isChargingThrow || !player.heldBall) {
      return null;
    }

    const spec: SnowballSpec = player.heldBall;
    const charge = clampFp(player.throwCharge, 0, 1);

    player.heldBall = null;
    player.isChargingThrow = false;
    player.throwCharge = 0;
    player.recoilShake = Math.max(player.recoilShake, 0.28 + charge * 0.45);
    this.triggerHandAction(player, "THROW", 0.44);

    // 02-game-design.md §2.2 / §4.2: チャージ強弱は初速倍率 (0.48..1.26) に作用（ダメージ倍率は変えない）
    const baseSpeed =
      spec.phase === "ICE"
        ? 390
        : spec.phase === "OPTIMAL"
          ? 340
          : spec.phase === "HEAVY"
            ? 210
            : 270;
    const speedScale =
      FP_CHARGE_SPEED_MIN + (FP_CHARGE_SPEED_MAX - FP_CHARGE_SPEED_MIN) * charge;
    const speed = baseSpeed * speedScale;

    const dirX = Math.sin(player.yaw);
    const dirY = -Math.cos(player.yaw);
    const pitchLift = Math.max(-0.15, Math.min(0.65, player.pitch + 0.16));
    const vz = (spec.phase === "HEAVY" ? 95 : 120) * (0.68 + charge * 0.56) + pitchLift * 150;

    return {
      id: `pproj_${this.nextPlayerProjId++}`,
      kind: "ALLY_SHOT",
      x: player.x + dirX * 14,
      y: player.y + dirY * 14,
      vx: dirX * speed,
      vy: dirY * speed,
      z: 30,
      vz,
      spec,
      ageSec: 0,
      maxAgeSec: 3.6,
      crumbled: false,
      piercedOwnWall: false,
      piercedEnemyWall: false,
    };
  }

  /** 味方 THROWER 全体の共有残弾数（heldBall 除く）を算出する */
  public countAvailableThrowerAmmo(allies: readonly CombatUnit[]): number {
    let total = 0;
    for (const u of allies) {
      if (u.role === "THROWER" && u.downSec <= 0) {
        total += u.ammoQueue.length;
      }
    }
    return total;
  }

  private pickThrowerWithMostAmmo(allies: readonly CombatUnit[]): CombatUnit | null {
    const candidates = allies.filter(
      (u) => u.role === "THROWER" && u.downSec <= 0 && u.ammoQueue.length > 0
    );
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.ammoQueue.length - a.ammoQueue.length);
    return candidates[0];
  }

  private pickThrowerWithLeastAmmo(allies: readonly CombatUnit[]): CombatUnit | null {
    const candidates = allies.filter((u) => u.role === "THROWER" && u.downSec <= 0);
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.ammoQueue.length - b.ammoQueue.length);
    return candidates[0];
  }
}

/** スラブ法による 3D レイ × AABB 交差判定（交差距離または null を返す） */
function rayIntersectAabbFp(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number
): number | null {
  let tMin = 0;
  let tMax = Infinity;

  const axes: Array<[number, number, number, number]> = [
    [ox, dx, minX, maxX],
    [oy, dy, minY, maxY],
    [oz, dz, minZ, maxZ],
  ];

  for (const [o, d, lo, hi] of axes) {
    if (Math.abs(d) < 1e-6) {
      if (o < lo || o > hi) return null;
    } else {
      let t1 = (lo - o) / d;
      let t2 = (hi - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return null;
    }
  }

  return tMin >= 0 ? tMin : tMax >= 0 ? tMax : null;
}

function wrapYawFp(yaw: number): number {
  const twoPi = Math.PI * 2;
  let r = yaw % twoPi;
  if (r > Math.PI) r -= twoPi;
  if (r < -Math.PI) r += twoPi;
  return r;
}

function clampFp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
