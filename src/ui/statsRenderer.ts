import { SPECIAL_ACHIEVEMENTS } from '../core/achievements';
import { formatTimeMs } from '../core/gameState';
import { getStrings, type Language } from '../core/i18n';
import type { PlayerStats } from '../core/storage';

export interface StatsModalElements {
  kicker: HTMLElement;
  heading: HTMLElement;
  achTitle: HTMLElement;
  closeBtn: HTMLButtonElement;
  resetBtn: HTMLButtonElement;
  grid: HTMLElement;
  achList: HTMLElement;
}

/** Populate the Player Stats modal DOM from persisted lifetime stats. */
export function renderStatsModalContent(
  els: StatsModalElements,
  stats: PlayerStats,
  lang: Language
): void {
  const isJa = lang === 'ja';
  const t = getStrings(lang);
  els.kicker.textContent = 'PLAYER STATS';
  els.heading.textContent = t.statsHeading;
  els.achTitle.textContent = t.statsAchTitle;
  els.closeBtn.textContent = t.statsCloseBtn;
  els.resetBtn.textContent = t.statsResetBtn;

  const tiles = [
    { label: t.statsTotalClears, value: `${stats.totalClears}` },
    { label: t.statsTotalTime, value: formatTimeMs(stats.totalPlayTimeMs) },
    { label: t.statsTotalTaps, value: `${stats.totalTaps}` },
    { label: t.statsTotalDrags, value: `${stats.totalDrags}` },
    { label: t.statsTotalCollisions, value: `${stats.totalCollisions}` },
    { label: t.statsTotalUsbWrongWay, value: `${stats.totalUsbWrongWay}` },
    { label: t.statsTotalResets, value: `${stats.totalResets}` },
    { label: t.statsTotalHints, value: `${stats.totalHints}` },
    { label: t.statsMaxCombo, value: `${stats.maxCombo}` },
  ];

  els.grid.innerHTML = tiles
    .map(
      (tile) => `
      <div class="stat-tile">
        <div class="stat-tile-value">${tile.value}</div>
        <div class="stat-tile-label">${tile.label}</div>
      </div>`
    )
    .join('');

  els.achList.innerHTML = SPECIAL_ACHIEVEMENTS.map((ach) => {
    const count = stats.achievementCounts[ach.id] ?? 0;
    const label = count > 0 ? (isJa ? ach.labelJa : ach.labelEn) : '???';
    return `
      <div class="stats-ach-row${count > 0 ? ' unlocked' : ''}">
        <span>${label}</span>
        <span class="stats-ach-count">${count}${t.statsCountSuffix}</span>
      </div>`;
  }).join('');
}
