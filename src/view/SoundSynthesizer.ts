import { SoundCue, SoundCueOptions } from "../viewmodel/GameViewModel.js";

const UI_SOUND_WHITELIST_SND = new Set<SoundCue>([
  "STRATEGY_OPEN",
  "STRATEGY_CLOSE",
  "SLOT_ASSIGN",
  "UI_TOGGLE",
]);

/**
 * Web Audio API による軽量手触り効果音シンセサイザー（音声アセット不要）
 * - 2系統バス（sfxWorldGain / sfxUiGain）→ DynamicsCompressor → masterGain
 * - 時間停止中（戦略画面）は sfxWorldGain を 40ms で遮断し、UI音4種のみ許可
 */
export class SoundSynthesizer {
  private ctx: AudioContext | null = null;
  private worldGain: GainNode | null = null;
  private uiGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private worldPaused = false;
  private readonly lastPlayedAt = new Map<string, number>();

  /** ユーザー操作後に AudioContext と2系統バスを初期化する */
  public unlock(): void {
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 10;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.14;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.85;

        this.worldGain = this.ctx.createGain();
        this.worldGain.gain.value = this.worldPaused ? 0 : 1.0;

        this.uiGain = this.ctx.createGain();
        this.uiGain.gain.value = 0.9;

        this.worldGain.connect(comp);
        this.uiGain.connect(comp);
        comp.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
  }

  /** 全体ミュート状態を設定する */
  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
  }

  /** 時間停止（戦略画面表示中）に伴う戦闘バス遮断制御 */
  public setWorldPaused(paused: boolean): void {
    this.worldPaused = paused;
    if (this.ctx && this.worldGain) {
      const now = this.ctx.currentTime;
      this.worldGain.gain.cancelScheduledValues(now);
      this.worldGain.gain.setValueAtTime(this.worldGain.gain.value, now);
      this.worldGain.gain.linearRampToValueAtTime(paused ? 0 : 1.0, now + 0.04);
    }
  }

  /** 再生可否判定（単体テスト・時間停止検証でも利用可能） */
  public isCueAllowed(cue: SoundCue): boolean {
    if (this.muted) return false;
    if (this.worldPaused && !UI_SOUND_WHITELIST_SND.has(cue)) return false;
    return true;
  }

  /** 効果音キューを再生する */
  public play(cue: SoundCue, options?: SoundCueOptions): void {
    if (!this.isCueAllowed(cue) || !this.ctx) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.1, Math.min(1.5, options?.volumeScale ?? 1.0));
    const isUi = UI_SOUND_WHITELIST_SND.has(cue);
    const bus = (isUi ? this.uiGain : this.worldGain) ?? this.ctx.destination;

    if (!this.checkCooldownSnd(cue, now)) return;

    switch (cue) {
      case "SCOOP":
        this.playNoiseBurst(bus, now, 0.06, 1200, 0.08 * vol);
        break;
      case "DISTRIBUTE":
        this.playTone(bus, now, "sine", 340, 620, 0.1, 0.09 * vol);
        break;
      case "RUB":
        this.playNoiseBurst(bus, now, 0.07, 1900, 0.07 * vol);
        this.playTone(bus, now, "triangle", 280, 390, 0.05, 0.04 * vol);
        break;
      case "FAN":
        this.playNoiseBurst(bus, now, 0.12, 620, 0.09 * vol);
        break;
      case "MELT":
        this.playTone(bus, now, "sine", 540, 360, 0.18, 0.11 * vol);
        break;
      case "FREEZE":
        this.playTone(bus, now, "triangle", 820, 1420, 0.14, 0.12 * vol);
        this.playTone(bus, now + 0.09, "sine", 1180, 1680, 0.18, 0.1 * vol);
        break;
      case "CHARGE":
        this.playTone(bus, now, "sine", 260, 460, 0.18, 0.06 * vol);
        break;
      case "THROW":
        this.playNoiseBurst(bus, now, 0.1, 1400, 0.11 * vol);
        this.playTone(bus, now, "triangle", 420, 190, 0.12, 0.09 * vol);
        break;
      case "NO_AMMO":
        this.playTone(bus, now, "square", 150, 110, 0.08, 0.06 * vol);
        break;
      case "CASTLE_HIT":
        this.playTone(bus, now, "sawtooth", 140, 72, 0.18, 0.14 * vol);
        this.playNoiseBurst(bus, now, 0.12, 480, 0.12 * vol);
        break;
      case "HIT":
        this.playNoiseBurst(bus, now, 0.08, 700, 0.12 * vol);
        break;
      case "KNOCKBACK":
        this.playTone(bus, now, "sine", 520, 960, 0.14, 0.14 * vol);
        this.playNoiseBurst(bus, now, 0.09, 900, 0.12 * vol);
        break;
      case "CRUMBLE":
        this.playNoiseBurst(bus, now, 0.14, 2200, 0.08 * vol);
        break;
      case "WALL_BLOCK":
        this.playTone(bus, now, "square", 180, 120, 0.08, 0.09 * vol);
        break;
      case "WALL_BUILD":
        this.playTone(bus, now, "triangle", 360, 560, 0.14, 0.11 * vol);
        break;
      case "VICTORY":
        this.playTone(bus, now, "triangle", 523, 523, 0.12, 0.12 * vol);
        this.playTone(bus, now + 0.13, "triangle", 659, 659, 0.12, 0.12 * vol);
        this.playTone(bus, now + 0.26, "triangle", 784, 1046, 0.28, 0.14 * vol);
        break;
      case "DEFEAT":
        this.playTone(bus, now, "sawtooth", 290, 210, 0.2, 0.12 * vol);
        this.playTone(bus, now + 0.18, "sawtooth", 210, 130, 0.35, 0.13 * vol);
        break;
      case "STRATEGY_OPEN":
        this.playTone(bus, now, "sine", 660, 392, 0.14, 0.09 * vol);
        this.playTone(bus, now + 0.04, "sine", 494, 294, 0.18, 0.07 * vol);
        this.playNoiseBurst(bus, now, 0.06, 900, 0.03 * vol, "lowpass");
        break;
      case "STRATEGY_CLOSE":
        this.playTone(bus, now, "triangle", 392, 587, 0.09, 0.08 * vol);
        this.playTone(bus, now + 0.045, "triangle", 587, 784, 0.1, 0.07 * vol);
        break;
      case "SLOT_ASSIGN":
        this.playTone(bus, now, "triangle", 290, 440, 0.08, 0.1 * vol);
        this.playNoiseBurst(bus, now, 0.035, 1350, 0.08 * vol, "bandpass", 2.2);
        break;
      case "UI_TOGGLE":
        this.playTone(bus, now, "sine", 520, 680, 0.05, 0.06 * vol);
        break;
      case "SPECIAL_READY":
        this.playTone(bus, now, "triangle", 784, 784, 0.09, 0.1 * vol);
        this.playTone(bus, now + 0.06, "triangle", 1175, 1175, 0.13, 0.09 * vol);
        this.playTone(bus, now + 0.09, "sine", 1568, 1568, 0.16, 0.05 * vol);
        break;
      case "EXPLOSIVE_DETONATE":
        this.playTone(bus, now, "sine", 185, 42, 0.3, 0.22 * vol);
        this.playNoiseBurst(bus, now, 0.42, 320, 0.18 * vol, "bandpass", 0.9);
        this.playNoiseBurst(bus, now + 0.03, 0.24, 2800, 0.09 * vol, "highpass");
        this.playTone(bus, now, "sawtooth", 110, 55, 0.12, 0.1 * vol);
        break;
      case "PUPPY_CHOMP":
        this.playTone(bus, now, "triangle", 620, 940, 0.06, 0.08 * vol);
        this.playTone(bus, now + 0.055, "triangle", 940, 710, 0.06, 0.07 * vol);
        this.playNoiseBurst(bus, now + 0.04, 0.055, 1650, 0.09 * vol, "bandpass", 1.8);
        this.playNoiseBurst(bus, now + 0.11, 0.055, 1920, 0.09 * vol, "bandpass", 1.8);
        break;
      case "FLAME_DRONE_JET":
        this.playNoiseBurst(bus, now, 0.34, 650, 0.12 * vol, "lowpass");
        this.playNoiseBurst(bus, now + 0.05, 0.26, 3400, 0.06 * vol, "bandpass", 1.2);
        this.playTone(bus, now, "sawtooth", 92, 86, 0.28, 0.035 * vol);
        break;
      case "GIANT_ICE_SHATTER":
        this.playTone(bus, now, "sine", 145, 38, 0.28, 0.2 * vol);
        this.playTone(bus, now + 0.0, "triangle", 1920, 1640, 0.16, 0.075 * vol);
        this.playTone(bus, now + 0.03, "triangle", 2540, 2180, 0.18, 0.075 * vol);
        this.playTone(bus, now + 0.06, "triangle", 3180, 2720, 0.2, 0.075 * vol);
        this.playTone(bus, now + 0.09, "triangle", 4020, 3480, 0.22, 0.075 * vol);
        this.playNoiseBurst(bus, now, 0.32, 4200, 0.11 * vol, "bandpass", 2.0);
        break;
    }
  }

  private checkCooldownSnd(cue: SoundCue, now: number): boolean {
    const cd =
      cue === "SPECIAL_READY"
        ? 0.25
        : cue === "EXPLOSIVE_DETONATE"
          ? 0.12
          : cue === "PUPPY_CHOMP"
            ? 0.18
            : cue === "FLAME_DRONE_JET"
              ? 0.26
              : cue === "GIANT_ICE_SHATTER"
                ? 0.15
                : 0;
    if (cd <= 0) return true;
    const prev = this.lastPlayedAt.get(cue) ?? -99;
    if (now - prev < cd) return false;
    this.lastPlayedAt.set(cue, now);
    return true;
  }

  private playTone(
    dest: AudioNode,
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
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), startTime + duration);

    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(dest);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playNoiseBurst(
    dest: AudioNode,
    startTime: number,
    duration: number,
    filterFreq: number,
    volume: number,
    filterType: BiquadFilterType = "bandpass",
    q = 1.0
  ): void {
    if (!this.ctx) return;
    const sampleCount = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    filter.Q.value = q;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
    src.start(startTime);
  }
}
