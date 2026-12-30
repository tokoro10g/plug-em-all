import { generateStageForVersion } from '../core/stageGenerator';
import { getStrings } from '../core/i18n';
import type { DailyArchetype } from '../core/dailyClient';
import {
  estimatedRateToStars,
  estimateStageDifficultyRate,
  formatDifficultyStars,
  solutionRateToStars,
} from '../core/difficulty';
import {
  getGeneratorProfile,
  LATEST_GENERATOR_VERSION,
  type GeneratorVersion,
} from '../core/generatorProfiles';
import { encodeRandomHash } from '../core/randomLink';
import { challengeRankThresholds } from '../core/rankThresholds';

export interface RandomWorkerRequest {
  requestId: number;
  archetype: DailyArchetype;
  seed: string;
  version?: GeneratorVersion;
}

export interface RandomWorkerResponse {
  requestId: number;
  stage: ReturnType<typeof generateStageForVersion>['stage'];
  archetype: DailyArchetype;
  seed: string;
  hash: string;
  solutionRate: number;
  patterns: number;
}

self.onmessage = (event: MessageEvent<RandomWorkerRequest>) => {
  const { requestId, archetype, seed, version = LATEST_GENERATOR_VERSION } = event.data;
  const profile = getGeneratorProfile(version);
  const result = generateStageForVersion(version, `rand-${version}:${seed}`, archetype);
  const hash = encodeRandomHash(archetype, seed, version);
  const hasExactRate = !profile.useFastPath && result.solutionRate > 0;
  const rate = hasExactRate
    ? result.solutionRate
    : estimateStageDifficultyRate(result.stage, `${version}:${seed}`, 240);
  const difficulty = hasExactRate ? solutionRateToStars(rate) : estimatedRateToStars(rate);
  const stars = formatDifficultyStars(difficulty);
  const diffSuffix = hasExactRate ? ` (${(rate * 100).toFixed(1)}%)` : '';
  const difficultyLabelJa = getStrings('ja').difficultyLabel(stars, diffSuffix);
  const difficultyLabelEn = getStrings('en').difficultyLabel(stars, diffSuffix);
  const stage = {
    ...result.stage,
    rankThresholds: challengeRankThresholds(difficulty),
    id: profile.useFastPath ? `random-${version}-${archetype}-${seed}` : `random-${seed}`,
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
