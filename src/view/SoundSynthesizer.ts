import { SoundCue } from "../viewmodel/GameViewModel.js";

/**
 * Web Audio API による軽量手触り効果音シンセサイザー（音声アセット不要）
 */
export class SoundSynthesizer {
  private ctx: AudioContext | null = null;

  /** ユーザー操作後に AudioContext を初期化する */
  public unlock(): void {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  /** 効果音キューを再生する */
  public play(cue: SoundCue): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    switch (cue) {
      case "SCOOP":
        this.playNoiseBurst(now, 0.06, 1200, 0.08);
        break;
      case "DISTRIBUTE":
        this.playTone(now, "sine", 340, 620, 0.1, 0.09);
        break;
      case "RUB":
        this.playNoiseBurst(now, 0.07, 1900, 0.07);
        this.playTone(now, "triangle", 280, 390, 0.05, 0.04);
        break;
      case "FAN":
        this.playNoiseBurst(now, 0.12, 620, 0.09);
        break;
      case "MELT":
        this.playTone(now, "sine", 540, 360, 0.18, 0.11);
        break;
      case "FREEZE":
        this.playTone(now, "triangle", 820, 1420, 0.14, 0.12);
        this.playTone(now + 0.09, "sine", 1180, 1680, 0.18, 0.1);
        break;
      case "CHARGE":
        this.playTone(now, "sine", 260, 460, 0.18, 0.06);
        break;
      case "THROW":
        this.playNoiseBurst(now, 0.1, 1400, 0.11);
        this.playTone(now, "triangle", 420, 190, 0.12, 0.09);
        break;
      case "NO_AMMO":
        this.playTone(now, "square", 150, 110, 0.08, 0.06);
        break;
      case "CASTLE_HIT":
        this.playTone(now, "sawtooth", 140, 72, 0.18, 0.14);
        this.playNoiseBurst(now, 0.12, 480, 0.12);
        break;
      case "HIT":
        this.playNoiseBurst(now, 0.08, 700, 0.12);
        break;
      case "KNOCKBACK":
        this.playTone(now, "sine", 520, 960, 0.14, 0.14);
        this.playNoiseBurst(now, 0.09, 900, 0.12);
        break;
      case "CRUMBLE":
        this.playNoiseBurst(now, 0.14, 2200, 0.08);
        break;
      case "WALL_BLOCK":
        this.playTone(now, "square", 180, 120, 0.08, 0.09);
        break;
      case "WALL_BUILD":
        this.playTone(now, "triangle", 360, 560, 0.14, 0.11);
        break;
      case "VICTORY":
        this.playTone(now, "triangle", 523, 523, 0.12, 0.12);
        this.playTone(now + 0.13, "triangle", 659, 659, 0.12, 0.12);
        this.playTone(now + 0.26, "triangle", 784, 1046, 0.28, 0.14);
        break;
      case "DEFEAT":
        this.playTone(now, "sawtooth", 290, 210, 0.2, 0.12);
        this.playTone(now + 0.18, "sawtooth", 210, 130, 0.35, 0.13);
        break;
    }
  }

  private playTone(
    startTime: number,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    duration: number,
    volume: number
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + duration);

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private playNoiseBurst(
    startTime: number,
    duration: number,
    filterFreq: number,
    volume: number
  ): void {
    if (!this.ctx) return;
    const sampleCount = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = filterFreq;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(startTime);
  }
}
