import {
  Facility,
  SpacePacketCell,
  SpacePacketGrid,
  StageConfig,
  Vec2,
} from "./types.js";

/** プレイヤー作業エリアの論理座標定義（キャンバス 1000 x 640 の下半分） */
export const WORK_AREA_BOUNDS = {
  left: 40,
  right: 960,
  top: 350,
  bottom: 615,
} as const;

export const GRID_COLS = 8;
export const GRID_ROWS = 3;

/**
 * 空間パケット演算エンジン（4D_SpaceEngine 概念準拠）
 * 気温・湿度・積雪量・吹雪運動量フロー P、およびストーブ／扇風機の局所環境変化を計算する。
 */
export class SpacePacketEngine {
  /** ステージ設定から初期空間パケットグリッドを生成する */
  public createGrid(stage: StageConfig): SpacePacketGrid {
    const cells: SpacePacketCell[] = [];
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        // セルごとにわずかな微気候差を付与
        const microTemp = ((col - 3.5) * 0.12) + ((row - 1) * 0.15);
        const microHum = ((row - 1) * 0.02);
        cells.push({
          col,
          row,
          temperatureC: stage.ambientTempC + microTemp,
          humidity: clamp(stage.ambientHumidity + microHum, 0.1, 0.98),
          snowDepth: stage.initialSnowDepth,
          windFlow: { ...stage.baseWind },
          tempModifier: 0,
          humidityModifier: 0,
        });
      }
    }
    return {
      cols: GRID_COLS,
      rows: GRID_ROWS,
      cells,
      ambientTempC: stage.ambientTempC,
      ambientHumidity: stage.ambientHumidity,
      globalWind: { ...stage.baseWind },
      blizzardIntensity: stage.blizzardIntensity,
    };
  }

  /**
   * 空間パケットの時間発展（吹雪フロー変動・積雪の侵食/吹き溜まり・設備の熱湿度影響）を更新する
   */
  public step(
    grid: SpacePacketGrid,
    facilities: readonly Facility[],
    elapsedSec: number,
    dt: number,
    baseWind: Vec2
  ): void {
    // 吹雪の運動量フロー P は時間とともにうねりながら変動する
    const gust = 1 + Math.sin(elapsedSec * 0.9) * 0.35 + Math.cos(elapsedSec * 2.1) * 0.15;
    grid.globalWind.x = baseWind.x * gust;
    grid.globalWind.y = baseWind.y * (0.85 + Math.sin(elapsedSec * 0.6) * 0.15);

    for (const cell of grid.cells) {
      const center = this.getCellCenter(cell.col, cell.row);

      // 1. 設備（ミニストーブ／扇風機）による局所温度・湿度修飾値を算出
      let tempMod = 0;
      let humMod = 0;
      for (const f of facilities) {
        const dist = Math.hypot(center.x - f.x, center.y - f.y);
        const radius = 195;
        if (dist < radius) {
          const weight = 1 - dist / radius;
          if (f.kind === "STOVE") {
            // ミニストーブ: 温度を上げ、適度な融解水分（湿度）を付与
            tempMod += 8.5 * weight;
            humMod += 0.28 * weight;
          } else if (f.kind === "FAN") {
            // 扇風機: 気化熱と送風で冷却・除湿し、ベチャ雪を締める
            tempMod -= 4.5 * weight;
            humMod -= 0.34 * weight;
          }
        }
      }

      cell.tempModifier = tempMod;
      cell.humidityModifier = humMod;

      // 目標温度・湿度へ滑らかに収束させる（熱拡散・緩和）
      const targetTemp = grid.ambientTempC + tempMod;
      const targetHum = clamp(grid.ambientHumidity + humMod, 0.12, 0.98);
      const relax = Math.min(1, dt * 2.4);
      cell.temperatureC += (targetTemp - cell.temperatureC) * relax;
      cell.humidity += (targetHum - cell.humidity) * relax;

      // 2. 吹雪フロー P による積雪の削れ（侵食）と吹き溜まり（堆積）
      cell.windFlow.x = grid.globalWind.x;
      cell.windFlow.y = grid.globalWind.y;

      // 降雪による自然な積雪回復
      const baseSnowfall = (3.2 + grid.blizzardIntensity * 5.0) * dt;
      // 横風が強いと風上側が削れ、風下側に吹き溜まる
      const windDir = Math.sign(grid.globalWind.x);
      const windStrength = Math.abs(grid.globalWind.x);
      let driftDelta = 0;
      if (windStrength > 25) {
        const normalizedCol = (cell.col / (grid.cols - 1)) * 2 - 1; // -1(左) .. +1(右)
        // 風下（windDir と同符号）ほど吹き溜まり、風上ほど削れる
        driftDelta = normalizedCol * windDir * (windStrength / 120) * 4.5 * dt;
      }

      cell.snowDepth = clamp(cell.snowDepth + baseSnowfall + driftDelta, 5, 100);
    }
  }

  /** キャンバス座標 (x, y) から該当セルを取得する（範囲外は最も近いセルまたは null） */
  public getCellAt(grid: SpacePacketGrid, x: number, y: number): SpacePacketCell | null {
    if (
      x < WORK_AREA_BOUNDS.left ||
      x > WORK_AREA_BOUNDS.right ||
      y < WORK_AREA_BOUNDS.top ||
      y > WORK_AREA_BOUNDS.bottom
    ) {
      return null;
    }
    const u = (x - WORK_AREA_BOUNDS.left) / (WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left);
    const v = (y - WORK_AREA_BOUNDS.top) / (WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top);
    const col = clampInt(Math.floor(u * grid.cols), 0, grid.cols - 1);
    const row = clampInt(Math.floor(v * grid.rows), 0, grid.rows - 1);
    return grid.cells[row * grid.cols + col] ?? null;
  }

  /** セルの中心座標を返す */
  public getCellCenter(col: number, row: number): Vec2 {
    const cellW = (WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left) / GRID_COLS;
    const cellH = (WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top) / GRID_ROWS;
    return {
      x: WORK_AREA_BOUNDS.left + (col + 0.5) * cellW,
      y: WORK_AREA_BOUNDS.top + (row + 0.5) * cellH,
    };
  }

  /** 指定座標のセルから雪をかき集める（実際に採取できた雪量とセル環境を返す） */
  public scoopSnow(
    grid: SpacePacketGrid,
    x: number,
    y: number,
    requestAmount: number
  ): { scooped: number; temperatureC: number; humidity: number } | null {
    const cell = this.getCellAt(grid, x, y);
    if (!cell || cell.snowDepth <= 5) {
      return null;
    }
    const available = Math.max(0, cell.snowDepth - 5);
    const scooped = Math.min(available, requestAmount);
    cell.snowDepth -= scooped;
    return {
      scooped,
      temperatureC: cell.temperatureC,
      humidity: cell.humidity,
    };
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampInt(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
