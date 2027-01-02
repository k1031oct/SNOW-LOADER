import { canFireSpecialSc, SPECIAL_PAYLOAD_SPECS_SC } from "../model/SpecialPayloadCatalog.js";
import { GameUiState } from "../model/types.js";
import { GameViewModel } from "../viewmodel/GameViewModel.js";

const SPECIAL_KEY_LABELS_SP: readonly string[] = ["Z", "X", "C", "V", "B"];

/**
 * 下部ドック上段の無法必殺技ストリップ View
 * （既存 .tool-btn 4個監査を壊さないよう .special-btn クラスで完全分離）
 */
export class SpecialStripView {
  private readonly stripEl: HTMLElement;
  private lastUnitKey = "";

  constructor(private readonly viewModel: GameViewModel) {
    this.stripEl = mustElSp("special-strip");
  }

  public render(state: GameUiState): void {
    const units = state.allies;
    const unitKey = units.map((u) => `${u.id}:${u.special.payloadKind}`).join("|");
    if (unitKey !== this.lastUnitKey) {
      this.lastUnitKey = unitKey;
      this.stripEl.style.gridTemplateColumns = `repeat(${Math.max(1, units.length)}, 1fr)`;
      this.stripEl.innerHTML = units
        .map((u, idx) => {
          const spec = SPECIAL_PAYLOAD_SPECS_SC[u.special.payloadKind];
          const keyLabel = SPECIAL_KEY_LABELS_SP[idx] ?? String(idx + 5);
          return `
            <button type="button" class="special-btn" data-special-unit="${u.id}" title="${escapeSp(spec.name)}（雪${u.special.snowCost} / ${spec.summary}）">
              <span class="sp-top">
                <span class="sp-name">${keyLabel} ${escapeSp(spec.shortName)}</span>
                <span class="sp-auto" data-sp-auto="${u.id}">自</span>
              </span>
              <span class="sp-status" data-sp-status="${u.id}">-</span>
              <span class="sp-track"><span class="sp-fill" data-sp-fill="${u.id}"></span></span>
            </button>
          `;
        })
        .join("");

      this.stripEl.querySelectorAll<HTMLButtonElement>("button[data-special-unit]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.dataset.specialUnit;
          if (id) this.viewModel.triggerUnitSpecial(id);
        });
      });
    }

    for (const u of units) {
      const btn = this.stripEl.querySelector<HTMLButtonElement>(`button[data-special-unit="${u.id}"]`);
      const statusEl = this.stripEl.querySelector(`[data-sp-status="${u.id}"]`);
      const autoEl = this.stripEl.querySelector(`[data-sp-auto="${u.id}"]`);
      const fillEl = this.stripEl.querySelector<HTMLElement>(`[data-sp-fill="${u.id}"]`);
      if (!btn || !statusEl || !autoEl || !fillEl) continue;

      const sp = u.special;
      const ratio = Math.max(0, Math.min(100, (sp.chargeSec / Math.max(0.1, sp.cooldownSec)) * 100));
      const check = canFireSpecialSc(u, state.strategyOpen, state.phase === "PLAYING");
      btn.classList.toggle("is-ready", check.ok);
      btn.classList.toggle("is-ice", sp.payloadKind === "SUPER_ICE_BALL");
      statusEl.textContent = check.ok ? `準備OK (雪${sp.snowCost})` : `${check.reason} / 雪${sp.snowCost}`;
      autoEl.textContent = sp.autoFire ? "自律" : "手動";
      autoEl.classList.toggle("auto-on", sp.autoFire);
      fillEl.style.width = `${ratio}%`;
    }
  }
}

function mustElSp(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`必須DOM要素が見つかりません: #${id}`);
  return el;
}

function escapeSp(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
