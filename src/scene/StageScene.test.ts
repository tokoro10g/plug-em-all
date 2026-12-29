import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  createGrounded3PinPlug,
  createPlain2PinPlug,
  createSingleUsbACharger,
  createUsbACable,
  createUsbCCable,
} from '../core/parts';
import { StageScene } from './StageScene';
import { buildAdapterVisual, buildPlugVisual } from './plugBuilder';
import { addProngGrabTarget, buildMetallicBlades } from './plugGeometry';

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

describe('pin picking', () => {
  beforeAll(() => {
    const context = new Proxy(
      { createLinearGradient: () => ({ addColorStop: () => {} }) },
      { get: (target, key) => key in target ? Reflect.get(target, key) : () => {} },
    );
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  });

  afterAll(() => vi.unstubAllGlobals());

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
