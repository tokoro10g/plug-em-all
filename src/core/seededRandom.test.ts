import { describe, expect, it } from 'vitest';
import { createRng, formatDateKey, shiftDateKey, shuffle } from './seededRandom';

describe('seededRandom', () => {
  it('produces identical deterministic sequences for the same seed', () => {
    const a = createRng('plug-em-all-test-seed');
    const b = createRng('plug-em-all-test-seed');
    const c = createRng('plug-em-all-other-seed');

    const seqA = Array.from({ length: 8 }, () => a());
    const seqB = Array.from({ length: 8 }, () => b());
    const seqC = Array.from({ length: 8 }, () => c());

    expect(seqA).toEqual(seqB);
    expect(seqA).not.toEqual(seqC);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('shuffles without mutating the input array', () => {
    const input = [1, 2, 3, 4, 5, 6];
    const out = shuffle(createRng('shuffle-seed'), input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...out].sort((x, y) => x - y)).toEqual(input);
  });

  it('formats and shifts local date keys cleanly across month and year boundaries', () => {
    expect(formatDateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateKey('2027-01-01', -1)).toBe('2026-12-31');
  });
});
