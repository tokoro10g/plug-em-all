export type FocusTarget = HTMLElement | null | (() => HTMLElement | null | undefined);

export interface ModalControllerOptions {
  overlayEl: HTMLElement;
  closeBtnEl?: HTMLElement | null;
  initialFocusEl?: FocusTarget;
  returnFocusEl?: FocusTarget;
  closeOnBackdrop?: boolean;
  trapTab?: boolean;
  onOpen?: () => void;
  onClose?: () => void;
}

export interface ModalController {
  isOpen(): boolean;
  open(): void;
  close(): void;
  handleKeyDown(event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>): boolean;
}

export interface ModalStack {
  hasOpen(): boolean;
  closeTop(): boolean;
  handleKeyDown(event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>): boolean;
}

/**
 * Shared controller for `.result-overlay` modals: handles open/close visibility,
 * close button & backdrop clicks, Escape key dismissal, focus restoration, and optional Tab trapping.
 */
export function createModalController(options: ModalControllerOptions): ModalController {
  const {
    overlayEl,
    closeBtnEl,
    initialFocusEl,
    returnFocusEl,
    closeOnBackdrop = true,
    trapTab = false,
    onOpen,
    onClose,
  } = options;

  const resolveFocusTarget = (target?: FocusTarget): HTMLElement | null | undefined =>
    typeof target === 'function' ? target() : target;

  const isOpen = (): boolean => !overlayEl.classList.contains('hidden');

  const open = (): void => {
    overlayEl.classList.remove('hidden');
    onOpen?.();
    resolveFocusTarget(initialFocusEl)?.focus();
  };

  const close = (): void => {
    if (!isOpen()) return;
    overlayEl.classList.add('hidden');
    onClose?.();
    resolveFocusTarget(returnFocusEl)?.focus();
  };

  closeBtnEl?.addEventListener('click', close);

  if (closeOnBackdrop) {
    overlayEl.addEventListener('click', (event) => {
      if (event.target === overlayEl) close();
    });
  }

  const handleKeyDown = (
    event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>
  ): boolean => {
    if (!isOpen()) return false;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return true;
    }
    if (trapTab && event.key === 'Tab') {
      const buttons = Array.from(
        overlayEl.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      );
      if (buttons.length > 0) {
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        const active = typeof document !== 'undefined' ? document.activeElement : null;
        const outside = active ? !overlayEl.contains(active) : false;
        if (event.shiftKey && (active === first || outside)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (active === last || outside)) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    return true;
  };

  return { isOpen, open, close, handleKeyDown };
}

/**
 * Manages an ordered stack of modals (top-most first) so Escape and Back
 * always dismiss the front-most open modal without affecting underlying screens.
 */
export function createModalStack(modals: readonly ModalController[]): ModalStack {
  return {
    hasOpen: () => modals.some((m) => m.isOpen()),
    closeTop: () => {
      const top = modals.find((m) => m.isOpen());
      if (!top) return false;
      top.close();
      return true;
    },
    handleKeyDown: (event) => {
      const top = modals.find((m) => m.isOpen());
      return top ? top.handleKeyDown(event) : false;
    },
  };
}
