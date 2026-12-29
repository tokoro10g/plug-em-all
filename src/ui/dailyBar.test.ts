import { describe, expect, it } from 'vitest';
import type { DailyIndexEntry } from '../core/dailyClient';
import { formatDailyTitle, getRecentDailySlots } from './dailyBar';

function entry(dateKey: string): DailyIndexEntry {
  return { dateKey, archetype: 'wide-end', patterns: 1, solutionRate: 0.1 };
}

describe('recent daily challenges', () => {
  it('shows five recent calendar days, then all older available dates, newest first', () => {
    const entries = [
      entry('2026-12-29'),
      entry('2027-01-02'),
      entry('2026-12-31'),
      entry('2027-01-01'),
    ];
    const slots = getRecentDailySlots(entries, '2027-01-01');
    expect(slots.map((slot) => slot.dateKey)).toEqual([
      '2027-01-01',
      '2026-12-31',
      '2026-12-30',
      '2026-12-29',
      '2026-12-28',
    ]);
    expect(slots.map((slot) => slot.entry?.dateKey)).toEqual([
      '2027-01-01',
      '2026-12-31',
      undefined,
      '2026-12-29',
      undefined,
    ]);
  });

  it('includes older available dates without duplicates or future dates', () => {
    const entries = [
      entry('2026-12-20'),
      entry('2027-01-02'),
      entry('2026-12-22'),
      entry('2026-12-20'),
    ];
    expect(getRecentDailySlots(entries, '2027-01-01').map((slot) => slot.dateKey)).toEqual([
      '2027-01-01',
      '2026-12-31',
      '2026-12-30',
      '2026-12-29',
      '2026-12-28',
      '2026-12-22',
      '2026-12-20',
    ]);
  });

  it('includes available future dates in development, newest first and without duplicates', () => {
    const entries = [
      entry('2027-01-02'),
      entry('2027-01-04'),
      entry('2027-01-02'),
      entry('2026-12-20'),
    ];
    expect(getRecentDailySlots(entries, '2027-01-01', true).map((slot) => slot.dateKey)).toEqual([
      '2027-01-04',
      '2027-01-02',
      '2027-01-01',
      '2026-12-31',
      '2026-12-30',
      '2026-12-29',
      '2026-12-28',
      '2026-12-20',
    ]);
  });

  it('formats the calendar weekday in the selected language', () => {
    expect(formatDailyTitle('2026-12-28', 'en')).toBe('2026-12-28 (Mon)');
    expect(formatDailyTitle('2027-01-01', 'ja')).toBe('2027-01-01 (金)');
  });
});
