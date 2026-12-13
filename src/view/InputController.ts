import { WORK_AREA_BOUNDS } from "../model/SpacePacketEngine.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";
import { CANVAS_HEIGHT, CANVAS_WIDTH, PointerOverlayState } from "./GameCanvasRenderer.js";
import { SoundSynthesizer } from "./SoundSynthesizer.js";

/**
 * プレイヤーの直感操作（雪かきドラッグ・長押し圧縮・フリックトス・設備配置）を
 * ViewModel のアクションへ変換するコントローラー。
 */
export class InputController {
  public readonly pointer: PointerOverlayState = {
    x: 500,
    y: 480,
    isDown: false,
    dragStartX: 500,
    dragStartY: 480,
  };

  private lastScoopX = 0;
  private lastScoopY = 0;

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
      this.lastScoopX = pos.x;
      this.lastScoopY = pos.y;

      this.canvas.setPointerCapture(e.pointerId);

      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING") return;

      // ビルドツール選択時はタップ／クリックで配置
      if (state.selectedTool !== "CRAFT") {
        this.viewModel.placeSelectedBuild(pos.x, pos.y);
        return;
      }

      // CRAFTモード：
      // 前線エリアをクリックし、かつ手元に雪玉がある場合はその位置の味方へトス
      if (pos.y < WORK_AREA_BOUNDS.top && state.crafting.hasSnow) {
        this.viewModel.tossCraftedSnowball(500, 360, pos.x);
        return;
      }

      // 作業エリアを押し始めた場合：まず少量かき集めつつ長押し圧縮を開始
      if (pos.y >= WORK_AREA_BOUNDS.top) {
        if (!state.crafting.hasSnow || state.crafting.snowAmount < 75) {
          this.viewModel.scoopAt(pos.x, pos.y, 24);
        }
        this.viewModel.beginCompression();
      }
    });

    this.canvas.addEventListener("pointermove", (e) => {
      const pos = this.toLogicalCoords(e);
      this.pointer.x = pos.x;
      this.pointer.y = pos.y;

      if (!this.pointer.isDown) return;
      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING" || state.selectedTool !== "CRAFT") return;

      // 作業エリア内の横・下ドラッグで雪かき収集（余剰雪ストックも貯まる）
      if (pos.y >= WORK_AREA_BOUNDS.top) {
        const moved = Math.hypot(pos.x - this.lastScoopX, pos.y - this.lastScoopY);
        if (moved >= 22) {
          this.viewModel.scoopAt(pos.x, pos.y, 16);
          this.lastScoopX = pos.x;
          this.lastScoopY = pos.y;
          // まだ圧縮開始していなければ開始
          if (!state.crafting.isCompressing && this.viewModel.getUiState().crafting.hasSnow) {
            this.viewModel.beginCompression();
          }
        }
      }
    });

    this.canvas.addEventListener("pointerup", (e) => {
      const pos = this.toLogicalCoords(e);
      this.pointer.x = pos.x;
      this.pointer.y = pos.y;
      this.pointer.isDown = false;

      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING" || state.selectedTool !== "CRAFT") return;

      // 上方向へスワイプ／フリック（開始点より 45px 以上上、または前線エリアで離した）したらトス！
      const dy = this.pointer.dragStartY - pos.y;
      if (state.crafting.hasSnow && (dy >= 45 || pos.y < WORK_AREA_BOUNDS.top)) {
        this.viewModel.tossCraftedSnowball(
          this.pointer.dragStartX,
          Math.max(WORK_AREA_BOUNDS.top, this.pointer.dragStartY),
          pos.x
        );
      } else {
        this.viewModel.endCompression();
      }
    });

    this.canvas.addEventListener("pointercancel", () => {
      this.pointer.isDown = false;
      this.viewModel.endCompression();
    });

    // キーボードショートカット（PCテストプレイの快適性向上）
    window.addEventListener("keydown", (e) => {
      const state = this.viewModel.getUiState();
      if (state.phase !== "PLAYING") return;

      if (e.key === "1") this.viewModel.selectTool("CRAFT");
      else if (e.key === "2") this.viewModel.selectTool("WALL");
      else if (e.key === "3") this.viewModel.selectTool("PRESS_MACHINE");
      else if (e.key === "4") this.viewModel.selectTool("ROLLING_LANE");
      else if (e.key === "5") this.viewModel.selectTool("STOVE");
      else if (e.key === "6") this.viewModel.selectTool("FAN");
      else if (e.code === "Space" && !e.repeat && state.crafting.hasSnow) {
        e.preventDefault();
        this.sound.unlock();
        this.viewModel.beginCompression();
      }
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") {
        const state = this.viewModel.getUiState();
        if (state.phase === "PLAYING" && state.crafting.hasSnow) {
          this.viewModel.tossCraftedSnowball(500, 420, this.pointer.x);
        }
      }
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
