import { generateDailyStage, generateRandomStageFast } from '../core/dailyGenerator';
import type { DailyArchetype } from '../core/dailyClient';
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
  const stage = {
    ...result.stage,
    id: `random-${seed}`,
    number: 0,
    title: `ランダム #${seed}`,
    titleEn: `Random #${seed}`,
    introLineJa: `🎲 #${seed}`,
    introLineEn: `🎲 #${seed}`,
  };
  const payload: RandomWorkerResponse = {
    requestId,
    stage,
    archetype,
    seed,
    hash,
    solutionRate: result.solutionRate,
    patterns: result.patterns,
  };
  self.postMessage(payload);
};
