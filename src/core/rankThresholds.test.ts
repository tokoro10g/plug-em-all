import { describe, expect, it } from 'vitest';
import {
  challengeRankThresholds,
  effectiveRankThresholds,
  fittedRankThresholds,
  rankForTime,
} from './rankThresholds';

describe('challenge rank thresholds', () => {
  it('scales and rounds every cutoff up to whole seconds', () => {
    for (const level of [1, 2, 3, 4, 5] as const) {
      const fitted = effectiveRankThresholds(fittedRankThresholds(level));
      const thresholds = challengeRankThresholds(level);
      const challenge = effectiveRankThresholds(thresholds);

      for (const rank of ['S', 'A', 'B'] as const) {
        expect(challenge[rank]).toBe(Math.ceil(fitted[rank] * 1.5 / 1000) * 1000);
      }
      expect(rankForTime(challenge.S, thresholds)).toBe('S');
      expect(rankForTime(challenge.S + 1, thresholds)).toBe('A');
      expect(rankForTime(challenge.A, thresholds)).toBe('A');
      expect(rankForTime(challenge.A + 1, thresholds)).toBe('B');
      expect(rankForTime(challenge.B, thresholds)).toBe('B');
      expect(rankForTime(challenge.B + 1, thresholds)).toBe('C');
    }
  });
});
