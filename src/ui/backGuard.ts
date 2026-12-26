/**
 * Intercepts the browser/OS back gesture (Android Back, iOS edge swipe) while a stage is active.
 * A sentinel history entry is pushed on stage start; a `popstate` during play re-pushes it and
 * calls `onBackBlocked` (e.g. open the "back to title?" confirm) instead of leaving the game.
 * When the guarded state ends, `disarm()` consumes the sentinel so Back behaves normally again
 * (a single press leaves the page from the title/result screens).
 */
export interface BackGuardDeps {
  isGuardedScreen: () => boolean;
  onBackBlocked: () => void;
  history?: Pick<History, 'pushState' | 'state' | 'back'>;
  getHref?: () => string;
}

const MARKER = 'plugBackGuard';

export function createBackGuard(deps: BackGuardDeps) {
  const hist = deps.history ?? window.history;
  const getHref = deps.getHref ?? (() => window.location.href);
  /** True while our own `history.back()` (sentinel cleanup) is in flight. */
  let consuming = false;

  const hasSentinel = (): boolean => {
    const state = hist.state as Record<string, unknown> | null;
    return Boolean(state && state[MARKER]);
  };
  const push = (): void => hist.pushState({ [MARKER]: true }, '', getHref());

  /** Ensure a sentinel entry sits on top of the history stack (idempotent). */
  function arm(): void {
    if (hasSentinel()) return;
    push();
  }

  /** Remove the sentinel (async: resolved by the resulting `popstate`). */
  function disarm(): void {
    if (consuming || !hasSentinel()) return;
    consuming = true;
    hist.back();
  }

  /** Handle `popstate`; returns true when the event was handled by the guard. */
  function handlePopState(): boolean {
    if (consuming) {
      consuming = false;
      // A new guarded state may have started while the cleanup was in flight.
      if (deps.isGuardedScreen()) push();
      return true;
    }
    if (!deps.isGuardedScreen()) return false;
    push();
    deps.onBackBlocked();
    return true;
  }

  return { arm, disarm, handlePopState };
}
