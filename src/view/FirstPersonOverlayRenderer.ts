import { getRoleShortLabel } from "../model/FrontlineAIController.js";
import { SnowPhysicsEngine } from "../model/SnowPhysicsEngine.js";
import { getStorageSlotBounds } from "../model/SpacePacketEngine.js";
import { GameUiState, SnowballPhase, StorageMoistureState } from "../model/types.js";
import { Mat4, projectWorldToScreen } from "./gl/Mat4.js";

/**
 * 一人称 2D オーバーレイ Canvas レンダラー
 * - 鋭角クロスヘア（DESIGN.md 準拠）
 * - チャージ投擲ゲージ（チャージ中のみ表示）
 * - 視線フォーカス先 1〜2 行情報（保管木箱の温度/状態/予測玉、または雪セル残量）
 * - 3D ワールド投影の最小ラベル（味方役割・弾切れ/保管量・フローティング効果）＆ 降雪演出
 */
export class FirstPersonOverlayRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly previewPhysics = new SnowPhysicsEngine();
  private readonly flakes: Array<{ x: number; y: number; r: number; speed: number }> = [];
  private width = 1280;
  private height = 720;
  private clock = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("オーバーレイ 2D Canvas コンテキスト取得に失敗しました。");
    }
    this.ctx = ctx;
    for (let i = 0; i < 85; i++) {
      this.flakes.push({
        x: Math.random(),
        y: Math.random(),
        r: 1.0 + Math.random() * 2.1,
        speed: 0.08 + Math.random() * 0.14,
      });
    }
  }

  public render(state: GameUiState, viewProj: Mat4, benchMode: boolean, dt: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || 1280));
    const cssH = Math.max(200, Math.round(rect.height || 720));
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.width = cssW;
    this.height = cssH;
    const tw = Math.round(cssW * dpr);
    const th = Math.round(cssH * dpr);
    if (this.canvas.width !== tw || this.canvas.height !== th) {
      this.canvas.width = tw;
      this.canvas.height = th;
    }

    const ctx = this.ctx;
    this.clock += dt;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // 降雪オーバーレイ（控えめに遠近感補助）
    this.drawSnowflakes(state.packets.globalWind.x, state.packets.blizzardIntensity, dt);

    if (state.phase !== "PLAYING" && !benchMode) {
      return;
    }

    // 味方ユニットの頭上ミニラベル（距離が近すぎ・遠すぎない範囲）
    for (const unit of state.allies) {
      const p = projectWorldToScreen(viewProj, unit.x, 58, unit.y, cssW, cssH);
      if (!p || p.depth > 520) continue;
      ctx.save();
      ctx.font = "bold 11px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      const label =
        unit.downSec > 0
          ? `${unit.name} (${unit.downSec.toFixed(0)}s)`
          : `${unit.name} [${getRoleShortLabel(unit.role)}]`;
      const twLabel = ctx.measureText(label).width + 10;
      ctx.fillStyle = "rgba(15, 21, 29, 0.72)";
      ctx.fillRect(p.x - twLabel * 0.5, p.y - 12, twLabel, 17);
      ctx.fillStyle = "#f4f7fa";
      ctx.fillText(label, p.x, p.y);
      ctx.restore();
    }

    // 個人保管木箱の簡易ステータスラベル（残雪・温度・状態）
    for (const unit of state.allies) {
      const b = getStorageSlotBounds(unit.slotOrder, state.teamSize);
      const cx = b.left + b.width * 0.5;
      const cz = b.top + b.height * 0.5;
      const p = projectWorldToScreen(viewProj, cx, 31, cz, cssW, cssH);
      if (!p || p.depth > 380) continue;
      const s = unit.storage;
      const stLabel = ovMoistureLabel(s.moistureState);
      const line = `${getRoleShortLabel(unit.role)} ${Math.round(s.snowAmount)}% ${s.temperatureC.toFixed(1)}℃ ${stLabel}`;
      ctx.save();
      ctx.font = "bold 10px 'JetBrains Mono', 'Segoe UI', monospace";
      ctx.textAlign = "center";
      const wBox = ctx.measureText(line).width + 10;
      ctx.fillStyle =
        s.moistureState === "FROZEN_ICE"
          ? "rgba(27, 109, 150, 0.88)"
          : s.moistureState === "MELTED"
            ? "rgba(179, 88, 21, 0.88)"
            : "rgba(15, 21, 29, 0.78)";
      ctx.fillRect(p.x - wBox * 0.5, p.y - 10, wBox, 15);
      ctx.fillStyle = "#f4f7fa";
      ctx.fillText(line, p.x, p.y + 1);
      ctx.restore();
    }

    // 3D フローティングテキスト（諸刃-32・壁ガード・融解・氷結等）
    for (const fx of state.effects) {
      if (!fx.label) continue;
      const p = projectWorldToScreen(
        viewProj,
        fx.x,
        34 + fx.ageSec * 22,
        fx.y,
        cssW,
        cssH
      );
      if (!p) continue;
      const alpha = Math.max(0, 1 - fx.ageSec / Math.max(0.1, fx.maxAgeSec));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 13px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(15, 21, 29, 0.82)";
      const fw = ctx.measureText(fx.label).width + 10;
      ctx.fillRect(p.x - fw * 0.5, p.y - 12, fw, 18);
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.label, p.x, p.y + 1);
      ctx.restore();
    }

    if (benchMode) {
      return;
    }

    // 中央照準レティクル（鋭角細十字・フォーカス時は収縮）
    this.drawReticle(state);

    // 視線フォーカスコンテキスト（中央直下に最小 1〜2 行）
    this.drawFocusContext(state);
  }

  private drawReticle(state: GameUiState): void {
    const ctx = this.ctx;
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const hasFocus = state.player.focusTarget.kind !== "NONE";
    const gap = state.player.isChargingThrow
      ? Math.max(2, 6 - state.player.throwCharge * 4)
      : hasFocus
        ? 4
        : 6;
    const len = 7;

    ctx.save();
    ctx.fillStyle =
      state.player.noAmmoFlashSec > 0
        ? "#b82924"
        : state.player.isChargingThrow
          ? "#5cb8e6"
          : hasFocus
            ? "#e66c3c"
            : "#f4f7fa";

    // 上・下・左・右の鋭角細線
    ctx.fillRect(cx - 1, cy - gap - len, 2, len);
    ctx.fillRect(cx - 1, cy + gap, 2, len);
    ctx.fillRect(cx - gap - len, cy - 1, len, 2);
    ctx.fillRect(cx + gap, cy - 1, len, 2);

    // チャージ中のみ鋭角チャージバー表示
    if (state.player.isChargingThrow) {
      const barW = 72;
      const barH = 5;
      const bx = cx - barW * 0.5;
      const by = cy + 20;
      ctx.fillStyle = "rgba(15, 21, 29, 0.85)";
      ctx.fillRect(bx, by, barW, barH);
      ctx.fillStyle =
        state.player.heldBall?.phase === "ICE"
          ? "#5cb8e6"
          : state.player.throwCharge >= 0.85
            ? "#e66c3c"
            : "#f4f7fa";
      ctx.fillRect(bx, by, barW * state.player.throwCharge, barH);
    }

    ctx.restore();
  }

  private drawFocusContext(state: GameUiState): void {
    const ctx = this.ctx;
    const cx = this.width * 0.5;
    const cy = this.height * 0.5 + 38;
    const focus = state.player.focusTarget;

    let text = "";
    let accent = "#e8eef5";

    if (state.player.noAmmoFlashSec > 0) {
      text = "弾切れ（作る係の保管箱へ雪を配布）";
      accent = "#ff9d94";
    } else if (focus.kind === "STORAGE") {
      const unit = state.allies.find((u) => u.slotOrder === focus.slotOrder);
      if (unit) {
        const s = unit.storage;
        let extra = "";
        if (unit.role === "MAKER" && s.snowAmount >= 18) {
          const ev = this.previewPhysics.evaluateStorageSnowball(s);
          extra = ` / 次玉:${ovPhaseLabel(ev.phase)}`;
        } else if (s.hasMelted) {
          extra = " / 溶け履歴あり(-1℃で氷)";
        }
        text = `${unit.name}[${getRoleShortLabel(unit.role)}] 雪${Math.round(s.snowAmount)}/${s.maxCapacity} | ${s.temperatureC.toFixed(1)}℃ ${ovMoistureLabel(s.moistureState)}${extra}`;
        accent = s.moistureState === "FROZEN_ICE" ? "#8ad8ff" : s.moistureState === "MELTED" ? "#ffc078" : "#f4f7fa";
      }
    } else if (focus.kind === "SNOW_CELL") {
      const cell = state.packets.cells[focus.row * state.packets.cols + focus.col];
      if (cell) {
        text = `雪面 積雪${Math.round(cell.snowDepth)}% | ${cell.temperatureC.toFixed(1)}℃ / 湿度${Math.round(cell.humidity * 100)}%`;
      }
    } else if (state.player.heldBall) {
      text = `保持玉: ${ovPhaseLabel(state.player.heldBall.phase)}`;
      accent = state.player.heldBall.phase === "ICE" ? "#8ad8ff" : "#f4f7fa";
    }

    if (!text) return;

    ctx.save();
    ctx.font = "bold 12px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "center";
    const w = ctx.measureText(text).width + 18;
    ctx.fillStyle = "rgba(15, 21, 29, 0.84)";
    ctx.fillRect(cx - w * 0.5, cy - 13, w, 20);
    ctx.fillStyle = accent;
    ctx.fillText(text, cx, cy + 1);
    ctx.restore();
  }

  private drawSnowflakes(windX: number, intensity: number, dt: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = `rgba(244, 247, 250, ${0.32 + intensity * 0.28})`;
    for (const f of this.flakes) {
      f.x += (windX * 0.00055) * dt;
      f.y += f.speed * dt;
      if (f.x < 0) f.x += 1;
      if (f.x > 1) f.x -= 1;
      if (f.y > 1) {
        f.y = 0;
        f.x = Math.random();
      }
      ctx.fillRect(f.x * this.width, f.y * this.height, f.r, f.r);
    }
    ctx.restore();
  }
}

function ovMoistureLabel(state: StorageMoistureState): string {
  switch (state) {
    case "DRY_POWDER":
      return "さらさら";
    case "PACKABLE":
      return "適正";
    case "MELTED":
      return "溶け";
    case "FROZEN_ICE":
      return "氷結";
  }
}

function ovPhaseLabel(phase: SnowballPhase): string {
  switch (phase) {
    case "CRUMBLE":
      return "崩れ玉";
    case "LIGHT":
      return "軽量玉";
    case "OPTIMAL":
      return "極上玉";
    case "HEAVY":
      return "過重玉";
    case "ICE":
      return "氷玉(諸刃)";
  }
}
