import type { ClearRank, StageDefinition } from './types';
import { RANK_POLICY_VERSION, rankForTime } from './rankThresholds';

export const PROGRESS_STORAGE_KEY = 'plug-em-all.progress.v1';
export const PREFERENCES_STORAGE_KEY = 'plug-em-all.prefs.v1';

export interface FeedbackPreferences {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
}

export interface StageRecord {
  stageId: string;
  cleared: boolean;
  bestTimeMs: number | null;
  bestRank: ClearRank | null;
  bestTimeMoves: number | null;
  minMoves: number | null;
  clearCount: number;
  lastClearedAt: number | null;
  rankPolicyVersion?: number;
}

export interface PlayerStats {
  totalClears: number;
  totalPlayTimeMs: number;
  totalTaps: number;
  totalDrags: number;
  totalCollisions: number;
  totalUsbWrongWay: number;
  totalResets: number;
  totalHints: number;
  achievementCounts: Record<string, number>;
}

export interface ProgressStoreData {
  version: 1;
  stages: Record<string, StageRecord>;
  achievements?: string[];
  stats?: PlayerStats;
  tutorialSeen?: boolean;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface ClearRecordResult {
  record: StageRecord;
  isNewBest: boolean;
  prevBestTimeMs: number | null;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted/private-mode storage access errors
  }
  return null;
}

function createEmptyStats(): PlayerStats {
  return {
    totalClears: 0,
    totalPlayTimeMs: 0,
    totalTaps: 0,
    totalDrags: 0,
    totalCollisions: 0,
    totalUsbWrongWay: 0,
    totalResets: 0,
    totalHints: 0,
    achievementCounts: {},
  };
}

function createEmptyStageRecord(stageId: string): StageRecord {
  return {
    stageId,
    cleared: false,
    bestTimeMs: null,
    bestRank: null,
    bestTimeMoves: null,
    minMoves: null,
    clearCount: 0,
    lastClearedAt: null,
  };
}

export function loadProgress(storage: StorageLike | null = getDefaultStorage()): ProgressStoreData {
  if (!storage) return { version: 1, stages: {} };
  try {
    const raw = storage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return { version: 1, stages: {} };
    const parsed = JSON.parse(raw) as Partial<ProgressStoreData>;
    if (parsed && parsed.version === 1 && parsed.stages && typeof parsed.stages === 'object') {
      const s = parsed.stats;
      return {
        version: 1,
        stages: { ...parsed.stages },
        achievements: Array.isArray(parsed.achievements) ? [...parsed.achievements] : [],
        tutorialSeen: Boolean(parsed.tutorialSeen),
        stats: {
          totalClears: typeof s?.totalClears === 'number' ? s.totalClears : 0,
          totalPlayTimeMs: typeof s?.totalPlayTimeMs === 'number' ? s.totalPlayTimeMs : 0,
          totalTaps: typeof s?.totalTaps === 'number' ? s.totalTaps : 0,
          totalDrags: typeof s?.totalDrags === 'number' ? s.totalDrags : 0,
          totalCollisions: typeof s?.totalCollisions === 'number' ? s.totalCollisions : 0,
          totalUsbWrongWay: typeof s?.totalUsbWrongWay === 'number' ? s.totalUsbWrongWay : 0,
          totalResets: typeof s?.totalResets === 'number' ? s.totalResets : 0,
          totalHints: typeof s?.totalHints === 'number' ? s.totalHints : 0,
          achievementCounts:
            s?.achievementCounts && typeof s.achievementCounts === 'object'
              ? { ...s.achievementCounts }
              : {},
        },
      };
    }
  } catch {
    // Ignore corrupted JSON or storage errors
  }
  return { version: 1, stages: {} };
}

function saveProgress(
  data: ProgressStoreData,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function getStageRecord(
  stageId: string,
  storage: StorageLike | null = getDefaultStorage()
): StageRecord {
  const data = loadProgress(storage);
  return data.stages[stageId] ?? createEmptyStageRecord(stageId);
}

export function recordStageClear(
  stageId: string,
  clearTimeMs: number,
  rankForTime: (timeMs: number) => ClearRank,
  moveCount: number,
  storage: StorageLike | null = getDefaultStorage(),
  nowMs = Date.now()
): ClearRecordResult {
  const data = loadProgress(storage);
  const existing = data.stages[stageId] ?? createEmptyStageRecord(stageId);
  const prevBestTimeMs = existing.bestTimeMs;
  const isNewBest = prevBestTimeMs === null || clearTimeMs < prevBestTimeMs;
  const bestTimeMs = prevBestTimeMs !== null && !isNewBest ? prevBestTimeMs : clearTimeMs;

  const updated: StageRecord = {
    stageId,
    cleared: true,
    bestTimeMs,
    bestRank: rankForTime(bestTimeMs),
    bestTimeMoves: isNewBest ? moveCount : existing.bestTimeMoves,
    minMoves:
      existing.minMoves === null ? moveCount : Math.min(existing.minMoves, moveCount),
    clearCount: existing.clearCount + 1,
    lastClearedAt: nowMs,
    rankPolicyVersion: RANK_POLICY_VERSION,
  };

  data.stages[stageId] = updated;
  saveProgress(data, storage);
  return { record: updated, isNewBest, prevBestTimeMs };
}

export function rerankStageRecords(
  stages: readonly Pick<StageDefinition, 'id' | 'rankThresholds'>[],
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  const data = loadProgress(storage);
  let changed = false;
  for (const stage of stages) {
    const record = data.stages[stage.id];
    if (!record || record.bestTimeMs === null || record.rankPolicyVersion === RANK_POLICY_VERSION) continue;
    record.bestRank = rankForTime(record.bestTimeMs, stage.rankThresholds);
    record.rankPolicyVersion = RANK_POLICY_VERSION;
    changed = true;
  }
  if (!changed) return true;
  return saveProgress(data, storage);
}

export function loadStats(storage: StorageLike | null = getDefaultStorage()): PlayerStats {
  const data = loadProgress(storage);
  return data.stats ?? createEmptyStats();
}

export function incrementStats(
  delta: Partial<Omit<PlayerStats, 'achievementCounts'>>,
  storage: StorageLike | null = getDefaultStorage()
): PlayerStats {
  const data = loadProgress(storage);
  const curr = data.stats ?? createEmptyStats();
  const next: PlayerStats = {
    totalClears: curr.totalClears + (delta.totalClears ?? 0),
    totalPlayTimeMs: curr.totalPlayTimeMs + (delta.totalPlayTimeMs ?? 0),
    totalTaps: curr.totalTaps + (delta.totalTaps ?? 0),
    totalDrags: curr.totalDrags + (delta.totalDrags ?? 0),
    totalCollisions: curr.totalCollisions + (delta.totalCollisions ?? 0),
    totalUsbWrongWay: curr.totalUsbWrongWay + (delta.totalUsbWrongWay ?? 0),
    totalResets: curr.totalResets + (delta.totalResets ?? 0),
    totalHints: curr.totalHints + (delta.totalHints ?? 0),
    achievementCounts: { ...curr.achievementCounts },
  };
  data.stats = next;
  saveProgress(data, storage);
  return next;
}

export function unlockAchievements(
  ids: string[],
  storage: StorageLike | null = getDefaultStorage()
): { newlyUnlocked: string[]; allUnlocked: string[] } {
  const data = loadProgress(storage);
  const set = new Set<string>(data.achievements ?? []);
  const stats = data.stats ?? createEmptyStats();
  const newlyUnlocked: string[] = [];
  for (const id of ids) {
    if (!set.has(id)) {
      set.add(id);
      newlyUnlocked.push(id);
    }
    stats.achievementCounts[id] = (stats.achievementCounts[id] ?? 0) + 1;
  }
  const allUnlocked = Array.from(set);
  if (ids.length > 0) {
    data.achievements = allUnlocked;
    data.stats = stats;
    saveProgress(data, storage);
  }
  return { newlyUnlocked, allUnlocked };
}

export function hasSeenTutorial(storage: StorageLike | null = getDefaultStorage()): boolean {
  return Boolean(loadProgress(storage).tutorialSeen);
}

export function markTutorialSeen(storage: StorageLike | null = getDefaultStorage()): void {
  const data = loadProgress(storage);
  if (data.tutorialSeen) return;
  data.tutorialSeen = true;
  saveProgress(data, storage);
}

export function clearAllProgress(storage: StorageLike | null = getDefaultStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function loadFeedbackPreferences(
  storage: StorageLike | null = getDefaultStorage()
): FeedbackPreferences {
  const defaults: FeedbackPreferences = { soundEnabled: true, hapticsEnabled: true };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<FeedbackPreferences>;
    return {
      soundEnabled: typeof parsed?.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      hapticsEnabled: typeof parsed?.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
    };
  } catch {
    return defaults;
  }
}

export function saveFeedbackPreferences(
  prefs: FeedbackPreferences,
  storage: StorageLike | null = getDefaultStorage()
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}
