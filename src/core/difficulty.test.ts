import { describe, expect, it } from 'vitest';
import {
  estimateStageDifficultyRate,
  formatDifficultyStars,
  solutionRateToStars,
} from './difficulty';
import { STAGE_1, STAGE_6 } from './stages';

describe('difficulty star mapping and fast Monte-Carlo estimator', () => {
  it('maps solution rates cleanly to 1-5 stars', () => {
    expect(solutionRateToStars(0.01)).toBe(5);
    expect(solutionRateToStars(0.04)).toBe(4);
    expect(solutionRateToStars(0.1)).toBe(3);
    expect(solutionRateToStars(0.22)).toBe(2);
    expect(solutionRateToStars(0.5)).toBe(1);
    expect(formatDifficultyStars(3)).toBe('★★★☆☆');
  });

  it('estimates Stage 1 as noticeably easier than Stage 5 (stage-6) deterministically', () => {
    const r1a = estimateStageDifficultyRate(STAGE_1, 'test-s1', 200);
    const r1b = estimateStageDifficultyRate(STAGE_1, 'test-s1', 200);
    const r6 = estimateStageDifficultyRate(STAGE_6, 'test-s6', 200);
    expect(r1a).toBe(r1b);
    expect(r1a).toBeGreaterThan(r6);
  });
});
