import { SnowPhysicsEngine } from "../model/SnowPhysicsEngine.js";
import { GRID_COLS, GRID_ROWS, WORK_AREA_BOUNDS } from "../model/SpacePacketEngine.js";
import {
  CombatUnit,
  Facility,
  GameUiState,
  Projectile,
  SnowballPhase,
  SnowWall,
  Vec2,
} from "../model/types.js";

export const CANVAS_WIDTH = 1000;
export const CANVAS_HEIGHT = 640;

export interface PointerOverlayState {
  x: number;
  y: number;
  isDown: boolean;
  dragStartX: number;
  dragStartY: number;
}

/**
 * 2層構造HTML5 Canvasレンダラー
 * - 上半分（奥）: 前線AI対戦エリア（敵AI vs 味方AI・雪壁・弾道・吹雪）
 * - 下半分（手前）: プレイヤー作業エリア（空間パケットグリッド・設備・手元圧縮ゲージ）
 */
export class GameCanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly snowFlakes: Array<{ x: number; y: number; r: number; speed: number }> = [];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D Canvas コンテキストの取得に失敗しました。");
    }
    this.ctx = ctx;
    this.canvas.width = CANVAS_WIDTH;
    this.canvas.height = CANVAS_HEIGHT;

    for (let i = 0; i < 65; i++) {
      this.snowFlakes.push({
        x: Math.random() * CANVAS_WIDTH,
        y: Math.random() * CANVAS_HEIGHT,
        r: 1.5 + Math.random() * 2.5,
        speed: 35 + Math.random() * 55,
      });
    }
  }

  /** 最新の GameUiState とポインタ状態を描画する */
  public render(state: GameUiState, pointer: PointerOverlayState, dt: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // 1. 奥エリア（冬の校庭・前線バトルフィールド）
    this.drawFrontlineBackground(state);

    // 2. 雪壁（バリケード）
    for (const wall of state.walls) {
      this.drawSnowWall(wall);
    }

    // 3. 敵・味方AIユニット
    for (const enemy of state.enemies) {
      if (enemy.hp > 0) this.drawUnit(enemy);
    }
    for (const ally of state.allies) {
      if (ally.hp > 0 && !ally.isFouledOut) this.drawUnit(ally);
    }

    // 4. 手前エリア（プレイヤー作業エリア：空間パケットグリッド）
    this.drawWorkAreaGrid(state);

    // 5. 自動化クラフト設備
    for (const facility of state.facilities) {
      this.drawFacility(facility);
    }

    // 6. 飛翔中の雪玉（トス＆前線弾）
    for (const p of state.projectiles) {
      this.drawProjectile(p);
    }

    // 7. 演出エフェクト
    for (const fx of state.effects) {
      const alpha = Math.max(0, 1 - fx.ageSec / fx.maxAgeSec);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 15px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0f172a";
      ctx.fillText(fx.label ?? "", fx.x + 1, fx.y - fx.ageSec * 28 + 1);
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.label ?? "", fx.x, fx.y - fx.ageSec * 28);
      ctx.restore();
    }

    // 8. プレイヤー手元の雪玉＆熱圧縮・相転移ゲージ
    if (state.phase === "PLAYING") {
      this.drawCraftingHudOnCanvas(state, pointer);
      this.drawPlacementPreview(state, pointer);
    }

    // 9. 吹雪オーバーレイ＆風向ベクトル表示
    this.drawBlizzardOverlay(state.packets.globalWind, state.packets.blizzardIntensity, dt);
  }

  private drawFrontlineBackground(state: GameUiState): void {
    const ctx = this.ctx;
    // 空と雪原のグラデーション（雪質で雰囲気を変化）
    const grad = ctx.createLinearGradient(0, 0, 0, 345);
    if (state.stage.snowKind === "POWDER") {
      grad.addColorStop(0, "#1e3a5f");
      grad.addColorStop(0.32, "#64748b");
      grad.addColorStop(1, "#cbd5e1");
    } else if (state.stage.snowKind === "WET") {
      grad.addColorStop(0, "#38bdf8");
      grad.addColorStop(0.32, "#bae6fd");
      grad.addColorStop(1, "#e2e8f0");
    } else {
      grad.addColorStop(0, "#334155");
      grad.addColorStop(0.3, "#94a3b8");
      grad.addColorStop(1, "#e2e8f0");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CANVAS_WIDTH, 345);

    // 校舎シルエット（シュール学園・冬の校庭）
    ctx.fillStyle = "rgba(30, 41, 59, 0.42)";
    ctx.fillRect(180, 12, 640, 44);
    ctx.fillStyle = "rgba(241, 245, 249, 0.55)";
    for (let x = 205; x < 790; x += 48) {
      ctx.fillRect(x, 22, 26, 16);
    }

    // センターライン（敵陣と味方陣の境界）
    ctx.save();
    ctx.strokeStyle = "rgba(51, 65, 85, 0.25)";
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(40, 185);
    ctx.lineTo(960, 185);
    ctx.stroke();
    ctx.restore();

    // エリアラベル
    ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
    ctx.font = "bold 12px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("▼ 前線エリア（奥）：味方AI vs 敵AI 自動雪合戦", 18, 22);

    // 2層境界（陣地フェンス）
    ctx.fillStyle = "#334155";
    ctx.fillRect(0, 338, CANVAS_WIDTH, 10);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(0, 341, CANVAS_WIDTH, 3);
  }

  private drawWorkAreaGrid(state: GameUiState): void {
    const ctx = this.ctx;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 348, CANVAS_WIDTH, CANVAS_HEIGHT - 348);

    const areaW = WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left;
    const areaH = WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top;
    const cellW = areaW / GRID_COLS;
    const cellH = areaH / GRID_ROWS;

    for (const cell of state.packets.cells) {
      const x = WORK_AREA_BOUNDS.left + cell.col * cellW;
      const y = WORK_AREA_BOUNDS.top + cell.row * cellH;

      // 雪量と温度に応じたセル背景色
      const depthRatio = Math.max(0.08, cell.snowDepth / 100);
      let r = 226;
      let g = 238;
      let b = 250;
      if (cell.temperatureC <= -3.5 || cell.humidity <= 0.42) {
        // パウダースノー（青白くサラサラ）
        r = 195;
        g = 226;
        b = 255;
      } else if (cell.temperatureC >= 0.8 || cell.humidity >= 0.72) {
        // ベチャ雪（ややグレー・水気あり）
        r = 212;
        g = 224;
        b = 232;
      }

      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.22 + depthRatio * 0.72})`;
      ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

      // ストーブ暖気 / 扇風機冷気の視覚オーバーレイ
      if (cell.tempModifier > 1.2) {
        ctx.fillStyle = `rgba(251, 146, 60, ${Math.min(0.32, cell.tempModifier * 0.04)})`;
        ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      } else if (cell.tempModifier < -1.0) {
        ctx.fillStyle = `rgba(56, 189, 248, ${Math.min(0.32, Math.abs(cell.tempModifier) * 0.06)})`;
        ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);
      }

      ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 2, y + 2, cellW - 4, cellH - 4);

      // セル情報（積雪量・気温・湿度）
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.font = "11px 'Segoe UI', monospace";
      ctx.textAlign = "left";
      ctx.fillText(`雪 ${Math.round(cell.snowDepth)}%`, x + 8, y + 18);
      ctx.fillText(
        `${cell.temperatureC.toFixed(1)}℃ / ${Math.round(cell.humidity * 100)}%`,
        x + 8,
        y + cellH - 8
      );
    }

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 12px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      "▲ プレイヤー作業エリア（手前）：ドラッグで雪かき → 長押しで圧縮 → 上へフリックで味方へトス",
      42,
      633
    );
  }

  private drawUnit(unit: CombatUnit): void {
    const ctx = this.ctx;
    ctx.save();

    // 足元の影
    ctx.fillStyle = "rgba(15, 23, 42, 0.2)";
    ctx.beginPath();
    ctx.ellipse(unit.x, unit.y + 16, 18, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // ボディ
    ctx.fillStyle = unit.stunSec > 0 ? "#fbbf24" : unit.accentColor;
    ctx.beginPath();
    ctx.arc(unit.x, unit.y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 顔アイコン風
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(unit.x - 5, unit.y - 3, 2.3, 0, Math.PI * 2);
    ctx.arc(unit.x + 5, unit.y - 3, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // 名前
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 11px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(unit.name, unit.x, unit.y + 31);

    // HPバー
    const barW = 44;
    const hpRatio = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = "rgba(15, 23, 42, 0.55)";
    ctx.fillRect(unit.x - barW / 2, unit.y - 28, barW, 6);
    ctx.fillStyle = unit.team === "ALLY" ? "#22c55e" : "#ef4444";
    ctx.fillRect(unit.x - barW / 2, unit.y - 28, barW * hpRatio, 6);

    // 味方ユニットの装填済み雪玉キュー表示
    if (unit.team === "ALLY") {
      const startX = unit.x - ((unit.ammoQueue.length - 1) * 10) / 2;
      unit.ammoQueue.forEach((ball, idx) => {
        ctx.fillStyle = phaseToColor(ball.phase);
        ctx.beginPath();
        ctx.arc(startX + idx * 10, unit.y - 38, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1;
        ctx.stroke();
      });
      if (unit.ammoQueue.length === 0) {
        ctx.fillStyle = "#f97316";
        ctx.font = "bold 10px 'Segoe UI', 'Meiryo', sans-serif";
        ctx.fillText("玉切れ!", unit.x, unit.y - 35);
      }
    }

    ctx.restore();
  }

  private drawSnowWall(wall: SnowWall): void {
    const ctx = this.ctx;
    const hpRatio = wall.hp / wall.maxHp;
    const drawY = wall.y - 54;
    ctx.save();
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(wall.x - wall.width / 2, drawY - 12, wall.width, 22, 10);
    ctx.fill();
    ctx.stroke();

    // 耐久バー
    ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
    ctx.fillRect(wall.x - 32, drawY + 13, 64, 4);
    ctx.fillStyle = "#0ea5e9";
    ctx.fillRect(wall.x - 32, drawY + 13, 64 * hpRatio, 4);
    ctx.restore();
  }

  private drawFacility(f: Facility): void {
    const ctx = this.ctx;
    ctx.save();

    if (f.kind === "STOVE") {
      // 暖気範囲リング
      ctx.strokeStyle = "rgba(249, 115, 22, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 130, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#ea580c";
      ctx.beginPath();
      ctx.arc(f.x, f.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fef08a";
      ctx.font = "bold 11px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ストーブ", f.x, f.y + 4);
    } else if (f.kind === "FAN") {
      // 冷気範囲リング
      ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 130, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#0284c7";
      ctx.beginPath();
      ctx.arc(f.x, f.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 11px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("扇風機", f.x, f.y + 4);
    } else if (f.kind === "PRESS_MACHINE") {
      ctx.fillStyle = "#334155";
      ctx.beginPath();
      ctx.roundRect(f.x - 24, f.y - 16, 48, 32, 6);
      ctx.fill();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.stroke();

      const progress = 1 - Math.max(0, f.cooldownSec / f.intervalSec);
      ctx.fillStyle = "#22c55e";
      ctx.fillRect(f.x - 20, f.y + 9, 40 * progress, 4);

      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 10px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("製造機", f.x, f.y + 2);
    } else if (f.kind === "ROLLING_LANE") {
      // 坂道レーン本体
      ctx.fillStyle = "rgba(30, 41, 59, 0.85)";
      ctx.beginPath();
      ctx.roundRect(f.x - 16, f.y - 34, 32, 68, 8);
      ctx.fill();
      ctx.strokeStyle = "#a855f7";
      ctx.lineWidth = 2;
      ctx.stroke();

      // 転がって成長する雪玉
      const ballY = f.y + 24 - f.rollingProgress * 48;
      const ballR = 6 * f.rollingScale;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(f.x, ballY, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#6366f1";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#e9d5ff";
      ctx.font = "bold 9px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("転がし", f.x, f.y + 44);
    }

    ctx.restore();
  }

  private drawProjectile(p: Projectile): void {
    const ctx = this.ctx;
    const radius = (p.kind === "ENEMY_SHOT" ? 6 : 7) * p.spec.sizeScale;
    const drawY = p.y - p.z * 0.45;

    ctx.save();
    // 地面影
    ctx.fillStyle = "rgba(15, 23, 42, 0.18)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 4, radius * 0.9, radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // 雪玉本体
    ctx.fillStyle =
      p.kind === "ENEMY_SHOT" ? "#fecaca" : phaseToColor(p.spec.phase);
    ctx.beginPath();
    ctx.arc(p.x, drawY, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.spec.phase === "ICE" ? "#ef4444" : "#0f172a";
    ctx.lineWidth = p.spec.phase === "ICE" ? 2.5 : 1.2;
    ctx.stroke();
    ctx.restore();
  }

  private drawCraftingHudOnCanvas(state: GameUiState, pointer: PointerOverlayState): void {
    const c = state.crafting;
    if (!c.hasSnow) return;

    const ctx = this.ctx;
    const panelX = CANVAS_WIDTH - 285;
    const panelY = 362;
    const panelW = 240;
    const panelH = 128;

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, panelW, panelH, 10);
    ctx.fill();
    ctx.strokeStyle = phaseToColor(c.previewPhase);
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // タイトルと相ラベル
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 13px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`手元の雪玉 [${snowKindLabel(c.snowKind)}]`, panelX + 12, panelY + 22);

    ctx.fillStyle = phaseToColor(c.previewPhase);
    ctx.font = "bold 14px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(
      `${phaseLabel(c.previewPhase)} (${c.previewQuality}点)`,
      panelX + panelW - 12,
      panelY + 22
    );

    // 密度・圧縮ゲージ（0.0 ~ 1.3）
    const barX = panelX + 12;
    const barY = panelY + 42;
    const barW = panelW - 24;
    const barH = 16;
    const maxDensity = 1.3;

    // ゾーン帯描画
    ctx.fillStyle = "#334155";
    ctx.fillRect(barX, barY, barW, barH);
    // 極上ゾーン（緑）
    const optStart = (SnowPhysicsEngine.OPTIMAL_DENSITY_MIN / maxDensity) * barW;
    const optEnd = (SnowPhysicsEngine.OPTIMAL_DENSITY_MAX / maxDensity) * barW;
    ctx.fillStyle = "rgba(16, 185, 129, 0.45)";
    ctx.fillRect(barX + optStart, barY, optEnd - optStart, barH);
    // 氷玉危険ゾーン（赤）
    const iceStart =
      ((c.snowKind === "WET"
        ? SnowPhysicsEngine.ICE_DENSITY_THRESHOLD - 0.08
        : SnowPhysicsEngine.ICE_DENSITY_THRESHOLD) /
        maxDensity) *
      barW;
    ctx.fillStyle = "rgba(239, 68, 68, 0.55)";
    ctx.fillRect(barX + iceStart, barY, barW - iceStart, barH);

    // 現在密度インジケーター
    const curX = barX + Math.min(1, c.density / maxDensity) * barW;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(curX - 2, barY - 3, 4, barH + 6);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "11px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`圧縮密度: ${c.density.toFixed(2)}`, barX, barY - 5);

    // 摩擦熱 U_vib ゲージ
    const vibY = panelY + 80;
    ctx.fillText(`摩擦熱 U_vib: ${c.vibrationEnergy.toFixed(2)}`, barX, vibY - 5);
    ctx.fillStyle = "#334155";
    ctx.fillRect(barX, vibY, barW, 10);
    ctx.fillStyle = "#f97316";
    ctx.fillRect(barX, vibY, barW * Math.min(1, c.vibrationEnergy / 1.0), 10);

    // 操作ヒント
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.fillText(
      c.isCompressing
        ? "圧縮中… 上へフリックで味方へトス！"
        : "長押しで圧縮 / 上へフリックでトス",
      barX,
      panelY + 114
    );

    // フリック方向ガイドライン
    if (pointer.isDown && state.selectedTool === "CRAFT" && pointer.y < pointer.dragStartY - 25) {
      ctx.strokeStyle = phaseToColor(c.previewPhase);
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pointer.dragStartX, pointer.dragStartY);
      ctx.lineTo(pointer.x, Math.min(280, pointer.y));
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPlacementPreview(state: GameUiState, pointer: PointerOverlayState): void {
    if (state.selectedTool === "CRAFT") return;
    const ctx = this.ctx;
    ctx.save();
    if (state.selectedTool === "WALL") {
      const clampedX = Math.max(95, Math.min(905, pointer.x));
      ctx.strokeStyle = "#38bdf8";
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.strokeRect(clampedX - 48, 266, 96, 22);
    } else if (
      pointer.x >= WORK_AREA_BOUNDS.left &&
      pointer.x <= WORK_AREA_BOUNDS.right &&
      pointer.y >= WORK_AREA_BOUNDS.top &&
      pointer.y <= WORK_AREA_BOUNDS.bottom
    ) {
      ctx.strokeStyle = "#22c55e";
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, 22, 0, Math.PI * 2);
      ctx.stroke();
      if (state.selectedTool === "STOVE" || state.selectedTool === "FAN") {
        ctx.strokeStyle =
          state.selectedTool === "STOVE"
            ? "rgba(249, 115, 22, 0.45)"
            : "rgba(56, 189, 248, 0.45)";
        ctx.beginPath();
        ctx.arc(pointer.x, pointer.y, 130, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawBlizzardOverlay(wind: Vec2, intensity: number, dt: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${0.35 + intensity * 0.45})`;
    for (const f of this.snowFlakes) {
      f.x += wind.x * 1.4 * dt;
      f.y += (f.speed + wind.y * 1.5) * dt;
      if (f.x < 0) f.x += CANVAS_WIDTH;
      if (f.x > CANVAS_WIDTH) f.x -= CANVAS_WIDTH;
      if (f.y > CANVAS_HEIGHT) {
        f.y = 0;
        f.x = Math.random() * CANVAS_WIDTH;
      }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function phaseToColor(phase: SnowballPhase): string {
  switch (phase) {
    case "CRUMBLE":
      return "#94a3b8";
    case "LIGHT":
      return "#38bdf8";
    case "OPTIMAL":
      return "#10b981";
    case "HEAVY":
      return "#f59e0b";
    case "ICE":
      return "#ef4444";
  }
}

function phaseLabel(phase: SnowballPhase): string {
  switch (phase) {
    case "CRUMBLE":
      return "崩れ玉";
    case "LIGHT":
      return "軽量玉";
    case "OPTIMAL":
      return "極上玉!";
    case "HEAVY":
      return "過重玉";
    case "ICE":
      return "氷玉(反則!)";
  }
}

function snowKindLabel(kind: "STANDARD" | "POWDER" | "WET"): string {
  switch (kind) {
    case "POWDER":
      return "パウダー";
    case "WET":
      return "ベチャ雪";
    default:
      return "標準雪";
  }
}
