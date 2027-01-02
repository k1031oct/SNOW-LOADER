import { PlayerTool } from "../model/types.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";
import { SoundSynthesizer } from "./SoundSynthesizer.js";

const MOUSE_SENSITIVITY = 0.0024; // 仮置き (rad/px)
const KEY_TURN_SPEED = 1.8; // 仮置き (rad/s)
const HOLD_ACTION_INTERVAL = 0.14; // 長押し時の連続作業間隔 (秒)
const TOOL_ORDER: PlayerTool[] = [
  "SCOOP_AND_DISTRIBUTE",
  "RUB_WARM",
  "FAN_COOL",
  "AIM_THROW",
];

/**
 * 一人称視点入力コントローラー（マウス／キーボード前提・タッチ操作は次ラウンド送り）
 * - クリックで Pointer Lock 試行（解除中／非対応環境では右ドラッグ・Q/Eキーで回転）
 * - WASD / 矢印キーで歩行移動
 * - [1..4] またはマウスホイールでツール切替
 * - 左ボタンで視線先作業（[4]時はチャージ投擲）、右ボタン / Space / F で即時チャージ投擲
 */
export class InputController {
  private readonly pressedKeys = new Set<string>();
  private isRightDragging = false;
  private isLeftHolding = false;
  private isKeyCharging = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private holdTimer = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly viewModel: GameViewModel,
    private readonly sound: SoundSynthesizer,
    private readonly onEscapeOverlay?: () => boolean
  ) {
    this.bindEvents();
  }

  /** 毎フレーム呼び出し：Q/E 旋回・WASD 移動ベクトル・左ボタン長押し連続作業を処理 */
  public update(dt: number): void {
    const state = this.viewModel.getUiState();
    if (state.phase !== "PLAYING" || state.strategyOpen) return;

    let forward = 0;
    let right = 0;
    if (this.pressedKeys.has("KeyW") || this.pressedKeys.has("ArrowUp")) forward += 1;
    if (this.pressedKeys.has("KeyS") || this.pressedKeys.has("ArrowDown")) forward -= 1;
    if (this.pressedKeys.has("KeyD") || this.pressedKeys.has("ArrowRight")) right += 1;
    if (this.pressedKeys.has("KeyA") || this.pressedKeys.has("ArrowLeft")) right -= 1;
    this.viewModel.setPlayerMove(forward, right);

    let turn = 0;
    if (this.pressedKeys.has("KeyQ")) turn -= 1;
    if (this.pressedKeys.has("KeyE")) turn += 1;
    if (turn !== 0) {
      this.viewModel.rotatePlayer(turn * KEY_TURN_SPEED * dt, 0);
    }

    if (this.isLeftHolding && state.selectedTool !== "AIM_THROW") {
      this.holdTimer -= dt;
      if (this.holdTimer <= 0) {
        this.holdTimer = HOLD_ACTION_INTERVAL;
        this.viewModel.useFocusedTarget(0.32);
      }
    }
  }

  private bindEvents(): void {
    this.canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
    });

    document.addEventListener("pointerlockchange", () => {
      const locked = document.pointerLockElement === this.canvas;
      this.viewModel.setPointerLocked(locked);
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      this.sound.unlock();
      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING" || state.strategyOpen) return;

      // 右クリック：即時チャージ投擲（非ロック時はドラッグ視点移動にも併用）
      if (e.button === 2) {
        this.isRightDragging = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        this.viewModel.startPlayerThrowCharge();
        return;
      }

      if (e.button === 0) {
        // キャンバスクリックで Pointer Lock を試行（非対応環境・拒否時は無視）
        if (document.pointerLockElement !== this.canvas && typeof this.canvas.requestPointerLock === "function") {
          try {
            const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
            if (p && typeof p.catch === "function") {
              p.catch(() => {});
            }
          } catch {
            // Pointer Lock 非対応時はドラッグ/QE操作へフォールバック
          }
        }

        this.isLeftHolding = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;

        if (state.selectedTool === "AIM_THROW") {
          this.viewModel.startPlayerThrowCharge();
        } else {
          this.holdTimer = HOLD_ACTION_INTERVAL;
          this.viewModel.useFocusedTarget(0.45);
        }
      }
    });

    window.addEventListener("pointermove", (e) => {
      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING" || state.strategyOpen) return;

      if (document.pointerLockElement === this.canvas) {
        const dx = e.movementX || 0;
        const dy = e.movementY || 0;
        if (dx !== 0 || dy !== 0) {
          this.viewModel.rotatePlayer(dx * MOUSE_SENSITIVITY, -dy * MOUSE_SENSITIVITY);
        }
        return;
      }

      // 非ロック時: 右ドラッグまたは対象外左ドラッグで視点回転
      if (this.isRightDragging || (this.isLeftHolding && state.player.focusTarget.kind === "NONE" && state.selectedTool !== "RUB_WARM")) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
          this.viewModel.rotatePlayer(dx * MOUSE_SENSITIVITY * 1.4, -dy * MOUSE_SENSITIVITY * 1.4);
        }
      } else if (this.isLeftHolding && state.selectedTool === "RUB_WARM") {
        // マウス往復でこすり強度を上乗せ
        const moved = Math.hypot(e.clientX - this.lastDragX, e.clientY - this.lastDragY);
        if (moved >= 18) {
          this.lastDragX = e.clientX;
          this.lastDragY = e.clientY;
          this.viewModel.useFocusedTarget(Math.min(0.85, moved / 36));
        }
      }
    });

    window.addEventListener("pointerup", (e) => {
      const state = this.viewModel.getUiState();

      if (e.button === 2) {
        this.isRightDragging = false;
        if (state.phase === "PLAYING" && state.player.isChargingThrow) {
          this.viewModel.releasePlayerThrow();
        }
        return;
      }

      if (e.button === 0) {
        this.isLeftHolding = false;
        if (state.phase === "PLAYING" && state.selectedTool === "AIM_THROW" && state.player.isChargingThrow) {
          this.viewModel.releasePlayerThrow();
        }
      }
    });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        const state = this.viewModel.getUiState();
        if (state.phase !== "PLAYING") return;
        e.preventDefault();
        const curIdx = TOOL_ORDER.indexOf(state.selectedTool);
        const dir = e.deltaY >= 0 ? 1 : -1;
        const nextIdx = (curIdx + dir + TOOL_ORDER.length) % TOOL_ORDER.length;
        this.viewModel.selectTool(TOOL_ORDER[nextIdx]);
      },
      { passive: false }
    );

    window.addEventListener("keydown", (e) => {
      const state = this.viewModel.getUiState();

      // Tab / KeyP: プレイ中の戦略画面（時間停止オーバーレイ）トグル
      if (state.phase === "PLAYING" && (e.code === "Tab" || e.code === "KeyP")) {
        e.preventDefault();
        this.sound.unlock();
        if (this.onEscapeOverlay) this.onEscapeOverlay();
        this.pressedKeys.clear();
        this.isLeftHolding = false;
        this.isRightDragging = false;
        this.isKeyCharging = false;
        this.viewModel.toggleStrategyOpen();
        return;
      }

      // Esc 優先順: 1.PointerLock解除はブラウザ任せ 2.チャージ取消 3.サブ画面閉じ 4.戦略開閉
      if (e.code === "Escape") {
        if (document.pointerLockElement) return;
        if (state.player.isChargingThrow) {
          this.viewModel.cancelPlayerThrowCharge();
          this.isKeyCharging = false;
          return;
        }
        if (this.onEscapeOverlay && this.onEscapeOverlay()) {
          return;
        }
        if (state.phase === "PLAYING") {
          this.viewModel.toggleStrategyOpen();
        }
        return;
      }

      if (state.phase !== "PLAYING" || state.strategyOpen) return;

      this.pressedKeys.add(e.code);

      if (e.code === "Digit1") this.viewModel.selectTool("SCOOP_AND_DISTRIBUTE");
      else if (e.code === "Digit2") this.viewModel.selectTool("RUB_WARM");
      else if (e.code === "Digit3") this.viewModel.selectTool("FAN_COOL");
      else if (e.code === "Digit4") this.viewModel.selectTool("AIM_THROW");
      else if (e.code === "KeyZ") {
        this.sound.unlock();
        this.viewModel.triggerUnitSpecial(0);
      } else if (e.code === "KeyX") {
        this.sound.unlock();
        this.viewModel.triggerUnitSpecial(1);
      } else if (e.code === "KeyC") {
        this.sound.unlock();
        this.viewModel.triggerUnitSpecial(2);
      } else if (e.code === "KeyV") {
        this.sound.unlock();
        this.viewModel.triggerUnitSpecial(3);
      } else if (e.code === "KeyB") {
        this.sound.unlock();
        this.viewModel.triggerUnitSpecial(4);
      } else if ((e.code === "Space" || e.code === "KeyF") && !e.repeat) {
        e.preventDefault();
        this.sound.unlock();
        if (this.viewModel.startPlayerThrowCharge()) {
          this.isKeyCharging = true;
        }
      }
    });

    window.addEventListener("keyup", (e) => {
      this.pressedKeys.delete(e.code);
      if ((e.code === "Space" || e.code === "KeyF") && this.isKeyCharging) {
        this.isKeyCharging = false;
        this.viewModel.releasePlayerThrow();
      }
    });

    window.addEventListener("blur", () => {
      this.pressedKeys.clear();
      this.isLeftHolding = false;
      this.isRightDragging = false;
      this.isKeyCharging = false;
      this.viewModel.cancelPlayerThrowCharge();
      this.viewModel.setPlayerMove(0, 0);
    });
  }
}
