import { hitTestStorageSlot, WORK_AREA_BOUNDS } from "../model/SpacePacketEngine.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";
import { CANVAS_HEIGHT, CANVAS_WIDTH, PointerOverlayState } from "./GameCanvasRenderer.js";
import { SoundSynthesizer } from "./SoundSynthesizer.js";

/**
 * 兵站管理操作（雪かき収集・保管場所への配布・擦って加温/融解・うちわで冷却/凍結）を
 * ViewModel のアクションへ変換する入力コントローラー。
 */
export class InputController {
  public readonly pointer: PointerOverlayState = {
    x: 500,
    y: 520,
    isDown: false,
    dragStartX: 500,
    dragStartY: 520,
  };

  private lastActionX = 0;
  private lastActionY = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly viewModel: GameViewModel,
    private readonly sound: SoundSynthesizer
  ) {
    this.bindEvents();
  }

  private bindEvents(): void {
    this.canvas.addEventListener("pointerdown", (e) => {
      this.sound.unlock();
      const pos = this.toLogicalCoords(e);
      this.pointer.x = pos.x;
      this.pointer.y = pos.y;
      this.pointer.isDown = true;
      this.pointer.dragStartX = pos.x;
      this.pointer.dragStartY = pos.y;
      this.lastActionX = pos.x;
      this.lastActionY = pos.y;

      this.canvas.setPointerCapture(e.pointerId);

      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING") return;

      const slotOrder = hitTestStorageSlot(pos.x, pos.y, state.teamSize);

      if (state.selectedTool === "RUB_WARM") {
        if (slotOrder >= 0) {
          this.viewModel.rubAt(pos.x, pos.y, 12);
        }
        return;
      }

      if (state.selectedTool === "FAN_COOL") {
        if (slotOrder >= 0) {
          this.viewModel.fanAt(pos.x, pos.y, 0.55);
        }
        return;
      }

      // SCOOP_AND_DISTRIBUTE モード:
      // 保管場所をクリックしたときに運搬雪があれば即配布
      if (slotOrder >= 0 && state.carrier.hasSnow) {
        this.viewModel.distributeAt(pos.x, pos.y);
        return;
      }

      // 下段の雪かきグリッドを押し始めたら雪を採取
      if (pos.y >= WORK_AREA_BOUNDS.top && pos.y <= WORK_AREA_BOUNDS.bottom) {
        this.viewModel.scoopAt(pos.x, pos.y, 20);
      }
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const pos = this.toLogicalCoords(e);
      this.pointer.x = pos.x;
      this.pointer.y = pos.y;

      if (!this.pointer.isDown) return;
      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING") return;

      const moved = Math.hypot(pos.x - this.lastActionX, pos.y - this.lastActionY);

      if (state.selectedTool === "RUB_WARM") {
        if (moved >= 10 && hitTestStorageSlot(pos.x, pos.y, state.teamSize) >= 0) {
          this.viewModel.rubAt(pos.x, pos.y, moved);
          this.lastActionX = pos.x;
          this.lastActionY = pos.y;
        }
        return;
      }

      if (state.selectedTool === "FAN_COOL") {
        if (moved >= 22 && hitTestStorageSlot(pos.x, pos.y, state.teamSize) >= 0) {
          this.viewModel.fanAt(pos.x, pos.y, 0.45);
          this.lastActionX = pos.x;
          this.lastActionY = pos.y;
        }
        return;
      }

      // 雪かきドラッグ収集
      if (
        moved >= 20 &&
        pos.y >= WORK_AREA_BOUNDS.top &&
        pos.y <= WORK_AREA_BOUNDS.bottom
      ) {
        this.viewModel.scoopAt(pos.x, pos.y, 16);
        this.lastActionX = pos.x;
        this.lastActionY = pos.y;
      }
    });

    this.canvas.addEventListener("pointerup", (e) => {
      const pos = this.toLogicalCoords(e);
      this.pointer.x = pos.x;
      this.pointer.y = pos.y;
      this.pointer.isDown = false;

      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING") return;

      // 雪かきからそのまま上段の保管場所へドラッグ＆ドロップして配布
      if (
        state.selectedTool === "SCOOP_AND_DISTRIBUTE" &&
        state.carrier.hasSnow &&
        hitTestStorageSlot(pos.x, pos.y, state.teamSize) >= 0
      ) {
        this.viewModel.distributeAt(pos.x, pos.y);
      }
    });

    this.canvas.addEventListener("pointercancel", () => {
      this.pointer.isDown = false;
    });

    // キーボードショートカット（[1] 雪かき&配布 / [2] 擦る / [3] うちわ）
    window.addEventListener("keydown", (e) => {
      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING") return;

      if (e.key === "1") this.viewModel.selectTool("SCOOP_AND_DISTRIBUTE");
      else if (e.key === "2") this.viewModel.selectTool("RUB_WARM");
      else if (e.key === "3") this.viewModel.selectTool("FAN_COOL");
    });
  }

  private toLogicalCoords(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = CANVAS_WIDTH / Math.max(1, rect.width);
    const scaleY = CANVAS_HEIGHT / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }
}
