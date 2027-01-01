import { describe, expect, it } from 'vitest';
import {
  clearAllProgress,
  getStageRecord,
  hasSeenTutorial,
  incrementStats,
  loadFeedbackPreferences,
  loadProgress,
  loadStats,
  markTutorialSeen,
  PREFERENCES_STORAGE_KEY,
  PROGRESS_STORAGE_KEY,
  recordStageClear,
  rerankStageRecords,
  saveFeedbackPreferences,
  type StorageLike,
} from './storage';
import type { ClearRank } from './types';
import { challengeRankThresholds, fittedRankThresholds, RANK_POLICY_VERSION } from './rankThresholds';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('localStorage progress & best-time persistence', () => {
  it('records first clear, updates best time only when faster, and persists clear count & min moves', () => {
    const store = createMemoryStorage();

    const initial = getStageRecord('stage-1', store);
    expect(initial.cleared).toBe(false);
    expect(initial.bestTimeMs).toBeNull();

    const rankForTime = (timeMs: number): ClearRank => timeMs <= 12_500 ? 'S' : 'A';
    const first = recordStageClear('stage-1', 12_500, rankForTime, 7, store, 1000);
    expect(first.isNewBest).toBe(true);
    expect(first.prevBestTimeMs).toBeNull();
    expect(first.record.cleared).toBe(true);
    expect(first.record.bestTimeMs).toBe(12_500);
    expect(first.record.bestRank).toBe('S');
    expect(first.record.bestTimeMoves).toBe(7);
    expect(first.record.clearCount).toBe(1);

    // Slower run with fewer moves: bestTimeMs stays 12_500, but minMoves & clearCount update!
    const slower = recordStageClear('stage-1', 19_000, rankForTime, 5, store, 2000);
    expect(slower.isNewBest).toBe(false);
    expect(slower.prevBestTimeMs).toBe(12_500);
    expect(slower.record.bestTimeMs).toBe(12_500);
    expect(slower.record.bestRank).toBe('S');
    expect(slower.record.bestTimeMoves).toBe(7);
    expect(slower.record.minMoves).toBe(5);
    expect(slower.record.clearCount).toBe(2);

    // Faster run: replaces bestTimeMs and marks isNewBest = true!
    const faster = recordStageClear('stage-1', 8_200, rankForTime, 6, store, 3000);
    expect(faster.isNewBest).toBe(true);
    expect(faster.prevBestTimeMs).toBe(12_500);
    expect(faster.record.bestTimeMs).toBe(8_200);
    expect(faster.record.bestTimeMoves).toBe(6);
    expect(faster.record.minMoves).toBe(5);
    expect(faster.record.clearCount).toBe(3);

    // Reloading from storage preserves everything
    const reloaded = getStageRecord('stage-1', store);
    expect(reloaded).toEqual(faster.record);

    clearAllProgress(store);
    expect(getStageRecord('stage-1', store).cleared).toBe(false);
  });

  it('recalculates the saved best rank on a slower replay without changing the best time', () => {
    const store = createMemoryStorage();
    recordStageClear('stage-1', 7_000, () => 'A', 7, store, 1000);

    const result = recordStageClear('stage-1', 12_000, (timeMs) => timeMs <= 7_500 ? 'S' : 'A', 5, store, 2000);
    expect(result.isNewBest).toBe(false);
    expect(result.record.bestTimeMs).toBe(7_000);
    expect(result.record.bestTimeMoves).toBe(7);
    expect(result.record.bestRank).toBe('S');
    expect(getStageRecord('stage-1', store).bestRank).toBe('S');
  });

  it('reranks old records without changing their best time or other progress', () => {
    const store = createMemoryStorage();
    recordStageClear('stage-1', 9_500, () => 'S', 7, store, 1000);
    const progress = loadProgress(store);
    delete progress.stages['stage-1'].rankPolicyVersion;
    store.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));

    expect(rerankStageRecords([{ id: 'stage-1', rankThresholds: fittedRankThresholds(1) }], store)).toBe(true);
    const record = getStageRecord('stage-1', store);
    expect(record.bestRank).toBe('A');
    expect(record.bestTimeMs).toBe(9_500);
    expect(record.bestTimeMoves).toBe(7);
    expect(record.clearCount).toBe(1);
    expect(record.rankPolicyVersion).toBe(RANK_POLICY_VERSION);
    expect(rerankStageRecords([{ id: 'stage-1', rankThresholds: fittedRankThresholds(5) }], store)).toBe(true);
    expect(getStageRecord('stage-1', store).bestRank).toBe('A');
  });

  it('updates daily and random records at the newly rounded cutoff', () => {
    const store = createMemoryStorage();
    const ids = ['daily-2026-12-25', 'random-v3-cube-compact-abc123'];
    for (const id of ids) recordStageClear(id, 13_700, () => 'A', 7, store, 1000);
    const progress = loadProgress(store);
    for (const id of ids) progress.stages[id].rankPolicyVersion = 3;
    store.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));

    expect(rerankStageRecords(ids.map((id) => ({
      id,
      rankThresholds: challengeRankThresholds(1),
    })), store)).toBe(true);
    for (const id of ids) {
      const record = getStageRecord(id, store);
      expect(record.bestRank).toBe('S');
      expect(record.bestTimeMs).toBe(13_700);
      expect(record.rankPolicyVersion).toBe(RANK_POLICY_VERSION);
    }
  });

  it('gracefully handles corrupted storage payloads', () => {
    const store = createMemoryStorage();
    store.setItem(PROGRESS_STORAGE_KEY, '{not valid json');
    expect(loadProgress(store)).toEqual({ version: 1, stages: {} });
  });

  it('persists daily challenge clear state, best time, and best rank independently by date key', () => {
    const store = createMemoryStorage();
    const rankForTime = (timeMs: number): ClearRank => timeMs <= 20_000 ? 'S' : 'A';
    recordStageClear('daily-2026-12-25', 28_500, rankForTime, 12, store, 100);
    recordStageClear('daily-2026-12-25', 19_200, rankForTime, 10, store, 200);

    const rec = getStageRecord('daily-2026-12-25', store);
    expect(rec.cleared).toBe(true);
    expect(rec.bestTimeMs).toBe(19_200);
    expect(rec.bestRank).toBe('S');
    expect(rec.clearCount).toBe(2);

    // Different daily date stays uncleared
    expect(getStageRecord('daily-2026-12-26', store).cleared).toBe(false);
  });

  it('tracks tutorial seen state and resets it with clearAllProgress', () => {
    const store = createMemoryStorage();
    expect(hasSeenTutorial(store)).toBe(false);
    markTutorialSeen(store);
    expect(hasSeenTutorial(store)).toBe(true);
    clearAllProgress(store);
    expect(hasSeenTutorial(store)).toBe(false);
  });

  it('initializes hint stats for older saves and preserves their count', () => {
    const store = createMemoryStorage();
    store.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({
      version: 1, stages: {}, stats: { totalClears: 3 },
    }));
    expect(loadStats(store).totalHints).toBe(0);
    incrementStats({ totalHints: 1 }, store);
    incrementStats({ totalHints: 1, totalDrags: 1 }, store);
    expect(loadStats(store).totalHints).toBe(2);
    expect(loadStats(store).totalClears).toBe(3);
    clearAllProgress(store);
    expect(loadStats(store).totalHints).toBe(0);
  });

  it('persists sound and haptics preferences independently from progress reset', () => {
    const store = createMemoryStorage();
    expect(loadFeedbackPreferences(store)).toEqual({ soundEnabled: true, hapticsEnabled: true });

    saveFeedbackPreferences({ soundEnabled: false, hapticsEnabled: true }, store);
    expect(loadFeedbackPreferences(store)).toEqual({ soundEnabled: false, hapticsEnabled: true });

    clearAllProgress(store);
    expect(loadFeedbackPreferences(store)).toEqual({ soundEnabled: false, hapticsEnabled: true });

    store.setItem(PREFERENCES_STORAGE_KEY, '{bad json');
    expect(loadFeedbackPreferences(store)).toEqual({ soundEnabled: true, hapticsEnabled: true });
  });
});
