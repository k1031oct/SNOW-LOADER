import {
  getRoleShortLabel,
} from "../model/FrontlineAIController.js";
import { SnowPhysicsEngine } from "../model/SnowPhysicsEngine.js";
import {
  getStorageSlotBounds,
  GRID_COLS,
  GRID_ROWS,
  hitTestStorageSlot,
  STORAGE_STRIP_BOUNDS,
  WORK_AREA_BOUNDS,
} from "../model/SpacePacketEngine.js";
import {
  CastleWallSection,
  CombatUnit,
  GameUiState,
  Projectile,
  SnowballPhase,
  SnowCastle,
  StorageMoistureState,
  Vec2,
  VisualEffect,
} from "../model/types.js";
import { FRONT_HEIGHT, phaseTint, sceneRandom, SnowScenery } from "./SnowScenery.js";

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
 * 2層構造HTML5 Canvasレンダラー（パワーディフェンス版）
 * - 上半分（奥）: 敵の雪の城・敵城壁3区画・敵/味方役割クラスメイト・自軍城壁3区画・自軍の雪の城
 * - 下半分（手前）: 上段＝個人保管場所（4枠/5枠・貯蔵量/温度/状態）、下段＝雪かき空間パケットグリッド（8×3）
 */
export class GameCanvasRenderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly snowFlakes: Array<{ x: number; y: number; r: number; speed: number }> = [];
  private readonly scale: number;
  private readonly scenery: SnowScenery;
  private readonly previewPhysics = new SnowPhysicsEngine();
  private clock = 0;
  private frameDt = 0;
  private readonly driftOffset = [0, 0];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("2D Canvas コンテキストの取得に失敗しました。");
    }
    this.ctx = ctx;
    this.scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.canvas.width = Math.round(CANVAS_WIDTH * this.scale);
    this.canvas.height = Math.round(CANVAS_HEIGHT * this.scale);
    this.scenery = new SnowScenery(this.scale);

    for (let i = 0; i < 150; i++) {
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
    this.clock += dt;
    this.frameDt = dt;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);

    // 1. 奥エリア（冬の校庭背景・吹雪煙）
    this.drawFrontlineBackground(state);

    // 2. 両陣営の雪の城（本丸）
    this.drawCastle(state.enemyCastle, true);
    this.drawCastle(state.allyCastle, false);

    // 3. 両陣営前面の城壁3区画（2段構え）
    for (const wall of state.enemyWalls) {
      this.drawCastleWallSection(wall);
    }
    for (const wall of state.allyWalls) {
      this.drawCastleWallSection(wall);
    }

    // 4. 役割分担クラスメイト（敵・味方）
    for (const enemy of state.enemies) {
      this.drawUnit(enemy);
    }
    for (const ally of state.allies) {
      this.drawUnit(ally);
    }

    // 5. 手前エリア（土手・個人保管場所4/5枠・下段雪グリッド）
    this.drawWorkAreaBase(state, dt);
    this.drawStorageStrip(state, pointer);
    this.drawSnowGrid(state);

    // 6. 飛翔中の雪玉（パス弾＆投げ合い弾）
    for (const p of state.projectiles) {
      this.drawProjectile(p);
    }

    // 7. 演出エフェクト
    for (const fx of state.effects) {
      this.drawSnowBurst(fx);
    }
    for (const fx of state.effects) {
      const alpha = Math.max(0, 1 - fx.ageSec / fx.maxAgeSec);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 14px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0f172a";
      ctx.fillText(fx.label ?? "", fx.x + 1, fx.y - fx.ageSec * 24 + 1);
      ctx.fillStyle = fx.color;
      ctx.fillText(fx.label ?? "", fx.x, fx.y - fx.ageSec * 24);
      ctx.restore();
    }

    // 8. 運搬雪・操作ガイド
    if (state.phase === "PLAYING") {
      this.drawCarrierAndToolGuide(state, pointer);
    }

    // 9. 吹雪オーバーレイ
    this.drawBlizzardOverlay(state.packets.globalWind, state.packets.blizzardIntensity, dt);
  }

  private drawFrontlineBackground(state: GameUiState): void {
    const ctx = this.ctx;
    ctx.drawImage(this.scenery.front(state.stage.snowKind), 0, 0, CANVAS_WIDTH, FRONT_HEIGHT);

    // 地面を這う雪煙（風向きと吹雪の強さに連動）
    const { globalWind, blizzardIntensity } = state.packets;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 40, CANVAS_WIDTH, 292);
    ctx.clip();
    for (let layer = 0; layer < 2; layer++) {
      const w = 1100 + layer * 500;
      const speed = globalWind.x * (0.5 + layer * 0.55);
      this.driftOffset[layer] = (((this.driftOffset[layer] + speed * this.frameDt) % w) + w) % w;
      ctx.globalAlpha = blizzardIntensity * (0.38 - layer * 0.1);
      const x = this.driftOffset[layer];
      ctx.drawImage(this.scenery.drift, x, 44 + layer * 90, w, 190);
      ctx.drawImage(this.scenery.drift, x - w, 44 + layer * 90, w, 190);
    }
    ctx.restore();

    ctx.font = "bold 12px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "left";
    this.outlinedText(
      `▼ クラス対抗戦：${state.enemyCastle.className}（奥） vs ${state.allyCastle.className}（手前）［${state.teamSize}人版］`,
      16,
      20
    );
  }

  /** 両陣営の雪の城（本丸）を描画する */
  private drawCastle(castle: SnowCastle, isEnemy: boolean): void {
    const ctx = this.ctx;
    const hpRatio = Math.max(0, castle.hp / Math.max(1, castle.maxHp));
    const left = castle.x - castle.width * 0.5;
    const h = isEnemy ? 34 : 28;
    const top = castle.y - h * 0.5;
    const accent = isEnemy ? "#ef4444" : "#2563eb";
    const accentLight = isEnemy ? "#fca5a5" : "#93c5fd";

    ctx.save();

    // 地面の影
    ctx.fillStyle = "rgba(18, 28, 52, 0.28)";
    ctx.beginPath();
    ctx.roundRect(left + 4, top + 6, castle.width, h, 8);
    ctx.fill();

    // 雪ブロック城砦の本体
    const bodyGrad = ctx.createLinearGradient(0, top, 0, top + h);
    bodyGrad.addColorStop(0, hpRatio > 0.3 ? "#ffffff" : "#cbd5e1");
    bodyGrad.addColorStop(1, isEnemy ? "#c8d0e0" : "#bfd3ea");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.roundRect(left, top, castle.width, h, 7);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // 胸壁の凸凹と天守
    const towerCount = 5;
    for (let i = 0; i < towerCount; i++) {
      const tx = left + 48 + i * ((castle.width - 96) / (towerCount - 1));
      ctx.fillStyle = "#f8fafc";
      ctx.strokeStyle = "rgba(71, 85, 105, 0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(tx - 18, top - 6, 36, 12, 3);
      ctx.fill();
      ctx.stroke();
    }

    // クラス旗と城名
    const flagX = castle.x - 135;
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(flagX, top - 16);
    ctx.lineTo(flagX, top + 8);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(flagX, top - 16, 74, 16, 3);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 11px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(castle.className, flagX + 37, top - 4);

    // 城HPバー（中央）
    const barW = 240;
    const barH = 11;
    const barX = castle.x - barW * 0.5 + 36;
    const barY = castle.y - barH * 0.5;
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();
    ctx.fillStyle = hpRatio > 0.45 ? (isEnemy ? "#f97316" : "#22c55e") : "#ef4444";
    ctx.beginPath();
    ctx.roundRect(barX + 1, barY + 1, Math.max(0, (barW - 2) * hpRatio), barH - 2, 3);
    ctx.fill();
    ctx.strokeStyle = accentLight;
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barW, barH);

    ctx.font = "bold 10px 'Segoe UI', monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(
      `城耐久 ${Math.ceil(castle.hp)} / ${castle.maxHp}`,
      barX + barW * 0.5,
      barY + 9
    );

    ctx.restore();
  }

  /** 前面3区画の城壁を描画する（崩落時は開口表示） */
  private drawCastleWallSection(wall: CastleWallSection): void {
    const ctx = this.ctx;
    const isAlive = wall.hp > 0;
    const slotName = wall.slotIndex === 0 ? "左" : wall.slotIndex === 1 ? "中" : "右";
    ctx.save();

    if (!isAlive) {
      // 未構築／崩落した開口区画
      ctx.strokeStyle =
        wall.team === "ALLY" ? "rgba(239, 68, 68, 0.65)" : "rgba(56, 189, 248, 0.6)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.fillStyle =
        wall.team === "ALLY" ? "rgba(239, 68, 68, 0.1)" : "rgba(56, 189, 248, 0.08)";
      ctx.beginPath();
      ctx.roundRect(wall.x - wall.width * 0.5, wall.y - 11, wall.width, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = "bold 10px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "center";
      this.outlinedText(
        `${slotName}区画：開口（城へ直撃）`,
        wall.x,
        wall.y + 4,
        wall.team === "ALLY" ? "#b91c1c" : "#0369a1"
      );
      ctx.restore();
      return;
    }

    const hpRatio = Math.max(0, wall.hp / Math.max(1, wall.maxHp));
    const damage = hpRatio > 0.66 ? 0 : hpRatio > 0.33 ? 1 : 2;
    ctx.fillStyle = "rgba(34, 52, 96, 0.28)";
    ctx.beginPath();
    ctx.ellipse(wall.x + 4, wall.y + 11, wall.width * 0.52, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(
      this.scenery.wall(damage),
      wall.x - wall.width * 0.52,
      wall.y - 22,
      wall.width * 1.04,
      36
    );

    // 強化レベルに応じた光枠
    if (wall.reinforceLevel > 0) {
      ctx.strokeStyle =
        wall.reinforceLevel >= 3
          ? "#facc15"
          : wall.reinforceLevel === 2
            ? "#818cf8"
            : "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(wall.x - wall.width * 0.48, wall.y - 12, wall.width * 0.96, 22, 4);
      ctx.stroke();
    }

    // 耐久バー＋強化レベル表示
    const barW = 128;
    ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
    ctx.fillRect(wall.x - barW * 0.5, wall.y + 8, barW, 5);
    ctx.fillStyle = wall.team === "ALLY" ? "#0ea5e9" : "#f97316";
    ctx.fillRect(wall.x - barW * 0.5, wall.y + 8, barW * hpRatio, 5);

    ctx.font = "bold 10px 'Segoe UI', monospace";
    ctx.textAlign = "center";
    this.outlinedText(
      `${slotName}Lv.${wall.reinforceLevel} ${Math.ceil(wall.hp)}/${wall.maxHp}`,
      wall.x,
      wall.y + 2,
      "#0f172a"
    );

    ctx.restore();
  }

  /** 役割分担クラスメイトを描画する */
  private drawUnit(unit: CombatUnit): void {
    const ctx = this.ctx;
    const isDown = unit.downSec > 0;
    ctx.save();

    // 足元の影
    ctx.fillStyle = "rgba(24, 38, 72, 0.34)";
    ctx.beginPath();
    ctx.ellipse(unit.x + 1, unit.y + 13, 13, 4.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // ボディ
    ctx.globalAlpha = isDown ? 0.45 : 1;
    ctx.fillStyle = unit.stunSec > 0 ? "#fbbf24" : unit.accentColor;
    ctx.beginPath();
    ctx.arc(unit.x, unit.y, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(this.scenery.roundShade, unit.x - 13.5, unit.y - 13.5, 27, 27);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 顔アイコン風
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(unit.x - 4, unit.y - 2.5, 2.0, 0, Math.PI * 2);
    ctx.arc(unit.x + 4, unit.y - 2.5, 2.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 1;

    // 名前・役割短縮バッジ
    ctx.font = "bold 10px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "center";
    const label = isDown
      ? `${unit.name}(${unit.downSec.toFixed(0)}s)`
      : `${unit.name}[${getRoleShortLabel(unit.role)}]`;
    this.outlinedText(label, unit.x, unit.y + 24);

    // HPバー
    const barW = 38;
    const hpRatio = Math.max(0, unit.hp / Math.max(1, unit.maxHp));
    ctx.fillStyle = "rgba(15, 23, 42, 0.6)";
    ctx.fillRect(unit.x - barW * 0.5, unit.y - 22, barW, 4.5);
    ctx.fillStyle = unit.team === "ALLY" ? "#22c55e" : "#ef4444";
    ctx.fillRect(unit.x - barW * 0.5, unit.y - 22, barW * hpRatio, 4.5);

    // 作業係（作る・壁作り・壁強化）の作業進捗バー
    if (unit.role !== "THROWER" && unit.workProgress > 0.01 && !isDown) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
      ctx.fillRect(unit.x - barW * 0.5, unit.y - 29, barW, 4.5);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(unit.x - barW * 0.5, unit.y - 29, barW * Math.min(1, unit.workProgress), 4.5);
    }

    // 投げる係の装填済み雪玉キュー
    if (unit.role === "THROWER" && !isDown) {
      const startX = unit.x - ((unit.ammoQueue.length - 1) * 9) * 0.5;
      unit.ammoQueue.forEach((ball, idx) => {
        const bx = startX + idx * 9;
        ctx.drawImage(this.scenery.ball(ball.phase, unit.team === "ENEMY"), bx - 4, unit.y - 34, 8, 8);
        ctx.beginPath();
        ctx.arc(bx, unit.y - 30, 4, 0, Math.PI * 2);
        ctx.strokeStyle = phaseTint(ball.phase);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });
      if (unit.ammoQueue.length === 0 && unit.team === "ALLY") {
        ctx.font = "bold 9px 'Segoe UI', 'Meiryo', sans-serif";
        this.outlinedText("弾待ち", unit.x, unit.y - 27, "#b45309");
      }
    }

    ctx.restore();
  }

  private drawWorkAreaBase(state: GameUiState, dt: number): void {
    this.ctx.drawImage(
      this.scenery.work(state.packets, dt),
      0,
      FRONT_HEIGHT,
      CANVAS_WIDTH,
      CANVAS_HEIGHT - FRONT_HEIGHT
    );
  }

  /** 手前上段: クラスメイトひとりひとりの雪保管場所スロット（4枠/5枠） */
  private drawStorageStrip(state: GameUiState, pointer: PointerOverlayState): void {
    const ctx = this.ctx;
    const hoveredSlot = hitTestStorageSlot(pointer.x, pointer.y, state.teamSize);

    ctx.save();
    for (const unit of state.allies) {
      const b = getStorageSlotBounds(unit.slotOrder, state.teamSize);
      const s = unit.storage;
      const isHovered = hoveredSlot === unit.slotOrder;
      const stateColor = moistureStateColor(s.moistureState);

      // 背景カード
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.beginPath();
      ctx.roundRect(b.left, b.top, b.width, b.height, 8);
      ctx.fill();

      // 枠線（操作ツールに応じたハイライト）
      let borderColor = stateColor;
      let borderWidth = 2;
      if (isHovered && state.phase === "PLAYING") {
        borderWidth = 3;
        if (state.selectedTool === "RUB_WARM") borderColor = "#fb923c";
        else if (state.selectedTool === "FAN_COOL") borderColor = "#38bdf8";
        else if (state.carrier.hasSnow) borderColor = "#22c55e";
      } else if (state.selectedTool === "SCOOP_AND_DISTRIBUTE" && state.carrier.hasSnow) {
        borderColor = "#38bdf8";
      }
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = borderWidth;
      ctx.stroke();

      // 1行目: 名前＋役割短縮バッジ
      ctx.fillStyle = "#f8fafc";
      ctx.font = "bold 12px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${unit.name}`, b.left + 8, b.top + 17);

      ctx.fillStyle = unit.accentColor;
      ctx.font = "bold 10px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(getRoleShortLabel(unit.role), b.left + b.width - 8, b.top + 16);

      // 2行目: 貯蔵量バー
      const barX = b.left + 8;
      const barY = b.top + 24;
      const barW = b.width - 16;
      const fillRatio = Math.max(0, Math.min(1, s.snowAmount / Math.max(1, s.maxCapacity)));
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(barX, barY, barW, 12);
      ctx.fillStyle = s.moistureState === "FROZEN_ICE" ? "#67e8f9" : s.moistureState === "MELTED" ? "#60a5fa" : "#e2e8f0";
      ctx.fillRect(barX, barY, barW * fillRatio, 12);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 10px 'Segoe UI', monospace";
      ctx.textAlign = "center";
      ctx.fillText(`雪 ${Math.round(s.snowAmount)}/${s.maxCapacity}`, barX + barW * 0.5, barY + 10);

      // 3行目: 温度＋水分状態バッジ
      ctx.font = "bold 11px 'Segoe UI', monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = s.temperatureC >= 1.6 ? "#fb923c" : s.temperatureC <= -1.0 ? "#7dd3fc" : "#a7f3d0";
      ctx.fillText(`${s.temperatureC.toFixed(1)}℃`, b.left + 8, b.top + 53);

      ctx.font = "bold 10px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "right";
      ctx.fillStyle = stateColor;
      ctx.fillText(moistureStateLabel(s.moistureState, s.hasMelted), b.left + b.width - 8, b.top + 53);

      // 4行目: 補足（作る係は次玉の予測相／他役割は役割状態 or 溶け履歴）
      ctx.font = "10px 'Segoe UI', 'Meiryo', sans-serif";
      ctx.textAlign = "left";
      if (unit.role === "MAKER") {
        if (s.snowAmount >= 18) {
          const ev = this.previewPhysics.evaluateStorageSnowball(s);
          ctx.fillStyle = phaseTint(ev.phase);
          ctx.fillText(`次玉: ${phaseLabel(ev.phase)} (${ev.qualityScore})`, b.left + 8, b.top + 71);
        } else {
          ctx.fillStyle = "#94a3b8";
          ctx.fillText("雪18以上で玉づくり", b.left + 8, b.top + 71);
        }
      } else if (unit.role === "THROWER") {
        ctx.fillStyle = "#cbd5e1";
        ctx.fillText(`装填: ${unit.ammoQueue.length}/6`, b.left + 8, b.top + 71);
      } else {
        ctx.fillStyle = s.hasMelted ? "#fca5a5" : "#94a3b8";
        ctx.fillText(
          s.hasMelted ? "溶け履歴あり(-1℃で氷化)" : `摩擦熱 U:${s.vibrationEnergy.toFixed(1)}`,
          b.left + 8,
          b.top + 71
        );
      }
    }
    ctx.restore();
  }

  /** 手前下段: 雪かき空間パケットグリッド（8×3） */
  private drawSnowGrid(state: GameUiState): void {
    const ctx = this.ctx;
    const areaW = WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left;
    const areaH = WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top;
    const cellW = areaW / GRID_COLS;
    const cellH = areaH / GRID_ROWS;

    ctx.beginPath();
    for (let c = 0; c <= GRID_COLS; c++) {
      ctx.moveTo(WORK_AREA_BOUNDS.left + c * cellW, WORK_AREA_BOUNDS.top);
      ctx.lineTo(WORK_AREA_BOUNDS.left + c * cellW, WORK_AREA_BOUNDS.bottom);
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      ctx.moveTo(WORK_AREA_BOUNDS.left, WORK_AREA_BOUNDS.top + r * cellH);
      ctx.lineTo(WORK_AREA_BOUNDS.right, WORK_AREA_BOUNDS.top + r * cellH);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.strokeStyle = "rgba(51, 74, 116, 0.45)";
    ctx.lineWidth = 1;
    ctx.stroke();

    for (const cell of state.packets.cells) {
      const x = WORK_AREA_BOUNDS.left + cell.col * cellW;
      const y = WORK_AREA_BOUNDS.top + cell.row * cellH;
      const bare = cell.snowDepth < 48;
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = bare ? "rgba(15, 23, 42, 0.72)" : "rgba(248, 250, 252, 0.7)";
      ctx.fillStyle = bare ? "#f1f5f9" : "rgba(15, 23, 42, 0.86)";
      ctx.font = "10px 'Segoe UI', monospace";
      ctx.textAlign = "left";
      ctx.strokeText(`雪 ${Math.round(cell.snowDepth)}%`, x + 7, y + 15);
      ctx.fillText(`雪 ${Math.round(cell.snowDepth)}%`, x + 7, y + 15);
      ctx.strokeText(
        `${cell.temperatureC.toFixed(1)}℃/${Math.round(cell.humidity * 100)}%`,
        x + 7,
        y + cellH - 6
      );
      ctx.fillText(
        `${cell.temperatureC.toFixed(1)}℃/${Math.round(cell.humidity * 100)}%`,
        x + 7,
        y + cellH - 6
      );
    }

    ctx.font = "bold 11px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "left";
    this.outlinedText(
      "▲ 雪かきグリッド（下段）で収集 → 個人保管場所（上段）へ配布 → [2]擦って温める/溶かす・[3]うちわで冷ます/凍らせる",
      42,
      633
    );
  }

  /** 運搬中の雪とポインタガイド線を描画する */
  private drawCarrierAndToolGuide(state: GameUiState, pointer: PointerOverlayState): void {
    const ctx = this.ctx;
    ctx.save();

    if (state.selectedTool === "SCOOP_AND_DISTRIBUTE" && state.carrier.hasSnow) {
      // ポインタ追従ミニバッジ
      const bx = Math.min(CANVAS_WIDTH - 130, Math.max(12, pointer.x + 14));
      const by = Math.min(CANVAS_HEIGHT - 36, Math.max(350, pointer.y - 26));
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.beginPath();
      ctx.roundRect(bx, by, 122, 24, 6);
      ctx.fill();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 11px 'Segoe UI', monospace";
      ctx.textAlign = "center";
      ctx.fillText(
        `運搬 ${Math.round(state.carrier.snowAmount)} (${state.carrier.temperatureC.toFixed(1)}℃)`,
        bx + 61,
        by + 16
      );

      // 保管場所へドロップ中のガイド
      if (pointer.isDown) {
        const hovered = hitTestStorageSlot(pointer.x, pointer.y, state.teamSize);
        if (hovered >= 0) {
          const slot = getStorageSlotBounds(hovered, state.teamSize);
          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = 2.5;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(pointer.dragStartX, pointer.dragStartY);
          ctx.lineTo(slot.left + slot.width * 0.5, slot.top + slot.height * 0.5);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }
    }

    // 保管場所上での擦る／うちわツールカーソル輪
    if (
      (state.selectedTool === "RUB_WARM" || state.selectedTool === "FAN_COOL") &&
      pointer.y >= STORAGE_STRIP_BOUNDS.top &&
      pointer.y <= STORAGE_STRIP_BOUNDS.top + STORAGE_STRIP_BOUNDS.height
    ) {
      ctx.strokeStyle = state.selectedTool === "RUB_WARM" ? "#fb923c" : "#38bdf8";
      ctx.lineWidth = pointer.isDown ? 3 : 2;
      ctx.beginPath();
      ctx.arc(pointer.x, pointer.y, state.selectedTool === "RUB_WARM" ? 18 : 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawProjectile(p: Projectile): void {
    const ctx = this.ctx;
    const radius = (p.kind === "PASS_TO_THROWER" ? 5.5 : 7) * p.spec.sizeScale;
    const drawY = p.y - p.z * 0.45;

    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.18)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 4, radius * 0.9, radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();

    const sprite = this.scenery.ball(p.spec.phase, p.kind === "ENEMY_SHOT" && p.spec.phase !== "ICE");
    ctx.drawImage(sprite, p.x - radius, drawY - radius, radius * 2, radius * 2);
    ctx.strokeStyle = p.kind === "ENEMY_SHOT" && p.spec.phase !== "ICE" ? "#ef4444" : phaseTint(p.spec.phase);
    ctx.lineWidth = p.spec.phase === "ICE" ? 2.6 : 1.3;
    ctx.beginPath();
    ctx.arc(p.x, drawY, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawSnowBurst(fx: VisualEffect): void {
    if (
      fx.kind === "PASS_SPARK" ||
      fx.kind === "RUB_HEAT" ||
      fx.kind === "FAN_COOL"
    ) {
      return;
    }
    const life = fx.ageSec / 0.75;
    if (life >= 1) return;
    let seed = 7;
    for (let i = 0; i < fx.id.length; i++) seed = (seed * 31 + fx.id.charCodeAt(i)) | 0;
    const rnd = sceneRandom(seed);
    const ctx = this.ctx;
    const ease = 1 - Math.pow(1 - life, 3);
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const ang = rnd() * Math.PI * 2;
      const dist = (10 + rnd() * 28) * ease;
      const size = i < 5 ? (6 + rnd() * 8) * (0.6 + life) : 1.5 + rnd() * 2.0;
      const x = fx.x + Math.cos(ang) * dist;
      const y = fx.y + Math.sin(ang) * dist * 0.65 - 10 * ease + 28 * life * life;
      ctx.globalAlpha = (1 - life) * (i < 5 ? 0.68 : 1);
      ctx.drawImage(this.scenery.puff, x - size, y - size, size * 2, size * 2);
    }
    ctx.restore();
  }

  private drawBlizzardOverlay(wind: Vec2, intensity: number, dt: number): void {
    const ctx = this.ctx;
    ctx.save();
    const flakes = this.snowFlakes;
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      const near = 0.55 + (f.r - 1.5) * 0.32;
      f.x += (wind.x * 1.4 * near + Math.sin(this.clock * 1.3 + i) * 7) * dt;
      f.y += (f.speed * near + wind.y * 1.5) * dt;
      if (f.x < 0) f.x += CANVAS_WIDTH;
      if (f.x > CANVAS_WIDTH) f.x -= CANVAS_WIDTH;
      if (f.y > CANVAS_HEIGHT) {
        f.y = 0;
        f.x = Math.random() * CANVAS_WIDTH;
      }
    }

    ctx.lineCap = "round";
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.48 + intensity * 0.34})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (const f of flakes) {
      if (f.r > 3.1) continue;
      ctx.moveTo(f.x, f.y);
      ctx.lineTo(f.x - wind.x * 0.05, f.y - 0.6 - f.speed * 0.018);
    }
    ctx.stroke();

    ctx.globalAlpha = 0.5 + intensity * 0.3;
    for (const f of flakes) {
      if (f.r <= 3.1) continue;
      const r = f.r * 1.5;
      ctx.drawImage(this.scenery.puff, f.x - r, f.y - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  private outlinedText(text: string, x: number, y: number, fill = "#0f172a"): void {
    const ctx = this.ctx;
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(248, 250, 252, 0.85)";
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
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
      return "氷玉(諸刃!)";
  }
}

function moistureStateLabel(state: StorageMoistureState, hasMelted: boolean): string {
  switch (state) {
    case "DRY_POWDER":
      return "さらさら";
    case "PACKABLE":
      return hasMelted ? "適正(冷)" : "適正";
    case "MELTED":
      return "溶け雪";
    case "FROZEN_ICE":
      return "氷結!";
  }
}

function moistureStateColor(state: StorageMoistureState): string {
  switch (state) {
    case "DRY_POWDER":
      return "#94a3b8";
    case "PACKABLE":
      return "#10b981";
    case "MELTED":
      return "#f59e0b";
    case "FROZEN_ICE":
      return "#67e8f9";
  }
}
