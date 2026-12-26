import { describe, expect, it, vi } from 'vitest';
import { createBackGuard } from './backGuard';

function fakeHistory() {
  const h = {
    state: null as unknown,
    pushState: vi.fn((s: unknown) => {
      h.state = s;
    }),
  };
  return h;
}

describe('createBackGuard', () => {
  it('pushes a sentinel once and is idempotent', () => {
    const history = fakeHistory();
    const g = createBackGuard({ isGuardedScreen: () => true, onBackBlocked: vi.fn(), history, getHref: () => 'x#d=1' });
    g.arm();
    g.arm();
    expect(history.pushState).toHaveBeenCalledTimes(1);
  });

  it('intercepts back on guarded screens and re-pushes the sentinel', () => {
    const history = fakeHistory();
    const onBackBlocked = vi.fn();
    const g = createBackGuard({ isGuardedScreen: () => true, onBackBlocked, history, getHref: () => 'x' });
    expect(g.handlePopState()).toBe(true);
    expect(onBackBlocked).toHaveBeenCalledTimes(1);
    expect(history.pushState).toHaveBeenCalledTimes(1);
  });

  it('lets back through on unguarded screens', () => {
    const history = fakeHistory();
    const onBackBlocked = vi.fn();
    const g = createBackGuard({ isGuardedScreen: () => false, onBackBlocked, history, getHref: () => 'x' });
    expect(g.handlePopState()).toBe(false);
    expect(onBackBlocked).not.toHaveBeenCalled();
    expect(history.pushState).not.toHaveBeenCalled();
  });
});
