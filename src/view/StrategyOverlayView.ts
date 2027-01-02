import { getFortressStyleFs } from "../model/FortressStyleCatalog.js";
import { getRoleShortLabel } from "../model/FrontlineAIController.js";
import { deriveWallPhysicsPf } from "../model/PayloadFieldEngine.js";
import { canFireSpecialSc, SPECIAL_PAYLOAD_SPECS_SC } from "../model/SpecialPayloadCatalog.js";
import { CastleWallSection, CombatUnit, GameUiState } from "../model/types.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";

/**
 * 時間停止を伴う戦略画面オーバーレイ View（02-screen-structure.md §3.1 準拠）
 * - 左: 配置5枠ボード（戦略画面表示中のみ変更可、4人版は空き枠移動・5人版はスワップ）
 * - 右: 戦況分析（正本状態と導出物性の表示に徹する）＆必殺 autoFire トグル
 * - ポーズ機能（再開・設定・操作・クレジット・タイトルへ戻る）を統合
 */
export class StrategyOverlayView {
  private readonly overlayEl: HTMLElement;
  private readonly styleLabelEl: HTMLElement;
  private readonly enemyStyleLabelEl: HTMLElement;
  private readonly slotsBoardEl: HTMLElement;
  private readonly analysisEl: HTMLElement;
  private readonly autoFireListEl: HTMLElement;
  private selectedUnitId: string | null = null;
  private lastOpen = false;

  constructor(
    private readonly viewModel: GameViewModel,
    private readonly onOpenSecondary: (kind: "guide" | "settings" | "credits") => void
  ) {
    this.overlayEl = mustElSo("strategy-overlay");
    this.styleLabelEl = mustElSo("strategy-ally-style");
    this.enemyStyleLabelEl = mustElSo("strategy-enemy-style");
    this.slotsBoardEl = mustElSo("strategy-slots-board");
    this.analysisEl = mustElSo("strategy-analysis");
    this.autoFireListEl = mustElSo("strategy-autofire-list");
    this.bindStaticButtonsSo();
  }

  public isOpen(): boolean {
    return this.lastOpen;
  }

  public render(state: GameUiState): void {
    const isOpen = state.phase === "PLAYING" && state.strategyOpen;
    if (this.lastOpen !== isOpen) {
      this.lastOpen = isOpen;
      this.overlayEl.classList.toggle("hidden", !isOpen);
      if (!isOpen) {
        this.selectedUnitId = null;
      } else if (document.pointerLockElement) {
        try {
          document.exitPointerLock();
        } catch {
          // 無視
        }
      }
    }
    if (!isOpen) return;

    const allyStyle = getFortressStyleFs(state.allyFortressStyle);
    const enemyStyle = getFortressStyleFs(state.enemyFortressStyle);
    this.styleLabelEl.textContent = `自陣: ${allyStyle.shortName}（Stage ${state.allyFortressStage}）`;
    this.enemyStyleLabelEl.textContent = `敵陣: ${enemyStyle.shortName}（Stage ${state.enemyFortressStage}）`;

    this.renderSlotsBoardSo(state);
    this.renderAnalysisSo(state);
    this.renderAutoFireSo(state);
  }

  private bindStaticButtonsSo(): void {
    mustElSo("btn-strategy-resume").addEventListener("click", () => {
      this.viewModel.setStrategyOpen(false);
    });
    mustElSo("btn-strategy-guide").addEventListener("click", () => {
      this.onOpenSecondary("guide");
    });
    mustElSo("btn-strategy-settings").addEventListener("click", () => {
      this.onOpenSecondary("settings");
    });
    mustElSo("btn-strategy-credits").addEventListener("click", () => {
      this.onOpenSecondary("credits");
    });
    mustElSo("btn-strategy-title").addEventListener("click", () => {
      this.viewModel.returnToTitle();
    });
  }

  private renderSlotsBoardSo(state: GameUiState): void {
    const style = getFortressStyleFs(state.allyFortressStyle);
    const html = style.slots
      .map((slot) => {
        const unit = state.allies.find((u) => u.assignedSlotIndex === slot.slotIndex);
        const isSelected = Boolean(unit && unit.id === this.selectedUnitId);
        const isTargetable = this.selectedUnitId !== null && !isSelected;
        const elevTag = slot.elevation > 0 ? `高台 +${slot.elevation}` : "地上";
        const mulSummary = `投${slot.throwRateMultiplier.toFixed(2)} / 作${slot.makerSpeedMultiplier.toFixed(2)} / 築${(style.buildSpeedMultiplier * slot.buildSpeedMultiplier).toFixed(2)}`;
        if (!unit) {
          return `
            <button type="button" class="strat-slot strat-slot-empty ${isTargetable ? "is-targetable" : ""}" data-slot-index="${slot.slotIndex}">
              <span class="ss-head"><span>${escapeSo(slot.label)}</span><span>${elevTag}</span></span>
              <span class="ss-unit">空き枠（移動先）</span>
              <span class="ss-meta">${mulSummary}</span>
            </button>
          `;
        }
        const spSpec = SPECIAL_PAYLOAD_SPECS_SC[unit.special.payloadKind];
        return `
          <button type="button" class="strat-slot ${isSelected ? "is-selected" : ""} ${isTargetable ? "is-targetable" : ""}" data-slot-index="${slot.slotIndex}" data-unit-id="${unit.id}">
            <span class="ss-head"><span>${escapeSo(slot.label)}</span><span>${elevTag}</span></span>
            <span class="ss-unit">${escapeSo(unit.name)} [${getRoleShortLabel(unit.role)}]</span>
            <span class="ss-meta">${escapeSo(spSpec.shortName)} / 雪${Math.round(unit.storage.snowAmount)}・${unit.storage.temperatureC.toFixed(1)}℃</span>
            <span class="ss-meta">${mulSummary}</span>
          </button>
        `;
      })
      .join("");

    this.slotsBoardEl.innerHTML = html;
    this.slotsBoardEl.querySelectorAll<HTMLButtonElement>("button[data-slot-index]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slotIdx = Number(btn.dataset.slotIndex ?? "-1");
        const unitId = btn.dataset.unitId ?? "";
        if (this.selectedUnitId === null) {
          if (unitId) {
            this.selectedUnitId = unitId;
            this.renderSlotsBoardSo(this.viewModel.getUiState());
          }
          return;
        }
        if (unitId === this.selectedUnitId) {
          this.selectedUnitId = null;
          this.renderSlotsBoardSo(this.viewModel.getUiState());
          return;
        }
        const moved = this.viewModel.assignUnitToSlot(this.selectedUnitId, slotIdx);
        if (moved) {
          this.selectedUnitId = null;
        }
      });
    });
  }

  private renderAnalysisSo(state: GameUiState): void {
    const enemyRows = renderWallAnalysisRowsSo(state.enemyWalls, "敵");
    const allyRows = renderWallAnalysisRowsSo(state.allyWalls, "自");
    this.analysisEl.innerHTML = `
      <table class="strat-table">
        <thead>
          <tr><th>区画</th><th>HP / Lv</th><th>雪 / 氷 / 水</th><th>温度</th><th>ε / β / H</th></tr>
        </thead>
        <tbody>
          ${enemyRows}
          ${allyRows}
        </tbody>
      </table>
    `;
  }

  private renderAutoFireSo(state: GameUiState): void {
    this.autoFireListEl.innerHTML = state.allies
      .map((u: CombatUnit) => {
        const sp = u.special;
        const spec = SPECIAL_PAYLOAD_SPECS_SC[sp.payloadKind];
        const status = canFireSpecialSc(u, false, true);
        const pct = Math.min(100, Math.round((sp.chargeSec / Math.max(0.1, sp.cooldownSec)) * 100));
        return `
          <div class="strat-sp-row">
            <div class="strat-sp-info">
              <span class="strat-sp-name">${escapeSo(u.name)}・${escapeSo(spec.shortName)}</span>
              <span class="strat-sp-sub">雪${Math.round(u.storage.snowAmount)}/${sp.snowCost} / ${pct}% (${escapeSo(status.reason)})</span>
            </div>
            <button type="button" class="strat-toggle ${sp.autoFire ? "is-on" : ""}" data-auto-unit="${u.id}">
              自律 ${sp.autoFire ? "ON" : "OFF"}
            </button>
          </div>
        `;
      })
      .join("");

    this.autoFireListEl.querySelectorAll<HTMLButtonElement>("button[data-auto-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.autoUnit;
        if (!id) return;
        const cur = this.viewModel.getUiState().allies.find((u) => u.id === id);
        if (cur) {
          this.viewModel.setUnitAutoFire(id, !cur.special.autoFire);
        }
      });
    });
  }
}

function renderWallAnalysisRowsSo(walls: readonly CastleWallSection[], prefix: string): string {
  const names = ["左", "中", "右"];
  return walls
    .map((w, idx) => {
      const m = deriveWallPhysicsPf(w);
      const hpText = w.hp <= 0 ? "開口" : `${Math.ceil(w.hp)} Lv.${w.reinforceLevel}`;
      const rowCls = w.hp <= 0 ? "strat-row-breach" : prefix === "敵" ? "strat-row-enemy" : "strat-row-ally";
      return `
        <tr class="${rowCls}">
          <td>${prefix}${names[idx] ?? idx + 1}</td>
          <td class="mono">${hpText}</td>
          <td class="mono">${Math.round(w.snowMass)}/${Math.round(w.iceMass)}/${Math.round(w.meltWaterMass)}</td>
          <td class="mono">${w.temperatureC.toFixed(1)}℃</td>
          <td class="mono">${m.porosity.toFixed(2)}/${m.brittleness.toFixed(2)}/${m.hardness.toFixed(2)}</td>
        </tr>
      `;
    })
    .join("");
}

function mustElSo(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`必須DOM要素が見つかりません: #${id}`);
  return el;
}

function escapeSo(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
