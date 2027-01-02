/**
 * SS_COMPOSITE ポストプロセスシェーダー（03-art-design.md §2.3〜2.4 準拠）
 * - [A] 8-tap 半球 SSAO（半径14.0・バイアス0.45・遠距離減衰420..900・最大暗化0.38）
 * - [B] 12-step 太陽方向 Screen-Space Contact Shadows（最大長18.0・バイアス0.22・厚み4.8・最大暗化0.46）
 * - [C] 20-step SSR + 4-step 二分探索 + Fresnel Schlick（reflectivity <= 0.02 早期スキップ）
 * - [D] 空気遠視 → [E] ACES Filmic トーンマップ ＋ ガンマ 1/2.2
 */

export const SS_COMPOSITE_VERT_SRC_PP = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const SS_COMPOSITE_FRAG_SRC_PP = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uColorRefl;
uniform sampler2D uNormalRough;
uniform sampler2D uDepthTex;

uniform mat4 uProj;
uniform mat4 uInvProj;
uniform mat4 uInvView;
uniform vec3 uSunDirView;
uniform vec3 uSunDirWorld;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
uniform vec3 uRimColor;
uniform vec3 uHazeColor;
uniform float uFogDensity;
uniform float uContrastCompMax;
uniform float uUseAp;
uniform float uUseSsShadows;
uniform float uUseSsr;
uniform float uHdrEncode;

out vec4 outColor;

vec3 decodeHdrPp(vec3 c) {
  if (uHdrEncode > 0.5) {
    return c / max(vec3(1.0) - c, vec3(0.001));
  }
  return max(c, vec3(0.0));
}

float ignPp(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

vec3 restoreViewPosPp(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uInvProj * clip;
  return vp.xyz / max(vp.w, 1e-5);
}

vec2 projectToUvPp(vec3 viewPos, out float outDepth) {
  vec4 clip = uProj * vec4(viewPos, 1.0);
  vec3 ndc = clip.xyz / max(clip.w, 1e-5);
  outDepth = ndc.z * 0.5 + 0.5;
  return ndc.xy * 0.5 + 0.5;
}

vec3 acesToneMapPp(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 sampleSkyFallbackPp(vec3 viewR) {
  vec3 worldR = normalize(mat3(uInvView) * viewR);
  float h = clamp(worldR.y * 1.15 + 0.08, 0.0, 1.0);
  vec3 sky = mix(uSkyLow * 0.85, uSkyTop * 0.72, pow(h, 0.55));
  float sunDot = max(dot(worldR, normalize(uSunDirWorld)), 0.0);
  sky += uSunColor * pow(sunDot, 24.0) * 0.75;
  sky += uRimColor * smoothstep(-0.2, 0.6, -worldR.z) * 0.22;
  return pow(max(sky, vec3(0.001)), vec3(2.2));
}

float computeSsaoPp(vec3 vPos, vec3 vN, float viewDist) {
  float fade = 1.0 - smoothstep(420.0, 900.0, viewDist);
  if (fade <= 0.01) return 1.0;

  vec3 up = abs(vN.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 t = normalize(cross(up, vN));
  vec3 b = cross(vN, t);
  float ang = ignPp(gl_FragCoord.xy) * 6.2831853;
  float ca = cos(ang);
  float sa = sin(ang);
  vec3 rt = t * ca + b * sa;
  vec3 rb = -t * sa + b * ca;

  const vec3 kSamples[8] = vec3[8](
    vec3( 0.22,  0.14, 0.28),
    vec3(-0.34,  0.18, 0.36),
    vec3( 0.12, -0.42, 0.32),
    vec3(-0.24, -0.35, 0.48),
    vec3( 0.62,  0.22, 0.25),
    vec3(-0.56,  0.34, 0.42),
    vec3( 0.36, -0.64, 0.30),
    vec3(-0.18,  0.72, 0.52)
  );

  float radius = 14.0;
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 ks = kSamples[i];
    vec3 sPos = vPos + (rt * ks.x + rb * ks.y + vN * ks.z) * radius;
    float projD;
    vec2 suv = projectToUvPp(sPos, projD);
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
    float rawD = texture(uDepthTex, suv).r;
    if (rawD >= 0.9999) continue;
    vec3 sceneV = restoreViewPosPp(suv, rawD);
    float rangeCheck = smoothstep(0.0, 1.0, radius / max(abs(vPos.z - sceneV.z), 0.001));
    if (sceneV.z >= sPos.z + 0.45) {
      occ += rangeCheck;
    }
  }
  return clamp(1.0 - (occ / 8.0) * fade, 0.0, 1.0);
}

float computeContactShadowPp(vec3 vPos, float viewDist) {
  float fade = 1.0 - smoothstep(260.0, 580.0, viewDist);
  if (fade <= 0.01) return 1.0;

  vec3 rayDir = normalize(uSunDirView);
  float stepLen = 1.5;
  float jitter = 0.5 + 0.5 * ignPp(gl_FragCoord.xy + 11.7);
  vec3 cur = vPos + rayDir * (stepLen * jitter);

  for (int i = 0; i < 12; i++) {
    float projD;
    vec2 suv = projectToUvPp(cur, projD);
    if (suv.x < 0.01 || suv.x > 0.99 || suv.y < 0.01 || suv.y > 0.99) break;
    float rawD = texture(uDepthTex, suv).r;
    if (rawD < 0.9999) {
      vec3 sceneV = restoreViewPosPp(suv, rawD);
      float diff = sceneV.z - cur.z;
      if (diff > 0.22 && diff < 4.8) {
        float distFade = 1.0 - float(i) / 12.0;
        return 1.0 - distFade * fade;
      }
    }
    cur += rayDir * stepLen;
  }
  return 1.0;
}

vec3 computeSsrPp(vec3 vPos, vec3 vN, float rough, float refl, vec3 baseLin) {
  vec3 V = normalize(-vPos);
  vec3 R = normalize(reflect(-V, vN));
  vec3 fallbackCol = sampleSkyFallbackPp(R);

  // カメラ背後へ向く反射レイはスカイグラデーション反射へフォールバック
  if (R.z > 0.85) {
    float f0 = mix(0.04, 0.14, smoothstep(0.55, 0.82, refl));
    float fres = f0 + (1.0 - f0) * pow(clamp(1.0 - max(dot(vN, V), 0.0), 0.0, 1.0), 5.0);
    return mix(baseLin, fallbackCol, clamp(max(fres * refl, refl * 0.42), 0.0, 0.92));
  }

  // 20-step ビュー空間線形レイマーチ
  float stepLen = 4.0;
  vec3 prevPos = vPos + vN * 0.45;
  vec3 rayPos = prevPos + R * stepLen;
  bool hit = false;
  vec2 hitUv = vec2(0.0);

  for (int i = 0; i < 20; i++) {
    float projD;
    vec2 suv = projectToUvPp(rayPos, projD);
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0 || rayPos.z > -0.5) break;
    float rawD = texture(uDepthTex, suv).r;
    if (rawD < 0.9999) {
      vec3 sceneV = restoreViewPosPp(suv, rawD);
      float delta = rayPos.z - sceneV.z;
      float thickness = 12.0 + stepLen * 0.8;
      if (delta <= -0.2 && delta >= -thickness) {
        hit = true;
        hitUv = suv;
        break;
      }
    }
    prevPos = rayPos;
    stepLen *= 1.12;
    rayPos += R * stepLen;
  }

  vec3 reflCol = fallbackCol;
  if (hit) {
    // 4-step 二分探索で段差・バンディングを除去
    vec3 lo = prevPos;
    vec3 hi = rayPos;
    for (int b = 0; b < 4; b++) {
      vec3 mid = (lo + hi) * 0.5;
      float projD;
      vec2 muv = projectToUvPp(mid, projD);
      if (muv.x >= 0.0 && muv.x <= 1.0 && muv.y >= 0.0 && muv.y <= 1.0) {
        float rawD = texture(uDepthTex, muv).r;
        vec3 sceneV = restoreViewPosPp(muv, rawD);
        if (mid.z - sceneV.z <= -0.2) {
          hi = mid;
          hitUv = muv;
        } else {
          lo = mid;
        }
      } else {
        hi = mid;
      }
    }

    vec3 sampled;
    if (rough <= 0.06) {
      sampled = decodeHdrPp(texture(uColorRefl, hitUv).rgb);
    } else {
      float off = rough * 0.012;
      sampled = (
        decodeHdrPp(texture(uColorRefl, hitUv).rgb) +
        decodeHdrPp(texture(uColorRefl, clamp(hitUv + vec2(off, 0.0), 0.002, 0.998)).rgb) +
        decodeHdrPp(texture(uColorRefl, clamp(hitUv - vec2(off, off * 0.7), 0.002, 0.998)).rgb)
      ) / 3.0;
    }

    float edgeFade =
      smoothstep(0.0, 0.08, hitUv.x) *
      smoothstep(1.0, 0.92, hitUv.x) *
      smoothstep(0.0, 0.08, hitUv.y) *
      smoothstep(1.0, 0.92, hitUv.y);
    reflCol = mix(fallbackCol, sampled, edgeFade);
  }

  float f0 = mix(0.04, 0.14, smoothstep(0.55, 0.82, refl));
  float fresnel = f0 + (1.0 - f0) * pow(clamp(1.0 - max(dot(vN, V), 0.0), 0.0, 1.0), 5.0);
  // 正面視の溶け水/氷でもフラットマットに見えないよう最低限の反射寄与を確保
  float baseMirror = refl * (1.0 - rough * 1.8) * 0.55;
  float weight = clamp(max(fresnel * refl * (1.0 - rough * 1.4), baseMirror), 0.0, 0.94);
  return mix(baseLin, reflCol, weight);
}

void main() {
  vec4 colRefl = texture(uColorRefl, vUv);
  float rawDepth = texture(uDepthTex, vUv).r;
  vec3 baseLin = decodeHdrPp(colRefl.rgb);

  // 空ピクセル
  if (rawDepth >= 0.9999) {
    vec3 skyOut = pow(clamp(baseLin, 0.0, 1.0), vec3(1.0 / 2.2));
    outColor = vec4(skyOut, 1.0);
    return;
  }

  vec4 nr = texture(uNormalRough, vUv);
  vec3 vN = normalize(nr.rgb * 2.0 - 1.0);
  float rough = clamp(nr.a, 0.03, 1.0);
  float refl = colRefl.a;
  vec3 vPos = restoreViewPosPp(vUv, rawDepth);
  float viewDist = length(vPos);

  // [A][B] スクリーンスペースの影（SSAO + Contact Shadows）
  if (uUseSsShadows > 0.5) {
    float ao = computeSsaoPp(vPos, vN, viewDist);
    float cs = computeContactShadowPp(vPos, viewDist);
    float aoFactor = mix(1.0, ao, 0.38);
    float csFactor = mix(1.0, cs, 0.46);
    float shade = max(aoFactor * csFactor, 0.45);
    vec3 coolTint = mix(vec3(0.74, 0.84, 0.98), vec3(1.0), shade);
    baseLin *= mix(vec3(shade), coolTint, 0.35);
  }

  // [C] スクリーンスペース反射（reflectivity <= 0.02 は完全早期スキップ）
  if (uUseSsr > 0.5 && refl > 0.02) {
    baseLin = computeSsrPp(vPos, vN, rough, refl, baseLin);
  }

  // [E] ACES Filmic トーンマップ ＋ ガンマ 1/2.2
  vec3 color = acesToneMapPp(baseLin * 1.02);
  color = pow(color, vec3(1.0 / 2.2));

  // [D] 空気遠視（反射後カラーに距離霞・彩度低下・対比圧縮。要塞 z=56..318 が霞み過ぎないよう立ち上がりを調整）
  if (uUseAp > 0.5) {
    float dNorm = smoothstep(260.0, 1180.0, viewDist);
    float fogAmt = 1.0 - exp(-pow(max(0.0, viewDist - 120.0) * uFogDensity, 2.0));
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(luma), color, mix(1.0, 0.34, dNorm));
    float hazeLuma = dot(uHazeColor, vec3(0.2126, 0.7152, 0.0722));
    color = mix(color, vec3(hazeLuma), dNorm * uContrastCompMax * 0.72);
    color = mix(color, uHazeColor, clamp(fogAmt, 0.0, 0.86));
  }

  outColor = vec4(color, 1.0);
}
`;
