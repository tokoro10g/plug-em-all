import type { StageDefinition } from './types';

export type DailyArchetype =
  | 'wide-end'
  | 'mixed-rot-4'
  | 'cube-compact'
  | 'dual-side-wing'
  | 'twin-tower-3';

export const ARCHETYPE_LABELS: Record<DailyArchetype, { ja: string; en: string }> = {
  'wide-end': { ja: '中央スイッチ', en: 'Mid-Switch' },
  'mixed-rot-4': { ja: '縦横4口+C', en: 'Mix-Rot 4+C' },
  'cube-compact': { ja: 'キューブ3面', en: '3-Face Cube' },
  'dual-side-wing': { ja: '両側面ウィング', en: 'Winged 3-Face' },
  'twin-tower-3': { ja: '縦長2段タワー', en: 'Tall Tower' },
};

export interface DailyIndexEntry {
  dateKey: string;
  archetype: DailyArchetype;
  patterns: number;
  solutionRate: number;
}

export interface DailyManifest {
  updatedAt: string;
  entries: DailyIndexEntry[];
}

export interface PreGeneratedDailyStage {
  dateKey: string;
  archetype: DailyArchetype;
  stage: StageDefinition;
  validCount: number;
  patterns: number;
  solutionRate: number;
}

let cachedManifest: DailyManifest | null = null;
const cachedStages = new Map<string, PreGeneratedDailyStage>();

function dailyBaseUrl(): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  return base.endsWith('/') ? `${base}daily/` : `${base}/daily/`;
}

/** Format a local Date as YYYY-MM-DD (uses the player's local timezone). */
export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Latest daily dateKey allowed via a direct `#d=YYYY-MM-DD` share link (local today + 1 day).
 * Lets players in behind-JST timezones open official JST daily posts immediately while keeping
 * the title menu strictly on local today.
 */
export function getMaxSharedDailyDateKey(date: Date = new Date()): string {
  const tomorrow = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  return getLocalDateKey(tomorrow);
}

/** Exclude any pre-generated entries dated after the player's local today key. */
export function filterAvailableDailyEntries(
  entries: DailyIndexEntry[],
  todayKey: string = getLocalDateKey()
): DailyIndexEntry[] {
  return entries.filter((e) => e.dateKey <= todayKey);
}

/** Fetch the weekly pre-generated daily challenge manifest (cached in memory). */
export async function loadDailyManifest(): Promise<DailyManifest | null> {
  if (cachedManifest) return cachedManifest;
  try {
    const res = await fetch(`${dailyBaseUrl()}index.json`);
    if (!res.ok) return null;
    const data = (await res.json()) as DailyManifest;
    cachedManifest = data;
    return data;
  } catch {
    return null;
  }
}

/** Encode a shareable URL hash like `#d=2026-12-25`. */
export function encodeDailyHash(dateKey: string): string {
  return `#d=${dateKey}`;
}

/** Parse a shareable `#d=YYYY-MM-DD` hash (returns null if invalid or absent). */
export function parseDailyHash(hash: string): string | null {
  const clean = hash.replace(/^#/, '');
  const match = /^d=(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

/** Fetch a pre-generated daily challenge JSON by dateKey (YYYY-MM-DD). */
export async function loadDailyStage(dateKey: string): Promise<PreGeneratedDailyStage | null> {
  if (!parseDailyHash(`#d=${dateKey}`)) return null;
  const cached = cachedStages.get(dateKey);
  if (cached) return cached;
  try {
    const res = await fetch(`${dailyBaseUrl()}${dateKey}.json`);
    if (!res.ok) return null;
    const data = (await res.json()) as PreGeneratedDailyStage;
    cachedStages.set(dateKey, data);
    return data;
  } catch {
    return null;
  }
}
