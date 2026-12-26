/**
 * Intercepts the browser/OS back gesture (Android Back, iOS edge swipe) while a stage is active.
 * A sentinel history entry is pushed on stage start; a `popstate` during play re-pushes it and
 * calls `onBackBlocked` (e.g. open the "back to title?" confirm) instead of leaving the game.
 * Outside guarded screens, back behaves normally.
 */
export interface BackGuardDeps {
  isGuardedScreen: () => boolean;
  onBackBlocked: () => void;
  history?: Pick<History, 'pushState' | 'state'>;
  getHref?: () => string;
}

const MARKER = 'plugBackGuard';

export function createBackGuard(deps: BackGuardDeps) {
  const hist = deps.history ?? window.history;
  const getHref = deps.getHref ?? (() => window.location.href);

  /** Ensure a sentinel entry sits on top of the history stack (idempotent). */
  function arm(): void {
    const state = hist.state as Record<string, unknown> | null;
    if (state && state[MARKER]) return;
    hist.pushState({ [MARKER]: true }, '', getHref());
  }

  /** Handle `popstate`; returns true when the back navigation was intercepted. */
  function handlePopState(): boolean {
    if (!deps.isGuardedScreen()) return false;
    hist.pushState({ [MARKER]: true }, '', getHref());
    deps.onBackBlocked();
    return true;
  }

  return { arm, handlePopState };
}
