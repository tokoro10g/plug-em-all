import type { DailyIndexEntry } from '../core/dailyClient';
import { formatTimeMs } from '../core/gameState';
import type { Language } from '../core/i18n';
import { STAGES } from '../core/stages';
import { getStageRecord, loadProgress } from '../core/storage';

export function isDailyUnlockedFromProgress(
  progress: ReturnType<typeof loadProgress>,
  isDev: boolean
): boolean {
  if (isDev) return true;
  return STAGES.every((s) => Boolean(progress.stages[s.id]?.cleared));
}

export interface DailyBarViewElements {
  titleEl: HTMLElement;
  metaEl: HTMLElement;
  btnPlay: HTMLButtonElement;
  btnPrev: HTMLButtonElement;
  btnNext: HTMLButtonElement;
}

export interface DailyBarRenderState {
  lang: Language;
  isDev: boolean;
  entries: DailyIndexEntry[];
  index: number;
}

/**
 * Renders the title-screen Daily Challenge bar and returns the clamped index.
 */
export function renderDailyBar(
  els: DailyBarViewElements,
  state: DailyBarRenderState
): number {
  const isJa = state.lang === 'ja';
  const progress = loadProgress();
  const unlocked = isDailyUnlockedFromProgress(progress, state.isDev);

  if (!unlocked) {
    els.titleEl.textContent = isJa ? '🔒 デイリーチャレンジ' : '🔒 Daily Challenge';
    els.metaEl.textContent = isJa
      ? `全${STAGES.length}ステージクリアで解放`
      : `Clear all ${STAGES.length} stages to unlock`;
    els.btnPlay.disabled = true;
    els.btnPrev.disabled = true;
    els.btnNext.disabled = true;
    return state.index;
  }

  els.titleEl.textContent = isJa ? '📅 デイリーチャレンジ' : '📅 Daily Challenge';
  if (state.entries.length === 0) {
    els.metaEl.textContent = isJa ? '本日の問題を準備中...' : 'Preparing today...';
    els.btnPlay.disabled = true;
    els.btnPrev.disabled = true;
    els.btnNext.disabled = true;
    return state.index;
  }

  const safeIndex = Math.max(0, Math.min(state.index, state.entries.length - 1));
  const entry = state.entries[safeIndex];
  const ratePct = (entry.solutionRate * 100).toFixed(1);
  const rec =
    progress.stages[`daily-${entry.dateKey}`] ?? getStageRecord(`daily-${entry.dateKey}`);

  els.btnPlay.disabled = false;
  els.btnPlay.classList.toggle('cleared', Boolean(rec.cleared));
  els.btnPlay.classList.toggle('rank-s', Boolean(rec.cleared && rec.bestRank === 'S'));
  els.btnPrev.disabled = safeIndex <= 0;
  els.btnNext.disabled = safeIndex >= state.entries.length - 1;

  if (rec.cleared && rec.bestTimeMs !== null) {
    const rankStr = rec.bestRank ?? '-';
    const timeStr = formatTimeMs(rec.bestTimeMs);
    const badge = rec.bestRank === 'S' ? '👑' : '✅';
    els.metaEl.textContent = isJa
      ? `${badge} ${entry.dateKey} · ランク ${rankStr} · ${timeStr}`
      : `${badge} ${entry.dateKey} · Rank ${rankStr} · ${timeStr}`;
  } else {
    els.metaEl.textContent = isJa
      ? `${entry.dateKey} · 正解率 ${ratePct}%`
      : `${entry.dateKey} · ${ratePct}%`;
  }

  return safeIndex;
}
