import {
  CraftingState,
  SnowballPhase,
  SnowballSpec,
  SnowQualityKind,
} from "./types.js";

/**
 * 雪質・熱圧縮・相転移物理エンジン（4D_SpaceEngine 相転移演算準拠）
 *
 * - パウダースノー（低温・低湿）: 水分不足のため、長押し摩擦熱 U_vib で表面を融解・再凍結させないと崩れ玉（0点）。
 * - ベチャ雪（高温・高湿）: 圧縮速度が速くすぐ固まるが、臨界密度を超えると「氷玉（凶器）」へ相転移する。
 * - 適正密度（極上玉）: 最適弾道・最大ダメージ・確定ノックバック。
 */
export class SnowPhysicsEngine {
  /** 氷玉へ相転移する臨界密度 */
  public static readonly ICE_DENSITY_THRESHOLD = 1.05;
  /** 適正密度（極上玉）の下限・上限 */
  public static readonly OPTIMAL_DENSITY_MIN = 0.58;
  public static readonly OPTIMAL_DENSITY_MAX = 0.86;

  private nextBallId = 1;

  /** 空の手元作業状態を生成する */
  public createEmptyCraftingState(ambientTempC: number, ambientHumidity: number): CraftingState {
    return {
      hasSnow: false,
      snowAmount: 0,
      temperatureC: ambientTempC,
      humidity: ambientHumidity,
      isCompressing: false,
      compressSec: 0,
      density: 0.2,
      vibrationEnergy: 0,
      previewPhase: "CRUMBLE",
      previewQuality: 0,
      snowKind: this.classifySnowKind(ambientTempC, ambientHumidity),
    };
  }

  /** 気温・湿度から雪質区分を判定する */
  public classifySnowKind(temperatureC: number, humidity: number): SnowQualityKind {
    if (temperatureC <= -3.5 || humidity <= 0.42) {
      return "POWDER";
    }
    if (temperatureC >= 0.8 || humidity >= 0.72) {
      return "WET";
    }
    return "STANDARD";
  }

  /** かき集めた雪を手元の作業状態へ加重平均で追加する */
  public addScoopedSnow(
    state: CraftingState,
    amount: number,
    temperatureC: number,
    humidity: number
  ): void {
    if (amount <= 0) return;
    const prevAmount = state.snowAmount;
    const nextAmount = Math.min(100, prevAmount + amount);
    const total = prevAmount + amount;

    state.temperatureC =
      total > 0 ? (state.temperatureC * prevAmount + temperatureC * amount) / total : temperatureC;
    state.humidity =
      total > 0 ? (state.humidity * prevAmount + humidity * amount) / total : humidity;
    state.snowAmount = nextAmount;
    state.hasSnow = nextAmount >= 20;
    state.snowKind = this.classifySnowKind(state.temperatureC, state.humidity);

    if (!state.isCompressing) {
      // 採取直後の初期密度は湿度に応じて少し異なる
      state.density = 0.22 + state.humidity * 0.14;
      const evalResult = this.evaluateState(state);
      state.previewPhase = evalResult.phase;
      state.previewQuality = evalResult.qualityScore;
    }
  }

  /**
   * 長押しによる圧縮と摩擦熱（内部振動エネルギー U_vib）の時間発展を演算する
   */
  public stepCompression(state: CraftingState, dt: number): void {
    if (!state.hasSnow || !state.isCompressing) {
      return;
    }

    state.compressSec += dt;
    const kind = this.classifySnowKind(state.temperatureC, state.humidity);
    state.snowKind = kind;

    // 1. 摩擦熱・内部振動エネルギー U_vib の蓄積（握り込むことで表面をわずかに融解させる）
    const frictionRate = kind === "POWDER" ? 0.58 : kind === "STANDARD" ? 0.45 : 0.35;
    state.vibrationEnergy = Math.min(1.5, state.vibrationEnergy + frictionRate * dt);

    // 2. 圧縮による密度上昇（ベチャ雪は水分が多く非常に速く締まる、パウダーはゆっくり締まる）
    const moistureFactor = 0.45 + state.humidity * 1.15;
    const tempFactor = state.temperatureC > 0 ? 1.25 : state.temperatureC < -5 ? 0.72 : 1.0;
    const compressRate = 0.44 * moistureFactor * tempFactor;
    state.density = Math.min(1.45, state.density + compressRate * dt);

    // 3. リアルタイム予測評価を更新
    const evalResult = this.evaluateState(state);
    state.previewPhase = evalResult.phase;
    state.previewQuality = evalResult.qualityScore;
  }

  /**
   * 現在の手元状態から相転移結果・品質スコアを評価する
   */
  public evaluateState(state: Pick<
    CraftingState,
    "temperatureC" | "humidity" | "density" | "vibrationEnergy" | "snowAmount"
  >): { phase: SnowballPhase; qualityScore: number } {
    if (state.snowAmount < 20) {
      return { phase: "CRUMBLE", qualityScore: 0 };
    }

    const kind = this.classifySnowKind(state.temperatureC, state.humidity);

    // 1. 氷玉（凶器）相転移判定: 密度が臨界値を超えた場合（ベチャ雪はやや低い密度でも氷化しやすい）
    const iceThreshold =
      kind === "WET"
        ? SnowPhysicsEngine.ICE_DENSITY_THRESHOLD - 0.08
        : SnowPhysicsEngine.ICE_DENSITY_THRESHOLD;
    if (state.density >= iceThreshold) {
      return { phase: "ICE", qualityScore: 0 };
    }

    // 2. パウダースノーの結合判定: 摩擦熱 U_vib が融解再凍結の必要閾値未満なら空中分解（0点）
    if (kind === "POWDER") {
      // 気温が低く湿度が低いほど多くの摩擦熱 U_vib が必要
      const requiredVib = Math.max(0.35, 0.72 - state.humidity * 0.6 + Math.max(0, -state.temperatureC - 4) * 0.03);
      if (state.vibrationEnergy < requiredVib) {
        return { phase: "CRUMBLE", qualityScore: 0 };
      }
    }

    // 3. 未圧縮による崩れ判定
    if (state.density < 0.36) {
      return { phase: "CRUMBLE", qualityScore: 0 };
    }

    // 4. 軽量（崩れ玉手前）
    if (state.density < SnowPhysicsEngine.OPTIMAL_DENSITY_MIN) {
      const ratio =
        (state.density - 0.36) / (SnowPhysicsEngine.OPTIMAL_DENSITY_MIN - 0.36);
      return {
        phase: "LIGHT",
        qualityScore: Math.round(35 + ratio * 35),
      };
    }

    // 5. 過重（氷玉手前）
    if (state.density > SnowPhysicsEngine.OPTIMAL_DENSITY_MAX) {
      const ratio =
        1 -
        (state.density - SnowPhysicsEngine.OPTIMAL_DENSITY_MAX) /
          Math.max(0.05, iceThreshold - SnowPhysicsEngine.OPTIMAL_DENSITY_MAX);
      return {
        phase: "HEAVY",
        qualityScore: Math.round(35 + Math.max(0, ratio) * 35),
      };
    }

    // 6. 適正密度（極上玉）: 中央値 (0.72) に近いほど100点満点
    const center = (SnowPhysicsEngine.OPTIMAL_DENSITY_MIN + SnowPhysicsEngine.OPTIMAL_DENSITY_MAX) / 2;
    const halfSpan = (SnowPhysicsEngine.OPTIMAL_DENSITY_MAX - SnowPhysicsEngine.OPTIMAL_DENSITY_MIN) / 2;
    const closeness = 1 - Math.abs(state.density - center) / halfSpan;
    // 雪量ボーナス（十分にかき集めているほど安定）
    const amountFactor = Math.min(1, state.snowAmount / 65);
    const qualityScore = Math.round(78 + closeness * 22 * amountFactor);

    return {
      phase: "OPTIMAL",
      qualityScore: Math.min(100, Math.max(75, qualityScore)),
    };
  }

  /**
   * 現在の手元状態から戦場へ供給する SnowballSpec を確定生成する
   */
  public finalizeSnowball(
    state: CraftingState,
    source: SnowballSpec["source"] = "PLAYER",
    sizeScale = 1.0
  ): SnowballSpec {
    const { phase, qualityScore } = this.evaluateState(state);
    return this.buildSpec(phase, state.density, qualityScore, source, sizeScale);
  }

  /** 指定パラメータから直接 SnowballSpec を構築する（自動化設備・応急玉用） */
  public buildSpec(
    phase: SnowballPhase,
    density: number,
    qualityScore: number,
    source: SnowballSpec["source"],
    sizeScale = 1.0
  ): SnowballSpec {
    const mass = Math.max(0.12, density * 0.55 * sizeScale);
    const dragCoeff =
      phase === "LIGHT"
        ? 0.85
        : phase === "CRUMBLE"
          ? 1.0
          : phase === "OPTIMAL"
            ? 0.22
            : 0.16;

    return {
      id: `sb_${this.nextBallId++}`,
      phase,
      density,
      mass,
      dragCoeff,
      qualityScore,
      sizeScale,
      source,
    };
  }
}
