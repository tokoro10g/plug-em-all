import { describe, expect, it } from 'vitest';
import { GameStateManager, type GameSnapshot } from '../core/gameState';
import { STAGES } from '../core/stages';
import { computeResultBonuses } from './resultSequence';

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
