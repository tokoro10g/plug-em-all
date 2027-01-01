import { evaluateClearAchievements, SPECIAL_ACHIEVEMENTS } from '../core/achievements';
import { formatTimeMs, type GameSnapshot } from '../core/gameState';
import { getStageDisplayTitle, getStrings, type Language } from '../core/i18n';
import { STAGES } from '../core/stages';
import type { ClearRecordResult } from '../core/storage';
import type { SoundEffects } from '../audio/sfx';
import type { ResultEffects } from '../scene/ResultEffects';

export interface ResultBonusItem {
  label: string;
  secret?: boolean;
}

/**
 * Pure helper computing standard and secret achievement bonus chips for a clear snapshot.
 */
export function computeResultBonuses(snap: GameSnapshot, lang: Language): ResultBonusItem[] {
  const t = getStrings(lang);
  const bonuses: ResultBonusItem[] = [];
  if (snap.resetCount === 0) bonuses.push({ label: t.bonusNoReset });
  const usbDirect = Object.values(snap.placements).filter(
    (p) => p.socketId !== null && p.mode !== 'ac'
  ).length;
  if (usbDirect > 0) bonuses.push({ label: t.bonusDirectUsb(usbDirect) });
  const earned = evaluateClearAchievements(snap);
  for (const achId of earned) {
    const def = SPECIAL_ACHIEVEMENTS.find((a) => a.id === achId);
    if (def) {
      bonuses.push({ label: lang === 'ja' ? def.labelJa : def.labelEn, secret: true });
    }
  }
  return bonuses;
}

export interface ResultTextElements {
  headingEl: HTMLElement;
  difficultyEl: HTMLElement;
  rankEl: HTMLElement;
  timeEl: HTMLElement;
  newBestEl: HTMLElement;
  bestSubEl: HTMLElement;
  movesEl: HTMLElement;
  bonusesEl: HTMLElement;
  btnShareImage: HTMLButtonElement;
  btnShareCopy: HTMLButtonElement;
  btnNextStage: HTMLButtonElement;
  btnRetry: HTMLButtonElement;
}

export function populateResultTexts(
  els: ResultTextElements,
  snap: GameSnapshot,
  saved: ClearRecordResult,
  lang: Language
): void {
  const t = getStrings(lang);
  const rank = snap.rank ?? 'C';
  const clearMs = snap.clearTimeMs ?? snap.elapsedMs;
  els.headingEl.textContent =
    snap.stage.number > 0
      ? t.stageClearHeading(snap.stage.number)
      : `${getStageDisplayTitle(snap.stage, lang)} CLEAR!`;
  const diffLabel = lang === 'ja' ? snap.stage.difficultyLabelJa : snap.stage.difficultyLabelEn;
  els.difficultyEl.textContent = diffLabel ?? '';
  els.difficultyEl.classList.toggle('hidden', !diffLabel);
  els.rankEl.textContent = rank;
  els.rankEl.className = `rank-badge rank-${rank}`;
  els.timeEl.textContent = formatTimeMs(clearMs);

  els.newBestEl.classList.toggle('hidden', !saved.isNewBest);
  if (saved.isNewBest && saved.prevBestTimeMs !== null) {
    const diff = saved.prevBestTimeMs - clearMs;
    els.bestSubEl.textContent = t.newBestImproved(formatTimeMs(diff));
    els.bestSubEl.className = 'result-best-sub improved';
  } else if (saved.isNewBest) {
    els.bestSubEl.textContent = t.firstClearSaved;
    els.bestSubEl.className = 'result-best-sub improved';
  } else if (saved.record.bestTimeMs !== null) {
    els.bestSubEl.textContent = t.bestSub(formatTimeMs(saved.record.bestTimeMs));
    els.bestSubEl.className = 'result-best-sub';
  } else {
    els.bestSubEl.textContent = '';
    els.bestSubEl.className = 'result-best-sub';
  }

  els.movesEl.textContent = t.hudMoves(snap.moveCount);

  const bonuses = computeResultBonuses(snap, lang);
  els.bonusesEl.innerHTML = bonuses
    .map(
      (b, i) =>
        `<span class="bonus-tag${b.secret ? ' secret-achievement' : ''}" style="animation-delay: ${460 + i * 95}ms">${b.label}</span>`
    )
    .join('');

  els.btnShareImage.textContent = t.shareWithImageBtn;
  els.btnShareImage.classList.remove('copied');
  els.btnShareCopy.textContent = t.copyLabel;
  els.btnShareCopy.classList.remove('copied');

  const curIdx = STAGES.findIndex((s) => s.id === snap.stage.id);
  const hasNext = curIdx >= 0 && curIdx < STAGES.length - 1;
  els.btnNextStage.classList.toggle('hidden', !hasNext);
  els.btnRetry.className = hasNext ? 'secondary-btn' : 'primary-btn';
}

export interface ResultAnimatorDeps {
  resultFx: ResultEffects;
  sfx: SoundEffects;
  cardEl: HTMLElement;
  rankEl: HTMLElement;
  timeEl: HTMLElement;
  bonusesEl: HTMLElement;
  isClearedScreen: () => boolean;
}

export class ResultSequenceAnimator {
  private rollRafId = 0;
  private animTimers: number[] = [];
  private finalClearMs: number | null = null;

  constructor(private readonly deps: ResultAnimatorDeps) {}

  clear(): void {
    cancelAnimationFrame(this.rollRafId);
    this.rollRafId = 0;
    for (const id of this.animTimers) window.clearTimeout(id);
    this.animTimers = [];
    this.deps.resultFx.stop();
    if (this.finalClearMs !== null) {
      this.deps.timeEl.textContent = formatTimeMs(this.finalClearMs);
    }
    this.deps.rankEl.style.opacity = '';
    this.deps.cardEl.classList.remove('slam');
    this.deps.rankEl.classList.remove('rank-slam');
  }

  play(snap: GameSnapshot, saved: ClearRecordResult): void {
    this.clear();
    const clearMs = snap.clearTimeMs ?? snap.elapsedMs;
    this.finalClearMs = clearMs;
    const rank = snap.rank ?? 'C';

    // 1. Immediate confetti + electric sparks cannon burst!
    this.deps.resultFx.burst(rank, saved.isNewBest);

    // 2. Slot-machine time roll-up (00:00.00 -> clearMs over 460ms with rising digital tick SFX!)
    const rollDuration = 460;
    const startTime = performance.now();
    let lastTickStep = -1;
    this.deps.rankEl.style.opacity = '0';

    const rollFrame = (now: number): void => {
      const raw = Math.min(1, (now - startTime) / rollDuration);
      const eased = 1 - Math.pow(1 - raw, 3);
      this.deps.timeEl.textContent = formatTimeMs(Math.round(clearMs * eased));

      const tickStep = Math.floor(raw * 10);
      if (tickStep > lastTickStep && raw < 1) {
        lastTickStep = tickStep;
        this.deps.sfx.playResultTick(raw);
      }

      if (raw < 1) {
        this.rollRafId = requestAnimationFrame(rollFrame);
        return;
      }

      // 3. Final lock-in: Rank stamp SLAM + card micro-shake + bass/chime impact!
      this.deps.timeEl.textContent = formatTimeMs(clearMs);
      this.deps.rankEl.style.opacity = '';
      this.deps.rankEl.classList.remove('rank-slam');
      this.deps.cardEl.classList.remove('slam');
      void this.deps.rankEl.offsetWidth;
      this.deps.rankEl.classList.add('rank-slam');
      this.deps.cardEl.classList.add('slam');
      this.deps.sfx.playRankSlam(rank === 'S' || rank === 'A' || saved.isNewBest);

      // Extra second celebratory burst for S rank, NEW BEST, or secret achievement!
      if (rank === 'S' || saved.isNewBest || evaluateClearAchievements(snap).length > 0) {
        this.deps.resultFx.burst(
          rank === 'S' || evaluateClearAchievements(snap).length > 0 ? 'S' : rank,
          true
        );
      }
    };
    this.rollRafId = requestAnimationFrame(rollFrame);

    // 4. Staggered bonus pop SFX synced with each bonus-tag CSS pop-in!
    const bonusCount = this.deps.bonusesEl.children.length;
    for (let i = 0; i < bonusCount; i++) {
      const tid = window.setTimeout(() => {
        if (this.deps.isClearedScreen()) this.deps.sfx.playBonusPop(i);
      }, 460 + i * 95);
      this.animTimers.push(tid);
    }
  }
}
