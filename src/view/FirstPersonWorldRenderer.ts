import { GameUiState, GraphicsFlags } from "../model/types.js";
import { GL_STAGE_PALETTES, GlStagePalette, MaterialSpec } from "./gl/GlMaterials.js";
import {
  composeModelMat4,
  createIdentityMat4,
  lookAtMat4,
  Mat4,
  multiplyMat4,
  perspectiveMat4,
} from "./gl/Mat4.js";
import {
  createGlProgram,
  PBR_FRAG_SRC,
  PBR_VERT_SRC,
  SKY_FRAG_SRC,
  SKY_VERT_SRC,
  VOL_FRAG_SRC,
  VOL_VERT_SRC,
} from "./gl/PbrShaders.js";
import { createProceduralTextureSet, ProceduralTextureSet } from "./gl/ProceduralTextures.js";
import { BasicMeshLibrary, createBasicMeshLibrary, GlMesh } from "./gl/SceneMeshes.js";
import {
  drawCharactersGl,
  drawFirstPersonViewmodelGl,
  drawProjectilesAndFxGl,
} from "./gl/WorldActorsRenderer.js";
import {
  drawCastlesAndWallsGl,
  drawGroundAndSnowCellsGl,
  drawSchoolAndSceneryGl,
  drawStorageBoxesGl,
} from "./gl/WorldEnvironmentRenderer.js";

export interface BenchSnapshot {
  flags: GraphicsFlags;
  stage: string;
  samples: number;
  avgFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  avgRenderCpuMs: number;
  renderer: string;
  ready: boolean;
}

/**
 * WebGL2 一人称 3D ワールドレンダラー（統括クラス）
 * - 外部 npm 依存ゼロ・GLSL ES 3.00 のみで構築
 * - 空気遠視 / PBR / 体積光を URL クエリフラグ（?ap=&pbr=&vol=）で 1 項目ずつ切替可能
 * - ?bench=1 指定時は固定カメラ・直近60フレーム FPS 計測を window.__snowLoaderBench へ公開
 */
export class FirstPersonWorldRenderer {
  public readonly gl: WebGL2RenderingContext | null;
  public readonly flags: GraphicsFlags;
  public readonly benchMode: boolean;
  public readonly viewProj: Mat4 = createIdentityMat4();
  public width = 1280;
  public height = 720;

  private readonly pbrProg: WebGLProgram | null = null;
  private readonly skyProg: WebGLProgram | null = null;
  private readonly volProg: WebGLProgram | null = null;
  private readonly meshes: BasicMeshLibrary | null = null;
  private readonly textures: ProceduralTextureSet | null = null;
  private readonly uPbr: Record<string, WebGLUniformLocation | null> = {};
  private readonly uSky: Record<string, WebGLUniformLocation | null> = {};
  private readonly uVol: Record<string, WebGLUniformLocation | null> = {};

  private readonly tmpProj = createIdentityMat4();
  private readonly tmpView = createIdentityMat4();
  private readonly tmpViewNoTrans = createIdentityMat4();
  private readonly tmpViewProjNoTrans = createIdentityMat4();
  private readonly tmpModel = createIdentityMat4();
  private readonly tmpVmProj = createIdentityMat4();
  private readonly tmpVmModel = createIdentityMat4();
  private readonly tmpCamPos: [number, number, number] = [500, 44, 495];

  private clock = 0;
  private readonly frameSamples: number[] = [];
  private readonly cpuSamples: number[] = [];
  private glRendererLabel = "unknown";

  constructor(private readonly canvas: HTMLCanvasElement, initialFlags?: Partial<GraphicsFlags>) {
    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
    this.benchMode = params.get("bench") === "1";

    // デフォルト採択設定: AP=ON, PBR=ON, VOL=ON（+PBR比 -2.52% で10%予算内かつ視覚効果明瞭のため採択）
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
    this.meshes = createBasicMeshLibrary(gl);
    this.textures = createProceduralTextureSet(gl);

    for (const name of [
      "uViewProj", "uModel", "uUvScale", "uCamPos", "uSunDir", "uSunColor",
      "uSunIntensity", "uHemiSky", "uHemiGround", "uHemiIntensity", "uAlbedo",
      "uRoughness", "uMetalness", "uSss", "uSssTint", "uNormalScale", "uTexWeight",
      "uAlpha", "uEmissive", "uEmissiveColor", "uUseAp", "uUsePbr", "uIsViewmodel",
      "uHazeColor", "uFogDensity", "uContrastCompMax", "uAlbedoTex", "uNormalTex",
    ]) {
      this.uPbr[name] = gl.getUniformLocation(this.pbrProg, name);
    }

    for (const name of [
      "uViewProjNoTrans", "uSkyTop", "uSkyLow", "uCloudColor",
      "uCloudAmount", "uSunDir", "uSunColor", "uUseAp",
    ]) {
      this.uSky[name] = gl.getUniformLocation(this.skyProg, name);
    }

    for (const name of ["uViewProj", "uModel", "uCamPos", "uShaftColor", "uBaseOpacity"]) {
      this.uVol[name] = gl.getUniformLocation(this.volProg, name);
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
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    this.width = cssW;
    this.height = cssH;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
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
    if (!gl || !this.pbrProg || !this.skyProg || !this.volProg || !this.meshes || !this.textures) {
      return;
    }

    const renderStartMs = performance.now();
    this.clock += dt;
    this.resize();

    const pal = GL_STAGE_PALETTES[state.stage.snowKind];
    const isPlaying = state.phase === "PLAYING";

    let camX = state.player.x;
    let camZ = state.player.y;
    let camY = state.player.eyeHeight;
    let yaw = state.player.yaw;
    let pitch = state.player.pitch;

    if (this.benchMode) {
      camX = 500;
      camY = 44;
      camZ = 495;
      yaw = 0;
      pitch = (-3.5 * Math.PI) / 180;
    } else if (!isPlaying && state.phase === "TITLE") {
      camX = 500 + Math.sin(this.clock * 0.22) * 90;
      camY = 48;
      camZ = 485;
      yaw = -Math.sin(this.clock * 0.22) * 0.14;
      pitch = -0.07;
    } else {
      const moving = Math.hypot(state.player.moveForward, state.player.moveRight) > 0.05;
      const bobY = moving ? Math.abs(Math.cos(state.player.bobPhase)) * 1.45 : Math.sin(this.clock * 2.1) * 0.25;
      const shake = state.player.recoilShake;
      camX += shake > 0 ? Math.sin(this.clock * 54) * shake * 1.6 : 0;
      camY += bobY;
      pitch += shake > 0 ? shake * 0.025 : 0;
    }

    this.tmpCamPos[0] = camX;
    this.tmpCamPos[1] = camY;
    this.tmpCamPos[2] = camZ;

    const aspect = this.width / Math.max(1, this.height);
    perspectiveMat4((60 * Math.PI) / 180, aspect, 1.0, 1800.0, this.tmpProj);

    const cosP = Math.cos(pitch);
    const fwdX = Math.sin(yaw) * cosP;
    const fwdY = Math.sin(pitch);
    const fwdZ = -Math.cos(yaw) * cosP;
    lookAtMat4(camX, camY, camZ, camX + fwdX * 100, camY + fwdY * 100, camZ + fwdZ * 100, 0, 1, 0, this.tmpView);
    multiplyMat4(this.tmpProj, this.tmpView, this.viewProj);

    this.tmpViewNoTrans.set(this.tmpView);
    this.tmpViewNoTrans[12] = 0;
    this.tmpViewNoTrans[13] = 0;
    this.tmpViewNoTrans[14] = 0;
    multiplyMat4(this.tmpProj, this.tmpViewNoTrans, this.tmpViewProjNoTrans);

    gl.clearColor(pal.skyLow[0], pal.skyLow[1], pal.skyLow[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.drawSky(pal);

    const boundDrawMesh = this.drawMesh.bind(this);
    gl.useProgram(this.pbrProg);
    this.bindCommonPbrUniforms(pal, false);
    drawGroundAndSnowCellsGl(boundDrawMesh, this.meshes, this.textures, state, pal);
    drawSchoolAndSceneryGl(boundDrawMesh, this.meshes, this.textures, pal);
    drawCastlesAndWallsGl(boundDrawMesh, this.meshes, this.textures, state, pal, this.clock);
    drawStorageBoxesGl(boundDrawMesh, this.meshes, this.textures, state, pal);
    drawCharactersGl(boundDrawMesh, this.meshes, this.textures, state, pal, this.clock);
    drawProjectilesAndFxGl(boundDrawMesh, this.meshes, this.textures, state, pal);

    if (this.flags.volumetricLighting) {
      this.drawVolumetricShafts(pal);
    }

    if (isPlaying || this.benchMode) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.pbrProg);
      this.bindCommonPbrUniforms(pal, true);
      perspectiveMat4((56 * Math.PI) / 180, aspect, 0.05, 5.0, this.tmpVmProj);
      gl.uniformMatrix4fv(this.uPbr.uViewProj, false, this.tmpVmProj);
      drawFirstPersonViewmodelGl(boundDrawMesh, this.meshes, this.textures, state, pal, this.clock);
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
    gl.uniform1f(u.uUsePbr, this.flags.pbr ? 1.0 : 0.0);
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
    isViewmodel = false
  ): void {
    const gl = this.gl!;
    const u = this.uPbr;
    composeModelMat4(tx, ty, tz, rx, ry, rz, sx, sy, sz, isViewmodel ? this.tmpVmModel : this.tmpModel);
    gl.uniformMatrix4fv(u.uModel, false, isViewmodel ? this.tmpVmModel : this.tmpModel);
    gl.uniform1f(u.uUvScale, mat.uvScale ?? 1.0);
    gl.uniform3f(u.uAlbedo, mat.albedo[0], mat.albedo[1], mat.albedo[2]);
    gl.uniform1f(u.uRoughness, mat.roughness);
    gl.uniform1f(u.uMetalness, mat.metalness);
    gl.uniform1f(u.uSss, mat.sss);
    const st = mat.sssTint ?? [0.86, 0.94, 1.0];
    gl.uniform3f(u.uSssTint, st[0], st[1], st[2]);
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
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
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
    gl.bindVertexArray(this.meshes!.skyBox.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.meshes!.skyBox.vertexCount);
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
      stage: stageId,
      samples: n,
      avgFps: avgMs > 0 ? Number((1000 / avgMs).toFixed(2)) : 0,
      avgFrameMs: Number(avgMs.toFixed(2)),
      p95FrameMs: Number(p95.toFixed(2)),
      avgRenderCpuMs: Number(avgCpuMs.toFixed(2)),
      renderer: this.glRendererLabel,
      ready: n >= 30,
    };
    (window as unknown as { __snowLoaderBench?: BenchSnapshot }).__snowLoaderBench = snap;
  }
}
