import type { DifficultyStars } from './difficulty';
import type { ClearRank, StageDefinition } from './types';

export const RANK_POLICY_VERSION = 4;

const RANK_MULTIPLIER = 1.5;
const B_RANK_MULTIPLIER = RANK_MULTIPLIER * RANK_MULTIPLIER;
const CHALLENGE_RANK_MULTIPLIER = 1.5;

/** Fit the campaign's S/A/B cutoffs in seconds, then round up to whole seconds. */
export function fittedRankThresholds(level: DifficultyStars): StageDefinition['rankThresholds'] {
  const square = level * level;
  const s = Math.ceil((255 * square - 711 * level + 1071) / 70) * 1000;
  const a = Math.ceil((675 * square - 1551 * level + 2940) / 140) * 1000;
  const b = Math.ceil((2115 * square - 2547 * level + 10332) / 280) * 1000;
  // Store base values so the shared rank multipliers recover the fitted cutoffs.
  return { S: s / RANK_MULTIPLIER, A: a / RANK_MULTIPLIER, B: b / B_RANK_MULTIPLIER };
}

export function challengeRankThresholds(level: DifficultyStars): StageDefinition['rankThresholds'] {
  const thresholds = effectiveRankThresholds(fittedRankThresholds(level));
  const roundUpSeconds = (timeMs: number): number =>
    Math.ceil(timeMs * CHALLENGE_RANK_MULTIPLIER / 1000) * 1000;
  return {
    S: roundUpSeconds(thresholds.S) / RANK_MULTIPLIER,
    A: roundUpSeconds(thresholds.A) / RANK_MULTIPLIER,
    B: roundUpSeconds(thresholds.B) / B_RANK_MULTIPLIER,
  };
}

export function effectiveRankThresholds(thresholds: StageDefinition['rankThresholds']): StageDefinition['rankThresholds'] {
  return {
    S: thresholds.S * RANK_MULTIPLIER,
    A: thresholds.A * RANK_MULTIPLIER,
    B: thresholds.B * B_RANK_MULTIPLIER,
  };
}

export function rankForTime(timeMs: number, thresholds: StageDefinition['rankThresholds']): ClearRank {
  const effective = effectiveRankThresholds(thresholds);
  if (timeMs <= effective.S) return 'S';
  if (timeMs <= effective.A) return 'A';
  if (timeMs <= effective.B) return 'B';
  return 'C';
}
