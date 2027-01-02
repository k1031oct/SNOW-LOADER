import { createGlProgram } from "./PbrShaders.js";
import { SS_COMPOSITE_FRAG_SRC_PP, SS_COMPOSITE_VERT_SRC_PP } from "./PostProcessShaders.js";

/**
 * WebGL2 MRT G-Buffer（COLOR0: 色+reflectivity / COLOR1: ビュー空間法線+roughness / DEPTH24）
 * および SS_COMPOSITE フルスクリーン合成パスを管理するコントローラー
 * - EXT_color_buffer_float 対応時は RGBA16F、非対応時は RGBA8 (Reinhard 圧縮復号) へ自動切替
 * - drawBuffers 切替・深度 blitFramebuffer・リサイズ時テクスチャ再確保を一元化
 */
export class GbufferPassController {
  public readonly available: boolean;
  public readonly useFloat: boolean;
  private readonly compositeProg: WebGLProgram | null = null;
  private readonly emptyVao: WebGLVertexArrayObject | null = null;
  private readonly uComp: Record<string, WebGLUniformLocation | null> = {};

  private fbo: WebGLFramebuffer | null = null;
  private colorTex: WebGLTexture | null = null;
  private normalRoughTex: WebGLTexture | null = null;
  private depthTex: WebGLTexture | null = null;
  private bufW = 0;
  private bufH = 0;
  private failed = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    const floatExt = gl.getExtension("EXT_color_buffer_float");
    this.useFloat = Boolean(floatExt);
    try {
      this.compositeProg = createGlProgram(gl, SS_COMPOSITE_VERT_SRC_PP, SS_COMPOSITE_FRAG_SRC_PP);
      this.emptyVao = gl.createVertexArray();
      for (const name of [
        "uColorRefl", "uNormalRough", "uDepthTex", "uProj", "uInvProj", "uInvView",
        "uSunDirView", "uSunDirWorld", "uSunColor", "uSkyTop", "uSkyLow", "uRimColor",
        "uHazeColor", "uFogDensity", "uContrastCompMax", "uUseAp",
        "uUseSsShadows", "uUseSsr", "uHdrEncode",
      ]) {
        this.uComp[name] = gl.getUniformLocation(this.compositeProg, name);
      }
      this.available = Boolean(this.compositeProg && this.emptyVao);
    } catch {
      this.available = false;
      this.failed = true;
    }
  }

  public isUsable(): boolean {
    return this.available && !this.failed;
  }

  public getHdrEncodeFlag(): number {
    return this.useFloat ? 0.0 : 1.0;
  }

  public ensureBuffers(width: number, height: number): boolean {
    if (!this.isUsable()) return false;
    if (this.fbo && this.bufW === width && this.bufH === height) return true;

    this.disposeBuffersGb();
    const gl = this.gl;
    const fbo = gl.createFramebuffer();
    if (!fbo) {
      this.failed = true;
      return false;
    }

    const intFmt = this.useFloat ? gl.RGBA16F : gl.RGBA8;
    const type = this.useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    this.colorTex = this.createColorTexGb(width, height, intFmt, type);
    this.normalRoughTex = this.createColorTexGb(width, height, intFmt, type);
    this.depthTex = this.createDepthTexGb(width, height);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.normalRoughTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      this.disposeBuffersGb();
      gl.deleteFramebuffer(fbo);
      this.failed = true;
      return false;
    }

    this.fbo = fbo;
    this.bufW = width;
    this.bufH = height;
    return true;
  }

  /** Pass 1 開始: MRT 2出力へバインドしカラー/法線/深度をクリア */
  public beginGbufferPass(skyLow: [number, number, number]): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.bufW, this.bufH);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearBufferfv(gl.COLOR, 0, [skyLow[0], skyLow[1], skyLow[2], 0.0]);
    gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.5, 1.0, 1.0]);
    gl.clear(gl.DEPTH_BUFFER_BIT);
  }

  /** Pass 2 合成 & Pass 3 用の深度転送 */
  public runCompositeAndBlitDepth(params: {
    proj: Float32Array;
    invProj: Float32Array;
    invView: Float32Array;
    sunDirView: [number, number, number];
    sunDirWorld: [number, number, number];
    sunColor: [number, number, number];
    skyTop: [number, number, number];
    skyLow: [number, number, number];
    rimColor: [number, number, number];
    hazeColor: [number, number, number];
    fogDensity: number;
    contrastCompMax: number;
    useAp: boolean;
    useSsShadows: boolean;
    useSsr: boolean;
  }): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.bufW, this.bufH);
    gl.drawBuffers([gl.BACK]);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);

    gl.useProgram(this.compositeProg!);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.normalRoughTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);

    const u = this.uComp;
    gl.uniform1i(u.uColorRefl, 0);
    gl.uniform1i(u.uNormalRough, 1);
    gl.uniform1i(u.uDepthTex, 2);
    gl.uniformMatrix4fv(u.uProj, false, params.proj);
    gl.uniformMatrix4fv(u.uInvProj, false, params.invProj);
    gl.uniformMatrix4fv(u.uInvView, false, params.invView);
    gl.uniform3fv(u.uSunDirView, params.sunDirView);
    gl.uniform3fv(u.uSunDirWorld, params.sunDirWorld);
    gl.uniform3fv(u.uSunColor, params.sunColor);
    gl.uniform3fv(u.uSkyTop, params.skyTop);
    gl.uniform3fv(u.uSkyLow, params.skyLow);
    gl.uniform3fv(u.uRimColor, params.rimColor);
    gl.uniform3fv(u.uHazeColor, params.hazeColor);
    gl.uniform1f(u.uFogDensity, params.fogDensity);
    gl.uniform1f(u.uContrastCompMax, params.contrastCompMax);
    gl.uniform1f(u.uUseAp, params.useAp ? 1.0 : 0.0);
    gl.uniform1f(u.uUseSsShadows, params.useSsShadows ? 1.0 : 0.0);
    gl.uniform1f(u.uUseSsr, params.useSsr ? 1.0 : 0.0);
    gl.uniform1f(u.uHdrEncode, this.getHdrEncodeFlag());

    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    // 深度バッファをデフォルト FBO へ等倍転送（Pass 3 透過物を壁で正しく遮蔽）
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(
      0, 0, this.bufW, this.bufH,
      0, 0, this.bufW, this.bufH,
      gl.DEPTH_BUFFER_BIT,
      gl.NEAREST
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
  }

  private createColorTexGb(w: number, h: number, intFmt: number, type: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture();
    if (!t) throw new Error("GBuffer color texture 作成失敗");
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, intFmt, w, h, 0, gl.RGBA, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private createDepthTexGb(w: number, h: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture();
    if (!t) throw new Error("GBuffer depth texture 作成失敗");
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private disposeBuffersGb(): void {
    const gl = this.gl;
    if (this.colorTex) gl.deleteTexture(this.colorTex);
    if (this.normalRoughTex) gl.deleteTexture(this.normalRoughTex);
    if (this.depthTex) gl.deleteTexture(this.depthTex);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.colorTex = null;
    this.normalRoughTex = null;
    this.depthTex = null;
    this.fbo = null;
  }
}
