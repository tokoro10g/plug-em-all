import { getCompositeAdapterRestingXSpan, getRestingXSpan } from '../core/collision';
import { orientationFromYStep } from '../core/orientation';
import {
  create2Pto3PAdapter,
  create3PinExtension,
  createComboUsbCharger,
  createCompactCubeUsbACharger,
  createCorner3WayTap,
  createDualUsbACharger,
  createGrounded3PinPlug,
  createLargeWallWart,
  createLShapedPlug,
  createLShapedUsbACable,
  createLShapedUsbCCable,
  createPlain2PinPlug,
  createRotatedTopTripleTap,
  createShortBentExtension,
  createSideExitPlug,
  createSidePortUsbACharger,
  createSlimDualUsbACharger,
  createSingleUsbACharger,
  createUsbACable,
  createUsbCCable,
  createYSplitterExtension,
} from '../core/parts';
import type {
  AdapterDefinition,
  DeviceDefinition,
  SocketDefinition,
  StageDefinition,
} from '../core/types';

export type GalleryFilter = 'new' | 'all' | 'plugs' | 'adapters';

/**
 * Pack resting items edge-to-edge along X using exact collision-derived resting widths,
 * centered around X = 0 with a uniform gap so zero overlap or uneven gaps occur.
 */
function packRowEvenly<T extends { homePosition: { x: number; y: number; z: number } }>(
  items: T[],
  getSpan: (item: T) => { minX: number; maxX: number },
  gap: number
): void {
  if (items.length === 0) return;
  const spans = items.map(getSpan);
  const widths = spans.map((s) => s.maxX - s.minX);
  const totalWidth = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, items.length - 1);

  let cursorX = -totalWidth / 2;
  items.forEach((item, i) => {
    const span = spans[i];
    item.homePosition = {
      ...item.homePosition,
      x: Number((cursorX - span.minX).toFixed(3)),
    };
    cursorX += widths[i] + gap;
  });
}

/**
 * Builds a clean dev-only showcase stage for inspecting reusable parts in 3D.
 * Used by `?gallery=1` on the local dev server (and ready to evolve into a Parts Gallery).
 */
export function buildPartsGalleryStage(filter: GalleryFilter = 'new'): StageDefinition {
  const deskY = -0.6;
  const devices: DeviceDefinition[] = [];
  const adapters: AdapterDefinition[] = [];
  const sockets: SocketDefinition[] = [];

  if (filter === 'new') {
    // Showcase the 3 new parts plugged straight into a clean demo strip so you can inspect
    // seated orientation, grounded 3-pin blades, curved elbow necks, and cable exit clearance!
    sockets.push(
      { id: 'g-3p', label: '3P', type: 'ac', x: -2.4, y: 0, z: 0, baseRotation: 0, supports3Pin: true },
      { id: 'g-side', label: 'SIDE', type: 'ac', x: -0.9, y: 0, z: 0, baseRotation: 0, supports3Pin: false },
      { id: 'g-l', label: 'L-PLUG', type: 'ac', x: 0.5, y: 0, z: 0, baseRotation: 0, supports3Pin: false },
      { id: 'g-lu-a', label: 'L-USB-A', type: 'usb-a', x: 1.6, y: 0, z: 0, baseRotation: 0 },
      { id: 'g-lu-c', label: 'L-USB-C', type: 'usb-c', x: 2.3, y: 0, z: 0, baseRotation: 0 }
    );
    adapters.push(
      create3PinExtension({ id: 'gal-ext-3p', homePosition: { x: -2.4, y: deskY, z: 2.2 } })
    );
    devices.push(
      createSideExitPlug({ id: 'gal-side-plug', homePosition: { x: -0.9, y: deskY, z: 2.2 } }),
      createLShapedPlug({ id: 'gal-l-plug', homePosition: { x: 0.5, y: deskY, z: 2.2 } }),
      createLShapedUsbACable({ id: 'gal-l-usba', homePosition: { x: 1.6, y: deskY, z: 2.2 }, variant: 'silver-braid' }),
      createLShapedUsbCCable({ id: 'gal-l-usbc', homePosition: { x: 2.3, y: deskY, z: 2.2 }, variant: 'teal' }),
      // Extra 3P plug resting beside the strip so you can drag & test seating into the 3P extension!
      createGrounded3PinPlug({ id: 'gal-test-3p', homePosition: { x: -2.4, y: deskY, z: -2.0 } })
    );
  } else {
    const showPlugs = filter === 'all' || filter === 'plugs';
    const showAdapters = filter === 'all' || filter === 'adapters';
    const origin = { x: 0, y: deskY, z: -2.0 };
    const adOrigin = { x: 0, y: deskY, z: 2.35 };

    sockets.push(
      { id: 'g-s1', label: '3P', type: 'ac', x: -2.2, y: 0, z: 0, baseRotation: 0, supports3Pin: true },
      { id: 'g-s2', label: 'AC1', type: 'ac', x: -0.9, y: 0, z: 0, baseRotation: 0, supports3Pin: false },
      { id: 'g-s3', label: 'AC2', type: 'ac', x: 0.4, y: 0, z: 0, baseRotation: 0, supports3Pin: false },
      { id: 'g-s4', label: 'USB-A', type: 'usb-a', x: 1.6, y: 0, z: 0, baseRotation: 0 },
      { id: 'g-s5', label: 'USB-C', type: 'usb-c', x: 2.3, y: 0, z: 0, baseRotation: 0 }
    );

    if (showPlugs) {
      const plugsRow: DeviceDefinition[] = [
        createPlain2PinPlug({ id: 'gal-2p', homePosition: { ...origin } }),
        createSideExitPlug({ id: 'gal-side', homePosition: { ...origin } }),
        createLShapedPlug({ id: 'gal-l', homePosition: { ...origin } }),
        createGrounded3PinPlug({ id: 'gal-3p', homePosition: { ...origin } }),
        createLargeWallWart({ id: 'gal-wart-side', homePosition: { ...origin } }),
        createLargeWallWart({ id: 'gal-wart-top', homePosition: { ...origin }, cableExitSide: 'top' }),
        createUsbACable({ id: 'gal-usba-w', homePosition: { ...origin }, variant: 'white' }),
        createUsbACable({ id: 'gal-usba-b', homePosition: { ...origin }, variant: 'black' }),
        createUsbACable({ id: 'gal-usba-o', homePosition: { ...origin }, variant: 'red' }),
        createUsbACable({ id: 'gal-usba-s', homePosition: { ...origin }, variant: 'silver-braid' }),
        createLShapedUsbACable({ id: 'gal-l-usba', homePosition: { ...origin }, variant: 'white' }),
        createUsbCCable({ id: 'gal-usbc', homePosition: { ...origin } }),
        createLShapedUsbCCable({ id: 'gal-l-usbc', homePosition: { ...origin }, variant: 'teal' }),
      ];
      packRowEvenly(
        plugsRow,
        (dev) => {
          const v = dev.variants[dev.defaultMode];
          return getRestingXSpan(v?.boxes ?? [], orientationFromYStep(v?.initialRotation ?? 0));
        },
        0.42
      );
      devices.push(...plugsRow);
    }

    if (showAdapters) {
      const adaptersRow: AdapterDefinition[] = [
        create3PinExtension({ id: 'gal-ext-3p', homePosition: { ...adOrigin } }),
        createShortBentExtension({ id: 'gal-ext-l', homePosition: { ...adOrigin } }),
        createYSplitterExtension({ id: 'gal-ext-y', homePosition: { ...adOrigin } }),
        create2Pto3PAdapter({ id: 'gal-conv-3p', homePosition: { ...adOrigin } }),
        createCorner3WayTap({ id: 'gal-tap-3', homePosition: { ...adOrigin } }),
        createRotatedTopTripleTap({ id: 'gal-tap-r', homePosition: { ...adOrigin } }),
        createSingleUsbACharger({ id: 'gal-ch-1', homePosition: { ...adOrigin }, variant: 'white' }),
        createDualUsbACharger({ id: 'gal-ch-2', homePosition: { ...adOrigin } }),
        createSlimDualUsbACharger({ id: 'gal-ch-slim', homePosition: { ...adOrigin } }),
        createSidePortUsbACharger({ id: 'gal-ch-side', homePosition: { ...adOrigin } }),
        createCompactCubeUsbACharger({ id: 'gal-ch-cube', homePosition: { ...adOrigin } }),
        createComboUsbCharger({ id: 'gal-ch-gan', homePosition: { ...adOrigin } }),
      ];
      const devicesById = new Map(devices.map((d) => [d.id, d]));
      packRowEvenly(
        adaptersRow,
        (ad) =>
          getCompositeAdapterRestingXSpan(
            ad,
            orientationFromYStep(ad.initialRotation ?? 0),
            devicesById
          ),
        0.48
      );
      adapters.push(...adaptersRow);
    }
  }

  return {
    id: `dev-parts-gallery-${filter}`,
    number: 0,
    title: 'パーツ閲覧モード (DEV)',
    titleEn: 'Parts Viewer (DEV)',
    parMoves: 1,
    rankThresholds: { S: 60_000, A: 120_000, B: 180_000 },
    strip: {
      centerX: 0,
      centerZ: 0,
      width: filter === 'new' ? 6.4 : 6.2,
      height: Math.abs(deskY),
      depth: 1.5,
      bodyColor: '#e2e8f0',
      seamColor: '#94a3b8',
      plateColor: '#f8fafc',
      cordColor: '#334155',
      surfaceTheme: 'desk-light',
      deskY,
      sockets,
      obstacles: [],
    },
    adapters,
    devices,
  };
}
