import type { DailyIndexEntry } from '../core/dailyClient';
import { formatTimeMs } from '../core/gameState';
import { getStrings, type Language } from '../core/i18n';
import { shiftDateKey } from '../core/seededRandom';
import { STAGES } from '../core/stages';
import { loadProgress } from '../core/storage';

export function isDailyUnlockedFromProgress(
  progress: ReturnType<typeof loadProgress>,
  isDev: boolean
): boolean {
  if (isDev) return true;
  return STAGES.every((s) => Boolean(progress.stages[s.id]?.cleared));
}

export interface DailySlot {
  dateKey: string;
  entry: DailyIndexEntry | undefined;
}

export function getRecentDailySlots(entries: DailyIndexEntry[], todayKey: string, includeFuture = false): DailySlot[] {
  const entriesByDate = new Map(entries.map((entry) => [entry.dateKey, entry]));
  const recentDates = Array.from({ length: 5 }, (_, offset) => shiftDateKey(todayKey, -offset));
  const futureDates = includeFuture
    ? [...entriesByDate.keys()].filter((dateKey) => dateKey > todayKey).sort((a, b) => b.localeCompare(a))
    : [];
  const olderDates = [...entriesByDate.keys()]
    .filter((dateKey) => dateKey < recentDates[4])
    .sort((a, b) => b.localeCompare(a));
  return [...futureDates, ...recentDates, ...olderDates].map((dateKey) => ({
    dateKey,
    entry: entriesByDate.get(dateKey),
  }));
}

export function formatDailyTitle(dateKey: string, lang: Language): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const weekday = new Intl.DateTimeFormat(lang === 'ja' ? 'ja-JP' : 'en-US', {
    weekday: 'short',
  }).format(date);
  return `${dateKey} (${weekday})`;
}

export interface DailyListRenderState {
  lang: Language;
  entries: DailyIndexEntry[];
  todayKey: string;
  manifestLoaded: boolean;
  isDev: boolean;
  isUnlocked: boolean;
  onPlay: (dateKey: string) => void;
}

export function renderDailyList(container: HTMLElement, state: DailyListRenderState): void {
  const t = getStrings(state.lang);
  const progress = loadProgress();
  container.replaceChildren();
  for (const { dateKey, entry } of getRecentDailySlots(state.entries, state.todayKey, state.isDev)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.dateKey = dateKey;
    button.disabled = !entry;
    const record = progress.stages[`daily-${dateKey}`];
    const locked = !entry || !state.isUnlocked;
    button.className = `stage-item${dateKey === state.todayKey ? ' latest' : ''}${locked ? ' locked' : ''}${!locked && record?.bestRank === 'S' ? ' rank-s' : ''}`;
    button.innerHTML = `
      <div class="stage-item-left">
        <div class="stage-mini-rank"></div>
        <div class="stage-item-info">
          <div class="stage-item-title"></div>
          <div class="stage-item-status"></div>
        </div>
      </div>
      <div class="stage-item-right">
        <div class="stage-best-time"></div>
        <div class="stage-best-moves"></div>
      </div>
    `;
    const rank = button.querySelector<HTMLElement>('.stage-mini-rank')!;
    const title = button.querySelector<HTMLElement>('.stage-item-title')!;
    const status = button.querySelector<HTMLElement>('.stage-item-status')!;
    const time = button.querySelector<HTMLElement>('.stage-best-time')!;
    const moves = button.querySelector<HTMLElement>('.stage-best-moves')!;
    rank.classList.add(locked ? 'locked' : record?.bestRank ? `rank-${record.bestRank}` : 'unplayed');
    rank.textContent = !entry ? '–' : locked ? '🔒' : record?.bestRank ?? '📅';
    title.textContent = formatDailyTitle(dateKey, state.lang);
    if (!entry) {
      status.textContent = state.manifestLoaded ? t.dailyUnavailable : t.dailyPreparing;
    } else if (!state.isUnlocked) {
      status.textContent = t.stageLockedStatus(STAGES.length);
    } else if (record?.cleared) {
      status.classList.add('cleared');
      status.textContent = t.clearCount(record.clearCount);
    } else {
      status.textContent = t.dailyRate((entry.solutionRate * 100).toFixed(1));
    }
    const bestTime = entry ? record?.bestTimeMs : null;
    time.textContent = bestTime != null ? formatTimeMs(bestTime) : '--:--.--';
    time.classList.toggle('empty', bestTime == null);
    moves.textContent = entry && record?.bestTimeMoves != null
      ? t.refMovesShort(record.bestTimeMoves)
      : entry ? t.bestTimeLabel : '';
    button.addEventListener('click', () => state.onPlay(dateKey));
    container.appendChild(button);
  }
}
