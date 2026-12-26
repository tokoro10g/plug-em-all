import { describe, expect, it, vi } from 'vitest';
import { createBackGuard } from './backGuard';

function fakeHistory() {
  const h = {
    state: null as unknown,
    pushState: vi.fn((s: unknown) => {
      h.state = s;
    }),
    // Real browsers apply history.back() asynchronously; tests clear state themselves before popstate
    back: vi.fn(),
  };
  return h;
}

function make(guarded: () => boolean) {
  const history = fakeHistory();
  const onBackBlocked = vi.fn();
  const g = createBackGuard({ isGuardedScreen: guarded, onBackBlocked, history, getHref: () => 'x#d=1' });
  return { history, onBackBlocked, g };
}

describe('createBackGuard', () => {
  it('pushes a sentinel once and is idempotent', () => {
    const { history, g } = make(() => true);
    g.arm();
    g.arm();
    expect(history.pushState).toHaveBeenCalledTimes(1);
  });

  it('intercepts back on guarded screens and re-pushes the sentinel', () => {
    const { history, onBackBlocked, g } = make(() => true);
    expect(g.handlePopState()).toBe(true);
    expect(onBackBlocked).toHaveBeenCalledTimes(1);
    expect(history.pushState).toHaveBeenCalledTimes(1);
  });

  it('lets back through on unguarded screens', () => {
    const { history, onBackBlocked, g } = make(() => false);
    expect(g.handlePopState()).toBe(false);
    expect(onBackBlocked).not.toHaveBeenCalled();
    expect(history.pushState).not.toHaveBeenCalled();
  });

  it('disarm consumes the sentinel and swallows its popstate without side effects', () => {
    let guarded = true;
    const { history, onBackBlocked, g } = make(() => guarded);
    g.arm();
    guarded = false;
    g.disarm();
    g.disarm(); // no double back while in flight
    expect(history.back).toHaveBeenCalledTimes(1);
    history.state = null; // browser finished traversing
    expect(g.handlePopState()).toBe(true);
    expect(onBackBlocked).not.toHaveBeenCalled();
    // sentinel is gone: the next real Back is not intercepted
    expect(g.handlePopState()).toBe(false);
  });

  it('disarm is a no-op when no sentinel exists', () => {
    const { history, g } = make(() => false);
    g.disarm();
    expect(history.back).not.toHaveBeenCalled();
  });

  it('re-arms if a guarded state began while cleanup was in flight', () => {
    let guarded = false;
    const { history, g } = make(() => guarded);
    g.arm();
    g.disarm();
    guarded = true;
    g.arm(); // sentinel still present (back pending) -> no push
    expect(history.pushState).toHaveBeenCalledTimes(1);
    history.state = null;
    g.handlePopState(); // cleanup popstate arrives
    expect(history.pushState).toHaveBeenCalledTimes(2);
  });
});
