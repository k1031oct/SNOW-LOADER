import { GameUiState, PlayerTool, TeamSizeVariant } from "../model/types.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";

/**
 * タイトル画面・HUD・人数選択・ツールバー・リザルト画面を管理する DOM View
 */
export class HudView {
  private readonly titleOverlay: HTMLElement;
  private readonly resultOverlay: HTMLElement;
  private readonly stageCardsEl: HTMLElement;
  private readonly teamSizeToggleEl: HTMLElement;
  private readonly hudStageName: HTMLElement;
  private readonly hudEnvInfo: HTMLElement;
  private readonly hudCastles: HTMLElement;
  private readonly hudCarrier: HTMLElement;
  private readonly hudScore: HTMLElement;
  private readonly toolbarEl: HTMLElement;
  private readonly noticeListEl: HTMLElement;
  private readonly resultTitleEl: HTMLElement;
  private readonly resultReasonEl: HTMLElement;
  private readonly resultTableEl: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;

  private lastPhase = "";
  private lastTool = "";
  private lastOverrideKey = "";

  constructor(private readonly viewModel: GameViewModel) {
    this.titleOverlay = mustEl("title-overlay");
    this.resultOverlay = mustEl("result-overlay");
    this.stageCardsEl = mustEl("stage-cards");
    this.teamSizeToggleEl = mustEl("team-size-toggle");
    this.hudStageName = mustEl("hud-stage-name");
    this.hudEnvInfo = mustEl("hud-env-info");
    this.hudCastles = mustEl("hud-castles");
    this.hudCarrier = mustEl("hud-carrier");
    this.hudScore = mustEl("hud-score");
    this.toolbarEl = mustEl("tool-bar");
    this.noticeListEl = mustEl("notice-list");
    this.resultTitleEl = mustEl("result-title");
    this.resultReasonEl = mustEl("result-reason");
    this.resultTableEl = mustEl("result-table");
    this.muteBtn = mustEl("btn-mute") as HTMLButtonElement;

    this.bindStaticButtons();
    this.buildTeamSizeToggle();
    this.buildToolbar();
  }

  /** GameUiState の変化を DOM へ反映する */
  public render(state: GameUiState): void {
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
        this.renderResult(state);
      }
    }

    // プレイ中HUD更新
    this.hudStageName.textContent = `${state.allyCastle.className} vs ${state.enemyCastle.className} (${state.teamSize}人版)`;
    const windSpeed = Math.round(Math.abs(state.packets.globalWind.x));
    const windDir = state.packets.globalWind.x >= 0 ? "→" : "←";
    this.hudEnvInfo.textContent =
      `基準 ${state.stage.ambientTempC.toFixed(1)}℃ / 湿度 ${Math.round(state.stage.ambientHumidity * 100)}% / 風 ${windDir}${windSpeed}`;
    this.hudCastles.textContent =
      `自城 ${Math.ceil(state.allyCastle.hp)}/${state.allyCastle.maxHp} | 敵城 ${Math.ceil(state.enemyCastle.hp)}/${state.enemyCastle.maxHp}`;
    this.hudCarrier.textContent = state.carrier.hasSnow
      ? `運搬雪: ${Math.round(state.carrier.snowAmount)} (${state.carrier.temperatureC.toFixed(1)}℃)`
      : "運搬雪: 0";
    this.hudScore.textContent = `スコア: ${state.scoreBreakdown.totalScore} pt`;
    this.muteBtn.textContent = state.soundMuted ? "音: OFF" : "音: ON";

    if (this.lastTool !== state.selectedTool) {
      this.lastTool = state.selectedTool;
      const buttons = this.toolbarEl.querySelectorAll<HTMLButtonElement>("button[data-tool]");
      buttons.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tool === state.selectedTool);
      });
    }

    this.noticeListEl.innerHTML = state.notifications
      .map((n) => `<div class="notice notice-${n.tone.toLowerCase()}">${escapeHtml(n.text)}</div>`)
      .join("");
  }

  private bindStaticButtons(): void {
    mustEl("btn-back-title").addEventListener("click", () => {
      this.viewModel.returnToTitle();
    });
    mustEl("btn-retry").addEventListener("click", () => {
      const current = this.viewModel.getUiState();
      this.viewModel.startStage(current.stage.id);
    });
    mustEl("btn-result-title").addEventListener("click", () => {
      this.viewModel.returnToTitle();
    });
    this.muteBtn.addEventListener("click", () => {
      this.viewModel.toggleMute();
    });
  }

  private buildTeamSizeToggle(): void {
    const options: Array<{ key: string; label: string; value: TeamSizeVariant | null }> = [
      { key: "default", label: "ステージ標準", value: null },
      { key: "4", label: "4人版（各役割×1）", value: 4 },
      { key: "5", label: "5人版（投げる係×2＋他×1）", value: 5 },
    ];
    this.teamSizeToggleEl.innerHTML = options
      .map(
        (opt) =>
          `<button class="size-btn" type="button" data-team-size="${opt.key}">${escapeHtml(opt.label)}</button>`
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
    const tools: Array<{ id: PlayerTool; key: string; label: string; note: string; tip: string }> = [
      {
        id: "SCOOP_AND_DISTRIBUTE",
        key: "1",
        label: "雪かき＆配布",
        note: "集めて保管場所へ",
        tip: "下段グリッドをドラッグして雪を集め、上段の個人保管場所へクリック/ドロップして配布",
      },
      {
        id: "RUB_WARM",
        key: "2",
        label: "擦る（温度↑・溶かす）",
        note: "摩擦熱で融解",
        tip: "保管場所を擦ると摩擦熱と温度が上昇。擦り続けると雪が溶ける（溶け履歴が付く）",
      },
      {
        id: "FAN_COOL",
        key: "3",
        label: "うちわ（温度↓・冷ます）",
        note: "溶けた雪を凍結",
        tip: "保管場所を仰いで温度を下げる。一度溶けた雪を-1℃以下へ冷やすと氷玉（諸刃）になる",
      },
    ];

    this.toolbarEl.innerHTML = tools
      .map(
        (t) => `
        <button class="tool-btn" type="button" data-tool="${t.id}" title="${escapeHtml(t.tip)}">
          <span class="tool-key">[${t.key}]</span>
          <span class="tool-label">${escapeHtml(t.label)}</span>
          <span class="tool-cost">${escapeHtml(t.note)}</span>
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
        return `
          <div class="stage-card">
            <div class="stage-badge stage-${s.snowKind.toLowerCase()}">${s.snowKind} / ${effectiveSize}人版</div>
            <h3>${escapeHtml(s.allyClassName)} vs ${escapeHtml(s.enemyClassName)}</h3>
            <p class="stage-sub">${escapeHtml(s.subtitle)}</p>
            <p class="stage-hint">${escapeHtml(s.strategyHint)}</p>
            <div class="stage-meta">
              <span>城耐久 ${s.castleMaxHp} / 気温 ${s.ambientTempC.toFixed(1)}℃ / 湿度 ${Math.round(s.ambientHumidity * 100)}%</span>
              <span>ハイスコア: ${best} pt</span>
            </div>
            <button class="btn-primary" type="button" data-stage-id="${s.id}">この対戦を開始</button>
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
      ? `勝利！${state.enemyCastle.className}の城を落とした！`
      : "敗北…";
    this.resultTitleEl.className = isVictory ? "result-victory" : "result-gameover";

    if (isVictory) {
      this.resultReasonEl.textContent = `${state.allyCastle.className} vs ${state.enemyCastle.className}（${state.teamSize}人版）を制しました！（経過 ${state.elapsedSec.toFixed(1)}秒）`;
    } else {
      this.resultReasonEl.textContent = `${state.allyCastle.className}の雪の城が落ちてしまいました…`;
    }

    const b = state.scoreBreakdown;
    this.resultTableEl.innerHTML = `
      <tr><th>敵城ダメージスコア (${b.castleDamageDealt} × 10)</th><td>${b.damagePoints} pt</td></tr>
      <tr><th>雪玉品質スコア (平均 ${b.averageQuality}点 × 20)</th><td>${b.qualityPoints} pt</td></tr>
      <tr><th>自城無傷ボーナス</th><td>${b.castleIntegrityBonus} pt</td></tr>
      <tr><th>自軍城壁の氷玉諸刃ダメージ（参考）</th><td>${state.stats.friendlyWallDamage}</td></tr>
      <tr class="total-row"><th>最終スコア</th><td>${b.totalScore} pt</td></tr>
    `;
  }
}

function mustEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`必須DOM要素が見つかりません: #${id}`);
  return el;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
