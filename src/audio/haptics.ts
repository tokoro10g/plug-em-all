export type VibrateFn = (pattern: number | number[]) => boolean;

export interface HapticsOptions {
  vibrate?: VibrateFn | null;
  triggerIosFallback?: (() => void) | null;
  enabled?: boolean;
}

export const SNAP_HAPTIC_MS = 14;
export const POWER_UP_SNAP_HAPTIC_MS = 22;
export const CLEAR_HAPTIC_PATTERN = [28, 45, 28, 45, 28, 45, 85] as const;

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
}

function createDefaultVibrate(): VibrateFn | null {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    return (pattern) => navigator.vibrate(pattern);
  }
  return null;
}

/**
 * iOS 17.4+ Safari fallback: toggling a hidden `<input type="checkbox" switch>` via its
 * `<label>` synchronously inside a user gesture triggers a subtle native Taptic Engine tap.
 */
function createIosSwitchFallback(): (() => void) | null {
  if (!isIosDevice() || typeof document === 'undefined') return null;

  let labelEl: HTMLLabelElement | null = null;
  return () => {
    if (!document.body) return;
    if (!labelEl || !labelEl.isConnected) {
      const id = 'plug-em-all-ios-haptic-switch';
      const existingLabel = document.querySelector<HTMLLabelElement>(`label[for="${id}"]`);
      if (existingLabel) {
        labelEl = existingLabel;
      } else {
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.setAttribute('switch', '');
        input.id = id;
        input.tabIndex = -1;
        input.setAttribute('aria-hidden', 'true');
        input.style.cssText =
          'position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;margin:0;padding:0;border:0;';

        const label = document.createElement('label');
        label.htmlFor = id;
        label.setAttribute('aria-hidden', 'true');
        label.style.cssText =
          'position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;margin:0;padding:0;border:0;';

        document.body.appendChild(input);
        document.body.appendChild(label);
        labelEl = label;
      }
    }
    labelEl.click();
  };
}

/** Lightweight mobile haptic feedback (Web Vibration API + iOS Safari switch fallback). */
export class Haptics {
  private readonly vibrateFn: VibrateFn | null;
  private readonly iosFallback: (() => void) | null;
  private enabled: boolean;

  constructor(options: HapticsOptions = {}) {
    this.vibrateFn = options.vibrate !== undefined ? options.vibrate : createDefaultVibrate();
    this.iosFallback =
      options.triggerIosFallback !== undefined
        ? options.triggerIosFallback
        : this.vibrateFn
          ? null
          : createIosSwitchFallback();
    this.enabled = options.enabled ?? true;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private trigger(pattern: number | readonly number[]): void {
    if (!this.enabled) return;
    try {
      if (this.vibrateFn) {
        this.vibrateFn(typeof pattern === 'number' ? pattern : [...pattern]);
      } else if (this.iosFallback) {
        this.iosFallback();
      }
    } catch {
      // Ignore browser/permission restrictions on vibration
    }
  }

  /** Crisp tactile pulse when a plug or adapter snaps cleanly into place. */
  public playSnap(level = 1): void {
    this.trigger(level >= 2 ? POWER_UP_SNAP_HAPTIC_MS : SNAP_HAPTIC_MS);
  }

  /** Celebratory rhythm pattern when all devices are validly powered and the stage clears. */
  public playClear(): void {
    this.trigger(CLEAR_HAPTIC_PATTERN);
  }
}
