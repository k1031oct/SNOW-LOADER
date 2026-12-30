import {
  Facility,
  SpacePacketCell,
  SpacePacketGrid,
  StageConfig,
  StorageSlotBounds,
  TeamSizeVariant,
  Vec2,
} from "./types.js";

/** プレイヤー作業エリア下段（雪かきグリッド）の論理座標定義（キャンバス 1000 x 640） */
export const WORK_AREA_BOUNDS = {
  left: 40,
  right: 960,
  top: 444,
  bottom: 616,
} as const;

/** 手前上段（個人保管場所スロット帯）の論理座標定義 */
export const STORAGE_STRIP_BOUNDS = {
  left: 40,
  right: 960,
  top: 354,
  height: 80,
  gap: 12,
} as const;

export const GRID_COLS = 8;
export const GRID_ROWS = 3;

/**
 * 編成人数（4人版 / 5人版）とスロット番号から、個人保管場所の描画・当たり判定矩形を算出する
 */
export function getStorageSlotBounds(
  slotOrder: number,
  teamSize: TeamSizeVariant
): StorageSlotBounds {
  const count = teamSize === 5 ? 5 : 4;
  const totalWidth = STORAGE_STRIP_BOUNDS.right - STORAGE_STRIP_BOUNDS.left;
  const totalGap = STORAGE_STRIP_BOUNDS.gap * (count - 1);
  const width = (totalWidth - totalGap) / count;
  const clampedOrder = clampSpaceInt(slotOrder, 0, count - 1);
  return {
    slotOrder: clampedOrder,
    left: STORAGE_STRIP_BOUNDS.left + clampedOrder * (width + STORAGE_STRIP_BOUNDS.gap),
    top: STORAGE_STRIP_BOUNDS.top,
    width,
    height: STORAGE_STRIP_BOUNDS.height,
  };
}

/**
 * キャンバス座標がどの個人保管場所スロット上にあるかを判定する（該当なしは -1）
 */
export function hitTestStorageSlot(
  x: number,
  y: number,
  teamSize: TeamSizeVariant
): number {
  if (
    y < STORAGE_STRIP_BOUNDS.top ||
    y > STORAGE_STRIP_BOUNDS.top + STORAGE_STRIP_BOUNDS.height
  ) {
    return -1;
  }
  const count = teamSize === 5 ? 5 : 4;
  for (let i = 0; i < count; i++) {
    const b = getStorageSlotBounds(i, teamSize);
    if (x >= b.left && x <= b.left + b.width) {
      return i;
    }
  }
  return -1;
}

/**
 * 空間パケット演算エンジン（4D_SpaceEngine 概念準拠）
 * フィールドの気温・湿度・積雪量・吹雪運動量フロー P を演算する。
 * 採取セルの温湿度が個人保管場所へ運ばれる雪の初期状態になる。
 */
export class SpacePacketEngine {
  /** ステージ設定から初期空間パケットグリッドを生成する */
  public createGrid(stage: StageConfig): SpacePacketGrid {
    const cells: SpacePacketCell[] = [];
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        // セルごとに微気候差（場所によってやや乾いた雪・湿った雪ができる）
        const microTemp = (col - 3.5) * 0.22 + (row - 1) * 0.18;
        const microHum = (row - 1) * 0.04 + (col - 3.5) * 0.015;
        cells.push({
          col,
          row,
          temperatureC: stage.ambientTempC + microTemp,
          humidity: clampSpace(stage.ambientHumidity + microHum, 0.1, 0.98),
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
   * 空間パケットの時間発展（吹雪フロー変動・積雪の侵食/吹き溜まり）を更新する
   * ※ G3 方針により旧ストーブ／扇風機の影響は通常渡されない（facilities=[]）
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

      // レガシー互換（通常 facilities は空）
      let tempMod = 0;
      let humMod = 0;
      for (const f of facilities) {
        const dist = Math.hypot(center.x - f.x, center.y - f.y);
        const radius = 195;
        if (dist < radius) {
          const weight = 1 - dist / radius;
          if (f.kind === "STOVE") {
            tempMod += 8.5 * weight;
            humMod += 0.28 * weight;
          } else if (f.kind === "FAN") {
            tempMod -= 4.5 * weight;
            humMod -= 0.34 * weight;
          }
        }
      }

      cell.tempModifier = tempMod;
      cell.humidityModifier = humMod;

      // 微気候オフセットを維持したまま基準環境＋設備オフセットへ収束させる
      const microTemp = (cell.col - 3.5) * 0.22 + (cell.row - 1) * 0.18;
      const microHum = (cell.row - 1) * 0.04 + (cell.col - 3.5) * 0.015;
      const targetTemp = grid.ambientTempC + microTemp + tempMod;
      const targetHum = clampSpace(grid.ambientHumidity + microHum + humMod, 0.12, 0.98);
      const relax = Math.min(1, dt * 2.4);
      cell.temperatureC += (targetTemp - cell.temperatureC) * relax;
      cell.humidity += (targetHum - cell.humidity) * relax;

      // 吹雪フロー P による積雪の削れ（侵食）と吹き溜まり（堆積）
      cell.windFlow.x = grid.globalWind.x;
      cell.windFlow.y = grid.globalWind.y;

      const baseSnowfall = (3.8 + grid.blizzardIntensity * 5.0) * dt;
      const windDir = Math.sign(grid.globalWind.x);
      const windStrength = Math.abs(grid.globalWind.x);
      let driftDelta = 0;
      if (windStrength > 25) {
        const normalizedCol = (cell.col / (grid.cols - 1)) * 2 - 1;
        driftDelta = normalizedCol * windDir * (windStrength / 120) * 4.5 * dt;
      }

      cell.snowDepth = clampSpace(cell.snowDepth + baseSnowfall + driftDelta, 5, 100);
    }
  }

  /** キャンバス座標 (x, y) から該当セルを取得する（範囲外は null） */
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
    const col = clampSpaceInt(Math.floor(u * grid.cols), 0, grid.cols - 1);
    const row = clampSpaceInt(Math.floor(v * grid.rows), 0, grid.rows - 1);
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

function clampSpace(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clampSpaceInt(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
