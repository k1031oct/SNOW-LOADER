/**
 * WebGL2 GLSL ES 3.00 シェーダー群（03-art-design.md 準拠）
 * - Atmospheric Perspective（指数フォグ＋距離彩度減衰最大72%＋コントラスト圧縮＋青灰色霞）
 * - PBR（Cook-Torrance GGX BRDF＋スクリーン微分法線バンプ＋半球環境光＋疑似SSS＋ACES Filmic）
 * - Volumetric Lighting（多層ライトシャフトコーン、視線角・長軸・至近フェード）
 * - URLクエリフラグ uUseAp / uUsePbr / uUseVol で 1 項目ずつON/OFF切替可能
 */

export const PBR_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform float uUvScale;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vUv = aUv * uUvScale;
  gl_Position = uViewProj * wp;
}
`;

export const PBR_FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform float uHemiIntensity;

uniform vec3 uAlbedo;
uniform float uRoughness;
uniform float uMetalness;
uniform float uSss;
uniform vec3 uSssTint;
uniform float uNormalScale;
uniform float uTexWeight;
uniform float uAlpha;
uniform float uEmissive;
uniform vec3 uEmissiveColor;

// 描画手法トグル（0.0 / 1.0）
uniform float uUseAp;
uniform float uUsePbr;
uniform float uIsViewmodel;

// 空気遠視パラメータ
uniform vec3 uHazeColor;
uniform float uFogDensity;
uniform float uContrastCompMax;

uniform sampler2D uAlbedoTex;
uniform sampler2D uNormalTex;

out vec4 outColor;

const float PI = 3.14159265359;

// ACES Filmic トーンマッピング近似（Narkowicz 2015）
vec3 acesToneMap(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

// UV微分（dFdx/dFdy）による接空間不要の法線摂動
vec3 perturbNormal(vec3 N, vec3 p, vec2 uv, float scale) {
  vec3 mapN = texture(uNormalTex, uv).xyz * 2.0 - 1.0;
  mapN.xy *= scale;
  vec3 Q1 = dFdx(p);
  vec3 Q2 = dFdy(p);
  vec2 st1 = dFdx(uv);
  vec2 st2 = dFdy(uv);
  vec3 T = Q1 * st2.t - Q2 * st1.t;
  vec3 B = -Q1 * st2.s + Q2 * st1.s;
  float lenT = max(length(T), 1e-5);
  float lenB = max(length(B), 1e-5);
  T /= lenT;
  B /= lenB;
  return normalize(T * mapN.x + B * mapN.y + N * max(mapN.z, 0.05));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec3 geomN = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float viewDist = length(uCamPos - vWorldPos);

  vec3 baseTex = texture(uAlbedoTex, vUv).rgb;
  vec3 albedo = mix(uAlbedo, uAlbedo * baseTex, uTexWeight);
  vec3 linAlbedo = pow(max(albedo, vec3(0.001)), vec3(2.2));

  vec3 color;
  if (uUsePbr < 0.5) {
    // Baseline: 単純Lambert＋フラット環境光（PBR質感・法線バンプ・SSS・ACESなし）
    float ndl = max(dot(geomN, L), 0.0);
    color = albedo * (0.42 + 0.62 * ndl * uSunColor) + uEmissiveColor * uEmissive;
  } else {
    vec3 N = perturbNormal(geomN, vWorldPos, vUv, uNormalScale);
    vec3 H = normalize(V + L);

    float rough = clamp(uRoughness, 0.05, 1.0);
    float metal = clamp(uMetalness, 0.0, 1.0);
    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);
    float NdotH = max(dot(N, H), 0.0);
    float VdotH = max(dot(V, H), 0.0);

    // Trowbridge-Reitz GGX D
    float a = max(rough * rough, 0.002);
    float a2 = a * a;
    float denomD = (NdotH * NdotH * (a2 - 1.0) + 1.0);
    float D = a2 / max(PI * denomD * denomD, 1e-5);

    // Smith Schlick-GGX G
    float k = (rough + 1.0);
    k = (k * k) / 8.0;
    float gv = NdotV / (NdotV * (1.0 - k) + k);
    float gl = NdotL / (NdotL * (1.0 - k) + k);
    float G = gv * gl;

    // Fresnel Schlick
    vec3 F0 = mix(vec3(0.04), linAlbedo, metal);
    vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);

    vec3 spec = (D * G * F) / max(4.0 * NdotV * NdotL, 0.001);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
    vec3 diff = (kD * linAlbedo) / PI;

    vec3 direct = (diff + spec) * uSunColor * uSunIntensity * NdotL;

    // 雪面の微細グリント（高周波スパークル、新雪/氷で控えめに輝く）
    if (uSss > 0.15 && rough < 0.88 && viewDist < 360.0) {
      float sparkCell = hash21(floor(vWorldPos.xz * 2.2));
      if (sparkCell > 0.985) {
        float glint = pow(NdotH, 96.0) * (1.0 - viewDist / 360.0);
        direct += uSunColor * glint * (0.45 + uSss * 0.8);
      }
    }

    // 半球環境光（影面の青み照り返し）
    vec3 hemi = mix(pow(uHemiGround, vec3(2.2)), pow(uHemiSky, vec3(2.2)), N.y * 0.5 + 0.5);
    vec3 ambient = hemi * linAlbedo * uHemiIntensity;

    // 雪・氷・肌の疑似 SSS
    vec3 backL = normalize(L + N * 0.35);
    float sssBack = pow(clamp(dot(V, -backL), 0.0, 1.0), 3.0);
    float wrapNdotL = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
    vec3 sssTerm = uSssTint * linAlbedo * uSss * (sssBack * 0.75 + wrapNdotL * 0.25);

    vec3 lin = direct + ambient + sssTerm + pow(max(uEmissiveColor, vec3(0.001)), vec3(2.2)) * uEmissive;
    color = acesToneMap(lin * 1.02);
    color = pow(color, vec3(1.0 / 2.2));
  }

  // 空気遠視（手前ビューモデルは除外）
  if (uUseAp > 0.5 && uIsViewmodel < 0.5) {
    float dNorm = smoothstep(80.0, 920.0, viewDist);
    float fogAmt = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    // 1. 彩度減衰（最大72%減）
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float sat = mix(1.0, 0.28, dNorm);
    color = mix(vec3(luma), color, sat);
    // 2. コントラスト圧縮
    float hazeLuma = dot(uHazeColor, vec3(0.2126, 0.7152, 0.0722));
    color = mix(color, vec3(hazeLuma), dNorm * uContrastCompMax);
    // 3. 指数フォグ混合
    color = mix(color, uHazeColor, clamp(fogAmt, 0.0, 0.92));
  }

  outColor = vec4(color, uAlpha);
}
`;

export const SKY_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;

uniform mat4 uViewProjNoTrans;
out vec3 vDir;

void main() {
  vDir = aPos;
  vec4 p = uViewProjNoTrans * vec4(aPos, 1.0);
  gl_Position = p.xyww;
}
`;

export const SKY_FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vDir;

uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform vec3 uCloudColor;
uniform float uCloudAmount;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uUseAp;

out vec4 outColor;

float skyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = skyHash(i);
  float b = skyHash(i + vec2(1.0, 0.0));
  float c = skyHash(i + vec2(0.0, 1.0));
  float d = skyHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y * 1.15 + 0.06, 0.0, 1.0);
  vec3 sky = mix(uSkyLow, uSkyTop, pow(h, 0.65));

  // 低周波扁平雲
  if (dir.y > 0.02) {
    vec2 uv = dir.xz / (dir.y + 0.22) * 1.6;
    float n = skyNoise(uv) * 0.6 + skyNoise(uv * 2.1 + 3.7) * 0.4;
    float cloud = smoothstep(0.45, 0.85, n) * uCloudAmount * smoothstep(0.02, 0.25, dir.y);
    sky = mix(sky, uCloudColor, cloud * 0.72);
  }

  // 太陽ディスク＆ハロー
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  sky += uSunColor * pow(sunDot, 36.0) * 0.28;
  sky += uSunColor * smoothstep(0.996, 0.999, sunDot) * 0.65;

  // 空気遠視ON時は地平線帯を霞へ溶かす
  if (uUseAp > 0.5) {
    float hor = exp(-abs(dir.y) * 9.0);
    sky = mix(sky, uSkyLow, hor * 0.52);
  }

  outColor = vec4(sky, 1.0);
}
`;

export const VOL_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;

uniform mat4 uViewProj;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vUv = aUv;
  gl_Position = uViewProj * wp;
}
`;

export const VOL_FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;

uniform vec3 uCamPos;
uniform vec3 uShaftColor;
uniform float uBaseOpacity;

out vec4 outColor;

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  float viewDist = length(uCamPos - vWorldPos);

  float edgeFade = pow(abs(dot(N, V)), 2.2);
  float axialFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
  float nearFade = smoothstep(45.0, 140.0, viewDist);
  float alpha = uBaseOpacity * edgeFade * axialFade * nearFade;
  outColor = vec4(uShaftColor, alpha);
}
`;

/** シェーダーをコンパイルしプログラムをリンクする */
export function createGlProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string
): WebGLProgram {
  const vs = compileGlShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileGlShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error("WebGL2 プログラム生成に失敗しました。");
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) ?? "";
    gl.deleteProgram(prog);
    throw new Error(`シェーダーリンク失敗: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return prog;
}

function compileGlShader(
  gl: WebGL2RenderingContext,
  type: number,
  src: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("WebGL2 シェーダー生成に失敗しました。");
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "";
    gl.deleteShader(shader);
    throw new Error(`シェーダーコンパイル失敗: ${log}`);
  }
  return shader;
}
