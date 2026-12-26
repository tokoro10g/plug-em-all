import type { GameStateManager } from '../core/gameState';
import { generateMegaOpeningSetup } from '../scene/megaAssembly';
import type { OpeningController } from '../scene/OpeningController';
import type { StageScene } from '../scene/StageScene';

export interface MegaSandboxDeps {
  getGame: () => GameStateManager;
  getScene: () => StageScene | null | undefined;
  opening: OpeningController;
  canRerollOnSlider: () => boolean;
  tryResumeAudio: () => void;
}

export class MegaSandboxController {
  private targetParts = 100;
  private labelEl: HTMLSpanElement | null = null;

  constructor(private readonly deps: MegaSandboxDeps) {}

  mountPanel(): void {
    const panel = document.createElement('div');
    panel.style.cssText =
      'position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));z-index:30;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(15,23,42,0.84);color:#f8fafc;font:700 13px/1 var(--font-main);box-shadow:0 8px 24px rgba(15,23,42,0.28);';

    this.labelEl = document.createElement('span');
    this.labelEl.textContent = `MEGA ${this.targetParts}`;
    this.labelEl.style.minWidth = '74px';

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '10';
    slider.max = '200';
    slider.step = '10';
    slider.value = String(this.targetParts);
    slider.setAttribute('aria-label', 'Mega assembly target part count');
    slider.style.cssText = 'width:130px;accent-color:#38bdf8;cursor:pointer;';
    slider.addEventListener('input', () => {
      this.targetParts = Number(slider.value);
      if (this.labelEl) this.labelEl.textContent = `MEGA ${this.targetParts}`;
    });
    slider.addEventListener('change', () => {
      if (!this.deps.canRerollOnSlider()) return;
      this.deps.tryResumeAudio();
      this.launch();
    });

    panel.append(this.labelEl, slider);
    document.body.appendChild(panel);
  }

  launch(): void {
    const minAccepted = Math.floor(this.targetParts * 0.8);
    let mega = generateMegaOpeningSetup(() => this.deps.getGame(), this.targetParts);
    let bestActual = mega.adapterCount + mega.deviceCount;
    for (let retry = 0; retry < 8 && bestActual < minAccepted; retry++) {
      const candidate = generateMegaOpeningSetup(() => this.deps.getGame(), this.targetParts);
      const candActual = candidate.adapterCount + candidate.deviceCount;
      if (candActual > bestActual) {
        mega = candidate;
        bestActual = candActual;
      }
    }
    const actual = bestActual;
    if (this.labelEl) this.labelEl.textContent = `MEGA ${actual}/${this.targetParts}`;
    console.info(
      `[MEGA TAKO-ASHI] Generated ${mega.adapterCount} adapters + ${mega.deviceCount} devices (${actual}/${this.targetParts} parts, ${mega.steps.length} steps, endZoom=${mega.suggestedEndZoom.toFixed(2)})`
    );
    const stepIntervalMs = actual >= 150 ? 12 : actual >= 80 ? 14 : actual >= 50 ? 20 : 28;
    const stepsPerTick = actual >= 500 ? 8 : actual >= 250 ? 5 : actual >= 120 ? 3 : 1;
    const scene = this.deps.getScene();
    const endZoom = scene ? scene.computeFitZoomFactor(mega.suggestedRadius) : mega.suggestedEndZoom;
    this.deps.opening.playOpeningAnimation(mega, {
      stayInPeek: true,
      stepIntervalMs,
      stepsPerTick,
      endZoom,
      endTarget: mega.suggestedCenter,
      onMounted: (mountedScene) =>
        mountedScene.setSandboxZoomRange(Math.max(90, Math.ceil(endZoom * 26))),
    });
  }
}
