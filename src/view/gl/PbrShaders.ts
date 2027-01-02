/**
 * WebGL2 GLSL ES 3.00 シェーダー群（03-art-design.md / 04-architecture.md 準拠）
 * - PBR コア計算を単一定義から MRT 2出力版（Pass 1）と Forward 1出力版（Pass 0/3/4）へ展開
 * - 必須基礎(1): 太陽 Key + 北天寒色 Sky Rim（7500K〜8500K）+ 暖色 Point Lights（最大6灯）
 * - 紙/段ボール/雪/布の reflectivity=0.0 厳守、氷/溶け水の reflectivity と roughness を G-Buffer 出力
 */

export const PBR_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aExtra;

uniform mat4 uViewProj;
uniform mat4 uView;
uniform mat4 uModel;
uniform mat4 uLightViewProj;
uniform float uUvScale;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vViewNormal;
out vec2 vUv;
out vec4 vShadowCoord;
out vec4 vExtra;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vec3 wn = mat3(uModel) * aNormal;
  vNormal = wn;
  vViewNormal = mat3(uView) * wn;
  vUv = aUv * uUvScale;
  vShadowCoord = uLightViewProj * wp;
  vExtra = aExtra;
  gl_Position = uViewProj * wp;
}
`;

function buildPbrFragBody(isMrt: boolean): string {
  const outputs = isMrt
    ? `layout(location = 0) out vec4 outColor;\nlayout(location = 1) out vec4 outNormalRough;`
    : `out vec4 outColor;`;

  const finish = isMrt
    ? `
  float outRefl = clamp(reflOut, 0.0, 1.0);
  if (uHdrEncode > 0.5) {
    vec3 enc = linOut / (vec3(1.0) + max(linOut, vec3(0.0)));
    outColor = vec4(clamp(enc, 0.0, 1.0), outRefl);
  } else {
    outColor = vec4(max(linOut, vec3(0.0)), outRefl);
  }
  vec3 encN = normalize(viewNOut) * 0.5 + 0.5;
  outNormalRough = vec4(encN, clamp(roughOut, 0.03, 1.0));`
    : `
  vec3 fwdCol = acesToneMap(linOut * 1.02);
  fwdCol = pow(fwdCol, vec3(1.0 / 2.2));
  if (uUseAp > 0.5 && uIsViewmodel < 0.5) {
    float dNorm = smoothstep(80.0, 920.0, viewDist);
    float fogAmt = 1.0 - exp(-pow(viewDist * uFogDensity, 2.0));
    float luma = dot(fwdCol, vec3(0.2126, 0.7152, 0.0722));
    fwdCol = mix(vec3(luma), fwdCol, mix(1.0, 0.28, dNorm));
    float hazeLuma = dot(uHazeColor, vec3(0.2126, 0.7152, 0.0722));
    fwdCol = mix(fwdCol, vec3(hazeLuma), dNorm * uContrastCompMax);
    fwdCol = mix(fwdCol, uHazeColor, clamp(fogAmt, 0.0, 0.92));
  }
  outColor = vec4(fwdCol, uAlpha);`;

  return `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vViewNormal;
in vec2 vUv;
in vec4 vShadowCoord;
in vec4 vExtra;

uniform mat4 uView;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uSunIntensity;
uniform vec3 uRimDir;
uniform vec3 uRimColor;
uniform float uRimIntensity;
uniform vec3 uHemiSky;
uniform vec3 uHemiGround;
uniform float uHemiIntensity;

uniform int uPointCount;
uniform vec4 uPointPosRadius[6];
uniform vec4 uPointColorInt[6];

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
uniform float uReflectivity;
uniform float uWaterRipple;
uniform float uIceFlag;
uniform float uTime;

uniform float uUseAp;
uniform float uUsePbr;
uniform float uIsViewmodel;
uniform float uUseCraftPbr;
uniform float uUseShadow;
uniform float uUseSnowFieldBlend;
uniform float uUseMultiLight;
uniform float uHdrEncode;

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

${outputs}

const float PI = 3.14159265359;

vec3 acesToneMap(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 perturbNormalPbr(vec3 N, vec3 p, vec2 uv, vec3 mapN, float scale) {
  mapN = mapN * 2.0 - 1.0;
  mapN.xy *= scale;
  vec3 Q1 = dFdx(p);
  vec3 Q2 = dFdy(p);
  vec2 st1 = dFdx(uv);
  vec2 st2 = dFdy(uv);
  vec3 T = Q1 * st2.t - Q2 * st1.t;
  vec3 B = -Q1 * st2.s + Q2 * st1.s;
  T /= max(length(T), 1e-5);
  B /= max(length(B), 1e-5);
  return normalize(T * mapN.x + B * mapN.y + N * max(mapN.z, 0.05));
}

float hash21Pbr(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sampleShadowPcfPbr(vec4 sc, float NdotL) {
  if (uUseShadow < 0.5 || uIsViewmodel > 0.5) return 1.0;
  vec3 proj = sc.xyz / max(sc.w, 0.0001);
  proj = proj * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z > 0.995) return 1.0;
  float bias = max(0.0035 * (1.0 - NdotL), 0.0012);
  float texel = 1.0 / 1024.0;
  float occ = 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(texel, 0.0)).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(-texel, 0.0)).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(0.0, texel)).r) ? 1.0 : 0.0;
  occ += (proj.z - bias > texture(uShadowMap, proj.xy + vec2(0.0, -texel)).r) ? 1.0 : 0.0;
  return 1.0 - (occ * 0.2) * 0.72;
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
  float reflOut = uReflectivity;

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
    roughBase = mix(roughBase, 0.09, wetW);
    sssBase = mix(sssBase, 0.20, wetW);
    sheenBase = mix(sheenBase, 0.0, wetW);
    baseAlbedo = mix(baseAlbedo, vec3(0.70, 0.78, 0.86), wetW * 0.85);
    // 溶け水膜ピクセルのみ SSR 対象にする（乾いた雪は 0.0 維持）
    float wetFilm = smoothstep(0.38, 0.82, wetW) * smoothstep(0.55, 0.15, slushN.b);
    reflOut = max(reflOut, wetFilm * 0.84);

    baseAlbedo = mix(baseAlbedo, vec3(0.92, 0.96, 1.0), powderW * 0.55);
    roughBase = mix(roughBase, 0.90, powderW * 0.6);
    sheenBase = mix(sheenBase, 0.34, powderW * 0.6);

    albedoSample = mix(albedoSample, groundA, bareW);
    normalSample = mix(normalSample, groundN, bareW);
    roughBase = mix(roughBase, 0.92, bareW);
    sssBase = mix(sssBase, 0.0, bareW);
    sheenBase = mix(sheenBase, 0.0, bareW);
    normScale = mix(normScale, 0.52, bareW);
    baseAlbedo = mix(baseAlbedo, vec3(0.28, 0.26, 0.24), bareW);
    reflOut *= (1.0 - bareW);
  }

  vec3 albedo = mix(baseAlbedo, baseAlbedo * albedoSample.rgb, uTexWeight);
  vec3 linAlbedo = pow(max(albedo, vec3(0.001)), vec3(2.2));
  vec3 linOut = vec3(0.0);
  vec3 viewNOut = normalize(vViewNormal);
  float roughOut = roughBase;

  if (uUsePbr < 0.5) {
    float ndl = max(dot(geomN, L), 0.0);
    linOut = linAlbedo * (0.42 + 0.62 * ndl * pow(uSunColor, vec3(2.2))) + pow(max(uEmissiveColor, vec3(0.001)), vec3(2.2)) * uEmissive;
  } else {
    vec3 N = perturbNormalPbr(geomN, vWorldPos, vUv, normalSample.xyz, normScale);
    if (uWaterRipple > 0.01) {
      vec2 wuv1 = vWorldPos.xz * 0.28 + uTime * vec2(0.9, -0.6);
      vec2 wuv2 = vWorldPos.xz * 0.55 + uTime * vec2(-0.7, 1.1);
      float rx = (cos(wuv1.x) * sin(wuv1.y) + cos(wuv2.x + wuv2.y) * 0.6) * 0.04 * uWaterRipple;
      float rz = (sin(wuv1.x) * cos(wuv1.y) - sin(wuv2.x - wuv2.y) * 0.6) * 0.04 * uWaterRipple;
      N = normalize(N + vec3(rx, 0.0, rz));
    }
    viewNOut = normalize(mat3(uView) * N);

    vec3 H = normalize(V + L);
    float roughMap = uUseCraftPbr > 0.5 ? mix(0.55, 1.45, normalSample.b) : 1.0;
    float rough = clamp(roughBase * roughMap, 0.03, 1.0);
    if (uWaterRipple > 0.5) rough = min(rough, 0.08);
    if (uIceFlag > 0.5) rough = clamp(roughBase, 0.06, 0.16);
    roughOut = rough;

    float cavity = uUseCraftPbr > 0.5 ? mix(1.0, albedoSample.a, uCavityStrength) : 1.0;
    float metal = clamp(uMetalness, 0.0, 1.0);

    float NdotL = max(dot(N, L), 0.0);
    float NdotV = max(dot(N, V), 0.001);
    float NdotH = max(dot(N, H), 0.0);
    float VdotH = max(dot(V, H), 0.0);

    float a = max(rough * rough, 0.0016);
    float a2 = a * a;
    float denomD = (NdotH * NdotH * (a2 - 1.0) + 1.0);
    float D = a2 / max(PI * denomD * denomD, 1e-5);
    float k = (rough + 1.0);
    k = (k * k) / 8.0;
    float G = (NdotV / (NdotV * (1.0 - k) + k)) * (NdotL / (NdotL * (1.0 - k) + k));

    vec3 F0 = mix(vec3(0.04), linAlbedo, metal);
    vec3 F = F0 + (1.0 - F0) * pow(clamp(1.0 - VdotH, 0.0, 1.0), 5.0);
    vec3 spec = ((D * G * F) / max(4.0 * NdotV * NdotL, 0.001)) * mix(1.0, cavity, 0.85);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metal);
    vec3 diff = ((kD * linAlbedo) / PI) * cavity;

    float shadow = sampleShadowPcfPbr(vShadowCoord, NdotL);
    vec3 direct = (diff + spec) * uSunColor * uSunIntensity * NdotL * shadow;

    // 暖色 Point Lights（最大6灯：爆薬閃光2800K / 火炎2200K / ランタン2500K）
    if (uUseMultiLight > 0.5 && uIsViewmodel < 0.5) {
      for (int i = 0; i < 6; i++) {
        if (i >= uPointCount) break;
        vec3 pVec = uPointPosRadius[i].xyz - vWorldPos;
        float dist = length(pVec);
        float radius = max(uPointPosRadius[i].w, 1.0);
        if (dist >= radius) continue;
        vec3 pL = pVec / max(dist, 0.001);
        float pNdotL = max(dot(N, pL), 0.0);
        if (pNdotL <= 0.001) continue;
        float ratio = dist / radius;
        float win = clamp(1.0 - ratio * ratio * ratio * ratio, 0.0, 1.0);
        float atten = (win * win) / (1.0 + 0.0018 * dist * dist);
        vec3 pH = normalize(V + pL);
        float pNdotH = max(dot(N, pH), 0.0);
        float pDen = (pNdotH * pNdotH * (a2 - 1.0) + 1.0);
        float pD = a2 / max(PI * pDen * pDen, 1e-5);
        vec3 pColLin = pow(max(uPointColorInt[i].rgb, vec3(0.001)), vec3(2.2));
        vec3 pSpec = (pD * 0.25 * F0) * mix(1.0, 2.0, reflOut);
        vec3 pDiff = (kD * linAlbedo / PI) * cavity;
        direct += (pDiff + pSpec) * pColLin * uPointColorInt[i].w * pNdotL * atten;
      }
    }

    if (uUseCraftPbr > 0.5 && sheenBase > 0.005) {
      float sheenNdotV = clamp(1.0 - NdotV, 0.0, 1.0);
      float sheenTerm = pow(sheenNdotV, mix(3.2, 4.8, rough)) * sheenBase * (0.35 + 0.65 * NdotL);
      direct += pow(max(uSheenTint, vec3(0.001)), vec3(2.2)) * sheenTerm * cavity * uSunColor * uSunIntensity * 0.45 * shadow;
    }

    if (sssBase > 0.15 && rough > 0.45 && rough < 0.92 && viewDist < 360.0) {
      float sparkCell = hash21Pbr(floor(vWorldPos.xz * 2.5));
      if (sparkCell > 0.984) {
        direct += uSunColor * pow(NdotH, 84.0) * (1.0 - viewDist / 360.0) * shadow * (0.45 + sssBase * 0.9);
      }
    }

    vec3 hemi = mix(pow(uHemiGround, vec3(2.2)), pow(uHemiSky, vec3(2.2)), N.y * 0.5 + 0.5);
    vec3 ambient = hemi * linAlbedo * uHemiIntensity * mix(1.0, cavity, 1.15);
    if (uUseCraftPbr > 0.5 && sheenBase > 0.005) {
      ambient += pow(clamp(1.0 - NdotV, 0.0, 1.0), 3.6) * sheenBase * hemi * 0.25 * cavity;
    }

    // 北天寒色 Sky Rim Light（7500K〜8500K・過度な白飛びを抑えて輪郭エッジのみ立たせる）
    vec3 rimTerm = vec3(0.0);
    if (uUseMultiLight > 0.5 && uIsViewmodel < 0.5) {
      vec3 rimL = normalize(uRimDir);
      float rimFres = pow(clamp(1.0 - NdotV, 0.0, 1.0), 3.6);
      float rimWrap = max(dot(N, rimL) * 0.5 + 0.5, 0.0);
      float rimMask = mix(0.28, 0.95, 1.0 - rough) * mix(1.0, 1.25, max(uIceFlag, step(0.5, reflOut)));
      rimTerm = pow(uRimColor, vec3(2.2)) * uRimIntensity * rimFres * rimWrap * rimMask * 0.45;
    }

    vec3 backL = normalize(L + N * 0.35);
    float sssBack = pow(clamp(dot(V, -backL), 0.0, 1.0), 3.0);
    float wrapNdotL = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
    vec3 sssTerm = uSssTint * linAlbedo * sssBase * (sssBack * 0.75 + wrapNdotL * 0.25) * mix(0.45, 1.0, shadow);

    linOut = direct + ambient + rimTerm + sssTerm + pow(max(uEmissiveColor, vec3(0.001)), vec3(2.2)) * uEmissive;
  }
${finish}
}
`;
}

export const PBR_MRT_FRAG_SRC = buildPbrFragBody(true);
export const PBR_FRAG_SRC = buildPbrFragBody(false);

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

function buildSkyFragBody(isMrt: boolean): string {
  const decl = isMrt
    ? `layout(location = 0) out vec4 outColor;\nlayout(location = 1) out vec4 outNormalRough;`
    : `out vec4 outColor;`;
  const write = isMrt
    ? `
  vec3 linSky = pow(max(sky, vec3(0.001)), vec3(2.2));
  if (uHdrEncode > 0.5) linSky = linSky / (vec3(1.0) + linSky);
  outColor = vec4(linSky, 0.0);
  outNormalRough = vec4(0.5, 0.5, 1.0, 1.0);`
    : `
  outColor = vec4(sky, 1.0);`;

  return `#version 300 es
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
uniform float uHdrEncode;

${decl}

float skyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x), mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x), f.y);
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
    if (uUseCraftSky > 0.5) n += skyNoise(uv * 4.3 + 9.1) * 0.14;
    float cloud = smoothstep(0.44, 0.84, n) * uCloudAmount * smoothstep(0.02, 0.25, dir.y);
    vec3 cCol = uCloudColor;
    if (uUseCraftSky > 0.5) {
      cCol = cCol * mix(0.84, 1.04, smoothstep(0.42, 0.78, n)) + uSunColor * pow(sunDot, 8.0) * 0.22;
    }
    sky = mix(sky, cCol, clamp(cloud * 0.76, 0.0, 0.92));
  }

  sky += uSunColor * pow(sunDot, 36.0) * 0.28;
  sky += uSunColor * smoothstep(0.996, 0.999, sunDot) * 0.65;

  if (uUseAp > 0.5) {
    sky = mix(sky, uSkyLow, exp(-abs(dir.y) * 9.0) * 0.52);
  }
${write}
}
`;
}

export const SKY_MRT_FRAG_SRC = buildSkyFragBody(true);
export const SKY_FRAG_SRC = buildSkyFragBody(false);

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
  outColor = vec4(uShaftColor, uBaseOpacity * edgeFade * axialFade * nearFade);
}
`;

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
  float a = smoothstep(1.0, 0.15, dot(d, d)) * uAlpha;
  outColor = vec4(0.09, 0.14, 0.22, a);
}
`;

export function createGlProgram(
  gl: WebGL2RenderingContext,
  vertSrc: string,
  fragSrc: string
): WebGLProgram {
  const vs = compileGlShaderPbr(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileGlShaderPbr(gl, gl.FRAGMENT_SHADER, fragSrc);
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

function compileGlShaderPbr(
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
