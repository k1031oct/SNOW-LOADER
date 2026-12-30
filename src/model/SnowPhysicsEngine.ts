import {
  CarrierState,
  CraftingState,
  SnowballPhase,
  SnowballSpec,
  SnowQualityKind,
  SnowStorage,
} from "./types.js";

/**
 * 雪質・熱圧縮・温度管理・融解/凍結状態遷移エンジン
 *
 * - 保管場所を擦る（RUB_WARM）: 摩擦熱 U_vib と温度が上昇。擦り続けると融点 (1.6℃) で溶ける（hasMelted = true）。
 * - 保管場所をうちわで仰ぐ（FAN_COOL）: 温度が低下。一度溶けた雪が氷点下 (-1.0℃以下) に冷えると凍結して氷（FROZEN_ICE）になる。
 * - 作る係が玉にする際、保管雪の状態（温度＋溶け/凍結履歴）から雪玉の相と品質を算出する。
 */
export class SnowPhysicsEngine {
  /** 氷玉へ相転移する臨界密度（レガシー圧縮API用） */
  public static readonly ICE_DENSITY_THRESHOLD = 1.05;
  /** 適正密度（極上玉）の下限・上限 */
  public static readonly OPTIMAL_DENSITY_MIN = 0.58;
  public static readonly OPTIMAL_DENSITY_MAX = 0.86;
  /** 雪が溶けて濡れ雪（MELTED）へ遷移する温度 (℃) */
  public static readonly MELT_TEMP_C = 1.6;
  /** 溶けた雪が冷やされて氷（FROZEN_ICE）へ凍結する温度 (℃) */
  public static readonly FREEZE_TEMP_C = -1.0;
  /** パウダースノー（低温）境界温度 (℃) */
  public static readonly POWDER_TEMP_C = -3.5;
  /** 個人保管場所の最大貯蔵量 */
  public static readonly DEFAULT_STORAGE_CAPACITY = 100;

  private nextBallId = 1;

  /** 空の運搬雪（プレイヤーが手元に持つ生雪）を生成する */
  public createEmptyCarrier(ambientTempC: number, ambientHumidity: number): CarrierState {
    return {
      hasSnow: false,
      snowAmount: 0,
      temperatureC: ambientTempC,
      humidity: ambientHumidity,
      snowKind: this.classifySnowKind(ambientTempC, ambientHumidity),
    };
  }

  /** フィールドのセルから採取した雪を運搬雪へ加重平均で追加する */
  public addScoopedToCarrier(
    carrier: CarrierState,
    amount: number,
    temperatureC: number,
    humidity: number
  ): number {
    if (amount <= 0) return 0;
    const prevAmount = carrier.snowAmount;
    const addable = Math.min(100 - prevAmount, amount);
    if (addable <= 0) return 0;

    const nextAmount = prevAmount + addable;
    carrier.temperatureC =
      prevAmount <= 0.1
        ? temperatureC
        : (carrier.temperatureC * prevAmount + temperatureC * addable) / nextAmount;
    carrier.humidity =
      prevAmount <= 0.1
        ? humidity
        : (carrier.humidity * prevAmount + humidity * addable) / nextAmount;
    carrier.snowAmount = nextAmount;
    carrier.hasSnow = nextAmount >= 5;
    carrier.snowKind = this.classifySnowKind(carrier.temperatureC, carrier.humidity);
    return addable;
  }

  /** クラスメイト1人分の個人保管場所を初期化する */
  public createStorage(
    temperatureC: number,
    humidity: number,
    initialAmount = 0
  ): SnowStorage {
    const storage: SnowStorage = {
      snowAmount: clampPhysics(initialAmount, 0, SnowPhysicsEngine.DEFAULT_STORAGE_CAPACITY),
      maxCapacity: SnowPhysicsEngine.DEFAULT_STORAGE_CAPACITY,
      temperatureC,
      humidity: clampPhysics(humidity, 0.1, 0.98),
      vibrationEnergy: 0,
      hasMelted: initialAmount > 0 && temperatureC >= SnowPhysicsEngine.MELT_TEMP_C,
      moistureState: "PACKABLE",
    };
    this.updateStorageMoistureState(storage);
    return storage;
  }

  /**
   * 採取した生雪を個人保管場所へ投入する（温湿度を加重平均し、融解履歴を自然に継承）
   */
  public depositToStorage(
    storage: SnowStorage,
    amount: number,
    temperatureC: number,
    humidity: number
  ): number {
    if (amount <= 0) return 0;
    const free = Math.max(0, storage.maxCapacity - storage.snowAmount);
    const deposited = Math.min(free, amount);
    if (deposited <= 0) return 0;

    const prevAmount = storage.snowAmount;
    const nextAmount = prevAmount + deposited;
    if (prevAmount < 2) {
      storage.temperatureC = temperatureC;
      storage.humidity = clampPhysics(humidity, 0.1, 0.98);
      storage.vibrationEnergy = 0;
      storage.hasMelted = temperatureC >= SnowPhysicsEngine.MELT_TEMP_C;
    } else {
      storage.temperatureC =
        (storage.temperatureC * prevAmount + temperatureC * deposited) / nextAmount;
      storage.humidity = clampPhysics(
        (storage.humidity * prevAmount + humidity * deposited) / nextAmount,
        0.1,
        0.98
      );
      // 既存が溶けていて既存量 >= 投入量なら溶け履歴を維持、投入後の平均が融点以上なら溶ける
      if (storage.temperatureC >= SnowPhysicsEngine.MELT_TEMP_C) {
        storage.hasMelted = true;
      } else if (storage.hasMelted && prevAmount < deposited) {
        storage.hasMelted = temperatureC >= SnowPhysicsEngine.MELT_TEMP_C;
      }
    }

    storage.snowAmount = nextAmount;
    this.updateStorageMoistureState(storage);
    return deposited;
  }

  /**
   * 保管場所を「擦る」操作：摩擦熱 U_vib と温度が上昇し、擦り続けると雪が溶ける
   */
  public rubStorage(storage: SnowStorage, intensity: number): { meltedNow: boolean } {
    if (storage.snowAmount <= 0 || intensity <= 0) {
      return { meltedNow: false };
    }
    const prevState = storage.moistureState;
    storage.vibrationEnergy = Math.min(1.5, storage.vibrationEnergy + 0.28 * intensity);
    storage.temperatureC = Math.min(12, storage.temperatureC + 1.5 * intensity);
    storage.humidity = Math.min(0.98, storage.humidity + 0.03 * intensity);
    this.updateStorageMoistureState(storage);
    return {
      meltedNow: prevState !== "MELTED" && storage.moistureState === "MELTED",
    };
  }

  /**
   * 保管場所を「うちわで仰ぐ」操作：温度が低下し、溶けた雪が氷点下まで冷えると凍る（氷になる）
   */
  public fanStorage(storage: SnowStorage, intensity: number): { frozeNow: boolean } {
    if (storage.snowAmount <= 0 || intensity <= 0) {
      return { frozeNow: false };
    }
    const prevState = storage.moistureState;
    storage.temperatureC = Math.max(-15, storage.temperatureC - 1.7 * intensity);
    if (!storage.hasMelted) {
      storage.humidity = Math.max(0.12, storage.humidity - 0.015 * intensity);
    }
    this.updateStorageMoistureState(storage);
    return {
      frozeNow: prevState !== "FROZEN_ICE" && storage.moistureState === "FROZEN_ICE",
    };
  }

  /**
   * 保管場所の環境による緩やかな熱緩和（空のときは外気温湿度へリセット）
   */
  public stepStorageAmbient(
    storage: SnowStorage,
    ambientTempC: number,
    ambientHumidity: number,
    dt: number
  ): void {
    if (storage.snowAmount <= 0) {
      storage.temperatureC = ambientTempC;
      storage.humidity = clampPhysics(ambientHumidity, 0.1, 0.98);
      storage.vibrationEnergy = 0;
      storage.hasMelted = false;
      this.updateStorageMoistureState(storage);
      return;
    }

    const relax = Math.min(1, dt * 0.08);
    storage.temperatureC += (ambientTempC - storage.temperatureC) * relax;
    storage.vibrationEnergy = Math.max(0, storage.vibrationEnergy - 0.03 * dt);
    this.updateStorageMoistureState(storage);
  }

  /**
   * 温度・湿度・摩擦熱・融解履歴から保管場所の水分・相状態を判定する
   */
  public updateStorageMoistureState(storage: SnowStorage): void {
    if (storage.snowAmount <= 0) {
      storage.moistureState =
        this.classifySnowKind(storage.temperatureC, storage.humidity) === "POWDER"
          ? "DRY_POWDER"
          : "PACKABLE";
      return;
    }

    // 融点到達で雪が溶け、溶け履歴が立つ
    if (storage.temperatureC >= SnowPhysicsEngine.MELT_TEMP_C) {
      storage.hasMelted = true;
      storage.moistureState = "MELTED";
      return;
    }

    // 一度溶けた雪を氷点下まで冷ますと凍る（氷玉の正規発生経路）
    if (storage.hasMelted && storage.temperatureC <= SnowPhysicsEngine.FREEZE_TEMP_C) {
      storage.moistureState = "FROZEN_ICE";
      return;
    }

    // 溶けた後の冷却途中：0.4℃未満に冷やせば一時的に適正雪として握れるが、-1.0℃以下まで冷やすと氷化する
    if (storage.hasMelted) {
      storage.moistureState = storage.temperatureC >= 0.4 ? "MELTED" : "PACKABLE";
      return;
    }

    // 未溶解の低温乾燥雪は摩擦熱 U_vib が足りない間はさらさら（崩れ玉になる）
    const kind = this.classifySnowKind(storage.temperatureC, storage.humidity);
    const requiredVib = Math.max(
      0.35,
      0.72 - storage.humidity * 0.6 + Math.max(0, -storage.temperatureC - 4) * 0.03
    );
    if (
      kind === "POWDER" &&
      storage.vibrationEnergy < requiredVib &&
      storage.temperatureC < -2.8
    ) {
      storage.moistureState = "DRY_POWDER";
      return;
    }

    storage.moistureState = "PACKABLE";
  }

  /**
   * 個人保管場所の雪状態から、作る係が生成する雪玉の相・密度・品質を評価する
   */
  public evaluateStorageSnowball(
    storage: SnowStorage
  ): { phase: SnowballPhase; density: number; qualityScore: number } {
    if (storage.snowAmount < 15) {
      return { phase: "CRUMBLE", density: 0.25, qualityScore: 0 };
    }

    switch (storage.moistureState) {
      case "FROZEN_ICE":
        // 反則廃止・最高威力の諸刃玉
        return { phase: "ICE", density: 1.18, qualityScore: 95 };
      case "MELTED":
        // 溶けて水っぽく重すぎる雪玉
        return { phase: "HEAVY", density: 0.96, qualityScore: 46 };
      case "DRY_POWDER":
        // 水分・摩擦熱不足の崩れ玉
        return { phase: "CRUMBLE", density: 0.3, qualityScore: 0 };
      case "PACKABLE": {
        if (
          (storage.temperatureC >= -2.5 && storage.temperatureC <= 1.0) ||
          (storage.vibrationEnergy >= 0.45 && storage.temperatureC <= 1.2)
        ) {
          const closeness = clampPhysics(
            1 - Math.abs(storage.temperatureC + 0.8) / 3.0,
            0,
            1
          );
          return {
            phase: "OPTIMAL",
            density: 0.72,
            qualityScore: Math.round(85 + closeness * 15),
          };
        }
        if (storage.temperatureC < -2.5) {
          return { phase: "LIGHT", density: 0.48, qualityScore: 60 };
        }
        return { phase: "HEAVY", density: 0.9, qualityScore: 56 };
      }
    }
  }

  /**
   * 個人保管場所から雪を消費して雪玉を1つ確定生成する
   */
  public craftSnowballFromStorage(
    storage: SnowStorage,
    consumeAmount = 18
  ): SnowballSpec | null {
    if (storage.snowAmount < consumeAmount) {
      return null;
    }

    const evalResult = this.evaluateStorageSnowball(storage);
    storage.snowAmount = Math.max(0, storage.snowAmount - consumeAmount);
    if (storage.snowAmount < 0.5) {
      storage.snowAmount = 0;
      storage.hasMelted = false;
      storage.vibrationEnergy = 0;
    }
    this.updateStorageMoistureState(storage);

    return this.buildSpec(
      evalResult.phase,
      evalResult.density,
      evalResult.qualityScore,
      "MAKER",
      1.0
    );
  }

  /** 気温・湿度から雪質区分を判定する */
  public classifySnowKind(temperatureC: number, humidity: number): SnowQualityKind {
    if (temperatureC <= SnowPhysicsEngine.POWDER_TEMP_C || humidity <= 0.42) {
      return "POWDER";
    }
    if (temperatureC >= 0.8 || humidity >= 0.72) {
      return "WET";
    }
    return "STANDARD";
  }

  /** 空の手元作業状態を生成する（レガシー互換 API） */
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

  /** かき集めた雪を手元の作業状態へ加重平均で追加する（レガシー互換 API） */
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
      state.density = 0.22 + state.humidity * 0.14;
      const evalResult = this.evaluateState(state);
      state.previewPhase = evalResult.phase;
      state.previewQuality = evalResult.qualityScore;
    }
  }

  /** 長押しによる圧縮と摩擦熱 U_vib の時間発展を演算する（レガシー互換 API） */
  public stepCompression(state: CraftingState, dt: number): void {
    if (!state.hasSnow || !state.isCompressing) {
      return;
    }

    state.compressSec += dt;
    const kind = this.classifySnowKind(state.temperatureC, state.humidity);
    state.snowKind = kind;

    const frictionRate = kind === "POWDER" ? 0.58 : kind === "STANDARD" ? 0.45 : 0.35;
    state.vibrationEnergy = Math.min(1.5, state.vibrationEnergy + frictionRate * dt);

    const moistureFactor = 0.45 + state.humidity * 1.15;
    const tempFactor = state.temperatureC > 0 ? 1.25 : state.temperatureC < -5 ? 0.72 : 1.0;
    const compressRate = 0.44 * moistureFactor * tempFactor;
    state.density = Math.min(1.45, state.density + compressRate * dt);

    const evalResult = this.evaluateState(state);
    state.previewPhase = evalResult.phase;
    state.previewQuality = evalResult.qualityScore;
  }

  /** 現在の手元状態から相転移結果・品質スコアを評価する（レガシー互換 API） */
  public evaluateState(
    state: Pick<
      CraftingState,
      "temperatureC" | "humidity" | "density" | "vibrationEnergy" | "snowAmount"
    >
  ): { phase: SnowballPhase; qualityScore: number } {
    if (state.snowAmount < 20) {
      return { phase: "CRUMBLE", qualityScore: 0 };
    }

    const kind = this.classifySnowKind(state.temperatureC, state.humidity);
    const iceThreshold =
      kind === "WET"
        ? SnowPhysicsEngine.ICE_DENSITY_THRESHOLD - 0.08
        : SnowPhysicsEngine.ICE_DENSITY_THRESHOLD;
    if (state.density >= iceThreshold) {
      return { phase: "ICE", qualityScore: 95 };
    }

    if (kind === "POWDER") {
      const requiredVib = Math.max(
        0.35,
        0.72 - state.humidity * 0.6 + Math.max(0, -state.temperatureC - 4) * 0.03
      );
      if (state.vibrationEnergy < requiredVib) {
        return { phase: "CRUMBLE", qualityScore: 0 };
      }
    }

    if (state.density < 0.36) {
      return { phase: "CRUMBLE", qualityScore: 0 };
    }

    if (state.density < SnowPhysicsEngine.OPTIMAL_DENSITY_MIN) {
      const ratio = (state.density - 0.36) / (SnowPhysicsEngine.OPTIMAL_DENSITY_MIN - 0.36);
      return {
        phase: "LIGHT",
        qualityScore: Math.round(35 + ratio * 35),
      };
    }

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

    const center = (SnowPhysicsEngine.OPTIMAL_DENSITY_MIN + SnowPhysicsEngine.OPTIMAL_DENSITY_MAX) / 2;
    const halfSpan = (SnowPhysicsEngine.OPTIMAL_DENSITY_MAX - SnowPhysicsEngine.OPTIMAL_DENSITY_MIN) / 2;
    const closeness = 1 - Math.abs(state.density - center) / halfSpan;
    const amountFactor = Math.min(1, state.snowAmount / 65);
    const qualityScore = Math.round(78 + closeness * 22 * amountFactor);

    return {
      phase: "OPTIMAL",
      qualityScore: Math.min(100, Math.max(75, qualityScore)),
    };
  }

  /** 現在の手元状態から SnowballSpec を確定生成する（レガシー互換 API） */
  public finalizeSnowball(
    state: CraftingState,
    source: SnowballSpec["source"] = "PLAYER",
    sizeScale = 1.0
  ): SnowballSpec {
    const { phase, qualityScore } = this.evaluateState(state);
    return this.buildSpec(phase, state.density, qualityScore, source, sizeScale);
  }

  /** 指定パラメータから直接 SnowballSpec を構築する */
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
            : phase === "ICE"
              ? 0.12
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

function clampPhysics(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
