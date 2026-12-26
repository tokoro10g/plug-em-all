import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  filterAvailableDailyEntries,
  getLocalDateKey,
  getMaxSharedDailyDateKey,
  loadDailyStage,
  type DailyIndexEntry,
} from './dailyClient';

describe('dailyClient local date filtering', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('formats local date keys as YYYY-MM-DD', () => {
    expect(getLocalDateKey(new Date(2026, 11, 25, 23, 59))).toBe('2026-12-25');
    expect(getLocalDateKey(new Date(2027, 0, 1, 0, 1))).toBe('2027-01-01');
  });

  it('allows up to one day ahead for direct shared daily links (month/year rollover safe)', () => {
    expect(getMaxSharedDailyDateKey(new Date(2026, 11, 25, 16, 45))).toBe('2026-12-26');
    expect(getMaxSharedDailyDateKey(new Date(2026, 11, 31, 23, 59))).toBe('2027-01-01');
  });

  it('hides future daily entries strictly after local today', () => {
    const entries: DailyIndexEntry[] = [
      { dateKey: '2026-12-24', archetype: 'wide-end', patterns: 10, solutionRate: 0.05 },
      { dateKey: '2026-12-25', archetype: 'dual-side-wing', patterns: 20, solutionRate: 0.08 },
      { dateKey: '2026-12-26', archetype: 'twin-tower-3', patterns: 30, solutionRate: 0.1 },
    ];
    expect(filterAvailableDailyEntries(entries, '2026-12-25').map((e) => e.dateKey)).toEqual([
      '2026-12-24',
      '2026-12-25',
    ]);
    expect(filterAvailableDailyEntries(entries, '2026-12-23')).toEqual([]);
  });

  it('rejects malformed, traversal, and impossible dateKeys in loadDailyStage without fetching', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ dateKey: '2026-12-25' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(await loadDailyStage('not-a-date')).toBeNull();
    expect(await loadDailyStage('../index')).toBeNull();
    expect(await loadDailyStage('2026-02-30')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    const loaded = await loadDailyStage('2026-12-25');
    expect(loaded?.dateKey).toBe('2026-12-25');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/daily/2026-12-25.json');
  });
});
