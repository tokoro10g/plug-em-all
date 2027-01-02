import type { Haptics } from '../audio/haptics';
import type { SoundEffects } from '../audio/sfx';
import { getActiveVariant, getAdapterPortWorldNormal, getInitialRotation } from '../core/collision';
import type { GameStateManager } from '../core/gameState';
import { getStrings, type Language } from '../core/i18n';
import {
  alignOrientationToNormal,
  orientationFromYStep,
  rotateOrientationAroundNormal,
  type Orientation3D,
} from '../core/orientation';
import type { StageSolution } from '../core/solver';
import { STAGES } from '../core/stages';
import type { StageDefinition } from '../core/types';
import type { StageScene } from './StageScene';

export interface OpeningStep {
  kind: 'place' | 'rotate';
  run: () => void;
}

export interface OpeningSetup {
  stage: StageDefinition;
  steps: OpeningStep[];
}

export interface OpeningControllerDeps {
  getGame: () => GameStateManager;
  getScene: () => StageScene;
  getLang: () => Language;
  getScreen: () => string;
  setScreen: (next: 'opening_gate' | 'opening' | 'title') => void;
  mountStage: (stage: StageDefinition) => void;
  sfx: SoundEffects;
  haptics?: Haptics;
  hudTopEl: HTMLElement;
  zoomControlsEl: HTMLElement;
  statusBannerEl: HTMLElement;
  titleOverlayEl: HTMLElement;
  appRootEl: HTMLElement | null;
  renderTitleScreen: () => void;
  showTitleScreen: () => void;
  onEnterTitleReveal: (stayInPeek?: boolean) => void;
  requestOpeningSetup?: () => Promise<OpeningSetup | null>;
}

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

export class OpeningController {
  private readonly deps: OpeningControllerDeps;
  private readonly gateOverlayEl: HTMLElement | null;
  private readonly gateStartBtn: HTMLButtonElement | null;
  private readonly gateMetaEl: HTMLElement | null;
  private readonly gateDifficultyEl: HTMLElement | null;
  private readonly gateCtaEl: HTMLElement | null;
  private readonly viewportEl: HTMLElement | null;

  private timers: number[] = [];
  private rafId = 0;
  private startZoom = 0.24;
  private startAzimuth = -0.68;
  private lastEndZoom = 1.0;
  private lastEndTarget: { x: number; y: number; z: number } | undefined = undefined;
  private startedAtMs = 0;
  private preparedSetup: OpeningSetup | null = null;
  private openingPrefetchPromise: Promise<OpeningSetup | null> | null = null;
  private openingGenerationToken = 0;
  private pendingLandingAction: (() => void) | null = null;
  private activeStayInPeek = false;

  constructor(deps: OpeningControllerDeps) {
    this.deps = deps;
    this.gateOverlayEl = document.getElementById('opening-gate-overlay');
    this.gateStartBtn = document.getElementById('opening-gate-start') as HTMLButtonElement | null;
    this.gateMetaEl = document.getElementById('opening-gate-meta');
    this.gateDifficultyEl = document.getElementById('opening-gate-difficulty');
    this.gateCtaEl = document.getElementById('opening-gate-cta');
    this.viewportEl = document.getElementById('viewport');

    this.gateStartBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.startFromGate();
    });

    this.gateOverlayEl?.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.feedback-toggle-row')) return;
      e.stopPropagation();
      this.startFromGate();
    });
  }

  public clear(): void {
    this.openingGenerationToken++;
    for (const id of this.timers) window.clearTimeout(id);
    this.timers = [];
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  public hideGate(): void {
    this.gateOverlayEl?.classList.add('hidden');
    this.pendingLandingAction = null;
  }

  public isOpeningGateActive(): boolean {
    return this.deps.getScreen() === 'opening_gate';
  }

  public isPeekRerollActive(): boolean {
    return this.activeStayInPeek;
  }

  public canSkipOnPointerDown(now = performance.now()): boolean {
    return (
      !this.activeStayInPeek &&
      this.deps.getScreen() === 'opening' &&
      now - this.startedAtMs > 180
    );
  }

  public syncViewportCamera(): void {
    const screen = this.deps.getScreen();
    const scene = this.deps.getScene();
    if (!scene) return;
    scene.resize();
    if (screen === 'opening_gate' && !this.pendingLandingAction) {
      scene.setOpeningZoom(this.startZoom, true, this.startAzimuth);
    } else if (screen !== 'opening' && this.lastEndZoom <= 1.01) {
      scene.resetCamera();
    }
  }

  public reapplyTitleFraming(): void {
    const scene = this.deps.getScene();
    if (!scene || (this.lastEndZoom <= 1.01 && !this.lastEndTarget)) return;
    scene.setOpeningZoom(this.lastEndZoom, false, 0, this.lastEndTarget);
  }

  public finishToTitle(
    keepPluggedScene = false,
    stayInPeek = false,
    endZoom = this.lastEndZoom,
    endTarget = this.lastEndTarget
  ): void {
    this.clear();
    this.activeStayInPeek = false;
    const game = this.deps.getGame();
    game?.setClearSuppressed(false);
    if (keepPluggedScene) {
      const scene = this.deps.getScene();
      this.deps.setScreen('title');
      scene.setInteractionLocked(true);
      scene.setTitleOrbit(!stayInPeek);
      scene.setOpeningZoom(endZoom, false, 0, endTarget);
      scene.setCameraLocked(false);
      this.deps.renderTitleScreen();
      if (!stayInPeek) {
        if (this.deps.sfx.isRunning()) {
          this.deps.sfx.playClear();
        }
        this.deps.haptics?.playClear();
      }
      if (!stayInPeek) {
        this.deps.titleOverlayEl.classList.add('opening-reveal');
        this.deps.titleOverlayEl.classList.remove('hidden');
      }
      this.deps.onEnterTitleReveal(stayInPeek);
      return;
    }
    this.deps.showTitleScreen();
  }

  public startFromGate(): void {
    if (this.deps.getScreen() !== 'opening_gate') return;
    this.deps.sfx.tryResume();
    if (this.pendingLandingAction) {
      const action = this.pendingLandingAction;
      this.pendingLandingAction = null;
      this.gateOverlayEl?.classList.add('hidden');
      this.deps.getScene().setTitleOrbit(false);
      action();
      return;
    }
    this.playOpeningAnimation(this.preparedSetup ?? undefined);
  }

  public showOpeningGate(): void {
    this.clear();
    this.lastEndZoom = 1.0;
    this.deps.setScreen('opening_gate');
    this.deps.hudTopEl.classList.add('hidden');
    this.deps.zoomControlsEl.classList.add('hidden');
    this.deps.statusBannerEl.classList.add('hidden');
    this.deps.titleOverlayEl.classList.add('hidden');

    this.preparedSetup = null;
    this.pendingLandingAction = null;
    this.viewportEl?.classList.remove('fade-in');
    this.startZoom = 0.22 + Math.random() * 0.05;
    this.startAzimuth = (Math.random() < 0.5 ? -1 : 1) * (0.58 + Math.random() * 0.22);
    this.prefetchOpeningSetup();

    this.gateMetaEl?.classList.add('hidden');
    this.gateDifficultyEl?.classList.add('hidden');
    const t = getStrings(this.deps.getLang());
    if (this.gateCtaEl) {
      this.gateCtaEl.textContent = t.gateTapToStart;
    }
    this.gateOverlayEl?.classList.remove('hidden');
  }

  public showStageLandingGate(
    stage: StageDefinition,
    metaLabel: string,
    onStart: () => void
  ): void {
    this.clear();
    this.lastEndZoom = 1.0;
    this.deps.setScreen('opening_gate');
    this.deps.hudTopEl.classList.add('hidden');
    this.deps.zoomControlsEl.classList.add('hidden');
    this.deps.statusBannerEl.classList.add('hidden');
    this.deps.titleOverlayEl.classList.add('hidden');

    this.preparedSetup = null;
    this.pendingLandingAction = onStart;
    this.deps.mountStage(stage);
    this.deps.getGame().restartFresh();
    const scene = this.deps.getScene();
    scene.setInteractionLocked(true);
    scene.setTitleOrbit(true);
    scene.setOpeningZoom(1.0, true, 0);

    if (this.gateMetaEl) {
      this.gateMetaEl.textContent = metaLabel;
      this.gateMetaEl.classList.remove('hidden');
    }
    const lang = this.deps.getLang();
    const t = getStrings(lang);
    const diffLabel = lang === 'ja' ? stage.difficultyLabelJa : stage.difficultyLabelEn;
    if (this.gateDifficultyEl) {
      if (diffLabel) {
        this.gateDifficultyEl.textContent = diffLabel;
        this.gateDifficultyEl.classList.remove('hidden');
      } else {
        this.gateDifficultyEl.classList.add('hidden');
      }
    }
    if (this.gateCtaEl) {
      this.gateCtaEl.textContent = t.gateTapToStart;
    }
    this.gateOverlayEl?.classList.remove('hidden');
    this.deps.appRootEl?.classList.add('ready');
  }

  public playOpeningAnimation(
    precomputed?: OpeningSetup,
    options?: {
      stayInPeek?: boolean;
      stepIntervalMs?: number;
      stepsPerTick?: number;
      endZoom?: number;
      endTarget?: { x: number; y: number; z: number };
      onMounted?: (scene: StageScene) => void;
    }
  ): void {
    const stayInPeek = Boolean(options?.stayInPeek);
    const stepsPerTick = Math.max(1, options?.stepsPerTick ?? 1);
    const endZoom = options?.endZoom ?? 1.0;
    const endTarget = options?.endTarget;
    this.lastEndZoom = endZoom;
    this.lastEndTarget = endTarget;
    this.clear();
    this.activeStayInPeek = stayInPeek;
    this.gateOverlayEl?.classList.add('hidden');
    this.deps.setScreen('opening');
    this.deps.hudTopEl.classList.add('hidden');
    this.deps.zoomControlsEl.classList.add('hidden');
    this.deps.statusBannerEl.classList.add('hidden');
    this.deps.titleOverlayEl.classList.add('hidden');

    const precomputedSetup = precomputed ?? (this.preparedSetup?.steps.length ? this.preparedSetup : undefined);
    this.preparedSetup = null;
    const token = this.openingGenerationToken;
    if (!precomputedSetup) {
      const pending = this.openingPrefetchPromise ?? this.deps.requestOpeningSetup?.() ?? null;
      this.openingPrefetchPromise = null;
      if (pending) {
        void pending.then((asyncSetup) => {
          if (token !== this.openingGenerationToken) return;
          const resolved = asyncSetup ?? this.buildFallbackOpeningPreset();
          this.playOpeningAnimation(resolved, options);
        });
        return;
      }
    }
    const chosen = precomputedSetup ?? this.buildFallbackOpeningPreset();
    if (!precomputedSetup || stayInPeek) {
      this.deps.mountStage(chosen.stage);
      this.deps.getGame().restartFresh();
      const scene = this.deps.getScene();
      options?.onMounted?.(scene);
      scene.setInteractionLocked(true);
      scene.setTitleOrbit(false);
      scene.resetCamera();
      this.startZoom = 0.22 + Math.random() * 0.05;
      this.startAzimuth = (Math.random() < 0.5 ? -1 : 1) * (0.58 + Math.random() * 0.22);
      scene.setOpeningZoom(this.startZoom, true, this.startAzimuth);
    } else {
      options?.onMounted?.(this.deps.getScene());
    }

    const initialPauseMs = 180;
    const stepIntervalMs = options?.stepIntervalMs ?? 55;
    const holdMs = 320;
    // Unlock/resume AudioContext synchronously from the start gesture so SFX always play on time.
    this.deps.sfx.tryResume();
    // Suppress auto-clear during demo replay so all planned rotation steps execute
    this.deps.getGame().setClearSuppressed(true);
    const totalSteps = chosen.steps.length;
    const startTime = performance.now();
    this.startedAtMs = startTime;
    let nextStepIdx = 0;
    let holdStartTime: number | null = totalSteps === 0 ? startTime + initialPauseMs : null;

    // Frame-locked rAF loop so each bubble-pop sound triggers on the exact same frame as the 3D snap
    // and every step finishes before transitioning to the title screen (even on low-FPS devices or tab resume).
    const tickOpening = (now: number): void => {
      if (this.deps.getScreen() !== 'opening') return;
      const elapsed = now - startTime;
      const scene = this.deps.getScene();

      if (elapsed >= initialPauseMs && nextStepIdx < totalSteps) {
        const targetIdx = Math.min(
          totalSteps - 1,
          Math.floor((elapsed - initialPauseMs) / stepIntervalMs) * stepsPerTick
        );
        if (targetIdx >= nextStepIdx) {
          let playedPop = false;
          let playedClick = false;
          for (let batch = 0; batch < stepsPerTick && nextStepIdx < totalSteps; batch++) {
            const step = chosen.steps[nextStepIdx];
            step.run();
            if (step.kind === 'place') playedPop = true;
            else playedClick = true;
            nextStepIdx += 1;
          }
          if (playedPop) {
            if (this.deps.sfx.isRunning()) {
              this.deps.sfx.playOpeningPop(nextStepIdx);
            }
            this.deps.haptics?.playSnap(nextStepIdx);
          } else if (playedClick && this.deps.sfx.isRunning()) {
            this.deps.sfx.playUiClick();
          }
          if (nextStepIdx >= totalSteps) {
            holdStartTime = now;
          }
        }
        const p = Math.min(1, nextStepIdx / Math.max(1, totalSteps));
        const eased = 1 - Math.pow(1 - p, 2);
        scene.setOpeningZoom(
          this.startZoom + (endZoom - this.startZoom) * eased,
          false,
          this.startAzimuth * (1 - eased),
          endTarget
        );
      } else if (nextStepIdx >= totalSteps) {
        scene.setOpeningZoom(endZoom, false, 0, endTarget);
      }

      if (holdStartTime !== null && now - holdStartTime >= holdMs) {
        this.finishToTitle(true, stayInPeek, endZoom, endTarget);
        return;
      }
      this.rafId = window.requestAnimationFrame(tickOpening);
    };
    this.rafId = window.requestAnimationFrame(tickOpening);
  }

  private buildOpeningStepsFromSolution(
    stage: StageDefinition,
    solution: StageSolution
  ): OpeningStep[] {
    const getGame = this.deps.getGame;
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
            run: () => getGame().placeAdapterOnAdapter(adId, parentId, parentPortId, false),
          });
        } else {
          const sock = socketById.get(plan.socketId);
          if (sock?.normal) normal = sock.normal;
          const socketId = plan.socketId;
          steps.push({
            kind: 'place',
            run: () => getGame().placeAdapter(adId, socketId, false),
          });
        }

        const startOri = alignOrientationToNormal(
          adOrientations.get(adId) ?? orientationFromYStep(0),
          normal
        );
        const rotCount = countClockwiseRotations(startOri, normal, plan.targetOrientation);
        for (let r = 0; r < rotCount; r++) {
          steps.push({
            kind: 'rotate',
            run: () => getGame().rotateAdapter(adId, false),
          });
        }
        adOrientations.set(adId, plan.targetOrientation);
      }
    }

    const shuffledEntries = shuffleInPlace([...solution.entries]);
    for (const entry of shuffledEntries) {
      const dev = deviceById.get(entry.deviceId);
      const variant = dev ? getActiveVariant(dev, dev.defaultMode) : null;
      const initialDevOri = orientationFromYStep(variant ? getInitialRotation(variant) : 0);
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
          run: () =>
            getGame().placeDeviceOnAdapter(entry.deviceId, leaf.adapterId, leaf.portId, false),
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
          run: () =>
            getGame().placeDeviceOnAdapter(entry.deviceId, entry.adapterId!, entry.portId!, false),
        });
      } else {
        const sock = socketById.get(entry.socketId);
        if (sock?.normal) normal = sock.normal;
        steps.push({
          kind: 'place',
          run: () => getGame().placeDevice(entry.deviceId, entry.socketId, false),
        });
      }

      const startOri = alignOrientationToNormal(initialDevOri, normal);
      const rotCount = countClockwiseRotations(startOri, normal, entry.orientation);
      for (let r = 0; r < rotCount; r++) {
        steps.push({
          kind: 'rotate',
          run: () => getGame().rotateDevice(entry.deviceId, false),
        });
      }
    }

    return steps;
  }

  public buildOpeningSetupFromSolution(
    stage: StageDefinition,
    solution: StageSolution | null
  ): OpeningSetup {
    const cleanStage = cloneStageWithoutInitialHosts(stage);
    if (!solution) return { stage: cleanStage, steps: [] };
    const steps = this.buildOpeningStepsFromSolution(cleanStage, solution);
    return { stage: cleanStage, steps };
  }

  private mountGateBackground(stage: StageDefinition): void {
    this.deps.mountStage(stage);
    this.deps.getGame().restartFresh();
    const scene = this.deps.getScene();
    scene.setInteractionLocked(true);
    scene.setTitleOrbit(false);
    scene.resetCamera();
    scene.setOpeningZoom(this.startZoom, true, this.startAzimuth);
    if (this.viewportEl) {
      this.viewportEl.classList.remove('fade-in');
      void this.viewportEl.offsetWidth;
      this.viewportEl.classList.add('fade-in');
    }
  }

  private prefetchOpeningSetup(): void {
    if (!this.deps.requestOpeningSetup) {
      this.openingPrefetchPromise = null;
      const fallback = this.buildFallbackOpeningPreset();
      this.preparedSetup = fallback;
      if (this.deps.getScreen() === 'opening_gate' && !this.pendingLandingAction) {
        this.mountGateBackground(fallback.stage);
      }
      return;
    }
    const token = this.openingGenerationToken;
    const promise = this.deps.requestOpeningSetup().then((setup) => {
      const resolved = setup && setup.steps.length > 0 ? setup : this.buildFallbackOpeningPreset();
      if (token === this.openingGenerationToken) {
        this.preparedSetup = resolved;
        if (this.deps.getScreen() === 'opening_gate' && !this.pendingLandingAction) {
          this.mountGateBackground(resolved.stage);
        }
      }
      if (this.openingPrefetchPromise === promise) {
        this.openingPrefetchPromise = null;
      }
      return resolved;
    });
    this.openingPrefetchPromise = promise;
  }

  private buildFallbackOpeningPreset(): OpeningSetup {
    return {
      stage: cloneStageWithoutInitialHosts(STAGES[0]),
      steps: [],
    };
  }
}
