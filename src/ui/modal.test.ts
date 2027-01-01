import { describe, expect, it, vi } from 'vitest';
import { createModalController, createModalStack } from './modal';

function createFakeElement(initialClasses: string[] = []) {
  const classes = new Set(initialClasses);
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const el = {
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
    querySelectorAll: () => [],
  };
  return el;
}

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
