import { afterEach, describe, expect, it, vi } from 'vitest';
import { createModalController, createModalStack } from './modal';

interface FakeElement {
  classList: {
    add: (cls: string) => Set<string>;
    remove: (cls: string) => boolean;
    contains: (cls: string) => boolean;
  };
  addEventListener: (type: string, fn: (event: unknown) => void) => void;
  dispatch: (type: string, event: unknown) => void;
  focus: ReturnType<typeof vi.fn>;
  disabled: boolean;
  contains: (target: unknown) => boolean;
  querySelectorAll: (selector: string) => FakeElement[];
}

function createFakeElement(
  initialClasses: string[] = [],
  options: { disabled?: boolean; children?: FakeElement[] } = {}
): FakeElement {
  const classes = new Set(initialClasses);
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const children = options.children ?? [];
  const el: FakeElement = {
    classList: {
      add: (cls: string) => classes.add(cls),
      remove: (cls: string) => classes.delete(cls),
      contains: (cls: string) => classes.has(cls),
    },
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatch: (type: string, event: unknown) => {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
    focus: vi.fn(),
    disabled: options.disabled ?? false,
    contains: (target: unknown) => target === el || children.includes(target as FakeElement),
    querySelectorAll: (selector: string) =>
      selector.includes(':not(:disabled)') ? children.filter((c) => !c.disabled) : children,
  };
  return el;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createModalController', () => {
  it('opens, closes, manages focus, and runs lifecycle callbacks', () => {
    const overlay = createFakeElement(['hidden']);
    const closeBtn = createFakeElement();
    const returnTarget = createFakeElement();
    const onOpen = vi.fn();
    const onClose = vi.fn();

    const modal = createModalController({
      overlayEl: overlay as unknown as HTMLElement,
      closeBtnEl: closeBtn as unknown as HTMLElement,
      initialFocusEl: closeBtn as unknown as HTMLElement,
      returnFocusEl: returnTarget as unknown as HTMLElement,
      onOpen,
      onClose,
    });

    expect(modal.isOpen()).toBe(false);
    modal.open();
    expect(modal.isOpen()).toBe(true);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(closeBtn.focus).toHaveBeenCalledTimes(1);

    closeBtn.dispatch('click', {});
    expect(modal.isOpen()).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(returnTarget.focus).toHaveBeenCalledTimes(1);

    // Closing again when already closed is a no-op
    modal.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on backdrop click and Escape key', () => {
    const overlay = createFakeElement(['hidden']);
    const modal = createModalController({
      overlayEl: overlay as unknown as HTMLElement,
    });

    modal.open();
    // Clicking a child inside the overlay should not close it
    overlay.dispatch('click', { target: {} });
    expect(modal.isOpen()).toBe(true);

    // Clicking the overlay backdrop itself closes it
    overlay.dispatch('click', { target: overlay });
    expect(modal.isOpen()).toBe(false);

    modal.open();
    const preventDefault = vi.fn();
    expect(modal.handleKeyDown({ key: 'Escape', shiftKey: false, preventDefault })).toBe(true);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(modal.isOpen()).toBe(false);
  });

  it('traps Tab focus across enabled buttons and wraps forward, backward, and from outside', () => {
    const first = createFakeElement();
    const middle = createFakeElement();
    const disabledLast = createFakeElement([], { disabled: true });
    const last = createFakeElement();
    const outside = createFakeElement();
    const overlay = createFakeElement(['hidden'], {
      children: [first, middle, last, disabledLast],
    });
    const fakeDoc = { activeElement: last as unknown };
    vi.stubGlobal('document', fakeDoc);

    const modal = createModalController({
      overlayEl: overlay as unknown as HTMLElement,
      trapTab: true,
    });
    modal.open();

    // Forward Tab on last enabled button wraps to first (ignoring disabledLast)
    const fwdPrevent = vi.fn();
    expect(modal.handleKeyDown({ key: 'Tab', shiftKey: false, preventDefault: fwdPrevent })).toBe(true);
    expect(fwdPrevent).toHaveBeenCalledTimes(1);
    expect(first.focus).toHaveBeenCalledTimes(1);

    // Shift+Tab on first enabled button wraps to last enabled button
    fakeDoc.activeElement = first;
    const revPrevent = vi.fn();
    expect(modal.handleKeyDown({ key: 'Tab', shiftKey: true, preventDefault: revPrevent })).toBe(true);
    expect(revPrevent).toHaveBeenCalledTimes(1);
    expect(last.focus).toHaveBeenCalledTimes(1);

    // Tab on middle button does not prevent default
    fakeDoc.activeElement = middle;
    const midPrevent = vi.fn();
    expect(modal.handleKeyDown({ key: 'Tab', shiftKey: false, preventDefault: midPrevent })).toBe(true);
    expect(midPrevent).not.toHaveBeenCalled();

    // Tab / Shift+Tab from outside the overlay wraps into the modal
    fakeDoc.activeElement = outside;
    const outsideFwdPrevent = vi.fn();
    modal.handleKeyDown({ key: 'Tab', shiftKey: false, preventDefault: outsideFwdPrevent });
    expect(outsideFwdPrevent).toHaveBeenCalledTimes(1);
    expect(first.focus).toHaveBeenCalledTimes(2);

    const outsideRevPrevent = vi.fn();
    modal.handleKeyDown({ key: 'Tab', shiftKey: true, preventDefault: outsideRevPrevent });
    expect(outsideRevPrevent).toHaveBeenCalledTimes(1);
    expect(last.focus).toHaveBeenCalledTimes(2);
  });

  it('resolves dynamic initialFocusEl and returnFocusEl when provided as getters', () => {
    const overlay = createFakeElement(['hidden']);
    const primary = createFakeElement();
    const fallback = createFakeElement();
    const returnA = createFakeElement();
    const returnB = createFakeElement();
    let disabled = true;
    let mode: 'a' | 'b' = 'a';

    const modal = createModalController({
      overlayEl: overlay as unknown as HTMLElement,
      initialFocusEl: () => (disabled ? fallback : primary) as unknown as HTMLElement,
      returnFocusEl: () => (mode === 'a' ? returnA : returnB) as unknown as HTMLElement,
    });

    modal.open();
    expect(fallback.focus).toHaveBeenCalledTimes(1);
    expect(primary.focus).not.toHaveBeenCalled();

    modal.close();
    expect(returnA.focus).toHaveBeenCalledTimes(1);
    expect(returnB.focus).not.toHaveBeenCalled();

    disabled = false;
    mode = 'b';
    modal.open();
    expect(primary.focus).toHaveBeenCalledTimes(1);
    modal.close();
    expect(returnB.focus).toHaveBeenCalledTimes(1);
  });
});

describe('createModalStack', () => {
  it('closes only the top-most open modal on Escape or closeTop', () => {
    const lowerOverlay = createFakeElement(['hidden']);
    const upperOverlay = createFakeElement(['hidden']);
    const lower = createModalController({ overlayEl: lowerOverlay as unknown as HTMLElement });
    const upper = createModalController({ overlayEl: upperOverlay as unknown as HTMLElement });
    const stack = createModalStack([upper, lower]);

    expect(stack.hasOpen()).toBe(false);
    lower.open();
    upper.open();
    expect(stack.hasOpen()).toBe(true);

    const preventDefault = vi.fn();
    expect(stack.handleKeyDown({ key: 'Escape', shiftKey: false, preventDefault })).toBe(true);
    expect(upper.isOpen()).toBe(false);
    expect(lower.isOpen()).toBe(true);

    expect(stack.closeTop()).toBe(true);
    expect(lower.isOpen()).toBe(false);
    expect(stack.closeTop()).toBe(false);
  });
});
