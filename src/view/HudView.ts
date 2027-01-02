import { FORTRESS_STYLE_ORDER_FS, getFortressStyleFs } from "../model/FortressStyleCatalog.js";
import {
  CastleWallSection,
  FortressStyleId,
  GameUiState,
  PlayerTool,
  TeamSizeVariant,
  ThemeMode,
} from "../model/types.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";
import { SecondaryOverlaysView } from "./SecondaryOverlaysView.js";
import { SpecialStripView } from "./SpecialStripView.js";
import { StrategyOverlayView } from "./StrategyOverlayView.js";

const THEME_ORDER_HUD: ThemeMode[] = ["system", "dark", "light"];

/**
 * 一人称視点 HUD・城壁3区画ステータス表示・同寸4ボックスボトムメニュー・
 * 必殺技ストリップ・戦略画面・タイトル/設定/ガイド/クレジット/リザルトを統括する DOM View
 * （docs/team/DESIGN.md 準拠：鋭角・枠線なし色面・情報最小限・ミニマップなし）
 */
export class HudView {
  public readonly secondary: SecondaryOverlaysView;
  private readonly strategyView: StrategyOverlayView;
  private readonly specialStrip: SpecialStripView;

  private readonly titleOverlay: HTMLElement;
  private readonly resultOverlay: HTMLElement;
  private readonly stageCardsEl: HTMLElement;
  private readonly teamSizeToggleEl: HTMLElement;
  private readonly fortressStyleToggleEl: HTMLElement;
  private readonly hudStageName: HTMLElement;
  private readonly hudTime: HTMLElement;
  private readonly hudScore: HTMLElement;
  private readonly enemyCastleLabel: HTMLElement;
  private readonly enemyCastleBar: HTMLElement;
  private readonly allyCastleLabel: HTMLElement;
  private readonly allyCastleBar: HTMLElement;
  private readonly enemyWallSlotsEl: HTMLElement;
  private readonly allyWallSlotsEl: HTMLElement;
  private readonly toolbarEl: HTMLElement;
  private readonly noticeListEl: HTMLElement;
  private readonly resultTitleEl: HTMLElement;
  private readonly resultReasonEl: HTMLElement;
  private readonly resultTableEl: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly themeBtn: HTMLButtonElement;

  private lastPhase = "";
  private lastTool = "";
  private lastOverrideKey = "";
  private lastStyleKey = "";

  constructor(private readonly viewModel: GameViewModel) {
    this.secondary = new SecondaryOverlaysView(viewModel);
    this.strategyView = new StrategyOverlayView(viewModel, (kind) => this.secondary.open(kind));
    this.specialStrip = new SpecialStripView(viewModel);

    this.titleOverlay = mustElHud("title-overlay");
    this.resultOverlay = mustElHud("result-overlay");
    this.stageCardsEl = mustElHud("stage-cards");
    this.teamSizeToggleEl = mustElHud("team-size-toggle");
    this.fortressStyleToggleEl = mustElHud("fortress-style-toggle");
    this.hudStageName = mustElHud("hud-stage-name");
    this.hudTime = mustElHud("hud-time");
    this.hudScore = mustElHud("hud-score");
    this.enemyCastleLabel = mustElHud("enemy-castle-label");
    this.enemyCastleBar = mustElHud("enemy-castle-bar");
    this.allyCastleLabel = mustElHud("ally-castle-label");
    this.allyCastleBar = mustElHud("ally-castle-bar");
    this.enemyWallSlotsEl = mustElHud("enemy-wall-slots");
    this.allyWallSlotsEl = mustElHud("ally-wall-slots");
    this.toolbarEl = mustElHud("tool-bar");
    this.noticeListEl = mustElHud("notice-list");
    this.resultTitleEl = mustElHud("result-title");
    this.resultReasonEl = mustElHud("result-reason");
    this.resultTableEl = mustElHud("result-table");
    this.muteBtn = mustElHud("btn-mute") as HTMLButtonElement;
    this.themeBtn = mustElHud("btn-theme") as HTMLButtonElement;

    this.bindStaticButtons();
    this.buildTeamSizeToggle();
    this.buildFortressStyleToggle();
    this.buildToolbar();
  }

  /** GameUiState の変化を DOM へ反映する */
  public render(state: GameUiState): void {
    const mode = state.prefs.themeMode;
    this.themeBtn.textContent =
      mode === "system" ? "テーマ: 自動" : mode === "dark" ? "テーマ: 暗" : "テーマ: 明";

    const overrideKey = String(state.teamSizeOverride ?? "default");
    if (this.lastOverrideKey !== overrideKey) {
      this.lastOverrideKey = overrideKey;
      this.teamSizeToggleEl
        .querySelectorAll<HTMLButtonElement>("button[data-team-size]")
        .forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.teamSize === overrideKey);
        });
      if (state.phase === "TITLE") {
        this.renderStageCards(state);
      }
    }

    if (this.lastStyleKey !== state.allyFortressStyle) {
      this.lastStyleKey = state.allyFortressStyle;
      this.fortressStyleToggleEl
        .querySelectorAll<HTMLButtonElement>("button[data-fortress-style]")
        .forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.fortressStyle === state.allyFortressStyle);
        });
    }

    if (this.lastPhase !== state.phase) {
      this.lastPhase = state.phase;
      this.titleOverlay.classList.toggle("hidden", state.phase !== "TITLE");
      this.resultOverlay.classList.toggle(
        "hidden",
        state.phase !== "VICTORY" && state.phase !== "GAME_OVER"
      );

      if (state.phase === "TITLE") {
        this.renderStageCards(state);
      } else if (state.phase === "VICTORY" || state.phase === "GAME_OVER") {
        if (document.pointerLockElement) {
          try {
            document.exitPointerLock();
          } catch {
            // 無視
          }
        }
        this.renderResult(state);
      }
    }

    // 上部ミニマル情報
    const allyStName = getFortressStyleFs(state.allyFortressStyle).shortName;
    const enemyStName = getFortressStyleFs(state.enemyFortressStyle).shortName;
    this.hudStageName.textContent = `${state.allyCastle.className}[${allyStName}] vs ${state.enemyCastle.className}[${enemyStName}]（${state.teamSize}人）`;
    this.hudTime.textContent = `${state.elapsedSec.toFixed(1)}s`;
    this.hudScore.textContent = `${state.scoreBreakdown.totalScore} pt`;
    this.muteBtn.textContent = state.soundMuted ? "音 OFF" : "音 ON";

    // 城耐久＆要塞化段階＆城壁3区画ステータス HUD
    const enemyRatio = Math.max(0, Math.min(100, (state.enemyCastle.hp / Math.max(1, state.enemyCastle.maxHp)) * 100));
    this.enemyCastleLabel.textContent = `敵 S${state.enemyFortressStage} ${state.enemyCastle.className} ${Math.ceil(state.enemyCastle.hp)}/${state.enemyCastle.maxHp}`;
    this.enemyCastleBar.style.width = `${enemyRatio}%`;

    const allyRatio = Math.max(0, Math.min(100, (state.allyCastle.hp / Math.max(1, state.allyCastle.maxHp)) * 100));
    this.allyCastleLabel.textContent = `自 S${state.allyFortressStage} ${state.allyCastle.className} ${Math.ceil(state.allyCastle.hp)}/${state.allyCastle.maxHp}`;
    this.allyCastleBar.style.width = `${allyRatio}%`;

    this.enemyWallSlotsEl.innerHTML = renderWallSlotHtml(state.enemyWalls, "ENEMY");
    this.allyWallSlotsEl.innerHTML = renderWallSlotHtml(state.allyWalls, "ALLY");

    // 必殺技ストリップ（.special-btn）
    this.specialStrip.render(state);

    // 同寸4ボックスボトムメニュー（.tool-btn 4個厳密維持）
    if (this.lastTool !== state.selectedTool) {
      this.lastTool = state.selectedTool;
      this.toolbarEl.querySelectorAll<HTMLButtonElement>("button[data-tool]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tool === state.selectedTool);
      });
    }

    const ammoCount = this.viewModel.getAvailableAmmoCount();
    const scoopSummary = state.carrier.hasSnow
      ? `運搬 ${Math.round(state.carrier.snowAmount)}・${state.carrier.temperatureC.toFixed(1)}℃`
      : "雪0 / 採取可";
    const heldLabel = state.player.heldBall
      ? `装填${ammoCount}・${shortPhaseHud(state.player.heldBall.phase)}`
      : `残弾 ${ammoCount}`;

    this.setToolSummary("SCOOP_AND_DISTRIBUTE", scoopSummary);
    this.setToolSummary("RUB_WARM", "加温・1.6℃融解");
    this.setToolSummary("FAN_COOL", "冷却・-1℃氷結");
    this.setToolSummary("AIM_THROW", heldLabel);

    this.noticeListEl.innerHTML = state.notifications
      .slice(0, 3)
      .map((n) => `<div class="notice notice-${n.tone.toLowerCase()}">${escapeHtmlHud(n.text)}</div>`)
      .join("");

    // 戦略画面＆サブオーバーレイ描画
    this.strategyView.render(state);
    this.secondary.render(state);
  }

  private setToolSummary(tool: PlayerTool, text: string): void {
    const el = this.toolbarEl.querySelector(`[data-tool-summary="${tool}"]`);
    if (el) el.textContent = text;
  }

  private bindStaticButtons(): void {
    mustElHud("btn-back-title").addEventListener("click", () => {
      this.viewModel.returnToTitle();
    });
    mustElHud("btn-retry").addEventListener("click", () => {
      const current = this.viewModel.getUiState();
      this.viewModel.startStage(current.stage.id);
    });
    mustElHud("btn-result-title").addEventListener("click", () => {
      this.viewModel.returnToTitle();
    });
    this.muteBtn.addEventListener("click", () => {
      this.viewModel.toggleMute();
    });
    this.themeBtn.addEventListener("click", () => {
      const cur = this.viewModel.getUiState().prefs.themeMode;
      const idx = THEME_ORDER_HUD.indexOf(cur);
      this.viewModel.updatePrefs({ themeMode: THEME_ORDER_HUD[(idx + 1) % THEME_ORDER_HUD.length] });
    });
    mustElHud("btn-strategy").addEventListener("click", () => {
      this.viewModel.toggleStrategyOpen();
    });
    mustElHud("btn-settings").addEventListener("click", () => {
      this.secondary.open(this.secondary.getActiveKind() === "settings" ? "none" : "settings");
    });
    mustElHud("btn-guide").addEventListener("click", () => {
      this.secondary.open(this.secondary.getActiveKind() === "guide" ? "none" : "guide");
    });
    mustElHud("btn-title-guide").addEventListener("click", () => {
      this.secondary.open("guide");
    });
    mustElHud("btn-title-settings").addEventListener("click", () => {
      this.secondary.open("settings");
    });
    mustElHud("btn-title-credits").addEventListener("click", () => {
      this.secondary.open("credits");
    });
  }

  private buildFortressStyleToggle(): void {
    this.fortressStyleToggleEl.innerHTML = FORTRESS_STYLE_ORDER_FS.map((id) => {
      const s = getFortressStyleFs(id);
      return `
        <button class="style-btn" type="button" data-fortress-style="${id}">
          <span class="style-btn-name">${escapeHtmlHud(s.shortName)}型</span>
          <span class="style-btn-sub">${escapeHtmlHud(s.summary)}</span>
        </button>
      `;
    }).join("");

    this.fortressStyleToggleEl
      .querySelectorAll<HTMLButtonElement>("button[data-fortress-style]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const styleId = btn.dataset.fortressStyle as FortressStyleId;
          this.viewModel.setAllyFortressStyle(styleId);
        });
      });
  }

  private buildTeamSizeToggle(): void {
    const options: Array<{ key: string; label: string; value: TeamSizeVariant | null }> = [
      { key: "default", label: "標準", value: null },
      { key: "4", label: "4人版", value: 4 },
      { key: "5", label: "5人版", value: 5 },
    ];
    this.teamSizeToggleEl.innerHTML = options
      .map(
        (opt) =>
          `<button class="size-btn" type="button" data-team-size="${opt.key}">${escapeHtmlHud(opt.label)}</button>`
      )
      .join("");

    this.teamSizeToggleEl
      .querySelectorAll<HTMLButtonElement>("button[data-team-size]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const raw = btn.dataset.teamSize;
          if (raw === "4") this.viewModel.setTeamSizeOverride(4);
          else if (raw === "5") this.viewModel.setTeamSizeOverride(5);
          else this.viewModel.setTeamSizeOverride(null);
        });
      });
  }

  private buildToolbar(): void {
    const tools: Array<{ id: PlayerTool; label: string; tip: string }> = [
      {
        id: "SCOOP_AND_DISTRIBUTE",
        label: "[1] 雪かき・配布",
        tip: "雪セルを見て採取し、保管木箱を見て配布",
      },
      {
        id: "RUB_WARM",
        label: "[2] こする",
        tip: "保管木箱を見て加温・融解（1.6℃以上）",
      },
      {
        id: "FAN_COOL",
        label: "[3] 扇ぐ",
        tip: "保管木箱を見て冷却・溶けた雪を-1℃以下で氷結",
      },
      {
        id: "AIM_THROW",
        label: "[4] 投げる",
        tip: "長押しチャージで強弱投擲（右クリック / Space / F でも可）",
      },
    ];

    this.toolbarEl.innerHTML = tools
      .map(
        (t) => `
        <button class="tool-btn" type="button" data-tool="${t.id}" title="${escapeHtmlHud(t.tip)}">
          <span class="tool-label">${escapeHtmlHud(t.label)}</span>
          <span class="tool-summary" data-tool-summary="${t.id}">-</span>
        </button>`
      )
      .join("");

    this.toolbarEl.querySelectorAll<HTMLButtonElement>("button[data-tool]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tool = btn.dataset.tool as PlayerTool;
        this.viewModel.selectTool(tool);
      });
    });
  }

  private renderStageCards(state: GameUiState): void {
    this.stageCardsEl.innerHTML = state.stages
      .map((s) => {
        const best = state.highScores[s.id] ?? 0;
        const effectiveSize = state.teamSizeOverride ?? s.teamSize;
        const enemyStyle = getFortressStyleFs(s.enemyFortressStyle);
        return `
          <div class="stage-card">
            <div class="stage-badges">
              <span class="stage-badge stage-${s.snowKind.toLowerCase()}">${s.snowKind} / ${effectiveSize}人版</span>
              <span class="stage-badge stage-enemy-style">敵要塞: ${escapeHtmlHud(enemyStyle.shortName)}</span>
            </div>
            <h3>${escapeHtmlHud(s.allyClassName)} vs ${escapeHtmlHud(s.enemyClassName)}</h3>
            <p class="stage-sub">${escapeHtmlHud(s.subtitle)}</p>
            <div class="stage-meta">
              <span>城耐久 ${s.castleMaxHp} / ${s.ambientTempC.toFixed(1)}℃ / ${Math.round(s.ambientHumidity * 100)}%</span>
              <span>最高: ${best} pt</span>
            </div>
            <button class="btn-primary" type="button" data-stage-id="${s.id}">開戦する</button>
          </div>
        `;
      })
      .join("");

    this.stageCardsEl.querySelectorAll<HTMLButtonElement>("button[data-stage-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.stageId;
        if (id) this.viewModel.startStage(id);
      });
    });
  }

  private renderResult(state: GameUiState): void {
    const isVictory = state.phase === "VICTORY";
    this.resultTitleEl.textContent = isVictory
      ? `勝利：${state.enemyCastle.className}の城を落とした`
      : "敗北";
    this.resultTitleEl.className = isVictory ? "result-victory" : "result-gameover";

    const allyStyle = getFortressStyleFs(state.allyFortressStyle).shortName;
    const enemyStyle = getFortressStyleFs(state.enemyFortressStyle).shortName;
    this.resultReasonEl.textContent = isVictory
      ? `${state.allyCastle.className}[${allyStyle}] vs ${state.enemyCastle.className}[${enemyStyle}]（${state.teamSize}人版・${state.elapsedSec.toFixed(1)}秒）`
      : `${state.allyCastle.className}の雪の城が陥落した`;

    const b = state.scoreBreakdown;
    this.resultTableEl.innerHTML = `
      <tr><th>敵城ダメージ (${b.castleDamageDealt} × 10)</th><td>${b.damagePoints} pt</td></tr>
      <tr><th>雪玉品質 (平均 ${b.averageQuality} × 20)</th><td>${b.qualityPoints} pt</td></tr>
      <tr><th>自城無傷ボーナス</th><td>${b.castleIntegrityBonus} pt</td></tr>
      <tr><th>最高要塞段階（自 / 敵）</th><td>S${state.stats.maxAllyFortressStage} / S${state.stats.maxEnemyFortressStage}</td></tr>
      <tr><th>無法必殺技発動 / 氷玉諸刃</th><td>${state.stats.specialsFired}回 / ${state.stats.friendlyWallDamage}</td></tr>
      <tr class="total-row"><th>最終スコア</th><td>${b.totalScore} pt</td></tr>
    `;
  }
}

function renderWallSlotHtml(walls: readonly CastleWallSection[], team: "ALLY" | "ENEMY"): string {
  const names = ["左", "中", "右"];
  return walls
    .map((w, idx) => {
      const label = names[idx] ?? String(idx + 1);
      if (w.hp <= 0) {
        const breachCls = team === "ALLY" ? "wall-slot breach-ally" : "wall-slot breach-enemy";
        return `<div class="${breachCls}"><div class="ws-top"><span>${label}</span><span>開口</span></div><div class="ws-bar"><div class="ws-fill" style="width:0%"></div></div></div>`;
      }
      const ratio = Math.max(0, Math.min(100, (w.hp / Math.max(1, w.maxHp)) * 100));
      const solid = Math.max(0.01, w.snowMass + w.iceMass);
      const icePct = Math.round((w.iceMass / solid) * 100);
      const lvCls = `wall-slot lv-${Math.min(3, Math.max(0, w.reinforceLevel))} team-${team.toLowerCase()}`;
      return `<div class="${lvCls}"><div class="ws-top"><span>${label} Lv.${w.reinforceLevel} 氷${icePct}%</span><span>${Math.ceil(w.hp)}</span></div><div class="ws-bar"><div class="ws-fill" style="width:${ratio}%"></div></div></div>`;
    })
    .join("");
}

function shortPhaseHud(phase: string): string {
  if (phase === "ICE") return "氷";
  if (phase === "OPTIMAL") return "極";
  if (phase === "HEAVY") return "重";
  if (phase === "LIGHT") return "軽";
  return "崩";
}

function mustElHud(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`必須DOM要素が見つかりません: #${id}`);
  return el;
}

function escapeHtmlHud(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
