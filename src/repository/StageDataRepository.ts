import { FacilityCatalogItem, FacilityKind, StageConfig } from "../model/types.js";

const HIGH_SCORE_STORAGE_KEY = "snow_loader_high_scores_v1";

/** 雪壁（バリケード）1基の構築に必要な余剰雪コスト */
export const SNOW_WALL_COST = 35;

/**
 * ステージ設定・設備カタログ・ハイスコア永続化を担う Repository
 * （MVVM + Repository パターン準拠）
 */
export class StageDataRepository {
  private readonly stages: StageConfig[] = [
    {
      id: "stage_1_standard",
      order: 1,
      title: "第1戦：標準雪の校庭",
      subtitle: "基本の握りとトスを体得せよ",
      snowKind: "STANDARD",
      ambientTempC: -1.5,
      ambientHumidity: 0.55,
      baseWind: { x: 18, y: 8 },
      blizzardIntensity: 0.25,
      initialSnowDepth: 75,
      initialSnowStock: 60,
      allyCount: 3,
      enemyWaveCount: 7,
      enemyHp: 100,
      enemyThrowInterval: 2.8,
      strategyHint:
        "雪エリアをドラッグでかき集め、長押しで緑の『極上』ゾーンまで握ってから奥の味方へフリックでトス！",
    },
    {
      id: "stage_2_powder_blizzard",
      order: 2,
      title: "第2戦：パウダースノー吹雪",
      subtitle: "氷点下・強風 ― 摩擦熱とストーブで固めろ",
      snowKind: "POWDER",
      ambientTempC: -7.5,
      ambientHumidity: 0.28,
      baseWind: { x: 88, y: 18 },
      blizzardIntensity: 0.85,
      initialSnowDepth: 80,
      initialSnowStock: 90,
      allyCount: 3,
      enemyWaveCount: 9,
      enemyHp: 110,
      enemyThrowInterval: 2.4,
      strategyHint:
        "パウダースノーは水分不足で崩れやすい！長めに握って摩擦熱 U_vib を溜めるか、ミニストーブで周囲を温めよう。",
    },
    {
      id: "stage_3_wet_spring",
      order: 3,
      title: "第3戦：ベチャ雪・春の陣",
      subtitle: "高温多湿 ― 氷玉（反則）を回避せよ",
      snowKind: "WET",
      ambientTempC: 2.2,
      ambientHumidity: 0.86,
      baseWind: { x: -42, y: 10 },
      blizzardIntensity: 0.4,
      initialSnowDepth: 70,
      initialSnowStock: 100,
      allyCount: 3,
      enemyWaveCount: 11,
      enemyHp: 120,
      enemyThrowInterval: 2.1,
      strategyHint:
        "ベチャ雪は一瞬で固まり、握りすぎると『氷玉』になって味方が反則退場！扇風機で冷やして締めるか、短押しで繊細に握ろう。",
    },
  ];

  private readonly facilityCatalog: FacilityCatalogItem[] = [
    {
      kind: "PRESS_MACHINE",
      name: "雪玉製造機",
      description: "周囲の雪から安全・高速に良質な雪玉を自動量産してトス。",
      snowCost: 55,
      intervalSec: 2.5,
    },
    {
      kind: "ROLLING_LANE",
      name: "坂道転がしレーン",
      description: "小雪玉を転がして雪だるま式に大型化！高威力の巨大玉を供給。",
      snowCost: 75,
      intervalSec: 4.4,
    },
    {
      kind: "STOVE",
      name: "ミニストーブ",
      description: "周囲の空間パケットを加温・加湿。パウダースノーの固化を促進。",
      snowCost: 50,
      intervalSec: 0,
    },
    {
      kind: "FAN",
      name: "扇風機",
      description: "周囲の空間パケットを冷却・除湿。ベチャ雪の氷玉化を防止。",
      snowCost: 50,
      intervalSec: 0,
    },
  ];

  private memoryScores: Record<string, number> = {};

  /** 全ステージ一覧を取得する */
  public getStages(): StageConfig[] {
    return this.stages.map((s) => ({ ...s, baseWind: { ...s.baseWind } }));
  }

  /** ID指定でステージ設定を取得する */
  public getStageById(stageId: string): StageConfig {
    const found = this.stages.find((s) => s.id === stageId) ?? this.stages[0];
    return { ...found, baseWind: { ...found.baseWind } };
  }

  /** 兵站設備カタログを取得する */
  public getFacilityCatalog(): FacilityCatalogItem[] {
    return this.facilityCatalog.map((item) => ({ ...item }));
  }

  /** 種別から設備カタログ項目を取得する */
  public getFacilitySpec(kind: FacilityKind): FacilityCatalogItem {
    const found = this.facilityCatalog.find((c) => c.kind === kind);
    if (!found) {
      throw new Error(`未定義の設備種別です: ${kind}`);
    }
    return { ...found };
  }

  /** ステージ別ハイスコア一覧を読み込む */
  public loadHighScores(): Record<string, number> {
    try {
      if (typeof globalThis.localStorage !== "undefined") {
        const raw = globalThis.localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, number>;
          this.memoryScores = { ...parsed };
        }
      }
    } catch {
      // ストレージ利用不可環境ではメモリ保持のみ使用
    }
    return { ...this.memoryScores };
  }

  /** ハイスコアを更新・保存する */
  public saveHighScore(stageId: string, score: number): Record<string, number> {
    const current = this.loadHighScores();
    if (score > (current[stageId] ?? 0)) {
      current[stageId] = score;
      this.memoryScores = current;
      try {
        if (typeof globalThis.localStorage !== "undefined") {
          globalThis.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, JSON.stringify(current));
        }
      } catch {
        // 無視
      }
    }
    return { ...this.memoryScores };
  }
}
