import { describe, expect, it } from 'vitest';
import {
  computeFitZoomFactor,
  computeScreenSnapRadius,
  computeShowcaseDistance,
  normalizeAngleNear,
} from './cameraMath';

describe('cameraMath', () => {
  it('normalizes angles to the nearest equivalent branch around reference', () => {
    const ref = Math.PI / 2;
    const wrapped = normalizeAngleNear(ref + Math.PI * 2 + 0.1, ref);
    expect(wrapped).toBeCloseTo(ref + 0.1, 10);

    const wrappedNeg = normalizeAngleNear(ref - Math.PI * 4 - 0.25, ref);
    expect(wrappedNeg).toBeCloseTo(ref - 0.25, 10);
  });

  it('computes fit zoom factor >= 1.0 and increases for larger radius or narrower aspect', () => {
    const small = computeFitZoomFactor(2, 42, 16 / 9, 10);
    const large = computeFitZoomFactor(12, 42, 16 / 9, 10);
    const narrow = computeFitZoomFactor(12, 42, 0.6, 10);

    expect(small).toBe(1.0);
    expect(large).toBeGreaterThan(1.0);
    expect(narrow).toBeGreaterThan(large);
  });

  it('clamps showcase distance within [8.2, 18.0]', () => {
    expect(computeShowcaseDistance(0.5, 0.5, 42, 1.5)).toBe(8.2);
    expect(computeShowcaseDistance(50, 50, 42, 1.0)).toBe(18.0);
    const mid = computeShowcaseDistance(4.2, 4.2, 42, 1.0);
    expect(mid).toBeGreaterThan(8.2);
    expect(mid).toBeLessThan(18.0);
  });

  it('clamps screen snap radius within [68, 115] pixels', () => {
    expect(computeScreenSnapRadius(320, 400)).toBe(68);
    expect(computeScreenSnapRadius(1920, 1080)).toBe(115);
    expect(computeScreenSnapRadius(700, 700)).toBeCloseTo(98, 5);
  });
});
