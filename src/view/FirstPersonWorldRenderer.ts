import { GameUiState, GraphicsFlags } from "../model/types.js";
import { GbufferPassController } from "./gl/GbufferPassController.js";
import { GL_STAGE_PALETTES, GlStagePalette, MaterialSpec } from "./gl/GlMaterials.js";
import {
  composeModelMat4,
  createIdentityMat4,
  extractFrustumPlanesMat4,
  invertMat4,
  lookAtMat4,
  Mat4,
  multiplyMat4,
  orthoMat4,
  perspectiveMat4,
} from "./gl/Mat4.js";
import { drawActivePayloadsPa } from "./gl/PayloadActorsRenderer.js";
import {
  createGlProgram,
  DECAL_FRAG_SRC,
  DECAL_VERT_SRC,
  PBR_FRAG_SRC,
  PBR_MRT_FRAG_SRC,
  PBR_VERT_SRC,
  SHADOW_FRAG_SRC,
  SHADOW_VERT_SRC,
  SKY_FRAG_SRC,
  SKY_MRT_FRAG_SRC,
  SKY_VERT_SRC,
  VOL_FRAG_SRC,
  VOL_VERT_SRC,
} from "./gl/PbrShaders.js";
import { collectPointLightsPl } from "./gl/PointLightCollector.js";
import { createProceduralTextureSet, ProceduralTextureSet } from "./gl/ProceduralTextures.js";
import { BasicMeshLibrary, createBasicMeshLibrary, GlMesh } from "./gl/SceneMeshes.js";
import { SnowFieldMeshSf } from "./gl/SnowFieldMesh.js";
import {
  drawCharactersGl,
  drawFirstPersonViewmodelGl,
  drawProjectilesAndFxGl,
} from "./gl/WorldActorsRenderer.js";
import {
  createStaticSceneryBatchesWe,
  drawCastlesAndWallsGl,
  drawGroundAndSnowCellsGl,
  drawSchoolAndSceneryGl,
  drawStorageBoxesGl,
  StaticSceneryBatchesWe,
} from "./gl/WorldEnvironmentRenderer.js";

export interface BenchSnapshot {
  flags: GraphicsFlags;
  craftStep: number;
  visualStep: number;
  ssrEnabled: boolean;
  stage: string;
  samples: number;
  avgFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  avgRenderCpuMs: number;
  drawCalls: number;
  triangles: number;
  resolutionScale: number;
  useFloatGbuffer: boolean;
  renderer: string;
  volumetricCheck: Record<string, { opacity: number; count: number }>;
  ready: boolean;
}

interface ShadowPassItem {
  mesh: GlMesh;
  model: Mat4;
}

/**
 * WebGL2 一人称 3D ワールドレンダラー（必須3基礎：光源設計・SS影・氷と溶け水SSR＋過剰要塞＋無法4種）
 * - ?visualStep=0..4 で段階比較（デフォルト 4＝全手法ON）
 * - ?ssr=0|1 で SSR 差分検証（既定 1）
 * - Pass 0 ShadowMap → Pass 1 MRT 1パス → Pass 2 SS_COMPOSITE 1パス → 深度blit → Pass 3 透過/体積光 → Pass 4 Viewmodel
 */
export class FirstPersonWorldRenderer {
  public readonly gl: WebGL2RenderingContext | null;
  public readonly flags: GraphicsFlags;
  public readonly craftStep: number;
  public readonly visualStep: number;
  public readonly ssrEnabled: boolean;
  public readonly benchMode: boolean;
  public readonly viewProj: Mat4 = createIdentityMat4();
  public width = 1280;
  public height = 720;
  public initErrorMessage: string | null = null;

  private readonly pbrMrtProg: WebGLProgram | null = null;
  private readonly pbrFwdProg: WebGLProgram | null = null;
  private readonly skyMrtProg: WebGLProgram | null = null;
  private readonly skyFwdProg: WebGLProgram | null = null;
  private readonly volProg: WebGLProgram | null = null;
  private readonly shadowProg: WebGLProgram | null = null;
  private readonly decalProg: WebGLProgram | null = null;
  private readonly gbuffer: GbufferPassController | null = null;
  private readonly meshes: BasicMeshLibrary | null = null;
  private readonly textures: ProceduralTextureSet | null = null;
  private readonly snowField: SnowFieldMeshSf | null = null;
  private readonly staticBatches: StaticSceneryBatchesWe | null = null;
  private readonly shadowFbo: WebGLFramebuffer | null = null;
  private readonly shadowTex: WebGLTexture | null = null;

  private readonly uPbrMrt: Record<string, WebGLUniformLocation | null> = {};
  private readonly uPbrFwd: Record<string, WebGLUniformLocation | null> = {};
  private readonly uSkyMrt: Record<string, WebGLUniformLocation | null> = {};
  private readonly uSkyFwd: Record<string, WebGLUniformLocation | null> = {};
  private readonly uVol: Record<string, WebGLUniformLocation | null> = {};
  private readonly uShadow: Record<string, WebGLUniformLocation | null> = {};
  private readonly uDecal: Record<string, WebGLUniformLocation | null> = {};
  private activeU: Record<string, WebGLUniformLocation | null> = {};

  private readonly tmpProj = createIdentityMat4();
  private readonly tmpInvProj = createIdentityMat4();
  private readonly tmpView = createIdentityMat4();
  private readonly tmpInvView = createIdentityMat4();
  private readonly tmpViewNoTrans = createIdentityMat4();
  private readonly tmpViewProjNoTrans = createIdentityMat4();
  private readonly tmpModel = createIdentityMat4();
  private readonly tmpVmProj = createIdentityMat4();
  private readonly tmpVmModel = createIdentityMat4();
  private readonly tmpLightView = createIdentityMat4();
  private readonly tmpLightProj = createIdentityMat4();
  private readonly tmpLightViewProj = createIdentityMat4();
  private readonly frustumPlanes = new Float32Array(24);
  private readonly tmpCamPos: [number, number, number] = [500, 44, 495];

  private readonly shadowQueue: ShadowPassItem[] = [];
  private readonly decalQueue: Array<{ x: number; y: number; z: number; sx: number; sz: number; a: number }> = [];

  private clock = 0;
  private renderedFrames = 0;
  private readonly frameSamples: number[] = [];
  private readonly cpuSamples: number[] = [];
  private glRendererLabel = "unknown";
  private resolutionScale = 1.0;
  private drawCallCount = 0;
  private triangleCount = 0;

  constructor(private readonly canvas: HTMLCanvasElement, initialFlags?: Partial<GraphicsFlags>) {
    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
    this.benchMode = params.get("bench") === "1";
    const visRaw = params.get("visualStep");
    this.visualStep = visRaw !== null ? Math.max(0, Math.min(4, Number(visRaw) || 0)) : 4;
    const stepRaw = params.get("craftStep");
    this.craftStep = stepRaw !== null ? Math.max(0, Math.min(5, Number(stepRaw) || 0)) : 5;
    this.ssrEnabled = params.get("ssr") !== "0";

    this.flags = {
      atmosphericPerspective:
        params.get("ap") !== null ? params.get("ap") !== "0" : (initialFlags?.atmosphericPerspective ?? true),
      pbr: params.get("pbr") !== null ? params.get("pbr") !== "0" : (initialFlags?.pbr ?? true),
      volumetricLighting:
        params.get("vol") !== null ? params.get("vol") !== "0" : (initialFlags?.volumetricLighting ?? true),
    };

    const gl = canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" });
    this.gl = gl;
    if (!gl) {
      this.initErrorMessage = "このブラウザまたはGPU環境では WebGL2 が利用できません。";
      return;
    }

    try {
      const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
      this.glRendererLabel = debugExt
        ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));

      this.pbrMrtProg = createGlProgram(gl, PBR_VERT_SRC, PBR_MRT_FRAG_SRC);
      this.pbrFwdProg = createGlProgram(gl, PBR_VERT_SRC, PBR_FRAG_SRC);
      this.skyMrtProg = createGlProgram(gl, SKY_VERT_SRC, SKY_MRT_FRAG_SRC);
      this.skyFwdProg = createGlProgram(gl, SKY_VERT_SRC, SKY_FRAG_SRC);
      this.volProg = createGlProgram(gl, VOL_VERT_SRC, VOL_FRAG_SRC);
      this.shadowProg = createGlProgram(gl, SHADOW_VERT_SRC, SHADOW_FRAG_SRC);
      this.decalProg = createGlProgram(gl, DECAL_VERT_SRC, DECAL_FRAG_SRC);
      this.gbuffer = new GbufferPassController(gl);

      this.meshes = createBasicMeshLibrary(gl);
      this.textures = createProceduralTextureSet(gl);
      this.snowField = new SnowFieldMeshSf(gl);
      this.staticBatches = createStaticSceneryBatchesWe(gl);

      const sTex = gl.createTexture();
      const sFbo = gl.createFramebuffer();
      if (sTex && sFbo) {
        gl.bindTexture(gl.TEXTURE_2D, sTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1024, 1024, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sTex, 0);
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this.shadowTex = sTex;
        this.shadowFbo = sFbo;
      }

      const pbrNames = [
        "uViewProj", "uView", "uModel", "uLightViewProj", "uUvScale", "uCamPos",
        "uSunDir", "uSunColor", "uSunIntensity", "uRimDir", "uRimColor", "uRimIntensity",
        "uHemiSky", "uHemiGround", "uHemiIntensity", "uPointCount", "uPointPosRadius", "uPointColorInt",
        "uAlbedo", "uRoughness", "uMetalness", "uSss", "uSssTint", "uSheen", "uSheenTint",
        "uCavityStrength", "uNormalScale", "uTexWeight", "uAlpha", "uEmissive", "uEmissiveColor",
        "uReflectivity", "uWaterRipple", "uIceFlag", "uTime",
        "uUseAp", "uUsePbr", "uIsViewmodel", "uUseCraftPbr", "uUseShadow", "uUseSnowFieldBlend",
        "uUseMultiLight", "uHdrEncode", "uHazeColor", "uFogDensity", "uContrastCompMax",
        "uAlbedoTex", "uNormalTex", "uShadowMap", "uSnowPackedTex", "uSnowPackedNormal",
        "uSnowSlushTex", "uSnowSlushNormal", "uGroundTex", "uGroundNormal",
      ];
      for (const name of pbrNames) {
        this.uPbrMrt[name] = gl.getUniformLocation(this.pbrMrtProg, name);
        this.uPbrFwd[name] = gl.getUniformLocation(this.pbrFwdProg, name);
      }
      const skyNames = [
        "uViewProjNoTrans", "uSkyTop", "uSkyLow", "uCloudColor",
        "uCloudAmount", "uSunDir", "uSunColor", "uUseAp", "uUseCraftSky", "uHdrEncode",
      ];
      for (const name of skyNames) {
        this.uSkyMrt[name] = gl.getUniformLocation(this.skyMrtProg, name);
        this.uSkyFwd[name] = gl.getUniformLocation(this.skyFwdProg, name);
      }
      for (const name of ["uViewProj", "uModel", "uCamPos", "uShaftColor", "uBaseOpacity"]) {
        this.uVol[name] = gl.getUniformLocation(this.volProg, name);
      }
      for (const name of ["uLightViewProj", "uModel"]) {
        this.uShadow[name] = gl.getUniformLocation(this.shadowProg, name);
      }
      for (const name of ["uViewProj", "uModel", "uAlpha"]) {
        this.uDecal[name] = gl.getUniformLocation(this.decalProg, name);
      }

      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      this.resize();
    } catch (err) {
      this.initErrorMessage = `WebGL2 シェーダー初期化に失敗しました: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || 1280));
    const cssH = Math.max(200, Math.round(rect.height || 720));
    const baseDpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const effDpr = baseDpr * (this.craftStep >= 5 && !this.benchMode ? this.resolutionScale : 1.0);
    this.width = cssW;
    this.height = cssH;
    const targetW = Math.max(320, Math.round(cssW * effDpr));
    const targetH = Math.max(200, Math.round(cssH * effDpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    if (this.gl) {
      this.gl.viewport(0, 0, targetW, targetH);
    }
  }

  public render(state: GameUiState, dt: number, rawFrameMs?: number): void {
    const gl = this.gl;
    if (
      this.initErrorMessage ||
      !gl ||
      !this.pbrMrtProg ||
      !this.pbrFwdProg ||
      !this.skyMrtProg ||
      !this.skyFwdProg ||
      !this.volProg ||
      !this.meshes ||
      !this.textures ||
      !this.snowField
    ) {
      return;
    }

    const renderStartMs = performance.now();
    this.clock += dt;
    this.updateDynamicResolution(state);
    this.resize();

    this.drawCallCount = 0;
    this.triangleCount = 0;
    this.shadowQueue.length = 0;
    this.decalQueue.length = 0;

    const pal = GL_STAGE_PALETTES[state.stage.snowKind];
    const isPlaying = state.phase === "PLAYING";

    let camX = state.player.x;
    let camZ = state.player.y;
    let camY = state.player.eyeHeight;
    let yaw = state.player.yaw;
    let pitch = state.player.pitch;

    if (this.benchMode) {
      camX = 500; camY = 44; camZ = 495; yaw = 0; pitch = (-3.5 * Math.PI) / 180;
    } else if (!isPlaying && state.phase === "TITLE") {
      camX = 500 + Math.sin(this.clock * 0.22) * 90; camY = 48; camZ = 485;
      yaw = -Math.sin(this.clock * 0.22) * 0.14; pitch = -0.07;
    } else {
      const moving = Math.hypot(state.player.moveForward, state.player.moveRight) > 0.05;
      const bobY = moving ? Math.abs(Math.cos(state.player.bobPhase)) * 1.45 : Math.sin(this.clock * 2.1) * 0.25;
      const shake = state.player.recoilShake;
      camX += shake > 0 ? Math.sin(this.clock * 54) * shake * 1.6 : 0;
      camY += bobY;
      pitch += shake > 0 ? shake * 0.025 : 0;
    }

    this.tmpCamPos[0] = camX; this.tmpCamPos[1] = camY; this.tmpCamPos[2] = camZ;

    const aspect = this.width / Math.max(1, this.height);
    perspectiveMat4((60 * Math.PI) / 180, aspect, 1.0, 1800.0, this.tmpProj);
    invertMat4(this.tmpProj, this.tmpInvProj);

    const cosP = Math.cos(pitch);
    const fwdX = Math.sin(yaw) * cosP;
    const fwdY = Math.sin(pitch);
    const fwdZ = -Math.cos(yaw) * cosP;
    lookAtMat4(camX, camY, camZ, camX + fwdX * 100, camY + fwdY * 100, camZ + fwdZ * 100, 0, 1, 0, this.tmpView);
    invertMat4(this.tmpView, this.tmpInvView);
    multiplyMat4(this.tmpProj, this.tmpView, this.viewProj);
    extractFrustumPlanesMat4(this.viewProj, this.frustumPlanes);

    this.tmpViewNoTrans.set(this.tmpView);
    this.tmpViewNoTrans[12] = 0; this.tmpViewNoTrans[13] = 0; this.tmpViewNoTrans[14] = 0;
    multiplyMat4(this.tmpProj, this.tmpViewNoTrans, this.tmpViewProjNoTrans);

    const sLen = Math.hypot(pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]) || 1;
    const snx = pal.sunDir[0] / sLen;
    const sny = pal.sunDir[1] / sLen;
    const snz = pal.sunDir[2] / sLen;
    lookAtMat4(500 + snx * 520, 12 + sny * 520, 160 + snz * 520, 500, 12, 220, 0, 1, 0, this.tmpLightView);
    orthoMat4(-420, 420, -340, 340, 80, 980, this.tmpLightProj);
    multiplyMat4(this.tmpLightProj, this.tmpLightView, this.tmpLightViewProj);

    const sunDirView: [number, number, number] = [
      this.tmpView[0] * snx + this.tmpView[4] * sny + this.tmpView[8] * snz,
      this.tmpView[1] * snx + this.tmpView[5] * sny + this.tmpView[9] * snz,
      this.tmpView[2] * snx + this.tmpView[6] * sny + this.tmpView[10] * snz,
    ];

    const useMrt =
      this.visualStep >= 2 &&
      Boolean(this.gbuffer && this.gbuffer.ensureBuffers(this.canvas.width, this.canvas.height));
    const useCull = this.craftStep >= 5;
    const useLod = this.craftStep >= 5;
    const useBatches = this.craftStep >= 5;
    const useMultiLight = this.visualStep >= 1;
    const useSsShadows = this.visualStep >= 2;
    const useSsr = this.visualStep >= 3 && this.ssrEnabled;

    const boundDrawMesh = this.drawMesh.bind(this);
    const boundDrawDecal = this.enqueueDecal.bind(this);
    const boundDrawSnow = this.drawSnowField.bind(this);
    const pointLights = collectPointLightsPl(state, this.tmpCamPos, this.clock);

    // Pass 1: MRT G-Buffer（visualStep >= 2）または Forward 直接描画
    if (useMrt && this.gbuffer) {
      this.gbuffer.beginGbufferPass(pal.skyLow);
      this.drawSky(pal, true);
      gl.useProgram(this.pbrMrtProg);
      this.activeU = this.uPbrMrt;
      this.bindCommonPbrUniforms(pal, false, useMultiLight, this.gbuffer.getHdrEncodeFlag(), pointLights);
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(pal.skyLow[0], pal.skyLow[1], pal.skyLow[2], 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.drawSky(pal, false);
      gl.useProgram(this.pbrFwdProg);
      this.activeU = this.uPbrFwd;
      this.bindCommonPbrUniforms(pal, false, useMultiLight, 0.0, pointLights);
    }

    drawGroundAndSnowCellsGl(boundDrawMesh, boundDrawSnow, this.snowField, this.meshes, this.textures, state, pal, this.craftStep);
    drawSchoolAndSceneryGl(boundDrawMesh, this.meshes, this.textures, pal, this.staticBatches, useBatches);
    drawCastlesAndWallsGl(boundDrawMesh, this.meshes, this.textures, state, pal, this.clock, this.craftStep, this.visualStep);
    drawStorageBoxesGl(boundDrawMesh, boundDrawDecal, this.meshes, this.textures, state, pal, this.craftStep, useCull, this.frustumPlanes);
    drawCharactersGl(boundDrawMesh, boundDrawDecal, this.meshes, this.textures, state, pal, this.clock, this.craftStep, useCull, useLod, this.frustumPlanes, this.tmpCamPos);
    drawProjectilesAndFxGl(boundDrawMesh, boundDrawDecal, this.meshes, this.textures, state, pal, this.craftStep, useCull, this.frustumPlanes);
    if (this.visualStep >= 4) {
      drawActivePayloadsPa(boundDrawMesh, boundDrawDecal, this.meshes, this.textures, state, pal, this.clock, true);
    }

    // Pass 0: シャドウマップ更新
    if (this.craftStep >= 4 && this.shadowFbo && this.shadowProg) {
      this.renderShadowMapPass();
    }

    // Pass 2: SS_COMPOSITE フルスクリーン合成＋深度 blit
    if (useMrt && this.gbuffer) {
      this.gbuffer.runCompositeAndBlitDepth({
        proj: this.tmpProj,
        invProj: this.tmpInvProj,
        invView: this.tmpInvView,
        sunDirView,
        sunDirWorld: pal.sunDir,
        sunColor: pal.sunColor,
        skyTop: pal.skyTop,
        skyLow: pal.skyLow,
        rimColor: pal.rimColor,
        hazeColor: pal.hazeColor,
        fogDensity: pal.fogDensity,
        contrastCompMax: pal.contrastCompMax,
        useAp: this.flags.atmosphericPerspective,
        useSsShadows,
        useSsr,
      });
      this.drawCallCount++;
      this.triangleCount++;
    }

    // Pass 3: 透過デカール・火炎ドローン二重火炎コーン・体積光
    if (this.craftStep >= 4 && this.decalQueue.length > 0) {
      this.drawDecalsPass();
    }
    if (this.visualStep >= 4) {
      gl.useProgram(this.pbrFwdProg);
      this.activeU = this.uPbrFwd;
      this.bindCommonPbrUniforms(pal, false, useMultiLight, 0.0, pointLights);
      drawActivePayloadsPa(boundDrawMesh, null, this.meshes, this.textures, state, pal, this.clock, false);
    }
    if (this.flags.volumetricLighting) {
      this.drawVolumetricShafts(pal);
    }

    // Pass 4: 一人称手元ビューモデル（Depth Clear 後・SS効果から完全分離）
    if (isPlaying || this.benchMode) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.pbrFwdProg);
      this.activeU = this.uPbrFwd;
      this.bindCommonPbrUniforms(pal, true, false, 0.0, pointLights);
      perspectiveMat4((56 * Math.PI) / 180, aspect, 0.05, 5.0, this.tmpVmProj);
      gl.uniformMatrix4fv(this.activeU.uViewProj, false, this.tmpVmProj);
      drawFirstPersonViewmodelGl(boundDrawMesh, this.meshes, this.textures, state, pal, this.clock, this.craftStep);
    }

    this.renderedFrames += 1;
    // 初回シェーダーコンパイル直後のスパイク(10フレーム)を定常FPSサンプルから除外
    if (this.renderedFrames > 10) {
      const renderCpuMs = performance.now() - renderStartMs;
      const measuredFrameMs = rawFrameMs !== undefined && rawFrameMs > 0.1 ? rawFrameMs : Math.max(dt * 1000, renderCpuMs);
      this.frameSamples.push(measuredFrameMs);
      this.cpuSamples.push(renderCpuMs);
      if (this.frameSamples.length > 60) {
        this.frameSamples.shift();
        this.cpuSamples.shift();
      }
      this.publishBenchSnapshot(state.stage.id);
    }
  }

  private updateDynamicResolution(state: GameUiState): void {
    if (this.craftStep < 5 || this.benchMode || state.phase !== "PLAYING" || this.frameSamples.length < 30) {
      this.resolutionScale = 1.0;
      return;
    }
    const recent = this.frameSamples.slice(-20);
    const avgMs = recent.reduce((a, b) => a + b, 0) / recent.length;
    if (avgMs > 19.5 && this.resolutionScale > 0.76) {
      this.resolutionScale = Math.max(0.75, Number((this.resolutionScale - 0.12).toFixed(2)));
    } else if (avgMs <= 17.0 && this.resolutionScale < 1.0) {
      this.resolutionScale = Math.min(1.0, Number((this.resolutionScale + 0.05).toFixed(2)));
    }
  }

  private renderShadowMapPass(): void {
    const gl = this.gl!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, 1024, 1024);
    gl.drawBuffers([gl.NONE]);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProg!);
    gl.uniformMatrix4fv(this.uShadow.uLightViewProj, false, this.tmpLightViewProj);
    gl.cullFace(gl.BACK);
    for (const item of this.shadowQueue) {
      gl.uniformMatrix4fv(this.uShadow.uModel, false, item.model);
      gl.bindVertexArray(item.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, item.mesh.vertexCount);
      this.drawCallCount++;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.drawBuffers([gl.BACK]);
  }

  private enqueueDecal(x: number, y: number, z: number, sx: number, sz: number, a: number): void {
    this.decalQueue.push({ x, y, z, sx, sz, a });
  }

  private drawDecalsPass(): void {
    const gl = this.gl!;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.useProgram(this.decalProg!);
    gl.uniformMatrix4fv(this.uDecal.uViewProj, false, this.viewProj);
    gl.bindVertexArray(this.meshes!.craft.decalQuad.vao);
    for (const d of this.decalQueue) {
      composeModelMat4(d.x, d.y, d.z, 0, 0, 0, d.sx, 1, d.sz, this.tmpModel);
      gl.uniformMatrix4fv(this.uDecal.uModel, false, this.tmpModel);
      gl.uniform1f(this.uDecal.uAlpha, d.a);
      gl.drawArrays(gl.TRIANGLES, 0, this.meshes!.craft.decalQuad.vertexCount);
      this.drawCallCount++;
      this.triangleCount += 2;
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  private bindCommonPbrUniforms(
    pal: GlStagePalette,
    isViewmodel: boolean,
    useMultiLight: boolean,
    hdrEncode: number,
    lights: { count: number; posRadius: Float32Array; colorInt: Float32Array }
  ): void {
    const gl = this.gl!;
    const u = this.activeU;
    if (isViewmodel) {
      gl.uniform3f(u.uCamPos, 0, 0, 0);
      gl.uniformMatrix4fv(u.uView, false, createIdentityMat4());
      gl.uniform1f(u.uIsViewmodel, 1.0);
      gl.uniform1f(u.uUseAp, 0.0);
    } else {
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniformMatrix4fv(u.uView, false, this.tmpView);
      gl.uniform3f(u.uCamPos, this.tmpCamPos[0], this.tmpCamPos[1], this.tmpCamPos[2]);
      gl.uniform1f(u.uIsViewmodel, 0.0);
      gl.uniform1f(u.uUseAp, this.flags.atmosphericPerspective ? 1.0 : 0.0);
    }
    gl.uniformMatrix4fv(u.uLightViewProj, false, this.tmpLightViewProj);
    gl.uniform1f(u.uUsePbr, this.flags.pbr ? 1.0 : 0.0);
    gl.uniform1f(u.uUseCraftPbr, this.craftStep >= 1 ? 1.0 : 0.0);
    gl.uniform1f(u.uUseShadow, this.craftStep >= 4 && this.shadowTex ? 1.0 : 0.0);
    gl.uniform1f(u.uUseSnowFieldBlend, 0.0);
    gl.uniform1f(u.uUseMultiLight, useMultiLight ? 1.0 : 0.0);
    gl.uniform1f(u.uHdrEncode, hdrEncode);
    gl.uniform1f(u.uTime, this.clock);

    gl.uniform3fv(u.uSunDir, pal.sunDir);
    gl.uniform3fv(u.uSunColor, pal.sunColor);
    gl.uniform1f(u.uSunIntensity, pal.sunIntensity);
    gl.uniform3fv(u.uRimDir, pal.rimDir);
    gl.uniform3fv(u.uRimColor, pal.rimColor);
    gl.uniform1f(u.uRimIntensity, pal.rimIntensity);
    gl.uniform3fv(u.uHemiSky, pal.hemiSky);
    gl.uniform3fv(u.uHemiGround, pal.hemiGround);
    gl.uniform1f(u.uHemiIntensity, pal.hemiIntensity);
    gl.uniform1i(u.uPointCount, lights.count);
    gl.uniform4fv(u.uPointPosRadius, lights.posRadius);
    gl.uniform4fv(u.uPointColorInt, lights.colorInt);
    gl.uniform3fv(u.uHazeColor, pal.hazeColor);
    gl.uniform1f(u.uFogDensity, pal.fogDensity);
    gl.uniform1f(u.uContrastCompMax, pal.contrastCompMax);

    gl.uniform1i(u.uAlbedoTex, 0);
    gl.uniform1i(u.uNormalTex, 1);
    gl.uniform1i(u.uShadowMap, 2);
    gl.uniform1i(u.uSnowPackedTex, 3);
    gl.uniform1i(u.uSnowPackedNormal, 4);
    gl.uniform1i(u.uSnowSlushTex, 5);
    gl.uniform1i(u.uSnowSlushNormal, 6);
    gl.uniform1i(u.uGroundTex, 7);
    gl.uniform1i(u.uGroundNormal, 8);

    if (this.shadowTex) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    }
    const tex = this.textures!;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tex.packedSnow.albedo);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, tex.packedSnow.normal);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, tex.slush.albedo);
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, tex.slush.normal);
    gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, tex.ground.albedo);
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, tex.ground.normal);
  }

  private applyMaterialUniforms(mat: MaterialSpec): void {
    const gl = this.gl!;
    const u = this.activeU;
    gl.uniform1f(u.uUvScale, mat.uvScale ?? 1.0);
    gl.uniform3fv(u.uAlbedo, mat.albedo);
    gl.uniform1f(u.uRoughness, mat.roughness);
    gl.uniform1f(u.uMetalness, mat.metalness);
    gl.uniform1f(u.uSss, mat.sss);
    gl.uniform3fv(u.uSssTint, mat.sssTint ?? [0.86, 0.94, 1.0]);
    gl.uniform1f(u.uSheen, mat.sheen ?? 0.0);
    gl.uniform3fv(u.uSheenTint, mat.sheenTint ?? [0.95, 0.96, 1.0]);
    gl.uniform1f(u.uCavityStrength, mat.cavityStrength ?? 0.5);
    gl.uniform1f(u.uNormalScale, mat.normalScale);
    gl.uniform1f(u.uTexWeight, mat.texWeight ?? 0.65);
    gl.uniform1f(u.uAlpha, mat.alpha ?? 1.0);
    gl.uniform1f(u.uEmissive, mat.emissive ?? 0.0);
    gl.uniform3fv(u.uEmissiveColor, mat.emissiveColor ?? [0, 0, 0]);
    gl.uniform1f(u.uReflectivity, mat.reflectivity ?? 0.0);
    gl.uniform1f(u.uWaterRipple, mat.waterRipple ?? 0.0);
    gl.uniform1f(u.uIceFlag, mat.iceFlag ?? 0.0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mat.tex.albedo);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, mat.tex.normal);
  }

  private drawSnowField(mesh: SnowFieldMeshSf, mat: MaterialSpec): void {
    const gl = this.gl!;
    composeModelMat4(0, 0, 0, 0, 0, 0, 1, 1, 1, this.tmpModel);
    gl.uniformMatrix4fv(this.activeU.uModel, false, this.tmpModel);
    gl.uniform1f(this.activeU.uUseSnowFieldBlend, 1.0);
    this.applyMaterialUniforms(mat);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    gl.uniform1f(this.activeU.uUseSnowFieldBlend, 0.0);
    this.drawCallCount++;
    this.triangleCount += Math.round(mesh.vertexCount / 3);
  }

  private drawMesh(
    mesh: GlMesh,
    tx: number,
    ty: number,
    tz: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: MaterialSpec,
    isViewmodel = false,
    castShadow = false
  ): void {
    const gl = this.gl!;
    const model = isViewmodel ? this.tmpVmModel : this.tmpModel;
    composeModelMat4(tx, ty, tz, rx, ry, rz, sx, sy, sz, model);
    gl.uniformMatrix4fv(this.activeU.uModel, false, model);
    this.applyMaterialUniforms(mat);
    gl.vertexAttrib4f(3, 0, 0, 0, 0);

    const useBlend = (mat.alpha ?? 1.0) < 0.99;
    if (useBlend) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    }
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    if (useBlend) {
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    if (castShadow && !isViewmodel && this.craftStep >= 4) {
      this.shadowQueue.push({ mesh, model: new Float32Array(model) });
    }
    this.drawCallCount++;
    this.triangleCount += Math.round(mesh.vertexCount / 3);
  }

  private drawSky(pal: GlStagePalette, isMrt: boolean): void {
    const gl = this.gl!;
    const prog = isMrt ? this.skyMrtProg! : this.skyFwdProg!;
    const u = isMrt ? this.uSkyMrt : this.uSkyFwd;
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.cullFace(gl.FRONT);
    gl.useProgram(prog);
    gl.uniformMatrix4fv(u.uViewProjNoTrans, false, this.tmpViewProjNoTrans);
    gl.uniform3fv(u.uSkyTop, pal.skyTop);
    gl.uniform3fv(u.uSkyLow, pal.skyLow);
    gl.uniform3fv(u.uCloudColor, pal.cloud);
    gl.uniform1f(u.uCloudAmount, pal.cloudAmount);
    gl.uniform3fv(u.uSunDir, pal.sunDir);
    gl.uniform3fv(u.uSunColor, pal.sunColor);
    gl.uniform1f(u.uUseAp, this.flags.atmosphericPerspective ? 1.0 : 0.0);
    gl.uniform1f(u.uUseCraftSky, this.craftStep >= 4 ? 1.0 : 0.0);
    gl.uniform1f(u.uHdrEncode, isMrt && this.gbuffer ? this.gbuffer.getHdrEncodeFlag() : 0.0);
    gl.bindVertexArray(this.meshes!.skyBox.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.meshes!.skyBox.vertexCount);
    this.drawCallCount++;
    gl.cullFace(gl.BACK);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }

  private drawVolumetricShafts(pal: GlStagePalette): void {
    const gl = this.gl!;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.useProgram(this.volProg!);
    gl.uniformMatrix4fv(this.uVol.uViewProj, false, this.viewProj);
    gl.uniform3fv(this.uVol.uCamPos, this.tmpCamPos);
    gl.uniform3fv(this.uVol.uShaftColor, pal.shaftColor);
    gl.uniform1f(this.uVol.uBaseOpacity, pal.shaftOpacity);

    gl.bindVertexArray(this.meshes!.shaftCone.vao);
    const shafts: Array<[number, number, number, number, number]> = [
      [280, 145, 70, 175, 420],
      [720, 150, 40, 185, 440],
      [500, 160, 130, 160, 380],
    ];
    for (let i = 0; i < pal.shaftCount; i++) {
      const [sx, sy, sz, rad, h] = shafts[i];
      composeModelMat4(sx, sy, sz, -0.22, 0, 0.48, rad, h, rad, this.tmpModel);
      gl.uniformMatrix4fv(this.uVol.uModel, false, this.tmpModel);
      gl.drawArrays(gl.TRIANGLES, 0, this.meshes!.shaftCone.vertexCount);
      this.drawCallCount++;
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  private publishBenchSnapshot(stageId: string): void {
    if (typeof window === "undefined") return;
    const n = this.frameSamples.length;
    if (n === 0) return;
    const avgMs = this.frameSamples.reduce((a, b) => a + b, 0) / n;
    const avgCpuMs = this.cpuSamples.reduce((a, b) => a + b, 0) / Math.max(1, this.cpuSamples.length);
    const sorted = [...this.frameSamples].sort((a, b) => a - b);
    const p95 = sorted[Math.min(n - 1, Math.floor(n * 0.95))];
    const snap: BenchSnapshot = {
      flags: { ...this.flags },
      craftStep: this.craftStep,
      visualStep: this.visualStep,
      ssrEnabled: this.ssrEnabled,
      stage: stageId,
      samples: n,
      avgFps: avgMs > 0 ? Number((1000 / avgMs).toFixed(2)) : 0,
      avgFrameMs: Number(avgMs.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      avgRenderCpuMs: Number(avgCpuMs.toFixed(2)),
      drawCalls: this.drawCallCount,
      triangles: this.triangleCount,
      resolutionScale: this.resolutionScale,
      useFloatGbuffer: this.gbuffer ? this.gbuffer.useFloat : false,
      renderer: this.glRendererLabel,
      volumetricCheck: {
        WET: { opacity: GL_STAGE_PALETTES.WET.shaftOpacity, count: GL_STAGE_PALETTES.WET.shaftCount },
        STANDARD: { opacity: GL_STAGE_PALETTES.STANDARD.shaftOpacity, count: GL_STAGE_PALETTES.STANDARD.shaftCount },
        POWDER: { opacity: GL_STAGE_PALETTES.POWDER.shaftOpacity, count: GL_STAGE_PALETTES.POWDER.shaftCount },
      },
      ready: n >= 30,
    };
    (window as unknown as { __snowLoaderBench?: BenchSnapshot }).__snowLoaderBench = snap;
  }
}
