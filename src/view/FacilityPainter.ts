import { Facility, Vec2 } from "../model/types.js";
import { SnowScenery } from "./SnowScenery.js";

/** 0..1 の決定論的ハッシュ（炎・火の粉・湯気の並びに使用） */
function flickerHash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * 兵站設備の写実描画（ストーブの炎・扇風機・製造機・転がしレーン）
 * 位置・当たり範囲・進捗の意味は従来のまま、見た目だけを担当する。
 */
export class FacilityPainter {
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly scenery: SnowScenery
  ) {}

  public draw(f: Facility, time: number, wind: Vec2): void {
    const ctx = this.ctx;
    ctx.save();
    if (f.kind === "STOVE") this.drawStove(f, time, wind);
    else if (f.kind === "FAN") this.drawFan(f, time);
    else if (f.kind === "PRESS_MACHINE") this.drawPress(f, time);
    else this.drawLane(f);
    ctx.restore();
  }

  private groundShadow(x: number, y: number, rx: number, ry: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(18,26,48,0.2)";
    ctx.beginPath();
    ctx.ellipse(x + 5, y + 2, rx * 1.18, ry * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(12,18,34,0.38)";
    ctx.beginPath();
    ctx.ellipse(x + 2, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private label(text: string, x: number, y: number): void {
    const ctx = this.ctx;
    ctx.font = "bold 11px 'Segoe UI', 'Meiryo', sans-serif";
    ctx.textAlign = "center";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(15,23,42,0.78)";
    ctx.lineWidth = 3.2;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(text, x, y);
  }

  private rangeRing(f: Facility, rgb: string): void {
    const ctx = this.ctx;
    ctx.strokeStyle = `rgba(${rgb},0.4)`;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    ctx.arc(f.x, f.y, 130, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private glow(sprite: HTMLCanvasElement, x: number, y: number, rx: number, ry: number, a: number): void {
    this.ctx.globalAlpha = Math.max(0, Math.min(1, a));
    this.ctx.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2);
  }

  /** 鋳鉄の薪ストーブ。ガラス窓の中で炎が揺れ、周囲の雪を照らす */
  private drawStove(f: Facility, time: number, wind: Vec2): void {
    const ctx = this.ctx;
    const seed = f.x * 0.37 + f.y * 0.11;
    const flick =
      0.82 +
      Math.sin(time * 9.1 + seed) * 0.07 +
      Math.sin(time * 15.7 + seed * 2) * 0.06 +
      Math.sin(time * 4.3) * 0.05;
    this.rangeRing(f, "194,65,12");

    ctx.globalCompositeOperation = "lighter";
    this.glow(this.scenery.flameCool, f.x, f.y + 12, 108, 62, 0.2 * flick);
    this.glow(this.scenery.flameHot, f.x, f.y + 18, 52, 26, 0.34 * flick);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    this.groundShadow(f.x, f.y + 20, 20, 6);

    // 煙突
    const pipe = ctx.createLinearGradient(f.x + 4, 0, f.x + 11, 0);
    pipe.addColorStop(0, "#1c1d20");
    pipe.addColorStop(0.35, "#767a80");
    pipe.addColorStop(1, "#17181a");
    ctx.fillStyle = pipe;
    ctx.fillRect(f.x + 4, f.y - 38, 7, 24);
    ctx.fillStyle = "#33363b";
    ctx.fillRect(f.x + 2.6, f.y - 40, 9.8, 2.6);

    // 胴体
    const iron = ctx.createLinearGradient(f.x - 19, 0, f.x + 19, 0);
    iron.addColorStop(0, "#151617");
    iron.addColorStop(0.2, "#55585d");
    iron.addColorStop(0.42, "#34363a");
    iron.addColorStop(1, "#0e0f10");
    ctx.fillStyle = "#141516";
    for (const lx of [-15, 11]) ctx.fillRect(f.x + lx, f.y + 14, 4, 7);
    ctx.fillStyle = iron;
    ctx.beginPath();
    ctx.roundRect(f.x - 18, f.y - 14, 36, 30, 4);
    ctx.fill();
    const lid = ctx.createLinearGradient(0, f.y - 18, 0, f.y - 12);
    lid.addColorStop(0, "#85898e");
    lid.addColorStop(1, "#26282b");
    ctx.fillStyle = lid;
    ctx.beginPath();
    ctx.roundRect(f.x - 20.5, f.y - 17.5, 41, 5, 2);
    ctx.fill();

    // 窓の中の炎
    const wx = f.x - 12.5;
    const wy = f.y - 9;
    const ww = 25;
    const wh = 19;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, 3);
    ctx.clip();
    ctx.fillStyle = "#210a04";
    ctx.fillRect(wx, wy, ww, wh);
    this.drawFlames(f.x, wy + wh - 1.5, 10.5, 19, time, seed);
    // 薪と熾火
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#1c0d07";
    ctx.beginPath();
    ctx.ellipse(f.x - 3, wy + wh - 0.8, 9, 2.3, 0.12, 0, Math.PI * 2);
    ctx.ellipse(f.x + 5, wy + wh - 0.6, 8, 2, -0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 6; i++) {
      const pulse = 0.5 + 0.5 * Math.sin(time * (2 + i * 0.6) + i * 2.1);
      this.glow(this.scenery.flameCool, wx + 3 + i * 3.9, wy + wh - 1.4, 3, 1.9, 0.5 + pulse * 0.5);
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(wx + 2, wy);
    ctx.lineTo(wx + 8, wy);
    ctx.lineTo(wx + 2, wy + 13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#0b0b0c";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(wx, wy, ww, wh, 3);
    ctx.stroke();
    ctx.fillStyle = "#0f0f10";
    ctx.fillRect(f.x - 0.6, wy, 1.2, wh);
    ctx.fillStyle = "#b08d57";
    ctx.beginPath();
    ctx.arc(f.x + 15.2, f.y + 1, 1.5, 0, Math.PI * 2);
    ctx.fill();

    // 窓から漏れる光と煙・火の粉
    ctx.globalCompositeOperation = "lighter";
    this.glow(this.scenery.flameHot, f.x, f.y + 2, 26, 21, 0.34 * flick);
    for (let i = 0; i < 5; i++) {
      const life = (time * (0.42 + flickerHash(i + seed) * 0.25) + flickerHash(i * 7 + seed)) % 1;
      const ex = f.x + 7.5 + wind.x * 0.2 * life + Math.sin(time * 5 + i * 2) * 3 * life;
      this.glow(this.scenery.flameHot, ex, f.y - 41 - life * 30, 1.5, 1.5, (1 - life) * 0.95);
    }
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < 6; i++) {
      const life = (time * 0.3 + i / 6) % 1;
      const r = 4 + life * 13;
      const px = f.x + 7.5 + wind.x * 0.34 * life * life + Math.sin(time + i * 1.7) * 3 * life;
      this.glow(this.scenery.puff, px, f.y - 42 - life * 38, r, r, 0.34 * (1 - life) * Math.min(1, life * 6));
    }
    ctx.globalAlpha = 1;
    this.label("ストーブ", f.x, f.y + 35);
  }

  /** 加算合成の光の粒を下から上へ流して炎の舌をつくる */
  private drawFlames(cx: number, baseY: number, halfW: number, height: number, time: number, seed: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    this.glow(this.scenery.flameCool, cx, baseY, halfW * 1.7, height * 0.8, 0.8);
    const count = 20;
    for (let i = 0; i < count; i++) {
      const h1 = flickerHash(i * 3.3 + seed);
      const h2 = flickerHash(i * 5.9 + seed * 1.7);
      const life = (time * (1.15 + h1 * 0.9) + h2) % 1;
      const spread = (h1 - 0.5) * 2 * halfW * (1 - life * 0.62);
      const sway = Math.sin(time * 6.5 + i * 1.3 - life * 4) * 2.2 * life;
      const size = (1 - life * 0.72) * (3.2 + h2 * 2.4);
      const sprite = life < 0.45 ? this.scenery.flameHot : this.scenery.flameCool;
      this.glow(sprite, cx + spread + sway, baseY - life * height, size, size * 1.75, (1 - life) * 0.8);
    }
    ctx.restore();
  }

  private drawFan(f: Facility, time: number): void {
    const ctx = this.ctx;
    this.rangeRing(f, "2,132,199");
    this.groundShadow(f.x, f.y + 22, 14, 4.4);

    // 冷気の流れ
    for (let i = 0; i < 7; i++) {
      const life = (time * 0.55 + i / 7) % 1;
      const a = flickerHash(i * 3.1) * Math.PI * 2 + time * 0.12;
      const d = 22 + life * 92;
      ctx.globalAlpha = 0.26 * Math.sin(life * Math.PI);
      const r = 10 + life * 15;
      ctx.drawImage(this.scenery.puff, f.x + Math.cos(a) * d - r, f.y + Math.sin(a) * d * 0.7 - r * 0.45, r * 2, r * 0.9);
    }
    ctx.globalAlpha = 1;

    // 台座と支柱
    const metal = ctx.createLinearGradient(f.x - 12, 0, f.x + 12, 0);
    metal.addColorStop(0, "#5c6672");
    metal.addColorStop(0.4, "#e8edf2");
    metal.addColorStop(1, "#4b545f");
    ctx.fillStyle = metal;
    ctx.fillRect(f.x - 2, f.y + 12, 4, 10);
    ctx.beginPath();
    ctx.ellipse(f.x, f.y + 22, 11.5, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // 羽根（回転ぶれの残像付き）
    ctx.fillStyle = "rgba(30,48,66,0.5)";
    ctx.beginPath();
    ctx.arc(f.x, f.y, 17.5, 0, Math.PI * 2);
    ctx.fill();
    for (let ghost = 0; ghost < 4; ghost++) {
      ctx.globalAlpha = 0.55 - ghost * 0.12;
      ctx.fillStyle = "#8ccbe8";
      ctx.beginPath();
      for (let b = 0; b < 4; b++) {
        const a = time * 21 - ghost * 0.17 + (b * Math.PI) / 2;
        ctx.moveTo(f.x, f.y);
        ctx.ellipse(f.x + Math.cos(a) * 8.6, f.y + Math.sin(a) * 8.6, 8, 4, a + 0.35, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // 前面の金網
    ctx.strokeStyle = "rgba(226,232,240,0.72)";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      ctx.moveTo(f.x + Math.cos(a) * 4, f.y + Math.sin(a) * 4);
      ctx.lineTo(f.x + Math.cos(a) * 17.5, f.y + Math.sin(a) * 17.5);
    }
    ctx.moveTo(f.x + 11.5, f.y);
    ctx.arc(f.x, f.y, 11.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 18.2, -2.7, -1.0);
    ctx.stroke();
    const hub = ctx.createRadialGradient(f.x - 1.4, f.y - 1.6, 0.3, f.x, f.y, 4.6);
    hub.addColorStop(0, "#ffffff");
    hub.addColorStop(1, "#64748b");
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 4.4, 0, Math.PI * 2);
    ctx.fill();
    this.label("扇風機", f.x, f.y + 38);
  }

  private drawPress(f: Facility, time: number): void {
    const ctx = this.ctx;
    const progress = Math.max(0, Math.min(1, 1 - Math.max(0, f.cooldownSec / f.intervalSec)));
    this.groundShadow(f.x, f.y + 17, 27, 6);

    // 塗装鋼板の筐体
    const steel = ctx.createLinearGradient(0, f.y - 16, 0, f.y + 17);
    steel.addColorStop(0, "#93a5b8");
    steel.addColorStop(0.14, "#5b6d82");
    steel.addColorStop(0.75, "#36455a");
    steel.addColorStop(1, "#1c2635");
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.roundRect(f.x - 25, f.y - 14, 50, 31, 3.5);
    ctx.fill();
    ctx.strokeStyle = "rgba(10,16,28,0.7)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // 雪を受けるホッパー
    ctx.fillStyle = "#8a98a8";
    ctx.beginPath();
    ctx.moveTo(f.x - 23, f.y - 27);
    ctx.lineTo(f.x + 1, f.y - 27);
    ctx.lineTo(f.x - 4, f.y - 13);
    ctx.lineTo(f.x - 18, f.y - 13);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f3f8ff";
    ctx.beginPath();
    ctx.ellipse(f.x - 11, f.y - 27, 11.5, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // 半球型の圧縮型が進捗に合わせて閉じる
    const gap = 7 * (1 - Math.min(1, progress * 1.25));
    ctx.fillStyle = "#0c121c";
    ctx.beginPath();
    ctx.roundRect(f.x + 2, f.y - 11, 20, 19, 2);
    ctx.fill();
    if (progress > 0.12) {
      const r = 4 + progress * 2;
      ctx.drawImage(this.scenery.ball("LIGHT", false), f.x + 12 - r, f.y - 1.5 - r, r * 2, r * 2);
    }
    ctx.fillStyle = "#c5d0db";
    ctx.beginPath();
    ctx.arc(f.x + 12, f.y - 2.5 - gap * 0.55, 7.2, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#8795a5";
    ctx.beginPath();
    ctx.arc(f.x + 12, f.y - 0.5 + gap * 0.55, 7.2, 0, Math.PI);
    ctx.fill();

    // リベットと稼働ランプ
    ctx.fillStyle = "rgba(222,232,242,0.75)";
    for (const [rx, ry] of [[-22, -11], [-22, 13.5], [22, 13.5]]) {
      ctx.beginPath();
      ctx.arc(f.x + rx, f.y + ry, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    const on = 0.55 + 0.45 * Math.sin(time * 5);
    ctx.fillStyle = `rgba(74,222,128,${0.5 + on * 0.5})`;
    ctx.beginPath();
    ctx.arc(f.x - 17, f.y - 5, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(6,10,18,0.75)";
    ctx.fillRect(f.x - 21, f.y + 9.5, 42, 4.5);
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(f.x - 20.4, f.y + 10.1, 40.8 * progress, 3.3);
    this.label("製造機", f.x, f.y + 32);
  }

  private drawLane(f: Facility): void {
    const ctx = this.ctx;
    this.groundShadow(f.x + 1, f.y + 33, 19, 5);

    // 木製の滑り台
    const wood = ctx.createLinearGradient(f.x - 17, 0, f.x + 17, 0);
    wood.addColorStop(0, "#5f432b");
    wood.addColorStop(0.18, "#a97e54");
    wood.addColorStop(0.82, "#8f673f");
    wood.addColorStop(1, "#4a3220");
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.roundRect(f.x - 17, f.y - 35, 34, 70, 3);
    ctx.fill();
    ctx.strokeStyle = "rgba(40,24,12,0.55)";
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 踏み固められて凍った溝
    const ice = ctx.createLinearGradient(f.x - 11.5, 0, f.x + 11.5, 0);
    ice.addColorStop(0, "#8ba6c9");
    ice.addColorStop(0.3, "#e4effb");
    ice.addColorStop(0.62, "#ffffff");
    ice.addColorStop(1, "#a5bbd8");
    ctx.fillStyle = ice;
    ctx.beginPath();
    ctx.roundRect(f.x - 11.5, f.y - 32, 23, 64, 7);
    ctx.fill();
    ctx.strokeStyle = "rgba(104,134,176,0.35)";
    ctx.beginPath();
    for (let i = -2; i <= 2; i++) {
      ctx.moveTo(f.x + i * 3.6, f.y - 28);
      ctx.lineTo(f.x + i * 3.6 + 0.6, f.y + 28);
    }
    ctx.stroke();

    const ballY = f.y + 24 - f.rollingProgress * 48;
    const ballR = 6 * f.rollingScale;
    ctx.fillStyle = "rgba(40,62,102,0.4)";
    ctx.beginPath();
    ctx.ellipse(f.x + 2, ballY + ballR * 0.72, ballR * 0.95, ballR * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // 転がりの向きで表面の凹凸だけが回って見えるよう、2枚を重ねる
    ctx.drawImage(this.scenery.ball("LIGHT", false), f.x - ballR, ballY - ballR, ballR * 2, ballR * 2);
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.translate(f.x, ballY);
    ctx.rotate(-f.rollingProgress * 14);
    ctx.drawImage(this.scenery.ball("LIGHT", false), -ballR, -ballR, ballR * 2, ballR * 2);
    ctx.restore();
    this.label("転がし", f.x, f.y + 48);
  }
}
