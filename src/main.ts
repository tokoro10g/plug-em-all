import './style.css';
import { SoundEffects } from './audio/sfx';
import { evaluateClearAchievements, SPECIAL_ACHIEVEMENTS } from './core/achievements';
import { formatDifficultyStars, solutionRateToStars } from './core/difficulty';
import {
  encodeDailyHash,
  filterAvailableDailyEntries,
  getLocalDateKey,
  getMaxSharedDailyDateKey,
  loadDailyManifest,
  loadDailyStage,
  parseDailyHash,
  type DailyArchetype,
  type DailyIndexEntry,
} from './core/dailyClient';
import {
  generateRandomSeed,
  parseRandomHash,
  pickRandomArchetype,
} from './core/randomLink';
import type {
  RandomWorkerRequest,
  RandomWorkerResponse,
} from './workers/randomGenerator.worker';
import { formatTimeMs, GameStateManager, type GameEvent, type GameSnapshot } from './core/gameState';
import {
  buildClipboardShareText,
  buildShareIntentUrl,
  getStageDisplayTitle,
  getStrings,
  loadLanguage,
  localizeIssue,
  saveLanguage,
  type Language,
  type SharePayload,
  type SharePlatform,
} from './core/i18n';
import { STAGES } from './core/stages';
import {
  clearAllProgress,
  getStageRecord,
  hasSeenTutorial,
  incrementStats,
  loadProgress,
  loadStats,
  markTutorialSeen,
  recordStageClear,
  unlockAchievements,
  type ClearRecordResult,
} from './core/storage';
import type { StageDefinition } from './core/types';
import { ResultEffects } from './scene/ResultEffects';
import { OpeningController } from './scene/OpeningController';
import { generateMegaOpeningSetup } from './scene/megaAssembly';
import { renderResultCardDataUrl } from './scene/resultCardRenderer';
import { StageScene } from './scene/StageScene';
import { TUTORIAL_STEP_COUNT, TutorialController } from './scene/TutorialController';
import { IssuePinOverlay } from './ui/issuePins';
import { renderStatsModalContent } from './ui/statsRenderer';

type AppScreen = 'opening_gate' | 'opening' | 'title' | 'tutorial' | 'countdown' | 'playing' | 'cleared';

const viewportEl = document.getElementById('viewport')!;
const playFxCanvasEl = document.getElementById('play-fx-canvas') as HTMLCanvasElement;
const comboPopEl = document.getElementById('combo-pop')!;
const issuePinsLayerEl = document.getElementById('issue-pins-layer')!;
const hudTopEl = document.getElementById('hud-top')!;
const stageBadgeEl = document.getElementById('stage-badge')!;
const timerPillEl = document.getElementById('timer-pill')!;
const timerValueEl = document.getElementById('timer-value')!;
const movesPillEl = document.getElementById('moves-pill')!;
const movesValueEl = document.getElementById('moves-value')!;
const powerPillEl = document.getElementById('power-pill')!;
const powerCountEl = document.getElementById('power-count')!;
const statusBannerEl = document.getElementById('status-banner')!;

const btnReset = document.getElementById('btn-reset') as HTMLButtonElement;
const btnCamera = document.getElementById('btn-camera') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnHome = document.getElementById('btn-home') as HTMLButtonElement;
const zoomControlsEl = document.getElementById('zoom-controls')!;
const btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
const btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement;

const titleOverlayEl = document.getElementById('title-overlay')!;
const titleKickerEl = document.getElementById('title-kicker')!;
const titleJpSubtitleEl = document.getElementById('title-jp-subtitle')!;
const titleProgressPillEl = document.getElementById('title-progress-pill')!;
const titleStageHintEl = document.getElementById('title-stage-hint')!;
const titleStageListEl = document.getElementById('title-stage-list')!;
const btnDailyPlay = document.getElementById('btn-daily-play') as HTMLButtonElement;
const dailyPlayTitleEl = document.getElementById('daily-play-title')!;
const dailyPlayMetaEl = document.getElementById('daily-play-meta')!;
const btnDailyPrev = document.getElementById('btn-daily-prev') as HTMLButtonElement;
const btnDailyNext = document.getElementById('btn-daily-next') as HTMLButtonElement;
const btnTitleTutorial = document.getElementById('btn-title-tutorial') as HTMLButtonElement;
const btnTitleRandom = document.getElementById('btn-title-random') as HTMLButtonElement;
const btnTitleStats = document.getElementById('btn-title-stats') as HTMLButtonElement;
const statsOverlayEl = document.getElementById('stats-overlay')!;
const statsKickerEl = document.getElementById('stats-kicker')!;
const statsHeadingEl = document.getElementById('stats-heading')!;
const statsGridEl = document.getElementById('stats-grid')!;
const statsAchTitleEl = document.getElementById('stats-ach-title')!;
const statsAchListEl = document.getElementById('stats-ach-list')!;
const btnStatsClose = document.getElementById('btn-stats-close') as HTMLButtonElement;
const btnStatsReset = document.getElementById('btn-stats-reset') as HTMLButtonElement;
const confirmResetOverlayEl = document.getElementById('confirm-reset-overlay')!;
const confirmResetHeadingEl = document.getElementById('confirm-reset-heading')!;
const confirmResetDescEl = document.getElementById('confirm-reset-desc')!;
const btnConfirmResetYes = document.getElementById('btn-confirm-reset-yes') as HTMLButtonElement;
const btnConfirmResetNo = document.getElementById('btn-confirm-reset-no') as HTMLButtonElement;
const btnLangJa = document.getElementById('btn-lang-ja') as HTMLButtonElement;
const btnLangEn = document.getElementById('btn-lang-en') as HTMLButtonElement;

const countdownOverlayEl = document.getElementById('countdown-overlay')!;
const countdownTextEl = document.getElementById('countdown-text')!;

const tutorialCursorEl = document.getElementById('tutorial-cursor')!;
const tutorialRippleEl = document.getElementById('tutorial-ripple')!;
const tutorialPanelEl = document.getElementById('tutorial-panel')!;
const tutorialStepBadgeEl = document.getElementById('tutorial-step-badge')!;
const tutorialDotsEl = document.getElementById('tutorial-dots')!;
const tutorialTitleEl = document.getElementById('tutorial-title')!;
const tutorialDescEl = document.getElementById('tutorial-desc')!;
const tutorialCompleteOverlayEl = document.getElementById('tutorial-complete-overlay')!;
const tutDoneKickerEl = document.getElementById('tut-done-kicker')!;
const sharedLinkGateOverlayEl = document.getElementById('shared-link-gate-overlay')!;
const sharedGateKickerEl = document.getElementById('shared-gate-kicker')!;
const sharedGateHeadingEl = document.getElementById('shared-gate-heading')!;
const sharedGateDescEl = document.getElementById('shared-gate-desc')!;
const sharedGateProgressEl = document.getElementById('shared-gate-progress')!;
const btnSharedGateTutorial = document.getElementById('btn-shared-gate-tutorial') as HTMLButtonElement;
const btnSharedGateStages = document.getElementById('btn-shared-gate-stages') as HTMLButtonElement;
const btnSharedGatePlay = document.getElementById('btn-shared-gate-play') as HTMLButtonElement;
const btnGateLangJa = document.getElementById('btn-gate-lang-ja') as HTMLButtonElement;
const btnGateLangEn = document.getElementById('btn-gate-lang-en') as HTMLButtonElement;
const loadingOverlayEl = document.getElementById('loading-overlay')!;
const loadingTextEl = document.getElementById('loading-text')!;
const dailyUnlockOverlayEl = document.getElementById('daily-unlock-overlay')!;
const dailyUnlockKickerEl = document.getElementById('daily-unlock-kicker')!;
const dailyUnlockHeadingEl = document.getElementById('daily-unlock-heading')!;
const dailyUnlockDescEl = document.getElementById('daily-unlock-desc')!;
const btnDailyUnlockPlay = document.getElementById('btn-daily-unlock-play') as HTMLButtonElement;
const btnDailyUnlockClose = document.getElementById('btn-daily-unlock-close') as HTMLButtonElement;
const tutDoneHeadingEl = document.getElementById('tut-done-heading')!;
const tutDoneDescEl = document.getElementById('tut-done-desc')!;
const btnTutDoneReplay = document.getElementById('btn-tut-done-replay') as HTMLButtonElement;
const btnTutDoneTitle = document.getElementById('btn-tut-done-title') as HTMLButtonElement;

const resultOverlayEl = document.getElementById('result-overlay')!;
const resultFxCanvasEl = document.getElementById('result-fx-canvas') as HTMLCanvasElement;
const resultCardEl = document.getElementById('result-card')!;
const resultKickerEl = document.getElementById('result-kicker')!;
const resultHeadingEl = document.getElementById('result-heading')!;
const resultDifficultyEl = document.getElementById('result-difficulty')!;
const resultRankEl = document.getElementById('result-rank')!;
const resultTimeLabelEl = document.getElementById('result-time-label')!;
const resultNewBestEl = document.getElementById('result-new-best')!;
const resultTimeEl = document.getElementById('result-time')!;
const resultBestSubEl = document.getElementById('result-best-sub')!;
const resultMovesEl = document.getElementById('result-moves')!;
const resultBonusesEl = document.getElementById('result-bonuses')!;
const resultSnapshotEl = document.getElementById('result-snapshot') as HTMLImageElement;

const shareLabelEl = document.getElementById('share-label')!;
const btnShareImage = document.getElementById('btn-share-image') as HTMLButtonElement;
const btnShareX = document.getElementById('btn-share-x') as HTMLButtonElement;
const btnShareBsky = document.getElementById('btn-share-bsky') as HTMLButtonElement;
const btnShareThreads = document.getElementById('btn-share-threads') as HTMLButtonElement;
const btnShareLine = document.getElementById('btn-share-line') as HTMLButtonElement;
const btnShareCopy = document.getElementById('btn-share-copy') as HTMLButtonElement;

const btnNextStage = document.getElementById('btn-next-stage') as HTMLButtonElement;
const btnRetry = document.getElementById('btn-retry') as HTMLButtonElement;
const btnDownloadShot = document.getElementById('btn-download-shot') as HTMLButtonElement;
const btnInspect = document.getElementById('btn-inspect') as HTMLButtonElement;
const btnResultTitle = document.getElementById('btn-result-title') as HTMLButtonElement;
const btnReturnResult = document.getElementById('btn-return-result') as HTMLButtonElement;

const sfx = new SoundEffects();
const playFx = new ResultEffects(playFxCanvasEl);
const resultFx = new ResultEffects(resultFxCanvasEl);
let lang: Language = loadLanguage();
let screen: AppScreen = 'title';
let selectedStageId = STAGES[0].id;
let dailyEntries: DailyIndexEntry[] = [];
let dailyIndex = 0;
let activeStage: StageDefinition = STAGES[0];
let game: GameStateManager;
let stageScene: StageScene;
let unsubscribeGame: (() => void) | null = null;
let countdownTimers: number[] = [];
const appRootEl = document.getElementById('app');
const btnTitlePeek = document.getElementById('btn-title-peek') as HTMLButtonElement | null;
const btnTitleReroll = document.getElementById('btn-title-reroll') as HTMLButtonElement | null;
const btnTitleShot = document.getElementById('btn-title-shot') as HTMLButtonElement | null;
let titlePeekActive = false;

const EYE_OPEN_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>';

function refreshTitlePeekLabels(): void {
  if (btnTitlePeek) {
    const label = titlePeekActive
      ? lang === 'ja'
        ? 'タイトルに戻る'
        : 'Show title'
      : lang === 'ja'
        ? '背景の盤面を見る'
        : 'Peek board';
    btnTitlePeek.title = label;
    btnTitlePeek.setAttribute('aria-label', label);
  }
  if (btnTitleReroll) {
    const label = lang === 'ja' ? 'ランダムに組み直す' : 'Reroll & assemble';
    btnTitleReroll.title = label;
    btnTitleReroll.setAttribute('aria-label', label);
  }
  if (btnTitleShot) {
    const label = lang === 'ja' ? '高画質画像を保存' : 'Save hi-res PNG';
    btnTitleShot.title = label;
    btnTitleShot.setAttribute('aria-label', label);
  }
}

function setTitlePeek(active: boolean): void {
  titlePeekActive = active && screen === 'title';
  if (btnTitlePeek) {
    btnTitlePeek.classList.toggle('active', titlePeekActive);
    btnTitlePeek.setAttribute('aria-pressed', String(titlePeekActive));
    btnTitlePeek.innerHTML = titlePeekActive ? EYE_OFF_SVG : EYE_OPEN_SVG;
  }
  if (btnTitleReroll) {
    btnTitleReroll.classList.toggle('hidden', !titlePeekActive);
  }
  if (btnTitleShot) {
    btnTitleShot.classList.toggle('hidden', !titlePeekActive);
  }
  refreshTitlePeekLabels();
  if (screen === 'title') {
    titleOverlayEl.classList.toggle('hidden', titlePeekActive);
    zoomControlsEl.classList.toggle('hidden', !titlePeekActive);
    if (stageScene) {
      stageScene.setTitleOrbit(!titlePeekActive);
      if (titlePeekActive) {
        opening.reapplyTitleFraming();
      }
      stageScene.setCameraLocked(false);
    }
  }
}

function syncTitlePullToRefreshState(): void {
  const onTitle = screen === 'title';
  document.body.classList.toggle('title-screen-active', onTitle);
  btnTitlePeek?.classList.toggle('hidden', !onTitle);
  if (!onTitle && titlePeekActive) {
    titlePeekActive = false;
    btnTitlePeek?.classList.remove('active');
    btnTitlePeek?.setAttribute('aria-pressed', 'false');
    if (btnTitlePeek) btnTitlePeek.innerHTML = EYE_OPEN_SVG;
  }
  if (!onTitle || !titlePeekActive) {
    btnTitleReroll?.classList.add('hidden');
    btnTitleShot?.classList.add('hidden');
  }
  if (onTitle) {
    zoomControlsEl.classList.toggle('hidden', !titlePeekActive);
  }
}

const opening = new OpeningController({
  getGame: () => game,
  getScene: () => stageScene,
  getLang: () => lang,
  getScreen: () => screen,
  setScreen: (next) => {
    screen = next;
    syncTitlePullToRefreshState();
  },
  mountStage: (stage) => mountStage(stage),
  sfx,
  hudTopEl,
  zoomControlsEl,
  statusBannerEl,
  titleOverlayEl,
  appRootEl,
  renderTitleScreen: () => renderTitleScreen(),
  showTitleScreen: () => showTitleScreen(),
  onEnterTitleReveal: (stayInPeek) => {
    syncTitlePullToRefreshState();
    if (stayInPeek) {
      setTitlePeek(true);
    }
  },
});
let resultAnimTimers: number[] = [];
let resultRollRafId = 0;
let resultSafetyTimer = 0;
let copyResetTimer = 0;
let shareImageResetTimer = 0;
let comboCount = 0;
let comboHideTimer = 0;
let confirmModalMode: 'data' | 'board' | 'home' = 'data';
let lastSnapshotDataUrl = '';
let lastResultCardDataUrl = '';
let lastClearSnap: GameSnapshot | null = null;
let lastClearSaved: ClearRecordResult | null = null;

const tutorial = new TutorialController({
  getGame: () => game,
  getScene: () => stageScene,
  viewportEl,
  cursorEl: tutorialCursorEl,
  rippleEl: tutorialRippleEl,
  resetBtnEl: btnReset,
  onStepChange: () => {
    tutorialCompleteOverlayEl.classList.add('hidden');
    renderTutorialPanel();
  },
  onComplete: () => {
    if (screen === 'tutorial') {
      tutorialCompleteOverlayEl.classList.remove('hidden');
    }
  },
});

function renderTutorialPanel(): void {
  const t = getStrings(lang);
  const idx = tutorial.getStepIndex();
  const copy = t.tutorialSteps[idx] ?? t.tutorialSteps[0];
  tutorialStepBadgeEl.textContent = copy.badge;
  tutorialTitleEl.textContent = copy.title;
  tutorialDescEl.textContent = copy.desc;

  tutDoneKickerEl.textContent = t.tutorialDoneKicker;
  tutDoneHeadingEl.textContent = t.tutorialDoneHeading;
  tutDoneDescEl.textContent = t.tutorialDoneDesc;
  btnTutDoneReplay.textContent = t.tutorialDoneReplay;
  btnTutDoneTitle.textContent = t.tutorialDoneTitle;

  tutorialDotsEl.innerHTML = '';
  for (let i = 0; i < TUTORIAL_STEP_COUNT; i++) {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = `tutorial-dot${i === idx ? ' active' : ''}`;
    dot.setAttribute('aria-label', `Step ${i + 1}`);
    dot.addEventListener('click', () => tutorial.goToStep(i));
    tutorialDotsEl.appendChild(dot);
  }
}

function startTutorialMode(): void {
  markTutorialSeen();
  resetCombo();
  playFx.stop();
  clearCountdownTimers();
  hideResultModal();
  clearLastResultData();
  tutorialCompleteOverlayEl.classList.add('hidden');
  titleOverlayEl.classList.add('hidden');
  hudTopEl.classList.remove('hidden');
  zoomControlsEl.classList.add('hidden');
  tutorialPanelEl.classList.remove('hidden');
  screen = 'tutorial';
  syncTitlePullToRefreshState();

  if (activeStage.id !== STAGES[0].id) {
    mountStage(STAGES[0]);
  }
  stageScene.setInteractionLocked(true);
  stageScene.setCameraLocked(true);
  stageScene.setTitleOrbit(false);
  stageScene.resetCamera();
  tutorial.start(0);
}

let activeShareHash: string | null = null;
let pendingDailyUnlockNotice = false;
let pendingSharedGate: {
  kind: 'daily' | 'random' | 'stage1';
  label: string;
  launch: () => void;
} | null = null;

function renderSharedLinkGate(): void {
  if (!pendingSharedGate) return;
  const isJa = lang === 'ja';
  const isStage1 = pendingSharedGate.kind === 'stage1';
  const progress = loadProgress();
  const clearedCount = STAGES.filter((s) => progress.stages[s.id]?.cleared).length;
  sharedGateKickerEl.textContent = isStage1 ? 'FIRST TIME?' : 'SHARED CHALLENGE';
  btnGateLangJa.classList.toggle('active', isJa);
  btnGateLangEn.classList.toggle('active', !isJa);
  if (isStage1) {
    sharedGateHeadingEl.textContent = isJa ? '⚡ STAGE 1 をはじめる前に' : '⚡ Before STAGE 1';
    sharedGateDescEl.textContent = isJa
      ? 'はじめてのプレイですか？まずは短いチュートリアルで基本操作を確認するのがおすすめです！'
      : 'First time playing? We recommend watching the short tutorial first to learn the basics!';
  } else {
    sharedGateHeadingEl.textContent =
      pendingSharedGate.kind === 'daily'
        ? isJa
          ? `📅 デイリー ${pendingSharedGate.label}`
          : `📅 Daily ${pendingSharedGate.label}`
        : isJa
          ? `🎲 ランダム #${pendingSharedGate.label}`
          : `🎲 Random #${pendingSharedGate.label}`;
    sharedGateDescEl.textContent = isJa
      ? `デイリー／ランダムは応用パズルです！まずはチュートリアルと全${STAGES.length}ステージのクリアをおすすめします。`
      : `Daily & Random challenges are advanced puzzles! We recommend watching the tutorial and clearing all ${STAGES.length} stages first.`;
    sharedGateProgressEl.textContent = isJa
      ? `クリア状況: ${clearedCount} / ${STAGES.length}`
      : `Cleared: ${clearedCount} / ${STAGES.length}`;
  }
  sharedGateProgressEl.classList.toggle('hidden', isStage1);
  btnSharedGateStages.classList.toggle('hidden', isStage1);
  btnSharedGateTutorial.textContent = isJa ? '📖 チュートリアルを見る' : '📖 Watch Tutorial';
  btnSharedGateStages.textContent = isJa ? `⚡ 全${STAGES.length}ステージを遊ぶ` : `⚡ Play the ${STAGES.length} Stages`;
  btnSharedGatePlay.textContent = isJa ? 'それでもすぐプレイする' : 'Play Anyway';
}

function showSharedLinkGate(
  kind: 'daily' | 'random' | 'stage1',
  label: string,
  launch: () => void
): void {
  pendingSharedGate = { kind, label, launch };
  renderSharedLinkGate();
  sharedLinkGateOverlayEl.classList.remove('hidden');
}

function hideSharedLinkGate(clearHash: boolean): void {
  pendingSharedGate = null;
  sharedLinkGateOverlayEl.classList.add('hidden');
  if (clearHash && (window.location.hash.startsWith('#r=') || window.location.hash.startsWith('#d='))) {
    window.history.replaceState(null, '', window.location.href.split('#')[0]);
  }
}
let randomWorker: Worker | null = null;
let randomRequestSeq = 0;

function launchRandomStage(
  archetype: DailyArchetype,
  seed: string,
  version: 'v1' | 'v2' = 'v2',
  requireTapToStart = false
): void {
  if (!randomWorker) {
    randomWorker = new Worker(
      new URL('./workers/randomGenerator.worker.ts', import.meta.url),
      { type: 'module' }
    );
  }
  const requestId = ++randomRequestSeq;
  btnTitleRandom.disabled = true;
  loadingTextEl.textContent = lang === 'ja' ? 'ロード中…' : 'Loading...';
  loadingOverlayEl.classList.remove('hidden');

  randomWorker.onmessage = (event: MessageEvent<RandomWorkerResponse>) => {
    if (event.data.requestId !== randomRequestSeq) return;
    btnTitleRandom.disabled = false;
    loadingOverlayEl.classList.add('hidden');
    activeShareHash = event.data.hash;
    window.history.replaceState(null, '', `${window.location.href.split('#')[0]}${event.data.hash}`);
    if (requireTapToStart) {
      const stage = event.data.stage;
      opening.showStageLandingGate(stage, `🎲 #${seed}`, () => {
        startStageWithCountdown(stage, true);
      });
    } else {
      startStageWithCountdown(event.data.stage, true);
    }
  };

  randomWorker.onerror = () => {
    btnTitleRandom.disabled = false;
    loadingOverlayEl.classList.add('hidden');
    if (requireTapToStart || !stageScene) {
      if (!stageScene) mountStage(STAGES[0]);
      showTitleScreen();
      appRootEl?.classList.add('ready');
    }
  };

  const req: RandomWorkerRequest = { requestId, archetype, seed, version };
  randomWorker.postMessage(req);
}

function launchDailyStage(dateKey: string, requireTapToStart = false): void {
  if (!isDev && dateKey > getMaxSharedDailyDateKey()) return;
  void loadDailyStage(dateKey).then((data) => {
    if (!data) {
      if (requireTapToStart || !stageScene) {
        if (!stageScene) mountStage(STAGES[0]);
        showTitleScreen();
        appRootEl?.classList.add('ready');
      }
      return;
    }
    const hash = encodeDailyHash(dateKey);
    activeShareHash = hash;
    window.history.replaceState(null, '', `${window.location.href.split('#')[0]}${hash}`);
    const stars = formatDifficultyStars(solutionRateToStars(data.solutionRate));
    const pct = (data.solutionRate * 100).toFixed(1);
    const difficultyLabelJa = `難易度: ${stars} (${pct}%)`;
    const difficultyLabelEn = `Difficulty: ${stars} (${pct}%)`;
    const dailyStage = {
      ...data.stage,
      introLineJa: `📅 ${dateKey}\n${difficultyLabelJa}`,
      introLineEn: `📅 ${dateKey}\n${difficultyLabelEn}`,
      difficultyLabelJa,
      difficultyLabelEn,
    };
    if (requireTapToStart) {
      opening.showStageLandingGate(dailyStage, `📅 ${dateKey}`, () => {
        startStageWithCountdown(dailyStage, true);
      });
    } else {
      startStageWithCountdown(dailyStage, true);
    }
  });
}

function getShareableGameUrl(): string {
  const base = window.location.href.split('#')[0];
  return activeShareHash ? `${base}${activeShareHash}` : base;
}

function applyLanguageUI(): void {
  const t = getStrings(lang);
  document.documentElement.lang = lang;
  document.title = t.pageTitle;

  btnLangJa.classList.toggle('active', lang === 'ja');
  btnLangEn.classList.toggle('active', lang === 'en');
  refreshTitlePeekLabels();

  titleKickerEl.textContent = t.titleKicker;
  titleJpSubtitleEl.textContent = t.titleSubtitle;
  titleJpSubtitleEl.style.visibility = t.titleSubtitle ? 'visible' : 'hidden';
  titleJpSubtitleEl.classList.toggle('hidden', !t.titleSubtitle);
  titleStageHintEl.textContent = lang === 'ja' ? 'ステージをタップしてスタート' : 'Tap a stage to start';
  btnTitleRandom.textContent = lang === 'ja' ? '🎲 ランダム生成' : '🎲 Random Stage';
  if (pendingSharedGate) {
    renderSharedLinkGate();
  }
  btnTitleTutorial.textContent = t.tutorialButton;
  btnTitleStats.textContent = lang === 'ja' ? '📊 スタッツ' : '📊 Stats';


  movesPillEl.title = t.hudMovesTooltip;
  btnReset.title = t.resetTooltip;
  btnCamera.title = t.cameraTooltip;
  btnMute.title = t.muteTooltip;
  btnHome.title = t.homeTooltip;
  btnZoomIn.title = lang === 'ja' ? 'ズームイン' : 'Zoom in';
  btnZoomOut.title = lang === 'ja' ? 'ズームアウト' : 'Zoom out';
  btnReturnResult.textContent = t.returnResult;

  resultKickerEl.textContent = t.resultKicker;
  resultTimeLabelEl.textContent = t.clearTimeLabel;
  resultNewBestEl.textContent = t.newBestBadge;
  shareLabelEl.textContent = t.shareLabel;
  btnShareImage.textContent = t.shareWithImageBtn;
  btnShareImage.classList.remove('copied');
  btnShareCopy.textContent = t.copyLabel;
  btnShareCopy.classList.remove('copied');

  btnNextStage.textContent = t.nextStageBtn;
  btnRetry.textContent = t.retryBtn;
  btnDownloadShot.textContent = t.saveShotBtn;
  btnInspect.textContent = t.inspectBtn;
  btnResultTitle.textContent = t.titleBtn;

  renderTitleScreen();
  renderTutorialPanel();
  if (game) {
    renderUI(game.getSnapshot());
  }
  if (lastClearSnap && lastClearSaved && screen === 'cleared') {
    populateResultTexts(lastClearSnap, lastClearSaved);
  }
}

function setLanguage(next: Language): void {
  if (lang === next) return;
  lang = next;
  saveLanguage(lang);
  applyLanguageUI();
}

function clearCountdownTimers(): void {
  for (const id of countdownTimers) window.clearTimeout(id);
  countdownTimers = [];
  countdownOverlayEl.classList.add('hidden');
}

function mountStage(stage: StageDefinition): void {
  if (unsubscribeGame) {
    unsubscribeGame();
    unsubscribeGame = null;
  }
  if (stageScene) {
    stageScene.dispose();
  }
  viewportEl.innerHTML = '';

  activeStage = stage;
  game = new GameStateManager(stage);
  stageScene = new StageScene(viewportEl, game, (elapsedMs) => {
    timerValueEl.textContent = formatTimeMs(elapsedMs);
    syncIssuePins();
  });
  stageScene.setInteractionLocked(screen !== 'playing');

  unsubscribeGame = game.subscribe((snap, event) => renderUI(snap, event));
  renderUI(game.getSnapshot());

  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__PLUG_DEBUG__ = {
      getCoords: () => stageScene.getDebugScreenCoords(),
      getSnapshot: () => game.getSnapshot(),
      goToTutorialStep: (step: number) => {
        if (screen !== 'tutorial') startTutorialMode();
        tutorial.goToStep(step);
      },
    };
  }
}

function renderStatsModal(): void {
  renderStatsModalContent(
    {
      kicker: statsKickerEl,
      heading: statsHeadingEl,
      achTitle: statsAchTitleEl,
      closeBtn: btnStatsClose,
      resetBtn: btnStatsReset,
      grid: statsGridEl,
      achList: statsAchListEl,
    },
    loadStats(),
    lang
  );
}

function showStatsModal(): void {
  renderStatsModal();
  statsOverlayEl.classList.remove('hidden');
}

function hideStatsModal(): void {
  statsOverlayEl.classList.add('hidden');
}

const isDev = Boolean(import.meta.env?.DEV);

function isDailyUnlocked(): boolean {
  if (isDev) return true;
  const progress = loadProgress();
  return STAGES.every((s) => Boolean(progress.stages[s.id]?.cleared));
}

function renderDailyBar(): void {
  const isJa = lang === 'ja';
  const progress = loadProgress();

  if (!isDailyUnlocked()) {
    dailyPlayTitleEl.textContent = isJa ? '🔒 デイリーチャレンジ' : '🔒 Daily Challenge';
    dailyPlayMetaEl.textContent = isJa
      ? `全${STAGES.length}ステージクリアで解放`
      : `Clear all ${STAGES.length} stages to unlock`;
    btnDailyPlay.disabled = true;
    btnDailyPrev.disabled = true;
    btnDailyNext.disabled = true;
    return;
  }

  dailyPlayTitleEl.textContent = isJa ? '📅 デイリーチャレンジ' : '📅 Daily Challenge';
  if (dailyEntries.length === 0) {
    dailyPlayMetaEl.textContent = isJa ? '本日の問題を準備中...' : 'Preparing today...';
    btnDailyPlay.disabled = true;
    btnDailyPrev.disabled = true;
    btnDailyNext.disabled = true;
    return;
  }
  const safeIndex = Math.max(0, Math.min(dailyIndex, dailyEntries.length - 1));
  dailyIndex = safeIndex;
  const entry = dailyEntries[safeIndex];
  const ratePct = (entry.solutionRate * 100).toFixed(1);
  const rec = progress.stages[`daily-${entry.dateKey}`] ?? getStageRecord(`daily-${entry.dateKey}`);
  btnDailyPlay.disabled = false;
  btnDailyPlay.classList.toggle('cleared', Boolean(rec.cleared));
  btnDailyPlay.classList.toggle('rank-s', Boolean(rec.cleared && rec.bestRank === 'S'));
  btnDailyPrev.disabled = safeIndex <= 0;
  btnDailyNext.disabled = safeIndex >= dailyEntries.length - 1;

  if (rec.cleared && rec.bestTimeMs !== null) {
    const rankStr = rec.bestRank ?? '-';
    const timeStr = formatTimeMs(rec.bestTimeMs);
    const badge = rec.bestRank === 'S' ? '👑' : '✅';
    dailyPlayMetaEl.textContent = isJa
      ? `${badge} ${entry.dateKey} · ランク ${rankStr} · ${timeStr}`
      : `${badge} ${entry.dateKey} · Rank ${rankStr} · ${timeStr}`;
  } else {
    dailyPlayMetaEl.textContent = isJa
      ? `${entry.dateKey} · 正解率 ${ratePct}%`
      : `${entry.dateKey} · ${ratePct}%`;
  }
}

void loadDailyManifest().then((manifest) => {
  if (!manifest || manifest.entries.length === 0) {
    renderDailyBar();
    return;
  }
  const todayKey = getLocalDateKey();
  // Local dev server unlocks all pre-generated dates (including future) for QA playtesting
  dailyEntries = isDev
    ? manifest.entries
    : filterAvailableDailyEntries(manifest.entries, todayKey);
  const exactIdx = dailyEntries.findIndex((e) => e.dateKey === todayKey);
  dailyIndex = exactIdx >= 0 ? exactIdx : Math.max(0, dailyEntries.length - 1);
  renderDailyBar();
});

function renderTitleScreen(): void {
  renderDailyBar();
  const t = getStrings(lang);
  const progress = loadProgress();
  const clearedCount = STAGES.filter((s) => progress.stages[s.id]?.cleared).length;
  titleProgressPillEl.textContent = `CLEAR ${clearedCount} / ${STAGES.length}`;
  titleProgressPillEl.classList.toggle('all-cleared', clearedCount === STAGES.length && STAGES.length > 0);

  titleStageListEl.innerHTML = '';
  STAGES.forEach((stage, idx) => {
    const rec = progress.stages[stage.id] ?? getStageRecord(stage.id);
    const prevStage = idx > 0 ? STAGES[idx - 1] : null;
    const isUnlocked = !prevStage || Boolean(progress.stages[prevStage.id]?.cleared);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `stage-item${stage.id === selectedStageId ? ' selected' : ''}${isUnlocked ? '' : ' locked'}`;
    btn.dataset.stageId = stage.id;
    btn.disabled = !isUnlocked;

    const rankClass = !isUnlocked ? 'locked' : rec.bestRank ? `rank-${rec.bestRank}` : 'unplayed';
    const rankText = !isUnlocked ? '🔒' : rec.bestRank ?? String(stage.number);
    const displayTitle = isUnlocked ? getStageDisplayTitle(stage, lang) : '???';
    const newBadgeHtml = isUnlocked && !rec.cleared ? '<span class="stage-new-badge">NEW!</span>' : '';
    const statusText = !isUnlocked
      ? lang === 'ja'
        ? `STAGE ${prevStage!.number} クリアで開放`
        : `Clear Stage ${prevStage!.number} to unlock`
      : rec.cleared
        ? t.clearCount(rec.clearCount)
        : t.notCleared;
    const bestTimeText =
      isUnlocked && rec.bestTimeMs !== null ? formatTimeMs(rec.bestTimeMs) : '--:--.--';
    const bestMovesText =
      isUnlocked && rec.bestTimeMoves !== null
        ? t.refMovesShort(rec.bestTimeMoves)
        : isUnlocked
          ? t.bestTimeLabel
          : '';

    btn.innerHTML = `
      <div class="stage-item-left">
        <div class="stage-mini-rank ${rankClass}">${rankText}</div>
        <div class="stage-item-info">
          <div class="stage-item-title-row">
            <span class="stage-item-title">${displayTitle}</span>
            ${newBadgeHtml}
          </div>
          <div class="stage-item-status${isUnlocked && rec.cleared ? ' cleared' : ''}">${statusText}</div>
        </div>
      </div>
      <div class="stage-item-right">
        <div class="stage-best-time${!isUnlocked || rec.bestTimeMs === null ? ' empty' : ''}">${bestTimeText}</div>
        <div class="stage-best-moves">${bestMovesText}</div>
      </div>
    `;

    if (isUnlocked) {
      btn.addEventListener('click', () => {
        selectedStageId = stage.id;
        if (stage.number === 1 && !rec.cleared && !hasSeenTutorial()) {
          showSharedLinkGate('stage1', '1', () => startStageWithCountdown(stage, true));
          return;
        }
        startStageWithCountdown(stage, true);
      });
    }

    titleStageListEl.appendChild(btn);
  });
}

function resetCombo(): void {
  comboCount = 0;
  window.clearTimeout(comboHideTimer);
  comboPopEl.classList.add('hidden');
  comboPopEl.classList.remove('animate', 'tier-3', 'tier-4', 'tier-5');
}

function triggerComboPop(combo: number): void {
  if (combo < 2 || screen !== 'playing') return;
  const suffix = combo >= 5 ? ' ✨' : combo >= 4 ? ' 🔥' : combo >= 3 ? ' ⚡' : '!';
  comboPopEl.textContent = `${combo} COMBO${suffix}`;
  comboPopEl.classList.remove('hidden', 'animate', 'tier-3', 'tier-4', 'tier-5');
  if (combo >= 5) comboPopEl.classList.add('tier-5');
  else if (combo >= 4) comboPopEl.classList.add('tier-4');
  else if (combo >= 3) comboPopEl.classList.add('tier-3');
  void comboPopEl.offsetWidth;
  comboPopEl.classList.add('animate');

  playFx.sparkAt(0.5, 0.22, combo);

  window.clearTimeout(comboHideTimer);
  comboHideTimer = window.setTimeout(() => {
    comboPopEl.classList.add('hidden');
    comboPopEl.classList.remove('animate');
  }, 860);
}

function clearLastResultData(): void {
  lastSnapshotDataUrl = '';
  lastResultCardDataUrl = '';
  lastClearSnap = null;
  lastClearSaved = null;
}

function clearShareTimers(): void {
  window.clearTimeout(copyResetTimer);
  copyResetTimer = 0;
  window.clearTimeout(shareImageResetTimer);
  shareImageResetTimer = 0;
}

const issuePinOverlay = new IssuePinOverlay(issuePinsLayerEl, viewportEl);

function syncIssuePins(): void {
  if (!game || !stageScene || (screen !== 'playing' && screen !== 'tutorial')) {
    issuePinOverlay.clear();
    return;
  }
  issuePinOverlay.sync(game.getSnapshot(), stageScene, lang);
}

function showTitleScreen(): void {
  opening.clear();
  opening.hideGate();
  titleOverlayEl.classList.remove('opening-reveal');
  activeShareHash = null;
  if (window.location.hash.startsWith('#r=') || window.location.hash.startsWith('#d=')) {
    window.history.replaceState(null, '', window.location.href.split('#')[0]);
  }
  resetCombo();
  playFx.stop();
  tutorial.stop();
  tutorialPanelEl.classList.add('hidden');
  tutorialCompleteOverlayEl.classList.add('hidden');
  clearCountdownTimers();
  hideResultModal();
  clearLastResultData();
  screen = 'title';
  syncTitlePullToRefreshState();
  hudTopEl.classList.add('hidden');
  zoomControlsEl.classList.add('hidden');
  statusBannerEl.classList.add('hidden');
  game.restartFresh();
  stageScene.setInteractionLocked(true);
  stageScene.setCameraLocked(false);
  stageScene.resetCamera();
  stageScene.setTitleOrbit(true);
  renderTitleScreen();
  titleOverlayEl.classList.remove('hidden');
  if (pendingDailyUnlockNotice) {
    pendingDailyUnlockNotice = false;
    const isJa = lang === 'ja';
    dailyUnlockKickerEl.textContent = 'CONGRATULATIONS!';
    dailyUnlockHeadingEl.textContent = isJa
      ? '🎉 デイリーが解放されました！'
      : '🎉 Daily Challenge Unlocked!';
    dailyUnlockDescEl.textContent = isJa
      ? `全${STAGES.length}ステージクリアおめでとうございます！毎日新しい応用パズルに挑戦できます。`
      : `Congrats on clearing all ${STAGES.length} stages! Try a brand-new challenge every day.`;
    btnDailyUnlockPlay.textContent = isJa ? '📅 本日のデイリーを遊ぶ' : "📅 Play Today's Daily";
    btnDailyUnlockClose.textContent = isJa ? 'とじる' : 'Close';
    btnDailyUnlockPlay.disabled = dailyEntries.length === 0;
    dailyUnlockOverlayEl.classList.remove('hidden');
  }
}

function triggerCountdownVisual(label: string, mode: 'digit' | 'go' | 'intro'): void {
  countdownOverlayEl.classList.remove('hidden');
  countdownTextEl.textContent = label;
  countdownTextEl.classList.remove('pop', 'go', 'intro-line');
  void countdownTextEl.offsetWidth;
  if (mode === 'go') countdownTextEl.classList.add('go');
  else if (mode === 'intro') countdownTextEl.classList.add('intro-line');
  else countdownTextEl.classList.add('pop');
}

function startStageWithCountdown(stage: StageDefinition, freshRestart: boolean): void {
  resetCombo();
  playFx.stop();
  tutorial.stop();
  tutorialPanelEl.classList.add('hidden');
  tutorialCompleteOverlayEl.classList.add('hidden');
  clearCountdownTimers();
  hideResultModal();
  clearLastResultData();
  titleOverlayEl.classList.add('hidden');
  hudTopEl.classList.remove('hidden');
  zoomControlsEl.classList.add('hidden');
  selectedStageId = stage.id;
  screen = 'countdown';
  syncTitlePullToRefreshState();

  if (activeStage.id !== stage.id) {
    mountStage(stage);
  } else if (freshRestart) {
    game.restartFresh();
  } else {
    game.resetStage(true);
  }

  const introLine = lang === 'ja' ? stage.introLineJa : stage.introLineEn;
  const introOffsetMs = introLine ? 2000 : 0;
  stageScene.setInteractionLocked(true);
  stageScene.setCameraLocked(Boolean(introLine));
  stageScene.setTitleOrbit(false);
  stageScene.resetCamera();

  if (introLine) {
    triggerCountdownVisual(introLine, 'intro');
    stageScene.focusIntroCamera(stage.id);
    const resetCamId = window.setTimeout(() => {
      if (screen !== 'countdown') return;
      stageScene.setCameraLocked(false);
      stageScene.resetCamera();
    }, introOffsetMs);
    countdownTimers.push(resetCamId);
  }

  const stepMs = 600;
  const steps = ['3', '2', '1'];

  steps.forEach((digit, idx) => {
    const id = window.setTimeout(() => {
      if (screen !== 'countdown') return;
      triggerCountdownVisual(digit, 'digit');
      sfx.playCountdownTick();
    }, introOffsetMs + idx * stepMs);
    countdownTimers.push(id);
  });

  const goId = window.setTimeout(() => {
    if (screen !== 'countdown') return;
    screen = 'playing';
    triggerCountdownVisual('GO!', 'go');
    sfx.playCountdownGo();
    stageScene.setInteractionLocked(false);
    stageScene.setCameraLocked(false);
    zoomControlsEl.classList.remove('hidden');
    game.startRun();

    const hideId = window.setTimeout(() => {
      countdownOverlayEl.classList.add('hidden');
    }, 520);
    countdownTimers.push(hideId);
  }, introOffsetMs + steps.length * stepMs);
  countdownTimers.push(goId);
}

function renderUI(snap: GameSnapshot, event?: GameEvent): void {
  const t = getStrings(lang);
  const { stage, evaluation } = snap;
  stageBadgeEl.textContent =
    stage.number > 0
      ? `STAGE ${stage.number}`
      : stage.id.startsWith('random-')
        ? 'RANDOM'
        : 'DAILY';

  timerPillEl.classList.toggle('running', snap.timerRunning);
  timerPillEl.classList.toggle('cleared', snap.isCleared);
  timerValueEl.textContent = formatTimeMs(snap.clearTimeMs ?? snap.elapsedMs);
  movesValueEl.textContent = t.hudMoves(snap.moveCount);

  powerCountEl.textContent = `${evaluation.poweredCount} / ${evaluation.totalCount}`;
  powerPillEl.classList.toggle('complete', snap.isCleared);

  const devIssues = Object.values(evaluation.devices).filter(
    (d) => d.status === 'conflict' || d.status === 'wrong_orientation'
  );
  const adapterIssues = Object.values(evaluation.adapters).filter(
    (a) => a.status === 'conflict' || a.status === 'wrong_orientation'
  );
  const firstIssue = devIssues[0] ?? adapterIssues[0];

  if (firstIssue && !snap.isCleared && screen === 'tutorial') {
    statusBannerEl.className = 'status-banner error';
    statusBannerEl.textContent = `⚠ ${localizeIssue(firstIssue.issueCode, firstIssue.obstacleId, firstIssue.reason, lang)}`;
  } else {
    statusBannerEl.className = 'status-banner hidden';
    statusBannerEl.textContent = '';
  }
  syncIssuePins();

  if (event && screen !== 'opening') {
    const isPlaying = screen === 'playing';
    switch (event.type) {
      case 'placed':
      case 'placed_on_adapter':
      case 'adapter_placed':
      case 'adapter_placed_on_adapter': {
        const isUsbWrongWay =
          'wrongOrientation' in event &&
          Boolean(event.wrongOrientation) &&
          'deviceId' in event &&
          game.getSnapshot().placements[event.deviceId]?.mode === 'usb-a';
        if (isPlaying) {
          incrementStats({
            totalDrags: 1,
            totalCollisions: event.valid ? 0 : 1,
            totalUsbWrongWay: isUsbWrongWay ? 1 : 0,
          });
        }
        if (event.valid) {
          if (isPlaying) {
            comboCount += 1;
            incrementStats({ maxCombo: comboCount });
            sfx.playSnap(comboCount);
            triggerComboPop(comboCount);
          } else {
            sfx.playSnap(1);
          }
        } else {
          resetCombo();
          sfx.playConflict();
        }
        break;
      }
      case 'rotated':
      case 'adapter_rotated': {
        const isUsbWrongWay =
          event.type === 'rotated' &&
          Boolean(event.wrongOrientation) &&
          game.getSnapshot().placements[event.deviceId]?.mode === 'usb-a';
        if (isPlaying) {
          incrementStats({
            totalTaps: 1,
            totalCollisions: event.valid ? 0 : 1,
            totalUsbWrongWay: isUsbWrongWay ? 1 : 0,
          });
        }
        if (event.valid) {
          sfx.playRotate();
        } else {
          resetCombo();
          sfx.playConflict();
        }
        break;
      }
      case 'unplugged':
      case 'adapter_unplugged':
        if (isPlaying) {
          incrementStats({ totalDrags: 1 });
        }
        resetCombo();
        sfx.playUnplug();
        break;
      case 'cleared': {
        screen = 'cleared';
        zoomControlsEl.classList.add('hidden');
        stageScene.setInteractionLocked(true);
        sfx.playClear();
        incrementStats({
          totalClears: 1,
          totalPlayTimeMs: event.clearTimeMs,
        });
        const wasAllCleared = STAGES.every((s) => Boolean(loadProgress().stages[s.id]?.cleared));
        const saved = recordStageClear(
          stage.id,
          event.clearTimeMs,
          event.rank,
          snap.moveCount
        );
        const nowAllCleared = STAGES.every((s) => Boolean(loadProgress().stages[s.id]?.cleared));
        if (!wasAllCleared && nowAllCleared) {
          pendingDailyUnlockNotice = true;
        }
        const earned = evaluateClearAchievements(snap);
        if (earned.length > 0) unlockAchievements(earned);
        lastClearSnap = snap;
        lastClearSaved = saved;
        renderTitleScreen();
        showResultModal(snap, saved);
        break;
      }
      case 'reset':
        if (isPlaying) {
          incrementStats({ totalResets: 1 });
        }
        resetCombo();
        hideResultModal();
        stageScene.resetCamera();
        break;
    }
  }
}

function getResultBonuses(snap: GameSnapshot): { label: string; secret?: boolean }[] {
  const t = getStrings(lang);
  const bonuses: { label: string; secret?: boolean }[] = [];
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

async function ensureResultCardDataUrl(): Promise<string> {
  if (lastResultCardDataUrl) return lastResultCardDataUrl;
  if (!lastClearSnap || !lastClearSaved) return lastSnapshotDataUrl;
  lastResultCardDataUrl = await renderResultCardDataUrl({
    stage: lastClearSnap.stage,
    lang,
    clearTimeMs: lastClearSnap.clearTimeMs ?? lastClearSnap.elapsedMs,
    rank: lastClearSnap.rank ?? 'C',
    moveCount: lastClearSnap.moveCount,
    dragCount: lastClearSnap.dragCount,
    tapCount: lastClearSnap.tapCount,
    isNewBest: lastClearSaved.isNewBest,
    bonuses: getResultBonuses(lastClearSnap),
    boardSnapshotDataUrl: lastSnapshotDataUrl,
  });
  return lastResultCardDataUrl;
}

function populateResultTexts(snap: GameSnapshot, saved: ClearRecordResult): void {
  const t = getStrings(lang);
  const rank = snap.rank ?? 'C';
  const clearMs = snap.clearTimeMs ?? snap.elapsedMs;
  resultHeadingEl.textContent =
    snap.stage.number > 0
      ? t.stageClearHeading(snap.stage.number)
      : `${getStageDisplayTitle(snap.stage, lang)} CLEAR!`;
  const diffLabel = lang === 'ja' ? snap.stage.difficultyLabelJa : snap.stage.difficultyLabelEn;
  resultDifficultyEl.textContent = diffLabel ?? '';
  resultDifficultyEl.classList.toggle('hidden', !diffLabel);
  resultRankEl.textContent = rank;
  resultRankEl.className = `rank-badge rank-${rank}`;
  resultTimeEl.textContent = formatTimeMs(clearMs);

  resultNewBestEl.classList.toggle('hidden', !saved.isNewBest);
  if (saved.isNewBest && saved.prevBestTimeMs !== null) {
    const diff = saved.prevBestTimeMs - clearMs;
    resultBestSubEl.textContent = t.newBestImproved(formatTimeMs(diff));
    resultBestSubEl.className = 'result-best-sub improved';
  } else if (saved.isNewBest) {
    resultBestSubEl.textContent = t.firstClearSaved;
    resultBestSubEl.className = 'result-best-sub improved';
  } else if (saved.record.bestTimeMs !== null) {
    resultBestSubEl.textContent = t.bestSub(formatTimeMs(saved.record.bestTimeMs));
    resultBestSubEl.className = 'result-best-sub';
  } else {
    resultBestSubEl.textContent = '';
    resultBestSubEl.className = 'result-best-sub';
  }

  resultMovesEl.textContent = t.hudMoves(snap.moveCount);

  const bonuses = getResultBonuses(snap);
  lastResultCardDataUrl = '';

  resultBonusesEl.innerHTML = bonuses
    .map(
      (b, i) =>
        `<span class="bonus-tag${b.secret ? ' secret-achievement' : ''}" style="animation-delay: ${460 + i * 95}ms">${b.label}</span>`
    )
    .join('');

  btnShareImage.textContent = t.shareWithImageBtn;
  btnShareImage.classList.remove('copied');
  btnShareCopy.textContent = t.copyLabel;
  btnShareCopy.classList.remove('copied');

  const curIdx = STAGES.findIndex((s) => s.id === snap.stage.id);
  const hasNext = curIdx >= 0 && curIdx < STAGES.length - 1;
  btnNextStage.classList.toggle('hidden', !hasNext);
  btnRetry.className = hasNext ? 'secondary-btn' : 'primary-btn';
}

function clearResultAnimations(): void {
  cancelAnimationFrame(resultRollRafId);
  for (const id of resultAnimTimers) window.clearTimeout(id);
  resultAnimTimers = [];
  resultFx.stop();
  resultCardEl.classList.remove('slam');
  resultRankEl.classList.remove('rank-slam');
}

function playResultDopamineSequence(snap: GameSnapshot, saved: ClearRecordResult): void {
  clearResultAnimations();
  const clearMs = snap.clearTimeMs ?? snap.elapsedMs;
  const rank = snap.rank ?? 'C';

  // 1. Immediate confetti + electric sparks cannon burst!
  resultFx.burst(rank, saved.isNewBest);

  // 2. Slot-machine time roll-up (00:00.00 -> clearMs over 460ms with rising digital tick SFX!)
  const rollDuration = 460;
  const startTime = performance.now();
  let lastTickStep = -1;
  resultRankEl.style.opacity = '0';

  const rollFrame = (now: number): void => {
    const raw = Math.min(1, (now - startTime) / rollDuration);
    const eased = 1 - Math.pow(1 - raw, 3);
    resultTimeEl.textContent = formatTimeMs(Math.round(clearMs * eased));

    const tickStep = Math.floor(raw * 10);
    if (tickStep > lastTickStep && raw < 1) {
      lastTickStep = tickStep;
      sfx.playResultTick(raw);
    }

    if (raw < 1) {
      resultRollRafId = requestAnimationFrame(rollFrame);
      return;
    }

    // 3. Final lock-in: Rank stamp SLAM + card micro-shake + bass/chime impact!
    resultTimeEl.textContent = formatTimeMs(clearMs);
    resultRankEl.style.opacity = '';
    resultRankEl.classList.remove('rank-slam');
    resultCardEl.classList.remove('slam');
    void resultRankEl.offsetWidth;
    resultRankEl.classList.add('rank-slam');
    resultCardEl.classList.add('slam');
    sfx.playRankSlam(rank === 'S' || rank === 'A' || saved.isNewBest);

    // Extra second celebratory burst for S rank, NEW BEST, or secret achievement!
    if (rank === 'S' || saved.isNewBest || evaluateClearAchievements(snap).length > 0) {
      resultFx.burst(rank === 'S' || evaluateClearAchievements(snap).length > 0 ? 'S' : rank, true);
    }
  };
  resultRollRafId = requestAnimationFrame(rollFrame);

  // 4. Staggered bonus pop SFX synced with each bonus-tag CSS pop-in!
  const bonusCount = resultBonusesEl.children.length;
  for (let i = 0; i < bonusCount; i++) {
    const tid = window.setTimeout(() => {
      if (screen === 'cleared') sfx.playBonusPop(i);
    }, 460 + i * 95);
    resultAnimTimers.push(tid);
  }
}

function showResultModal(snap: GameSnapshot, saved: ClearRecordResult): void {
  btnReturnResult.classList.add('hidden');
  let opened = false;

  const openModalWithShot = (shotDataUrl: string): void => {
    if (opened || !game.getSnapshot().isCleared || screen !== 'cleared') return;
    opened = true;
    lastSnapshotDataUrl = shotDataUrl;
    resultSnapshotEl.src = lastSnapshotDataUrl;
    populateResultTexts(snap, saved);
    resultOverlayEl.classList.remove('hidden');
    playResultDopamineSequence(snap, saved);
  };

  stageScene.moveToClearShowcaseAndCapture(openModalWithShot);

  // Safety net in case the clear camera animation is throttled (e.g. tab switch)
  window.clearTimeout(resultSafetyTimer);
  resultSafetyTimer = window.setTimeout(() => {
    resultSafetyTimer = 0;
    if (!opened && game.getSnapshot().isCleared && screen === 'cleared') {
      openModalWithShot(stageScene.captureScreenshot());
    }
  }, 950);
}

function hideResultModal(): void {
  window.clearTimeout(resultSafetyTimer);
  resultSafetyTimer = 0;
  clearShareTimers();
  clearResultAnimations();
  resultOverlayEl.classList.add('hidden');
  btnReturnResult.classList.add('hidden');
}

function getCurrentSharePayload(): SharePayload | null {
  if (!lastClearSnap || !lastClearSaved) return null;
  return {
    stage: lastClearSnap.stage,
    clearTimeMs: lastClearSnap.clearTimeMs ?? lastClearSnap.elapsedMs,
    rank: lastClearSnap.rank ?? 'C',
    moveCount: lastClearSnap.moveCount,
    isNewBest: lastClearSaved.isNewBest,
    lang,
    gameUrl: getShareableGameUrl(),
  };
}

async function dataUrlToPngBlob(dataUrl: string): Promise<Blob | null> {
  if (!dataUrl) return null;
  try {
    const res = await fetch(dataUrl);
    return await res.blob();
  } catch {
    return null;
  }
}

async function copyScreenshotImageToClipboard(): Promise<boolean> {
  if (!lastSnapshotDataUrl || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    return false;
  }
  try {
    const cardUrl = await ensureResultCardDataUrl();
    const blob = await dataUrlToPngBlob(cardUrl);
    if (!blob) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

function openSnsShare(platform: SharePlatform): void {
  const payload = getCurrentSharePayload();
  if (!payload) return;
  // Best-effort: copy the 3D clear screenshot to clipboard on PC so user can Ctrl+V right into the post!
  void copyScreenshotImageToClipboard();
  const intentUrl = buildShareIntentUrl(platform, payload);
  window.open(intentUrl, '_blank', 'noopener,noreferrer');
}

async function shareWithScreenshot(): Promise<void> {
  const payload = getCurrentSharePayload();
  if (!payload) return;
  const text = buildClipboardShareText(payload);
  const cardUrl = await ensureResultCardDataUrl();
  const blob = await dataUrlToPngBlob(cardUrl);

  // 1. Mobile / iPad / supported browsers: native Web Share API with PNG screenshot attached!
  if (blob && typeof navigator.share === 'function') {
    const file = new File([blob], `plug-em-all-${payload.stage.id}.png`, { type: 'image/png' });
    const shareData: ShareData = {
      title: "Plug 'Em All",
      text,
      files: [file],
    };
    if (typeof navigator.canShare !== 'function' || navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    }
  }

  // 2. Desktop fallback: copy PNG image directly to clipboard for instant Ctrl+V paste!
  const copied = await copyScreenshotImageToClipboard();
  if (copied) {
    btnShareImage.textContent = getStrings(lang).shareImageCopied;
    btnShareImage.classList.add('copied');
    window.clearTimeout(shareImageResetTimer);
    shareImageResetTimer = window.setTimeout(() => {
      btnShareImage.textContent = getStrings(lang).shareWithImageBtn;
      btnShareImage.classList.remove('copied');
    }, 2400);
    return;
  }

  // 3. Final fallback: download the PNG result card
  if (cardUrl) {
    const link = document.createElement('a');
    link.download = `plug-em-all-${activeStage.id}-${Date.now()}.png`;
    link.href = cardUrl;
    link.click();
  }
}

async function copyShareText(): Promise<void> {
  const payload = getCurrentSharePayload();
  if (!payload) return;
  const text = buildClipboardShareText(payload);

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    const t = getStrings(lang);
    btnShareCopy.textContent = t.copiedLabel;
    btnShareCopy.classList.add('copied');
    window.clearTimeout(copyResetTimer);
    copyResetTimer = window.setTimeout(() => {
      btnShareCopy.textContent = getStrings(lang).copyLabel;
      btnShareCopy.classList.remove('copied');
    }, 1800);
  } catch {
    // Ignore clipboard rejection
  }
}

// Language toggle buttons
btnLangJa.addEventListener('click', () => setLanguage('ja'));
btnLangEn.addEventListener('click', () => setLanguage('en'));
btnGateLangJa.addEventListener('click', () => setLanguage('ja'));
btnGateLangEn.addEventListener('click', () => setLanguage('en'));

// Title Screen buttons
btnDailyPlay.addEventListener('click', () => {
  if (!isDailyUnlocked()) return;
  const entry = dailyEntries[dailyIndex];
  if (!entry) return;
  launchDailyStage(entry.dateKey);
});

btnDailyPrev.addEventListener('click', () => {
  if (dailyEntries.length === 0 || dailyIndex <= 0) return;
  dailyIndex -= 1;
  renderDailyBar();
});

btnDailyNext.addEventListener('click', () => {
  if (dailyEntries.length === 0 || dailyIndex >= dailyEntries.length - 1) return;
  dailyIndex += 1;
  renderDailyBar();
});

btnTitleRandom.addEventListener('click', () => {
  launchRandomStage(pickRandomArchetype(), generateRandomSeed());
});

btnSharedGateTutorial.addEventListener('click', () => {
  hideSharedLinkGate(true);
  startTutorialMode();
});

btnSharedGateStages.addEventListener('click', () => {
  hideSharedLinkGate(true);
});

btnSharedGatePlay.addEventListener('click', () => {
  const launch = pendingSharedGate?.launch;
  hideSharedLinkGate(false);
  if (launch) launch();
});

btnTitleTutorial.addEventListener('click', () => {
  startTutorialMode();
});

btnTitleStats.addEventListener('click', () => {
  showStatsModal();
});

btnStatsClose.addEventListener('click', () => {
  hideStatsModal();
});

function openConfirmModal(mode: 'data' | 'board' | 'home'): void {
  confirmModalMode = mode;
  const isJa = lang === 'ja';
  if (mode === 'data') {
    confirmResetHeadingEl.textContent = isJa ? 'データをリセット？' : 'Reset All Data?';
    confirmResetDescEl.textContent = isJa
      ? 'これまでのクリア記録・ベストタイム・スタッツ・アチーブメントがすべて消去されます。'
      : 'All cleared stages, best times, stats, and achievements will be permanently erased.';
    btnConfirmResetYes.textContent = isJa ? '消去する' : 'Reset';
    btnConfirmResetNo.textContent = isJa ? 'やめる' : 'Cancel';
  } else if (mode === 'home') {
    confirmResetHeadingEl.textContent = isJa ? 'タイトルに戻る？' : 'Return to Title?';
    confirmResetDescEl.textContent = isJa
      ? '現在のプレイ状態は保存されません。'
      : 'Your current progress on this board will be lost.';
    btnConfirmResetYes.textContent = isJa ? 'タイトルに戻る' : 'Return to Title';
    btnConfirmResetNo.textContent = isJa ? 'ステージを続ける' : 'Keep Playing';
  } else {
    confirmResetHeadingEl.textContent = isJa ? '盤面をリセット？' : 'Reset Board?';
    confirmResetDescEl.textContent = isJa
      ? 'プラグとアダプターを初期位置に戻します。'
      : 'Return all plugs and adapters to their starting positions.';
    btnConfirmResetYes.textContent = isJa ? 'リセット' : 'Reset';
    btnConfirmResetNo.textContent = isJa ? 'ステージを続ける' : 'Keep Playing';
  }
  confirmResetOverlayEl.classList.remove('hidden');
}

btnStatsReset.addEventListener('click', () => {
  openConfirmModal('data');
});

btnConfirmResetNo.addEventListener('click', () => {
  confirmResetOverlayEl.classList.add('hidden');
});

btnConfirmResetYes.addEventListener('click', () => {
  confirmResetOverlayEl.classList.add('hidden');
  if (confirmModalMode === 'data') {
    clearAllProgress();
    selectedStageId = STAGES[0].id;
    renderStatsModal();
    renderTitleScreen();
  } else if (confirmModalMode === 'home') {
    showTitleScreen();
  } else {
    resetCombo();
    game.resetStage(true);
    stageScene.resetCamera();
  }
});

confirmResetOverlayEl.addEventListener('click', (e) => {
  if (e.target === confirmResetOverlayEl) {
    confirmResetOverlayEl.classList.add('hidden');
  }
});

statsOverlayEl.addEventListener('click', (e) => {
  if (e.target === statsOverlayEl) hideStatsModal();
});

// Tutorial controls
btnTutDoneReplay.addEventListener('click', () => {
  tutorialCompleteOverlayEl.classList.add('hidden');
  tutorial.start(0);
});
btnTutDoneTitle.addEventListener('click', () => showTitleScreen());

// Top HUD buttons
btnReset.addEventListener('click', () => {
  if (screen === 'title' || screen === 'countdown') return;
  if (screen === 'tutorial') {
    tutorial.replayCurrentStep();
    return;
  }
  if (screen === 'cleared') {
    startStageWithCountdown(activeStage, false);
    return;
  }
  openConfirmModal('board');
});

btnCamera.addEventListener('click', () => {
  stageScene.resetCamera();
});

btnZoomIn.addEventListener('click', () => {
  stageScene.zoomBy(-2.2);
});

btnZoomOut.addEventListener('click', () => {
  stageScene.zoomBy(2.2);
});

btnMute.addEventListener('click', () => {
  const muted = sfx.toggleMute();
  btnMute.textContent = muted ? '🔇' : '🔊';
});

btnHome.addEventListener('click', () => {
  if (screen === 'playing') {
    openConfirmModal('home');
    return;
  }
  showTitleScreen();
});

// 1-Click Share buttons
btnShareImage.addEventListener('click', () => {
  void shareWithScreenshot();
});
btnShareX.addEventListener('click', () => openSnsShare('x'));
btnShareBsky.addEventListener('click', () => openSnsShare('bluesky'));
btnShareThreads.addEventListener('click', () => openSnsShare('threads'));
btnShareLine.addEventListener('click', () => openSnsShare('line'));
btnShareCopy.addEventListener('click', () => {
  void copyShareText();
});

// Result modal buttons
btnNextStage.addEventListener('click', () => {
  const curIdx = STAGES.findIndex((s) => s.id === activeStage.id);
  if (curIdx >= 0 && curIdx < STAGES.length - 1) {
    startStageWithCountdown(STAGES[curIdx + 1], true);
  }
});

btnRetry.addEventListener('click', () => {
  startStageWithCountdown(activeStage, true);
});

btnInspect.addEventListener('click', () => {
  resultOverlayEl.classList.add('hidden');
  btnReturnResult.classList.remove('hidden');
});

btnReturnResult.addEventListener('click', () => {
  btnReturnResult.classList.add('hidden');
  resultOverlayEl.classList.remove('hidden');
});

btnDailyUnlockPlay.addEventListener('click', () => {
  dailyUnlockOverlayEl.classList.add('hidden');
  const todayKey = getLocalDateKey();
  const entry = dailyEntries.find((e) => e.dateKey === todayKey) ?? dailyEntries[dailyEntries.length - 1];
  if (entry) launchDailyStage(entry.dateKey);
});

btnDailyUnlockClose.addEventListener('click', () => {
  dailyUnlockOverlayEl.classList.add('hidden');
});

btnResultTitle.addEventListener('click', () => {
  showTitleScreen();
});

btnDownloadShot.addEventListener('click', async () => {
  if (!lastSnapshotDataUrl) return;
  const cardUrl = await ensureResultCardDataUrl();
  const link = document.createElement('a');
  link.download = `plug-em-all-${activeStage.id}-${Date.now()}.png`;
  link.href = cardUrl;
  link.click();
});

// Keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (!stageScene || !game) return;
  if (screen === 'opening_gate') {
    return;
  }
  if (screen === 'opening') {
    if (!opening.isPeekRerollActive()) {
      opening.finishToTitle(false);
    }
    return;
  }
  if (screen === 'title') {
    const target = e.target as HTMLElement | null;
    if (titlePeekActive) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setTitlePeek(false);
        return;
      }
      if (target?.closest('a, button, input, select, textarea, [role="button"]')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setTitlePeek(false);
      }
      return;
    }
    if (target?.closest('a, button, input, select, textarea, [role="button"]')) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const stage = STAGES.find((s) => s.id === selectedStageId) ?? STAGES[0];
      startStageWithCountdown(stage, true);
    }
    return;
  }
  if (screen === 'tutorial') {
    if (e.key === 'ArrowRight') tutorial.nextStep();
    else if (e.key === 'ArrowLeft') tutorial.prevStep();
    else if (e.key === 'Escape') showTitleScreen();
    return;
  }
  if (e.key === 'Escape') {
    startStageWithCountdown(activeStage, false);
    return;
  }
  if ((e.key === 'r' || e.key === 'R') && screen === 'playing') {
    stageScene.rotateActivePlug();
  }
});

// Instant tactile click SFX on pointerdown so it feels snappy and never overlaps countdown ticks
document.addEventListener(
  'pointerdown',
  (e) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest('button') as HTMLButtonElement | null;
    if (!btn || btn.disabled || btn.id === 'btn-mute') return;
    sfx.playUiClick();
  },
  true
);

// Prevent iOS/iPadOS Safari double-tap zoom & pinch-zoom (since Safari ignores user-scalable=no)
let lastTouchEndMs = 0;
document.addEventListener(
  'touchend',
  (e) => {
    const now = Date.now();
    const target = e.target as HTMLElement | null;
    const isInteractive = Boolean(target?.closest('button, a, input, select, textarea'));
    if (now - lastTouchEndMs < 320 && !isInteractive) {
      e.preventDefault();
    }
    lastTouchEndMs = now;
  },
  { passive: false }
);
const preventSafariGesture = (e: Event): void => {
  e.preventDefault();
};
document.addEventListener('gesturestart', preventSafariGesture, { passive: false });
document.addEventListener('gesturechange', preventSafariGesture, { passive: false });
document.addEventListener('gestureend', preventSafariGesture, { passive: false });

// Boot directly into Title Screen once CSS/layout settles so Safari never measures an unstyled frame!
const syncViewportAfterLoad = (): void => {
  window.dispatchEvent(new Event('resize'));
  opening.syncViewportCamera();
  appRootEl?.classList.add('ready');
};

const forceMegaMode = isDev && new URLSearchParams(window.location.search).has('mega');
const initialSharedRandom = forceMegaMode ? null : parseRandomHash(window.location.hash);
const initialSharedDaily = forceMegaMode ? null : parseDailyHash(window.location.hash);

btnTitlePeek?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (screen !== 'title') return;
  // Pointer presses already play a click in the capturing pointerdown listener.
  if (e.detail === 0) sfx.playUiClick();
  setTitlePeek(!titlePeekActive);
});

let megaTargetParts = 100;
let megaLabelEl: HTMLSpanElement | null = null;

if (forceMegaMode) {
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;left:max(14px,env(safe-area-inset-left));bottom:max(14px,env(safe-area-inset-bottom));z-index:30;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(15,23,42,0.84);color:#f8fafc;font:700 13px/1 var(--font-main);box-shadow:0 8px 24px rgba(15,23,42,0.28);';

  megaLabelEl = document.createElement('span');
  megaLabelEl.textContent = `MEGA ${megaTargetParts}`;
  megaLabelEl.style.minWidth = '74px';

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '10';
  slider.max = '200';
  slider.step = '10';
  slider.value = String(megaTargetParts);
  slider.setAttribute('aria-label', 'Mega assembly target part count');
  slider.style.cssText = 'width:130px;accent-color:#38bdf8;cursor:pointer;';
  slider.addEventListener('input', () => {
    megaTargetParts = Number(slider.value);
    if (megaLabelEl) megaLabelEl.textContent = `MEGA ${megaTargetParts}`;
  });
  slider.addEventListener('change', () => {
    if (screen !== 'title' && screen !== 'opening') return;
    sfx.tryResume();
    launchMegaSandbox();
  });

  panel.append(megaLabelEl, slider);
  document.body.appendChild(panel);
}

const launchMegaSandbox = (): void => {
  const minAccepted = Math.floor(megaTargetParts * 0.8);
  let mega = generateMegaOpeningSetup(() => game, megaTargetParts);
  let bestActual = mega.adapterCount + mega.deviceCount;
  for (let retry = 0; retry < 8 && bestActual < minAccepted; retry++) {
    const candidate = generateMegaOpeningSetup(() => game, megaTargetParts);
    const candActual = candidate.adapterCount + candidate.deviceCount;
    if (candActual > bestActual) {
      mega = candidate;
      bestActual = candActual;
    }
  }
  const actual = bestActual;
  if (megaLabelEl) megaLabelEl.textContent = `MEGA ${actual}/${megaTargetParts}`;
  console.info(
    `[MEGA TAKO-ASHI] Generated ${mega.adapterCount} adapters + ${mega.deviceCount} devices (${actual}/${megaTargetParts} parts, ${mega.steps.length} steps, endZoom=${mega.suggestedEndZoom.toFixed(2)})`
  );
  const stepIntervalMs = actual >= 150 ? 12 : actual >= 80 ? 14 : actual >= 50 ? 20 : 28;
  const stepsPerTick = actual >= 500 ? 8 : actual >= 250 ? 5 : actual >= 120 ? 3 : 1;
  const endZoom = stageScene
    ? stageScene.computeFitZoomFactor(mega.suggestedRadius)
    : mega.suggestedEndZoom;
  opening.playOpeningAnimation(mega, {
    stayInPeek: true,
    stepIntervalMs,
    stepsPerTick,
    endZoom,
    endTarget: mega.suggestedCenter,
    onMounted: (scene) => scene.setSandboxZoomRange(Math.max(90, Math.ceil(endZoom * 26))),
  });
};

btnTitleShot?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (screen !== 'title' || !titlePeekActive || !stageScene) return;
  if (e.detail === 0) sfx.playUiClick();
  const dataUrl = stageScene.captureHiResScreenshot(2, 3200);
  const link = document.createElement('a');
  link.download = `plug-em-all-view-${Date.now()}.png`;
  link.href = dataUrl;
  link.click();
});

btnTitleReroll?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (screen !== 'title' || !titlePeekActive) return;
  sfx.tryResume();
  btnTitleReroll.classList.add('hidden');
  btnTitleShot?.classList.add('hidden');
  if (forceMegaMode) {
    launchMegaSandbox();
    return;
  }
  opening.playOpeningAnimation(undefined, { stayInPeek: true });
});

window.addEventListener('keydown', (e) => {
  if (opening.isOpeningGateActive() && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    opening.startFromGate();
  }
});

window.addEventListener('pointerdown', () => {
  if (opening.canSkipOnPointerDown()) {
    opening.finishToTitle(false);
  }
}, { capture: true });

const forcePreviewGate = isDev && new URLSearchParams(window.location.search).has('preview-gate');
const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const isSharedDailyBoot = Boolean(
  initialSharedDaily && (isDev || initialSharedDaily <= getMaxSharedDailyDateKey())
);
if (forceMegaMode) {
  mountStage(STAGES[0]);
  setTitlePeek(true);
  launchMegaSandbox();
} else if (initialSharedRandom || isSharedDailyBoot) {
  // Keep URL hash intact and avoid mounting/flashing STAGES[0] while the shared stage loads
  hudTopEl.classList.add('hidden');
  zoomControlsEl.classList.add('hidden');
  statusBannerEl.classList.add('hidden');
  titleOverlayEl.classList.add('hidden');
} else if (prefersReducedMotion) {
  mountStage(STAGES[0]);
  showTitleScreen();
} else {
  opening.showOpeningGate();
}
applyLanguageUI();

if (initialSharedRandom) {
  const launch = (requireTapToStart = false) =>
    launchRandomStage(
      initialSharedRandom.archetype,
      initialSharedRandom.seed,
      initialSharedRandom.version,
      requireTapToStart
    );
  if (!forcePreviewGate && isDailyUnlocked()) {
    launch(true);
  } else {
    mountStage(STAGES[0]);
    showTitleScreen();
    showSharedLinkGate('random', initialSharedRandom.seed, () => launch(false));
  }
} else if (initialSharedDaily && (isDev || initialSharedDaily <= getMaxSharedDailyDateKey())) {
  const launch = (requireTapToStart = false) => launchDailyStage(initialSharedDaily, requireTapToStart);
  if (!forcePreviewGate && isDailyUnlocked()) {
    launch(true);
  } else {
    mountStage(STAGES[0]);
    showTitleScreen();
    showSharedLinkGate('daily', initialSharedDaily, () => launch(false));
  }
}

requestAnimationFrame(() => {
  requestAnimationFrame(syncViewportAfterLoad);
});
window.addEventListener('load', syncViewportAfterLoad, { once: true });
document.fonts?.ready.then(() => {
  window.dispatchEvent(new Event('resize'));
  stageScene?.resize();
});
