import './style.css';
import { SoundEffects } from './audio/sfx';
import { evaluateClearAchievements, SPECIAL_ACHIEVEMENTS } from './core/achievements';
import { getActiveVariant, getAdapterPortWorldNormal } from './core/collision';
import { formatDifficultyStars, solutionRateToStars } from './core/difficulty';
import {
  alignOrientationToNormal,
  orientationFromYStep,
  rotateOrientationAroundNormal,
  type Orientation3D,
} from './core/orientation';
import { analyzeStageSolutions, type StageSolution } from './core/solver';
import { generateRandomStageFast } from './core/stageGenerator';
import {
  encodeDailyHash,
  filterAvailableDailyEntries,
  getLocalDateKey,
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
let openingTimers: number[] = [];
let openingRafId = 0;

function clearOpeningTimers(): void {
  for (const id of openingTimers) window.clearTimeout(id);
  openingTimers = [];
  if (openingRafId) {
    window.cancelAnimationFrame(openingRafId);
    openingRafId = 0;
  }
}

function finishOpeningToTitle(keepPluggedScene = false): void {
  clearOpeningTimers();
  game?.setClearSuppressed(false);
  if (keepPluggedScene) {
    screen = 'title';
    stageScene.setInteractionLocked(true);
    stageScene.setOpeningZoom(1.0);
    stageScene.setTitleOrbit(true);
    renderTitleScreen();
    if (sfx.isRunning()) {
      sfx.playClear();
    }
    titleOverlayEl.classList.add('opening-reveal');
    titleOverlayEl.classList.remove('hidden');
    return;
  }
  showTitleScreen();
}

type OpeningStep = { kind: 'place' | 'rotate'; run: () => void };

let openingStartZoom = 0.24;
let openingStartAzimuth = -0.68;
let openingStartedAtMs = 0;
let preparedOpeningSetup: { stage: StageDefinition; steps: OpeningStep[] } | null = null;
let pendingLandingAction: (() => void) | null = null;
const openingGateOverlayEl = document.getElementById('opening-gate-overlay') as HTMLButtonElement | null;
const openingGateMetaEl = document.getElementById('opening-gate-meta');
const openingGateDifficultyEl = document.getElementById('opening-gate-difficulty');
const openingGateCtaEl = document.getElementById('opening-gate-cta');
const openingGateSoundEl = document.getElementById('opening-gate-sound');

function orientationsEqual(a: Orientation3D, b: Orientation3D): boolean {
  for (let i = 0; i < 9; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function countClockwiseRotations(
  startOri: Orientation3D,
  normal: { x: number; y: number; z: number },
  targetOri: Orientation3D
): number {
  let cur = startOri;
  for (let k = 0; k < 4; k++) {
    if (orientationsEqual(cur, targetOri)) return k;
    cur = rotateOrientationAroundNormal(cur, normal, -1);
  }
  return 0;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildOpeningStepsFromSolution(stage: StageDefinition, solution: StageSolution): OpeningStep[] {
  const socketById = new Map(stage.strip.sockets.map((s) => [s.id, s]));
  const adapterById = new Map(stage.adapters.map((a) => [a.id, a]));
  const deviceById = new Map(stage.devices.map((d) => [d.id, d]));

  const adOrientations = new Map<string, Orientation3D>();
  for (const ad of stage.adapters) {
    adOrientations.set(ad.id, orientationFromYStep(ad.initialRotation ?? 0));
  }

  type AdapterPlan = {
    depth: number;
    adapterId: string;
    socketId: string;
    parentAdapterId: string | null;
    parentPortId: string | null;
    targetOrientation: Orientation3D;
  };
  const adapterPlans = new Map<string, AdapterPlan>();

  for (const entry of solution.entries) {
    if (entry.adapterChain && entry.adapterChain.length > 0) {
      entry.adapterChain.forEach((link, idx) => {
        if (adapterPlans.has(link.adapterId)) return;
        const prev = idx > 0 ? entry.adapterChain![idx - 1] : null;
        adapterPlans.set(link.adapterId, {
          depth: idx,
          adapterId: link.adapterId,
          socketId: entry.socketId,
          parentAdapterId: prev ? prev.adapterId : null,
          parentPortId: prev ? prev.portId : null,
          targetOrientation: link.orientation,
        });
      });
    } else if (entry.adapterId && entry.adapterOrientation) {
      if (!adapterPlans.has(entry.adapterId)) {
        adapterPlans.set(entry.adapterId, {
          depth: 0,
          adapterId: entry.adapterId,
          socketId: entry.socketId,
          parentAdapterId: null,
          parentPortId: null,
          targetOrientation: entry.adapterOrientation,
        });
      }
    }
  }

  const steps: OpeningStep[] = [];
  const plansByDepth = new Map<number, AdapterPlan[]>();
  for (const plan of adapterPlans.values()) {
    const list = plansByDepth.get(plan.depth) ?? [];
    list.push(plan);
    plansByDepth.set(plan.depth, list);
  }
  const depths = [...plansByDepth.keys()].sort((a, b) => a - b);

  for (const depth of depths) {
    const levelPlans = shuffleInPlace(plansByDepth.get(depth)!);
    for (const plan of levelPlans) {
      const adId = plan.adapterId;
      let normal = { x: 0, y: 1, z: 0 };

      if (plan.parentAdapterId && plan.parentPortId) {
        const parentId = plan.parentAdapterId;
        const parentPortId = plan.parentPortId;
        const parentDef = adapterById.get(parentId);
        const parentPort = parentDef?.ports.find((p) => p.id === parentPortId);
        const parentOri = adOrientations.get(parentId);
        if (parentPort && parentOri) {
          normal = getAdapterPortWorldNormal(parentPort, parentOri);
        }
        steps.push({
          kind: 'place',
          run: () => game.placeAdapterOnAdapter(adId, parentId, parentPortId, false),
        });
      } else {
        const sock = socketById.get(plan.socketId);
        if (sock?.normal) normal = sock.normal;
        const socketId = plan.socketId;
        steps.push({
          kind: 'place',
          run: () => game.placeAdapter(adId, socketId, false),
        });
      }

      const startOri = alignOrientationToNormal(adOrientations.get(adId) ?? orientationFromYStep(0), normal);
      const rotCount = countClockwiseRotations(startOri, normal, plan.targetOrientation);
      for (let r = 0; r < rotCount; r++) {
        steps.push({
          kind: 'rotate',
          run: () => game.rotateAdapter(adId, false),
        });
      }
      adOrientations.set(adId, plan.targetOrientation);
    }
  }

  const shuffledEntries = shuffleInPlace([...solution.entries]);
  for (const entry of shuffledEntries) {
    const dev = deviceById.get(entry.deviceId);
    const variant = dev ? getActiveVariant(dev, dev.defaultMode) : null;
    const initialDevOri = orientationFromYStep(
      variant?.initialRotation ?? variant?.allowedRotations[0] ?? 0
    );
    let normal = { x: 0, y: 1, z: 0 };

    if (entry.adapterChain && entry.adapterChain.length > 0) {
      const leaf = entry.adapterChain[entry.adapterChain.length - 1];
      const hostDef = adapterById.get(leaf.adapterId);
      const hostPort = hostDef?.ports.find((p) => p.id === leaf.portId);
      const hostOri = adOrientations.get(leaf.adapterId);
      if (hostPort && hostOri) {
        normal = getAdapterPortWorldNormal(hostPort, hostOri);
      }
      steps.push({
        kind: 'place',
        run: () => game.placeDeviceOnAdapter(entry.deviceId, leaf.adapterId, leaf.portId, false),
      });
    } else if (entry.adapterId && entry.portId) {
      const hostDef = adapterById.get(entry.adapterId);
      const hostPort = hostDef?.ports.find((p) => p.id === entry.portId);
      const hostOri = adOrientations.get(entry.adapterId);
      if (hostPort && hostOri) {
        normal = getAdapterPortWorldNormal(hostPort, hostOri);
      }
      steps.push({
        kind: 'place',
        run: () => game.placeDeviceOnAdapter(entry.deviceId, entry.adapterId!, entry.portId!, false),
      });
    } else {
      const sock = socketById.get(entry.socketId);
      if (sock?.normal) normal = sock.normal;
      steps.push({
        kind: 'place',
        run: () => game.placeDevice(entry.deviceId, entry.socketId, false),
      });
    }

    const startOri = alignOrientationToNormal(initialDevOri, normal);
    const rotCount = countClockwiseRotations(startOri, normal, entry.orientation);
    for (let r = 0; r < rotCount; r++) {
      steps.push({
        kind: 'rotate',
        run: () => game.rotateDevice(entry.deviceId, false),
      });
    }
  }

  return steps;
}

function cloneStageWithoutInitialHosts(stage: StageDefinition): StageDefinition {
  return {
    ...stage,
    id: `opening-${stage.id}`,
    adapters: stage.adapters.map((ad) => ({
      ...ad,
      ports: ad.ports.map((p) => ({
        ...p,
        initialDeviceId: undefined,
        initialAdapterId: undefined,
      })),
    })),
  };
}

function buildFallbackOpeningPreset(): { stage: StageDefinition; steps: OpeningStep[] } {
  const candidates = [STAGES[0], STAGES[1], STAGES[3]].filter((s): s is StageDefinition => Boolean(s));
  const rawStage = candidates[Math.floor(Math.random() * candidates.length)] ?? STAGES[0];
  const stage = cloneStageWithoutInitialHosts(rawStage);
  try {
    const analysis = analyzeStageSolutions(stage, {
      sampleCount: 1,
      maxSolutionsToStore: 1,
      collectUniqueSets: false,
      stopAfterSolutions: 1,
    });
    const sol = analysis.solutions[0] ?? analysis.sampleUniqueSolutions[0];
    if (sol) {
      const steps = buildOpeningStepsFromSolution(stage, sol);
      if (steps.length > 0) {
        return { stage, steps };
      }
    }
  } catch (err) {
    console.warn('Fallback opening solver failed:', err);
  }
  return { stage, steps: [] };
}

function generateOpeningSetup(): { stage: StageDefinition; steps: OpeningStep[] } {
  try {
    const seed = `opening-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    const generated = generateRandomStageFast(seed);
    const stage = cloneStageWithoutInitialHosts(generated.stage);
    const analysis = analyzeStageSolutions(stage, {
      sampleCount: 1,
      maxSolutionsToStore: 1,
      collectUniqueSets: false,
      stopAfterSolutions: 1,
    });
    const sol = analysis.solutions[0] ?? analysis.sampleUniqueSolutions[0];
    if (sol) {
      const steps = buildOpeningStepsFromSolution(stage, sol);
      if (steps.length > 0) {
        return { stage, steps };
      }
    }
  } catch (err) {
    console.warn('Opening random stage generation failed, falling back to preset:', err);
  }
  return buildFallbackOpeningPreset();
}

function showOpeningGate(): void {
  clearOpeningTimers();
  screen = 'opening_gate';
  hudTopEl.classList.add('hidden');
  zoomControlsEl.classList.add('hidden');
  statusBannerEl.classList.add('hidden');
  titleOverlayEl.classList.add('hidden');

  preparedOpeningSetup = generateOpeningSetup();
  pendingLandingAction = null;
  mountStage(preparedOpeningSetup.stage);
  game.restartFresh();
  stageScene.setInteractionLocked(true);
  stageScene.setTitleOrbit(false);
  stageScene.resetCamera();
  openingStartZoom = 0.22 + Math.random() * 0.05;
  openingStartAzimuth = (Math.random() < 0.5 ? -1 : 1) * (0.58 + Math.random() * 0.22);
  stageScene.setOpeningZoom(openingStartZoom, true, openingStartAzimuth);

  openingGateMetaEl?.classList.add('hidden');
  openingGateDifficultyEl?.classList.add('hidden');
  if (openingGateCtaEl) {
    openingGateCtaEl.textContent = lang === 'ja' ? 'タップしてスタート' : 'Tap to Start';
  }
  if (openingGateSoundEl) {
    openingGateSoundEl.textContent = lang === 'ja' ? '🔊 音が鳴ります' : '🔊 Sound On';
  }
  openingGateOverlayEl?.classList.remove('hidden');
}

function showStageLandingGate(
  stage: StageDefinition,
  metaLabel: string,
  onStart: () => void
): void {
  clearOpeningTimers();
  screen = 'opening_gate';
  hudTopEl.classList.add('hidden');
  zoomControlsEl.classList.add('hidden');
  statusBannerEl.classList.add('hidden');
  titleOverlayEl.classList.add('hidden');

  preparedOpeningSetup = null;
  pendingLandingAction = onStart;
  mountStage(stage);
  game.restartFresh();
  stageScene.setInteractionLocked(true);
  stageScene.setTitleOrbit(true);
  stageScene.setOpeningZoom(1.0, true, 0);

  if (openingGateMetaEl) {
    openingGateMetaEl.textContent = metaLabel;
    openingGateMetaEl.classList.remove('hidden');
  }
  const diffLabel = lang === 'ja' ? stage.difficultyLabelJa : stage.difficultyLabelEn;
  if (openingGateDifficultyEl) {
    if (diffLabel) {
      openingGateDifficultyEl.textContent = diffLabel;
      openingGateDifficultyEl.classList.remove('hidden');
    } else {
      openingGateDifficultyEl.classList.add('hidden');
    }
  }
  if (openingGateCtaEl) {
    openingGateCtaEl.textContent = lang === 'ja' ? 'タップしてスタート' : 'Tap to Start';
  }
  if (openingGateSoundEl) {
    openingGateSoundEl.textContent = lang === 'ja' ? '🔊 音が鳴ります' : '🔊 Sound On';
  }
  openingGateOverlayEl?.classList.remove('hidden');
  appRootEl?.classList.add('ready');
}

function playOpeningAnimation(precomputed?: { stage: StageDefinition; steps: OpeningStep[] }): void {
  clearOpeningTimers();
  openingGateOverlayEl?.classList.add('hidden');
  screen = 'opening';
  hudTopEl.classList.add('hidden');
  zoomControlsEl.classList.add('hidden');
  statusBannerEl.classList.add('hidden');
  titleOverlayEl.classList.add('hidden');

  const chosen = precomputed ?? generateOpeningSetup();
  preparedOpeningSetup = null;
  if (!precomputed) {
    mountStage(chosen.stage);
    game.restartFresh();
    stageScene.setInteractionLocked(true);
    stageScene.setTitleOrbit(false);
    stageScene.resetCamera();
    openingStartZoom = 0.22 + Math.random() * 0.05;
    openingStartAzimuth = (Math.random() < 0.5 ? -1 : 1) * (0.58 + Math.random() * 0.22);
    stageScene.setOpeningZoom(openingStartZoom, true, openingStartAzimuth);
  }

  const initialPauseMs = 180;
  const stepIntervalMs = 55;
  const holdMs = 320;
  // Unlock/resume AudioContext synchronously from the start gesture so SFX always play on time.
  sfx.tryResume();
  // Suppress auto-clear during demo replay so all planned rotation steps execute
  game.setClearSuppressed(true);
  const totalSteps = chosen.steps.length;
  const startTime = performance.now();
  openingStartedAtMs = startTime;
  let nextStepIdx = 0;
  let holdStartTime: number | null = totalSteps === 0 ? startTime + initialPauseMs : null;

  // Frame-locked rAF loop so each bubble-pop sound triggers on the exact same frame as the 3D snap
  // and every step finishes before transitioning to the title screen (even on low-FPS devices or tab resume).
  const tickOpening = (now: number): void => {
    if (screen !== 'opening') return;
    const elapsed = now - startTime;

    if (elapsed >= initialPauseMs && nextStepIdx < totalSteps) {
      const targetIdx = Math.min(
        totalSteps - 1,
        Math.floor((elapsed - initialPauseMs) / stepIntervalMs)
      );
      if (targetIdx >= nextStepIdx) {
        const step = chosen.steps[nextStepIdx];
        step.run();
        if (sfx.isRunning()) {
          if (step.kind === 'place') {
            sfx.playOpeningPop(nextStepIdx);
          } else {
            sfx.playUiClick();
          }
        }
        nextStepIdx += 1;
        if (nextStepIdx >= totalSteps) {
          holdStartTime = now;
        }
      }
      const p = Math.min(1, nextStepIdx / Math.max(1, totalSteps));
      const eased = 1 - Math.pow(1 - p, 2);
      stageScene.setOpeningZoom(
        openingStartZoom + (1.0 - openingStartZoom) * eased,
        false,
        openingStartAzimuth * (1 - eased)
      );
    } else if (nextStepIdx >= totalSteps) {
      stageScene.setOpeningZoom(1.0, false, 0);
    }

    if (holdStartTime !== null && now - holdStartTime >= holdMs) {
      finishOpeningToTitle(true);
      return;
    }
    openingRafId = window.requestAnimationFrame(tickOpening);
  };
  openingRafId = window.requestAnimationFrame(tickOpening);
}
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
      showStageLandingGate(stage, `🎲 #${seed}`, () => {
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
  if (!isDev && dateKey > getLocalDateKey()) return;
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
      showStageLandingGate(dailyStage, `📅 ${dateKey}`, () => {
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
  btnDailyPrev.disabled = safeIndex <= 0;
  btnDailyNext.disabled = safeIndex >= dailyEntries.length - 1;

  if (rec.cleared && rec.bestTimeMs !== null) {
    const rankStr = rec.bestRank ?? '-';
    const timeStr = formatTimeMs(rec.bestTimeMs);
    dailyPlayMetaEl.textContent = isJa
      ? `✅ ${entry.dateKey} · ランク ${rankStr} · ${timeStr}`
      : `✅ ${entry.dateKey} · Rank ${rankStr} · ${timeStr}`;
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
  clearOpeningTimers();
  openingGateOverlayEl?.classList.add('hidden');
  pendingLandingAction = null;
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
    finishOpeningToTitle(false);
    return;
  }
  if (screen === 'title') {
    const target = e.target as HTMLElement | null;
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
const appRootEl = document.getElementById('app');
const syncViewportAfterLoad = (): void => {
  window.dispatchEvent(new Event('resize'));
  if (stageScene) {
    stageScene.resize();
    if (screen === 'opening_gate' && !pendingLandingAction) {
      stageScene.setOpeningZoom(openingStartZoom, true, openingStartAzimuth);
    } else if (screen !== 'opening') {
      stageScene.resetCamera();
    }
  }
  appRootEl?.classList.add('ready');
};

const initialSharedRandom = parseRandomHash(window.location.hash);
const initialSharedDaily = parseDailyHash(window.location.hash);

const startFromOpeningGate = (): void => {
  if (screen !== 'opening_gate') return;
  sfx.tryResume();
  if (pendingLandingAction) {
    const action = pendingLandingAction;
    pendingLandingAction = null;
    openingGateOverlayEl?.classList.add('hidden');
    stageScene.setTitleOrbit(false);
    action();
    return;
  }
  playOpeningAnimation(preparedOpeningSetup ?? undefined);
};

openingGateOverlayEl?.addEventListener('click', (e) => {
  e.stopPropagation();
  startFromOpeningGate();
});

window.addEventListener('keydown', (e) => {
  if (screen === 'opening_gate' && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    startFromOpeningGate();
  }
});

window.addEventListener('pointerdown', () => {
  if (screen === 'opening' && performance.now() - openingStartedAtMs > 180) {
    finishOpeningToTitle(false);
  }
}, { capture: true });

const forcePreviewGate = isDev && new URLSearchParams(window.location.search).has('preview-gate');
const prefersReducedMotion =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const isSharedDailyBoot = Boolean(
  initialSharedDaily && (isDev || initialSharedDaily <= getLocalDateKey())
);
if (initialSharedRandom || isSharedDailyBoot) {
  // Keep URL hash intact and avoid mounting/flashing STAGES[0] while the shared stage loads
  hudTopEl.classList.add('hidden');
  zoomControlsEl.classList.add('hidden');
  statusBannerEl.classList.add('hidden');
  titleOverlayEl.classList.add('hidden');
} else if (prefersReducedMotion) {
  mountStage(STAGES[0]);
  showTitleScreen();
} else {
  showOpeningGate();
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
} else if (initialSharedDaily && (isDev || initialSharedDaily <= getLocalDateKey())) {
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
