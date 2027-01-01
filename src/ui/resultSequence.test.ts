import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoundEffects } from '../audio/sfx';
import { formatTimeMs, GameStateManager, type GameSnapshot } from '../core/gameState';
import { STAGES } from '../core/stages';
import type { ClearRecordResult } from '../core/storage';
import type { ResultEffects } from '../scene/ResultEffects';
import { computeResultBonuses, ResultSequenceAnimator } from './resultSequence';

function createBaseSnapshot(overrides: Partial<GameSnapshot> = {}): GameSnapshot {
  const base = new GameStateManager(STAGES[0]).getSnapshot();
  return {
    ...base,
    elapsedMs: 12000,
    clearTimeMs: 12000,
    moveCount: 5,
    dragCount: 5,
    tapCount: 0,
    resetCount: 0,
    isCleared: true,
    rank: 'A',
    ...overrides,
  };
}

describe('computeResultBonuses', () => {
  it('includes no-reset bonus when resetCount is 0', () => {
    const bonuses = computeResultBonuses(createBaseSnapshot({ resetCount: 0 }), 'en');
    expect(bonuses.length).toBeGreaterThanOrEqual(1);
    expect(bonuses.some((b) => !b.secret)).toBe(true);
  });

  it('counts direct USB placements accurately', () => {
    const withUsb = computeResultBonuses(
      createBaseSnapshot({
        resetCount: 1,
        placements: {
          phone: { deviceId: 'phone', socketId: 'usb-1', orientation: 0, mode: 'usb-a' } as never,
          lamp: { deviceId: 'lamp', socketId: 'ac-1', orientation: 0, mode: 'ac' } as never,
        },
      }),
      'ja'
    );
    expect(withUsb.some((b) => b.label.includes('USB') && b.label.includes('1'))).toBe(true);
  });

  it('omits no-reset bonus after a reset', () => {
    const withoutResetBonus = computeResultBonuses(createBaseSnapshot({ resetCount: 2 }), 'en');
    const withResetBonus = computeResultBonuses(createBaseSnapshot({ resetCount: 0 }), 'en');
    expect(withoutResetBonus.length).toBeLessThan(withResetBonus.length);
  });
});

function createMockClassList() {
  const classes = new Set<string>();
  return {
    add: vi.fn((...tokens: string[]) => {
      for (const t of tokens) classes.add(t);
    }),
    remove: vi.fn((...tokens: string[]) => {
      for (const t of tokens) classes.delete(t);
    }),
    contains: (token: string) => classes.has(token),
  };
}

function setupAnimator(bonusCount = 2) {
  let nextRafId = 1;
  const rafQueue = new Map<number, FrameRequestCallback>();
  let nextTimerId = 100;
  const timers = new Map<number, () => void>();

  const cancelAnimationFrameMock = vi.fn((id: number) => {
    rafQueue.delete(id);
  });
  const clearTimeoutMock = vi.fn((id: number) => {
    timers.delete(id);
  });

  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', cancelAnimationFrameMock);
  vi.stubGlobal('window', {
    setTimeout: vi.fn((cb: () => void) => {
      const id = nextTimerId++;
      timers.set(id, cb);
      return id;
    }),
    clearTimeout: clearTimeoutMock,
  });
  vi.spyOn(performance, 'now').mockReturnValue(0);

  const resultFx = {
    burst: vi.fn(),
    stop: vi.fn(),
  };
  const sfx = {
    playResultTick: vi.fn(),
    playRankSlam: vi.fn(),
    playBonusPop: vi.fn(),
  };
  const cardClassList = createMockClassList();
  const rankClassList = createMockClassList();
  const cardEl = { classList: cardClassList } as unknown as HTMLElement;
  const rankEl = {
    classList: rankClassList,
    style: { opacity: '' },
    offsetWidth: 0,
  } as unknown as HTMLElement;
  const timeEl = { textContent: '' } as unknown as HTMLElement;
  const bonusesEl = { children: { length: bonusCount } } as unknown as HTMLElement;

  const animator = new ResultSequenceAnimator({
    resultFx: resultFx as unknown as ResultEffects,
    sfx: sfx as unknown as SoundEffects,
    cardEl,
    rankEl,
    timeEl,
    bonusesEl,
    isClearedScreen: () => true,
  });

  return {
    animator,
    resultFx,
    sfx,
    cardClassList,
    rankClassList,
    rankEl,
    timeEl,
    cancelAnimationFrameMock,
    clearTimeoutMock,
    getActiveRafIds: () => [...rafQueue.keys()],
    getActiveTimerIds: () => [...timers.keys()],
    runNextFrame(now: number) {
      const first = rafQueue.entries().next();
      if (first.done) throw new Error('No animation frame scheduled');
      const [id, cb] = first.value;
      rafQueue.delete(id);
      cb(now);
    },
    flushTimers() {
      for (const cb of [...timers.values()]) cb();
      timers.clear();
    },
  };
}

function createSavedRecord(): ClearRecordResult {
  return {
    record: {
      stageId: STAGES[0].id,
      cleared: true,
      bestTimeMs: 12340,
      bestRank: 'A',
      bestTimeMoves: 5,
      minMoves: 5,
      clearCount: 1,
      lastClearedAt: 1000,
    },
    isNewBest: true,
    prevBestTimeMs: null,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ResultSequenceAnimator', () => {
  it('cancels RAF/timers, stops resultFx, and restores final UI state when cleared mid-animation', () => {
    const {
      animator,
      resultFx,
      sfx,
      cardClassList,
      rankClassList,
      rankEl,
      timeEl,
      cancelAnimationFrameMock,
      clearTimeoutMock,
      getActiveRafIds,
      getActiveTimerIds,
      runNextFrame,
      flushTimers,
    } = setupAnimator(2);

    const snap = createBaseSnapshot({ clearTimeMs: 12340, elapsedMs: 12340, rank: 'A' });
    animator.play(snap, createSavedRecord());

    expect(resultFx.burst).toHaveBeenCalledWith('A', true);
    expect(rankEl.style.opacity).toBe('0');
    expect(getActiveRafIds()).toHaveLength(1);
    const scheduledTimers = getActiveTimerIds();
    expect(scheduledTimers).toHaveLength(2);

    // Advance one mid-roll frame so timeEl shows an intermediate value and a new RAF is queued.
    runNextFrame(230);
    expect(timeEl.textContent).not.toBe(formatTimeMs(12340));
    const activeRafIds = getActiveRafIds();
    expect(activeRafIds).toHaveLength(1);

    resultFx.stop.mockClear();
    cancelAnimationFrameMock.mockClear();
    clearTimeoutMock.mockClear();

    animator.clear();

    expect(cancelAnimationFrameMock).toHaveBeenCalledWith(activeRafIds[0]);
    expect(clearTimeoutMock).toHaveBeenCalledTimes(2);
    for (const timerId of scheduledTimers) {
      expect(clearTimeoutMock).toHaveBeenCalledWith(timerId);
    }
    expect(getActiveRafIds()).toHaveLength(0);
    expect(getActiveTimerIds()).toHaveLength(0);
    expect(resultFx.stop).toHaveBeenCalledTimes(1);
    expect(timeEl.textContent).toBe(formatTimeMs(12340));
    expect(rankEl.style.opacity).toBe('');
    expect(cardClassList.remove).toHaveBeenCalledWith('slam');
    expect(rankClassList.remove).toHaveBeenCalledWith('rank-slam');
    expect(cardClassList.contains('slam')).toBe(false);
    expect(rankClassList.contains('rank-slam')).toBe(false);

    flushTimers();
    expect(sfx.playBonusPop).not.toHaveBeenCalled();
  });

  it('removes slam classes when cleared after the rank slam completes', () => {
    const {
      animator,
      resultFx,
      cardClassList,
      rankClassList,
      timeEl,
      getActiveTimerIds,
      runNextFrame,
    } = setupAnimator(1);

    const snap = createBaseSnapshot({ clearTimeMs: 12340, elapsedMs: 12340, rank: 'S' });
    animator.play(snap, createSavedRecord());
    runNextFrame(460);

    expect(cardClassList.contains('slam')).toBe(true);
    expect(rankClassList.contains('rank-slam')).toBe(true);
    expect(getActiveTimerIds()).toHaveLength(1);

    resultFx.stop.mockClear();
    animator.clear();

    expect(resultFx.stop).toHaveBeenCalledTimes(1);
    expect(timeEl.textContent).toBe(formatTimeMs(12340));
    expect(cardClassList.contains('slam')).toBe(false);
    expect(rankClassList.contains('rank-slam')).toBe(false);
    expect(getActiveTimerIds()).toHaveLength(0);
  });
});
