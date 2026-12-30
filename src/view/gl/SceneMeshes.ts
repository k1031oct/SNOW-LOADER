import { CraftMeshLibrary, createCraftMeshLibraryCm } from "./CraftMeshes.js";

/**
 * WebGL2 プリミティブメッシュ生成（直方体・球・円錐/ライトシャフト・円柱＋工作素材メッシュ）
 * すべて頂点属性 (loc0: position, loc1: normal, loc2: uv) の単一 VAO 構成。
 */

export interface GlMesh {
  vao: WebGLVertexArrayObject;
  vertexCount: number;
}

export interface BasicMeshLibrary {
  box: GlMesh;
  sphere: GlMesh;
  cylinder: GlMesh;
  cone: GlMesh;
  shaftCone: GlMesh;
  skyBox: GlMesh;
  craft: CraftMeshLibrary;
}

export function createBasicMeshLibrary(gl: WebGL2RenderingContext): BasicMeshLibrary {
  return {
    box: uploadMesh(gl, buildBoxVerts()),
    sphere: uploadMesh(gl, buildSphereVerts(12, 16)),
    cylinder: uploadMesh(gl, buildCylinderVerts(12, 1, 1)),
    cone: uploadMesh(gl, buildCylinderVerts(12, 0.0, 1.0)),
    shaftCone: uploadMesh(gl, buildCylinderVerts(16, 0.25, 1.0)),
    skyBox: uploadPosOnlyMesh(gl, buildSkyCubeVerts()),
    craft: createCraftMeshLibraryCm(gl),
  };
}

function uploadMesh(gl: WebGL2RenderingContext, data: Float32Array): GlMesh {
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

function uploadPosOnlyMesh(gl: WebGL2RenderingContext, data: Float32Array): GlMesh {
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  if (!vao || !vbo) throw new Error("WebGL2 スカイVAO作成に失敗しました。");
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 3 * 4, 0);
  gl.bindVertexArray(null);
  return { vao, vertexCount: data.length / 3 };
}

/** 中心原点・辺長 1 の単位直方体 */
function buildBoxVerts(): Float32Array {
  const out: number[] = [];
  const pushFace = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number]
  ) => {
    out.push(
      ...p0, ...n, 0, 0,
      ...p1, ...n, 1, 0,
      ...p2, ...n, 1, 1,
      ...p0, ...n, 0, 0,
      ...p2, ...n, 1, 1,
      ...p3, ...n, 0, 1
    );
  };
  const s = 0.5;
  pushFace([-s, -s, s], [s, -s, s], [s, s, s], [-s, s, s], [0, 0, 1]);
  pushFace([s, -s, -s], [-s, -s, -s], [-s, s, -s], [s, s, -s], [0, 0, -1]);
  pushFace([s, -s, s], [s, -s, -s], [s, s, -s], [s, s, s], [1, 0, 0]);
  pushFace([-s, -s, -s], [-s, -s, s], [-s, s, s], [-s, s, -s], [-1, 0, 0]);
  pushFace([-s, s, s], [s, s, s], [s, s, -s], [-s, s, -s], [0, 1, 0]);
  pushFace([-s, -s, -s], [s, -s, -s], [s, -s, s], [-s, -s, s], [0, -1, 0]);
  return new Float32Array(out);
}

/** 中心原点・半径 0.5 の UV 球 */
function buildSphereVerts(latBands: number, lonBands: number): Float32Array {
  const out: number[] = [];
  const r = 0.5;
  const pushV = (lat: number, lon: number) => {
    const theta = (lat / latBands) * Math.PI;
    const phi = (lon / lonBands) * Math.PI * 2;
    const nx = Math.sin(theta) * Math.cos(phi);
    const ny = Math.cos(theta);
    const nz = Math.sin(theta) * Math.sin(phi);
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

/** 中心原点・高さ 1 (-0.5..+0.5)・上下半径指定の円柱/円錐台 */
function buildCylinderVerts(segs: number, rTop: number, rBot: number): Float32Array {
  const out: number[] = [];
  const rt = rTop * 0.5;
  const rb = rBot * 0.5;
  const slopeY = rb - rt;

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const u0 = i / segs;
    const u1 = (i + 1) / segs;

    const nl0 = Math.hypot(c0, slopeY, s0);
    const nl1 = Math.hypot(c1, slopeY, s1);
    const n0: [number, number, number] = [c0 / nl0, slopeY / nl0, s0 / nl0];
    const n1: [number, number, number] = [c1 / nl1, slopeY / nl1, s1 / nl1];

    // 側面
    out.push(
      c0 * rb, -0.5, s0 * rb, ...n0, u0, 0,
      c1 * rb, -0.5, s1 * rb, ...n1, u1, 0,
      c1 * rt, 0.5, s1 * rt, ...n1, u1, 1,
      c0 * rb, -0.5, s0 * rb, ...n0, u0, 0,
      c1 * rt, 0.5, s1 * rt, ...n1, u1, 1,
      c0 * rt, 0.5, s0 * rt, ...n0, u0, 1
    );

    // 上面
    if (rt > 0.001) {
      out.push(
        0, 0.5, 0, 0, 1, 0, 0.5, 0.5,
        c0 * rt, 0.5, s0 * rt, 0, 1, 0, 0.5 + c0 * 0.5, 0.5 + s0 * 0.5,
        c1 * rt, 0.5, s1 * rt, 0, 1, 0, 0.5 + c1 * 0.5, 0.5 + s1 * 0.5
      );
    }
    // 下面
    if (rb > 0.001) {
      out.push(
        0, -0.5, 0, 0, -1, 0, 0.5, 0.5,
        c1 * rb, -0.5, s1 * rb, 0, -1, 0, 0.5 + c1 * 0.5, 0.5 + s1 * 0.5,
        c0 * rb, -0.5, s0 * rb, 0, -1, 0, 0.5 + c0 * 0.5, 0.5 + s0 * 0.5
      );
    }
  }
  return new Float32Array(out);
}

function buildSkyCubeVerts(): Float32Array {
  const s = 1.0;
  return new Float32Array([
    -s, s, -s, -s, -s, -s, s, -s, -s, s, -s, -s, s, s, -s, -s, s, -s,
    -s, -s, s, -s, -s, -s, -s, s, -s, -s, s, -s, -s, s, s, -s, -s, s,
    s, -s, -s, s, -s, s, s, s, s, s, s, s, s, s, -s, s, -s, -s,
    -s, -s, s, -s, s, s, s, s, s, s, s, s, s, -s, s, -s, -s, s,
    -s, s, -s, s, s, -s, s, s, s, s, s, s, -s, s, s, -s, s, -s,
    -s, -s, -s, -s, -s, s, s, -s, -s, s, -s, -s, -s, -s, s, s, -s, s,
  ]);
}
