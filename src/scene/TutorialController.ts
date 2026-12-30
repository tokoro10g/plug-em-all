import * as THREE from 'three';
import type { GameStateManager } from '../core/gameState';
import type { HintResult } from '../core/hint';
import type { StageScene } from './StageScene';

const TUTORIAL_STEP_HINT: Extract<HintResult, { type: 'place' }> = {
  type: 'place',
  kind: 'device',
  id: 'lamp',
  target: { socketId: 'ac-2' },
  orientation: [1, 0, 0, 0, 1, 0, 0, 0, 1],
};

export const TUTORIAL_STEP_COUNT = 6;

export interface TutorialDeps {
  getGame: () => GameStateManager;
  getScene: () => StageScene;
  viewportEl: HTMLElement;
  cursorEl: HTMLElement;
  rippleEl: HTMLElement;
  resetBtnEl: HTMLElement;
  hintBtnEl: HTMLElement;
  /** Shows the same highlight, ghost, capsule and markers as in play; null clears them. */
  showHint: (hint: Exclude<HintResult, { type: 'unavailable' }> | null) => void;
  onStepChange: (stepIndex: number) => void;
  onComplete: () => void;
}

/**
 * Self-playing live-3D tutorial choreographer running directly on the Stage 1 board!
 * Automatically moves the 3D camera to close-up angles on every focal point (switch collision,
 * half-inserted misaligned pins, USB-A polarity flip, reusable charger swap, and HUD reset),
 * while projecting exact 3D world coordinates so the animated hand stays locked to plugs.
 */
export class TutorialController {
  private deps: TutorialDeps;
  private active = false;
  private stepIndex = 0;
  private runToken = 0;
  private rafIds = new Set<number>();
  private timeoutIds = new Set<number>();

  constructor(deps: TutorialDeps) {
    this.deps = deps;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getStepIndex(): number {
    return this.stepIndex;
  }

  public start(stepIdx = 0): void {
    this.stopInternal(false);
    this.active = true;
    this.goToStep(stepIdx);
  }

  public stop(): void {
    this.stopInternal(true);
  }

  private stopInternal(resetVisuals: boolean): void {
    this.runToken += 1;
    this.active = false;
    for (const id of this.rafIds) cancelAnimationFrame(id);
    this.rafIds.clear();
    for (const id of this.timeoutIds) window.clearTimeout(id);
    this.timeoutIds.clear();

    this.deps.cursorEl.classList.add('hidden');
    this.deps.cursorEl.classList.remove('grabbing');
    this.deps.rippleEl.classList.add('hidden');
    this.deps.resetBtnEl.classList.remove('tutorial-pulse');
    this.deps.hintBtnEl.classList.remove('tutorial-pulse');

    if (resetVisuals) {
      const scene = this.deps.getScene();
      this.deps.showHint(null);
      scene.clearDemoDrag();
      scene.setDemoHighlight(null);
      scene.resetCamera();
    }
  }

  public goToStep(idx: number, continuous = false): void {
    const clamped = ((idx % TUTORIAL_STEP_COUNT) + TUTORIAL_STEP_COUNT) % TUTORIAL_STEP_COUNT;
    this.runToken += 1;
    for (const id of this.rafIds) cancelAnimationFrame(id);
    this.rafIds.clear();
    for (const id of this.timeoutIds) window.clearTimeout(id);
    this.timeoutIds.clear();

    this.active = true;
    this.stepIndex = clamped;
    this.deps.onStepChange(clamped);
    this.deps.resetBtnEl.classList.remove('tutorial-pulse');

    const token = this.runToken;
    void this.playStepLoop(clamped, token, continuous);
  }

  public nextStep(): void {
    this.goToStep(this.stepIndex + 1);
  }

  public prevStep(): void {
    this.goToStep(this.stepIndex - 1);
  }

  public replayCurrentStep(): void {
    this.goToStep(this.stepIndex);
  }

  private isAlive(token: number): boolean {
    return this.active && this.runToken === token;
  }

  private wait(ms: number, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.isAlive(token)) {
        resolve(false);
        return;
      }
      const id = window.setTimeout(() => {
        this.timeoutIds.delete(id);
        resolve(this.isAlive(token));
      }, ms);
      this.timeoutIds.add(id);
    });
  }

  private tween(durationMs: number, token: number, onUpdate: (t: number) => void): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.isAlive(token)) {
        resolve(false);
        return;
      }
      const start = performance.now();
      const frame = (now: number): void => {
        if (!this.isAlive(token)) {
          resolve(false);
          return;
        }
        const raw = Math.min(1, (now - start) / Math.max(1, durationMs));
        const eased = raw < 0.5 ? 4 * raw * raw * raw : 1 - Math.pow(-2 * raw + 2, 3) / 2;
        onUpdate(eased);
        if (raw >= 1) {
          resolve(true);
        } else {
          const rid = requestAnimationFrame(frame);
          this.rafIds.add(rid);
        }
      };
      const rid = requestAnimationFrame(frame);
      this.rafIds.add(rid);
    });
  }

  private setCursorScreen(x: number, y: number, grabbing = false): void {
    this.deps.cursorEl.classList.remove('hidden');
    this.deps.cursorEl.classList.toggle('grabbing', grabbing);
    this.deps.cursorEl.style.left = `${x}px`;
    this.deps.cursorEl.style.top = `${y}px`;
  }

  private setCursorWorld(worldPos: THREE.Vector3, grabbing = false): void {
    const pt = this.deps.getScene().projectWorldToViewport(worldPos);
    this.setCursorScreen(pt.x, pt.y, grabbing);
  }

  /** Keep the cursor locked to a live 3D world anchor even while the camera smoothly pans/zooms! */
  private holdCursorAtWorld(
    getWorldPos: () => THREE.Vector3,
    durationMs: number,
    token: number,
    grabbing = false
  ): Promise<boolean> {
    return this.tween(durationMs, token, () => {
      this.setCursorWorld(getWorldPos(), grabbing);
    });
  }

  private triggerRippleAt(x: number, y: number): void {
    const el = this.deps.rippleEl;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.classList.remove('hidden', 'active');
    void el.offsetWidth;
    el.classList.add('active');
  }

  private triggerRippleWorld(worldPos: THREE.Vector3): void {
    const pt = this.deps.getScene().projectWorldToViewport(worldPos);
    this.triggerRippleAt(pt.x, pt.y);
  }

  private getElementCenterInViewport(el: HTMLElement): { x: number; y: number } {
    const vpRect = this.deps.viewportEl.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    return {
      x: elRect.left - vpRect.left + elRect.width / 2,
      y: elRect.top - vpRect.top + elRect.height / 2,
    };
  }

  /** Fade/appear cursor at the center of the 3D play area, then glide smoothly to the first 3D target! */
  private async enterCursorFromCenterToWorld(
    getTargetWorld: () => THREE.Vector3,
    token: number,
    moveDurationMs = 540
  ): Promise<boolean> {
    const w = this.deps.viewportEl.clientWidth || 400;
    const h = this.deps.viewportEl.clientHeight || 400;
    const startX = w * 0.5;
    const startY = h * 0.44;
    this.setCursorScreen(startX, startY, false);
    if (!(await this.wait(240, token))) return false;

    return this.tween(moveDurationMs, token, (t) => {
      const targetPt = this.deps.getScene().projectWorldToViewport(getTargetWorld());
      const x = THREE.MathUtils.lerp(startX, targetPt.x, t);
      const y = THREE.MathUtils.lerp(startY, targetPt.y, t);
      this.setCursorScreen(x, y, false);
    });
  }

  /** Appear cursor at the center of the 3D play area, then glide smoothly to a 2D viewport point. */
  private async enterCursorFromCenterToScreen(
    targetX: number,
    targetY: number,
    token: number,
    moveDurationMs = 460
  ): Promise<boolean> {
    const w = this.deps.viewportEl.clientWidth || 400;
    const h = this.deps.viewportEl.clientHeight || 400;
    const startX = w * 0.5;
    const startY = h * 0.44;
    this.setCursorScreen(startX, startY, false);
    if (!(await this.wait(220, token))) return false;

    return this.tween(moveDurationMs, token, (t) => {
      const x = THREE.MathUtils.lerp(startX, targetX, t);
      const y = THREE.MathUtils.lerp(startY, targetY, t);
      this.setCursorScreen(x, y, false);
    });
  }

  private async animateMoveCursorWorld(
    from: THREE.Vector3,
    to: THREE.Vector3,
    durationMs: number,
    token: number
  ): Promise<boolean> {
    return this.tween(durationMs, token, (t) => {
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      this.setCursorWorld(p, false);
    });
  }

  private async animateDragEntity(
    kind: 'device' | 'adapter',
    id: string,
    toWorld: THREE.Vector3,
    durationMs: number,
    token: number
  ): Promise<boolean> {
    const scene = this.deps.getScene();
    const startWorld =
      (kind === 'device' ? scene.getDeviceCenterWorld(id) : scene.getAdapterCenterWorld(id)) ??
      new THREE.Vector3(0, 0, -0.88);
    const liftFrom = startWorld.clone();
    const liftTo = toWorld.clone();

    return this.tween(durationMs, token, (t) => {
      const p = new THREE.Vector3().lerpVectors(liftFrom, liftTo, t);
      const arc = Math.sin(t * Math.PI) * 0.65;
      p.y = THREE.MathUtils.lerp(Math.max(0.2, liftFrom.y), Math.max(0.3, liftTo.y), t) + arc;
      scene.setDemoDrag(kind, id, p);
      // Track the actual rendered plug/brick center so the animated pointer stays glued to the body!
      const visCenter =
        (kind === 'device' ? scene.getDeviceCenterWorld(id) : scene.getAdapterCenterWorld(id)) ?? p;
      this.setCursorWorld(visCenter, true);
    });
  }

  private async animateTapEntity(
    kind: 'device' | 'adapter',
    id: string,
    token: number
  ): Promise<boolean> {
    const scene = this.deps.getScene();
    const game = this.deps.getGame();
    const getPos = () =>
      (kind === 'device' ? scene.getDeviceCenterWorld(id) : scene.getAdapterCenterWorld(id)) ??
      new THREE.Vector3();
    const pos = getPos();
    scene.setDemoHighlight({ kind, id });
    this.setCursorWorld(pos, true);
    this.triggerRippleWorld(pos);
    if (kind === 'device') game.rotateDevice(id, false);
    else game.rotateAdapter(id, false);
    if (!(await this.holdCursorAtWorld(getPos, 280, token, true))) return false;
    this.setCursorWorld(getPos(), false);
    return true;
  }

  private async playStepLoop(stepIdx: number, token: number, continuous: boolean): Promise<void> {
    const ok = await this.runStepOnce(stepIdx, token, continuous);
    if (!ok || !this.isAlive(token)) return;
    if (!(await this.wait(850, token))) return;
    if (!this.isAlive(token)) return;

    if (stepIdx < TUTORIAL_STEP_COUNT - 1) {
      this.goToStep(stepIdx + 1, true);
    } else {
      // All tutorial steps completed -> hide cursor & trigger completion modal!
      this.deps.cursorEl.classList.add('hidden');
      this.deps.cursorEl.classList.remove('grabbing');
      this.deps.resetBtnEl.classList.remove('tutorial-pulse');
      this.deps.onComplete();
    }
  }

  private async runStepOnce(stepIdx: number, token: number, continuous: boolean): Promise<boolean> {
    const game = this.deps.getGame();
    const scene = this.deps.getScene();

    scene.clearDemoDrag();
    scene.setDemoHighlight(null);
    this.deps.showHint(null);
    this.deps.resetBtnEl.classList.remove('tutorial-pulse');
    this.deps.hintBtnEl.classList.remove('tutorial-pulse');

    // Only reset the board when jumping manually to a step (or starting from Step 0).
    // During continuous playback, every step inherits the previous step's live board state!
    // The hint step always starts from its own board, so there is something left to suggest.
    if (!continuous || stepIdx === 0 || stepIdx === 4) {
      game.restartFresh();
      this.deps.cursorEl.classList.add('hidden');
      if (stepIdx === 2) {
        game.placeDevice('lamp', 'ac-2', false);
        game.placeDevice('monitor', 'ac-3', false);
        game.placeDevice('laptop', 'ac-1', false);
      } else if (stepIdx === 3) {
        game.placeDevice('lamp', 'ac-2', false);
        game.placeDevice('monitor', 'ac-3', false);
        game.placeDevice('laptop', 'ac-1', false);
        game.rotateDevice('laptop', false);
        game.rotateDevice('laptop', false);
      } else if (stepIdx === 4) {
        game.unplugDevice('phone');
        game.unplugDevice('earbuds');
        game.placeDevice('monitor', 'ac-3', false);
        game.placeDevice('laptop', 'ac-1', false);
        game.rotateDevice('laptop', false);
        game.rotateDevice('laptop', false);
      } else if (stepIdx === 5) {
        game.placeDevice('lamp', 'ac-2', false);
        game.placeDevice('monitor', 'ac-3', false);
        game.placeDevice('laptop', 'ac-1', false);
      }
      if (!(await this.wait(280, token))) return false;
    }

    switch (stepIdx) {
      case 0:
        return this.stepDragAndDrop(token);
      case 1:
        return this.stepInterference(token);
      case 2:
        return this.stepTapRotate(token);
      case 3:
        return this.stepUsbAndChargers(token);
      case 4:
        return this.stepHint(token);
      case 5:
        return this.stepResetThenOrbit(token);
      default:
        return false;
    }
  }

  /** Step 1: Drag plugs onto outlets (leaves lamp on ac-2 & monitor on ac-3 for next step!) */
  private async stepDragAndDrop(token: number): Promise<boolean> {
    const game = this.deps.getGame();
    const scene = this.deps.getScene();

    scene.setDemoCameraView(1.72, 0.8, 10.4, new THREE.Vector3(-0.35, -0.25, -0.05));
    if (!(await this.wait(320, token))) return false;

    const ac2 = scene.getSocketWorldPos('ac-2')!;
    if (!(await this.enterCursorFromCenterToWorld(() => scene.getDeviceCenterWorld('lamp')!, token))) {
      return false;
    }
    scene.setDemoHighlight({ kind: 'device', id: 'lamp' });
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('lamp')!, 320, token))) {
      return false;
    }

    if (!(await this.animateDragEntity('device', 'lamp', ac2, 820, token))) return false;
    scene.clearDemoDrag();
    scene.setDemoHighlight(null);
    game.placeDevice('lamp', 'ac-2', false);
    if (!(await this.holdCursorAtWorld(() => ac2, 420, token))) return false;

    // Slightly pan forward to frame monitor + ac-3 cleanly
    scene.setDemoCameraView(1.58, 0.78, 9.6, new THREE.Vector3(0.05, -0.18, 0.1));
    const monPos = scene.getDeviceCenterWorld('monitor')!;
    const ac3 = scene.getSocketWorldPos('ac-3')!;
    if (!(await this.animateMoveCursorWorld(ac2, monPos, 460, token))) return false;
    scene.setDemoHighlight({ kind: 'device', id: 'monitor' });
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('monitor')!, 260, token))) {
      return false;
    }

    if (!(await this.animateDragEntity('device', 'monitor', ac3, 820, token))) return false;
    scene.clearDemoDrag();
    scene.setDemoHighlight(null);
    game.placeDevice('monitor', 'ac-3', false);
    return this.holdCursorAtWorld(() => ac3, 460, token);
  }

  /** Step 2: Interference against red power switch -> leaves laptop on ac-1 for Step 3 to rotate! */
  private async stepInterference(token: number): Promise<boolean> {
    const game = this.deps.getGame();
    const scene = this.deps.getScene();

    // Frame the back half of the desk + red switch + ac-1
    scene.setDemoCameraView(1.42, 0.78, 9.2, new THREE.Vector3(-1.55, -0.15, 0.1));
    if (!(await this.wait(320, token))) return false;

    const ac1 = scene.getSocketWorldPos('ac-1')!;
    if (!(await this.enterCursorFromCenterToWorld(() => scene.getDeviceCenterWorld('laptop')!, token))) {
      return false;
    }
    scene.setDemoHighlight({ kind: 'device', id: 'laptop' });
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('laptop')!, 280, token))) {
      return false;
    }

    // Drag large brick onto ac-1 -> hits red switch!
    if (!(await this.animateDragEntity('device', 'laptop', ac1, 820, token))) return false;
    scene.clearDemoDrag();
    scene.setDemoHighlight(null);
    game.placeDevice('laptop', 'ac-1', false);

    // Zoom onto the -X side so the red power switch and laptop's overlapping edge are unobstructed!
    // Leave laptop seated right here so Step 3 taps & rotates it in place without resetting!
    scene.setDemoCameraView(-0.35, 0.86, 5.8, new THREE.Vector3(-2.25, 0.16, 0.85));
    return this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('laptop')!, 1350, token);
  }

  /** Step 3: Tap laptop RIGHT IN PLACE on ac-1 (90° pins out -> 180° flips clear of red switch!) */
  private async stepTapRotate(token: number): Promise<boolean> {
    const scene = this.deps.getScene();

    scene.setDemoCameraView(-0.35, 0.86, 5.8, new THREE.Vector3(-2.25, 0.16, 0.85));
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('laptop')!, 380, token))) {
      return false;
    }

    // 1st tap: 90° -> blades misaligned, brick sticks halfway out so you clearly see the prongs!
    if (!(await this.animateTapEntity('device', 'laptop', token))) return false;
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('laptop')!, 1600, token))) {
      return false;
    }

    // 2nd tap: 180° -> asymmetric body flips away from the red switch and drops in cleanly!
    if (!(await this.animateTapEntity('device', 'laptop', token))) return false;
    scene.setDemoHighlight(null);
    return this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('laptop')!, 700, token);
  }

  /** Step 4: Close-up on USB connector pull -> close-up on upside-down USB-A flip -> swap charger! */
  private async stepUsbAndChargers(token: number): Promise<boolean> {
    const game = this.deps.getGame();
    const scene = this.deps.getScene();

    // Close-up right on the foreground white & black USB chargers so pulling ONLY the USB connector is crystal clear!
    scene.setDemoCameraView(1.94, 0.78, 7.6, new THREE.Vector3(1.65, -0.4, -0.82));
    if (!(await this.wait(400, token))) return false;

    const usb1 = scene.getSocketWorldPos('usb-a-1')!;
    if (!(await this.enterCursorFromCenterToWorld(() => scene.getDeviceCenterWorld('phone')!, token))) {
      return false;
    }
    scene.setDemoHighlight({ kind: 'device', id: 'phone' });
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('phone')!, 380, token))) {
      return false;
    }

    // Pan smoothly toward the strip's blue USB-A ports while dragging the white USB connector!
    scene.setDemoCameraView(1.22, 0.68, 6.4, new THREE.Vector3(2.18, 0.18, 0.72));
    if (!(await this.animateDragEntity('device', 'phone', usb1, 900, token))) return false;
    scene.clearDemoDrag();
    scene.setDemoHighlight(null);
    game.placeDevice('phone', 'usb-a-1', false);

    // Pause in close-up so the upside-down half-inserted USB-A connector & red warning stand out!
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('phone')!, 900, token))) {
      return false;
    }

    // Tap twice to flip 180° -> seats cleanly into usb-a-1!
    if (!(await this.animateTapEntity('device', 'phone', token))) return false;
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('phone')!, 340, token))) {
      return false;
    }
    if (!(await this.animateTapEntity('device', 'phone', token))) return false;
    scene.setDemoHighlight(null);
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('phone')!, 520, token))) {
      return false;
    }

    // Pan back over the two chargers on the desk to show reusing the empty white charger brick!
    scene.setDemoCameraView(1.86, 0.78, 7.6, new THREE.Vector3(1.65, -0.4, -0.85));
    const earbudsPos = scene.getDeviceCenterWorld('earbuds')!;
    const whitePort = scene.getAdapterPortWorldPoint('charger-white', 'usb-1')!;
    if (!(await this.animateMoveCursorWorld(usb1, earbudsPos, 500, token))) return false;
    scene.setDemoHighlight({ kind: 'device', id: 'earbuds' });
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('earbuds')!, 340, token))) {
      return false;
    }

    if (!(await this.animateDragEntity('device', 'earbuds', whitePort, 800, token))) return false;
    scene.clearDemoDrag();
    scene.setDemoHighlight(null);
    game.placeDeviceOnAdapter('earbuds', 'charger-white', 'usb-1', false);
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('earbuds')!, 420, token))) {
      return false;
    }
    if (!(await this.animateTapEntity('device', 'earbuds', token))) return false;
    if (!(await this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('earbuds')!, 240, token))) {
      return false;
    }
    if (!(await this.animateTapEntity('device', 'earbuds', token))) return false;
    scene.setDemoHighlight(null);
    return this.holdCursorAtWorld(() => scene.getDeviceCenterWorld('earbuds')!, 600, token);
  }

  /** Step 5: Tap 💡, then follow the green ghost. */
  private async stepHint(token: number): Promise<boolean> {
    const game = this.deps.getGame();
    const scene = this.deps.getScene();

    scene.resetCamera();
    if (!(await this.wait(380, token))) return false;

    const btnPt = this.getElementCenterInViewport(this.deps.hintBtnEl);
    this.deps.hintBtnEl.classList.add('tutorial-pulse');
    if (!(await this.enterCursorFromCenterToScreen(btnPt.x, btnPt.y, token, 580))) return false;
    this.setCursorScreen(btnPt.x, btnPt.y, true);
    this.triggerRippleAt(btnPt.x, btnPt.y);

    const hint = TUTORIAL_STEP_HINT;
    const { id, orientation } = hint;
    const { socketId } = hint.target as { socketId: string };
    this.deps.showHint(hint);
    if (!(await this.wait(360, token))) return false;
    this.setCursorScreen(btnPt.x, btnPt.y, false);
    this.deps.hintBtnEl.classList.remove('tutorial-pulse');
    if (!(await this.wait(900, token))) return false;

    const getPos = () => scene.getDeviceCenterWorld(id)!;
    const socketPos = scene.getSocketWorldPos(socketId)!;
    if (!(await this.enterCursorFromCenterToWorld(getPos, token))) return false;
    if (!(await this.animateDragEntity('device', id, socketPos, 900, token))) return false;
    scene.clearDemoDrag();
    game.placeDevice(id, socketId, false);

    const matches = () => game.getSnapshot().placements[id].orientation.every((v, i) => v === orientation[i]);
    for (let turns = 0; turns < 3 && !matches(); turns++) {
      if (!(await this.holdCursorAtWorld(getPos, 500, token))) return false;
      if (!(await this.animateTapEntity('device', id, token))) return false;
    }
    scene.setDemoHighlight(null);
    this.deps.showHint(null);
    return this.holdCursorAtWorld(getPos, 700, token);
  }

  /** Step 6: FIRST tap ↺ Reset button to clear the board, THEN sweep camera orbit smoothly! */
  private async stepResetThenOrbit(token: number): Promise<boolean> {
    const game = this.deps.getGame();
    const scene = this.deps.getScene();

    scene.resetCamera();
    if (!(await this.wait(380, token))) return false;

    // 1. Move animated pointer up to the ↺ Reset button & clear the board cleanly!
    const btnPt = this.getElementCenterInViewport(this.deps.resetBtnEl);
    this.deps.resetBtnEl.classList.add('tutorial-pulse');
    if (!(await this.enterCursorFromCenterToScreen(btnPt.x, btnPt.y, token, 580))) return false;

    this.setCursorScreen(btnPt.x, btnPt.y, true);
    this.triggerRippleAt(btnPt.x, btnPt.y);
    game.restartFresh();
    if (!(await this.wait(360, token))) return false;
    this.setCursorScreen(btnPt.x, btnPt.y, false);
    this.deps.resetBtnEl.classList.remove('tutorial-pulse');
    if (!(await this.wait(420, token))) return false;

    // 2. Sweep camera orbit smoothly by dragging in guaranteed-empty upper desk space!
    const w = this.deps.viewportEl.clientWidth || 400;
    const h = this.deps.viewportEl.clientHeight || 400;
    const startX = w * 0.5;
    const startY = Math.max(76, h * 0.2);
    const sweepAmp = Math.min(w * 0.16, 68);
    if (
      !(await this.tween(520, token, (t) => {
        const x = THREE.MathUtils.lerp(btnPt.x, startX, t);
        const y = THREE.MathUtils.lerp(btnPt.y, startY, t);
        this.setCursorScreen(x, y, false);
      }))
    ) {
      return false;
    }

    this.setCursorScreen(startX, startY, true);
    if (
      !(await this.tween(1150, token, (t) => {
        const wave = Math.sin(t * Math.PI * 2);
        this.setCursorScreen(startX + wave * sweepAmp, startY, true);
        scene.nudgeCameraOrbit(-wave * 0.65, -Math.abs(wave) * 0.1);
      }))
    ) {
      return false;
    }
    this.setCursorScreen(startX, startY, false);
    scene.resetCamera();
    return this.wait(550, token);
  }
}
