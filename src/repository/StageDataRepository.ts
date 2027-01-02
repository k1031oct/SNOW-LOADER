import { normalizeFortressStyleIdFs, STAGE_ENEMY_STYLE_MAP_FS } from "../model/FortressStyleCatalog.js";
import { FacilityCatalogItem, FacilityKind, StageConfig, ThemeMode, UserPrefs } from "../model/types.js";

const HIGH_SCORE_STORAGE_KEY = "snow_loader_power_defense_high_scores_v1";
const PREFS_STORAGE_KEY = "snow_loader_prefs_v1";

const DEFAULT_PREFS_REPO: UserPrefs = {
  themeMode: "system",
  soundMuted: false,
  allyFortressStyle: "BALANCED",
  guideSeen: false,
};

/**
 * クラス対抗ステージ設定・ハイスコア永続化を担う Repository
 * （MVVM + Repository パターン準拠）
 *
 * ※ クラス名（「〇年△組」）および編成人数（4人版 / 5人版）は StageConfig と
 *    createStageConfig() の overrides で自由に差し替え可能。
 */
export class StageDataRepository {
  private readonly stages: StageConfig[] = [
    {
      id: "stage_1_standard",
      order: 1,
      title: "第1戦：3年2組 vs 3年1組",
      subtitle: "標準雪・4人版 ― 役割分担と温度管理の基本",
      allyClassName: "3年2組",
      enemyClassName: "3年1組",
      teamSize: 4,
      castleMaxHp: 240,
      wallBaseMaxHp: 100,
      enemyLogisticsInterval: 2.3,
      snowKind: "STANDARD",
      ambientTempC: -1.5,
      ambientHumidity: 0.55,
      baseWind: { x: 18, y: 8 },
      blizzardIntensity: 0.25,
      initialSnowDepth: 82,
      strategyHint:
        "雪を集めて『作る係』『壁作り』『壁強化』へ配ろう。溶かしてから冷ますと最強・諸刃の『氷玉』が作れる！",
      enemyFortressStyle: STAGE_ENEMY_STYLE_MAP_FS.stage_1_standard,
      enemyAutoSpecial: false,
    },
    {
      id: "stage_2_powder_blizzard",
      order: 2,
      title: "第2戦：3年2組 vs 3年3組",
      subtitle: "パウダースノー吹雪・5人版 ― 擦って温めろ！",
      allyClassName: "3年2組",
      enemyClassName: "3年3組",
      teamSize: 5,
      castleMaxHp: 280,
      wallBaseMaxHp: 110,
      enemyLogisticsInterval: 1.9,
      snowKind: "POWDER",
      ambientTempC: -7.5,
      ambientHumidity: 0.28,
      baseWind: { x: 88, y: 18 },
      blizzardIntensity: 0.85,
      initialSnowDepth: 84,
      strategyHint:
        "氷点下のさらさら雪はそのままでは崩れ玉になる！保管場所を『擦って』摩擦熱と温度を上げて固めよう。",
      enemyFortressStyle: STAGE_ENEMY_STYLE_MAP_FS.stage_2_powder_blizzard,
      enemyAutoSpecial: false,
    },
    {
      id: "stage_3_wet_spring",
      order: 3,
      title: "第3戦：3年2組 vs 3年4組",
      subtitle: "ベチャ雪春の陣・5人版 ― うちわで冷まして凍結！",
      allyClassName: "3年2組",
      enemyClassName: "3年4組",
      teamSize: 5,
      castleMaxHp: 300,
      wallBaseMaxHp: 120,
      enemyLogisticsInterval: 1.7,
      snowKind: "WET",
      ambientTempC: 2.2,
      ambientHumidity: 0.86,
      baseWind: { x: -42, y: 10 },
      blizzardIntensity: 0.4,
      initialSnowDepth: 78,
      strategyHint:
        "高温多湿の雪は溶けて重くなりやすい！うちわで適度に冷やせば極上玉、-1℃以下まで冷やせば諸刃の氷玉になる！",
      enemyFortressStyle: STAGE_ENEMY_STYLE_MAP_FS.stage_3_wet_spring,
      enemyAutoSpecial: false,
    },
  ];

  /**
   * G3 方針により本ラウンドでは UI・ゲームループから無効化されている旧設備カタログ（コード保持）
   */
  private readonly facilityCatalog: FacilityCatalogItem[] = [
    {
      kind: "PRESS_MACHINE",
      name: "雪玉製造機（旧）",
      description: "G3 方針で無効化済み。後継は『作る係』のクラスメイト。",
      snowCost: 55,
      intervalSec: 2.5,
    },
    {
      kind: "ROLLING_LANE",
      name: "坂道転がしレーン（旧）",
      description: "G3 方針で無効化済み。",
      snowCost: 75,
      intervalSec: 4.4,
    },
    {
      kind: "STOVE",
      name: "ミニストーブ（旧）",
      description: "G3 方針で無効化済み。後継は保管場所を『擦る』操作。",
      snowCost: 50,
      intervalSec: 0,
    },
    {
      kind: "FAN",
      name: "扇風機（旧）",
      description: "G3 方針で無効化済み。後継は保管場所を『うちわで仰ぐ』操作。",
      snowCost: 50,
      intervalSec: 0,
    },
  ];

  private memoryScores: Record<string, number> = {};
  private memoryPrefs: UserPrefs = { ...DEFAULT_PREFS_REPO };

  /** 全ステージ一覧を取得する */
  public getStages(): StageConfig[] {
    return this.stages.map((s) => ({ ...s, baseWind: { ...s.baseWind } }));
  }

  /** ID指定でステージ設定を取得する */
  public getStageById(stageId: string): StageConfig {
    const found = this.stages.find((s) => s.id === stageId) ?? this.stages[0];
    return { ...found, baseWind: { ...found.baseWind } };
  }

  /**
   * クラス名や編成人数（4人版／5人版）などを部分差し替えしてステージ設定を生成する
   */
  public createStageConfig(
    stageId: string,
    overrides?: Partial<StageConfig>
  ): StageConfig {
    const base = this.getStageById(stageId);
    if (!overrides) return base;
    return {
      ...base,
      ...overrides,
      baseWind: overrides.baseWind ? { ...overrides.baseWind } : { ...base.baseWind },
    };
  }

  /** 旧設備カタログを取得する（G3 方針により本ラウンドでは未使用・互換保持） */
  public getFacilityCatalog(): FacilityCatalogItem[] {
    return this.facilityCatalog.map((item) => ({ ...item }));
  }

  /** 種別から旧設備カタログ項目を取得する（G3 方針により本ラウンドでは未使用・互換保持） */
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

  /** ユーザー設定（テーマ・ミュート・既定自陣スタイル・初回ガイド視聴済み）を読み込む */
  public loadPrefs(): UserPrefs {
    try {
      if (typeof globalThis.localStorage !== "undefined") {
        const raw = globalThis.localStorage.getItem(PREFS_STORAGE_KEY);
        if (raw) {
          const p = JSON.parse(raw) as Partial<UserPrefs>;
          this.memoryPrefs = {
            themeMode: normalizeThemeModeRepo(p.themeMode),
            soundMuted: Boolean(p.soundMuted),
            allyFortressStyle: normalizeFortressStyleIdFs(p.allyFortressStyle),
            guideSeen: Boolean(p.guideSeen),
          };
        }
      }
    } catch {
      // ストレージ利用不可・破損JSON時はメモリ値/既定値へフォールバック
    }
    return { ...this.memoryPrefs };
  }

  /** ユーザー設定を部分更新して永続化する */
  public savePrefs(patch: Partial<UserPrefs>): UserPrefs {
    const cur = this.loadPrefs();
    const next: UserPrefs = {
      themeMode: patch.themeMode !== undefined ? normalizeThemeModeRepo(patch.themeMode) : cur.themeMode,
      soundMuted: patch.soundMuted !== undefined ? Boolean(patch.soundMuted) : cur.soundMuted,
      allyFortressStyle:
        patch.allyFortressStyle !== undefined
          ? normalizeFortressStyleIdFs(patch.allyFortressStyle)
          : cur.allyFortressStyle,
      guideSeen: patch.guideSeen !== undefined ? Boolean(patch.guideSeen) : cur.guideSeen,
    };
    this.memoryPrefs = next;
    try {
      if (typeof globalThis.localStorage !== "undefined") {
        globalThis.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // 無視
    }
    return { ...next };
  }
}

function normalizeThemeModeRepo(value: unknown): ThemeMode {
  if (value === "light" || value === "dark" || value === "system") {
    return value;
  }
  return "system";
}
