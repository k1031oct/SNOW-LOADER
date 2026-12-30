/**
 * 4x4 列優先（WebGL標準）行列ユーティリティ
 * scripts/build-web.mjs の単一IIFE結合で名前衝突しないようモジュール固有接尾辞を使用。
 */

export type Mat4 = Float32Array;

export function createIdentityMat4(): Mat4 {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

export function perspectiveMat4(
  fovYRad: number,
  aspect: number,
  near: number,
  far: number,
  out: Mat4 = new Float32Array(16)
): Mat4 {
  const f = 1.0 / Math.tan(fovYRad * 0.5);
  const nf = 1.0 / (near - far);
  out.fill(0);
  out[0] = f / Math.max(0.01, aspect);
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function lookAtMat4(
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
  upX = 0,
  upY = 1,
  upZ = 0,
  out: Mat4 = new Float32Array(16)
): Mat4 {
  let zx = eyeX - targetX;
  let zy = eyeY - targetY;
  let zz = eyeZ - targetZ;
  let len = Math.hypot(zx, zy, zz);
  if (len < 1e-6) {
    zz = 1;
    len = 1;
  }
  zx /= len;
  zy /= len;
  zz /= len;

  let xx = upY * zz - upZ * zy;
  let xy = upZ * zx - upX * zz;
  let xz = upX * zy - upY * zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-6) {
    xx = 1;
    xy = 0;
    xz = 0;
  } else {
    xx /= len;
    xy /= len;
    xz /= len;
  }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eyeX + xy * eyeY + xz * eyeZ);
  out[13] = -(yx * eyeX + yy * eyeY + yz * eyeZ);
  out[14] = -(zx * eyeX + zy * eyeY + zz * eyeZ);
  out[15] = 1;
  return out;
}

export function multiplyMat4(a: Mat4, b: Mat4, out: Mat4 = new Float32Array(16)): Mat4 {
  const r00 = a[0], r01 = a[4], r02 = a[8], r03 = a[12];
  const r10 = a[1], r11 = a[5], r12 = a[9], r13 = a[13];
  const r20 = a[2], r21 = a[6], r22 = a[10], r23 = a[14];
  const r30 = a[3], r31 = a[7], r32 = a[11], r33 = a[15];

  for (let col = 0; col < 4; col++) {
    const o = col * 4;
    const b0 = b[o], b1 = b[o + 1], b2 = b[o + 2], b3 = b[o + 3];
    out[o] = r00 * b0 + r01 * b1 + r02 * b2 + r03 * b3;
    out[o + 1] = r10 * b0 + r11 * b1 + r12 * b2 + r13 * b3;
    out[o + 2] = r20 * b0 + r21 * b1 + r22 * b2 + r23 * b3;
    out[o + 3] = r30 * b0 + r31 * b1 + r32 * b2 + r33 * b3;
  }
  return out;
}

/**
 * 移動 × 回転(Y→X→Z) × スケール のモデル行列を書き込む
 */
export function composeModelMat4(
  tx: number,
  ty: number,
  tz: number,
  rx: number,
  ry: number,
  rz: number,
  sx: number,
  sy: number,
  sz: number,
  out: Mat4 = new Float32Array(16)
): Mat4 {
  const cy = Math.cos(ry), syA = Math.sin(ry);
  const cx = Math.cos(rx), sxA = Math.sin(rx);
  const cz = Math.cos(rz), szA = Math.sin(rz);

  const m00 = cy * cz + syA * sxA * szA;
  const m01 = cx * szA;
  const m02 = -syA * cz + cy * sxA * szA;

  const m10 = -cy * szA + syA * sxA * cz;
  const m11 = cx * cz;
  const m12 = syA * szA + cy * sxA * cz;

  const m20 = syA * cx;
  const m21 = -sxA;
  const m22 = cy * cx;

  out[0] = m00 * sx;
  out[1] = m01 * sx;
  out[2] = m02 * sx;
  out[3] = 0;

  out[4] = m10 * sy;
  out[5] = m11 * sy;
  out[6] = m12 * sy;
  out[7] = 0;

  out[8] = m20 * sz;
  out[9] = m21 * sz;
  out[10] = m22 * sz;
  out[11] = 0;

  out[12] = tx;
  out[13] = ty;
  out[14] = tz;
  out[15] = 1;
  return out;
}

/**
 * ワールド座標をスクリーンピクセル座標へ投影する（カメラ背面は null）
 */
export function projectWorldToScreen(
  viewProj: Mat4,
  wx: number,
  wy: number,
  wz: number,
  width: number,
  height: number
): { x: number; y: number; depth: number } | null {
  const cx = viewProj[0] * wx + viewProj[4] * wy + viewProj[8] * wz + viewProj[12];
  const cy = viewProj[1] * wx + viewProj[5] * wy + viewProj[9] * wz + viewProj[13];
  const cz = viewProj[2] * wx + viewProj[6] * wy + viewProj[10] * wz + viewProj[14];
  const cw = viewProj[3] * wx + viewProj[7] * wy + viewProj[11] * wz + viewProj[15];
  if (cw <= 0.1) return null;

  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const ndcZ = cz / cw;
  if (ndcZ < -1 || ndcZ > 1 || ndcX < -1.2 || ndcX > 1.2 || ndcY < -1.2 || ndcY > 1.2) {
    return null;
  }

  return {
    x: (ndcX * 0.5 + 0.5) * width,
    y: (0.5 - ndcY * 0.5) * height,
    depth: cw,
  };
}

/** 正射影行列（シャドウマップ用） */
export function orthoMat4(
  left: number,
  right: number,
  bottom: number,
  top: number,
  near: number,
  far: number,
  out: Mat4 = new Float32Array(16)
): Mat4 {
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  out.fill(0);
  out[0] = -2 * lr;
  out[5] = -2 * bt;
  out[10] = 2 * nf;
  out[12] = (left + right) * lr;
  out[13] = (top + bottom) * bt;
  out[14] = (far + near) * nf;
  out[15] = 1;
  return out;
}

/** ViewProj 行列から視錐台 6 平面 (ax+by+cz+d >= 0) を抽出する */
export function extractFrustumPlanesMat4(vp: Mat4, out: Float32Array): void {
  const setPlane = (idx: number, a: number, b: number, c: number, d: number) => {
    const len = Math.hypot(a, b, c) || 1;
    const o = idx * 4;
    out[o] = a / len;
    out[o + 1] = b / len;
    out[o + 2] = c / len;
    out[o + 3] = d / len;
  };
  // Left, Right, Bottom, Top, Near, Far
  setPlane(0, vp[3] + vp[0], vp[7] + vp[4], vp[11] + vp[8], vp[15] + vp[12]);
  setPlane(1, vp[3] - vp[0], vp[7] - vp[4], vp[11] - vp[8], vp[15] - vp[12]);
  setPlane(2, vp[3] + vp[1], vp[7] + vp[5], vp[11] + vp[9], vp[15] + vp[13]);
  setPlane(3, vp[3] - vp[1], vp[7] - vp[5], vp[11] - vp[9], vp[15] - vp[13]);
  setPlane(4, vp[3] + vp[2], vp[7] + vp[6], vp[11] + vp[10], vp[15] + vp[14]);
  setPlane(5, vp[3] - vp[2], vp[7] - vp[6], vp[11] - vp[10], vp[15] - vp[14]);
}

/** 球 (cx, cy, cz, r) が視錐台内にあるか判定する */
export function isSphereInFrustumMat4(
  planes: Float32Array,
  cx: number,
  cy: number,
  cz: number,
  r: number
): boolean {
  for (let i = 0; i < 6; i++) {
    const o = i * 4;
    const dist = planes[o] * cx + planes[o + 1] * cy + planes[o + 2] * cz + planes[o + 3];
    if (dist < -r) return false;
  }
  return true;
}
