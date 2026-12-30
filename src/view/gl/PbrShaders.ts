/**
 * WebGL2 GLSL ES 3.00 シェーダー群（03-art-design.md 準拠）
 * - 工作素材 PBR（Cavity AO + 局所Roughness + Charlie近似Sheen + Cook-Torrance GGX + 疑似SSS + ACES Filmic）
 * - 連続雪面用の頂点ブレンド属性対応（aSnowState: x=湿潤度, y=粉雪度, z=圧雪度）
 * - 1024px 5-tap PCF 太陽ソフトドロップシャドウ + 接地AO
 * - 3オクターブFBM冬空＋太陽前方散乱
 */

export const PBR_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aExtra; // x:wet, y:powder, z:packed, w:tint/unused (default 0)

uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat4 uLightViewProj;
uniform float uUvScale;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUv;
out vec4 vShadowCoord;
out vec4 vExtra;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = mat3(uModel) * aNormal;
  vUv = aUv * uUvScale;
  vShadowCoord = uLightViewProj * wp;
  vExtra = aExtra;
  gl_Position = uViewProj * wp;
}
`;

export const PBR_FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUv;
in vec4 vShadowCoord;
in vec4 vExtra;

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
uniform float uSheen;
uniform vec3 uSheenTint;
uniform float uCavityStrength;
uniform float uNormalScale;
uniform float uTexWeight;
uniform float uAlpha;
uniform float uEmissive;
uniform vec3 uEmissiveColor;

// 描画手法トグル（0.0 / 1.0）
uniform float uUseAp;
uniform float uUsePbr;
uniform float uIsViewmodel;
uniform float uUseCraftPbr;
uniform float uUseShadow;
uniform float uUseSnowFieldBlend;

// 空気遠視パラメータ
uniform vec3 uHazeColor;
uniform float uFogDensity;
uniform float uContrastCompMax;

uniform sampler2D uAlbedoTex;
uniform sampler2D uNormalTex;
uniform sampler2D uShadowMap;
uniform sampler2D uSnowPackedTex;
uniform sampler2D uSnowPackedNormal;
uniform sampler2D uSnowSlushTex;
uniform sampler2D uSnowSlushNormal;
uniform sampler2D uGroundTex;
uniform sampler2D uGroundNormal;

out vec4 outColor;

const float PI = 3.14159265359;

vec3 acesToneMap(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 perturbNormalFromSample(vec3 N, vec3 p, vec2 uv, vec3 mapN, float scale) {
  mapN = mapN * 2.0 - 1.0;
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

float sampleShadowPcf(vec4 sc, float NdotL) {
  if (uUseShadow < 0.5 || uIsViewmodel > 0.5) return 1.0;
  vec3 proj = sc.xyz / max(sc.w, 0.0001);
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.995) {
    return 1.0;
  }
  float bias = max(0.0035 * (1.0 - NdotL), 0.0012);
  float texel = 1.0 / 1024.0;
  float occ = 0.0;
  // 5-tap Poisson / cross PCF
  occ += (proj.z - bias > texture(uShadowMap, proj.xy).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(texel, 0.0)).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(-texel, 0.0)).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(0.0, texel)).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(0.0, -texel)).r) ? 1.0 : 0.0;
  float shadow = 1.0 - (occ * 0.2) * 0.72; // 青み環境光を保ちつつ視認できるソフト影
  return shadow;
}

void main() {
  vec3 geomN = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float viewDist = length(uCamPos - vWorldPos);

  vec4 albedoSample = texture(uAlbedoTex, vUv);
  vec4 normalSample = texture(uNormalTex, vUv);
  vec3 baseAlbedo = uAlbedo;
  float roughBase = uRoughness;
  float sssBase = uSss;
  float sheenBase = uSheen;
  float normScale = uNormalScale;

  // 連続ハイトフィールド雪面の状態ブレンド（新雪 / 圧雪 / 溶けかけ / 凍土露出）
  if (uUseSnowFieldBlend > 0.5) {
    float wetW = clamp(vExtra.x, 0.0, 1.0);
    float powderW = clamp(vExtra.y, 0.0, 1.0);
    float packedW = clamp(vExtra.z, 0.0, 1.0);
    float bareW = clamp(vExtra.w, 0.0, 1.0);

    vec4 packedA = texture(uSnowPackedTex, vUv * 0.85);
    vec4 packedN = texture(uSnowPackedNormal, vUv * 0.85);
    vec4 slushA = texture(uSnowSlushTex, vUv * 0.75);
    vec4 slushN = texture(uSnowSlushNormal, vUv * 0.75);
    vec4 groundA = texture(uGroundTex, vUv * 1.1);
    vec4 groundN = texture(uGroundNormal, vUv * 1.1);

    albedoSample = mix(albedoSample, packedA, packedW);
    normalSample = mix(normalSample, packedN, packedW);
    roughBase = mix(roughBase, 0.58, packedW);
    sssBase = mix(sssBase, 0.22, packedW);
    sheenBase = mix(sheenBase, 0.12, packedW);
    baseAlbedo = mix(baseAlbedo, vec3(0.855, 0.896, 0.948), packedW * 0.65);

    albedoSample = mix(albedoSample, slushA, wetW);
    normalSample = mix(normalSample, slushN, wetW);
    roughBase = mix(roughBase, 0.34, wetW);
    sssBase = mix(sssBase, 0.20, wetW);
    sheenBase = mix(sheenBase, 0.04, wetW);
    baseAlbedo = mix(baseAlbedo, vec3(0.735, 0.796, 0.855), wetW * 0.85);

    // 低温パウダースノーはやや青白くふんわり
    baseAlbedo = mix(baseAlbedo, vec3(0.92, 0.96, 1.0), powderW * 0.55);
    roughBase = mix(roughBase, 0.90, powderW * 0.6);
    sheenBase = mix(sheenBase, 0.34, powderW * 0.6);

    // 雪を掘り尽くした凍土露出
    albedoSample = mix(albedoSample, groundA, bareW);
    normalSample = mix(normalSample, groundN, bareW);
    roughBase = mix(roughBase, 0.92, bareW);
    sssBase = mix(sssBase, 0.0, bareW);
    sheenBase = mix(sheenBase, 0.0, bareW);
    normScale = mix(normScale, 0.52, bareW);
    baseAlbedo = mix(baseAlbedo, vec3(0.28, 0.26, 0.24), bareW);
  }

  vec3 albedo = mix(baseAlbedo, baseAlbedo * albedoSample.rgb, uTexWeight);
  vec3 linAlbedo = pow(max(albedo, vec3(0.001)), vec3(2.2));

  vec3 color;
  if (uUsePbr < 0.5) {
    float ndl = max(dot(geomN, L), 0.0);
    color = albedo * (0.42 + 0.62 * ndl * uSunColor) + uEmissiveColor * uEmissive;
  } else {
    vec3 N = perturbNormalFromSample(geomN, vWorldPos, vUv, normalSample.xyz, normScale);
    vec3 H = normalize(V + L);

    float roughMap = uUseCraftPbr > 0.5 ? mix(0.55, 1.45, normalSample.b) : 1.0;
    float rough = clamp(roughBase * roughMap, 0.05, 1.0);
    float cavity = uUseCraftPbr > 0.5 ? mix(1.0, albedoSample.a, uCavityStrength) : 1.0;
    float metal = clamp(uMetalness, 0.0, 1.0);

    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);
    float NdotH = max(dot(N, H), 0.0);
    float VdotH = max(dot(V, H), 0.0);

    float a = max(rough * rough, 0.002);
    float a2 = a * a;
    float denomD = (NdotH * NdotH * (a2 - 1.0) + 1.0);
    float D = a2 / max(PI * denomD * denomD, 1e-5);

    float k = (rough + 1.0);
    k = (k * k) / 8.0;
    float gv = NdotV / (NdotV * (1.0 - k) + k);
    float gl = NdotL / (NdotL * (1.0 - k) + k);
    float G = gv * gl;

    vec3 F0 = mix(vec3(0.04), linAlbedo, metal);
    vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);

    vec3 spec = ((D * G * F) / max(4.0 * NdotV * NdotL, 0.001)) * mix(1.0, cavity, 0.85);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
    vec3 diff = ((kD * linAlbedo) / PI) * cavity;

    float shadow = sampleShadowPcf(vShadowCoord, NdotL);
    vec3 direct = (diff + spec) * uSunColor * uSunIntensity * NdotL * shadow;

    // 繊維・紙・雪面の Charlie 近似 Sheen BRDF
    if (uUseCraftPbr > 0.5 && sheenBase > 0.005) {
      float sheenNdotV = clamp(1.0 - NdotV, 0.0, 1.0);
      float sheenTerm = pow(sheenNdotV, mix(3.2, 4.8, rough)) * sheenBase * (0.35 + 0.65 * NdotL);
      vec3 sheenCol = pow(max(uSheenTint, vec3(0.001)), vec3(2.2)) * sheenTerm * cavity;
      direct += sheenCol * uSunColor * uSunIntensity * 0.45 * shadow;
    }

    // 雪・氷面の微細結晶スパークル（溶け雪では抑えて濡れ鏡面へ）
    if (sssBase > 0.15 && rough > 0.45 && rough < 0.92 && viewDist < 360.0) {
      float sparkCell = hash21(floor(vWorldPos.xz * 2.5));
      if (sparkCell > 0.984) {
        float glint = pow(NdotH, 84.0) * (1.0 - viewDist / 360.0) * shadow;
        direct += uSunColor * glint * (0.45 + sssBase * 0.9);
      }
    }

    vec3 hemi = mix(pow(uHemiGround, vec3(2.2)), pow(uHemiSky, vec3(2.2)), N.y * 0.5 + 0.5);
    vec3 ambient = hemi * linAlbedo * uHemiIntensity * mix(1.0, cavity, 1.15);
    if (uUseCraftPbr > 0.5 && sheenBase > 0.005) {
      float sheenNdotV = clamp(1.0 - NdotV, 0.0, 1.0);
      ambient += pow(sheenNdotV, 3.6) * sheenBase * hemi * 0.25 * cavity;
    }

    vec3 backL = normalize(L + N * 0.35);
    float sssBack = pow(clamp(dot(V, -backL), 0.0, 1.0), 3.0);
    float wrapNdotL = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
    vec3 sssTerm = uSssTint * linAlbedo * sssBase * (sssBack * 0.75 + wrapNdotL * 0.25) * mix(0.45, 1.0, shadow);

    vec3 lin = direct + ambient + sssTerm + pow(max(uEmissiveColor, vec3(0.001)), vec3(2.2)) * uEmissive;
    color = acesToneMap(lin * 1.02);
    color = pow(color, vec3(1.0 / 2.2));
  }

  if (uUseAp > 0.5 && uIsViewmodel < 0.5) {
    float dNorm = smoothstep(80.0, 920.0, viewDist);
    float fogAmt = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float sat = mix(1.0, 0.28, dNorm);
    color = mix(vec3(luma), color, sat);
    float hazeLuma = dot(uHazeColor, vec3(0.2126, 0.7152, 0.0722));
    color = mix(color, vec3(hazeLuma), dNorm * uContrastCompMax);
    color = mix(color, uHazeColor, clamp(fogAmt, 0.0, 0.92));
  }

  outColor = vec4(color, uAlpha);
}
`;

export const SHADOW_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightViewProj;
uniform mat4 uModel;
void main() {
  gl_Position = uLightViewProj * uModel * vec4(aPos, 1.0);
}
`;

export const SHADOW_FRAG_SRC = `#version 300 es
precision highp float;
void main() {}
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
uniform float uUseCraftSky;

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
  vec3 sunL = normalize(uSunDir);
  float sunDot = max(dot(dir, sunL), 0.0);

  if (dir.y > 0.02) {
    vec2 uv = dir.xz / (dir.y + 0.22) * 1.6;
    float n = skyNoise(uv) * 0.56 + skyNoise(uv * 2.1 + 3.7) * 0.30;
    if (uUseCraftSky > 0.5) {
      n += skyNoise(uv * 4.3 + 9.1) * 0.14;
    }
    float cloud = smoothstep(0.44, 0.84, n) * uCloudAmount * smoothstep(0.02, 0.25, dir.y);
    vec3 cCol = uCloudColor;
    if (uUseCraftSky > 0.5) {
      float cloudShade = mix(0.84, 1.04, smoothstep(0.42, 0.78, n));
      float mieRim = pow(sunDot, 8.0) * 0.22;
      cCol = cCol * cloudShade + uSunColor * mieRim;
    }
    sky = mix(sky, cCol, clamp(cloud * 0.76, 0.0, 0.92));
  }

  sky += uSunColor * pow(sunDot, 36.0) * 0.28;
  sky += uSunColor * smoothstep(0.996, 0.999, sunDot) * 0.65;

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

/** 接地AO／ソフト丸影用の軽量デカールシェーダ */
export const DECAL_VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 2) in vec2 aUv;
uniform mat4 uViewProj;
uniform mat4 uModel;
out vec2 vUv;
void main() {
  vUv = aUv;
  gl_Position = uViewProj * uModel * vec4(aPos, 1.0);
}
`;

export const DECAL_FRAG_SRC = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uAlpha;
out vec4 outColor;
void main() {
  vec2 d = vUv * 2.0 - 1.0;
  float r2 = dot(d, d);
  float a = smoothstep(1.0, 0.15, r2) * uAlpha;
  outColor = vec4(0.09, 0.14, 0.22, a);
}
`;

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
