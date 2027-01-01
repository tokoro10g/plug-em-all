import { createBackGuard } from './ui/backGuard';
import './style.css';
import { Haptics } from './audio/haptics';
import { SoundEffects } from './audio/sfx';
import { evaluateClearAchievements } from './core/achievements';
import { formatDifficultyStars, solutionRateToStars } from './core/difficulty';
import type { HintResult } from './core/hint';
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
  LATEST_GENERATOR_VERSION,
  type GeneratorVersion,
} from './core/generatorProfiles';
import {
  generateRandomSeed,
  parseRandomHash,
  parseRandomStageId,
  pickRandomArchetype,
} from './core/randomLink';
import {
  challengeRankThresholds,
  effectiveRankThresholds,
  RANK_POLICY_VERSION,
} from './core/rankThresholds';
import type {
  OpeningWorkerResponse,
  RandomWorkerRequest,
  RandomWorkerResponse,
} from './workers/randomGenerator.worker';
import { formatTimeMs, GameStateManager, type GameEvent, type GameSnapshot } from './core/gameState';
import {
  getStageDisplayTitle,
  getStrings,
  loadLanguage,
  localizeIssue,
  saveLanguage,
  type Language,
  type SharePayload,
} from './core/i18n';
import { STAGES } from './core/stages';
import {
  clearAllProgress,
  getStageRecord,
  hasSeenTutorial,
  incrementStats,
  loadFeedbackPreferences,
  loadProgress,
  loadStats,
  markTutorialSeen,
  recordStageClear,
  rerankStageRecords,
  saveFeedbackPreferences,
  unlockAchievements,
  type ClearRecordResult,
} from './core/storage';
import type { StageDefinition } from './core/types';
import { ResultEffects } from './scene/ResultEffects';
import { OpeningController, type OpeningSetup } from './scene/OpeningController';
import type { GalleryFilter } from './scene/partsGallery';
import { StageScene } from './scene/StageScene';
import type { TutorialController } from './scene/TutorialController';
import {
  isDailyUnlockedFromProgress,
  renderDailyList as renderDailyListView,
} from './ui/dailyBar';
import { IssuePinOverlay } from './ui/issuePins';
import {
  computeResultBonuses,
  populateResultTexts as populateResultTextViews,
  ResultSequenceAnimator,
} from './ui/resultSequence';
import { ShareActionsController } from './ui/shareActions';
import { TitlePeekController } from './ui/titlePeek';

type AppScreen = 'opening_gate' | 'opening' | 'title' | 'stage_select' | 'tutorial' | 'countdown' | 'playing' | 'cleared';

const viewportEl = document.getElementById('viewport')!;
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
const btnSettings = document.getElementById('btn-settings') as HTMLButtonElement;
const btnHome = document.getElementById('btn-home') as HTMLButtonElement;
const btnGateSound = document.getElementById('btn-gate-sound') as HTMLButtonElement;
const btnGateHaptics = document.getElementById('btn-gate-haptics') as HTMLButtonElement;
const btnTitleSound = document.getElementById('btn-title-sound') as HTMLButtonElement;
const btnTitleHaptics = document.getElementById('btn-title-haptics') as HTMLButtonElement;
const settingsOverlayEl = document.getElementById('settings-overlay')!;
const settingsHeadingEl = document.getElementById('settings-heading')!;
const btnSettingsSound = document.getElementById('btn-settings-sound') as HTMLButtonElement;
const btnSettingsHaptics = document.getElementById('btn-settings-haptics') as HTMLButtonElement;
const btnSettingsClose = document.getElementById('btn-settings-close') as HTMLButtonElement;
const zoomControlsEl = document.getElementById('zoom-controls')!;
const btnZoomIn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
const btnZoomOut = document.getElementById('btn-zoom-out') as HTMLButtonElement;
const btnHint = document.getElementById('btn-hint') as HTMLButtonElement;
const hintMessageEl = document.getElementById('hint-message')!;
const hintPiecePinEl = document.getElementById('hint-piece-pin')!;
const hintTargetPinEl = document.getElementById('hint-target-pin')!;

const titleOverlayEl = document.getElementById('title-overlay')!;
const titleCardEl = document.getElementById('title-card')!;
const stageSelectCardEl = document.getElementById('stage-select-card')!;
const stageSelectTabsEl = document.getElementById('stage-select-tabs')!;
const stagePanelEl = document.getElementById('stage-panel')!;
const unlockedPanelEl = document.getElementById('unlocked-panel')!;
const btnStageTab = document.getElementById('btn-stage-tab') as HTMLButtonElement;
const btnUnlockedTab = document.getElementById('btn-unlocked-tab') as HTMLButtonElement;
const btnTitlePlay = document.getElementById('btn-title-play') as HTMLButtonElement;
const btnStageSelectBack = document.getElementById('btn-stage-select-back') as HTMLButtonElement;
const titleKickerEl = document.getElementById('title-kicker')!;
const titleJpSubtitleEl = document.getElementById('title-jp-subtitle')!;
const titleStageHintEl = document.getElementById('title-stage-hint')!;
const titleStageListEl = document.getElementById('title-stage-list')!;
const btnStageUp = document.getElementById('btn-stage-up') as HTMLButtonElement;
const btnStageDown = document.getElementById('btn-stage-down') as HTMLButtonElement;
const dailyListEl = document.getElementById('daily-list')!;
const dailyListHeadingEl = document.getElementById('daily-list-heading')!;
const btnDailyUp = document.getElementById('btn-daily-up') as HTMLButtonElement;
const btnDailyDown = document.getElementById('btn-daily-down') as HTMLButtonElement;
const btnTitleTutorial = document.getElementById('btn-title-tutorial') as HTMLButtonElement;
const btnTitleRandom = document.getElementById('btn-title-random') as HTMLButtonElement;
const btnTitleStats = document.getElementById('btn-title-stats') as HTMLButtonElement;
const btnTitleCredit = document.getElementById('btn-title-credit') as HTMLButtonElement;
const titleKofiLink = document.getElementById('title-kofi-link') as HTMLAnchorElement;
const creditDialog = document.getElementById('credit-dialog') as HTMLDialogElement;
const creditHeadingEl = document.getElementById('credit-heading')!;
const creditOfficialLabelEl = document.getElementById('credit-official-label')!;
const creditDeveloperLabelEl = document.getElementById('credit-developer-label')!;
const creditKofiLabel = document.getElementById('credit-kofi-label')!;
const creditLicensesHeadingEl = document.getElementById('credit-licenses-heading')!;
const btnCreditClose = document.getElementById('btn-credit-close') as HTMLButtonElement;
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
const countdownRanksEl = document.getElementById('countdown-ranks')!;
const countdownRankSEl = document.getElementById('countdown-rank-s')!;
const countdownRankAEl = document.getElementById('countdown-rank-a')!;
const countdownRankBEl = document.getElementById('countdown-rank-b')!;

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
const playFxCanvasEl = document.getElementById('play-fx-canvas') as HTMLCanvasElement;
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

const shareOverlayEl = document.getElementById('share-overlay')!;
const shareLabelEl = document.getElementById('share-label')!;
const btnResultShare = document.getElementById('btn-result-share') as HTMLButtonElement;
const btnShareClose = document.getElementById('btn-share-close') as HTMLButtonElement;
const btnShareImage = document.getElementById('btn-share-image') as HTMLButtonElement;
const btnShareX = document.getElementById('btn-share-x') as HTMLButtonElement;
const btnShareBsky = document.getElementById('btn-share-bsky') as HTMLButtonElement;
const btnShareThreads = document.getElementById('btn-share-threads') as HTMLButtonElement;
const btnShareLine = document.getElementById('btn-share-line') as HTMLButtonElement;
const btnShareCopy = document.getElementById('btn-share-copy') as HTMLButtonElement;

const btnNextStage = document.getElementById('btn-next-stage') as HTMLButtonElement;
const btnRetry = document.getElementById('btn-retry') as HTMLButtonElement;
const btnDownloadShot = document.getElementById('btn-download-shot') as HTMLButtonElement;
const btnResultPeek = document.getElementById('btn-result-peek') as HTMLButtonElement;
const resultPeekLabelEl = document.getElementById('result-peek-label')!;
const btnResultTitle = document.getElementById('btn-result-title') as HTMLButtonElement;

const initialPrefs = loadFeedbackPreferences();
const sfx = new SoundEffects();
sfx.setMuted(!initialPrefs.soundEnabled);
const haptics = new Haptics({ enabled: initialPrefs.hapticsEnabled });
const playFx = new ResultEffects(playFxCanvasEl);
const resultFx = new ResultEffects(resultFxCanvasEl);
let lang: Language = loadLanguage();
let screen: AppScreen = 'title';

/** True while the result modal is hidden so the player can look at the cleared board (View board). */
const isInspectingBoard = (): boolean =>
  screen === 'cleared' && btnResultPeek.classList.contains('active');
const isShareOpen = (): boolean =>
  screen === 'cleared' && !shareOverlayEl.classList.contains('hidden');
const isSettingsOpen = (): boolean =>
  !settingsOverlayEl.classList.contains('hidden');

const isUnderlyingBackGuarded = (): boolean =>
  screen === 'stage_select' ||
  screen === 'countdown' ||
  screen === 'playing' ||
  isShareOpen() ||
  isInspectingBoard() ||
  titlePeek.isActive();

// Browser Back (Android button / iOS edge swipe) must not leave the page mid-stage
const backGuard = createBackGuard({
  isGuardedScreen: () => isUnderlyingBackGuarded() || isSettingsOpen(),
  onBackBlocked: () => {
    if (isSettingsOpen()) closeSettingsModal();
    else if (isShareOpen()) closeShareModal();
    else if (isInspectingBoard()) setResultPeek(false);
    else if (titlePeek.isActive()) setTitlePeek(false);
    else if (screen === 'stage_select' && pendingSharedGate) hideSharedLinkGate(false);
    else if (screen === 'stage_select') closeStageSelect();
    else btnHome.click();
  },
});
window.addEventListener('popstate', () => {
  backGuard.handlePopState();
});
let dailyEntries: DailyIndexEntry[] = [];
let dailyManifestLoaded = false;
let activeStage: StageDefinition = STAGES[0];
let game: GameStateManager;
let stageScene: StageScene;
let hintWorker: Worker | null = null;
let hintTimeout: number | undefined;
let activeHint: Extract<HintResult, { type: 'place' | 'move' }> | null = null;
let unsubscribeGame: (() => void) | null = null;
let countdownTimers: number[] = [];
const appRootEl = document.getElementById('app');
const titlePeek = new TitlePeekController({
  btnPeek: document.getElementById('btn-title-peek') as HTMLButtonElement | null,
  btnReroll: document.getElementById('btn-title-reroll') as HTMLButtonElement | null,
  btnShot: document.getElementById('btn-title-shot') as HTMLButtonElement | null,
  titleOverlayEl,
  zoomControlsEl,
  getLang: () => lang,
  isOnTitle: () => screen === 'title',
  getScene: () => stageScene,
  reapplyTitleFraming: () => opening.reapplyTitleFraming(),
  onPlayUiClick: () => sfx.playUiClick(),
  onPeekEnter: () => backGuard.arm(),
  onPeekExit: () => backGuard.disarm(),
  onReroll: () => {
    sfx.tryResume();
    if (forceMegaMode) {
      launchMegaSandbox();
      return;
    }
    opening.playOpeningAnimation(undefined, { stayInPeek: true });
  },
});

const refreshTitlePeekLabels = (): void => titlePeek.refreshLabels();
const setTitlePeek = (active: boolean): void => titlePeek.setActive(active);
const syncTitlePullToRefreshState = (): void => titlePeek.syncScreenState();

let openingWorkerSeq = 0;
function requestOpeningSetupFromWorker(): Promise<OpeningSetup | null> {
  return new Promise((resolve) => {
    try {
      const worker = new Worker(
        new URL('./workers/randomGenerator.worker.ts', import.meta.url),
        { type: 'module' }
      );
      const requestId = ++openingWorkerSeq;
      const seed = `opening-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
      const cleanup = (): void => worker.terminate();
      worker.onmessage = (event: MessageEvent<OpeningWorkerResponse>) => {
        if (event.data?.mode !== 'opening' || event.data.requestId !== requestId) return;
        cleanup();
        resolve(opening.buildOpeningSetupFromSolution(event.data.stage, event.data.solution));
      };
      worker.onerror = () => {
        cleanup();
        resolve(null);
      };
      const req: RandomWorkerRequest = { mode: 'opening', requestId, seed };
      worker.postMessage(req);
    } catch {
      resolve(null);
    }
  });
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
  requestOpeningSetup: requestOpeningSetupFromWorker,
});
let resultSafetyTimer = 0;
let lastPoweredCount = 0;
let confirmModalMode: 'data' | 'board' | 'home' = 'data';
let lastSnapshotDataUrl = '';
let lastResultCardDataUrl = '';
let lastClearSnap: GameSnapshot | null = null;
let lastClearSaved: ClearRecordResult | null = null;

let tutorialInstance: TutorialController | null = null;
let tutorialLoadPromise: Promise<TutorialController> | null = null;

function getTutorial(): Promise<TutorialController> {
  if (tutorialInstance) return Promise.resolve(tutorialInstance);
  if (!tutorialLoadPromise) {
    tutorialLoadPromise = import('./scene/TutorialController').then(({ TutorialController }) => {
      tutorialInstance = new TutorialController({
        getGame: () => game,
        getScene: () => stageScene,
        viewportEl,
        cursorEl: tutorialCursorEl,
        rippleEl: tutorialRippleEl,
        resetBtnEl: btnReset,
        hintBtnEl: btnHint,
        showHint: (hint) => (hint ? showHint(hint) : clearHint()),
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
      return tutorialInstance;
    });
  }
  return tutorialLoadPromise;
}

function renderTutorialPanel(): void {
  const t = getStrings(lang);
  const idx = tutorialInstance?.getStepIndex() ?? 0;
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
  for (let i = 0; i < t.tutorialSteps.length; i++) {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = `tutorial-dot${i === idx ? ' active' : ''}`;
    dot.setAttribute('aria-label', `Step ${i + 1}`);
    dot.addEventListener('click', () => {
      void getTutorial().then((ctrl) => ctrl.goToStep(i));
    });
    tutorialDotsEl.appendChild(dot);
  }
}

function startTutorialMode(): void {
  markTutorialSeen();
  playFx.stop();
  clearCountdownTimers();
  hideResultModal();
  clearLastResultData();
  tutorialCompleteOverlayEl.classList.add('hidden');
  titleOverlayEl.classList.add('hidden');
  hudTopEl.classList.remove('hidden');
  zoomControlsEl.classList.remove('hidden');
  tutorialPanelEl.classList.remove('hidden');
  screen = 'tutorial';
  backGuard.disarm();
  syncTitlePullToRefreshState();

  if (activeStage.id !== STAGES[0].id) {
    mountStage(STAGES[0]);
  }
  stageScene.setInteractionLocked(true);
  stageScene.setCameraLocked(true);
  stageScene.setTitleOrbit(false);
  stageScene.resetCamera();
  void getTutorial().then((ctrl) => {
    if (screen === 'tutorial') ctrl.start(0);
  });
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
  const t = getStrings(lang);
  const isStage1 = pendingSharedGate.kind === 'stage1';
  const progress = loadProgress();
  const clearedCount = STAGES.filter((s) => progress.stages[s.id]?.cleared).length;
  sharedGateKickerEl.textContent = isStage1 ? 'FIRST TIME?' : 'SHARED CHALLENGE';
  btnGateLangJa.classList.toggle('active', isJa);
  btnGateLangEn.classList.toggle('active', !isJa);
  if (isStage1) {
    sharedGateHeadingEl.textContent = t.sharedGateStage1Heading;
    sharedGateDescEl.textContent = t.sharedGateStage1Desc;
  } else {
    sharedGateHeadingEl.textContent =
      pendingSharedGate.kind === 'daily'
        ? t.sharedGateDailyHeading(pendingSharedGate.label)
        : t.sharedGateRandomHeading(pendingSharedGate.label);
    sharedGateDescEl.textContent = t.sharedGateAdvancedDesc(STAGES.length);
    sharedGateProgressEl.textContent = t.sharedGateProgress(clearedCount, STAGES.length);
  }
  sharedGateProgressEl.classList.toggle('hidden', isStage1);
  btnSharedGateStages.classList.toggle('hidden', isStage1);
  btnSharedGateTutorial.textContent = t.sharedGateWatchTutorialBtn;
  btnSharedGateStages.textContent = t.sharedGatePlayStagesBtn(STAGES.length);
  btnSharedGatePlay.textContent = t.sharedGatePlayAnywayBtn;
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
  version: GeneratorVersion = LATEST_GENERATOR_VERSION,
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
  loadingTextEl.textContent = getStrings(lang).loadingLabel;
  loadingOverlayEl.classList.remove('hidden');

  randomWorker.onmessage = (event: MessageEvent<RandomWorkerResponse>) => {
    if (event.data.requestId !== randomRequestSeq) return;
    btnTitleRandom.disabled = false;
    loadingOverlayEl.classList.add('hidden');
    if (!rerankStageRecords([event.data.stage])) console.warn('Could not update saved random stage rank.');
    activeShareHash = event.data.hash;
    window.history.replaceState(null, '', `${window.location.href.split('#')[0]}${event.data.hash}`);
    if (requireTapToStart) {
      const stage = event.data.stage;
      opening.showStageLandingGate(stage, `🎲 #${seed}`, () => {
        startStageWithCountdown(stage);
      });
    } else {
      startStageWithCountdown(event.data.stage);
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
    const difficulty = solutionRateToStars(data.solutionRate);
    const stars = formatDifficultyStars(difficulty);
    const pct = (data.solutionRate * 100).toFixed(1);
    const difficultyLabelJa = getStrings('ja').difficultyLabel(stars, ` (${pct}%)`);
    const difficultyLabelEn = getStrings('en').difficultyLabel(stars, ` (${pct}%)`);
    const dailyStage = {
      ...data.stage,
      rankThresholds: challengeRankThresholds(difficulty),
      introLineJa: `📅 ${dateKey}\n${difficultyLabelJa}`,
      introLineEn: `📅 ${dateKey}\n${difficultyLabelEn}`,
      difficultyLabelJa,
      difficultyLabelEn,
    };
    if (!rerankStageRecords([dailyStage])) console.warn('Could not update saved daily stage rank.');
    if (requireTapToStart) {
      opening.showStageLandingGate(dailyStage, `📅 ${dateKey}`, () => {
        startStageWithCountdown(dailyStage);
      });
    } else {
      startStageWithCountdown(dailyStage);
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
  titleStageHintEl.textContent = t.titleStageHint;
  stageSelectTabsEl.setAttribute('aria-label', t.stageSelectTabs);
  btnStageTab.textContent = t.stageSelectStages;
  btnUnlockedTab.textContent = t.stageSelectUnlocked;
  btnStageUp.setAttribute('aria-label', t.stageScrollUp);
  btnStageUp.title = t.stageScrollUp;
  btnStageDown.setAttribute('aria-label', t.stageScrollDown);
  btnStageDown.title = t.stageScrollDown;
  btnTitlePlay.textContent = t.playButton;
  btnStageSelectBack.textContent = t.titleBtn;
  dailyListHeadingEl.textContent = t.dailyTitle;
  btnDailyUp.setAttribute('aria-label', t.dailyScrollUp);
  btnDailyUp.title = t.dailyScrollUp;
  btnDailyDown.setAttribute('aria-label', t.dailyScrollDown);
  btnDailyDown.title = t.dailyScrollDown;
  btnTitleRandom.textContent = t.titleRandomBtn;
  if (pendingSharedGate) {
    renderSharedLinkGate();
  }
  btnTitleTutorial.textContent = t.tutorialButton;
  btnTitleStats.textContent = t.titleStatsBtn;
  btnTitleCredit.textContent = t.titleCreditBtn;
  creditHeadingEl.textContent = t.titleCreditBtn;
  creditOfficialLabelEl.textContent = t.creditOfficial;
  creditDeveloperLabelEl.textContent = t.creditDeveloper;
  creditKofiLabel.textContent = t.creditSupport;
  creditLicensesHeadingEl.textContent = t.creditLicenses;
  titleKofiLink.setAttribute('aria-label', t.creditSupport);
  titleKofiLink.title = t.creditSupport;
  btnCreditClose.textContent = t.statsCloseBtn;

  movesPillEl.title = t.hudMovesTooltip;
  btnReset.title = t.resetTooltip;
  btnHint.title = t.hintTooltip;
  btnHint.setAttribute('aria-label', t.hintTooltip);
  btnCamera.title = t.cameraTooltip;
  btnCamera.setAttribute('aria-label', t.cameraTooltip);
  btnSettings.title = t.settingsTooltip;
  btnSettings.setAttribute('aria-label', t.settingsTooltip);
  settingsHeadingEl.textContent = t.settingsHeading;
  btnSettingsClose.textContent = t.settingsCloseBtn;
  btnHome.title = t.homeTooltip;
  btnHome.setAttribute('aria-label', t.homeTooltip);
  syncFeedbackToggles();
  btnZoomIn.title = t.zoomInTooltip;
  btnZoomOut.title = t.zoomOutTooltip;
  const resultPeekLabel = isInspectingBoard() ? t.peekShowResult : t.peekBoard;
  btnResultPeek.title = resultPeekLabel;
  btnResultPeek.setAttribute('aria-label', resultPeekLabel);
  resultPeekLabelEl.textContent = isInspectingBoard() ? t.peekReturnLabel : t.peekBoardLabel;

  resultKickerEl.textContent = t.resultKicker;
  resultTimeLabelEl.textContent = t.clearTimeLabel;
  resultNewBestEl.textContent = t.newBestBadge;
  shareLabelEl.textContent = t.shareLabel;
  btnResultShare.textContent = t.shareLabel;
  btnShareClose.textContent = t.statsCloseBtn;
  btnShareImage.textContent = t.shareWithImageBtn;
  btnShareImage.classList.remove('copied');
  btnShareCopy.textContent = t.copyLabel;
  btnShareCopy.classList.remove('copied');

  btnNextStage.textContent = t.nextStageBtn;
  btnRetry.textContent = t.retryBtn;
  btnDownloadShot.textContent = t.saveShotBtn;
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
  clearHint();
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
    syncHintPins();
  });
  stageScene.setInteractionLocked(screen !== 'playing');

  unsubscribeGame = game.subscribe((snap, event) => renderUI(snap, event));
  renderUI(game.getSnapshot());

  if (import.meta.env.DEV) {
    // Scripted moves go through the same GameStateManager rules as pointer input.
    const canAct = () => screen === 'playing';
    (window as unknown as Record<string, unknown>).__PLUG_DEBUG__ = {
      plug: (id: string, target: { socket: string } | { adapter: string; port: string }) => {
        if (!canAct()) return false;
        const isDevice = Boolean(game.getDevice(id));
        if ('socket' in target) {
          return isDevice ? game.placeDevice(id, target.socket) : game.placeAdapter(id, target.socket);
        }
        return isDevice
          ? game.placeDeviceOnAdapter(id, target.adapter, target.port)
          : game.placeAdapterOnAdapter(id, target.adapter, target.port);
      },
      unplug: (id: string) =>
        canAct() && (game.getDevice(id) ? game.unplugDevice(id) : game.unplugAdapter(id)),
      rotate: (id: string) =>
        canAct() && (game.getDevice(id) ? game.rotateDevice(id) : game.rotateAdapter(id)),
      getCoords: () => stageScene.getDebugScreenCoords(),
      getSnapshot: () => game.getSnapshot(),
      goToTutorialStep: (step: number) => {
        if (screen !== 'tutorial') startTutorialMode();
        void getTutorial().then((ctrl) => ctrl.goToStep(step));
      },
    };
  }
}

function renderStatsModal(): void {
  void import('./ui/statsRenderer').then(({ renderStatsModalContent }) => {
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
  });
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
  return isDailyUnlockedFromProgress(loadProgress(), isDev);
}

function bindListPager(
  list: HTMLElement,
  up: HTMLButtonElement,
  down: HTMLButtonElement
): { update: () => void; reset: () => void } {
  const visibleCount = 5;
  let firstVisible = 0;
  const update = (): void => {
    const maxFirst = Math.max(0, list.children.length - visibleCount);
    firstVisible = Math.min(firstVisible, maxFirst);
    Array.from(list.children).forEach((item, index) => {
      item.classList.toggle('hidden', index < firstVisible || index >= firstVisible + visibleCount);
    });
    up.disabled = firstVisible === 0;
    down.disabled = firstVisible === maxFirst;
  };
  const move = (direction: number): void => {
    firstVisible = Math.max(0, firstVisible + direction);
    update();
  };
  up.addEventListener('click', () => move(-1));
  down.addEventListener('click', () => move(1));
  return {
    update,
    reset: () => {
      firstVisible = 0;
      update();
    },
  };
}

const stageListControls = bindListPager(titleStageListEl, btnStageUp, btnStageDown);
const dailyListControls = bindListPager(dailyListEl, btnDailyUp, btnDailyDown);

function renderDailyList(): void {
  const unlocked = isDailyUnlockedFromProgress(loadProgress(), false);
  renderDailyListView(dailyListEl, {
    lang,
    entries: dailyEntries,
    todayKey: getLocalDateKey(),
    manifestLoaded: dailyManifestLoaded,
    isDev,
    isUnlocked: unlocked,
    onPlay: (dateKey) => {
      if (unlocked) {
        launchDailyStage(dateKey);
      } else {
        showSharedLinkGate('daily', dateKey, () => launchDailyStage(dateKey));
      }
    },
  });
  dailyListControls.update();
}

void loadDailyManifest().then((manifest) => {
  dailyManifestLoaded = true;
  if (!manifest || manifest.entries.length === 0) {
    if (Object.entries(loadProgress().stages).some(([id, record]) =>
      id.startsWith('daily-') && record.bestTimeMs !== null &&
      record.rankPolicyVersion !== RANK_POLICY_VERSION
    )) console.warn('Could not update saved daily ranks without the daily manifest.');
    renderDailyList();
    return;
  }
  dailyEntries = manifest.entries;
  if (!rerankStageRecords(manifest.entries.map((entry) => ({
    id: `daily-${entry.dateKey}`,
    rankThresholds: challengeRankThresholds(solutionRateToStars(entry.solutionRate)),
  })))) console.warn('Could not update saved daily stage ranks.');
  if (Object.entries(loadProgress().stages).some(([id, record]) =>
    id.startsWith('daily-') && record.bestTimeMs !== null &&
    record.rankPolicyVersion !== RANK_POLICY_VERSION
  )) console.warn('Some saved daily ranks could not be updated from the daily manifest.');
  renderDailyList();
});

function migrateSavedRandomRanks(): void {
  const pending = Object.entries(loadProgress().stages)
    .filter(([, record]) => record.bestTimeMs !== null && record.rankPolicyVersion !== RANK_POLICY_VERSION)
    .flatMap(([id]) => {
      const parsed = parseRandomStageId(id);
      return parsed ? [{ id, ...parsed }] : [];
    });
  if (pending.length === 0) return;

  const worker = new Worker(new URL('./workers/randomGenerator.worker.ts', import.meta.url), { type: 'module' });
  let index = 0;
  const next = (): void => {
    if (index >= pending.length) {
      worker.terminate();
      return;
    }
    const { archetype, seed, version } = pending[index];
    worker.postMessage({ requestId: index, archetype, seed, version } satisfies RandomWorkerRequest);
  };
  worker.onmessage = (event: MessageEvent<RandomWorkerResponse>) => {
    if (event.data.requestId !== index || event.data.stage.id !== pending[index].id) {
      console.warn('Could not match saved random stage to regenerated board.');
    } else if (!rerankStageRecords([event.data.stage])) {
      console.warn('Could not update saved random stage rank.');
    }
    index += 1;
    next();
  };
  worker.onerror = (event) => {
    console.warn('Could not regenerate saved random stages for rank updates.', event.message);
    worker.terminate();
  };
  next();
}

if (!rerankStageRecords(STAGES)) console.warn('Could not update saved main stage ranks.');
migrateSavedRandomRanks();

function renderTitleScreen(): void {
  renderDailyList();
  const t = getStrings(lang);
  const progress = loadProgress();
  const latestUnlockedId = STAGES.filter(
    (_, idx) => idx === 0 || Boolean(progress.stages[STAGES[idx - 1].id]?.cleared)
  ).at(-1)?.id;

  titleStageListEl.innerHTML = '';
  STAGES.forEach((stage, idx) => {
    const rec = progress.stages[stage.id] ?? getStageRecord(stage.id);
    const prevStage = idx > 0 ? STAGES[idx - 1] : null;
    const isUnlocked = !prevStage || Boolean(progress.stages[prevStage.id]?.cleared);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `stage-item${stage.id === latestUnlockedId ? ' latest' : ''}${isUnlocked ? '' : ' locked'}${isUnlocked && rec.bestRank === 'S' ? ' rank-s' : ''}`;
    btn.dataset.stageId = stage.id;
    btn.disabled = !isUnlocked;

    const rankClass = !isUnlocked ? 'locked' : rec.bestRank ? `rank-${rec.bestRank}` : 'unplayed';
    const rankText = !isUnlocked ? '🔒' : rec.bestRank ?? String(stage.number);
    const displayTitle = isUnlocked ? getStageDisplayTitle(stage, lang) : '???';
    const newBadgeHtml = isUnlocked && !rec.cleared ? '<span class="stage-new-badge">NEW!</span>' : '';
    const statusText = !isUnlocked
      ? t.stageLockedStatus(prevStage!.number)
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
        if (stage.number === 1 && !rec.cleared && !hasSeenTutorial()) {
          showSharedLinkGate('stage1', '1', () => startStageWithCountdown(stage));
          return;
        }
        startStageWithCountdown(stage);
      });
    }

    titleStageListEl.appendChild(btn);
  });
  stageListControls.update();
}

function selectStageTab(tab: 'stages' | 'unlocked'): void {
  const stagesSelected = tab === 'stages';
  btnStageTab.setAttribute('aria-selected', String(stagesSelected));
  btnUnlockedTab.setAttribute('aria-selected', String(!stagesSelected));
  btnStageTab.tabIndex = stagesSelected ? 0 : -1;
  btnUnlockedTab.tabIndex = stagesSelected ? -1 : 0;
  stagePanelEl.classList.toggle('hidden', !stagesSelected);
  unlockedPanelEl.classList.toggle('hidden', stagesSelected);
  (stagesSelected ? stageListControls : dailyListControls).update();
}

function openStageSelect(): void {
  if (screen !== 'title') return;
  const unlocked = isDailyUnlockedFromProgress(loadProgress(), false);
  selectStageTab(unlocked ? 'unlocked' : 'stages');
  screen = 'stage_select';
  titleCardEl.classList.add('hidden');
  stageSelectCardEl.classList.remove('hidden');
  renderTitleScreen();
  stageListControls.reset();
  dailyListControls.reset();
  backGuard.arm();
  syncTitlePullToRefreshState();
  (unlocked ? btnUnlockedTab : btnStageTab).focus();
}

function closeStageSelect(): void {
  if (screen !== 'stage_select') return;
  screen = 'title';
  stageSelectCardEl.classList.add('hidden');
  titleCardEl.classList.remove('hidden');
  backGuard.disarm();
  syncTitlePullToRefreshState();
  btnTitlePlay.focus();
}

function clearLastResultData(): void {
  lastSnapshotDataUrl = '';
  lastResultCardDataUrl = '';
  lastClearSnap = null;
  lastClearSaved = null;
}

function clearShareTimers(): void {
  shareActions.resetTimers();
}

const issuePinOverlay = new IssuePinOverlay(issuePinsLayerEl, viewportEl);

function stopHintWorker(): void {
  hintWorker?.terminate();
  hintWorker = null;
  window.clearTimeout(hintTimeout);
  hintTimeout = undefined;
}

function clearHint(): void {
  stopHintWorker();
  activeHint = null;
  if (stageScene) stageScene.setHintHighlight(null);
  hintPiecePinEl.classList.add('hidden');
  hintTargetPinEl.classList.add('hidden');
  hintMessageEl.classList.add('hidden');
}

function syncHintPins(): void {
  if (!activeHint || (screen !== 'playing' && screen !== 'tutorial')) return;
  const piece = activeHint.kind === 'device'
    ? stageScene.getDeviceCenterWorld(activeHint.id)
    : stageScene.getAdapterCenterWorld(activeHint.id);
  const target = activeHint.type === 'place'
    ? 'socketId' in activeHint.target
      ? stageScene.getSocketWorldPos(activeHint.target.socketId)
      : stageScene.getAdapterPortWorldPoint(activeHint.target.adapterId, activeHint.target.portId)
    : null;
  let offscreen = false;
  const width = viewportEl.clientWidth;
  const height = viewportEl.clientHeight;
  const messageTop = Math.ceil(hudTopEl.getBoundingClientRect().bottom - viewportEl.getBoundingClientRect().top + 8);
  hintMessageEl.style.top = `${messageTop}px`;
  for (const [el, pos] of [[hintPiecePinEl, piece], [hintTargetPinEl, target]] as const) {
    if (!pos) {
      el.classList.add('hidden');
      continue;
    }
    const point = stageScene.projectWorldToViewport(pos);
    if (point.z < -1 || point.z > 1) {
      offscreen = true;
      el.classList.add('hidden');
      continue;
    }
    offscreen ||= point.x < 18 || point.x > width - 18 || point.y < 90 || point.y > height - 18;
    el.style.left = `${Math.max(18, Math.min(width - 18, point.x))}px`;
    el.style.top = `${Math.max(90, Math.min(height - 18, point.y))}px`;
    el.classList.remove('hidden');
  }
  const t = getStrings(lang);
  const message = activeHint.type === 'place' ? t.hintPlace : t.hintMove;
  const text = offscreen ? `${message} ${t.hintOffscreen}` : message;
  if (hintMessageEl.textContent !== text) hintMessageEl.textContent = text;
}

function showHintMessage(message: string): void {
  hintMessageEl.textContent = message;
  hintMessageEl.classList.remove('hidden');
}

function showHint(hint: Exclude<HintResult, { type: 'unavailable' }>): void {
  activeHint = hint;
  stageScene.setHintHighlight(hint);
  showHintMessage(hint.type === 'place' ? getStrings(lang).hintPlace : getStrings(lang).hintMove);
  syncHintPins();
}

function requestHint(): void {
  if (screen !== 'playing') return;
  const wasSearching = hintWorker !== null;
  clearHint();
  if (wasSearching) return;
  showHintMessage(getStrings(lang).hintSearching);
  try {
    const worker = new Worker(new URL('./workers/hint.worker.ts', import.meta.url), { type: 'module' });
    hintWorker = worker;
    worker.onmessage = (event: MessageEvent<HintResult>) => {
      if (hintWorker !== worker) return;
      stopHintWorker();
      const result = event.data;
      game.recordHint();
      incrementStats({ totalHints: 1 });
      if (result.type === 'unavailable') {
        showHintMessage(getStrings(lang).hintUnavailable);
        return;
      }
      showHint(result);
    };
    worker.onerror = (event) => {
      if (hintWorker !== worker) return;
      console.error('Hint worker failed:', event.message);
      stopHintWorker();
      showHintMessage(getStrings(lang).hintError);
    };
    hintTimeout = window.setTimeout(() => {
      stopHintWorker();
      showHintMessage(getStrings(lang).hintTimeout);
    }, 10000);
    worker.postMessage(game.getSnapshot());
  } catch (error) {
    console.error('Could not start hint worker:', error);
    stopHintWorker();
    showHintMessage(getStrings(lang).hintError);
  }
}

function syncIssuePins(): void {
  if (!game || !stageScene || (screen !== 'playing' && screen !== 'tutorial')) {
    issuePinOverlay.clear();
    return;
  }
  issuePinOverlay.sync(game.getSnapshot(), stageScene, lang);
}

function showTitleScreen(): void {
  clearHint();
  opening.clear();
  opening.hideGate();
  titleOverlayEl.classList.remove('opening-reveal');
  activeShareHash = null;
  if (window.location.hash.startsWith('#r=') || window.location.hash.startsWith('#d=')) {
    window.history.replaceState(null, '', window.location.href.split('#')[0]);
  }
  playFx.stop();
  tutorialInstance?.stop();
  tutorialPanelEl.classList.add('hidden');
  tutorialCompleteOverlayEl.classList.add('hidden');
  clearCountdownTimers();
  hideResultModal();
  clearLastResultData();
  screen = 'title';
  stageSelectCardEl.classList.add('hidden');
  titleCardEl.classList.remove('hidden');
  backGuard.disarm();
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
    const t = getStrings(lang);
    dailyUnlockKickerEl.textContent = 'CONGRATULATIONS!';
    dailyUnlockHeadingEl.textContent = t.dailyUnlockHeading;
    dailyUnlockDescEl.textContent = t.dailyUnlockDesc(STAGES.length);
    btnDailyUnlockPlay.textContent = t.dailyUnlockPlayBtn;
    btnDailyUnlockClose.textContent = t.dailyUnlockCloseBtn;
    btnDailyUnlockPlay.disabled = filterAvailableDailyEntries(dailyEntries).length === 0;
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
  countdownRanksEl.classList.toggle('hidden', mode === 'go');
}

function startStageWithCountdown(stage: StageDefinition): void {
  clearHint();
  playFx.stop();
  tutorialInstance?.stop();
  tutorialPanelEl.classList.add('hidden');
  tutorialCompleteOverlayEl.classList.add('hidden');
  clearCountdownTimers();
  hideResultModal();
  clearLastResultData();
  titleOverlayEl.classList.add('hidden');
  hudTopEl.classList.remove('hidden');
  zoomControlsEl.classList.add('hidden');
  screen = 'countdown';
  backGuard.arm();
  syncTitlePullToRefreshState();

  if (activeStage.id !== stage.id) {
    mountStage(stage);
  } else {
    game.restartFresh();
  }

  const introLine = lang === 'ja' ? stage.introLineJa : stage.introLineEn;
  const introSteps = introLine
    ? [
        introLine,
        ...(stage.extraIntroLines?.map((l) => (lang === 'ja' ? l.ja : l.en)) ?? []),
      ]
    : [];
  const thresholds = effectiveRankThresholds(game.getStage().rankThresholds);
  const formatRankTime = (timeMs: number): string => formatTimeMs(timeMs).replace(/\.00$/, '');
  countdownRankSEl.textContent = formatRankTime(thresholds.S);
  countdownRankAEl.textContent = formatRankTime(thresholds.A);
  countdownRankBEl.textContent = formatRankTime(thresholds.B);
  countdownRanksEl.setAttribute('aria-label', getStrings(lang).rankTimeLimits);
  countdownRanksEl.classList.remove('hidden');
  const introStepMs = 2000;
  const introOffsetMs = introSteps.length * introStepMs;
  stageScene.setInteractionLocked(true);
  stageScene.setCameraLocked(introSteps.length > 0);
  stageScene.setTitleOrbit(false);
  stageScene.resetCamera();

  if (introSteps.length > 0) {
    triggerCountdownVisual(introSteps[0], 'intro');
    stageScene.focusIntroCamera(stage.id, 0);
    for (let i = 1; i < introSteps.length; i++) {
      const nextStepId = window.setTimeout(() => {
        if (screen !== 'countdown') return;
        triggerCountdownVisual(introSteps[i], 'intro');
        stageScene.focusIntroCamera(stage.id, i);
      }, i * introStepMs);
      countdownTimers.push(nextStepId);
    }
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

function celebratePowerUp(level: number): void {
  const frame = playFxCanvasEl.parentElement!.getBoundingClientRect();
  const pill = powerPillEl.getBoundingClientRect();
  playFx.sparkAt(
    (pill.left + pill.width / 2 - frame.left) / frame.width,
    (pill.top + pill.height / 2 - frame.top) / frame.height,
    level
  );
  powerPillEl.classList.remove('jiggle');
  void powerPillEl.offsetWidth; // restart the animation
  powerPillEl.classList.add('jiggle');
}

function renderUI(snap: GameSnapshot, event?: GameEvent): void {
  if (event && event.type !== 'selected') {
    const hint = activeHint;
    // deviceId goes first: placed_on_adapter also carries the host's adapterId.
    const movedId = 'deviceId' in event ? event.deviceId : 'adapterId' in event ? event.adapterId : null;
    let keepHint = false;
    if (hint?.type === 'place' && movedId === hint.id &&
        event.type !== 'unplugged' && event.type !== 'adapter_unplugged') {
      const state = hint.kind === 'device' ? snap.placements[hint.id] : snap.adapters[hint.id];
      const atTarget = 'socketId' in hint.target
        ? state.socketId === hint.target.socketId
        : state.hostAdapterId === hint.target.adapterId && state.hostPortId === hint.target.portId;
      // Keep while the piece still needs rotating, either at the target or before being placed.
      keepHint = atTarget
        ? !state.orientation.every((v, i) => v === hint.orientation[i])
        : event.type === 'rotated' || event.type === 'adapter_rotated';
    }
    // The tutorial drives its own hint highlight across scripted moves.
    if (!keepHint && screen !== 'tutorial') clearHint();
  }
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

  const powerRose = evaluation.poweredCount > lastPoweredCount;
  lastPoweredCount = evaluation.poweredCount;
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
    // The clearing move is left to the clear fanfare.
    const clearing = isPlaying && evaluation.isCleared;
    if (powerRose && !clearing && event.type !== 'selected' && event.type !== 'reset' && event.type !== 'cleared') {
      // Level 1 is the plain snap, so the first powered device starts at the first combo tier.
      const level = evaluation.poweredCount + 1;
      sfx.playSnap(level);
      if (isPlaying) {
        haptics.playSnap(level);
        celebratePowerUp(level);
      }
    }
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
        if (!event.valid) {
          sfx.playConflict();
        } else if (!powerRose && !clearing) {
          sfx.playSnap();
          if (isPlaying) haptics.playSnap();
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
        if (!event.valid) {
          sfx.playConflict();
        } else if (!powerRose && !clearing) {
          sfx.playRotate();
        }
        break;
      }
      case 'unplugged':
      case 'adapter_unplugged':
        if (isPlaying) {
          incrementStats({ totalDrags: 1 });
        }
        if (!powerRose && !clearing) sfx.playUnplug();
        break;
      case 'cleared': {
        screen = 'cleared';
        backGuard.disarm();
        zoomControlsEl.classList.add('hidden');
        stageScene.setInteractionLocked(true);
        sfx.playClear();
        if (isPlaying) haptics.playClear();
        incrementStats({
          totalClears: 1,
          totalPlayTimeMs: event.clearTimeMs,
        });
        const wasAllCleared = STAGES.every((s) => Boolean(loadProgress().stages[s.id]?.cleared));
        const saved = recordStageClear(
          stage.id,
          event.clearTimeMs,
          (timeMs) => game.computeRank(timeMs),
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
        hideResultModal();
        stageScene.resetCamera();
        break;
    }
  }
}

const resultAnimator = new ResultSequenceAnimator({
  resultFx,
  sfx,
  cardEl: resultCardEl,
  rankEl: resultRankEl,
  timeEl: resultTimeEl,
  bonusesEl: resultBonusesEl,
  isClearedScreen: () => screen === 'cleared',
});

async function ensureResultCardDataUrl(): Promise<string> {
  if (lastResultCardDataUrl) return lastResultCardDataUrl;
  if (!lastClearSnap || !lastClearSaved) return lastSnapshotDataUrl;
  const { renderResultCardDataUrl } = await import('./scene/resultCardRenderer');
  lastResultCardDataUrl = await renderResultCardDataUrl({
    stage: lastClearSnap.stage,
    lang,
    clearTimeMs: lastClearSnap.clearTimeMs ?? lastClearSnap.elapsedMs,
    rank: lastClearSnap.rank ?? 'C',
    moveCount: lastClearSnap.moveCount,
    dragCount: lastClearSnap.dragCount,
    tapCount: lastClearSnap.tapCount,
    isNewBest: lastClearSaved.isNewBest,
    bonuses: computeResultBonuses(lastClearSnap, lang),
    boardSnapshotDataUrl: lastSnapshotDataUrl,
  });
  return lastResultCardDataUrl;
}

function populateResultTexts(snap: GameSnapshot, saved: ClearRecordResult): void {
  lastResultCardDataUrl = '';
  populateResultTextViews(
    {
      headingEl: resultHeadingEl,
      difficultyEl: resultDifficultyEl,
      rankEl: resultRankEl,
      timeEl: resultTimeEl,
      newBestEl: resultNewBestEl,
      bestSubEl: resultBestSubEl,
      movesEl: resultMovesEl,
      bonusesEl: resultBonusesEl,
      btnShareImage,
      btnShareCopy,
      btnNextStage,
      btnRetry,
    },
    snap,
    saved,
    lang
  );
}

function clearResultAnimations(): void {
  resultAnimator.clear();
}

function playResultDopamineSequence(snap: GameSnapshot, saved: ClearRecordResult): void {
  resultAnimator.play(snap, saved);
}

function showResultModal(snap: GameSnapshot, saved: ClearRecordResult): void {
  btnResultPeek.classList.add('hidden');
  let opened = false;

  const openModalWithShot = (shotDataUrl: string): void => {
    if (opened || !game.getSnapshot().isCleared || screen !== 'cleared') return;
    opened = true;
    lastSnapshotDataUrl = shotDataUrl;
    resultSnapshotEl.src = lastSnapshotDataUrl;
    populateResultTexts(snap, saved);
    resultOverlayEl.classList.remove('hidden');
    resultOverlayEl.scrollTop = 0;
    resultCardEl.scrollTop = 0;
    btnResultPeek.classList.remove('hidden');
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
  shareOverlayEl.classList.add('hidden');
  resultOverlayEl.classList.add('hidden');
  resultOverlayEl.removeAttribute('aria-hidden');
  btnResultPeek.classList.add('hidden');
  btnResultPeek.classList.remove('active');
  btnResultPeek.setAttribute('aria-pressed', 'false');
  const t = getStrings(lang);
  btnResultPeek.title = t.peekBoard;
  btnResultPeek.setAttribute('aria-label', t.peekBoard);
  resultPeekLabelEl.textContent = t.peekBoardLabel;
  btnResultPeek.querySelector('.result-eye-open')!.classList.remove('hidden');
  btnResultPeek.querySelector('.result-eye-off')!.classList.add('hidden');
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

const shareActions = new ShareActionsController({
  getPayload: getCurrentSharePayload,
  getLang: () => lang,
  getStageId: () => activeStage.id,
  hasSnapshot: () => Boolean(lastSnapshotDataUrl),
  ensureResultCardDataUrl,
  btnShareImage,
  btnShareCopy,
});

// Language toggle buttons
btnLangJa.addEventListener('click', () => setLanguage('ja'));
btnLangEn.addEventListener('click', () => setLanguage('en'));
btnGateLangJa.addEventListener('click', () => setLanguage('ja'));
btnGateLangEn.addEventListener('click', () => setLanguage('en'));

// Title Screen buttons
btnTitlePlay.addEventListener('click', openStageSelect);
btnStageSelectBack.addEventListener('click', closeStageSelect);
btnStageTab.addEventListener('click', () => selectStageTab('stages'));
btnUnlockedTab.addEventListener('click', () => selectStageTab('unlocked'));
stageSelectTabsEl.addEventListener('keydown', (event) => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
  event.preventDefault();
  const stagesSelected = event.key === 'Home' || (event.key !== 'End' && document.activeElement === btnUnlockedTab);
  selectStageTab(stagesSelected ? 'stages' : 'unlocked');
  (stagesSelected ? btnStageTab : btnUnlockedTab).focus();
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
  if (screen === 'stage_select') {
    selectStageTab('stages');
    btnStageTab.focus();
  } else {
    openStageSelect();
  }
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

btnTitleCredit.addEventListener('click', () => {
  creditDialog.showModal();
  creditHeadingEl.focus();
});

btnCreditClose.addEventListener('click', () => creditDialog.close());

btnStatsClose.addEventListener('click', () => {
  hideStatsModal();
});

function openConfirmModal(mode: 'data' | 'board' | 'home'): void {
  confirmModalMode = mode;
  const t = getStrings(lang);
  if (mode === 'data') {
    confirmResetHeadingEl.textContent = t.confirmResetDataHeading;
    confirmResetDescEl.textContent = t.confirmResetDataDesc;
    btnConfirmResetYes.textContent = t.confirmResetDataYes;
    btnConfirmResetNo.textContent = t.confirmCancel;
  } else if (mode === 'home') {
    confirmResetHeadingEl.textContent = t.confirmHomeHeading;
    confirmResetDescEl.textContent = t.confirmHomeDesc;
    btnConfirmResetYes.textContent = t.confirmHomeYes;
    btnConfirmResetNo.textContent = t.confirmKeepPlaying;
  } else {
    confirmResetHeadingEl.textContent = t.confirmResetBoardHeading;
    confirmResetDescEl.textContent = t.confirmResetBoardDesc;
    btnConfirmResetYes.textContent = t.confirmResetBoardYes;
    btnConfirmResetNo.textContent = t.confirmKeepPlaying;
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
    renderStatsModal();
    renderTitleScreen();
  } else if (confirmModalMode === 'home') {
    showTitleScreen();
  } else {
    game.resetStage();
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
  void getTutorial().then((ctrl) => ctrl.start(0));
});
btnTutDoneTitle.addEventListener('click', () => showTitleScreen());

// Top HUD buttons
btnReset.addEventListener('click', () => {
  if (screen === 'title' || screen === 'countdown') return;
  if (screen === 'tutorial') {
    tutorialInstance?.replayCurrentStep();
    return;
  }
  if (screen === 'cleared') {
    startStageWithCountdown(activeStage);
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

btnHint.addEventListener('click', requestHint);

btnZoomOut.addEventListener('click', () => {
  stageScene.zoomBy(2.2);
});

function syncFeedbackToggles(): void {
  const t = getStrings(lang);
  const soundOn = !sfx.isMuted();
  const hapticsOn = haptics.isEnabled();

  for (const group of document.querySelectorAll('.feedback-toggle-row')) {
    group.setAttribute('aria-label', t.feedbackSettingsGroup);
  }
  for (const btn of [btnGateSound, btnTitleSound, btnSettingsSound]) {
    btn.setAttribute('aria-checked', String(soundOn));
    btn.classList.toggle('is-off', !soundOn);
    const icon = btn.querySelector('.feedback-toggle-icon');
    const label = btn.querySelector('.feedback-toggle-label');
    if (icon) icon.textContent = soundOn ? '🔊' : '🔇';
    if (label) label.textContent = t.soundToggleLabel;
  }

  for (const btn of [btnGateHaptics, btnTitleHaptics, btnSettingsHaptics]) {
    btn.setAttribute('aria-checked', String(hapticsOn));
    btn.classList.toggle('is-off', !hapticsOn);
    const label = btn.querySelector('.feedback-toggle-label');
    if (label) label.textContent = t.hapticsToggleLabel;
  }
}

function openSettingsModal(): void {
  syncFeedbackToggles();
  settingsOverlayEl.classList.remove('hidden');
  backGuard.arm();
  btnSettingsClose.focus();
}

function closeSettingsModal(): void {
  if (!isSettingsOpen()) return;
  settingsOverlayEl.classList.add('hidden');
  if (!isUnderlyingBackGuarded()) backGuard.disarm();
  btnSettings.focus();
}

function toggleSound(): void {
  const muted = sfx.toggleMute();
  saveFeedbackPreferences({ soundEnabled: !muted, hapticsEnabled: haptics.isEnabled() });
  syncFeedbackToggles();
  if (!muted) sfx.playUiClick();
}

function toggleHaptics(): void {
  const next = !haptics.isEnabled();
  haptics.setEnabled(next);
  saveFeedbackPreferences({ soundEnabled: !sfx.isMuted(), hapticsEnabled: next });
  syncFeedbackToggles();
  sfx.playUiClick();
  // Intentional confirmation pulse when the user explicitly toggles haptics ON (mirrors toggleSound).
  if (next) haptics.playSnap();
}

btnSettings.addEventListener('click', openSettingsModal);
btnSettingsClose.addEventListener('click', closeSettingsModal);
settingsOverlayEl.addEventListener('click', (event) => {
  if (event.target === settingsOverlayEl) closeSettingsModal();
});

for (const btn of [btnGateSound, btnTitleSound, btnSettingsSound]) {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSound();
  });
}

for (const btn of [btnGateHaptics, btnTitleHaptics, btnSettingsHaptics]) {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleHaptics();
  });
}

btnHome.addEventListener('click', () => {
  if (screen === 'playing') {
    openConfirmModal('home');
    return;
  }
  showTitleScreen();
});

function closeShareModal(): void {
  if (!isShareOpen()) return;
  shareOverlayEl.classList.add('hidden');
  resultOverlayEl.removeAttribute('aria-hidden');
  btnResultPeek.classList.remove('hidden');
  backGuard.disarm();
  btnResultShare.focus();
}

btnResultShare.addEventListener('click', () => {
  shareOverlayEl.classList.remove('hidden');
  btnResultPeek.classList.add('hidden');
  btnShareClose.focus();
  resultOverlayEl.setAttribute('aria-hidden', 'true');
  backGuard.arm();
});
btnShareClose.addEventListener('click', closeShareModal);
shareOverlayEl.addEventListener('click', (event) => {
  if (event.target === shareOverlayEl) closeShareModal();
});

btnShareImage.addEventListener('click', () => {
  void shareActions.shareWithScreenshot();
});
btnShareX.addEventListener('click', () => shareActions.openSnsShare('x'));
btnShareBsky.addEventListener('click', () => shareActions.openSnsShare('bluesky'));
btnShareThreads.addEventListener('click', () => shareActions.openSnsShare('threads'));
btnShareLine.addEventListener('click', () => shareActions.openSnsShare('line'));
btnShareCopy.addEventListener('click', () => {
  void shareActions.copyShareText();
});

// Result modal buttons
btnNextStage.addEventListener('click', () => {
  const curIdx = STAGES.findIndex((s) => s.id === activeStage.id);
  if (curIdx >= 0 && curIdx < STAGES.length - 1) {
    startStageWithCountdown(STAGES[curIdx + 1]);
  }
});

btnRetry.addEventListener('click', () => {
  startStageWithCountdown(activeStage);
});

function setResultPeek(active: boolean): void {
  btnResultPeek.classList.toggle('active', active);
  btnResultPeek.setAttribute('aria-pressed', String(active));
  btnResultPeek.querySelector('.result-eye-open')!.classList.toggle('hidden', active);
  btnResultPeek.querySelector('.result-eye-off')!.classList.toggle('hidden', !active);
  const t = getStrings(lang);
  const label = active ? t.peekShowResult : t.peekBoard;
  btnResultPeek.title = label;
  btnResultPeek.setAttribute('aria-label', label);
  resultPeekLabelEl.textContent = active ? t.peekReturnLabel : t.peekBoardLabel;
  resultOverlayEl.classList.toggle('hidden', active);
  hudTopEl.classList.toggle('hidden', active);
  zoomControlsEl.classList.toggle('hidden', !active);
  if (active) backGuard.arm();
  else backGuard.disarm();
}

btnResultPeek.addEventListener('click', () => setResultPeek(!isInspectingBoard()));

btnDailyUnlockPlay.addEventListener('click', () => {
  dailyUnlockOverlayEl.classList.add('hidden');
  const todayKey = getLocalDateKey();
  const availableEntries = filterAvailableDailyEntries(dailyEntries, todayKey);
  const entry = availableEntries.find((e) => e.dateKey === todayKey) ?? availableEntries[availableEntries.length - 1];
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
  if (isSettingsOpen()) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSettingsModal();
    } else if (e.key === 'Tab') {
      const buttons = Array.from(settingsOverlayEl.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || !settingsOverlayEl.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !settingsOverlayEl.contains(document.activeElement))) {
        e.preventDefault();
        first.focus();
      }
    }
    return;
  }
  if (!confirmResetOverlayEl.classList.contains('hidden') && e.key === 'Escape') {
    e.preventDefault();
    confirmResetOverlayEl.classList.add('hidden');
    return;
  }
  if (creditDialog.open) {
    if (e.key === 'Escape') {
      e.preventDefault();
      creditDialog.close();
    }
    return;
  }
  if (isShareOpen()) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeShareModal();
    } else if (e.key === 'Tab') {
      const buttons = Array.from(shareOverlayEl.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    return;
  }
  if (isInspectingBoard() && e.key === 'Escape') {
    e.preventDefault();
    setResultPeek(false);
    btnResultPeek.focus();
    return;
  }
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
    if (titlePeek.isActive()) {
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
      openStageSelect();
    }
    return;
  }
  if (screen === 'stage_select') {
    if (e.key === 'Escape') {
      e.preventDefault();
      if (pendingSharedGate) hideSharedLinkGate(false);
      else closeStageSelect();
    }
    return;
  }
  if (screen === 'tutorial') {
    if (e.key === 'ArrowRight') tutorialInstance?.nextStep();
    else if (e.key === 'ArrowLeft') tutorialInstance?.prevStep();
    else if (e.key === 'Escape') showTitleScreen();
    return;
  }
  if (e.key === 'Escape') {
    if (screen === 'playing') {
      game.resetStage();
    } else {
      startStageWithCountdown(activeStage);
    }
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
    if (!btn || btn.disabled || btn.dataset.feedbackToggle) return;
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
const forceGalleryMode = isDev && new URLSearchParams(window.location.search).has('gallery');
const initialSharedRandom =
  forceMegaMode || forceGalleryMode ? null : parseRandomHash(window.location.hash);
const initialSharedDaily =
  forceMegaMode || forceGalleryMode ? null : parseDailyHash(window.location.hash);

let galleryCollisionOverlay = false;

let launchMegaSandbox = (): void => {};

titlePeek.bindEvents();

window.addEventListener('keydown', (e) => {
  if (opening.isOpeningGateActive() && (e.key === 'Enter' || e.key === ' ')) {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, .feedback-toggle-row')) return;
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
if (import.meta.env.DEV && forceGalleryMode) {
  void Promise.all([
    import('./scene/partsGallery'),
    import('./ui/partsGalleryBar'),
  ]).then(([{ buildPartsGalleryStage }, { mountPartsGalleryBar }]) => {
    const mountGalleryFilter = (filter: GalleryFilter): void => {
      const stage = buildPartsGalleryStage(filter);
      screen = 'playing';
      syncTitlePullToRefreshState();
      hudTopEl.classList.add('hidden');
      titleOverlayEl.classList.add('hidden');
      statusBannerEl.classList.add('hidden');
      zoomControlsEl.classList.remove('hidden');
      mountStage(stage);
      game.setClearSuppressed(true);
      stageScene.setCameraLocked(false);
      stageScene.setInteractionLocked(false);
      if (filter === 'new') {
        game.placeAdapter('gal-ext-3p', 'g-3p', false);
        game.placeDevice('gal-side-plug', 'g-side', false);
        game.placeDevice('gal-l-plug', 'g-l', false);
        game.placeDevice('gal-l-usba', 'g-lu-a', false);
        game.placeDevice('gal-l-usbc', 'g-lu-c', false);
        stageScene.zoomBy(-0.6);
      } else {
        stageScene.setSandboxZoomRange(40);
        stageScene.zoomBy(3.8);
      }
      stageScene.setCollisionOverlayVisible(galleryCollisionOverlay);
      appRootEl?.classList.add('ready');
    };

    mountGalleryFilter('new');
    mountPartsGalleryBar({
      initialFilter: 'new',
      initialCollisionOverlay: galleryCollisionOverlay,
      onSelectFilter: mountGalleryFilter,
      onToggleCollisionOverlay: (visible) => {
        galleryCollisionOverlay = visible;
        stageScene.setCollisionOverlayVisible(visible);
      },
    });
  });
} else if (import.meta.env.DEV && forceMegaMode) {
  mountStage(STAGES[0]);
  setTitlePeek(true);
  void import('./ui/megaSandbox').then(({ MegaSandboxController }) => {
    const megaSandbox = new MegaSandboxController({
      getGame: () => game,
      getScene: () => stageScene,
      opening,
      canRerollOnSlider: () => screen === 'title' || screen === 'opening',
      tryResumeAudio: () => sfx.tryResume(),
    });
    megaSandbox.mountPanel();
    launchMegaSandbox = () => megaSandbox.launch();
    launchMegaSandbox();
  });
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
