import { generateDailyStage, generateRandomStageFast } from '../core/stageGenerator';
import { getStrings } from '../core/i18n';
import type { DailyArchetype } from '../core/dailyClient';
import {
  estimatedRateToStars,
  estimateStageDifficultyRate,
  formatDifficultyStars,
  solutionRateToStars,
} from '../core/difficulty';
import { encodeRandomHash } from '../core/randomLink';

export interface RandomWorkerRequest {
  requestId: number;
  archetype: DailyArchetype;
  seed: string;
  version?: 'v1' | 'v2';
}

export interface RandomWorkerResponse {
  requestId: number;
  stage: ReturnType<typeof generateDailyStage>['stage'];
  archetype: DailyArchetype;
  seed: string;
  hash: string;
  solutionRate: number;
  patterns: number;
}

self.onmessage = (event: MessageEvent<RandomWorkerRequest>) => {
  const { requestId, archetype, seed, version = 'v2' } = event.data;
  const result =
    version === 'v1'
      ? generateDailyStage(`rand-v1:${seed}`, archetype)
      : generateRandomStageFast(`rand-v2:${seed}`, archetype);
  const hash = encodeRandomHash(archetype, seed, version);
  const hasExactRate = version === 'v1' && result.solutionRate > 0;
  const rate = hasExactRate
    ? result.solutionRate
    : estimateStageDifficultyRate(result.stage, `${version}:${seed}`, 240);
  const stars = formatDifficultyStars(
    hasExactRate ? solutionRateToStars(rate) : estimatedRateToStars(rate)
  );
  const diffSuffix = hasExactRate ? ` (${(rate * 100).toFixed(1)}%)` : '';
  const difficultyLabelJa = getStrings('ja').difficultyLabel(stars, diffSuffix);
  const difficultyLabelEn = getStrings('en').difficultyLabel(stars, diffSuffix);
  const stage = {
    ...result.stage,
    id: version === 'v1' ? `random-${seed}` : `random-v2-${archetype}-${seed}`,
    number: 0,
    title: getStrings('ja').randomStageTitle(seed),
    titleEn: getStrings('en').randomStageTitle(seed),
    introLineJa: `🎲 #${seed}\n${difficultyLabelJa}`,
    introLineEn: `🎲 #${seed}\n${difficultyLabelEn}`,
    difficultyLabelJa,
    difficultyLabelEn,
  };
  const payload: RandomWorkerResponse = {
    requestId,
    stage,
    archetype,
    seed,
    hash,
    solutionRate: rate,
    patterns: result.patterns,
  };
  self.postMessage(payload);
};
