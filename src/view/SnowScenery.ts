import { GRID_COLS, GRID_ROWS, WORK_AREA_BOUNDS } from "../model/SpacePacketEngine.js";
import { SnowballPhase, SnowQualityKind, SpacePacketGrid } from "../model/types.js";

/**
 * 写実描画用の素材生成（画像ファイル不使用・すべて Canvas 上で焼き込み）
 * - 前線の空・校舎・雪原はステージの雪質ごとに1枚だけ焼き込み、毎フレームは drawImage 1回
 * - 作業エリアの雪は積雪量・気温の変化があったときだけ低頻度で合成し直す
 * View 専用。物理・勝敗には一切関与しない。
 */

export const FRONT_HEIGHT = 348;
const WORK_TOP = 348;
const WORK_HEIGHT = 292;
const SCENE_WIDTH = 1000;
const HORIZON_Y = 70;
const MASK_STEP = 2;

interface ScenePalette {
  skyTop: [number, number, number];
  skyLow: [number, number, number];
  cloud: [number, number, number];
  cloudAmount: number;
  lit: [number, number, number];
  shade: [number, number, number];
  wall: string;
  wallShade: string;
  treeColor: string;
}

const SCENE_PALETTES: Record<SnowQualityKind, ScenePalette> = {
  STANDARD: {
    skyTop: [112, 134, 160],
    skyLow: [206, 216, 226],
    cloud: [226, 231, 237],
    cloudAmount: 0.75,
    lit: [250, 251, 253],
    shade: [150, 171, 203],
    wall: "#b3aca0",
    wallShade: "#857f78",
    treeColor: "#4a423d",
  },
  POWDER: {
    skyTop: [58, 76, 104],
    skyLow: [140, 158, 182],
    cloud: [128, 145, 170],
    cloudAmount: 0.85,
    lit: [226, 236, 250],
    shade: [112, 140, 184],
    wall: "#7f848c",
    wallShade: "#565c68",
    treeColor: "#353740",
  },
  WET: {
    skyTop: [84, 146, 204],
    skyLow: [206, 228, 242],
    cloud: [250, 251, 252],
    cloudAmount: 0.6,
    lit: [255, 252, 245],
    shade: [156, 178, 206],
    wall: "#cdc3b1",
    wallShade: "#978d80",
    treeColor: "#544840",
  },
};

/** 雪玉の相を示す色（HUD と共通） */
export function phaseTint(phase: SnowballPhase): string {
  switch (phase) {
    case "CRUMBLE":
      return "#94a3b8";
    case "LIGHT":
      return "#38bdf8";
    case "OPTIMAL":
      return "#10b981";
    case "HEAVY":
      return "#f59e0b";
    case "ICE":
      return "#ef4444";
  }
}

export function makeLayer(
  w: number,
  h: number
): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  const g = canvas.getContext("2d");
  if (!g) throw new Error("オフスクリーン Canvas の取得に失敗しました。");
  return { canvas, g };
}

export function sceneRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NOISE_LATTICE = (() => {
  const rnd = sceneRandom(0x51f0);
  const table = new Float32Array(65536);
  for (let i = 0; i < table.length; i++) table[i] = rnd();
  return table;
})();

/** 格子補間ノイズ（period を渡すと横方向に継ぎ目なく繰り返す） */
function latticeNoise(x: number, y: number, period = 256): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = (yi & 255) << 8;
  const y1 = ((yi + 1) & 255) << 8;
  const a = NOISE_LATTICE[y0 + x0];
  const b = NOISE_LATTICE[y0 + x1];
  const c = NOISE_LATTICE[y1 + x0];
  const d = NOISE_LATTICE[y1 + x1];
  return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v;
}

function fractalNoise(x: number, y: number, octaves: number, period = 256): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = period;
  for (let i = 0; i < octaves; i++) {
    sum += latticeNoise(x, y + i * 37.3, p) * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
    p = Math.min(256, p * 2);
  }
  return sum / norm;
}

function clamp01s(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export class SnowScenery {
  private readonly fronts = new Map<SnowQualityKind, HTMLCanvasElement>();
  private readonly balls = new Map<string, HTMLCanvasElement>();
  private readonly walls: HTMLCanvasElement[] = [];

  private readonly groundTex: HTMLCanvasElement;
  private readonly snowTex: HTMLCanvasElement;
  private readonly coverNoise: Float32Array;
  private readonly maskW = SCENE_WIDTH / MASK_STEP;
  private readonly maskH = WORK_HEIGHT / MASK_STEP;
  private readonly mask: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D };
  private readonly maskImage: ImageData;
  private readonly tint: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D };
  private readonly snowLayer: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D };
  private readonly shadowLayer: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D };
  private readonly workLayer: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D };
  private readonly shownDepth = new Float32Array(GRID_COLS * GRID_ROWS).fill(-999);
  private readonly shownTemp = new Float32Array(GRID_COLS * GRID_ROWS).fill(-999);
  private sinceCompose = 999;

  /** ふんわりした白い粒（雪煙・湯気・吹雪の手前の雪片で共用） */
  public readonly puff: HTMLCanvasElement;
  /** 炎を構成する加算合成用の光の粒 */
  public readonly flameHot: HTMLCanvasElement;
  public readonly flameCool: HTMLCanvasElement;
  /** 横方向に継ぎ目なく流せる地吹雪の霞 */
  public readonly drift: HTMLCanvasElement;
  /** キャラクターの丸みを出す陰影 */
  public readonly roundShade: HTMLCanvasElement;

  constructor(private readonly scale: number) {
    this.puff = this.bakeDot("255,255,255", 0.95, 0.4);
    this.flameHot = this.bakeDot("255,214,120", 0.9, 0.45);
    this.flameCool = this.bakeDot("255,92,20", 0.75, 0.4);
    this.drift = this.bakeDrift();
    this.roundShade = this.bakeRoundShade();
    this.groundTex = this.bakeFrozenGround();
    this.snowTex = this.bakeWorkSnow();

    this.coverNoise = new Float32Array(this.maskW * this.maskH);
    for (let y = 0; y < this.maskH; y++) {
      for (let x = 0; x < this.maskW; x++) {
        const n = fractalNoise(x * 0.035, y * 0.05, 5);
        this.coverNoise[y * this.maskW + x] = clamp01s((n - 0.24) * 1.9);
      }
    }
    this.mask = makeLayer(this.maskW, this.maskH);
    this.maskImage = this.mask.g.createImageData(this.maskW, this.maskH);
    this.maskImage.data.fill(255);
    this.tint = makeLayer(GRID_COLS, GRID_ROWS);
    this.snowLayer = makeLayer(SCENE_WIDTH * scale, WORK_HEIGHT * scale);
    this.shadowLayer = makeLayer(this.maskW, this.maskH);
    this.workLayer = makeLayer(SCENE_WIDTH * scale, WORK_HEIGHT * scale);
  }

  // ---------------------------------------------------------------- 前線の景色

  public front(kind: SnowQualityKind): HTMLCanvasElement {
    let c = this.fronts.get(kind);
    if (!c) {
      c = this.bakeFront(kind);
      this.fronts.set(kind, c);
    }
    return c;
  }

  private bakeFront(kind: SnowQualityKind): HTMLCanvasElement {
    const pal = SCENE_PALETTES[kind];
    const s = this.scale;
    const { canvas, g } = makeLayer(SCENE_WIDTH * s, FRONT_HEIGHT * s);
    g.scale(s, s);
    g.drawImage(this.bakeSky(pal), 0, 0, SCENE_WIDTH, HORIZON_Y + 14);

    const rnd = sceneRandom(kind.length * 977 + 11);
    // 遠くの林（霞んだ帯）
    for (let layer = 0; layer < 2; layer++) {
      g.fillStyle = layer === 0 ? "rgba(96,112,134,0.45)" : "rgba(66,78,98,0.55)";
      g.beginPath();
      g.moveTo(0, HORIZON_Y + 8);
      for (let x = 0; x <= SCENE_WIDTH; x += 4) {
        const n = fractalNoise(x * 0.05 + layer * 40, 3 + layer * 9, 4);
        g.lineTo(x, HORIZON_Y - 2 - n * (26 - layer * 9));
      }
      g.lineTo(SCENE_WIDTH, HORIZON_Y + 8);
      g.closePath();
      g.fill();
    }

    this.paintSchool(g, pal, kind, rnd);
    for (const [x, h] of [
      [38, 66],
      [104, 52],
      [150, 40],
      [858, 44],
      [908, 58],
      [968, 68],
    ]) {
      this.paintBareTree(g, x, HORIZON_Y + 8, h, pal, rnd);
    }

    g.drawImage(
      this.bakeSnowField(pal, kind),
      0,
      HORIZON_Y,
      SCENE_WIDTH,
      FRONT_HEIGHT - HORIZON_Y
    );
    this.paintFieldDetails(g, pal, kind, rnd);
    this.paintBarrier(g, rnd);
    return canvas;
  }

  private bakeSky(pal: ScenePalette): HTMLCanvasElement {
    const w = 500;
    const h = 42;
    const { canvas, g } = makeLayer(w, h);
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const t = y / h;
      for (let x = 0; x < w; x++) {
        const c =
          clamp01s((fractalNoise(x * 0.018, y * 0.075 + 60, 5) - 0.42) * 3.4) * pal.cloudAmount;
        const lit = 0.88 + fractalNoise(x * 0.03 + 9, y * 0.13 + 7, 3) * 0.2;
        const p = (y * w + x) * 4;
        for (let k = 0; k < 3; k++) {
          const sky = pal.skyTop[k] + (pal.skyLow[k] - pal.skyTop[k]) * t;
          img.data[p + k] = sky + (pal.cloud[k] * lit - sky) * c;
        }
        img.data[p + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return canvas;
  }

  /** 鉄筋コンクリートの校舎（3階建て・時計塔・屋根の積雪） */
  private paintSchool(
    g: CanvasRenderingContext2D,
    pal: ScenePalette,
    kind: SnowQualityKind,
    rnd: () => number
  ): void {
    const left = 182;
    const right = 818;
    const top = 16;
    const base = HORIZON_Y + 8;
    const body = g.createLinearGradient(left, top, right, base);
    body.addColorStop(0, pal.wall);
    body.addColorStop(1, pal.wallShade);
    const litRatio = kind === "WET" ? 0.06 : kind === "POWDER" ? 0.42 : 0.2;

    const block = (x: number, y: number, w: number): void => {
      g.fillStyle = body;
      g.fillRect(x, y, w, base - y);
      // 雨だれの汚れ
      for (let i = 0; i < w / 7; i++) {
        g.fillStyle = `rgba(40,42,48,${0.03 + rnd() * 0.06})`;
        g.fillRect(x + rnd() * w, y + 2, 0.6 + rnd() * 1.6, 8 + rnd() * (base - y - 10));
      }
      // 軒の影と屋上の雪
      g.fillStyle = "rgba(24,30,44,0.35)";
      g.fillRect(x, y, w, 2);
      const cap = g.createLinearGradient(0, y - 4, 0, y + 1);
      cap.addColorStop(0, "#ffffff");
      cap.addColorStop(1, "#b9c9de");
      g.fillStyle = cap;
      g.beginPath();
      g.moveTo(x - 2, y + 0.8);
      for (let cx = x - 2; cx <= x + w + 2; cx += 5) {
        g.lineTo(cx, y - 1.6 - latticeNoise(cx * 0.12, y) * 2.6);
      }
      g.lineTo(x + w + 2, y + 0.8);
      g.closePath();
      g.fill();
    };

    const windows = (x0: number, x1: number, y0: number, floors: number): void => {
      for (let f = 0; f < floors; f++) {
        const wy = y0 + f * 18;
        // 階ごとの庇
        g.fillStyle = "rgba(255,255,255,0.32)";
        g.fillRect(x0 - 3, wy + 12.2, x1 - x0 + 6, 0.8);
        g.fillStyle = "rgba(20,26,40,0.24)";
        g.fillRect(x0 - 3, wy + 13, x1 - x0 + 6, 1.2);
        for (let x = x0; x + 13 <= x1; x += 16) {
          const lit = rnd() < litRatio;
          const glass = g.createLinearGradient(x, wy, x + 9, wy + 11);
          if (lit) {
            glass.addColorStop(0, "#ffe3a6");
            glass.addColorStop(1, "#d99a4c");
          } else {
            const [r, gg, b] = pal.skyLow;
            const k = 0.46 + rnd() * 0.22;
            glass.addColorStop(0, `rgb(${r * k}, ${gg * k}, ${b * k})`);
            glass.addColorStop(0.5, "#39475a");
            glass.addColorStop(1, "#27313f");
          }
          g.fillStyle = "rgba(20,24,34,0.5)";
          g.fillRect(x - 0.6, wy - 0.6, 13.2, 12.2);
          g.fillStyle = glass;
          g.fillRect(x, wy, 12, 11);
          g.fillStyle = "rgba(222,226,230,0.75)";
          g.fillRect(x + 5.6, wy, 0.8, 11);
          g.fillRect(x, wy + 3.4, 12, 0.6);
          // 窓台の雪
          g.fillStyle = "rgba(250,252,255,0.9)";
          g.fillRect(x - 0.6, wy + 11, 13.2, 1.1);
        }
      }
    };

    block(left, top, right - left);
    windows(left + 8, 448, top + 5, 3);
    windows(554, right - 6, top + 5, 3);
    // 時計塔
    block(456, 5, 88);
    windows(464, 490, 24, 2);
    windows(512, 538, 24, 2);
    g.fillStyle = "#e9e6dd";
    g.beginPath();
    g.arc(500, 15, 7.2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#343a45";
    g.lineWidth = 1.1;
    g.stroke();
    g.beginPath();
    g.moveTo(500, 15);
    g.lineTo(500, 10);
    g.moveTo(500, 15);
    g.lineTo(503.6, 16.6);
    g.stroke();
    // 昇降口
    g.fillStyle = "#2b3340";
    g.fillRect(492, 56, 16, base - 56);
    g.fillStyle = "rgba(255,214,150,0.35)";
    g.fillRect(493.5, 58, 5.8, base - 58);
    g.fillRect(500.7, 58, 5.8, base - 58);
    g.fillStyle = "#f4f8fd";
    g.fillRect(487, 53.4, 26, 2.2);

    // 距離による霞
    const haze = g.createLinearGradient(0, top - 14, 0, base);
    const [hr, hg, hb] = pal.skyLow;
    const amount = kind === "POWDER" ? 0.46 : 0.24;
    haze.addColorStop(0, `rgba(${hr},${hg},${hb},${amount * 0.5})`);
    haze.addColorStop(1, `rgba(${hr},${hg},${hb},${amount})`);
    g.fillStyle = haze;
    g.fillRect(left - 3, 0, right - left + 6, base);
  }

  private paintBareTree(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    height: number,
    pal: ScenePalette,
    rnd: () => number
  ): void {
    g.save();
    g.lineCap = "round";
    const branch = (bx: number, by: number, ang: number, len: number, wid: number): void => {
      const ex = bx + Math.cos(ang) * len;
      const ey = by + Math.sin(ang) * len;
      g.strokeStyle = pal.treeColor;
      g.lineWidth = wid;
      g.beginPath();
      g.moveTo(bx, by);
      g.lineTo(ex, ey);
      g.stroke();
      if (Math.abs(Math.cos(ang)) > 0.35) {
        // 枝に積もった雪
        g.strokeStyle = "rgba(246,250,255,0.85)";
        g.lineWidth = Math.max(0.4, wid * 0.55);
        g.beginPath();
        g.moveTo(bx, by - wid * 0.5);
        g.lineTo(ex, ey - wid * 0.5);
        g.stroke();
      }
      if (wid < 0.5) return;
      const kids = wid > 1.4 ? 3 : 2;
      for (let i = 0; i < kids; i++) {
        branch(ex, ey, ang + (rnd() - 0.5) * 1.5, len * (0.62 + rnd() * 0.2), wid * 0.62);
      }
    };
    branch(x, y, -Math.PI / 2 + (rnd() - 0.5) * 0.12, height * 0.34, height * 0.055);
    g.restore();
  }

  /** 起伏の法線から陰影を計算した雪原（奥ほど細かく圧縮される遠近付き） */
  private bakeSnowField(pal: ScenePalette, kind: SnowQualityKind): HTMLCanvasElement {
    const w = SCENE_WIDTH;
    const h = FRONT_HEIGHT - HORIZON_Y;
    const { canvas, g } = makeLayer(w, h);
    const img = g.createImageData(w, h);
    const heights = new Float32Array((w + 1) * (h + 1));
    for (let y = 0; y <= h; y++) {
      const t = y / h;
      const z = 1 / (0.16 + t * 0.84);
      for (let x = 0; x <= w; x++) {
        const u = (x - 500) * z * 0.0085 + 90;
        const v = z * 2.6;
        heights[y * (w + 1) + x] =
          (fractalNoise(u, v, 3) + latticeNoise(u * 13, v * 15) * 0.03 * t * t) / z;
      }
    }
    const rnd = sceneRandom(4321);
    for (let y = 0; y < h; y++) {
      const t = y / h;
      // 雪面の縁は不規則に盛り上げ、地平線の直線を消す
      for (let x = 0; x < w; x++) {
        const i = y * (w + 1) + x;
        const dx = heights[i + 1] - heights[i];
        const dy = heights[i + w + 1] - heights[i];
        let l = 0.78 + dx * 30 - dy * 11 * (0.35 + t * 0.65);
        l += (rnd() - 0.5) * 0.045;
        l -= 0.1 * (1 - t);
        l = clamp01s(l);
        const p = (y * w + x) * 4;
        const sparkle = rnd() > 0.9993 && l > 0.6 ? 30 : 0;
        let r = pal.shade[0] + (pal.lit[0] - pal.shade[0]) * l + sparkle;
        let gg = pal.shade[1] + (pal.lit[1] - pal.shade[1]) * l + sparkle;
        let b = pal.shade[2] + (pal.lit[2] - pal.shade[2]) * l + sparkle;
        if (kind === "WET") {
          // 雪解けで透けた土と、水を含んだ灰色の雪
          const z = 1 / (0.16 + t * 0.84);
          const m = fractalNoise((x - 500) * z * 0.011 + 30, z * 8 + 50, 4);
          const melt = clamp01s((m - 0.62) * 9);
          const slush = clamp01s((m - 0.52) * 6) * 0.45;
          r += (168 - r) * slush;
          gg += (182 - gg) * slush;
          b += (196 - b) * slush;
          r += (104 - r) * melt * 0.8;
          gg += (92 - gg) * melt * 0.8;
          b += (80 - b) * melt * 0.8;
        }
        img.data[p] = r;
        img.data[p + 1] = gg;
        img.data[p + 2] = b;
        const rim = 3 + latticeNoise(x * 0.045, 2) * 7;
        img.data[p + 3] = y >= rim ? 255 : Math.max(0, 255 - (rim - y) * 150);
      }
    }
    g.putImageData(img, 0, 0);
    return canvas;
  }

  private paintFieldDetails(
    g: CanvasRenderingContext2D,
    pal: ScenePalette,
    kind: SnowQualityKind,
    rnd: () => number
  ): void {
    const [sr, sg, sb] = pal.shade;
    // 校舎が雪面に落とす影
    const shade = g.createLinearGradient(0, HORIZON_Y, 0, HORIZON_Y + 30);
    shade.addColorStop(0, `rgba(${sr * 0.72},${sg * 0.76},${sb * 0.86},0.5)`);
    shade.addColorStop(1, `rgba(${sr},${sg},${sb},0)`);
    g.fillStyle = shade;
    g.beginPath();
    g.moveTo(182, HORIZON_Y + 7);
    g.lineTo(818, HORIZON_Y + 7);
    g.lineTo(850, HORIZON_Y + 30);
    g.lineTo(214, HORIZON_Y + 30);
    g.closePath();
    g.fill();

    // 足跡の列（奥は小さく淡く）
    for (let trail = 0; trail < 13; trail++) {
      let x = 60 + rnd() * 880;
      let y = 105 + rnd() * 215;
      let dir = rnd() * Math.PI * 2;
      const steps = 8 + Math.floor(rnd() * 12);
      for (let i = 0; i < steps; i++) {
        const k = 0.35 + ((y - HORIZON_Y) / (338 - HORIZON_Y)) * 0.65;
        const side = i % 2 === 0 ? 1 : -1;
        const fx = x - Math.sin(dir) * 4 * k * side;
        const fy = y + Math.cos(dir) * 2.4 * k * side;
        if (fy < 330 && fy > 88) {
          g.fillStyle = `rgba(${sr * 0.72},${sg * 0.78},${sb * 0.9},${0.3 + k * 0.25})`;
          g.beginPath();
          g.ellipse(fx, fy, 4.2 * k, 2.1 * k, dir * 0.3, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = "rgba(255,255,255,0.6)";
          g.lineWidth = 0.8 * k;
          g.beginPath();
          g.ellipse(fx + 0.4, fy + 0.7 * k, 4.4 * k, 2.2 * k, dir * 0.3, 0.2, Math.PI - 0.2);
          g.stroke();
        }
        x += Math.cos(dir) * 13 * k;
        y += Math.sin(dir) * 7 * k;
        dir += (rnd() - 0.5) * 0.4;
      }
    }

    // 陣地の境目：踏み固めた溝
    for (let x = 40; x < 960; x += 18) {
      const y = 185 + Math.sin(x * 0.05) * 0.8;
      g.strokeStyle = `rgba(${sr * 0.6},${sg * 0.66},${sb * 0.8},0.5)`;
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 10, y);
      g.stroke();
      g.strokeStyle = "rgba(255,255,255,0.7)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y + 1.7);
      g.lineTo(x + 10, y + 1.7);
      g.stroke();
    }

    if (kind === "WET") {
      // 空を映す水たまり
      for (const [x, y, rx] of [
        [250, 150, 34],
        [700, 210, 46],
        [130, 292, 52],
        [500, 312, 40],
        [880, 318, 48],
      ]) {
        this.paintPuddle(g, x, y, rx, rx * 0.2, pal);
      }
    }
  }

  private paintPuddle(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    rx: number,
    ry: number,
    pal: ScenePalette
  ): void {
    const outline = (grow: number): void => {
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const n = 0.74 + latticeNoise(Math.cos(a) * 2 + x, Math.sin(a) * 2 + y) * 0.5;
        const px = x + Math.cos(a) * (rx * n + grow);
        const py = y + Math.sin(a) * (ry * n + grow * 0.6);
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
    };
    g.fillStyle = "rgba(96,104,116,0.35)";
    outline(4);
    g.fill();
    const [tr, tg, tb] = pal.skyTop;
    const water = g.createLinearGradient(0, y - ry, 0, y + ry);
    water.addColorStop(0, "#8d8f8f");
    water.addColorStop(0.35, `rgb(${tr * 0.9},${tg * 0.9},${tb * 0.9})`);
    water.addColorStop(1, "#dcebf6");
    g.fillStyle = water;
    outline(0);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = "rgba(255,255,255,0.45)";
    for (let i = 0; i < 4; i++) {
      g.fillRect(x - rx * 0.6 + i * rx * 0.26, y + ry * (0.1 + (i % 2) * 0.35), rx * 0.32, 0.8);
    }
    g.restore();
  }

  /** 手前の陣地を仕切る、雪をかぶった板塀 */
  private paintBarrier(g: CanvasRenderingContext2D, rnd: () => number): void {
    g.fillStyle = "rgba(60,78,112,0.35)";
    g.fillRect(0, 330, SCENE_WIDTH, 8);
    for (let x = 0; x < SCENE_WIDTH; ) {
      const w = 62 + rnd() * 48;
      const k = 0.8 + rnd() * 0.35;
      const plank = g.createLinearGradient(0, 337, 0, 348);
      plank.addColorStop(0, `rgb(${128 * k},${98 * k},${70 * k})`);
      plank.addColorStop(1, `rgb(${70 * k},${50 * k},${36 * k})`);
      g.fillStyle = plank;
      g.fillRect(x, 337, w, 11);
      for (let i = 0; i < 5; i++) {
        g.fillStyle = `rgba(34,22,14,${0.12 + rnd() * 0.2})`;
        g.fillRect(x + rnd() * w * 0.5, 339 + rnd() * 8, w * (0.2 + rnd() * 0.3), 0.7);
      }
      g.fillStyle = "rgba(20,14,10,0.7)";
      g.fillRect(x + w - 1, 337, 1.4, 11);
      x += w;
    }
    const cap = g.createLinearGradient(0, 331, 0, 342);
    cap.addColorStop(0, "#ffffff");
    cap.addColorStop(1, "#aebfd8");
    g.fillStyle = cap;
    g.beginPath();
    g.moveTo(0, 340);
    for (let x = 0; x <= SCENE_WIDTH; x += 4) g.lineTo(x, 332 + latticeNoise(x * 0.06, 77) * 4);
    for (let x = SCENE_WIDTH; x >= 0; x -= 4) g.lineTo(x, 339 + latticeNoise(x * 0.09, 81) * 4.5);
    g.closePath();
    g.fill();
  }

  // ---------------------------------------------------------------- 作業エリア

  /** 凍った校庭の土（小石・霜・踏み跡） */
  private bakeFrozenGround(): HTMLCanvasElement {
    const { canvas, g } = makeLayer(SCENE_WIDTH, WORK_HEIGHT);
    const img = g.createImageData(SCENE_WIDTH, WORK_HEIGHT);
    const rnd = sceneRandom(88);
    for (let y = 0; y < WORK_HEIGHT; y++) {
      for (let x = 0; x < SCENE_WIDTH; x++) {
        const broad = fractalNoise(x * 0.012, y * 0.016, 4);
        const fine = latticeNoise(x * 0.55, y * 0.55);
        const l = 0.62 + (broad - 0.5) * 0.75 + (fine - 0.5) * 0.3 + (rnd() - 0.5) * 0.14;
        const frost = clamp01s((fractalNoise(x * 0.03 + 50, y * 0.04, 4) - 0.56) * 5) * 0.42;
        const p = (y * SCENE_WIDTH + x) * 4;
        const r = 104 * l;
        const gg = 88 * l;
        const b = 74 * l;
        img.data[p] = r + (186 - r) * frost;
        img.data[p + 1] = gg + (198 - gg) * frost;
        img.data[p + 2] = b + (212 - b) * frost;
        img.data[p + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 520; i++) {
      const x = rnd() * SCENE_WIDTH;
      const y = rnd() * WORK_HEIGHT;
      const r = 0.7 + rnd() * rnd() * 3.4;
      const v = 86 + rnd() * 74;
      g.fillStyle = "rgba(18,14,12,0.5)";
      g.beginPath();
      g.ellipse(x + r * 0.35, y + r * 0.45, r, r * 0.75, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgb(${v},${v * 0.96},${v * 0.92})`;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.72, rnd() * 3, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "rgba(255,255,255,0.3)";
      g.beginPath();
      g.arc(x - r * 0.3, y - r * 0.28, r * 0.3, 0, Math.PI * 2);
      g.fill();
    }
    return canvas;
  }

  /** 見下ろしの積雪テクスチャ（起伏の陰影と雪粒のきらめき） */
  private bakeWorkSnow(): HTMLCanvasElement {
    const { canvas, g } = makeLayer(SCENE_WIDTH, WORK_HEIGHT);
    const img = g.createImageData(SCENE_WIDTH, WORK_HEIGHT);
    const w1 = SCENE_WIDTH + 1;
    const hs = new Float32Array(w1 * (WORK_HEIGHT + 1));
    for (let y = 0; y <= WORK_HEIGHT; y++) {
      for (let x = 0; x < w1; x++) {
        hs[y * w1 + x] = fractalNoise(x * 0.016, y * 0.024, 5) + latticeNoise(x * 0.4, y * 0.5) * 0.02;
      }
    }
    const rnd = sceneRandom(97);
    for (let y = 0; y < WORK_HEIGHT; y++) {
      for (let x = 0; x < SCENE_WIDTH; x++) {
        const i = y * w1 + x;
        const l = clamp01s(
          0.74 + (hs[i + 1] - hs[i]) * 13 + (hs[i + w1] - hs[i]) * 11 + (rnd() - 0.5) * 0.06
        );
        const sp = rnd() > 0.9988 ? 26 : 0;
        const p = i * 4 - y * 4;
        img.data[p] = 158 + 94 * l + sp;
        img.data[p + 1] = 178 + 74 * l + sp;
        img.data[p + 2] = 208 + 46 * l + sp;
        img.data[p + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return canvas;
  }

  /**
   * 作業エリアの地面。各マスの積雪が減ると雪が薄くなり、凍った土が見えてくる。
   * 値が動いたときだけ、最大でも毎秒約6回まで合成し直す。
   */
  public work(grid: SpacePacketGrid, dt: number): HTMLCanvasElement {
    this.sinceCompose += dt;
    let maxDelta = 0;
    for (let i = 0; i < grid.cells.length; i++) {
      const c = grid.cells[i];
      maxDelta = Math.max(
        maxDelta,
        Math.abs(c.snowDepth - this.shownDepth[i]),
        Math.abs(c.temperatureC - this.shownTemp[i]) * 4
      );
    }
    if (maxDelta > 1.5 && this.sinceCompose > 0.16) {
      this.sinceCompose = 0;
      this.composeWork(grid);
    }
    return this.workLayer.canvas;
  }

  private composeWork(grid: SpacePacketGrid): void {
    const mw = this.maskW;
    const mh = this.maskH;
    const cellW = (WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left) / GRID_COLS / MASK_STEP;
    const cellH = (WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top) / GRID_ROWS / MASK_STEP;
    const x0 = WORK_AREA_BOUNDS.left / MASK_STEP;
    const y0 = (WORK_AREA_BOUNDS.top - WORK_TOP) / MASK_STEP;
    for (let i = 0; i < grid.cells.length; i++) {
      this.shownDepth[i] = grid.cells[i].snowDepth;
      this.shownTemp[i] = grid.cells[i].temperatureC;
    }

    // マス境界の近くだけ隣と混ぜ、マスごとの残量は読み取れるまま角を消す
    const blend = (f: number): number => clamp01s((f - 0.36) / 0.28);
    const data = this.maskImage.data;
    for (let y = 0; y < mh; y++) {
      const gy = (y + 0.5 - y0) / cellH - 0.5;
      const r0 = Math.floor(gy);
      const fy = blend(gy - r0);
      const ra = Math.max(0, Math.min(GRID_ROWS - 1, r0)) * GRID_COLS;
      const rb = Math.max(0, Math.min(GRID_ROWS - 1, r0 + 1)) * GRID_COLS;
      const edgeY = y < y0 ? (y0 - y) / 5 : y > y0 + GRID_ROWS * cellH ? (y - y0 - GRID_ROWS * cellH) / 5 : 0;
      for (let x = 0; x < mw; x++) {
        const gx = (x + 0.5 - x0) / cellW - 0.5;
        const c0 = Math.floor(gx);
        const fx = blend(gx - c0);
        const ca = Math.max(0, Math.min(GRID_COLS - 1, c0));
        const cb = Math.max(0, Math.min(GRID_COLS - 1, c0 + 1));
        const top = this.shownDepth[ra + ca] * (1 - fx) + this.shownDepth[ra + cb] * fx;
        const bot = this.shownDepth[rb + ca] * (1 - fx) + this.shownDepth[rb + cb] * fx;
        let d = (top * (1 - fy) + bot * fy) / 100;
        // 作業範囲の外は除雪されない雪の土手
        const edgeX = x < x0 ? (x0 - x) / 6 : x > x0 + GRID_COLS * cellW ? (x - x0 - GRID_COLS * cellW) / 6 : 0;
        d = Math.max(d, Math.min(1, Math.max(edgeX, edgeY)));
        const n = this.coverNoise[y * mw + x];
        const a = clamp01s((d - n * 0.66) / 0.2);
        data[(y * mw + x) * 4 + 3] = a * a * (3 - 2 * a) * 255;
      }
    }
    this.mask.g.putImageData(this.maskImage, 0, 0);

    // 水気・暖気・冷気の色味
    const tintImg = this.tint.g.createImageData(GRID_COLS, GRID_ROWS);
    grid.cells.forEach((cell, i) => {
      let r = 236;
      let gg = 244;
      let b = 252;
      let a = 0;
      if (cell.temperatureC <= -3.5 || cell.humidity <= 0.42) {
        r = 150;
        gg = 196;
        b = 255;
        a = 0.2;
      } else if (cell.temperatureC >= 0.8 || cell.humidity >= 0.72) {
        r = 142;
        gg = 160;
        b = 176;
        a = 0.36;
      }
      if (cell.tempModifier > 1.2) {
        const k = Math.min(0.34, cell.tempModifier * 0.045);
        r += (255 - r) * 0.8;
        gg += (150 - gg) * 0.8;
        b += (70 - b) * 0.8;
        a = Math.max(a * 0.6, k);
      } else if (cell.tempModifier < -1) {
        r = 56;
        gg = 170;
        b = 248;
        a = Math.min(0.34, Math.abs(cell.tempModifier) * 0.07);
      }
      tintImg.data.set([r, gg, b, a * 255], i * 4);
    });
    this.tint.g.putImageData(tintImg, 0, 0);

    const sh = this.shadowLayer.g;
    sh.globalCompositeOperation = "copy";
    sh.drawImage(this.mask.canvas, 0, 0);
    sh.globalCompositeOperation = "source-in";
    sh.fillStyle = "#1a2438";
    sh.fillRect(0, 0, mw, mh);

    const W = this.workLayer.canvas.width;
    const H = this.workLayer.canvas.height;
    const sg = this.snowLayer.g;
    sg.imageSmoothingQuality = "high";
    sg.globalCompositeOperation = "copy";
    sg.drawImage(this.mask.canvas, 0, 0, W, H);
    sg.globalCompositeOperation = "source-in";
    sg.drawImage(this.snowTex, 0, 0, W, H);
    sg.globalCompositeOperation = "source-atop";
    sg.drawImage(
      this.tint.canvas,
      WORK_AREA_BOUNDS.left * this.scale,
      (WORK_AREA_BOUNDS.top - WORK_TOP) * this.scale,
      (WORK_AREA_BOUNDS.right - WORK_AREA_BOUNDS.left) * this.scale,
      (WORK_AREA_BOUNDS.bottom - WORK_AREA_BOUNDS.top) * this.scale
    );
    // 雪の厚み：左上の縁を明るく見せる
    sg.globalCompositeOperation = "source-over";

    const wg = this.workLayer.g;
    wg.drawImage(this.groundTex, 0, 0, W, H);
    wg.globalAlpha = 0.5;
    wg.drawImage(this.shadowLayer.canvas, 2.5 * this.scale, 3.5 * this.scale, W, H);
    wg.globalAlpha = 0.35;
    wg.drawImage(this.shadowLayer.canvas, 1 * this.scale, 1.5 * this.scale, W, H);
    wg.globalAlpha = 1;
    wg.drawImage(this.snowLayer.canvas, 0, 0);
  }

  // ---------------------------------------------------------------- 小物スプライト

  private bakeDot(rgb: string, alpha: number, mid: number): HTMLCanvasElement {
    const { canvas, g } = makeLayer(64, 64);
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, `rgba(${rgb},${alpha})`);
    grad.addColorStop(mid, `rgba(${rgb},${alpha * 0.42})`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    return canvas;
  }

  private bakeRoundShade(): HTMLCanvasElement {
    const { canvas, g } = makeLayer(96, 96);
    g.beginPath();
    g.arc(48, 48, 48, 0, Math.PI * 2);
    g.clip();
    const dark = g.createRadialGradient(36, 30, 14, 48, 48, 50);
    dark.addColorStop(0, "rgba(10,18,40,0)");
    dark.addColorStop(0.6, "rgba(10,18,40,0.1)");
    dark.addColorStop(1, "rgba(10,18,40,0.5)");
    g.fillStyle = dark;
    g.fillRect(0, 0, 96, 96);
    const hi = g.createRadialGradient(32, 24, 0, 32, 24, 28);
    hi.addColorStop(0, "rgba(255,255,255,0.55)");
    hi.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = hi;
    g.fillRect(0, 0, 96, 96);
    return canvas;
  }

  private bakeDrift(): HTMLCanvasElement {
    const w = 512;
    const h = 96;
    const { canvas, g } = makeLayer(w, h);
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const n = fractalNoise(x / 64, y * 0.055, 4, 8);
        const p = (y * w + x) * 4;
        img.data[p] = 236;
        img.data[p + 1] = 242;
        img.data[p + 2] = 250;
        img.data[p + 3] = clamp01s((n - 0.36) * 2.2) * 255 * Math.sin((Math.PI * y) / h);
      }
    }
    g.putImageData(img, 0, 0);
    return canvas;
  }

  /** 握った雪玉（表面のざらつきと球の陰影。相の色は陰の側にうっすら残す） */
  public ball(phase: SnowballPhase, enemy: boolean): HTMLCanvasElement {
    const key = enemy ? "ENEMY" : phase;
    const cached = this.balls.get(key);
    if (cached) return cached;
    const size = 80;
    const { canvas, g } = makeLayer(size, size);
    const img = g.createImageData(size, size);
    const hex = enemy ? "#f87171" : phaseTint(phase);
    const tint = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const icy = phase === "ICE" && !enemy;
    const rad = size / 2 - 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x - size / 2) / rad;
        const ny = (y - size / 2) / rad;
        const ang = Math.atan2(ny, nx);
        const edge = icy ? 1 : 0.94 + latticeNoise(Math.cos(ang) * 4 + 9, Math.sin(ang) * 4 + 9) * 0.08;
        const d = Math.hypot(nx, ny) / edge;
        if (d > 1.02) continue;
        const nz = Math.sqrt(Math.max(0, 1 - d * d));
        const rough = icy ? 0.06 : 0.3;
        const bump = (fractalNoise(x * 0.16, y * 0.16, 3) - 0.5) * rough;
        const lam = clamp01s(0.34 + (-nx * 0.45 - ny * 0.6 + nz * 0.62) * 0.66 + bump);
        const mix = (1 - lam) * 0.62 + 0.1;
        const spec = icy ? Math.pow(clamp01s(-nx * 0.5 - ny * 0.6 + nz * 0.62), 26) * 190 : 0;
        const p = (y * size + x) * 4;
        const lit = icy ? [206, 232, 250] : [252, 253, 255];
        const dark = icy ? [70, 116, 160] : [132, 154, 190];
        for (let k = 0; k < 3; k++) {
          const c = dark[k] + (lit[k] - dark[k]) * lam;
          img.data[p + k] = c + (tint[k] - c) * mix * 0.6 + spec;
        }
        img.data[p + 3] = clamp01s((1.02 - d) * rad * 0.5) * 255;
      }
    }
    g.putImageData(img, 0, 0);
    this.balls.set(key, canvas);
    return canvas;
  }

  /** 切り出した雪のブロックを積んだ雪壁（damage: 0=無傷 1=ひび 2=崩れかけ） */
  public wall(damage: number): HTMLCanvasElement {
    if (this.walls[damage]) return this.walls[damage];
    const s = Math.max(2, this.scale);
    const { canvas, g } = makeLayer(116 * s, 44 * s);
    g.scale(s, s);
    const rnd = sceneRandom(300 + damage);
    const rows: Array<[number, number, number]> = [
      [22, 5, 0],
      [8, 4, 11],
    ];
    for (const [y, count, inset] of rows) {
      const bw = (100 - inset * 2) / count;
      for (let i = 0; i < count; i++) {
        if (damage === 2 && y === 8 && (i === 1 || i === 3)) continue;
        const drop = damage > 0 ? rnd() * damage * 1.6 : 0;
        const x = 8 + inset + i * bw + (rnd() - 0.5) * 1.2;
        const by = y + drop;
        const grad = g.createLinearGradient(x, by, x + bw * 0.35, by + 15);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.3, "#eaf1fa");
        grad.addColorStop(1, "#a3b7d6");
        g.fillStyle = "rgba(70,92,132,0.75)";
        g.beginPath();
        g.roundRect(x, by, bw, 15.4, 3.4);
        g.fill();
        g.fillStyle = grad;
        g.beginPath();
        g.roundRect(x + 0.5, by, bw - 1.2, 14.4, 3.2);
        g.fill();
        for (let k = 0; k < 26; k++) {
          g.fillStyle = rnd() < 0.5 ? "rgba(255,255,255,0.7)" : "rgba(112,136,176,0.28)";
          g.beginPath();
          g.arc(x + 2 + rnd() * (bw - 4), by + 1.5 + rnd() * 12, 0.35 + rnd() * 0.8, 0, Math.PI * 2);
          g.fill();
        }
        if (damage > 0) {
          g.strokeStyle = "rgba(68,90,130,0.7)";
          g.lineWidth = 0.7;
          g.beginPath();
          let cx = x + bw * (0.3 + rnd() * 0.4);
          g.moveTo(cx, by + 1);
          for (let k = 1; k <= 4; k++) {
            cx += (rnd() - 0.5) * 6;
            g.lineTo(cx, by + 1 + k * 3.2);
          }
          g.stroke();
        }
      }
    }
    // 足元に吹き溜まった雪
    const skirt = g.createLinearGradient(0, 33, 0, 41);
    skirt.addColorStop(0, "rgba(255,255,255,0.95)");
    skirt.addColorStop(1, "rgba(214,226,242,0)");
    g.fillStyle = skirt;
    g.beginPath();
    g.moveTo(2, 41);
    for (let x = 2; x <= 114; x += 3) g.lineTo(x, 34 + latticeNoise(x * 0.16, 5) * 4);
    g.lineTo(114, 41);
    g.closePath();
    g.fill();
    this.walls[damage] = canvas;
    return canvas;
  }
}
