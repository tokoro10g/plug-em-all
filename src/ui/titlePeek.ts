import { getStrings, type Language } from '../core/i18n';
import { StageScene } from '../scene/StageScene';

const EYE_OPEN_SVG =
  '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>';

const EYE_OFF_SVG =
  '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>';

export interface TitlePeekControllerDeps {
  btnPeek: HTMLButtonElement | null;
  btnReroll: HTMLButtonElement | null;
  btnShot: HTMLButtonElement | null;
  titleOverlayEl: HTMLElement;
  zoomControlsEl: HTMLElement;
  getLang: () => Language;
  isOnTitle: () => boolean;
  getScene: () => StageScene | null | undefined;
  reapplyTitleFraming: () => void;
  onPlayUiClick: () => void;
  onReroll: () => void;
  /** Called when peek mode turns on (e.g. to arm a history entry for the Back button). */
  onPeekEnter?: () => void;
  /** Called when peek mode turns off. */
  onPeekExit?: () => void;
}

export class TitlePeekController {
  private active = false;

  constructor(private readonly deps: TitlePeekControllerDeps) {}

  isActive(): boolean {
    return this.active;
  }

  refreshLabels(): void {
    const t = getStrings(this.deps.getLang());
    if (this.deps.btnPeek) {
      const label = this.active ? t.peekShowTitle : t.peekBoard;
      this.deps.btnPeek.title = label;
      this.deps.btnPeek.setAttribute('aria-label', label);
      const textEl = this.deps.btnPeek.querySelector('.peek-btn-label');
      if (textEl) {
        textEl.textContent = this.active ? t.peekReturnLabel : t.peekBoardLabel;
      }
    }
    if (this.deps.btnReroll) {
      const label = t.peekReroll;
      this.deps.btnReroll.title = label;
      this.deps.btnReroll.setAttribute('aria-label', label);
    }
    if (this.deps.btnShot) {
      const label = t.peekSavePng;
      this.deps.btnShot.title = label;
      this.deps.btnShot.setAttribute('aria-label', label);
    }
  }

  setActive(next: boolean): void {
    const onTitle = this.deps.isOnTitle();
    const wasActive = this.active;
    this.active = next && onTitle;
    if (this.active && !wasActive) this.deps.onPeekEnter?.();
    else if (!this.active && wasActive) this.deps.onPeekExit?.();
    if (this.deps.btnPeek) {
      this.deps.btnPeek.classList.toggle('active', this.active);
      this.deps.btnPeek.setAttribute('aria-pressed', String(this.active));
      const svg = this.deps.btnPeek.querySelector('svg');
      if (svg) svg.outerHTML = this.active ? EYE_OFF_SVG : EYE_OPEN_SVG;
    }
    if (this.deps.btnReroll) {
      this.deps.btnReroll.classList.toggle('hidden', !this.active);
    }
    if (this.deps.btnShot) {
      this.deps.btnShot.classList.toggle('hidden', !this.active);
    }
    this.refreshLabels();
    if (onTitle) {
      this.deps.titleOverlayEl.classList.toggle('hidden', this.active);
      this.deps.zoomControlsEl.classList.toggle('hidden', !this.active);
      const scene = this.deps.getScene();
      if (scene) {
        scene.setTitleOrbit(!this.active);
        if (this.active) {
          this.deps.reapplyTitleFraming();
        }
        scene.setCameraLocked(false);
      }
    }
  }

  syncScreenState(): void {
    const onTitle = this.deps.isOnTitle();
    document.body.classList.toggle('title-screen-active', onTitle);
    this.deps.btnPeek?.classList.toggle('hidden', !onTitle);
    if (!onTitle && this.active) {
      this.active = false;
      this.deps.btnPeek?.classList.remove('active');
      this.deps.btnPeek?.setAttribute('aria-pressed', 'false');
      const svg = this.deps.btnPeek?.querySelector('svg');
      if (svg) svg.outerHTML = EYE_OPEN_SVG;
      this.refreshLabels();
    }
    if (!onTitle || !this.active) {
      this.deps.btnReroll?.classList.add('hidden');
      this.deps.btnShot?.classList.add('hidden');
    }
    if (onTitle) {
      this.deps.zoomControlsEl.classList.toggle('hidden', !this.active);
    }
  }

  bindEvents(): void {
    this.deps.btnPeek?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.deps.isOnTitle()) return;
      // Pointer presses already play a click in the capturing pointerdown listener.
      if (e.detail === 0) this.deps.onPlayUiClick();
      this.setActive(!this.active);
    });

    this.deps.btnShot?.addEventListener('click', (e) => {
      e.stopPropagation();
      const scene = this.deps.getScene();
      if (!this.deps.isOnTitle() || !this.active || !scene) return;
      if (e.detail === 0) this.deps.onPlayUiClick();
      const dataUrl = scene.captureHiResScreenshot(2, 3200);
      const link = document.createElement('a');
      link.download = `plug-em-all-view-${Date.now()}.png`;
      link.href = dataUrl;
      link.click();
    });

    this.deps.btnReroll?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.deps.isOnTitle() || !this.active) return;
      this.deps.btnReroll?.classList.add('hidden');
      this.deps.btnShot?.classList.add('hidden');
      this.deps.onReroll();
    });
  }
}
