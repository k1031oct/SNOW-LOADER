import {
  GRID_COLS,
  GRID_ROWS,
  WORK_AREA_BOUNDS,
} from "../../model/SpacePacketEngine.js";
import { SpacePacketGrid } from "../../model/types.js";

/**
 * 作業エリア（8×3 セル）を滑らかに繋ぐ連続ハイトフィールド雪面メッシュ（33×13 頂点）
 * - セル間の四角い隙間を解消し、周囲雪原へスカートスロープで接続
 * - 踏み固め通路（保管箱前・中央動線）の凹み＋新雪/圧雪/溶け雪/凍土露出の状態ブレンド属性を保持
 * - ダーティ更新間引き：セルの積雪・温度が閾値以上変化した時のみ VBO を更新
 */
export class SnowFieldMeshSf {
  public readonly vao: WebGLVertexArrayObject;
  public readonly vertexCount: number;
  private readonly vbo: WebGLBuffer;
  private readonly cols = 33;
  private readonly rows = 13;
  private readonly floatsPerVert = 12; // pos(3) + norm(3) + uv(2) + extra(4: wet, powder, packed, bare)
  private readonly data: Float32Array;
  private readonly heights: Float32Array;
  private readonly lastSnapshot: Float32Array;
  private initialized = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    const quadCount = (this.cols - 1) * (this.rows - 1);
    this.vertexCount = quadCount * 6;
    this.data = new Float32Array(this.vertexCount * this.floatsPerVert);
    this.heights = new Float32Array(this.cols * this.rows);
    this.lastSnapshot = new Float32Array(GRID_COLS * GRID_ROWS * 2).fill(-999);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error("SnowFieldMeshSf VAO/VBO 作成に失敗しました。");
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    const stride = this.floatsPerVert * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 8 * 4);
    gl.bindVertexArray(null);
  }

  public updateIfDirty(grid: SpacePacketGrid, force = false): boolean {
    let maxDelta = force || !this.initialized ? 999 : 0;
    for (let i = 0; i < grid.cells.length; i++) {
      const c = grid.cells[i];
      const dDepth = Math.abs(c.snowDepth - this.lastSnapshot[i * 2]);
      const dTemp = Math.abs(c.temperatureC - this.lastSnapshot[i * 2 + 1]);
      if (dDepth > maxDelta) maxDelta = dDepth;
      if (dTemp * 4 > maxDelta) maxDelta = dTemp * 4;
    }
    if (maxDelta < 0.75) return false;

    for (let i = 0; i < grid.cells.length; i++) {
      this.lastSnapshot[i * 2] = grid.cells[i].snowDepth;
      this.lastSnapshot[i * 2 + 1] = grid.cells[i].temperatureC;
    }
    this.initialized = true;
    this.rebuildVerticesSf(grid);

    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data);
    return true;
  }

  private rebuildVerticesSf(grid: SpacePacketGrid): void {
    const pad = 16;
    const minX = WORK_AREA_BOUNDS.left - pad;
    const maxX = WORK_AREA_BOUNDS.right + pad;
    const minZ = WORK_AREA_BOUNDS.top - pad;
    const maxZ = WORK_AREA_BOUNDS.bottom + pad;
    const waW = WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left;
    const waD = WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top;

    const wetGrid = new Float32Array(this.cols * this.rows);
    const powderGrid = new Float32Array(this.cols * this.rows);
    const packedGrid = new Float32Array(this.cols * this.rows);
    const bareGrid = new Float32Array(this.cols * this.rows);

    for (let r = 0; r < this.rows; r++) {
      const vFrac = r / (this.rows - 1);
      const wz = minZ + vFrac * (maxZ - minZ);
      const gz = ((wz - WORK_AREA_BOUNDS.top) / waD) * GRID_ROWS - 0.5;
      const edgeZ = wz < WORK_AREA_BOUNDS.top
        ? 1 - Math.min(1, (WORK_AREA_BOUNDS.top - wz) / pad)
        : wz > WORK_AREA_BOUNDS.bottom
          ? 1 - Math.min(1, (wz - WORK_AREA_BOUNDS.bottom) / pad)
          : 1;

      for (let c = 0; c < this.cols; c++) {
        const uFrac = c / (this.cols - 1);
        const wx = minX + uFrac * (maxX - minX);
        const gx = ((wx - WORK_AREA_BOUNDS.left) / waW) * GRID_COLS - 0.5;
        const edgeX = wx < WORK_AREA_BOUNDS.left
          ? 1 - Math.min(1, (WORK_AREA_BOUNDS.left - wx) / pad)
          : wx > WORK_AREA_BOUNDS.right
            ? 1 - Math.min(1, (wx - WORK_AREA_BOUNDS.right) / pad)
            : 1;

        const c0 = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(gx)));
        const c1 = Math.max(0, Math.min(GRID_COLS - 1, c0 + 1));
        const r0 = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(gz)));
        const r1 = Math.max(0, Math.min(GRID_ROWS - 1, r0 + 1));
        const fx = smoothSf(Math.max(0, Math.min(1, gx - Math.floor(gx))));
        const fz = smoothSf(Math.max(0, Math.min(1, gz - Math.floor(gz))));

        const a = grid.cells[r0 * GRID_COLS + c0];
        const b = grid.cells[r0 * GRID_COLS + c1];
        const d = grid.cells[r1 * GRID_COLS + c0];
        const e = grid.cells[r1 * GRID_COLS + c1];

        const depth = bilerpSf(a.snowDepth, b.snowDepth, d.snowDepth, e.snowDepth, fx, fz);
        const temp = bilerpSf(a.temperatureC, b.temperatureC, d.temperatureC, e.temperatureC, fx, fz);
        const hum = bilerpSf(a.humidity, b.humidity, d.humidity, e.humidity, fx, fz);

        const f = Math.max(0, Math.min(1, depth / 100));
        const skirt = edgeX * edgeZ;

        // 踏み固め動線（プレイヤー初期位置付近〜保管箱手前）
        const walkPath =
          Math.exp(-Math.pow((wx - 500) / 145, 2)) *
          Math.exp(-Math.pow((wz - 485) / 55, 2));
        const micro = Math.sin(wx * 0.045) * Math.cos(wz * 0.052) * 0.48;
        const h = Math.max(
          0.15,
          (0.4 + f * 9.2 - walkPath * 1.9 + micro) * skirt + 0.18 * (1 - skirt)
        );

        const idx = r * this.cols + c;
        this.heights[idx] = h;
        wetGrid[idx] = temp >= 0.8 || hum >= 0.72 ? Math.min(1, Math.max(0, (temp - 0.2) * 0.65 + (hum - 0.6) * 2.2)) : 0;
        powderGrid[idx] = temp <= -3.5 || hum <= 0.42 ? Math.min(1, Math.max(0, (-3.0 - temp) * 0.45 + (0.48 - hum) * 2.0)) : 0;
        packedGrid[idx] = Math.min(1, walkPath * 1.15);
        bareGrid[idx] = f < 0.18 ? Math.min(1, (0.18 - f) / 0.16) * skirt : 0;
      }
    }

    const dxStep = (maxX - minX) / (this.cols - 1);
    const dzStep = (maxZ - minZ) / (this.rows - 1);
    const norms = new Float32Array(this.cols * this.rows * 3);

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cm = Math.max(0, c - 1);
        const cp = Math.min(this.cols - 1, c + 1);
        const rm = Math.max(0, r - 1);
        const rp = Math.min(this.rows - 1, r + 1);
        const dhx = (this.heights[r * this.cols + cp] - this.heights[r * this.cols + cm]) / ((cp - cm) * dxStep || 1);
        const dhz = (this.heights[rp * this.cols + c] - this.heights[rm * this.cols + c]) / ((rp - rm) * dzStep || 1);
        let nx = -dhx;
        let ny = 1.0;
        let nz = -dhz;
        const len = Math.hypot(nx, ny, nz) || 1;
        const o = (r * this.cols + c) * 3;
        norms[o] = nx / len;
        norms[o + 1] = ny / len;
        norms[o + 2] = nz / len;
      }
    }

    let outIdx = 0;
    const pushVert = (r: number, c: number) => {
      const uFrac = c / (this.cols - 1);
      const vFrac = r / (this.rows - 1);
      const wx = minX + uFrac * (maxX - minX);
      const wz = minZ + vFrac * (maxZ - minZ);
      const idx = r * this.cols + c;
      const no = idx * 3;
      this.data[outIdx++] = wx;
      this.data[outIdx++] = this.heights[idx];
      this.data[outIdx++] = wz;
      this.data[outIdx++] = norms[no];
      this.data[outIdx++] = norms[no + 1];
      this.data[outIdx++] = norms[no + 2];
      this.data[outIdx++] = uFrac * 8.0;
      this.data[outIdx++] = vFrac * 3.0;
      this.data[outIdx++] = wetGrid[idx];
      this.data[outIdx++] = powderGrid[idx];
      this.data[outIdx++] = packedGrid[idx];
      this.data[outIdx++] = bareGrid[idx];
    };

    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < this.cols - 1; c++) {
        pushVert(r, c);
        pushVert(r + 1, c);
        pushVert(r + 1, c + 1);
        pushVert(r, c);
        pushVert(r + 1, c + 1);
        pushVert(r, c + 1);
      }
    }
  }
}

function smoothSf(t: number): number {
  return t * t * (3 - 2 * t);
}

function bilerpSf(a: number, b: number, c: number, d: number, fx: number, fz: number): number {
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return top + (bot - top) * fz;
}
