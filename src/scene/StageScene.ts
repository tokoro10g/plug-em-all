import * as THREE from 'three';
import {
  computeFitZoomFactor,
  computeScreenSnapRadius,
  computeShowcaseDistance,
  normalizeAngleNear,
} from './cameraMath';
import { getClearShowcasePreset, getIntroCameraPreset } from './cameraPresets';
import {
  selectNearestDropTarget,
  type AdapterPortCandidate,
  type SocketCandidate,
} from './dropTargetFinder';
import {
  composeWorldQuat,
  getAdapterRestingQuat,
  resolveRootRestingQuat,
  RESTING_BLANK_SIDE_QUAT,
  RESTING_SIDEWAYS_QUAT,
} from './restingPose';
import {
  DESK_SURFACE_OBSTACLE_ID,
  getActiveVariant,
  getAdapterPortExpectedOrientation,
  getAdapterPortWorldNormal,
  getAllStripObstacles,
  getRestingGroundOffset,
  getSeatedAnchorOffset,
  getSocketSeatedAnchor,
} from '../core/collision';
import type { GameSnapshot, GameStateManager } from '../core/gameState';
import type { HintResult } from '../core/hint';
import {
  alignOrientationToNormal,
  buildSocketBaseOrientation,
  multiplyOrientation,
  orientationToQuaternion,
  transposeOrientation,
  type Orientation3D,
} from '../core/orientation';
import {
  buildAdapterGhostVisual,
  buildAdapterVisual,
  buildGhostVisual,
  buildPlugVisual,
  type AdapterVisual,
  type PlugVisual,
} from './plugBuilder';
import { buildPowerStripVisual, type PowerStripVisual } from './powerStripBuilder';
import {
  buildAdapterCollisionOverlay,
  buildPlugCollisionOverlay,
  buildStripCollisionOverlay,
  disposeCollisionOverlayGroup,
} from './collisionOverlay';
import { getAtmosphereForTheme } from './surfaceAtmosphere';
import { arrangeDeskAssembly, deskDeviceBoxes, deskPartBoxes, getDeskBounds, type DeskBounds, type DeskLayoutPart } from './deskLayout';
import { getBoundedPointerPosition } from './deskPointer';
import type { LocalBox, Vec3 } from '../core/types';

interface DragState {
  id: string;
  kind: 'device' | 'adapter';
  pointerId: number;
  startClientX: number;
  startClientY: number;
  isDragging: boolean;
  hoverSocketId: string | null;
  hoverAdapterId: string | null;
  hoverPortId: string | null;
  worldPos: THREE.Vector3;
  clientX: number;
  clientY: number;
}

interface OrbitState {
  pointerId: number;
  lastX: number;
  lastY: number;
  mode: 'orbit' | 'pan';
}

interface CameraTransition {
  startTime: number;
  durationMs: number;
  fromAzimuth: number;
  toAzimuth: number;
  fromPolar: number;
  toPolar: number;
  fromDistance: number;
  toDistance: number;
  fromTarget: THREE.Vector3;
  toTarget: THREE.Vector3;
  onComplete?: () => void;
}

const SNAP_RADIUS = 1.05;
const ADAPTER_PORT_SNAP_RADIUS = 1.1;
const DRAG_THRESHOLD_PX = 8;

export function fitDeskShadowCamera(light: THREE.DirectionalLight, bounds: DeskBounds, deskY: number): void {
  const maxHeight = 3;
  const shadowX = -maxHeight * light.position.x / light.position.y;
  const shadowZ = -maxHeight * light.position.z / light.position.y;
  const points: THREE.Vector3[] = [];
  for (const x of [bounds.minX + Math.min(0, shadowX), bounds.maxX + Math.max(0, shadowX)]) {
    for (const z of [bounds.minZ + Math.min(0, shadowZ), bounds.maxZ + Math.max(0, shadowZ)]) {
      for (const y of [deskY, deskY + maxHeight]) points.push(new THREE.Vector3(x, y, z));
    }
  }
  const radius = Math.max(...points.map((point) => point.length()));
  if (light.position.length() < radius + 2) light.position.setLength(radius + 2);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  light.shadow.updateMatrices(light);

  const camera = light.shadow.camera;
  const local = points.map((point) => point.applyMatrix4(camera.matrixWorldInverse));
  const padding = 0.5;
  camera.left = Math.min(camera.left, ...local.map((point) => point.x - padding));
  camera.right = Math.max(camera.right, ...local.map((point) => point.x + padding));
  camera.bottom = Math.min(camera.bottom, ...local.map((point) => point.y - padding));
  camera.top = Math.max(camera.top, ...local.map((point) => point.y + padding));
  camera.near = Math.max(0.1, Math.min(camera.near, ...local.map((point) => -point.z - padding)));
  camera.far = Math.max(camera.far, ...local.map((point) => -point.z + padding));
  camera.updateProjectionMatrix();
}

export class StageScene {
  private container: HTMLElement;
  private game: GameStateManager;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private stripVisual: PowerStripVisual;
  private plugVisuals = new Map<string, PlugVisual>();
  private adapterVisuals = new Map<string, AdapterVisual>();
  private popAnim = new Map<string, number>();
  private clearSequenceToken = 0;
  private clearSequenceTimers: number[] = [];

  private plugTargetPos = new Map<string, THREE.Vector3>();
  private plugTargetQuat = new Map<string, THREE.Quaternion>();
  private adapterTargetPos = new Map<string, THREE.Vector3>();
  private adapterTargetQuat = new Map<string, THREE.Quaternion>();
  private deskPositions = new Map<string, THREE.Vector3>();
  private deskRotations = new Map<string, THREE.Quaternion>();
  private pendingDeskDrop: { key: string; clientX: number; clientY: number } | null = null;

  private stripCollisionOverlay: THREE.Group | null = null;
  private plugCollisionOverlays = new Map<string, THREE.Group>();
  private adapterCollisionOverlays = new Map<string, THREE.Group>();

  private ghostVisual: {
    key: string;
    root: THREE.Group;
    material: THREE.MeshBasicMaterial;
    dispose: () => void;
  } | null = null;
  private hintGhostVisual: { root: THREE.Group; dispose: () => void } | null = null;

  private raycaster = new THREE.Raycaster();
  private dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35);
  private pointerNdc = new THREE.Vector2();

  private readonly defaultAzimuth = 1.82;
  private readonly defaultPolar = 0.84;
  private baseDistance = 11.4;
  private maxZoomDistance = 24.0;
  private targetAzimuth = this.defaultAzimuth;
  private targetPolar = this.defaultPolar;
  private targetDistance = 11.4;
  private currentAzimuth = this.defaultAzimuth;
  private currentPolar = this.defaultPolar;
  private currentDistance = 11.4;
  private readonly defaultCameraTarget = new THREE.Vector3(0.15, -0.18, -0.16);
  private cameraTarget = new THREE.Vector3(0.15, -0.18, -0.16);
  private targetCameraTarget = new THREE.Vector3(0.15, -0.18, -0.16);
  private cameraTransition: CameraTransition | null = null;

  private dragState: DragState | null = null;
  private orbitState: OrbitState | null = null;
  private hoveredTarget: { kind: 'device' | 'adapter'; id: string } | null = null;
  private demoHighlight: { kind: 'device' | 'adapter'; id: string } | null = null;
  private hintHighlight: Extract<HintResult, { type: 'place' | 'move' }> | null = null;
  private demoDrag: { kind: 'device' | 'adapter'; id: string } | null = null;
  private interactionLocked = false;
  private cameraOpeningSpeed = false;
  private cameraLocked = false;
  private titleOrbitEnabled = false;

  private rafId = 0;
  private lastFrameTime = performance.now();
  private elapsedClock = 0;
  private lastViewportW = 0;
  private lastViewportH = 0;
  private resizeObserver: ResizeObserver | null = null;
  private latestSnapshot: GameSnapshot;
  private onFrameTick?: (elapsedMs: number) => void;
  private readonly minShadowIntervalMs: number;
  private shadowDirty = true;
  private lastShadowUpdateMs = -Infinity;
  private renderDirty = true;
  private lastHighlightKey = new Map<string, string>();
  private lastCamX = Number.NaN;
  private lastCamY = Number.NaN;
  private lastCamZ = Number.NaN;
  private lastTargetX = Number.NaN;
  private lastTargetY = Number.NaN;
  private lastTargetZ = Number.NaN;

  constructor(
    container: HTMLElement,
    game: GameStateManager,
    onFrameTick?: (elapsedMs: number) => void
  ) {
    this.container = container;
    this.game = game;
    this.onFrameTick = onFrameTick;
    this.latestSnapshot = game.getSnapshot();

    const isTouchDevice =
      typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
    this.minShadowIntervalMs = isTouchDevice ? 120 : 45;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouchDevice ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isTouchDevice ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    const atmo = getAtmosphereForTheme(this.game.getStage().strip.surfaceTheme);

    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = atmo.exposure;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(atmo.bg);
    this.scene.fog = new THREE.Fog(atmo.bg, 24, 52);

    const rect = container.getBoundingClientRect();
    const aspect = Math.max(rect.width, 1) / Math.max(rect.height, 1);
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.1, 80);
    this.updateCameraTransform(true);

    const hemi = new THREE.HemisphereLight(atmo.hemiSky, atmo.hemiGround, atmo.hemiInt);
    this.scene.add(hemi);

    const dirLight = new THREE.DirectionalLight(atmo.keyColor, atmo.keyInt);
    dirLight.position.set(5.5, 10.5, 6.8);
    dirLight.castShadow = true;
    const shadowSize = isTouchDevice ? 512 : 1024;
    dirLight.shadow.mapSize.width = shadowSize;
    dirLight.shadow.mapSize.height = shadowSize;
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 26;
    dirLight.shadow.camera.left = -6.5;
    dirLight.shadow.camera.right = 6.5;
    dirLight.shadow.camera.top = 6;
    dirLight.shadow.camera.bottom = -6;
    const stage = this.game.getStage();
    fitDeskShadowCamera(dirLight, getDeskBounds(stage), stage.strip.deskY ?? -stage.strip.height);
    dirLight.shadow.bias = -0.001;
    this.scene.add(dirLight);

    const rimLight = new THREE.DirectionalLight(atmo.rimColor, atmo.rimInt);
    rimLight.position.set(-6, 4.5, -5);
    this.scene.add(rimLight);

    this.stripVisual = buildPowerStripVisual(stage.strip, stage.devices);
    this.scene.add(this.stripVisual.root);

    for (const ad of stage.adapters) {
      const av = buildAdapterVisual(ad);
      this.adapterVisuals.set(ad.id, av);
      this.scene.add(av.root);
    }

    this.syncFromSnapshot(this.latestSnapshot, true);

    this.game.subscribe((snap, event) => {
      this.latestSnapshot = snap;
      if (event?.type === 'reset' || event?.type === 'cleared') {
        this.dragState = null;
        this.hideGhost();
      }
      if (event?.type === 'reset') this.deskPositions.clear();
      if (event) {
        if (
          event.type === 'placed' ||
          event.type === 'placed_on_adapter' ||
          event.type === 'unplugged'
        ) {
          this.popAnim.set(`device:${event.deviceId}`, 1.0);
        } else if (
          event.type === 'adapter_placed' ||
          event.type === 'adapter_placed_on_adapter' ||
          event.type === 'adapter_unplugged'
        ) {
          this.popAnim.set(`adapter:${event.adapterId}`, 1.0);
        }
      }
      this.syncFromSnapshot(snap, event?.type === 'reset');
      this.shadowDirty = true;
      this.renderDirty = true;
    });

    this.resize();
    this.bindEvents();
    this.startLoop();
  }

  private normalizeAngleNear(angle: number, reference: number): number {
    return normalizeAngleNear(angle, reference);
  }

  public resetCamera(): void {
    this.cameraTransition = null;
    this.currentAzimuth = this.normalizeAngleNear(this.currentAzimuth, this.defaultAzimuth);
    this.targetAzimuth = this.defaultAzimuth;
    this.targetPolar = this.defaultPolar;
    this.targetDistance = this.baseDistance;
    this.targetCameraTarget.copy(this.defaultCameraTarget);
  }

  /** Set opening camera zoom (ratio of baseDistance) and optional azimuth orbit offset (radians). */
  public setOpeningZoom(
    distanceFactor: number,
    immediate = false,
    azimuthOffset = 0,
    endTarget?: { x: number; y: number; z: number }
  ): void {
    const active = Math.abs(distanceFactor - 1.0) > 0.001 || Math.abs(azimuthOffset) > 0.001;
    this.cameraOpeningSpeed = active;
    const dist = Math.max(1.8, this.baseDistance * distanceFactor);
    this.targetDistance = dist;
    this.targetAzimuth = this.defaultAzimuth + azimuthOffset;

    const finalTarget = endTarget
      ? new THREE.Vector3(endTarget.x, endTarget.y, endTarget.z)
      : this.defaultCameraTarget;

    if (active) {
      const strip = this.game.getStage().strip;
      const stripCenter = new THREE.Vector3(strip.centerX, -strip.height * 0.35, strip.centerZ);
      const t = endTarget
        ? THREE.MathUtils.clamp((distanceFactor - 0.24) / Math.max(0.01, 1.0 - 0.24), 0, 1)
        : THREE.MathUtils.clamp((distanceFactor - 0.24) / (1 - 0.24), 0, 1);
      this.targetCameraTarget.lerpVectors(stripCenter, finalTarget, t);
    } else {
      this.targetCameraTarget.copy(finalTarget);
    }

    if (immediate) {
      this.currentDistance = dist;
      this.currentAzimuth = this.defaultAzimuth + azimuthOffset;
      this.cameraTarget.copy(this.targetCameraTarget);
      this.applyCameraPosition();
    }
  }

  /** Smoothly zoom/orbit toward each stage's signature gimmick during the pre-countdown intro. */
  public focusIntroCamera(stageId: string, step = 0): void {
    this.cameraTransition = null;
    const strip = this.game.getStage().strip;
    let focusHome: Vec3 | undefined;
    if (stageId === 'stage-1') {
      focusHome = this.plugTargetPos.get('laptop') ?? this.game.getDevice('laptop')?.homePosition;
    } else if (stageId === 'stage-4' && step === 1) {
      const box = new THREE.Box3();
      for (const devId of ['laptop-1', 'laptop-2']) {
        const dev = this.game.getDevice(devId);
        const rawPos = this.plugTargetPos.get(devId) ?? dev?.homePosition;
        const quat = this.plugTargetQuat.get(devId);
        if (!dev || !rawPos || !quat) continue;
        const pos = rawPos instanceof THREE.Vector3 ? rawPos : new THREE.Vector3(rawPos.x, rawPos.y, rawPos.z);
        const variant = getActiveVariant(dev, this.latestSnapshot.placements[devId]?.mode ?? dev.defaultMode);
        const bodyBoxes = variant.boxes.filter((b) => b.part === 'body');
        for (const wb of deskPartBoxes({ position: pos, quaternion: quat, boxes: bodyBoxes })) {
          box.expandByPoint(new THREE.Vector3(wb.minX, wb.minY, wb.minZ));
          box.expandByPoint(new THREE.Vector3(wb.maxX, wb.maxY, wb.maxZ));
        }
      }
      if (!box.isEmpty()) {
        const center = box.getCenter(new THREE.Vector3());
        focusHome = { x: center.x, y: center.y, z: center.z };
      }
    } else if (stageId === 'stage-6' && step === 1) {
      const t1 = this.adapterTargetPos.get('triple-tap-w') ?? this.game.getAdapter('triple-tap-w')?.homePosition;
      const t2 = this.adapterTargetPos.get('triple-tap-b') ?? this.game.getAdapter('triple-tap-b')?.homePosition;
      if (t1 && t2) {
        focusHome = { x: (t1.x + t2.x) / 2, y: (t1.y + t2.y) / 2, z: (t1.z + t2.z) / 2 };
      }
    } else {
      focusHome = this.game.getDevice('monitor')?.homePosition;
    }
    const preset = getIntroCameraPreset(stageId, strip, focusHome, step);
    if (!preset) return;

    if (preset.normalizeAzimuth) {
      this.currentAzimuth = this.normalizeAngleNear(this.currentAzimuth, preset.azimuth);
    }
    this.targetAzimuth = preset.azimuth;
    this.targetPolar = preset.polar;
    this.targetDistance = preset.distance;
    this.targetCameraTarget.set(preset.target.x, preset.target.y, preset.target.z);
  }

  /** Capture the exact live viewport angle as a crisp high-resolution PNG data URL. */
  public captureHiResScreenshot(scale = 2, maxDim = 3200): string {
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const w = Math.max(1, prevSize.x);
    const h = Math.max(1, prevSize.y);
    const targetScale = Math.min(scale, maxDim / Math.max(w, h));
    const outW = Math.max(1, Math.round(w * targetScale));
    const outH = Math.max(1, Math.round(h * targetScale));

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(outW, outH, false);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');

    // Immediately restore logical size before pixel ratio to avoid oversized temp buffer on HiDPI
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.render(this.scene, this.camera);
    return dataUrl;
  }

  public captureScreenshot(): string {
    const prevAspect = this.camera.aspect;
    const prevDistance = this.currentDistance;
    const prevPixelRatio = this.renderer.getPixelRatio();
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);

    // Keep framing consistent across devices while capturing a 16:9 result image.
    const shotWidth = 1280;
    const shotHeight = 720;
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const fixedDistance = THREE.MathUtils.clamp(Math.max(4.15 / tanHalfFov, 2.85 / tanHalfFov), 9.2, 13.5);

    this.camera.aspect = shotWidth / shotHeight;
    this.currentDistance = Math.max(fixedDistance, this.currentDistance * Math.min(prevAspect, 1));
    this.camera.updateProjectionMatrix();
    this.applyCameraPosition();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(shotWidth, shotHeight, false);
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');

    // Immediately restore live viewport rendering so the user sees zero flicker
    this.camera.aspect = prevAspect;
    this.currentDistance = prevDistance;
    this.camera.updateProjectionMatrix();
    this.applyCameraPosition();
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.setSize(Math.max(1, prevSize.x), Math.max(1, prevSize.y), false);
    this.renderer.render(this.scene, this.camera);
    return dataUrl;
  }

  /** Cancel any in-flight clear showcase pop-and-plug sequence. */
  public cancelClearSequence(settleImmediately = false): void {
    this.clearSequenceToken += 1;
    for (const id of this.clearSequenceTimers) {
      window.clearTimeout(id);
    }
    this.clearSequenceTimers = [];
    const activeTransition = this.cameraTransition;
    this.cameraTransition = null;
    if (!settleImmediately) return;

    if (activeTransition) {
      this.currentAzimuth = activeTransition.toAzimuth;
      this.targetAzimuth = activeTransition.toAzimuth;
      this.currentPolar = activeTransition.toPolar;
      this.targetPolar = activeTransition.toPolar;
      this.currentDistance = activeTransition.toDistance;
      this.targetDistance = activeTransition.toDistance;
      this.cameraTarget.copy(activeTransition.toTarget);
      this.targetCameraTarget.copy(activeTransition.toTarget);
      this.applyCameraPosition();
    }

    for (const [deviceId, visual] of this.plugVisuals.entries()) {
      this.popAnim.delete(`device:${deviceId}`);
      visual.root.scale.setScalar(1);
      const tPos = this.plugTargetPos.get(deviceId);
      if (tPos) visual.root.position.copy(tPos);
    }
    this.shadowDirty = true;
    this.renderDirty = true;
  }

  private getDeviceOutwardNormal(snap: GameSnapshot, deviceId: string): THREE.Vector3 {
    const placement = snap.placements[deviceId];
    if (placement?.socketId) {
      const sock = this.game.getSocket(placement.socketId);
      const n = sock?.normal ?? { x: 0, y: 1, z: 0 };
      return new THREE.Vector3(n.x, n.y, n.z).normalize();
    }
    if (placement?.hostAdapterId && placement?.hostPortId) {
      const portPose = this.getAdapterPortWorldPose(placement.hostAdapterId, placement.hostPortId);
      if (portPose) return portPose.outwardNormal.clone().normalize();
    }
    return new THREE.Vector3(0, 1, 0);
  }

  /**
   * Reset the camera to the clear showcase framing, then pop and plug each device
   * one by one before capturing the settled screenshot. Returns expected duration (ms).
   */
  public playClearShowcaseSequence(options: {
    onDevicePop?: (index: number) => void;
    onArrived: (screenshotDataUrl: string) => void;
  }): number {
    this.cancelClearSequence(true);
    const token = this.clearSequenceToken;

    const strip = this.game.getStage().strip;
    const preset = getClearShowcasePreset(strip);
    const showcaseAzimuth = preset.azimuth;
    const showcasePolar = preset.polar;
    const showcaseTarget = new THREE.Vector3(preset.target.x, preset.target.y, preset.target.z);

    const showcaseDistance = computeShowcaseDistance(
      preset.fitW,
      preset.fitH,
      this.camera.fov,
      this.camera.aspect
    );

    const fromAzimuth = this.normalizeAngleNear(this.currentAzimuth, showcaseAzimuth);
    this.currentAzimuth = fromAzimuth;
    this.orbitState = null;

    const orderedDevices = [...this.latestSnapshot.stage.devices]
      .filter((d) => this.plugVisuals.has(d.id) && this.plugTargetPos.has(d.id))
      .sort((a, b) => {
        const pa = this.plugTargetPos.get(a.id)!;
        const pb = this.plugTargetPos.get(b.id)!;
        if (Math.abs(pb.z - pa.z) > 0.05) return pb.z - pa.z;
        return pa.x - pb.x;
      });

    const cameraDurationMs = 460;
    const stepMs =
      orderedDevices.length > 0
        ? Math.min(95, Math.max(55, Math.floor(650 / orderedDevices.length)))
        : 0;
    const popTotalMs =
      orderedDevices.length > 0 ? (orderedDevices.length - 1) * stepMs + 230 : 0;

    this.cameraTransition = {
      startTime: performance.now(),
      durationMs: cameraDurationMs,
      fromAzimuth,
      toAzimuth: showcaseAzimuth,
      fromPolar: this.currentPolar,
      toPolar: showcasePolar,
      fromDistance: this.currentDistance,
      toDistance: showcaseDistance,
      fromTarget: this.cameraTarget.clone(),
      toTarget: showcaseTarget,
      onComplete: () => {
        if (token !== this.clearSequenceToken) return;
        if (orderedDevices.length === 0) {
          options.onArrived(this.captureScreenshot());
          return;
        }
        orderedDevices.forEach((dev, i) => {
          const timerId = window.setTimeout(() => {
            if (token !== this.clearSequenceToken) return;
            const visual = this.plugVisuals.get(dev.id);
            const targetPos = this.plugTargetPos.get(dev.id);
            if (visual && targetPos) {
              const normal = this.getDeviceOutwardNormal(this.latestSnapshot, dev.id);
              visual.root.position.copy(targetPos).addScaledVector(normal, 0.58);
              this.popAnim.set(`device:${dev.id}`, 1.0);
              this.shadowDirty = true;
              this.renderDirty = true;
            }
            options.onDevicePop?.(i);
          }, i * stepMs);
          this.clearSequenceTimers.push(timerId);
        });

        const doneTimerId = window.setTimeout(() => {
          if (token !== this.clearSequenceToken) return;
          this.cancelClearSequence(true);
          options.onArrived(this.captureScreenshot());
        }, popTotalMs);
        this.clearSequenceTimers.push(doneTimerId);
      },
    };

    return cameraDurationMs + popTotalMs;
  }

  /** Compute zoom factor (ratio of live baseDistance) that fits a bounding sphere inside both vertical and horizontal FOV. */
  public computeFitZoomFactor(radius: number): number {
    return computeFitZoomFactor(radius, this.camera.fov, this.camera.aspect, this.baseDistance);
  }

  /** Allow wider zoom-out and farther fog/clipping for local dev sandbox previews. */
  public setSandboxZoomRange(maxDist: number): void {
    this.maxZoomDistance = maxDist;
    this.camera.far = Math.max(80, maxDist * 2.5);
    this.camera.updateProjectionMatrix();
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = Math.max(24, maxDist * 0.75);
      this.scene.fog.far = Math.max(52, maxDist * 2.0);
    }
  }

  public zoomBy(deltaDistance: number): void {
    this.cameraTransition = null;
    this.targetDistance = THREE.MathUtils.clamp(
      this.targetDistance + deltaDistance,
      5.0,
      this.maxZoomDistance
    );
  }

  public setTitleOrbit(enabled: boolean): void {
    const wasEnabled = this.titleOrbitEnabled;
    this.titleOrbitEnabled = enabled;
    if (!enabled && wasEnabled) {
      this.resetCamera();
    }
  }

  public setInteractionLocked(locked: boolean): void {
    this.interactionLocked = locked;
    if (locked) {
      this.hoveredTarget = null;
      this.renderer.domElement.style.cursor = 'default';
      if (this.dragState) {
        this.dragState = null;
        this.hideGhost();
        if (this.hintGhostVisual) this.hintGhostVisual.root.visible = true;
        this.syncFromSnapshot(this.latestSnapshot, false);
      }
    }
  }

  public setCameraLocked(locked: boolean): void {
    this.cameraLocked = locked;
    if (locked) {
      this.orbitState = null;
    }
  }

  /** Project a 3D world point to pixel coordinates inside the viewport container (for tutorial pointer). */
  public projectWorldToViewport(worldPos: THREE.Vector3): { x: number; y: number; z: number } {
    this.camera.updateMatrixWorld();
    const projected = worldPos.clone().project(this.camera);
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    return {
      x: (projected.x * 0.5 + 0.5) * w,
      y: (-projected.y * 0.5 + 0.5) * h,
      z: projected.z,
    };
  }

  /** Get the visual world center of a device plug or USB connector. */
  public getDeviceCenterWorld(deviceId: string): THREE.Vector3 | null {
    const visual = this.plugVisuals.get(deviceId);
    const dev = this.game.getDevice(deviceId);
    const placement = this.latestSnapshot.placements[deviceId];
    if (!visual || !dev || !placement) return null;
    const body = dev.variants[placement.mode]?.boxes.find((b) => b.part === 'body');
    const localCenter = body
      ? new THREE.Vector3(body.cx, body.cy, body.cz)
      : new THREE.Vector3(0, 0.35, 0);
    return localCenter.applyQuaternion(visual.root.quaternion).add(visual.root.position);
  }

  /** Get the visual world center of a reusable AC adapter brick. */
  public getAdapterCenterWorld(adapterId: string): THREE.Vector3 | null {
    const visual = this.adapterVisuals.get(adapterId);
    const ad = this.game.getAdapter(adapterId);
    if (!visual || !ad) return null;
    const body = ad.boxes[0];
    const localCenter = body
      ? new THREE.Vector3(body.cx, body.cy, body.cz)
      : new THREE.Vector3(0, 0.4, 0);
    return localCenter.applyQuaternion(visual.root.quaternion).add(visual.root.position);
  }

  public getSocketWorldPos(socketId: string): THREE.Vector3 | null {
    const sock = this.game.getSocket(socketId);
    if (!sock) return null;
    return new THREE.Vector3(sock.x, sock.y + 0.06, sock.z);
  }

  public getAdapterPortWorldPoint(adapterId: string, portId: string): THREE.Vector3 | null {
    const pose = this.getAdapterPortWorldPose(adapterId, portId);
    return pose ? pose.pos.clone() : null;
  }

  public setDemoHighlight(target: { kind: 'device' | 'adapter'; id: string } | null): void {
    this.demoHighlight = target;
  }

  public setHintHighlight(target: Extract<HintResult, { type: 'place' | 'move' }> | null): void {
    this.hideHintGhost();
    this.hintHighlight = target;
    if (target?.type === 'place') this.showHintGhost(target);
    this.updateSocketAndPortHighlights();
    this.renderDirty = true;
  }

  /** Smoothly animate a plug/USB/adapter floating along a tutorial drag trajectory. */
  public setDemoDrag(
    kind: 'device' | 'adapter',
    id: string,
    worldPos: THREE.Vector3
  ): void {
    this.demoDrag = { kind, id };
    this.demoHighlight = { kind, id };
    if (kind === 'device') {
      const p = this.latestSnapshot.placements[id];
      const visual = this.plugVisuals.get(id);
      if (p && visual) {
        const aligned = alignOrientationToNormal(p.orientation, { x: 0, y: 1, z: 0 });
        visual.prongsGroup.visible = true;
        visual.setCableCompact(false);
        this.plugTargetPos.set(id, worldPos.clone());
        this.plugTargetQuat.set(id, orientationToQuaternion(aligned));
      }
    } else {
      const st = this.latestSnapshot.adapters[id];
      const visual = this.adapterVisuals.get(id);
      if (st && visual) {
        const aligned = alignOrientationToNormal(st.orientation, { x: 0, y: 1, z: 0 });
        const q = orientationToQuaternion(aligned);
        visual.prongsGroup.visible = true;
        this.adapterTargetPos.set(id, worldPos.clone());
        this.adapterTargetQuat.set(id, q);
        const deltaOri = multiplyOrientation(aligned, transposeOrientation(st.orientation));
        this.syncDraggedAdapterDescendants(id, worldPos, q, deltaOri);
      }
    }
  }

  public clearDemoDrag(): void {
    if (!this.demoDrag) return;
    this.demoDrag = null;
    this.syncFromSnapshot(this.latestSnapshot, false);
  }

  /** Dev helper: return client-viewport (x, y) coordinates of all devices, adapters, and sockets. */
  public getDebugScreenCoords(): {
    devices: Record<string, { x: number; y: number }>;
    adapters: Record<string, { x: number; y: number }>;
    sockets: Record<string, { x: number; y: number }>;
  } {
    const rect = this.container.getBoundingClientRect();
    const toClient = (w: THREE.Vector3) => {
      const p = this.projectWorldToViewport(w);
      return { x: Math.round(rect.left + p.x), y: Math.round(rect.top + p.y) };
    };
    const devices: Record<string, { x: number; y: number }> = {};
    const adapters: Record<string, { x: number; y: number }> = {};
    const sockets: Record<string, { x: number; y: number }> = {};

    for (const dev of this.latestSnapshot.stage.devices) {
      const c = this.getDeviceCenterWorld(dev.id);
      if (c) devices[dev.id] = toClient(c);
    }
    for (const ad of this.latestSnapshot.stage.adapters) {
      const c = this.getAdapterCenterWorld(ad.id);
      if (c) adapters[ad.id] = toClient(c);
    }
    for (const sock of this.latestSnapshot.stage.strip.sockets) {
      const c = this.getSocketWorldPos(sock.id);
      if (c) sockets[sock.id] = toClient(c);
    }
    return { devices, adapters, sockets };
  }

  /** Gently orbit the camera slightly for tutorial camera demonstration. */
  public nudgeCameraOrbit(deltaAzimuth: number, deltaPolar = 0): void {
    this.cameraTransition = null;
    this.targetAzimuth = this.defaultAzimuth + deltaAzimuth;
    this.targetPolar = THREE.MathUtils.clamp(this.defaultPolar + deltaPolar, 0.25, 1.35);
  }

  /** Smoothly guide the camera to a focal point & distance during tutorial steps (aspect-compensated). */
  public setDemoCameraView(
    azimuth: number,
    polar: number,
    distance: number,
    target: THREE.Vector3
  ): void {
    this.cameraTransition = null;
    this.currentAzimuth = this.normalizeAngleNear(this.currentAzimuth, azimuth);
    this.targetAzimuth = azimuth;
    this.targetPolar = THREE.MathUtils.clamp(polar, 0.12, 1.42);
    // Keep narrow portrait viewports framed comfortably so close-ups never clip horizontally
    const aspectScale = this.camera.aspect < 0.85 ? 0.85 / Math.max(this.camera.aspect, 0.45) : 1;
    this.targetDistance = THREE.MathUtils.clamp(distance * aspectScale, 5.2, 18.0);
    this.targetCameraTarget.copy(target);
  }

  public rotateActivePlug(): void {
    if (this.interactionLocked || this.latestSnapshot.isCleared) return;
    if (this.dragState) {
      if (this.dragState.kind === 'adapter') this.game.rotateAdapter(this.dragState.id);
      else this.game.rotateDevice(this.dragState.id);
      return;
    }
    if (this.latestSnapshot.selectedAdapterId) {
      this.game.rotateAdapter(this.latestSnapshot.selectedAdapterId);
    } else if (this.latestSnapshot.selectedDeviceId) {
      this.game.rotateDevice(this.latestSnapshot.selectedDeviceId);
    }
  }

  private ensurePlugVisual(deviceId: string): PlugVisual | null {
    const dev = this.game.getDevice(deviceId);
    const placement = this.latestSnapshot.placements[deviceId];
    if (!dev || !placement) return null;

    const existing = this.plugVisuals.get(deviceId);
    if (existing && existing.mode === placement.mode) return existing;

    if (existing) {
      this.scene.remove(existing.root);
      existing.dispose();
    }

    const visual = buildPlugVisual(dev, placement.mode);
    this.plugVisuals.set(deviceId, visual);
    this.scene.add(visual.root);
    return visual;
  }

  /** Compute the exact world position, port outward vector, & desk state of a specific adapter port. */
  private getAdapterPortWorldPose(
    adapterId: string,
    portId: string
  ): {
    pos: THREE.Vector3;
    brickQuat: THREE.Quaternion;
    outwardNormal: THREE.Vector3;
    isSidewaysOnDesk: boolean;
  } | null {
    const port = this.game.getAdapterPort(adapterId, portId);
    const adPos = this.adapterTargetPos.get(adapterId);
    const adQuat = this.adapterTargetQuat.get(adapterId);
    if (!port || !adPos || !adQuat) return null;

    const isSidewaysOnDesk = this.isAdapterTreeRestingOnDesk(adapterId);

    const localOff = new THREE.Vector3(
      port.localOffset.x,
      port.localOffset.y,
      port.localOffset.z
    );
    const worldPortPos = localOff.applyQuaternion(adQuat).add(adPos);
    const localNormal = port.normal
      ? new THREE.Vector3(port.normal.x, port.normal.y, port.normal.z)
      : new THREE.Vector3(0, 1, 0);
    const outwardNormal = localNormal.applyQuaternion(adQuat).normalize();
    return { pos: worldPortPos, brickQuat: adQuat.clone(), outwardNormal, isSidewaysOnDesk };
  }

  private getRootRestingQuat(adapterId: string): THREE.Quaternion {
    return resolveRootRestingQuat(
      adapterId, this.latestSnapshot.adapters, (id) => this.game.getAdapter(id), this.deskRotations
    );
  }

  private isAdapterTreeRestingOnDesk(adapterId: string): boolean {
    let curr: string | null = adapterId;
    const visited = new Set<string>();
    while (curr && !visited.has(curr)) {
      visited.add(curr);
      if (this.dragState?.isDragging && this.dragState.kind === 'adapter' && this.dragState.id === curr) {
        return false;
      }
      const st: GameSnapshot['adapters'][string] | undefined = this.latestSnapshot.adapters[curr];
      if (!st) return true;
      if (st.socketId) return false;
      curr = st.hostAdapterId;
    }
    return true;
  }

  private isEntityInActiveDragSubtree(kind: 'device' | 'adapter', id: string): boolean {
    if (this.demoDrag) {
      if (this.demoDrag.kind === 'device') {
        return kind === 'device' && this.demoDrag.id === id;
      }
      const sub = this.game.getAdapterSubtree(this.demoDrag.id);
      return kind === 'adapter' ? sub.adapters.includes(id) : sub.devices.includes(id);
    }
    if (!this.dragState?.isDragging) return false;
    if (this.dragState.kind === 'device') {
      return kind === 'device' && this.dragState.id === id;
    }
    const sub = this.game.getAdapterSubtree(this.dragState.id);
    return kind === 'adapter' ? sub.adapters.includes(id) : sub.devices.includes(id);
  }

  /** Recursively update target poses for all descendants of a currently dragged adapter. */
  private syncDraggedAdapterDescendants(
    parentAdapterId: string,
    parentPos: THREE.Vector3,
    parentQuat: THREE.Quaternion,
    deltaOri: Orientation3D,
    prefixQuat?: THREE.Quaternion
  ): void {
    const parentDef = this.game.getAdapter(parentAdapterId);
    if (!parentDef) return;

    for (const port of parentDef.ports) {
      const occ = this.game.getAdapterPortOccupant(parentAdapterId, port.id);
      if (!occ) continue;

      const portOff = new THREE.Vector3(
        port.localOffset.x,
        port.localOffset.y,
        port.localOffset.z
      ).applyQuaternion(parentQuat);
      const childPos = parentPos.clone().add(portOff);

      if (occ.kind === 'device') {
        const guestPlacement = this.latestSnapshot.placements[occ.id];
        const guestVisual = this.plugVisuals.get(occ.id);
        if (guestPlacement && guestVisual) {
          const nextOri = multiplyOrientation(deltaOri, guestPlacement.orientation);
          this.plugTargetPos.set(occ.id, childPos);
          this.plugTargetQuat.set(occ.id, composeWorldQuat(nextOri, prefixQuat));
          guestVisual.setCableCompact(false);
        }
      } else {
        const childState = this.latestSnapshot.adapters[occ.id];
        const childVisual = this.adapterVisuals.get(occ.id);
        if (childState && childVisual) {
          const nextOri = multiplyOrientation(deltaOri, childState.orientation);
          const childQuat = composeWorldQuat(nextOri, prefixQuat);
          this.adapterTargetPos.set(occ.id, childPos);
          this.adapterTargetQuat.set(occ.id, childQuat);
          childVisual.prongsGroup.visible = false;
          this.syncDraggedAdapterDescendants(occ.id, childPos, childQuat, deltaOri, prefixQuat);
        }
      }
    }
  }

  private syncFromSnapshot(snap: GameSnapshot, immediate = false): void {
    this.deskRotations.clear();
    this.renderDirty = true;
    // 1. Update all reusable AC adapters in topological parent-before-child order!
    const syncedAdapters = new Set<string>();
    const syncAdapter = (adapterId: string): void => {
      if (syncedAdapters.has(adapterId)) return;
      const ad = this.game.getAdapter(adapterId);
      const adState = snap.adapters[adapterId];
      const visual = this.adapterVisuals.get(adapterId);
      if (!ad || !adState || !visual) return;

      if (adState.hostAdapterId && !syncedAdapters.has(adState.hostAdapterId)) {
        syncAdapter(adState.hostAdapterId);
      }
      syncedAdapters.add(adapterId);

      if (this.isEntityInActiveDragSubtree('adapter', adapterId)) return;

      // Hide unused adapters (not plugged into any socket/host) once the stage is cleared
      // so the clear showcase screenshot and result card stay clean and focused!
      const isUnusedAdapter = !adState.socketId && !adState.hostAdapterId;
      visual.root.visible = !(snap.isCleared && isUnusedAdapter);

      const oriQuat = orientationToQuaternion(adState.orientation);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();

      if (adState.socketId) {
        const sock = this.game.getSocket(adState.socketId);
        if (sock) {
          // Not evaluation.status: a collision replaces 'wrong_orientation' with 'conflict'.
          const isMisaligned = !this.game.isOrientationAccepted3D(sock, ad.pinType, adState.orientation);
          const n = sock.normal ?? { x: 0, y: 1, z: 0 };
          const slotOff = getSeatedAnchorOffset(
            sock.type,
            sock.supports3Pin,
            buildSocketBaseOrientation(n, sock.baseRotation ?? 0),
            ad.pinType
          );
          pos.set(
            sock.x + slotOff.x + (isMisaligned ? n.x * 0.28 : 0),
            sock.y + slotOff.y + (isMisaligned ? n.y * 0.28 : 0),
            sock.z + slotOff.z + (isMisaligned ? n.z * 0.28 : 0)
          );
          quat.copy(oriQuat);
          visual.prongsGroup.visible = isMisaligned;
        }
      } else if (adState.hostAdapterId && adState.hostPortId) {
        const portPose = this.getAdapterPortWorldPose(adState.hostAdapterId, adState.hostPortId);
        if (portPose) {
          const hostState = snap.adapters[adState.hostAdapterId];
          const hostPort = this.game.getAdapterPort(adState.hostAdapterId, adState.hostPortId);
          const isMisaligned =
            Boolean(hostState && hostPort) &&
            !this.game.isOrientationAcceptedByAdapterPort(
              hostPort!,
              hostState!.orientation,
              ad.pinType,
              adState.orientation
            );
          pos.copy(portPose.pos);
          if (hostPort && hostState) {
            const slotOff = getSeatedAnchorOffset(
              hostPort.type,
              hostPort.supports3Pin,
              multiplyOrientation(
                hostState.orientation,
                buildSocketBaseOrientation(hostPort.normal ?? { x: 0, y: 1, z: 0 }, hostPort.baseRotation ?? 0)
              ),
              ad.pinType
            );
            const offset = new THREE.Vector3(slotOff.x, slotOff.y, slotOff.z);
            if (portPose.isSidewaysOnDesk) offset.applyQuaternion(this.getRootRestingQuat(adState.hostAdapterId));
            pos.add(offset);
          }
          if (portPose.isSidewaysOnDesk) {
            quat.copy(composeWorldQuat(adState.orientation, this.getRootRestingQuat(adState.hostAdapterId)));
          } else {
            quat.copy(oriQuat);
          }
          if (isMisaligned) {
            pos.addScaledVector(portPose.outwardNormal, 0.24);
          }
          visual.prongsGroup.visible = isMisaligned;
        }
      } else {
        const restingQuat = getAdapterRestingQuat(ad.ports);
        const groundOff = getRestingGroundOffset(
          ad.boxes,
          adState.orientation,
          restingQuat === RESTING_BLANK_SIDE_QUAT ? 'x' : 'z'
        );
        pos.set(
          ad.homePosition.x,
          ad.homePosition.y + 0.004 + groundOff,
          ad.homePosition.z
        );
        quat.copy(composeWorldQuat(adState.orientation, restingQuat));
        visual.prongsGroup.visible = true;
      }

      this.adapterTargetPos.set(ad.id, pos);
      this.adapterTargetQuat.set(ad.id, quat);
      if (immediate) {
        visual.root.position.copy(pos);
        visual.root.quaternion.copy(quat);
      }
    };

    for (const ad of snap.stage.adapters) {
      syncAdapter(ad.id);
    }

    // 2. Update all devices (direct on strip, hosted inside any adapter port, or resting on desk!)
    for (const dev of snap.stage.devices) {
      const placement = snap.placements[dev.id];
      const visual = this.ensurePlugVisual(dev.id);
      if (!visual || !placement) continue;

      if (this.isEntityInActiveDragSubtree('device', dev.id)) continue;

      visual.root.visible = true;
      const oriQuat = orientationToQuaternion(placement.orientation);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();

      if (placement.socketId) {
        const socket = this.game.getSocket(placement.socketId);
        if (socket) {
          const n = socket.normal ?? { x: 0, y: 1, z: 0 };
          const devVariant = dev.variants[placement.mode];
          // Not evaluation.status: a collision replaces 'wrong_orientation' with 'conflict'.
          const isMisaligned =
            Boolean(devVariant) &&
            !this.game.isOrientationAccepted3D(socket, devVariant!.pinType, placement.orientation);
          const slotOff = devVariant
            ? getSeatedAnchorOffset(
                socket.type,
                socket.supports3Pin,
                buildSocketBaseOrientation(n, socket.baseRotation ?? 0),
                devVariant.pinType
              )
            : { x: 0, y: 0, z: 0 };
          pos.set(
            socket.x + slotOff.x + (isMisaligned ? n.x * 0.28 : 0),
            socket.y + slotOff.y + (isMisaligned ? n.y * 0.28 : 0),
            socket.z + slotOff.z + (isMisaligned ? n.z * 0.28 : 0)
          );
          quat.copy(oriQuat);
          visual.prongsGroup.visible = isMisaligned;
          visual.setCableCompact(false);
        }
      } else if (placement.hostAdapterId && placement.hostPortId) {
        const portPose = this.getAdapterPortWorldPose(placement.hostAdapterId, placement.hostPortId);
        if (portPose) {
          const hostState = snap.adapters[placement.hostAdapterId];
          const hostPort = this.game.getAdapterPort(placement.hostAdapterId, placement.hostPortId);
          const devVariant = dev.variants[placement.mode];
          const isMisaligned =
            Boolean(hostState && hostPort && devVariant) &&
            !this.game.isOrientationAcceptedByAdapterPort(
              hostPort!,
              hostState!.orientation,
              devVariant!.pinType,
              placement.orientation
            );
          pos.copy(portPose.pos);
          if (hostPort && hostState && devVariant) {
            const slotOff = getSeatedAnchorOffset(
              hostPort.type,
              hostPort.supports3Pin,
              multiplyOrientation(
                hostState.orientation,
                buildSocketBaseOrientation(hostPort.normal ?? { x: 0, y: 1, z: 0 }, hostPort.baseRotation ?? 0)
              ),
              devVariant.pinType
            );
            const offset = new THREE.Vector3(slotOff.x, slotOff.y, slotOff.z);
            if (portPose.isSidewaysOnDesk) offset.applyQuaternion(this.getRootRestingQuat(placement.hostAdapterId));
            pos.add(offset);
          }
          if (portPose.isSidewaysOnDesk) {
            quat.copy(composeWorldQuat(placement.orientation, this.getRootRestingQuat(placement.hostAdapterId)));
            visual.setCableCompact(true);
          } else {
            quat.copy(oriQuat);
            visual.setCableCompact(false);
          }
          if (isMisaligned) {
            pos.addScaledVector(portPose.outwardNormal, 0.22);
          }
          visual.prongsGroup.visible = isMisaligned;
        }
      } else {
        const devVariant = getActiveVariant(dev, placement.mode);
        const groundOff = getRestingGroundOffset(devVariant.boxes, placement.orientation);
        pos.set(
          dev.homePosition.x,
          dev.homePosition.y + 0.004 + groundOff,
          dev.homePosition.z
        );
        quat.copy(composeWorldQuat(placement.orientation, RESTING_SIDEWAYS_QUAT));
        visual.prongsGroup.visible = true;
        visual.setCableCompact(true);
      }

      this.plugTargetPos.set(dev.id, pos);
      this.plugTargetQuat.set(dev.id, quat);
      if (immediate) {
        visual.root.position.copy(pos);
        visual.root.quaternion.copy(quat);
      }
    }

    this.arrangeDesk(snap, immediate);
    this.updateSocketAndPortHighlights();
  }

  private arrangeDesk(snap: GameSnapshot, immediate: boolean): void {
    const pins: LocalBox = { cx: 0, cy: -0.17, cz: 0, w: 0.35, h: 0.34, d: 0.35, part: 'accent' };
    const adapterPart = (id: string, root: boolean): DeskLayoutPart | null => {
      const ad = this.game.getAdapter(id);
      const position = this.adapterTargetPos.get(id);
      const quaternion = this.adapterTargetQuat.get(id);
      if (!ad || !position || !quaternion) return null;
      const exposed = root || this.adapterVisuals.get(id)?.prongsGroup.visible;
      return { position, quaternion, boxes: [...ad.boxes.filter((box) => box.collidable !== false), ...(exposed ? [pins] : [])] };
    };
    const devicePart = (id: string, root: boolean, compact: boolean): DeskLayoutPart | null => {
      const dev = this.game.getDevice(id);
      const state = snap.placements[id];
      const position = this.plugTargetPos.get(id);
      const quaternion = this.plugTargetQuat.get(id);
      if (!dev || !state || !position || !quaternion) return null;
      const exposed = root || this.plugVisuals.get(id)?.prongsGroup.visible;
      return { position, quaternion, boxes: [...deskDeviceBoxes(getActiveVariant(dev, state.mode), compact), ...(exposed ? [pins] : [])] };
    };
    const occupied = getAllStripObstacles(snap.stage.strip)
      .filter((obstacle) => obstacle.id !== DESK_SURFACE_OBSTACLE_ID)
      .map((obstacle) => obstacle.box);
    for (const ad of snap.stage.adapters) {
      if (this.game.resolveAdapterWorldPose(ad.id).attached && !this.isEntityInActiveDragSubtree('adapter', ad.id)) {
        const part = adapterPart(ad.id, false);
        if (part) occupied.push(...deskPartBoxes(part));
      }
    }
    for (const dev of snap.stage.devices) {
      if (this.game.resolveDeviceWorldPose(dev.id).attached && !this.isEntityInActiveDragSubtree('device', dev.id)) {
        const part = devicePart(dev.id, false, false);
        if (part) occupied.push(...deskPartBoxes(part));
      }
    }

    const deskY = snap.stage.strip.deskY ?? -snap.stage.strip.height;
    const deskBounds = getDeskBounds(snap.stage);
    const place = (key: string, parts: DeskLayoutPart[], home: THREE.Vector3): void => {
      if (!parts.length) return;
      const oldRoot = parts[0].position.clone();
      const drop = this.pendingDeskDrop?.key === key ? this.pendingDeskDrop : null;
      if (drop) this.pendingDeskDrop = null;
      const resolvePreferred = drop
        ? (anchorBounds: typeof deskBounds, rotation: THREE.Quaternion, y: number): THREE.Vector3 | null => {
            const body = parts[0].boxes.find((box) => box.part === 'body');
            if (!body) return null;
            const offset = new THREE.Vector3(body.cx, body.cy, body.cz)
              .applyQuaternion(rotation.clone().multiply(parts[0].quaternion));
            const centerBounds = {
              minX: anchorBounds.minX + offset.x, maxX: anchorBounds.maxX + offset.x,
              minZ: anchorBounds.minZ + offset.z, maxZ: anchorBounds.maxZ + offset.z,
            };
            const center = getBoundedPointerPosition(
              this.camera, this.renderer.domElement.getBoundingClientRect(),
              drop.clientX, drop.clientY, y + offset.y, centerBounds,
            );
            return center?.sub(offset) ?? null;
          }
        : undefined;
      const layout = arrangeDeskAssembly(
        parts, this.deskPositions.get(key) ?? home, deskY, occupied, deskBounds, resolvePreferred,
      );
      this.deskPositions.set(key, layout.position.clone());
      occupied.push(...layout.boxes);
      for (const part of parts) {
        part.position.sub(oldRoot).applyQuaternion(layout.rotation).add(layout.position);
        part.quaternion.premultiply(layout.rotation);
      }
      if (key.startsWith('adapter:')) this.deskRotations.set(key.slice(8), layout.rotation);
    };
    for (const ad of snap.stage.adapters) {
      const state = snap.adapters[ad.id];
      if (!state || state.socketId || state.hostAdapterId || this.isEntityInActiveDragSubtree('adapter', ad.id)) continue;
      const subtree = this.game.getAdapterSubtree(ad.id);
      const root = adapterPart(ad.id, true);
      if (!root) continue;
      const parts = [root];
      for (const id of subtree.adapters) {
        if (id === ad.id || this.isEntityInActiveDragSubtree('adapter', id)) continue;
        const part = adapterPart(id, false);
        if (part) parts.push(part);
      }
      for (const id of subtree.devices) {
        if (this.isEntityInActiveDragSubtree('device', id)) continue;
        const part = devicePart(id, false, true);
        if (part) parts.push(part);
      }
      place(`adapter:${ad.id}`, parts, new THREE.Vector3(ad.homePosition.x, deskY, ad.homePosition.z));
    }
    for (const dev of snap.stage.devices) {
      const state = snap.placements[dev.id];
      if (!state || state.socketId || state.hostAdapterId || this.isEntityInActiveDragSubtree('device', dev.id)) continue;
      const part = devicePart(dev.id, true, true);
      if (part) place(`device:${dev.id}`, [part], new THREE.Vector3(dev.homePosition.x, deskY, dev.homePosition.z));
    }
    if (immediate) {
      for (const [id, visual] of this.adapterVisuals) {
        const pos = this.adapterTargetPos.get(id);
        const quat = this.adapterTargetQuat.get(id);
        if (pos && quat) { visual.root.position.copy(pos); visual.root.quaternion.copy(quat); }
      }
      for (const [id, visual] of this.plugVisuals) {
        const pos = this.plugTargetPos.get(id);
        const quat = this.plugTargetQuat.get(id);
        if (pos && quat) { visual.root.position.copy(pos); visual.root.quaternion.copy(quat); }
      }
    }
  }

  private updateSocketAndPortHighlights(): void {
    const snap = this.latestSnapshot;
    const dragging = this.dragState?.isDragging ? this.dragState : null;

    // 1. Power strip sockets
    for (const [socketId, sv] of this.stripVisual.sockets.entries()) {
      const occ = this.game.getSocketOccupant(socketId);
      if (dragging && dragging.hoverSocketId === socketId) {
        let isBad = false;
        if (dragging.kind === 'device') {
          const preview = this.game.previewDeviceOnSocket(dragging.id, socketId);
          isBad = preview.wouldCollide || preview.wrongOrientation;
        } else {
          const preview = this.game.previewAdapterOnSocket(dragging.id, socketId);
          isBad = preview.wouldCollide || preview.wrongOrientation;
        }
        sv.ringMat.color.setHex(isBad ? 0xef4444 : 0x22c55e);
        sv.ringMat.opacity = 0.92;
        continue;
      }

      const hintTarget = this.hintHighlight?.type === 'place' ? this.hintHighlight.target : null;
      if (hintTarget && 'socketId' in hintTarget && hintTarget.socketId === socketId) {
        sv.ringMat.color.setHex(0x22c55e);
        sv.ringMat.opacity = 1;
        continue;
      }

      if (dragging && !snap.isCleared) {
        const expectedType =
          dragging.kind === 'adapter' ? 'ac' : snap.placements[dragging.id]?.mode;
        const isFree = occ === null || (occ.kind === dragging.kind && occ.id === dragging.id);
        if (sv.socket.type === expectedType && isFree) {
          sv.ringMat.color.setHex(sv.socket.type === 'ac' ? 0x38bdf8 : 0x2563eb);
          sv.ringMat.opacity = 0.5;
          continue;
        }
      }
      sv.ringMat.opacity = 0;
    }

    // 2. Reusable adapter ports (glow per-port when dragging a compatible device or AC adapter!)
    for (const [adapterId, av] of this.adapterVisuals.entries()) {
      const adDef = this.game.getAdapter(adapterId);
      if (!adDef) continue;

      for (const port of adDef.ports) {
        const ringMat = av.portRingMats.get(port.id);
        if (!ringMat) continue;

        if (
          dragging &&
          dragging.hoverAdapterId === adapterId &&
          dragging.hoverPortId === port.id
        ) {
          let isBad = false;
          if (dragging.kind === 'device') {
            const preview = this.game.previewDeviceOnAdapter(dragging.id, adapterId, port.id);
            isBad = preview.wouldCollide || preview.wrongOrientation;
          } else {
            const preview = this.game.previewAdapterOnAdapter(dragging.id, adapterId, port.id);
            isBad = preview.wouldCollide || preview.wrongOrientation;
          }
          ringMat.color.setHex(isBad ? 0xef4444 : 0x22c55e);
          ringMat.opacity = 0.95;
          continue;
        }

        const hintTarget = this.hintHighlight?.type === 'place' ? this.hintHighlight.target : null;
        if (hintTarget && 'adapterId' in hintTarget &&
            hintTarget.adapterId === adapterId && hintTarget.portId === port.id) {
          ringMat.color.setHex(0x22c55e);
          ringMat.opacity = 1;
          continue;
        }

        if (dragging && !snap.isCleared) {
          const expectedType =
            dragging.kind === 'adapter' ? 'ac' : snap.placements[dragging.id]?.mode;
          const isSelfOrDesc =
            dragging.kind === 'adapter' && this.game.isDescendantAdapter(adapterId, dragging.id);
          const occ = this.game.getAdapterPortOccupant(adapterId, port.id);
          const isFree =
            occ === null || (occ.kind === dragging.kind && occ.id === dragging.id);
          if (!isSelfOrDesc && port.type === expectedType && isFree) {
            ringMat.color.setHex(port.type === 'ac' ? 0x38bdf8 : 0x2563eb);
            ringMat.opacity = 0.65;
            continue;
          }
        }
        ringMat.opacity = 0;
      }
    }
  }

  private screenToNdc(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    return this.pointerNdc;
  }

  private screenToDragPlane(clientX: number, clientY: number): THREE.Vector3 | null {
    const ndc = this.screenToNdc(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.dragPlane, out);
  }

  private findNearestDropTarget(
    id: string,
    kind: 'device' | 'adapter',
    worldPos: THREE.Vector3,
    clientX?: number,
    clientY?: number
  ): { socketId: string | null; adapterId: string | null; portId: string | null } {
    const expectedType =
      kind === 'adapter' ? 'ac' : this.latestSnapshot.placements[id]?.mode;
    if (!expectedType) return { socketId: null, adapterId: null, portId: null };

    const useScreen = typeof clientX === 'number' && typeof clientY === 'number';
    const rect = useScreen ? this.renderer.domElement.getBoundingClientRect() : null;
    const screenSnapRadius = rect ? computeScreenSnapRadius(rect.width, rect.height) : 0;

    const projectDist = (wx: number, wy: number, wz: number): number => {
      if (!useScreen || !rect) return Infinity;
      const v = new THREE.Vector3(wx, wy, wz).project(this.camera);
      if (v.z < -1 || v.z > 1) return Infinity;
      const sx = rect.left + (v.x * 0.5 + 0.5) * rect.width;
      const sy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
      return Math.hypot(clientX! - sx, clientY! - sy);
    };

    const sockets: SocketCandidate[] = [];
    for (const socket of this.latestSnapshot.stage.strip.sockets) {
      if (socket.type !== expectedType) continue;
      const occ = this.game.getSocketOccupant(socket.id);
      if (occ && !(occ.kind === kind && occ.id === id)) continue;

      const n = socket.normal ?? { x: 0, y: 1, z: 0 };
      sockets.push({
        id: socket.id,
        x: socket.x + n.x * 0.28,
        y: socket.y + n.y * 0.28,
        z: socket.z + n.z * 0.28,
      });
    }

    const adapterPorts: AdapterPortCandidate[] = [];
    for (const ad of this.latestSnapshot.stage.adapters) {
      if (kind === 'adapter' && this.game.isDescendantAdapter(ad.id, id)) continue;

      for (const port of ad.ports) {
        if (port.type !== expectedType) continue;
        const occ = this.game.getAdapterPortOccupant(ad.id, port.id);
        if (occ && !(occ.kind === kind && occ.id === id)) continue;

        const portPose = this.getAdapterPortWorldPose(ad.id, port.id);
        if (!portPose) continue;
        adapterPorts.push({
          adapterId: ad.id,
          portId: port.id,
          x: portPose.pos.x,
          y: portPose.pos.y,
          z: portPose.pos.z,
          normalY: portPose.outwardNormal.y,
        });
      }
    }

    const deskY = this.latestSnapshot.stage.strip.deskY ?? -this.latestSnapshot.stage.strip.height;
    return selectNearestDropTarget({
      worldX: worldPos.x,
      worldZ: worldPos.z,
      deskY,
      useScreen,
      screenSnapRadius,
      xzSocketSnapRadius: SNAP_RADIUS,
      xzAdapterSnapRadius: ADAPTER_PORT_SNAP_RADIUS,
      projectDist,
      sockets,
      adapterPorts,
    });
  }

  private showGhost(
    key: string,
    buildFn: () => { root: THREE.Group; material: THREE.MeshBasicMaterial; dispose: () => void },
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    isBad: boolean
  ): void {
    if (!this.ghostVisual || this.ghostVisual.key !== key) {
      this.hideGhost();
      const built = buildFn();
      this.ghostVisual = { key, ...built };
      this.scene.add(built.root);
    }
    this.ghostVisual.material.color.setHex(isBad ? 0xef4444 : 0x22c55e);
    this.ghostVisual.root.visible = true;
    this.ghostVisual.root.position.copy(pos);
    this.ghostVisual.root.quaternion.copy(quat);
    this.renderDirty = true;
  }

  private showHintGhost(hint: Extract<HintResult, { type: 'place' }>): void {
    const device = hint.kind === 'device' ? this.game.getDevice(hint.id) : undefined;
    const adapter = hint.kind === 'adapter' ? this.game.getAdapter(hint.id) : undefined;
    const placement = this.latestSnapshot.placements[hint.id];
    const variant = device && placement ? device.variants[placement.mode] : undefined;
    const pinType = variant?.pinType ?? adapter?.pinType;
    if (!pinType) {
      console.error('Cannot render hint ghost for missing part:', hint.id);
      return;
    }

    let position: THREE.Vector3;
    let quaternion = orientationToQuaternion(hint.orientation);
    if ('socketId' in hint.target) {
      const socket = this.game.getSocket(hint.target.socketId);
      if (!socket) {
        console.error('Cannot render hint ghost for missing socket:', hint.target.socketId);
        return;
      }
      const anchor = getSocketSeatedAnchor(socket, pinType);
      position = new THREE.Vector3(anchor.x, anchor.y, anchor.z);
    } else {
      const { adapterId, portId } = hint.target;
      const port = this.game.getAdapterPort(adapterId, portId);
      const host = this.latestSnapshot.adapters[adapterId];
      const pose = this.getAdapterPortWorldPose(adapterId, portId);
      if (!port || !host || !pose) {
        console.error('Cannot render hint ghost for missing adapter port:', adapterId, portId);
        return;
      }
      const base = getAdapterPortExpectedOrientation(port, host.orientation);
      const offset = getSeatedAnchorOffset(port.type, port.supports3Pin, base, pinType);
      position = pose.pos.clone().add(new THREE.Vector3(offset.x, offset.y, offset.z));
      if (pose.isSidewaysOnDesk) quaternion = composeWorldQuat(hint.orientation, this.getRootRestingQuat(adapterId));
    }

    // pinType is only set when either the device placement or the adapter exists.
    const visual = device ? buildGhostVisual(device, placement.mode) : buildAdapterGhostVisual(adapter!);
    visual.root.position.copy(position);
    visual.root.quaternion.copy(quaternion);
    visual.root.visible = !this.dragState?.isDragging;
    this.hintGhostVisual = visual;
    this.scene.add(visual.root);
  }

  private hideHintGhost(): void {
    if (!this.hintGhostVisual) return;
    this.scene.remove(this.hintGhostVisual.root);
    this.hintGhostVisual.dispose();
    this.hintGhostVisual = null;
    this.renderDirty = true;
  }

  private hideGhost(): void {
    if (!this.ghostVisual) return;
    this.scene.remove(this.ghostVisual.root);
    this.ghostVisual.dispose();
    this.ghostVisual = null;
    this.renderDirty = true;
  }

  private updateDraggingVisual(clientX: number, clientY: number): void {
    if (!this.dragState) return;
    this.dragState.clientX = clientX;
    this.dragState.clientY = clientY;
    if (this.hintGhostVisual?.root.visible) {
      this.hintGhostVisual.root.visible = false;
      this.renderDirty = true;
    }
    const bounds = getDeskBounds(this.latestSnapshot.stage);
    const clampToDesk = (position: THREE.Vector3): void => {
      position.x = THREE.MathUtils.clamp(position.x, bounds.minX, bounds.maxX);
      position.z = THREE.MathUtils.clamp(position.z, bounds.minZ, bounds.maxZ);
    };
    const rect = this.renderer.domElement.getBoundingClientRect();
    const { id, kind } = this.dragState;
    const adapter = kind === 'adapter' ? this.game.getAdapter(id) : undefined;
    const device = kind === 'device' ? this.game.getDevice(id) : undefined;
    const state = kind === 'adapter' ? this.latestSnapshot.adapters[id] : this.latestSnapshot.placements[id];
    if (!state || (!adapter && !device)) return;
    const variant = device && 'mode' in state ? getActiveVariant(device, state.mode) : undefined;
    const body = adapter?.boxes[0] ?? variant?.boxes.find((box) => box.part === 'body');
    const center = body
      ? new THREE.Vector3(body.cx, body.cy, body.cz)
      : new THREE.Vector3(0, kind === 'adapter' ? 0.4 : 0.35, 0);
    const heldOrientation = adapter
      ? alignOrientationToNormal(state.orientation, { x: 0, y: 1, z: 0 })
      : state.orientation;
    const heldOffset = center.clone().applyQuaternion(orientationToQuaternion(heldOrientation));
    const deskY = this.latestSnapshot.stage.strip.deskY ?? -this.latestSnapshot.stage.strip.height;
    const dragY = Math.max(deskY + 0.1, Math.min(0.48, this.camera.position.y - heldOffset.y - 0.1));
    const offsetBounds = (offset: THREE.Vector3) => ({
      minX: bounds.minX + offset.x, maxX: bounds.maxX + offset.x,
      minZ: bounds.minZ + offset.z, maxZ: bounds.maxZ + offset.z,
    });
    const heldCenter = getBoundedPointerPosition(
      this.camera, rect, clientX, clientY, dragY + heldOffset.y, offsetBounds(heldOffset),
    );
    const hitPos = heldCenter?.sub(heldOffset);
    if (!hitPos) return;
    const restingOrientation = state.socketId || state.hostAdapterId
      ? alignOrientationToNormal(state.orientation, { x: 0, y: 1, z: 0 })
      : state.orientation;
    const restingPrefix = adapter ? getAdapterRestingQuat(adapter.ports) : RESTING_SIDEWAYS_QUAT;
    const restingOffset = center.clone().applyQuaternion(composeWorldQuat(restingOrientation, restingPrefix));
    const restingBoxes = adapter?.boxes ?? variant!.boxes;
    const restingY = deskY + 0.004 + getRestingGroundOffset(
      restingBoxes, restingOrientation, restingPrefix === RESTING_BLANK_SIDE_QUAT ? 'x' : 'z',
    );
    const deskCenter = getBoundedPointerPosition(
      this.camera, rect, clientX, clientY, restingY + restingOffset.y, offsetBounds(restingOffset),
    );
    this.dragState.worldPos.copy(deskCenter ? deskCenter.sub(restingOffset) : hitPos);
    const { socketId, adapterId, portId } = this.findNearestDropTarget(
      id,
      kind,
      hitPos,
      clientX,
      clientY
    );
    this.dragState.hoverSocketId = socketId;
    this.dragState.hoverAdapterId = adapterId;
    this.dragState.hoverPortId = portId;

    if (kind === 'device') {
      const dev = this.game.getDevice(id);
      const placement = this.latestSnapshot.placements[id];
      const visual = this.ensurePlugVisual(id);
      if (!dev || !placement || !visual) return;

      const targetPos = new THREE.Vector3();
      let targetQuat = orientationToQuaternion(placement.orientation);

      if (socketId) {
        const sock = this.game.getSocket(socketId)!;
        const n = sock.normal ?? { x: 0, y: 1, z: 0 };
        const alignedOri = alignOrientationToNormal(placement.orientation, n);
        targetQuat = orientationToQuaternion(alignedOri);
        targetPos.set(
          THREE.MathUtils.lerp(hitPos.x, sock.x, 0.58),
          Math.max(0.44, sock.y + 0.44),
          THREE.MathUtils.lerp(hitPos.z, sock.z, 0.58)
        );
        const preview = this.game.previewDeviceOnSocket(id, socketId, alignedOri);
        const isBad = preview.wouldCollide || preview.wrongOrientation;
        const offset = preview.wrongOrientation ? 0.28 : 0.01;
        this.showGhost(
          `dev:${id}:${placement.mode}`,
          () => buildGhostVisual(dev, placement.mode),
          new THREE.Vector3(sock.x + n.x * offset, sock.y + n.y * offset, sock.z + n.z * offset),
          targetQuat,
          isBad
        );
      } else if (adapterId && portId) {
        const port = this.game.getAdapterPort(adapterId, portId)!;
        const hostState = this.latestSnapshot.adapters[adapterId]!;
        const portPose = this.getAdapterPortWorldPose(adapterId, portId)!;
        const portNormal = getAdapterPortWorldNormal(port, hostState.orientation);
        const alignedOri = alignOrientationToNormal(placement.orientation, portNormal);
        const preview = this.game.previewDeviceOnAdapter(id, adapterId, portId);
        const isBad = preview.wouldCollide || preview.wrongOrientation;
        const ghostQuat = composeWorldQuat(
          alignedOri,
          portPose.isSidewaysOnDesk ? this.getRootRestingQuat(adapterId) : undefined
        );
        targetQuat = ghostQuat;
        targetPos.set(
          THREE.MathUtils.lerp(hitPos.x, portPose.pos.x, 0.55),
          Math.max(0.45, portPose.pos.y + 0.35),
          THREE.MathUtils.lerp(hitPos.z, portPose.pos.z, 0.55)
        );
        const ghostPos = portPose.pos.clone();
        if (preview.wrongOrientation) {
          ghostPos.addScaledVector(portPose.outwardNormal, 0.22);
        }
        this.showGhost(
          `dev:${id}:${placement.mode}`,
          () => buildGhostVisual(dev, placement.mode),
          ghostPos,
          ghostQuat,
          isBad
        );
      } else {
        targetPos.set(hitPos.x, dragY, hitPos.z);
        this.hideGhost();
      }

      visual.root.visible = true;
      visual.prongsGroup.visible = true;
      visual.setCableCompact(false);
      clampToDesk(targetPos);
      this.plugTargetPos.set(id, targetPos);
      this.plugTargetQuat.set(id, targetQuat);
    } else {
      // Dragging a reusable AC adapter (carrying its entire hosted subtree smoothly with it!)
      const ad = this.game.getAdapter(id);
      const adState = this.latestSnapshot.adapters[id];
      const visual = this.adapterVisuals.get(id);
      if (!ad || !adState || !visual) return;

      const targetPos = new THREE.Vector3();
      let alignedOri = alignOrientationToNormal(adState.orientation, { x: 0, y: 1, z: 0 });
      let targetQuat = orientationToQuaternion(alignedOri);
      let prefixQuat: THREE.Quaternion | undefined;

      if (socketId) {
        const hoverSock = this.game.getSocket(socketId)!;
        const n = hoverSock.normal ?? { x: 0, y: 1, z: 0 };
        alignedOri = alignOrientationToNormal(adState.orientation, n);
        targetQuat = orientationToQuaternion(alignedOri);
        targetPos.set(
          THREE.MathUtils.lerp(hitPos.x, hoverSock.x, 0.58),
          Math.max(0.44, hoverSock.y + 0.44),
          THREE.MathUtils.lerp(hitPos.z, hoverSock.z, 0.58)
        );
        const preview = this.game.previewAdapterOnSocket(id, hoverSock.id);
        const offset = preview.wrongOrientation ? 0.28 : 0.01;
        this.showGhost(
          `ad:${id}`,
          () => buildAdapterGhostVisual(ad),
          new THREE.Vector3(
            hoverSock.x + n.x * offset,
            hoverSock.y + n.y * offset,
            hoverSock.z + n.z * offset
          ),
          targetQuat,
          preview.wouldCollide || preview.wrongOrientation
        );
      } else if (adapterId && portId) {
        const port = this.game.getAdapterPort(adapterId, portId)!;
        const hostState = this.latestSnapshot.adapters[adapterId]!;
        const portPose = this.getAdapterPortWorldPose(adapterId, portId)!;
        const portNormal = getAdapterPortWorldNormal(port, hostState.orientation);
        alignedOri = alignOrientationToNormal(adState.orientation, portNormal);
        const preview = this.game.previewAdapterOnAdapter(id, adapterId, portId);
        prefixQuat = portPose.isSidewaysOnDesk ? this.getRootRestingQuat(adapterId) : undefined;
        const ghostQuat = composeWorldQuat(alignedOri, prefixQuat);
        targetQuat = ghostQuat;
        targetPos.set(
          THREE.MathUtils.lerp(hitPos.x, portPose.pos.x, 0.55),
          Math.max(0.45, portPose.pos.y + 0.35),
          THREE.MathUtils.lerp(hitPos.z, portPose.pos.z, 0.55)
        );
        const ghostPos = portPose.pos.clone();
        if (preview.wrongOrientation) {
          ghostPos.addScaledVector(portPose.outwardNormal, 0.24);
        }
        this.showGhost(
          `ad:${id}`,
          () => buildAdapterGhostVisual(ad),
          ghostPos,
          ghostQuat,
          preview.wouldCollide || preview.wrongOrientation
        );
      } else {
        targetPos.set(hitPos.x, dragY, hitPos.z);
        this.hideGhost();
      }

      visual.prongsGroup.visible = true;
      clampToDesk(targetPos);
      this.adapterTargetPos.set(id, targetPos);
      this.adapterTargetQuat.set(id, targetQuat);

      const deltaOri = multiplyOrientation(alignedOri, transposeOrientation(adState.orientation));
      this.syncDraggedAdapterDescendants(id, targetPos, targetQuat, deltaOri, prefixQuat);
    }

    this.updateSocketAndPortHighlights();
  }

  private finishDrag(): void {
    if (!this.dragState) return;
    const { id, kind, hoverSocketId, hoverAdapterId, hoverPortId, worldPos, clientX, clientY } = this.dragState;
    if (!hoverSocketId && !hoverAdapterId) {
      this.deskPositions.set(`${kind}:${id}`, worldPos.clone());
      this.pendingDeskDrop = { key: `${kind}:${id}`, clientX, clientY };
    }
    this.dragState = null;
    this.hideGhost();
    if (this.hintGhostVisual) {
      this.hintGhostVisual.root.visible = true;
      this.renderDirty = true;
    }

    if (kind === 'device') {
      const p = this.latestSnapshot.placements[id];
      if (hoverAdapterId && hoverPortId) {
        if (p?.hostAdapterId === hoverAdapterId && p?.hostPortId === hoverPortId) {
          this.syncFromSnapshot(this.latestSnapshot, false);
          this.pendingDeskDrop = null;
          return;
        }
        this.game.placeDeviceOnAdapter(id, hoverAdapterId, hoverPortId);
      } else if (hoverSocketId) {
        if (p?.socketId === hoverSocketId) {
          this.syncFromSnapshot(this.latestSnapshot, false);
          return;
        }
        this.game.placeDevice(id, hoverSocketId);
      } else {
        this.game.unplugDevice(id);
      }
    } else {
      const ad = this.latestSnapshot.adapters[id];
      if (hoverAdapterId && hoverPortId) {
        if (ad?.hostAdapterId === hoverAdapterId && ad?.hostPortId === hoverPortId) {
          this.syncFromSnapshot(this.latestSnapshot, false);
          return;
        }
        this.game.placeAdapterOnAdapter(id, hoverAdapterId, hoverPortId);
      } else if (hoverSocketId) {
        if (ad?.socketId === hoverSocketId) {
          this.syncFromSnapshot(this.latestSnapshot, false);
          return;
        }
        this.game.placeAdapter(id, hoverSocketId);
      } else {
        this.game.unplugAdapter(id);
      }
    }

    this.syncFromSnapshot(this.latestSnapshot, false);
  }

  private onTouchEndBlockZoom = (e: TouchEvent): void => {
    // Block iOS/iPadOS Safari double-tap zoom on the WebGL canvas without affecting PointerEvents
    if (e.touches.length === 0) {
      e.preventDefault();
    }
  };

  private onContextRestored = (): void => {
    this.shadowDirty = true;
    this.renderDirty = true;
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.style.touchAction = 'none';

    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('touchend', this.onTouchEndBlockZoom, { passive: false });
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('resize', this.resize);
    window.addEventListener('orientationchange', this.resize);
    window.visualViewport?.addEventListener('resize', this.resize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }
  }

  private pickSceneObject(clientX: number, clientY: number): { kind: 'device' | 'adapter'; id: string } | null {
    const ndc = this.screenToNdc(clientX, clientY);
    this.raycaster.setFromCamera(ndc, this.camera);

    const pickables: THREE.Object3D[] = [];
    for (const v of this.plugVisuals.values()) if (v.root.visible) pickables.push(v.root);
    for (const a of this.adapterVisuals.values()) if (a.root.visible) pickables.push(a.root);

    const hits = this.raycaster
      .intersectObjects(pickables, true)
      .filter((h) => {
        let object: THREE.Object3D | null = h.object;
        while (object) {
          if (!object.visible || object.userData.isOutline) return false;
          object = object.parent;
        }
        return true;
      });

    if (hits.length === 0) return null;

    type HitMeta = {
      kind?: string;
      deviceId?: string;
      adapterId?: string;
      isUsbGrabTarget?: boolean;
    };

    const first = hits[0];
    const firstData = first.object.userData as HitMeta;

    // Prioritize a hosted USB connector when the ray brushes past its host charger brick's edge/rim!
    if (firstData.kind === 'adapter' && firstData.adapterId) {
      for (const h of hits) {
        if (h.distance - first.distance > 0.72) break;
        const d = h.object.userData as HitMeta;
        if (d.deviceId) {
          const p = this.latestSnapshot.placements[d.deviceId];
          if (p?.hostAdapterId === firstData.adapterId || d.isUsbGrabTarget) {
            return { kind: 'device', id: d.deviceId };
          }
        }
      }
      return { kind: 'adapter', id: firstData.adapterId };
    }

    if (firstData.deviceId) {
      return { kind: 'device', id: firstData.deviceId };
    }
    return null;
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    if (this.interactionLocked || this.latestSnapshot.isCleared) return;
    const picked = this.pickSceneObject(e.clientX, e.clientY);
    if (!picked) return;
    if (picked.kind === 'adapter') this.game.rotateAdapter(picked.id);
    else this.game.rotateDevice(picked.id);
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.cameraTransition) return;

    if (e.button === 1 && e.pointerType === 'mouse') {
      e.preventDefault();
      if (this.cameraLocked) return;
      this.orbitState = {
        pointerId: e.pointerId,
        lastX: e.clientX,
        lastY: e.clientY,
        mode: 'pan',
      };
      this.renderer.domElement.style.cursor = 'move';
      return;
    }

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    if (!this.interactionLocked && !this.latestSnapshot.isCleared) {
      const picked = this.pickSceneObject(e.clientX, e.clientY);
      if (picked) {
        const hitPos = this.screenToDragPlane(e.clientX, e.clientY) ?? new THREE.Vector3();
        this.dragState = {
          id: picked.id,
          kind: picked.kind,
          pointerId: e.pointerId,
          startClientX: e.clientX,
          startClientY: e.clientY,
          isDragging: false,
          hoverSocketId: null,
          hoverAdapterId: null,
          hoverPortId: null,
          worldPos: hitPos,
          clientX: e.clientX,
          clientY: e.clientY,
        };
        return;
      }
    }

    if (this.cameraLocked) return;

    this.orbitState = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      mode: 'orbit',
    };
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.dragState && e.pointerId === this.dragState.pointerId) {
      if (!this.dragState.isDragging) {
        const dist = Math.hypot(
          e.clientX - this.dragState.startClientX,
          e.clientY - this.dragState.startClientY
        );
        if (dist >= DRAG_THRESHOLD_PX) {
          this.dragState.isDragging = true;
          if (this.dragState.kind === 'adapter') this.game.selectAdapter(this.dragState.id);
          else this.game.selectDevice(this.dragState.id);
        }
      }
      if (this.dragState.isDragging) {
        this.hoveredTarget = null;
        this.renderer.domElement.style.cursor = 'grabbing';
        this.updateDraggingVisual(e.clientX, e.clientY);
      }
      return;
    }

    if (this.orbitState && e.pointerId === this.orbitState.pointerId) {
      if (this.cameraTransition || this.cameraLocked) {
        this.orbitState = null;
        return;
      }
      const dx = e.clientX - this.orbitState.lastX;
      const dy = e.clientY - this.orbitState.lastY;
      this.orbitState.lastX = e.clientX;
      this.orbitState.lastY = e.clientY;

      if (this.orbitState.mode === 'pan') {
        const viewH = Math.max(1, this.lastViewportH || this.container.clientHeight);
        const worldPerPx =
          (2 * this.currentDistance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) /
          viewH;
        const right = new THREE.Vector3();
        const up = new THREE.Vector3();
        const forward = new THREE.Vector3();
        this.camera.matrixWorld.extractBasis(right, up, forward);
        this.targetCameraTarget.addScaledVector(right, -dx * worldPerPx);
        this.targetCameraTarget.addScaledVector(up, dy * worldPerPx);
      } else {
        this.targetAzimuth -= dx * 0.0075;
        this.targetPolar = THREE.MathUtils.clamp(this.targetPolar - dy * 0.0065, 0.04, 1.48);
      }
      return;
    }

    if (!this.interactionLocked && !this.latestSnapshot.isCleared) {
      const hovered = this.pickSceneObject(e.clientX, e.clientY);
      this.hoveredTarget = hovered;
      this.renderer.domElement.style.cursor = hovered ? 'grab' : 'default';
    } else {
      this.hoveredTarget = null;
      this.renderer.domElement.style.cursor = 'default';
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.dragState && e.pointerId === this.dragState.pointerId) {
      this.renderer.domElement.style.cursor = 'default';
      if (this.dragState.isDragging) {
        this.finishDrag();
      } else {
        const { id, kind } = this.dragState;
        this.dragState = null;
        if (kind === 'adapter') this.game.rotateAdapter(id);
        else this.game.rotateDevice(id);
      }
      return;
    }

    if (this.orbitState && e.pointerId === this.orbitState.pointerId) {
      if (this.orbitState.mode === 'pan') {
        this.renderer.domElement.style.cursor = 'default';
      }
      this.orbitState = null;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (this.cameraLocked) return;
    this.zoomBy(e.deltaY * 0.007);
  };

  public resize = (): void => {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(Math.round(rect.width), 1);
    const h = Math.max(Math.round(rect.height), 1);
    this.lastViewportW = w;
    this.lastViewportH = h;
    const aspect = w / h;
    this.camera.aspect = aspect;

    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const fitByHeight = 4.0 / tanHalfFov;
    const fitByWidth = 2.85 / (tanHalfFov * aspect);
    const nextBase = THREE.MathUtils.clamp(Math.max(fitByHeight, fitByWidth), 10.8, 19.5);

    const wasAtBase = Math.abs(this.targetDistance - this.baseDistance) < 0.05;
    this.baseDistance = nextBase;
    if (wasAtBase) {
      this.targetDistance = nextBase;
      this.currentDistance = nextBase;
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderDirty = true;
  };

  private updateCameraTransform(immediate = false, nowMs = performance.now()): void {
    if (this.cameraTransition && !immediate) {
      const tr = this.cameraTransition;
      const rawT = THREE.MathUtils.clamp((nowMs - tr.startTime) / tr.durationMs, 0, 1);
      const t = 1 - Math.pow(1 - rawT, 3);

      this.currentAzimuth = THREE.MathUtils.lerp(tr.fromAzimuth, tr.toAzimuth, t);
      this.currentPolar = THREE.MathUtils.lerp(tr.fromPolar, tr.toPolar, t);
      this.currentDistance = THREE.MathUtils.lerp(tr.fromDistance, tr.toDistance, t);
      this.cameraTarget.lerpVectors(tr.fromTarget, tr.toTarget, t);

      this.targetAzimuth = this.currentAzimuth;
      this.targetPolar = this.currentPolar;
      this.targetDistance = this.currentDistance;
      this.targetCameraTarget.copy(this.cameraTarget);

      if (rawT >= 1) {
        const done = tr.onComplete;
        this.cameraTransition = null;
        if (done) {
          this.applyCameraPosition();
          done();
        }
      }
    } else {
      const k = immediate ? 1 : this.cameraOpeningSpeed ? 0.34 : 0.14;
      this.currentAzimuth = THREE.MathUtils.lerp(this.currentAzimuth, this.targetAzimuth, k);
      this.currentPolar = THREE.MathUtils.lerp(this.currentPolar, this.targetPolar, k);
      this.currentDistance = THREE.MathUtils.lerp(this.currentDistance, this.targetDistance, k);
      this.cameraTarget.lerp(this.targetCameraTarget, k);
    }

    this.applyCameraPosition();
  }

  private applyCameraPosition(): void {
    const sinP = Math.sin(this.currentPolar);
    const x = this.cameraTarget.x + this.currentDistance * sinP * Math.sin(this.currentAzimuth);
    const y = this.cameraTarget.y + this.currentDistance * Math.cos(this.currentPolar);
    const z = this.cameraTarget.z + this.currentDistance * sinP * Math.cos(this.currentAzimuth);

    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.cameraTarget);
  }

  private startLoop(): void {
    const tick = (now: number): void => {
      this.rafId = requestAnimationFrame(tick);
      const cw = Math.round(this.container.clientWidth);
      const ch = Math.round(this.container.clientHeight);
      if (cw > 0 && ch > 0 && (cw !== this.lastViewportW || ch !== this.lastViewportH)) {
        this.resize();
        this.renderDirty = true;
      }
      const dtMs = Math.min(now - this.lastFrameTime, 100);
      this.lastFrameTime = now;
      this.elapsedClock += dtMs * 0.001;

      this.game.tick(dtMs);
      if (this.titleOrbitEnabled && !this.cameraTransition) {
        this.targetAzimuth += (dtMs / 1000) * 0.14;
      }

      this.updateCameraTransform(false, now);
      const camMoved =
        Number.isNaN(this.lastCamX) ||
        Math.abs(this.camera.position.x - this.lastCamX) > 1e-4 ||
        Math.abs(this.camera.position.y - this.lastCamY) > 1e-4 ||
        Math.abs(this.camera.position.z - this.lastCamZ) > 1e-4 ||
        Math.abs(this.cameraTarget.x - this.lastTargetX) > 1e-4 ||
        Math.abs(this.cameraTarget.y - this.lastTargetY) > 1e-4 ||
        Math.abs(this.cameraTarget.z - this.lastTargetZ) > 1e-4;
      if (camMoved) {
        this.lastCamX = this.camera.position.x;
        this.lastCamY = this.camera.position.y;
        this.lastCamZ = this.camera.position.z;
        this.lastTargetX = this.cameraTarget.x;
        this.lastTargetY = this.cameraTarget.y;
        this.lastTargetZ = this.cameraTarget.z;
      }

      if (this.onFrameTick) {
        this.onFrameTick(this.game.getElapsedMs());
      }

      const smooth = 1 - Math.exp(-dtMs * 0.02);
      const dragSmooth = 1 - Math.exp(-dtMs * 0.036);
      const snap = this.latestSnapshot;
      const deskY = snap.stage.strip.deskY ?? -snap.stage.strip.height;
      let anyTransformMoved = Boolean(this.dragState?.isDragging || this.demoDrag || this.popAnim.size > 0);
      let anyShadowMoved = Boolean(this.dragState?.isDragging || this.demoDrag);
      let anyHighlightAnimated = false;

      for (const [adapterId, visual] of this.adapterVisuals.entries()) {
        const isDragged = this.isEntityInActiveDragSubtree('adapter', adapterId);
        const alpha = isDragged ? dragSmooth : smooth;
        const tPos = this.adapterTargetPos.get(adapterId);
        const tQuat = this.adapterTargetQuat.get(adapterId);

        if (tPos) {
          const distSq = visual.root.position.distanceToSquared(tPos);
          if (distSq > 1e-6) {
            visual.root.position.lerp(tPos, alpha);
            anyTransformMoved = true;
            if (distSq > 4e-4) anyShadowMoved = true;
          }
        }
        if (tQuat) {
          const ang = visual.root.quaternion.angleTo(tQuat);
          if (ang > 1e-4) {
            visual.root.quaternion.slerp(tQuat, alpha);
            anyTransformMoved = true;
            if (ang > 0.015) anyShadowMoved = true;
          }
        }

        const ev = snap.evaluation.adapters[adapterId];
        const isConflict =
          !isDragged && (ev?.status === 'conflict' || ev?.status === 'wrong_orientation');
        const isDemoHi =
          this.demoHighlight?.kind === 'adapter' && this.demoHighlight.id === adapterId;
        const isHintHi =
          this.hintHighlight?.kind === 'adapter' && this.hintHighlight.id === adapterId;
        const isHovered =
          !isDragged &&
          this.hoveredTarget?.kind === 'adapter' &&
          this.hoveredTarget.id === adapterId;
        const isBuried =
          (!this.isAdapterTreeRestingOnDesk(adapterId) && visual.root.position.y < deskY - 0.02) ||
          Boolean(ev?.collidingWith.includes(DESK_SURFACE_OBSTACLE_ID));
        const popKey = `adapter:${adapterId}`;
        const nextHiKey =
          isConflict || isBuried
            ? `conflict:${isBuried ? 1 : 0}`
            : isDragged || isDemoHi
              ? 'selected'
              : isHintHi
                ? 'hint'
              : isHovered
                ? 'hover'
                : 'none';
        if (isConflict || isBuried) {
          visual.setHighlight('conflict', this.elapsedClock, isBuried);
          anyHighlightAnimated = true;
          this.lastHighlightKey.set(popKey, nextHiKey);
        } else if (this.lastHighlightKey.get(popKey) !== nextHiKey) {
          if (isDragged || isDemoHi) visual.setHighlight('selected', this.elapsedClock, false);
          else if (isHintHi) visual.setHighlight('hint', this.elapsedClock, false);
          else if (isHovered) visual.setHighlight('hover', this.elapsedClock, false);
          else visual.setHighlight('none', 0, false);
          this.lastHighlightKey.set(popKey, nextHiKey);
          this.renderDirty = true;
        }

        const pop = this.popAnim.get(popKey);
        if (pop !== undefined && pop > 0) {
          const nextPop = Math.max(0, pop - dtMs * 0.0055);
          this.popAnim.set(popKey, nextPop);
          const bounce = 1 + Math.sin(nextPop * Math.PI) * 0.09;
          visual.root.scale.set(bounce, (1 / bounce) * 0.5 + 0.5, bounce);
          anyTransformMoved = true;
          if (nextPop === 0) {
            visual.root.scale.setScalar(1);
            this.popAnim.delete(popKey);
            this.shadowDirty = true;
          }
        }
      }

      for (const [deviceId, visual] of this.plugVisuals.entries()) {
        if (!visual.root.visible) continue;
        const isDragged = this.isEntityInActiveDragSubtree('device', deviceId);
        const alpha = isDragged ? dragSmooth : smooth;
        const tPos = this.plugTargetPos.get(deviceId);
        const tQuat = this.plugTargetQuat.get(deviceId);

        if (tPos) {
          const distSq = visual.root.position.distanceToSquared(tPos);
          if (distSq > 1e-6) {
            visual.root.position.lerp(tPos, alpha);
            anyTransformMoved = true;
            if (distSq > 4e-4) anyShadowMoved = true;
          }
        }
        if (tQuat) {
          const ang = visual.root.quaternion.angleTo(tQuat);
          if (ang > 1e-4) {
            visual.root.quaternion.slerp(tQuat, alpha);
            anyTransformMoved = true;
            if (ang > 0.015) anyShadowMoved = true;
          }
        }

        const evalItem = snap.evaluation.devices[deviceId];
        const isConflict =
          !isDragged &&
          (evalItem?.status === 'conflict' ||
            evalItem?.status === 'wrong_orientation');

        const isDemoHi =
          this.demoHighlight?.kind === 'device' && this.demoHighlight.id === deviceId;
        const isHintHi =
          this.hintHighlight?.kind === 'device' && this.hintHighlight.id === deviceId;
        const isHovered =
          !isDragged &&
          this.hoveredTarget?.kind === 'device' &&
          this.hoveredTarget.id === deviceId;
        const placement = snap.placements[deviceId];
        const isAttached = Boolean(placement?.socketId) ||
          Boolean(placement?.hostAdapterId && !this.isAdapterTreeRestingOnDesk(placement.hostAdapterId));
        const isBuried =
          (isAttached && visual.root.position.y < deskY - 0.02) ||
          Boolean(evalItem?.collidingWith.includes(DESK_SURFACE_OBSTACLE_ID));
        const popKey = `device:${deviceId}`;
        const nextHiKey =
          isConflict || isBuried
            ? `conflict:${isBuried ? 1 : 0}`
            : isDragged || isDemoHi
              ? 'selected'
              : isHintHi
                ? 'hint'
              : isHovered
                ? 'hover'
                : 'none';
        if (isConflict || isBuried) {
          visual.setHighlight('conflict', this.elapsedClock, isBuried);
          anyHighlightAnimated = true;
          this.lastHighlightKey.set(popKey, nextHiKey);
        } else if (this.lastHighlightKey.get(popKey) !== nextHiKey) {
          if (isDragged || isDemoHi) visual.setHighlight('selected', this.elapsedClock, false);
          else if (isHintHi) visual.setHighlight('hint', this.elapsedClock, false);
          else if (isHovered) visual.setHighlight('hover', this.elapsedClock, false);
          else visual.setHighlight('none', 0, false);
          this.lastHighlightKey.set(popKey, nextHiKey);
          this.renderDirty = true;
        }

        const pop = this.popAnim.get(popKey);
        if (pop !== undefined && pop > 0) {
          const nextPop = Math.max(0, pop - dtMs * 0.0055);
          this.popAnim.set(popKey, nextPop);
          const bounce = 1 + Math.sin(nextPop * Math.PI) * 0.09;
          visual.root.scale.set(bounce, (1 / bounce) * 0.5 + 0.5, bounce);
          anyTransformMoved = true;
          if (nextPop === 0) {
            visual.root.scale.setScalar(1);
            this.popAnim.delete(popKey);
            this.shadowDirty = true;
          }
        }
      }

      if (anyShadowMoved) {
        this.shadowDirty = true;
      }
      const needsShadowFlush =
        this.shadowDirty &&
        (!anyTransformMoved ||
          (anyShadowMoved && now - this.lastShadowUpdateMs >= this.minShadowIntervalMs));
      if (needsShadowFlush) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = anyTransformMoved;
        this.lastShadowUpdateMs = now;
        this.renderDirty = true;
      }

      const needsRender =
        this.renderDirty || camMoved || anyTransformMoved || anyHighlightAnimated;
      if (needsRender) {
        this.renderer.render(this.scene, this.camera);
        this.renderDirty = false;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  public setCollisionOverlayVisible(visible: boolean): void {
    this.renderDirty = true;
    if (!visible) {
      if (this.stripCollisionOverlay) this.stripCollisionOverlay.visible = false;
      for (const g of this.plugCollisionOverlays.values()) g.visible = false;
      for (const g of this.adapterCollisionOverlays.values()) g.visible = false;
      return;
    }

    const snap = this.game.getSnapshot();
    if (!this.stripCollisionOverlay) {
      this.stripCollisionOverlay = buildStripCollisionOverlay(snap.stage.strip);
      this.scene.add(this.stripCollisionOverlay);
    }
    this.stripCollisionOverlay.visible = true;

    for (const dev of snap.stage.devices) {
      const visual = this.plugVisuals.get(dev.id);
      if (!visual) continue;
      let overlay = this.plugCollisionOverlays.get(dev.id);
      if (!overlay) {
        const placement = snap.placements[dev.id];
        const variant = getActiveVariant(dev, placement?.mode ?? dev.defaultMode);
        overlay = buildPlugCollisionOverlay(variant);
        visual.root.add(overlay);
        this.plugCollisionOverlays.set(dev.id, overlay);
      }
      overlay.visible = true;
    }

    for (const ad of snap.stage.adapters) {
      const visual = this.adapterVisuals.get(ad.id);
      if (!visual) continue;
      let overlay = this.adapterCollisionOverlays.get(ad.id);
      if (!overlay) {
        overlay = buildAdapterCollisionOverlay(ad);
        visual.root.add(overlay);
        this.adapterCollisionOverlays.set(ad.id, overlay);
      }
      overlay.visible = true;
    }
  }

  public dispose(): void {
    this.cancelClearSequence(false);
    cancelAnimationFrame(this.rafId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('touchend', this.onTouchEndBlockZoom);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('orientationchange', this.resize);
    window.visualViewport?.removeEventListener('resize', this.resize);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.hideGhost();
    this.hideHintGhost();
    if (this.stripCollisionOverlay) {
      this.scene.remove(this.stripCollisionOverlay);
      disposeCollisionOverlayGroup(this.stripCollisionOverlay);
      this.stripCollisionOverlay = null;
    }
    for (const g of this.plugCollisionOverlays.values()) {
      g.parent?.remove(g);
      disposeCollisionOverlayGroup(g);
    }
    this.plugCollisionOverlays.clear();
    for (const g of this.adapterCollisionOverlays.values()) {
      g.parent?.remove(g);
      disposeCollisionOverlayGroup(g);
    }
    this.adapterCollisionOverlays.clear();
    this.stripVisual.dispose();
    for (const v of this.plugVisuals.values()) v.dispose();
    for (const a of this.adapterVisuals.values()) a.dispose();
    this.renderer.dispose();
  }
}
