import { FORTRESS_STYLE_ORDER_FS, getFortressStyleFs } from "../model/FortressStyleCatalog.js";
import { FortressStyleId, GameUiState, ThemeMode } from "../model/types.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";

export type SecondaryOverlayKind = "none" | "guide" | "settings" | "credits";

/**
 * 起動ローディング・操作ガイド（初回表示＋任意再表示）・設定メニュー・
 * クレジット/ライセンス/AI開示・WebGL2エラーフォールバックを管理するサブオーバーレイ View
 */
export class SecondaryOverlaysView {
  private readonly loadingEl: HTMLElement;
  private readonly guideEl: HTMLElement;
  private readonly settingsEl: HTMLElement;
  private readonly creditsEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly errorMsgEl: HTMLElement;
  private readonly settingsThemeGroupEl: HTMLElement;
  private readonly settingsMuteBtn: HTMLButtonElement;
  private readonly settingsStyleGroupEl: HTMLElement;

  private activeKind: SecondaryOverlayKind = "none";
  private autoGuideChecked = false;
  private readonly suppressAutoGuide: boolean;

  constructor(private readonly viewModel: GameViewModel) {
    this.loadingEl = mustElOv("loading-overlay");
    this.guideEl = mustElOv("guide-overlay");
    this.settingsEl = mustElOv("settings-overlay");
    this.creditsEl = mustElOv("credits-overlay");
    this.errorEl = mustElOv("webgl-error-overlay");
    this.errorMsgEl = mustElOv("webgl-error-message");
    this.settingsThemeGroupEl = mustElOv("settings-theme-group");
    this.settingsMuteBtn = mustElOv("btn-settings-mute") as HTMLButtonElement;
    this.settingsStyleGroupEl = mustElOv("settings-style-group");

    const params =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
    this.suppressAutoGuide = params.get("bench") === "1" || params.get("skipGuide") === "1";

    this.buildSettingsControlsOv();
    this.bindButtonsOv();
  }

  public getActiveKind(): SecondaryOverlayKind {
    return this.activeKind;
  }

  public setLoadingVisible(visible: boolean): void {
    this.loadingEl.classList.toggle("hidden", !visible);
  }

  public showWebglError(message: string): void {
    this.loadingEl.classList.add("hidden");
    this.errorMsgEl.textContent = message;
    this.errorEl.classList.remove("hidden");
  }

  public open(kind: SecondaryOverlayKind): void {
    this.activeKind = kind;
    this.guideEl.classList.toggle("hidden", kind !== "guide");
    this.settingsEl.classList.toggle("hidden", kind !== "settings");
    this.creditsEl.classList.toggle("hidden", kind !== "credits");
    if (kind !== "none" && document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // 無視
      }
    }
    this.syncBodyModeOv(this.viewModel.getUiState());
  }

  public closeActive(): boolean {
    if (this.activeKind === "none") return false;
    if (this.activeKind === "guide") {
      this.viewModel.markGuideSeen();
    }
    this.open("none");
    return true;
  }

  public render(state: GameUiState): void {
    // テーマ適用（単一正本 prefs.themeMode）
    document.documentElement.dataset.theme = state.prefs.themeMode;

    // 初回起動時のみ操作ガイドを自動表示（?bench=1 / ?skipGuide=1 時は抑止）
    if (!this.autoGuideChecked && state.phase === "TITLE") {
      this.autoGuideChecked = true;
      if (!this.suppressAutoGuide && !state.prefs.guideSeen) {
        this.open("guide");
      }
    }

    // 設定画面の選択状態同期
    this.settingsThemeGroupEl
      .querySelectorAll<HTMLButtonElement>("button[data-theme-opt]")
      .forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.themeOpt === state.prefs.themeMode);
      });
    this.settingsMuteBtn.textContent = state.soundMuted ? "ミュート: ON（消音）" : "ミュート: OFF（有効）";
    this.settingsMuteBtn.classList.toggle("active", state.soundMuted);
    this.settingsStyleGroupEl
      .querySelectorAll<HTMLButtonElement>("button[data-style-opt]")
      .forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.styleOpt === state.prefs.allyFortressStyle);
      });

    this.syncBodyModeOv(state);
  }

  private syncBodyModeOv(state: GameUiState): void {
    if (this.activeKind !== "none") {
      document.body.dataset.mode = this.activeKind;
      return;
    }
    if (state.phase === "PLAYING" && state.strategyOpen) {
      document.body.dataset.mode = "strategy";
      return;
    }
    document.body.dataset.mode =
      state.phase === "VICTORY" || state.phase === "GAME_OVER"
        ? "result"
        : state.phase.toLowerCase();
  }

  private bindButtonsOv(): void {
    mustElOv("btn-guide-close").addEventListener("click", () => {
      this.viewModel.markGuideSeen();
      this.open("none");
    });
    mustElOv("btn-settings-close").addEventListener("click", () => {
      this.open("none");
    });
    mustElOv("btn-credits-close").addEventListener("click", () => {
      this.open("none");
    });
    mustElOv("btn-settings-to-guide").addEventListener("click", () => {
      this.open("guide");
    });
    mustElOv("btn-settings-to-credits").addEventListener("click", () => {
      this.open("credits");
    });
    mustElOv("btn-webgl-reload").addEventListener("click", () => {
      window.location.reload();
    });
    this.settingsMuteBtn.addEventListener("click", () => {
      this.viewModel.toggleMute();
    });
  }

  private buildSettingsControlsOv(): void {
    const themes: Array<{ id: ThemeMode; label: string }> = [
      { id: "system", label: "自動" },
      { id: "dark", label: "暗" },
      { id: "light", label: "明" },
    ];
    this.settingsThemeGroupEl.innerHTML = themes
      .map(
        (t) =>
          `<button class="size-btn" type="button" data-theme-opt="${t.id}">${t.label}</button>`
      )
      .join("");
    this.settingsThemeGroupEl
      .querySelectorAll<HTMLButtonElement>("button[data-theme-opt]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const mode = btn.dataset.themeOpt as ThemeMode;
          this.viewModel.updatePrefs({ themeMode: mode });
        });
      });

    this.settingsStyleGroupEl.innerHTML = FORTRESS_STYLE_ORDER_FS.map((id) => {
      const s = getFortressStyleFs(id);
      return `<button class="size-btn" type="button" data-style-opt="${id}">${s.shortName}</button>`;
    }).join("");
    this.settingsStyleGroupEl
      .querySelectorAll<HTMLButtonElement>("button[data-style-opt]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const styleId = btn.dataset.styleOpt as FortressStyleId;
          this.viewModel.setAllyFortressStyle(styleId);
        });
      });
  }
}

function mustElOv(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`必須DOM要素が見つかりません: #${id}`);
  return el;
}
