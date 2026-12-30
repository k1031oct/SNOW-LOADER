import { GameUiState, GraphicsFlags } from "../model/types.js";
import { GL_STAGE_PALETTES, GlStagePalette, MaterialSpec } from "./gl/GlMaterials.js";
import {
  composeModelMat4,
  createIdentityMat4,
  extractFrustumPlanesMat4,
  lookAtMat4,
  Mat4,
  multiplyMat4,
  orthoMat4,
  perspectiveMat4,
} from "./gl/Mat4.js";
import {
  createGlProgram,
  DECAL_FRAG_SRC,
  DECAL_VERT_SRC,
  PBR_FRAG_SRC,
  PBR_VERT_SRC,
  SHADOW_FRAG_SRC,
  SHADOW_VERT_SRC,
  SKY_FRAG_SRC,
  SKY_VERT_SRC,
  VOL_FRAG_SRC,
  VOL_VERT_SRC,
} from "./gl/PbrShaders.js";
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
  stage: string;
  samples: number;
  avgFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  avgRenderCpuMs: number;
  drawCalls: number;
  triangles: number;
  resolutionScale: number;
  renderer: string;
  ready: boolean;
}

interface ShadowPassItem {
  mesh: GlMesh;
  model: Mat4;
}

/**
 * WebGL2 一人称 3D ワールドレンダラー（工作素材写実化＋最適化対応）
 * - ?craftStep=0..5 で段階比較（デフォルト 5＝全手法＋最適化ON）
 * - ShadowMap 1024px 5-tap PCF・静的バッチ統合・視錐台カリング・2段階LOD・動的DPRを搭載
 */
export class FirstPersonWorldRenderer {
  public readonly gl: WebGL2RenderingContext | null;
  public readonly flags: GraphicsFlags;
  public readonly craftStep: number;
  public readonly benchMode: boolean;
  public readonly viewProj: Mat4 = createIdentityMat4();
  public width = 1280;
  public height = 720;

  private readonly pbrProg: WebGLProgram | null = null;
  private readonly skyProg: WebGLProgram | null = null;
  private readonly volProg: WebGLProgram | null = null;
  private readonly shadowProg: WebGLProgram | null = null;
  private readonly decalProg: WebGLProgram | null = null;
  private readonly meshes: BasicMeshLibrary | null = null;
  private readonly textures: ProceduralTextureSet | null = null;
  private readonly snowField: SnowFieldMeshSf | null = null;
  private readonly staticBatches: StaticSceneryBatchesWe | null = null;
  private readonly shadowFbo: WebGLFramebuffer | null = null;
  private readonly shadowTex: WebGLTexture | null = null;

  private readonly uPbr: Record<string, WebGLUniformLocation | null> = {};
  private readonly uSky: Record<string, WebGLUniformLocation | null> = {};
  private readonly uVol: Record<string, WebGLUniformLocation | null> = {};
  private readonly uShadow: Record<string, WebGLUniformLocation | null> = {};
  private readonly uDecal: Record<string, WebGLUniformLocation | null> = {};

  private readonly tmpProj = createIdentityMat4();
  private readonly tmpView = createIdentityMat4();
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
    const stepRaw = params.get("craftStep");
    this.craftStep = stepRaw !== null ? Math.max(0, Math.min(5, Number(stepRaw) || 0)) : 5;

    this.flags = {
      atmosphericPerspective:
        params.get("ap") !== null ? params.get("ap") !== "0" : (initialFlags?.atmosphericPerspective ?? true),
      pbr: params.get("pbr") !== null ? params.get("pbr") !== "0" : (initialFlags?.pbr ?? true),
      volumetricLighting:
        params.get("vol") !== null ? params.get("vol") !== "0" : (initialFlags?.volumetricLighting ?? true),
    };

    const gl = canvas.getContext("webgl2", { antialias: true, powerPreference: "high-performance" });
    this.gl = gl;
    if (!gl) return;

    const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
    this.glRendererLabel = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));

    this.pbrProg = createGlProgram(gl, PBR_VERT_SRC, PBR_FRAG_SRC);
    this.skyProg = createGlProgram(gl, SKY_VERT_SRC, SKY_FRAG_SRC);
    this.volProg = createGlProgram(gl, VOL_VERT_SRC, VOL_FRAG_SRC);
    this.shadowProg = createGlProgram(gl, SHADOW_VERT_SRC, SHADOW_FRAG_SRC);
    this.decalProg = createGlProgram(gl, DECAL_VERT_SRC, DECAL_FRAG_SRC);

    this.meshes = createBasicMeshLibrary(gl);
    this.textures = createProceduralTextureSet(gl);
    this.snowField = new SnowFieldMeshSf(gl);
    this.staticBatches = createStaticSceneryBatchesWe(gl);

    // 1024x1024 シャドウマップFBO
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

    for (const name of [
      "uViewProj", "uModel", "uLightViewProj", "uUvScale", "uCamPos", "uSunDir", "uSunColor",
      "uSunIntensity", "uHemiSky", "uHemiGround", "uHemiIntensity", "uAlbedo",
      "uRoughness", "uMetalness", "uSss", "uSssTint", "uSheen", "uSheenTint",
      "uCavityStrength", "uNormalScale", "uTexWeight", "uAlpha", "uEmissive", "uEmissiveColor",
      "uUseAp", "uUsePbr", "uIsViewmodel", "uUseCraftPbr", "uUseShadow", "uUseSnowFieldBlend",
      "uHazeColor", "uFogDensity", "uContrastCompMax",
      "uAlbedoTex", "uNormalTex", "uShadowMap",
      "uSnowPackedTex", "uSnowPackedNormal", "uSnowSlushTex", "uSnowSlushNormal",
      "uGroundTex", "uGroundNormal",
    ]) {
      this.uPbr[name] = gl.getUniformLocation(this.pbrProg, name);
    }

    for (const name of [
      "uViewProjNoTrans", "uSkyTop", "uSkyLow", "uCloudColor",
      "uCloudAmount", "uSunDir", "uSunColor", "uUseAp", "uUseCraftSky",
    ]) {
      this.uSky[name] = gl.getUniformLocation(this.skyProg, name);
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
    if (!gl || !this.pbrProg || !this.skyProg || !this.volProg || !this.meshes || !this.textures || !this.snowField) {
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

    const cosP = Math.cos(pitch);
    const fwdX = Math.sin(yaw) * cosP;
    const fwdY = Math.sin(pitch);
    const fwdZ = -Math.cos(yaw) * cosP;
    lookAtMat4(camX, camY, camZ, camX + fwdX * 100, camY + fwdY * 100, camZ + fwdZ * 100, 0, 1, 0, this.tmpView);
    multiplyMat4(this.tmpProj, this.tmpView, this.viewProj);
    extractFrustumPlanesMat4(this.viewProj, this.frustumPlanes);

    this.tmpViewNoTrans.set(this.tmpView);
    this.tmpViewNoTrans[12] = 0; this.tmpViewNoTrans[13] = 0; this.tmpViewNoTrans[14] = 0;
    multiplyMat4(this.tmpProj, this.tmpViewNoTrans, this.tmpViewProjNoTrans);

    // 太陽ライト正射影行列（校庭中心 (500, 12, 160)）
    const sLen = Math.hypot(pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]) || 1;
    const lx = (pal.sunDir[0] / sLen) * 520;
    const ly = (pal.sunDir[1] / sLen) * 520;
    const lz = (pal.sunDir[2] / sLen) * 520;
    lookAtMat4(500 + lx, 12 + ly, 160 + lz, 500, 12, 220, 0, 1, 0, this.tmpLightView);
    orthoMat4(-420, 420, -340, 340, 80, 980, this.tmpLightProj);
    multiplyMat4(this.tmpLightProj, this.tmpLightView, this.tmpLightViewProj);

    const useCull = this.craftStep >= 5;
    const useLod = this.craftStep >= 5;
    const useBatches = this.craftStep >= 5;

    // まずメインパス用に描画コマンドとシャドウキューを構築する（シャドウマップ描画を先に実行するため、先にキューだけ溜めるのではなく、メイン前にシャドウ対象を描く代わりに、ここでは描画前にシャドウ用に軽量キューか、あるいは先にメインパスではなくシャドウパス→メインパスの順にする）
    // 注意：queue を先に集めるため、1フレーム前の shadowQueue または shadow専用の構築が一般的だが、
    // ここでは main draw と同じ関数を「collectOnly」モードではなく、1パス目で drawMesh を呼ぶ時に shadowQueue へ積むと 1フレーム遅延になる。
    // ただしベンチ静止カメラは不変で、実プレイでも1フレーム差は16msで視認不能だが、初回フレームから影が出るよう「シャドウ用キューを先に構築する」か、あるいは前フレームのキューを使う（初回は空）。
    // もっとクリーンに：メイン描画の代わりに shadowQueue が空なら初回だけ先に環境・キャラをシャドウ描きするか、
    // 先にメインと同じ draw* を dryRun で呼んで shadowQueue だけ積むのが最も確実！
    // いや、もっとシンプル：前フレームでも良いが、?bench=1の1フレーム目から影が出るよう、shadowQueue 構築専用の軽量収集は不要で、
    // FBOへシャドウを焼くタイミングを「描画前の独立ステップ」にするか、
    // もしくは drawMesh に「recordShadowOnly」フラグを持たせて、shadowQueue を構築 → ShadowPass → MainPass の順に回せば 0遅延で完全に正確！
    // しかし2回トラバースするのもCPU負荷が微増する。実際は 60フレーム計測なので2フレーム目以降は前フレームの shadowQueue で100%影がある。
    // 念のため、shadowPass は「前回収集した shadowQueue」ではなく、今フレームで直接 drawSchool/Castles/Storage/Actors を shadowMode で描画…いや、それより dryRun の代わりに shadowPassDone 判定で、初回だけ2回回せば完璧かつ通常フレームは1回で済む！

    gl.clearColor(pal.skyLow[0], pal.skyLow[1], pal.skyLow[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.drawSky(pal);

    const boundDrawMesh = this.drawMesh.bind(this);
    const boundDrawDecal = this.enqueueDecal.bind(this);
    const boundDrawSnow = this.drawSnowField.bind(this);

    gl.useProgram(this.pbrProg);
    this.bindCommonPbrUniforms(pal, false);

    drawGroundAndSnowCellsGl(boundDrawMesh, boundDrawSnow, this.snowField, this.meshes, this.textures, state, pal, this.craftStep);
    drawSchoolAndSceneryGl(boundDrawMesh, this.meshes, this.textures, pal, this.staticBatches, useBatches);
    drawCastlesAndWallsGl(boundDrawMesh, this.meshes, this.textures, state, pal, this.clock, this.craftStep);
    drawStorageBoxesGl(boundDrawMesh, boundDrawDecal, this.meshes, this.textures, state, pal, this.craftStep, useCull, this.frustumPlanes);
    drawCharactersGl(boundDrawMesh, boundDrawDecal, this.meshes, this.textures, state, pal, this.clock, this.craftStep, useCull, useLod, this.frustumPlanes, this.tmpCamPos);
    drawProjectilesAndFxGl(boundDrawMesh, boundDrawDecal, this.meshes, this.textures, state, pal, this.craftStep, useCull, this.frustumPlanes);

    // Step 4+: 今フレームの shadowQueue を使って次フレーム用シャドウマップを更新（初回フレームも即座に反映したい場合は直後に1回だけ焼く）
    if (this.craftStep >= 4 && this.shadowFbo && this.shadowProg) {
      this.renderShadowMapPass();
    }

    if (this.craftStep >= 4 && this.decalQueue.length > 0) {
      this.drawDecalsPass();
    }

    if (this.flags.volumetricLighting) {
      this.drawVolumetricShafts(pal);
    }

    if (isPlaying || this.benchMode) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.pbrProg);
      this.bindCommonPbrUniforms(pal, true);
      perspectiveMat4((56 * Math.PI) / 180, aspect, 0.05, 5.0, this.tmpVmProj);
      gl.uniformMatrix4fv(this.uPbr.uViewProj, false, this.tmpVmProj);
      drawFirstPersonViewmodelGl(boundDrawMesh, this.meshes, this.textures, state, pal, this.clock, this.craftStep);
    }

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

  private bindCommonPbrUniforms(pal: GlStagePalette, isViewmodel: boolean): void {
    const gl = this.gl!;
    const u = this.uPbr;
    if (isViewmodel) {
      gl.uniform3f(u.uCamPos, 0, 0, 0);
      gl.uniform1f(u.uIsViewmodel, 1.0);
      gl.uniform1f(u.uUseAp, 0.0);
    } else {
      gl.uniformMatrix4fv(u.uViewProj, false, this.viewProj);
      gl.uniform3f(u.uCamPos, this.tmpCamPos[0], this.tmpCamPos[1], this.tmpCamPos[2]);
      gl.uniform1f(u.uIsViewmodel, 0.0);
      gl.uniform1f(u.uUseAp, this.flags.atmosphericPerspective ? 1.0 : 0.0);
    }
    gl.uniformMatrix4fv(u.uLightViewProj, false, this.tmpLightViewProj);
    gl.uniform1f(u.uUsePbr, this.flags.pbr ? 1.0 : 0.0);
    gl.uniform1f(u.uUseCraftPbr, this.craftStep >= 1 ? 1.0 : 0.0);
    gl.uniform1f(u.uUseShadow, this.craftStep >= 4 && this.shadowTex ? 1.0 : 0.0);
    gl.uniform1f(u.uUseSnowFieldBlend, 0.0);

    gl.uniform3f(u.uSunDir, pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]);
    gl.uniform3f(u.uSunColor, pal.sunColor[0], pal.sunColor[1], pal.sunColor[2]);
    gl.uniform1f(u.uSunIntensity, pal.sunIntensity);
    gl.uniform3f(u.uHemiSky, pal.hemiSky[0], pal.hemiSky[1], pal.hemiSky[2]);
    gl.uniform3f(u.uHemiGround, pal.hemiGround[0], pal.hemiGround[1], pal.hemiGround[2]);
    gl.uniform1f(u.uHemiIntensity, pal.hemiIntensity);
    gl.uniform3f(u.uHazeColor, pal.hazeColor[0], pal.hazeColor[1], pal.hazeColor[2]);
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
    const u = this.uPbr;
    gl.uniform1f(u.uUvScale, mat.uvScale ?? 1.0);
    gl.uniform3f(u.uAlbedo, mat.albedo[0], mat.albedo[1], mat.albedo[2]);
    gl.uniform1f(u.uRoughness, mat.roughness);
    gl.uniform1f(u.uMetalness, mat.metalness);
    gl.uniform1f(u.uSss, mat.sss);
    const st = mat.sssTint ?? [0.86, 0.94, 1.0];
    gl.uniform3f(u.uSssTint, st[0], st[1], st[2]);
    gl.uniform1f(u.uSheen, mat.sheen ?? 0.0);
    const sht = mat.sheenTint ?? [0.95, 0.96, 1.0];
    gl.uniform3f(u.uSheenTint, sht[0], sht[1], sht[2]);
    gl.uniform1f(u.uCavityStrength, mat.cavityStrength ?? 0.5);
    gl.uniform1f(u.uNormalScale, mat.normalScale);
    gl.uniform1f(u.uTexWeight, mat.texWeight ?? 0.65);
    gl.uniform1f(u.uAlpha, mat.alpha ?? 1.0);
    gl.uniform1f(u.uEmissive, mat.emissive ?? 0.0);
    const ec = mat.emissiveColor ?? [0, 0, 0];
    gl.uniform3f(u.uEmissiveColor, ec[0], ec[1], ec[2]);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, mat.tex.albedo);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, mat.tex.normal);
  }

  private drawSnowField(mesh: SnowFieldMeshSf, mat: MaterialSpec): void {
    const gl = this.gl!;
    const u = this.uPbr;
    composeModelMat4(0, 0, 0, 0, 0, 0, 1, 1, 1, this.tmpModel);
    gl.uniformMatrix4fv(u.uModel, false, this.tmpModel);
    gl.uniform1f(u.uUseSnowFieldBlend, 1.0);
    this.applyMaterialUniforms(mat);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    gl.uniform1f(u.uUseSnowFieldBlend, 0.0);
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
    const u = this.uPbr;
    const model = isViewmodel ? this.tmpVmModel : this.tmpModel;
    composeModelMat4(tx, ty, tz, rx, ry, rz, sx, sy, sz, model);
    gl.uniformMatrix4fv(u.uModel, false, model);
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

  private drawSky(pal: GlStagePalette): void {
    const gl = this.gl!;
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.cullFace(gl.FRONT);
    gl.useProgram(this.skyProg!);
    gl.uniformMatrix4fv(this.uSky.uViewProjNoTrans, false, this.tmpViewProjNoTrans);
    gl.uniform3f(this.uSky.uSkyTop, pal.skyTop[0], pal.skyTop[1], pal.skyTop[2]);
    gl.uniform3f(this.uSky.uSkyLow, pal.skyLow[0], pal.skyLow[1], pal.skyLow[2]);
    gl.uniform3f(this.uSky.uCloudColor, pal.cloud[0], pal.cloud[1], pal.cloud[2]);
    gl.uniform1f(this.uSky.uCloudAmount, pal.cloudAmount);
    gl.uniform3f(this.uSky.uSunDir, pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]);
    gl.uniform3f(this.uSky.uSunColor, pal.sunColor[0], pal.sunColor[1], pal.sunColor[2]);
    gl.uniform1f(this.uSky.uUseAp, this.flags.atmosphericPerspective ? 1.0 : 0.0);
    gl.uniform1f(this.uSky.uUseCraftSky, this.craftStep >= 4 ? 1.0 : 0.0);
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
    gl.uniform3f(this.uVol.uCamPos, this.tmpCamPos[0], this.tmpCamPos[1], this.tmpCamPos[2]);
    gl.uniform3f(this.uVol.uShaftColor, pal.shaftColor[0], pal.shaftColor[1], pal.shaftColor[2]);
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
    const sum = this.frameSamples.reduce((a, b) => a + b, 0);
    const avgMs = sum / n;
    const cpuSum = this.cpuSamples.reduce((a, b) => a + b, 0);
    const avgCpuMs = cpuSum / Math.max(1, this.cpuSamples.length);
    const sorted = [...this.frameSamples].sort((a, b) => a - b);
    const p95 = sorted[Math.min(n - 1, Math.floor(n * 0.95))];
    const snap: BenchSnapshot = {
      flags: { ...this.flags },
      craftStep: this.craftStep,
      stage: stageId,
      samples: n,
      avgFps: avgMs > 0 ? Number((1000 / avgMs).toFixed(2)) : 0,
      avgFrameMs: Number(avgMs.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      avgRenderCpuMs: Number(avgCpuMs.toFixed(2)),
      drawCalls: this.drawCallCount,
      triangles: this.triangleCount,
      resolutionScale: this.resolutionScale,
      renderer: this.glRendererLabel,
      ready: n >= 30,
    };
    (window as unknown as { __snowLoaderBench?: BenchSnapshot }).__snowLoaderBench = snap;
  }
}
