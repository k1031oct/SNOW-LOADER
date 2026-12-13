import { GameUiState, PlayerTool } from "../model/types.js";
import { SNOW_WALL_COST } from "../repository/StageDataRepository.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";

/**
 * タイトル画面・HUD・ツールバー・リザルト画面を管理する DOM View
 */
export class HudView {
  private readonly titleOverlay: HTMLElement;
  private readonly resultOverlay: HTMLElement;
  private readonly stageCardsEl: HTMLElement;
  private readonly hudStageName: HTMLElement;
  private readonly hudEnvInfo: HTMLElement;
  private readonly hudEnemies: HTMLElement;
  private readonly hudSnowStock: HTMLElement;
  private readonly hudScore: HTMLElement;
  private readonly toolbarEl: HTMLElement;
  private readonly noticeListEl: HTMLElement;
  private readonly resultTitleEl: HTMLElement;
  private readonly resultReasonEl: HTMLElement;
  private readonly resultTableEl: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;

  private lastPhase = "";
  private lastTool = "";

  constructor(private readonly viewModel: GameViewModel) {
    this.titleOverlay = mustEl("title-overlay");
    this.resultOverlay = mustEl("result-overlay");
    this.stageCardsEl = mustEl("stage-cards");
    this.hudStageName = mustEl("hud-stage-name");
    this.hudEnvInfo = mustEl("hud-env-info");
    this.hudEnemies = mustEl("hud-enemies");
    this.hudSnowStock = mustEl("hud-snow-stock");
    this.hudScore = mustEl("hud-score");
    this.toolbarEl = mustEl("tool-bar");
    this.noticeListEl = mustEl("notice-list");
    this.resultTitleEl = mustEl("result-title");
    this.resultReasonEl = mustEl("result-reason");
    this.resultTableEl = mustEl("result-table");
    this.muteBtn = mustEl("btn-mute") as HTMLButtonElement;

    this.bindStaticButtons();
    this.buildToolbar();
  }

  /** GameUiState の変化を DOM へ反映する */
  public render(state: GameUiState): void {
    // 画面遷移オーバーレイの表示切替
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
    this.hudStageName.textContent = state.stage.title;
    const windSpeed = Math.round(Math.abs(state.packets.globalWind.x));
    const windDir = state.packets.globalWind.x >= 0 ? "→" : "←";
    this.hudEnvInfo.textContent =
      `基準 ${state.stage.ambientTempC.toFixed(1)}℃ / 湿度 ${Math.round(state.stage.ambientHumidity * 100)}% / 風 ${windDir}${windSpeed}`;
    this.hudEnemies.textContent = `撃破 ${state.stats.defeatedEnemies} / ${state.stats.totalEnemies}`;
    this.hudSnowStock.textContent = `雪ストック: ${state.snowStock}`;
    this.hudScore.textContent = `スコア: ${state.scoreBreakdown.totalScore} pt`;
    this.muteBtn.textContent = state.soundMuted ? "音: OFF" : "音: ON";

    // ツール選択ハイライト
    if (this.lastTool !== state.selectedTool) {
      this.lastTool = state.selectedTool;
      const buttons = this.toolbarEl.querySelectorAll<HTMLButtonElement>("button[data-tool]");
      buttons.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tool === state.selectedTool);
      });
    }

    // 戦場ログ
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

  private buildToolbar(): void {
    const catalog = this.viewModel.getFacilityCatalog();
    const tools: Array<{ id: PlayerTool; key: string; label: string; cost: string; tip: string }> = [
      {
        id: "CRAFT",
        key: "1",
        label: "雪かき＆握り",
        cost: "基本操作",
        tip: "ドラッグで収集、長押しで熱圧縮、上フリックでトス",
      },
      {
        id: "WALL",
        key: "2",
        label: "雪壁",
        cost: `雪 ${SNOW_WALL_COST}`,
        tip: "敵の雪玉を吸収・遮断する正圧バリケードを設置",
      },
      ...catalog.map((c, idx) => ({
        id: c.kind as PlayerTool,
        key: String(idx + 3),
        label: c.name,
        cost: `雪 ${c.snowCost}`,
        tip: c.description,
      })),
    ];

    this.toolbarEl.innerHTML = tools
      .map(
        (t) => `
        <button class="tool-btn" data-tool="${t.id}" title="${escapeHtml(t.tip)}">
          <span class="tool-key">[${t.key}]</span>
          <span class="tool-label">${escapeHtml(t.label)}</span>
          <span class="tool-cost">${escapeHtml(t.cost)}</span>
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
        return `
          <div class="stage-card">
            <div class="stage-badge stage-${s.snowKind.toLowerCase()}">${s.snowKind}</div>
            <h3>${escapeHtml(s.title)}</h3>
            <p class="stage-sub">${escapeHtml(s.subtitle)}</p>
            <p class="stage-hint">${escapeHtml(s.strategyHint)}</p>
            <div class="stage-meta">
              <span>気温 ${s.ambientTempC.toFixed(1)}℃ / 湿度 ${Math.round(s.ambientHumidity * 100)}%</span>
              <span>ハイスコア: ${best} pt</span>
            </div>
            <button class="btn-primary" data-stage-id="${s.id}">この陣地へ出撃</button>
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
    this.resultTitleEl.textContent = isVictory ? "勝利！前線を制圧！" : "敗北…";
    this.resultTitleEl.className = isVictory ? "result-victory" : "result-gameover";

    if (isVictory) {
      this.resultReasonEl.textContent = `${state.stage.title} をクリアしました！（経過 ${state.elapsedSec.toFixed(1)}秒）`;
    } else if (state.gameOverReason === "FOUL_ICE_BALL") {
      this.resultReasonEl.textContent =
        "反則退場：握りすぎた「氷玉（凶器）」を味方が投げてしまいました！";
    } else {
      this.resultReasonEl.textContent = "前線の味方AIチームが全滅してしまいました…";
    }

    const b = state.scoreBreakdown;
    this.resultTableEl.innerHTML = `
      <tr><th>敵撃破スコア (${b.defeatedEnemies}体 × 500)</th><td>${b.defeatPoints} pt</td></tr>
      <tr><th>雪玉品質スコア (平均 ${b.averageQuality}点 × 20)</th><td>${b.qualityPoints} pt</td></tr>
      <tr><th>ノーダメージ・無反則ボーナス</th><td>${b.noDamageNoFoulBonus} pt</td></tr>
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
