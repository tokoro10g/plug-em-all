import { afterEach, describe, expect, it, vi } from 'vitest';
import { estimatedRateToStars } from '../core/difficulty';
import { challengeRankThresholds } from '../core/rankThresholds';
import { generateStageForVersion } from '../core/stageGenerator';
import type { RandomWorkerRequest, RandomWorkerResponse } from './randomGenerator.worker';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('random stage worker rank thresholds', () => {
  it('uses the displayed difficulty for both existing and new random links', async () => {
    const scope = {
      onmessage: (_event: MessageEvent<RandomWorkerRequest>): void => {},
      postMessage: vi.fn<(response: RandomWorkerResponse) => void>(),
    };
    vi.stubGlobal('self', scope);
    await import('./randomGenerator.worker');

    for (const version of ['v2', 'v3'] as const) {
      const request: RandomWorkerRequest = {
        requestId: 1, version, archetype: 'cube-compact', seed: 'abc123',
      };
      scope.onmessage({ data: request } as MessageEvent<RandomWorkerRequest>);
      const response = scope.postMessage.mock.lastCall?.[0];
      expect(response).toBeDefined();
      expect(response!.stage.rankThresholds).toEqual(
        challengeRankThresholds(estimatedRateToStars(response!.solutionRate))
      );
      const original = generateStageForVersion(version, `rand-${version}:abc123`, 'cube-compact');
      expect(response!.stage.strip).toEqual(original.stage.strip);
      expect(response!.stage.devices).toEqual(original.stage.devices);
      expect(response!.stage.adapters).toEqual(original.stage.adapters);
    }
  });
});
