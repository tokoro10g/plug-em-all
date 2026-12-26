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
import type { AdapterDefinition, DeviceDefinition, SocketDefinition, StageDefinition } from '../core/types';

export type GalleryFilter = 'new' | 'all' | 'plugs' | 'adapters';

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
      { id: 'g-3p', label: '3P', type: 'ac', x: -1.8, y: 0, z: 0, baseRotation: 0, supports3Pin: true },
      { id: 'g-side', label: 'SIDE', type: 'ac', x: 0, y: 0, z: 0, baseRotation: 0, supports3Pin: false },
      { id: 'g-l', label: 'L-PLUG', type: 'ac', x: 1.8, y: 0, z: 0, baseRotation: 0, supports3Pin: false }
    );
    adapters.push(
      create3PinExtension({ id: 'gal-ext-3p', homePosition: { x: -1.8, y: deskY, z: 2.2 } })
    );
    devices.push(
      createSideExitPlug({ id: 'gal-side-plug', homePosition: { x: 0, y: deskY, z: 2.2 } }),
      createLShapedPlug({ id: 'gal-l-plug', homePosition: { x: 1.8, y: deskY, z: 2.2 } }),
      // Extra 3P plug resting beside the strip so you can drag & test seating into the 3P extension!
      createGrounded3PinPlug({ id: 'gal-test-3p', homePosition: { x: -1.8, y: deskY, z: -2.0 } })
    );
  } else {
    const showPlugs = filter === 'all' || filter === 'plugs';
    const showAdapters = filter === 'all' || filter === 'adapters';

    sockets.push(
      { id: 'g-s1', label: '3P', type: 'ac', x: -2.2, y: 0, z: 0, baseRotation: 0, supports3Pin: true },
      { id: 'g-s2', label: 'AC1', type: 'ac', x: -0.9, y: 0, z: 0, baseRotation: 0, supports3Pin: false },
      { id: 'g-s3', label: 'AC2', type: 'ac', x: 0.4, y: 0, z: 0, baseRotation: 0, supports3Pin: false },
      { id: 'g-s4', label: 'USB-A', type: 'usb-a', x: 1.6, y: 0, z: 0, baseRotation: 0 },
      { id: 'g-s5', label: 'USB-C', x: 2.3, y: 0, z: 0, type: 'usb-c', baseRotation: 0 }
    );

    if (showPlugs) {
      const plugsRow: DeviceDefinition[] = [
        createPlain2PinPlug({ id: 'gal-2p', homePosition: { x: -4.2, y: deskY, z: -2.0 } }),
        createSideExitPlug({ id: 'gal-side', homePosition: { x: -3.2, y: deskY, z: -2.0 } }),
        createLShapedPlug({ id: 'gal-l', homePosition: { x: -2.1, y: deskY, z: -2.0 } }),
        createGrounded3PinPlug({ id: 'gal-3p', homePosition: { x: -0.9, y: deskY, z: -2.0 } }),
        createLargeWallWart({ id: 'gal-wart-side', homePosition: { x: 0.5, y: deskY, z: -2.0 } }),
        createLargeWallWart({ id: 'gal-wart-top', homePosition: { x: 2.1, y: deskY, z: -2.0 }, cableExitSide: 'top' }),
        createUsbACable({ id: 'gal-usba-w', homePosition: { x: 3.3, y: deskY, z: -2.0 }, variant: 'white' }),
        createUsbACable({ id: 'gal-usba-b', homePosition: { x: 4.1, y: deskY, z: -2.0 }, variant: 'black' }),
        createUsbACable({ id: 'gal-usba-o', homePosition: { x: 4.9, y: deskY, z: -2.0 }, variant: 'red' }),
        createUsbACable({ id: 'gal-usba-s', homePosition: { x: 5.7, y: deskY, z: -2.0 }, variant: 'silver-braid' }),
        createUsbCCable({ id: 'gal-usbc', homePosition: { x: 6.6, y: deskY, z: -2.0 } }),
      ];
      devices.push(...plugsRow);
    }

    if (showAdapters) {
      const adaptersRow: AdapterDefinition[] = [
        create3PinExtension({ id: 'gal-ext-3p', homePosition: { x: -4.6, y: deskY, z: 2.3 } }),
        createShortBentExtension({ id: 'gal-ext-l', homePosition: { x: -3.4, y: deskY, z: 2.3 } }),
        createYSplitterExtension({ id: 'gal-ext-y', homePosition: { x: -1.8, y: deskY, z: 2.3 } }),
        create2Pto3PAdapter({ id: 'gal-conv-3p', homePosition: { x: -0.2, y: deskY, z: 2.3 } }),
        createCorner3WayTap({ id: 'gal-tap-3', homePosition: { x: 0.9, y: deskY, z: 2.3 } }),
        createRotatedTopTripleTap({ id: 'gal-tap-r', homePosition: { x: 2.0, y: deskY, z: 2.3 } }),
        createSingleUsbACharger({ id: 'gal-ch-1', homePosition: { x: 3.0, y: deskY, z: 2.3 }, variant: 'white' }),
        createDualUsbACharger({ id: 'gal-ch-2', homePosition: { x: 4.0, y: deskY, z: 2.3 } }),
        createSlimDualUsbACharger({ id: 'gal-ch-slim', homePosition: { x: 5.0, y: deskY, z: 2.3 } }),
        createSidePortUsbACharger({ id: 'gal-ch-side', homePosition: { x: 5.9, y: deskY, z: 2.3 } }),
        createCompactCubeUsbACharger({ id: 'gal-ch-cube', homePosition: { x: 6.8, y: deskY, z: 2.3 } }),
        createComboUsbCharger({ id: 'gal-ch-gan', homePosition: { x: 7.9, y: deskY, z: 2.3 } }),
      ];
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
      width: filter === 'new' ? 5.4 : 6.2,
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
