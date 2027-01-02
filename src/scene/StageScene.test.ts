import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GameStateManager } from '../core/gameState';
import { getRestingGroundOffset } from '../core/collision';
import { orientationToQuaternion } from '../core/orientation';
import {
  createGrounded3PinPlug,
  createPlain2PinPlug,
  createSingleUsbACharger,
  createUsbACable,
  createUsbCCable,
} from '../core/parts';
import { STAGE_1, STAGES } from '../core/stages';
import { fitDeskShadowCamera, StageScene } from './StageScene';
import { deskDeviceBoxes, deskPartBoxes, getDeskBounds } from './deskLayout';
import { getBoundedPointerPosition } from './deskPointer';
import { buildAdapterVisual, buildPlugVisual } from './plugBuilder';
import { addProngGrabTarget, buildMetallicBlades } from './plugGeometry';
import { composeWorldQuat, getAdapterRestingQuat, RESTING_SIDEWAYS_QUAT } from './restingPose';

function pick(
  devices: THREE.Group[] = [],
  adapters: THREE.Group[] = [],
  x = 0,
): { kind: string; id: string } | null {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.set(x, -0.2, 3);
  camera.lookAt(x, -0.2, 0);
  camera.updateMatrixWorld();
  for (const root of [...devices, ...adapters]) root.updateMatrixWorld(true);

  const scene = Object.assign(Object.create(StageScene.prototype), {
    camera,
    raycaster: new THREE.Raycaster(),
    screenToNdc: () => new THREE.Vector2(0, 0),
    plugVisuals: new Map(devices.map((root, index) => [index, { root }])),
    adapterVisuals: new Map(adapters.map((root, index) => [index, { root }])),
    latestSnapshot: { placements: {} },
  });

  return scene.pickSceneObject(0, 0);
}

describe('desk layout', () => {
  it('keeps shadows at the corners of each stage inside the light camera', () => {
    for (const stage of STAGES) {
      const bounds = getDeskBounds(stage);
      const deskY = stage.strip.deskY ?? -stage.strip.height;
      const light = new THREE.DirectionalLight();
      light.position.set(5.5, 10.5, 6.8);
      fitDeskShadowCamera(light, bounds, deskY);
      light.shadow.updateMatrices(light);

      for (const x of [bounds.minX, bounds.maxX]) {
        for (const z of [bounds.minZ, bounds.maxZ]) {
          for (const point of [
            new THREE.Vector3(x, deskY + 3, z),
            new THREE.Vector3(x - 3 * 5.5 / 10.5, deskY, z - 3 * 6.8 / 10.5),
          ]) {
            const projected = point.project(light.shadow.camera);
            expect(Math.abs(projected.x)).toBeLessThan(1);
            expect(Math.abs(projected.y)).toBeLessThan(1);
            expect(Math.abs(projected.z)).toBeLessThan(1);
          }
        }
      }
    }
  });

  it('keeps the Stage 1 charger assemblies at their starting positions', () => {
    const game = new GameStateManager(STAGE_1);
    const snapshot = game.getSnapshot();
    const adapters = new Map(STAGE_1.adapters.map((adapter) => [
      adapter.id, { root: new THREE.Group(), prongsGroup: new THREE.Group() },
    ]));
    const devices = new Map(STAGE_1.devices.map((device) => [
      device.id, { root: new THREE.Group(), prongsGroup: new THREE.Group(), setCableCompact: vi.fn() },
    ]));
    const scene = Object.assign(Object.create(StageScene.prototype), {
      game,
      latestSnapshot: snapshot,
      adapterVisuals: adapters,
      plugVisuals: devices,
      adapterTargetPos: new Map(),
      adapterTargetQuat: new Map(),
      plugTargetPos: new Map(),
      plugTargetQuat: new Map(),
      deskPositions: new Map(),
      deskRotations: new Map(),
      ensurePlugVisual: (id: string) => devices.get(id),
      updateSocketAndPortHighlights: vi.fn(),
    });

    scene.syncFromSnapshot(snapshot, true);

    for (const adapter of STAGE_1.adapters) {
      const position = scene.adapterTargetPos.get(adapter.id);
      expect(position.x).toBeCloseTo(adapter.homePosition.x);
      expect(position.z).toBeCloseTo(adapter.homePosition.z);
    }
  });

  it('applies the root desk rotation to a hosted adapter', () => {
    const game = new GameStateManager(STAGE_1);
    const snapshot = game.getSnapshot();
    const [root, child] = STAGE_1.adapters;
    snapshot.adapters[child.id].hostAdapterId = root.id;
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    const scene = Object.assign(Object.create(StageScene.prototype), {
      game, latestSnapshot: snapshot, deskRotations: new Map([[root.id, rotation]]),
    });

    const expected = rotation.clone().multiply(getAdapterRestingQuat(root.ports));
    expect(scene.getRootRestingQuat(child.id).angleTo(expected)).toBeLessThan(1e-8);
  });

  it.each([
    ['device', 'lamp'],
    ['adapter', 'charger-white'],
  ] as const)('clamps a held %s and its drop position at the desk boundary', (kind, id) => {
    const game = new GameStateManager(STAGE_1);
    const visual = { root: new THREE.Group(), prongsGroup: new THREE.Group(), setCableCompact: vi.fn() };
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    camera.position.set(0, 8, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const scene = Object.assign(Object.create(StageScene.prototype), {
      game,
      camera,
      renderer: { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }) } },
      latestSnapshot: game.getSnapshot(),
      hintGhostVisual: null,
      dragState: {
        id, kind, isDragging: true, worldPos: new THREE.Vector3(),
        hoverSocketId: null, hoverAdapterId: null, hoverPortId: null,
      },
      findNearestDropTarget: () => ({ socketId: null, adapterId: null, portId: null }),
      ensurePlugVisual: () => visual,
      adapterVisuals: new Map([[id, visual]]),
      plugTargetPos: new Map(),
      plugTargetQuat: new Map(),
      adapterTargetPos: new Map(),
      adapterTargetQuat: new Map(),
      syncDraggedAdapterDescendants: vi.fn(),
      hideGhost: vi.fn(),
      updateSocketAndPortHighlights: vi.fn(),
    });

    scene.updateDraggingVisual(10000, -10000);

    const bounds = getDeskBounds(STAGE_1);
    const target = kind === 'device' ? scene.plugTargetPos.get(id) : scene.adapterTargetPos.get(id);
    expect(target.x).toBeGreaterThanOrEqual(bounds.minX - 1e-8);
    expect(target.x).toBeLessThanOrEqual(bounds.maxX + 1e-8);
    expect(target.z).toBeGreaterThanOrEqual(bounds.minZ - 1e-8);
    expect(target.z).toBeLessThanOrEqual(bounds.maxZ + 1e-8);
    expect(scene.dragState.worldPos.x).toBeGreaterThanOrEqual(bounds.minX - 1e-8);
    expect(scene.dragState.worldPos.x).toBeLessThanOrEqual(bounds.maxX + 1e-8);
    expect(scene.dragState.worldPos.z).toBeGreaterThanOrEqual(bounds.minZ - 1e-8);
    expect(scene.dragState.worldPos.z).toBeLessThanOrEqual(bounds.maxZ + 1e-8);
  });

  it.each([
    ['device', 'lamp'],
    ['adapter', 'charger-white'],
  ] as const)('tracks the pointer with the held %s body and its desk position', (kind, id) => {
    const game = new GameStateManager(STAGE_1);
    const snapshot = game.getSnapshot();
    const visual = { root: new THREE.Group(), prongsGroup: new THREE.Group(), setCableCompact: vi.fn() };
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    camera.position.set(9, 1.4, 2);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const scene = Object.assign(Object.create(StageScene.prototype), {
      game, camera, latestSnapshot: snapshot, hintGhostVisual: null,
      renderer: { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 500 }) } },
      dragState: {
        id, kind, isDragging: true, worldPos: new THREE.Vector3(),
        hoverSocketId: null, hoverAdapterId: null, hoverPortId: null,
      },
      findNearestDropTarget: () => ({ socketId: null, adapterId: null, portId: null }),
      ensurePlugVisual: () => visual,
      adapterVisuals: new Map([[id, visual]]),
      plugTargetPos: new Map(), plugTargetQuat: new Map(),
      adapterTargetPos: new Map(), adapterTargetQuat: new Map(),
      syncDraggedAdapterDescendants: vi.fn(),
      hideGhost: vi.fn(), updateSocketAndPortHighlights: vi.fn(),
    });
    const adapter = kind === 'adapter' ? game.getAdapter(id) : undefined;
    const placement = kind === 'adapter' ? snapshot.adapters[id] : snapshot.placements[id];
    const variant = kind === 'device' ? game.getDevice(id)!.variants.ac! : undefined;
    const body = adapter?.boxes[0] ?? variant!.boxes.find((box) => box.part === 'body')!;
    const center = new THREE.Vector3(body.cx, body.cy, body.cz);
    const heldOffset = center.clone().applyQuaternion(orientationToQuaternion(placement.orientation));
    const prefix = adapter ? getAdapterRestingQuat(adapter.ports) : RESTING_SIDEWAYS_QUAT;
    const restingOffset = center.clone().applyQuaternion(composeWorldQuat(placement.orientation, prefix));
    const restingBoxes = adapter?.boxes ?? variant!.boxes;
    const restingY = -0.72 + 0.004 + getRestingGroundOffset(restingBoxes, placement.orientation);
    const pointer = new THREE.Vector3(-3, restingY, -0.5).add(restingOffset).project(camera);
    const clientX = (pointer.x + 1) * 250;
    const clientY = (1 - pointer.y) * 250;

    scene.updateDraggingVisual(clientX, clientY);

    const target = kind === 'device' ? scene.plugTargetPos.get(id) : scene.adapterTargetPos.get(id);
    const projectedHeld = target.clone().add(heldOffset).project(camera);
    expect(projectedHeld.x).toBeCloseTo(pointer.x, 6);
    expect(projectedHeld.y).toBeCloseTo(pointer.y, 6);
    const projectedDrop = scene.dragState.worldPos.clone().setY(restingY).add(restingOffset).project(camera);
    expect(projectedDrop.x).toBeCloseTo(pointer.x, 6);
    expect(projectedDrop.y).toBeCloseTo(pointer.y, 6);
  });

  it('places a dropped part at the nearest screen position allowed by its full footprint', () => {
    const game = new GameStateManager(STAGE_1);
    const snapshot = game.getSnapshot();
    const adapters = new Map(STAGE_1.adapters.map((adapter) => [
      adapter.id, { root: new THREE.Group(), prongsGroup: new THREE.Group() },
    ]));
    const devices = new Map(STAGE_1.devices.map((device) => [
      device.id, { root: new THREE.Group(), prongsGroup: new THREE.Group(), setCableCompact: vi.fn() },
    ]));
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 80);
    camera.position.set(8, 7, 9);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const rect = { left: 0, top: 0, width: 500, height: 500 };
    const scene = Object.assign(Object.create(StageScene.prototype), {
      game, camera, latestSnapshot: snapshot, hintGhostVisual: null,
      renderer: { domElement: { getBoundingClientRect: () => rect } },
      adapterVisuals: adapters, plugVisuals: devices,
      adapterTargetPos: new Map(), adapterTargetQuat: new Map(),
      plugTargetPos: new Map(), plugTargetQuat: new Map(),
      deskPositions: new Map(), deskRotations: new Map(), pendingDeskDrop: null,
      ensurePlugVisual: (id: string) => devices.get(id),
      hideGhost: vi.fn(), updateSocketAndPortHighlights: vi.fn(),
    });
    scene.syncFromSnapshot(snapshot, true);
    const device = game.getDevice('lamp')!;
    const placement = snapshot.placements.lamp;
    const variant = device.variants.ac!;
    const body = variant.boxes.find((box) => box.part === 'body')!;
    const quat = composeWorldQuat(placement.orientation, RESTING_SIDEWAYS_QUAT);
    const offset = new THREE.Vector3(body.cx, body.cy, body.cz).applyQuaternion(quat);
    const restingY = -0.72 + 0.004 + getRestingGroundOffset(variant.boxes, placement.orientation);
    const desired = new THREE.Vector3(-4, restingY, -3).add(offset).project(camera);
    const clientX = (desired.x + 1) * 250;
    const clientY = (1 - desired.y) * 250;
    scene.dragState = {
      id: 'lamp', kind: 'device', isDragging: true, clientX, clientY,
      hoverSocketId: null, hoverAdapterId: null, hoverPortId: null,
      worldPos: new THREE.Vector3(-4, restingY, -3),
    };

    scene.finishDrag();

    const target = scene.plugTargetPos.get('lamp');
    const pins = { cx: 0, cy: -0.17, cz: 0, w: 0.35, h: 0.34, d: 0.35, part: 'accent' as const };
    const boxes = deskPartBoxes({
      position: new THREE.Vector3(), quaternion: quat, boxes: [...deskDeviceBoxes(variant, true), pins],
    });
    const bounds = getDeskBounds(STAGE_1);
    const centerBounds = {
      minX: bounds.minX - Math.min(...boxes.map((box) => box.minX)) + offset.x,
      maxX: bounds.maxX - Math.max(...boxes.map((box) => box.maxX)) + offset.x,
      minZ: bounds.minZ - Math.min(...boxes.map((box) => box.minZ)) + offset.z,
      maxZ: bounds.maxZ - Math.max(...boxes.map((box) => box.maxZ)) + offset.z,
    };
    const expected = getBoundedPointerPosition(camera, rect, clientX, clientY, target.y + offset.y, centerBounds)!;
    expect(target.clone().add(offset).distanceTo(expected)).toBeLessThan(1e-6);
  });
});

describe('plug and adapter visuals', () => {
  beforeAll(() => {
    const context = new Proxy(
      { createLinearGradient: () => ({ addColorStop: () => {} }) },
      { get: (target, key) => key in target ? Reflect.get(target, key) : () => {} },
    );
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  });

  afterAll(() => vi.unstubAllGlobals());

  it.each(['device', 'adapter'] as const)(
    'recompiles the %s outline when switching between solid and x-ray conflicts',
    (kind) => {
      const options = { id: 'part', homePosition: { x: 0, y: 0, z: 0 } };
      const device = createPlain2PinPlug(options);
      const visual = kind === 'device'
        ? buildPlugVisual(device, device.defaultMode)
        : buildAdapterVisual(createSingleUsbACharger({ ...options, variant: 'white' }));
      const material = visual.outlineMaterial;

      visual.setHighlight('conflict', 0, false);
      const solidVersion = material.version;
      expect(material.transparent).toBe(false);
      expect(material.opacity).toBe(1);

      visual.setHighlight('conflict', 0, true);
      expect(material.version).toBe(solidVersion + 1);
      expect(material.transparent).toBe(true);
      expect(material.opacity).toBeLessThan(1);
      visual.setHighlight('conflict', 1, true);
      expect(material.version).toBe(solidVersion + 1);

      visual.setHighlight('conflict', 0, false);
      expect(material.version).toBe(solidVersion + 2);
      expect(material.transparent).toBe(false);
      expect(material.opacity).toBe(1);
      visual.dispose();
    },
  );

  it('grabs an adapter just outside its blades', () => {
    const visual = buildAdapterVisual(createSingleUsbACharger({
      id: 'charger',
      homePosition: { x: 0, y: 0, z: 0 },
      variant: 'white',
    }));

    expect(pick([], [visual.root], 0.21)).toEqual({ kind: 'adapter', id: 'charger' });
    visual.dispose();
  });

  it.each([
    ['2-pin', createPlain2PinPlug, 0.21],
    ['3-pin', createGrounded3PinPlug, 0.21],
    ['USB-A', createUsbACable, 0.125],
    ['USB-C', createUsbCCable, 0.1],
  ] as const)(
    'grabs the exposed %s connector for its owning device',
    (_name, createDevice, x) => {
      const device = createDevice({ id: 'plug', homePosition: { x: 0, y: 0, z: 0 } });
      const visual = buildPlugVisual(device, device.defaultMode);
      const root = new THREE.Group();
      root.add(visual.prongsGroup);

      expect(pick([root], [], x)).toEqual({ kind: 'device', id: 'plug' });
      root.remove(visual.prongsGroup);
      visual.root.add(visual.prongsGroup);
      visual.dispose();
    },
  );

  it('does not pick hidden seated pins over a visible object behind them', () => {
    const hidden = new THREE.Group();
    const prongs = buildMetallicBlades({ kind: 'device', deviceId: 'seated' }, false);
    addProngGrabTarget(prongs, { kind: 'device', deviceId: 'seated' }, 'ac-2pin');
    prongs.visible = false;
    hidden.add(prongs);

    const visible = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2), new THREE.MeshBasicMaterial());
    body.position.set(0, -0.2, -1);
    body.userData = { kind: 'device', deviceId: 'behind' };
    visible.add(body);

    expect(pick([hidden, visible])).toEqual({ kind: 'device', id: 'behind' });
    expect(pick([hidden])).toBeNull();
  });
});

describe('clear showcase sequence', () => {
  function createSequenceScene(deviceDefs: Array<{ id: string; pos: [number, number, number]; normal?: [number, number, number] }>) {
    const sockets = new Map(
      deviceDefs.map((d) => [
        `sock-${d.id}`,
        { id: `sock-${d.id}`, normal: { x: d.normal?.[0] ?? 0, y: d.normal?.[1] ?? 1, z: d.normal?.[2] ?? 0 } },
      ]),
    );
    const placements = Object.fromEntries(
      deviceDefs.map((d) => [d.id, { socketId: `sock-${d.id}` }]),
    );
    const plugVisuals = new Map(
      deviceDefs.map((d) => {
        const root = new THREE.Group();
        root.position.set(...d.pos);
        return [d.id, { root }];
      }),
    );
    const plugTargetPos = new Map(
      deviceDefs.map((d) => [d.id, new THREE.Vector3(...d.pos)]),
    );
    const camera = new THREE.PerspectiveCamera(45, 1.5, 0.1, 100);
    const captureScreenshot = vi.fn(() => 'data:image/png;base64,shot');

    const scene = Object.assign(Object.create(StageScene.prototype), {
      clearSequenceToken: 0,
      clearSequenceTimers: [] as number[],
      popAnim: new Map<string, number>(),
      plugVisuals,
      plugTargetPos,
      camera,
      currentAzimuth: 0.5,
      currentPolar: 0.9,
      currentDistance: 10,
      cameraTarget: new THREE.Vector3(0, 0, 0),
      targetAzimuth: 0.5,
      targetPolar: 0.9,
      targetDistance: 10,
      targetCameraTarget: new THREE.Vector3(0, 0, 0),
      orbitState: { active: true },
      cameraTransition: null,
      cameraOpeningSpeed: false,
      shadowDirty: false,
      renderDirty: false,
      captureScreenshot,
      game: {
        getStage: () => ({ strip: STAGE_1.strip }),
        getSocket: (id: string) => sockets.get(id),
      },
      latestSnapshot: {
        stage: { devices: deviceDefs.map((d) => ({ id: d.id })) },
        placements,
      },
    });

    return { scene, plugVisuals, plugTargetPos, captureScreenshot };
  }

  it('orders device pops by descending z then ascending x and settles before capture', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
      clearTimeout: (...args: Parameters<typeof clearTimeout>) => clearTimeout(...args),
    });

    try {
      const { scene, plugVisuals, plugTargetPos, captureScreenshot } = createSequenceScene([
        { id: 'right', pos: [0, 0, -1], normal: [0, 1, 0] },
        { id: 'left-back', pos: [2, 0, 1], normal: [0, 0, 1] },
        { id: 'left-front', pos: [-1, 0, 1], normal: [1, 0, 0] },
      ]);

      const popped: number[] = [];
      const onArrived = vi.fn();
      const expectedMs = scene.playClearShowcaseSequence({
        onDevicePop: (idx: number) => popped.push(idx),
        onArrived,
      });

      expect(expectedMs).toBeGreaterThan(460);
      expect(scene.cameraTransition).not.toBeNull();

      // Complete the 460ms camera transition
      scene.updateCameraTransform(false, scene.cameraTransition.startTime + 460);
      expect(scene.cameraTransition).toBeNull();

      // First device (left-front: z=1, x=-1) pops at t=0
      vi.advanceTimersByTime(0);
      expect(popped).toEqual([0]);
      expect(plugVisuals.get('left-front')!.root.position.x).toBeCloseTo(-1 + 0.58);
      expect(scene.popAnim.has('device:left-front')).toBe(true);

      // Advance through remaining pops (stepMs = 95 for 3 devices)
      vi.advanceTimersByTime(95);
      expect(popped).toEqual([0, 1]);
      expect(plugVisuals.get('left-back')!.root.position.z).toBeCloseTo(1 + 0.58);

      vi.advanceTimersByTime(95);
      expect(popped).toEqual([0, 1, 2]);
      expect(plugVisuals.get('right')!.root.position.y).toBeCloseTo(0.58);
      expect(onArrived).not.toHaveBeenCalled();

      // Wait remaining 230ms settle time
      vi.advanceTimersByTime(230);
      expect(captureScreenshot).toHaveBeenCalledTimes(1);
      expect(onArrived).toHaveBeenCalledWith('data:image/png;base64,shot');

      for (const [id, visual] of plugVisuals.entries()) {
        expect(visual.root.position.distanceTo(plugTargetPos.get(id)!)).toBeLessThan(1e-6);
        expect(visual.root.scale.x).toBe(1);
      }
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('captures immediately after camera transition when there are no devices', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
      clearTimeout: (...args: Parameters<typeof clearTimeout>) => clearTimeout(...args),
    });

    try {
      const { scene, captureScreenshot } = createSequenceScene([]);
      const onDevicePop = vi.fn();
      const onArrived = vi.fn();

      const expectedMs = scene.playClearShowcaseSequence({ onDevicePop, onArrived });
      expect(expectedMs).toBe(460);

      scene.updateCameraTransform(false, scene.cameraTransition.startTime + 460);
      expect(onDevicePop).not.toHaveBeenCalled();
      expect(captureScreenshot).toHaveBeenCalledTimes(1);
      expect(onArrived).toHaveBeenCalledWith('data:image/png;base64,shot');
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('settles camera transition and cancels pending pops on safety cancelClearSequence(true)', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {
      setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
      clearTimeout: (...args: Parameters<typeof clearTimeout>) => clearTimeout(...args),
    });

    try {
      const { scene, plugVisuals, plugTargetPos } = createSequenceScene([
        { id: 'd1', pos: [0, 0, 1] },
        { id: 'd2', pos: [0, 0, -1] },
      ]);
      const onDevicePop = vi.fn();
      const onArrived = vi.fn();

      scene.playClearShowcaseSequence({ onDevicePop, onArrived });
      const targetAz = scene.cameraTransition.toAzimuth;
      const targetDist = scene.cameraTransition.toDistance;

      // Safety fallback fires before camera transition completes
      scene.cancelClearSequence(true);
      expect(scene.cameraTransition).toBeNull();
      expect(scene.currentAzimuth).toBeCloseTo(targetAz);
      expect(scene.targetAzimuth).toBeCloseTo(targetAz);
      expect(scene.currentDistance).toBeCloseTo(targetDist);
      expect(scene.targetDistance).toBeCloseTo(targetDist);

      vi.runAllTimers();
      expect(onDevicePop).not.toHaveBeenCalled();
      expect(onArrived).not.toHaveBeenCalled();

      // Now test interrupting mid-pop-sequence
      scene.playClearShowcaseSequence({ onDevicePop, onArrived });
      scene.updateCameraTransform(false, scene.cameraTransition.startTime + 460);
      vi.advanceTimersByTime(0);
      expect(onDevicePop).toHaveBeenCalledTimes(1);
      expect(plugVisuals.get('d1')!.root.position.y).toBeCloseTo(0.58);

      scene.cancelClearSequence(true);
      expect(plugVisuals.get('d1')!.root.position.distanceTo(plugTargetPos.get('d1')!)).toBeLessThan(1e-6);
      expect(scene.popAnim.size).toBe(0);

      vi.runAllTimers();
      expect(onDevicePop).toHaveBeenCalledTimes(1);
      expect(onArrived).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
