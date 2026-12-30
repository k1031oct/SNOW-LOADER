import { composeModelMat4, createIdentityMat4 } from "./Mat4.js";
import { GlMesh } from "./SceneMeshes.js";

/**
 * 工作素材・学校備品向けの専用 3D プリミティブ＆静的バッチ結合ビルダー
 * （小判型うちわ、曲げ皿スコップ、中空ポリバケツ、カラーコーン、握り雪玉、接地AO板）
 */
export interface CraftMeshLibrary {
  ovalFan: GlMesh;
  scoopBlade: GlMesh;
  polyBucket: GlMesh;
  trafficCone: GlMesh;
  gripBall: GlMesh;
  decalQuad: GlMesh;
}

export function createCraftMeshLibraryCm(gl: WebGL2RenderingContext): CraftMeshLibrary {
  return {
    ovalFan: uploadMeshCm(gl, buildOvalFanVertsCm(16)),
    scoopBlade: uploadMeshCm(gl, buildScoopBladeVertsCm()),
    polyBucket: uploadMeshCm(gl, buildPolyBucketVertsCm(14)),
    trafficCone: uploadMeshCm(gl, buildTrafficConeVertsCm(12)),
    gripBall: uploadMeshCm(gl, buildGripBallVertsCm(12, 16)),
    decalQuad: uploadMeshCm(gl, buildDecalQuadVertsCm()),
  };
}

/** 複数の静的パーツをCPU側で1つの頂点配列へ焼き込んでドローコールを統合するビルダー */
export class StaticBatchBuilderCm {
  private readonly rawVerts: number[] = [];
  private readonly mat = createIdentityMat4();

  public addRawBox(
    tx: number,
    ty: number,
    tz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    uvScale = 1
  ): void {
    this.appendTransformedCm(getUnitBoxDataCm(), tx, ty, tz, rx, ry, rz, sx, sy, sz, uvScale);
  }

  public addRawCylinder(
    tx: number,
    ty: number,
    tz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    uvScale = 1
  ): void {
    this.appendTransformedCm(getUnitCylDataCm(), tx, ty, tz, rx, ry, rz, sx, sy, sz, uvScale);
  }

  public build(gl: WebGL2RenderingContext): GlMesh {
    return uploadMeshCm(gl, new Float32Array(this.rawVerts));
  }

  private appendTransformedCm(
    src: Float32Array,
    tx: number,
    ty: number,
    tz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    uvScale: number
  ): void {
    const m = this.mat;
    composeModelMat4(tx, ty, tz, rx, ry, rz, sx, sy, sz, m);
    // 法線用（非等方スケール簡易補正のため逆転置相当の近似：各軸長で正規化）
    for (let i = 0; i < src.length; i += 8) {
      const px = src[i], py = src[i + 1], pz = src[i + 2];
      const nx = src[i + 3], ny = src[i + 4], nz = src[i + 5];
      const u = src[i + 6] * uvScale;
      const v = src[i + 7] * uvScale;

      const wx = m[0] * px + m[4] * py + m[8] * pz + m[12];
      const wy = m[1] * px + m[5] * py + m[9] * pz + m[13];
      const wz = m[2] * px + m[6] * py + m[10] * pz + m[14];

      // 逆スケール法線変換
      const inx = nx / Math.max(0.01, sx);
      const iny = ny / Math.max(0.01, sy);
      const inz = nz / Math.max(0.01, sz);
      let wnx = m[0] * inx + m[4] * iny + m[8] * inz;
      let wny = m[1] * inx + m[5] * iny + m[9] * inz;
      let wnz = m[2] * inx + m[6] * iny + m[10] * inz;
      const nlen = Math.hypot(wnx, wny, wnz) || 1;
      wnx /= nlen;
      wny /= nlen;
      wnz /= nlen;

      this.rawVerts.push(wx, wy, wz, wnx, wny, wnz, u, v);
    }
  }
}

export function uploadMeshCm(gl: WebGL2RenderingContext, data: Float32Array): GlMesh {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  if (!vao || !vbo) throw new Error("WebGL2 VAO/VBO 作成に失敗しました。");
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

  const stride = 8 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * 4);
  gl.bindVertexArray(null);

  return { vao, vertexCount: data.length / 8 };
}

/** 16角形小判型うちわ扇面（中心0,0,0、幅1.0、高さ1.0、厚み1.0） */
function buildOvalFanVertsCm(segs: number): Float32Array {
  const out: number[] = [];
  const halfT = 0.5;
  const rx = 0.5;
  const ry = 0.5;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const x0 = Math.cos(a0) * rx, y0 = Math.sin(a0) * ry;
    const x1 = Math.cos(a1) * rx, y1 = Math.sin(a1) * ry;
    // 前面 (+Z)
    out.push(
      0, 0, halfT, 0, 0, 1, 0.5, 0.5,
      x0, y0, halfT, 0, 0, 1, 0.5 + x0, 0.5 + y0,
      x1, y1, halfT, 0, 0, 1, 0.5 + x1, 0.5 + y1
    );
    // 背面 (-Z)
    out.push(
      0, 0, -halfT, 0, 0, -1, 0.5, 0.5,
      x1, y1, -halfT, 0, 0, -1, 0.5 + x1, 0.5 + y1,
      x0, y0, -halfT, 0, 0, -1, 0.5 + x0, 0.5 + y0
    );
    // 側面
    const nx = Math.cos((a0 + a1) * 0.5), ny = Math.sin((a0 + a1) * 0.5);
    out.push(
      x0, y0, -halfT, nx, ny, 0, i / segs, 0,
      x1, y1, -halfT, nx, ny, 0, (i + 1) / segs, 0,
      x1, y1, halfT, nx, ny, 0, (i + 1) / segs, 1,
      x0, y0, -halfT, nx, ny, 0, i / segs, 0,
      x1, y1, halfT, nx, ny, 0, (i + 1) / segs, 1,
      x0, y0, halfT, nx, ny, 0, i / segs, 1
    );
  }
  return new Float32Array(out);
}

/** プレス曲げ皿形状スコップ刃（底板＋左右折り返し縁＋背面縁） */
function buildScoopBladeVertsCm(): Float32Array {
  const out: number[] = [];
  const pushBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => {
    const src = getUnitBoxDataCm();
    for (let i = 0; i < src.length; i += 8) {
      out.push(
        src[i] * sx + cx,
        src[i + 1] * sy + cy,
        src[i + 2] * sz + cz,
        src[i + 3],
        src[i + 4],
        src[i + 5],
        src[i + 6],
        src[i + 7]
      );
    }
  };
  pushBox(0, 0, 0, 1.0, 0.14, 1.0); // 底皿
  pushBox(-0.46, 0.18, 0.04, 0.1, 0.36, 0.92); // 左縁
  pushBox(0.46, 0.18, 0.04, 0.1, 0.36, 0.92); // 右縁
  pushBox(0, 0.18, 0.46, 0.94, 0.36, 0.1); // 後縁
  return new Float32Array(out);
}

/** テーパーポリバケツ（上縁リム付き） */
function buildPolyBucketVertsCm(segs: number): Float32Array {
  const out: number[] = [];
  const pushRing = (y0: number, y1: number, r0: number, r1: number) => {
    const slopeY = r0 - r1;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const l0 = Math.hypot(c0, slopeY, s0) || 1;
      const l1 = Math.hypot(c1, slopeY, s1) || 1;
      const n0: [number, number, number] = [c0 / l0, slopeY / l0, s0 / l0];
      const n1: [number, number, number] = [c1 / l1, slopeY / l1, s1 / l1];
      out.push(
        c0 * r0, y0, s0 * r0, ...n0, i / segs, 0,
        c1 * r0, y0, s1 * r0, ...n1, (i + 1) / segs, 0,
        c1 * r1, y1, s1 * r1, ...n1, (i + 1) / segs, 1,
        c0 * r0, y0, s0 * r0, ...n0, i / segs, 0,
        c1 * r1, y1, s1 * r1, ...n1, (i + 1) / segs, 1,
        c0 * r1, y1, s0 * r1, ...n0, i / segs, 1
      );
    }
  };
  pushRing(-0.5, 0.42, 0.36, 0.48); // 胴体
  pushRing(0.42, 0.5, 0.51, 0.51); // 上縁カールリム
  // 内部凹み（上端から中底へ暗色）
  pushRing(0.48, 0.15, 0.45, 0.38);
  // 内底ディスク
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    out.push(
      0, 0.15, 0, 0, 1, 0, 0.5, 0.5,
      Math.cos(a0) * 0.38, 0.15, Math.sin(a0) * 0.38, 0, 1, 0, 0.5, 0.5,
      Math.cos(a1) * 0.38, 0.15, Math.sin(a1) * 0.38, 0, 1, 0, 0.5, 0.5
    );
  }
  return new Float32Array(out);
}

/** カラーコーン円錐本体（四角台座は別途ゴム素材で描画） */
function buildTrafficConeVertsCm(segs: number): Float32Array {
  const out: number[] = [];
  const rb = 0.42;
  const rt = 0.1;
  const slopeY = rb - rt;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const l0 = Math.hypot(c0, slopeY, s0) || 1;
    const l1 = Math.hypot(c1, slopeY, s1) || 1;
    const n0: [number, number, number] = [c0 / l0, slopeY / l0, s0 / l0];
    const n1: [number, number, number] = [c1 / l1, slopeY / l1, s1 / l1];
    out.push(
      c0 * rb, -0.5, s0 * rb, ...n0, i / segs, 0,
      c1 * rb, -0.5, s1 * rb, ...n1, (i + 1) / segs, 0,
      c1 * rt, 0.5, s1 * rt, ...n1, (i + 1) / segs, 1,
      c0 * rb, -0.5, s0 * rb, ...n0, i / segs, 0,
      c1 * rt, 0.5, s1 * rt, ...n1, (i + 1) / segs, 1,
      c0 * rt, 0.5, s0 * rt, ...n0, i / segs, 1
    );
  }
  return new Float32Array(out);
}

/** 握り凹凸ディンプル付き雪玉 */
function buildGripBallVertsCm(latBands: number, lonBands: number): Float32Array {
  const out: number[] = [];
  const rBase = 0.5;
  const pushV = (lat: number, lon: number) => {
    const theta = (lat / latBands) * Math.PI;
    const phi = (lon / lonBands) * Math.PI * 2;
    const nx = Math.sin(theta) * Math.cos(phi);
    const ny = Math.cos(theta);
    const nz = Math.sin(theta) * Math.sin(phi);
    const dent =
      Math.sin(nx * 7.5 + ny * 5.2) * Math.cos(nz * 6.8) * 0.045;
    const r = rBase * (1 + dent);
    out.push(nx * r, ny * r, nz * r, nx, ny, nz, lon / lonBands, lat / latBands);
  };
  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      pushV(lat, lon);
      pushV(lat + 1, lon + 1);
      pushV(lat + 1, lon);
      pushV(lat, lon);
      pushV(lat, lon + 1);
      pushV(lat + 1, lon + 1);
    }
  }
  return new Float32Array(out);
}

/** XZ平面の水平デカール板（接地AO用） */
function buildDecalQuadVertsCm(): Float32Array {
  const s = 0.5;
  return new Float32Array([
    -s, 0, s, 0, 1, 0, 0, 0,
    s, 0, s, 0, 1, 0, 1, 0,
    s, 0, -s, 0, 1, 0, 1, 1,
    -s, 0, s, 0, 1, 0, 0, 0,
    s, 0, -s, 0, 1, 0, 1, 1,
    -s, 0, -s, 0, 1, 0, 0, 1,
  ]);
}

let cachedUnitBoxCm: Float32Array | null = null;
function getUnitBoxDataCm(): Float32Array {
  if (cachedUnitBoxCm) return cachedUnitBoxCm;
  const out: number[] = [];
  const pushFace = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number]
  ) => {
    out.push(
      ...p0, ...n, 0, 0, ...p1, ...n, 1, 0, ...p2, ...n, 1, 1,
      ...p0, ...n, 0, 0, ...p2, ...n, 1, 1, ...p3, ...n, 0, 1
    );
  };
  const s = 0.5;
  pushFace([-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s], [0, 0, 1]);
  pushFace([s, -s, -s], [-s, -s, -s], [-s, s, -s], [s, s, -s], [0, 0, -1]);
  pushFace([s, -s, s], [s, -s, -s], [s, s, -s], [s, s, s], [1, 0, 0]);
  pushFace([-s, -s, -s], [-s, -s, s], [-s, s, s], [-s, s, -s], [-1, 0, 0]);
  pushFace([-s, s, s], [s, s, s], [s, s, -s], [-s, s, -s], [0, 1, 0]);
  pushFace([-s, -s, -s], [s, -s, -s], [s, -s, s], [-s, -s, s], [0, -1, 0]);
  cachedUnitBoxCm = new Float32Array(out);
  return cachedUnitBoxCm;
}

let cachedUnitCylCm: Float32Array | null = null;
function getUnitCylDataCm(): Float32Array {
  if (cachedUnitCylCm) return cachedUnitCylCm;
  const out: number[] = [];
  const segs = 10;
  const r = 0.5;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    out.push(
      c0 * r, -0.5, s0 * r, c0, 0, s0, i / segs, 0,
      c1 * r, -0.5, s1 * r, c1, 0, s1, (i + 1) / segs, 0,
      c1 * r, 0.5, s1 * r, c1, 0, s1, (i + 1) / segs, 1,
      c0 * r, -0.5, s0 * r, c0, 0, s0, i / segs, 0,
      c1 * r, 0.5, s1 * r, c1, 0, s1, (i + 1) / segs, 1,
      c0 * r, 0.5, s0 * r, c0, 0, s0, i / segs, 1
    );
  }
  cachedUnitCylCm = new Float32Array(out);
  return cachedUnitCylCm;
}
