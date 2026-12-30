import { generateRandomStageFast, generateStageForVersion } from '../core/stageGenerator';
import { analyzeStageSolutions, type StageSolution } from '../core/solver';
import type { StageDefinition } from '../core/types';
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

export type RandomWorkerRequest =
  | {
      mode?: 'random';
      requestId: number;
      archetype: DailyArchetype;
      seed: string;
      version?: GeneratorVersion;
    }
  | {
      mode: 'opening';
      requestId: number;
      seed: string;
    };

export interface RandomWorkerResponse {
  requestId: number;
  stage: ReturnType<typeof generateStageForVersion>['stage'];
  archetype: DailyArchetype;
  seed: string;
  hash: string;
  solutionRate: number;
  patterns: number;
}

export interface OpeningWorkerResponse {
  mode: 'opening';
  requestId: number;
  stage: StageDefinition;
  solution: StageSolution | null;
}

function stripInitialHosts(stage: StageDefinition): StageDefinition {
  return {
    ...stage,
    adapters: stage.adapters.map((a) => ({
      ...a,
      initialSocketId: undefined,
      initialOrientation: undefined,
      initialHostAdapterId: undefined,
      initialHostPortId: undefined,
      ports: a.ports.map((p) => ({ ...p, initialDeviceId: undefined })),
    })),
    devices: stage.devices.map((d) => ({
      ...d,
      initialSocketId: undefined,
      initialOrientation: undefined,
      initialHostAdapterId: undefined,
      initialHostPortId: undefined,
    })),
  };
}

self.onmessage = (event: MessageEvent<RandomWorkerRequest>) => {
  const req = event.data;
  if (req.mode === 'opening') {
    const generated = generateRandomStageFast(req.seed);
    const stage = stripInitialHosts(generated.stage);
    const analysis = analyzeStageSolutions(stage, {
      sampleCount: 1,
      maxSolutionsToStore: 1,
      collectUniqueSets: false,
      stopAfterSolutions: 1,
    });
    const solution = analysis.solutions[0] ?? analysis.sampleUniqueSolutions[0] ?? null;
    const payload: OpeningWorkerResponse = {
      mode: 'opening',
      requestId: req.requestId,
      stage,
      solution,
    };
    self.postMessage(payload);
    return;
  }

  const { requestId, archetype, seed, version = LATEST_GENERATOR_VERSION } = req;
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
