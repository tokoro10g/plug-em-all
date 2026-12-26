import {
  boxListsIntersect,
  boxesIntersect,
  getActiveVariant,
  getAdapterPortExpectedOrientation,
  getAdapterPortSeatedAnchor,
  getAdapterPortWorldNormal,
  getAdapterWorldBoxes,
  getAllStripObstacles,
  getPlugWorldBoxes,
  getSocketSeatedAnchor,
} from '../core/collision';
import type { GameStateManager } from '../core/gameState';
import {
  alignOrientationToNormal,
  buildSocketBaseOrientation,
  orientationFromYStep,
  rotateOrientationAroundNormal,
  type Orientation3D,
} from '../core/orientation';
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
  createSingleUsbACharger,
  createSlimDualUsbACharger,
  createUsbACable,
  createUsbCCable,
  createYSplitterExtension,
} from '../core/parts';
import type {
  AdapterDefinition,
  AdapterPortDefinition,
  Box3D,
  DeviceDefinition,
  PinType,
  PortType,
  PowerStripDefinition,
  RotationStep,
  SocketDefinition,
  StageDefinition,
  Vec3,
} from '../core/types';
import type { OpeningSetup, OpeningStep } from './OpeningController';

interface OpenPortSlot {
  kind: 'socket' | 'adapter-port';
  socket?: SocketDefinition;
  parentAdapterId?: string;
  parentPort?: AdapterPortDefinition;
  parentAnchor?: Vec3;
  parentOri?: Orientation3D;
  type: PortType;
  supports3Pin?: boolean;
  normal: Vec3;
  baseRotation: RotationStep;
  depth: number;
}

function orientationsEqual(a: Orientation3D, b: Orientation3D): boolean {
  for (let i = 0; i < 9; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function countClockwiseRotations(
  startOri: Orientation3D,
  normal: Vec3,
  targetOri: Orientation3D
): number {
  let cur = startOri;
  for (let k = 0; k < 4; k++) {
    if (orientationsEqual(cur, targetOri)) return k;
    cur = rotateOrientationAroundNormal(cur, normal, -1);
  }
  return -1;
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function getAllowedStepsForPin(pinType: PinType): RotationStep[] {
  switch (pinType) {
    case 'ac-3pin':
    case 'usb-a':
      return [0];
    case 'ac-2pin':
    case 'usb-c':
      return [0, 2];
  }
}

function buildMegaBaseStrip(targetParts = 100): PowerStripDefinition {
  const rows = targetParts >= 400 ? 4 : targetParts >= 160 ? 3 : 2;
  const cols = Math.max(4, Math.min(18, Math.ceil(targetParts / (rows * 12))));
  const colPitch = 1.32;
  const rowPitch = 1.12;

  const usableWidth = (cols - 1) * colPitch;
  const width = Math.max(5.4, usableWidth + 2.4);
  const depth = Math.max(2.2, (rows - 1) * rowPitch + 1.2);
  const height = 0.78;
  const deskY = -height;

  const sockets: SocketDefinition[] = [];
  let idx = 0;

  // Top AC grid (rows x cols)
  const startX = -usableWidth / 2 - 0.35;
  const startZ = -((rows - 1) * rowPitch) / 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sockets.push({
        id: `t-${r}-${c}`,
        type: 'ac',
        supports3Pin: true,
        x: Number((startX + c * colPitch).toFixed(2)),
        y: 0,
        z: Number((startZ + r * rowPitch).toFixed(2)),
        baseRotation: 0,
        label: String(++idx),
      });
    }
  }

  // Front & back side AC rows
  const sideCols = Math.max(2, Math.floor(cols * 0.7));
  const sidePitch = Math.max(1.5, usableWidth / Math.max(1, sideCols - 1));
  for (let i = 0; i < sideCols; i++) {
    const x = Number((-usableWidth / 2 - 0.25 + i * sidePitch).toFixed(2));
    sockets.push({
      id: `s-f-${i}`,
      type: 'ac',
      supports3Pin: false,
      x,
      y: -0.39,
      z: -depth / 2,
      normal: { x: 0, y: 0, z: -1 },
      baseRotation: 0,
      label: `F${i + 1}`,
    });
    sockets.push({
      id: `s-b-${i}`,
      type: 'ac',
      supports3Pin: false,
      x,
      y: -0.39,
      z: depth / 2,
      normal: { x: 0, y: 0, z: 1 },
      baseRotation: 0,
      label: `B${i + 1}`,
    });
  }

  // End AC socket (opposite the power cord, which always exits at -X)
  sockets.push({
    id: 's-e1',
    type: 'ac',
    supports3Pin: false,
    x: width / 2,
    y: -0.39,
    z: 0,
    normal: { x: 1, y: 0, z: 0 },
    baseRotation: 0,
    label: 'E1',
  });

  // USB bank on the +X end
  const usbX = Number((width / 2 - 0.42).toFixed(2));
  const usbCount = Math.min(rows + 2, 6);
  const usbSpan = Math.min(depth - 0.9, (usbCount - 1) * 0.56);
  for (let i = 0; i < usbCount; i++) {
    const z = usbCount > 1 ? -usbSpan / 2 + (i / (usbCount - 1)) * usbSpan : 0;
    sockets.push({
      id: `u-${i}`,
      type: i % 2 === 0 ? 'usb-a' : 'usb-c',
      x: usbX,
      y: 0,
      z: Number(z.toFixed(2)),
      baseRotation: 0,
      label: `U${i + 1}`,
    });
  }

  return {
    width,
    depth,
    height,
    centerX: 0,
    centerZ: 0,
    deskY,
    bodyColor: pick(['#f1f5f9', '#1e293b', '#e7e5e4', '#334155']),
    sockets,
    obstacles: [],
    surfaceTheme: pick([
      'desk-light',
      'desk-wood',
      'desk-walnut',
      'desk-linen',
      'desk-sage',
      'desk-charcoal',
      'desk-slate',
      'floor-tile',
      'floor-grass',
    ]),
  };
}

function getSlotAnchor(slot: OpenPortSlot, childPinType: PinType): Vec3 {
  if (slot.kind === 'socket' && slot.socket) {
    return getSocketSeatedAnchor(slot.socket, childPinType);
  }
  return getAdapterPortSeatedAnchor(
    slot.parentPort!,
    slot.parentAnchor!,
    slot.parentOri!,
    childPinType
  );
}

function getSlotExpectedBaseOri(slot: OpenPortSlot): Orientation3D {
  if (slot.kind === 'socket' && slot.socket) {
    return buildSocketBaseOrientation(
      slot.socket.normal ?? { x: 0, y: 1, z: 0 },
      slot.socket.baseRotation ?? 0
    );
  }
  return getAdapterPortExpectedOrientation(slot.parentPort!, slot.parentOri!);
}

/**
 * Dev-only procedural mega tako-ashi generator (~50 parts).
 * Uses greedy 3D AABB collision checks instead of the exact solver so it runs in milliseconds!
 */
export function generateMegaOpeningSetup(
  getGame: () => GameStateManager,
  targetParts = 50
): OpeningSetup & {
  adapterCount: number;
  deviceCount: number;
  suggestedEndZoom: number;
  suggestedRadius: number;
  suggestedCenter: Vec3;
} {
  const strip = buildMegaBaseStrip(targetParts);
  const deskY = strip.deskY ?? -strip.height;
  const obstacleBoxes: Box3D[] = getAllStripObstacles(strip).map((o) => o.box);
  const placedBoxes: Box3D[] = [];
  const adapters: AdapterDefinition[] = [];
  const devices: DeviceDefinition[] = [];
  const steps: OpeningStep[] = [];

  const fits = (boxes: Box3D[]): boolean => {
    for (const b of boxes) {
      if (b.minY < deskY + 0.002) return false;
      for (const obs of obstacleBoxes) {
        if (boxesIntersect(b, obs, 0)) return false;
      }
    }
    if (boxListsIntersect(boxes, placedBoxes, 0)) return false;
    return true;
  };

  let openSlots: OpenPortSlot[] = strip.sockets.map((sock) => ({
    kind: 'socket',
    socket: sock,
    type: sock.type,
    supports3Pin: sock.supports3Pin,
    normal: sock.normal ?? { x: 0, y: 1, z: 0 },
    baseRotation: sock.baseRotation ?? 0,
    depth: 0,
  }));

  let adSeq = 0;
  let devSeq = 0;
  const maxAdapters = Math.min(targetParts, Math.max(12, Math.floor(targetParts * 0.58)));
  const maxDepth = targetParts >= 400 ? 12 : targetParts >= 150 ? 9 : targetParts >= 90 ? 6 : targetParts >= 60 ? 5 : 4;
  const maxGuard = Math.max(220, targetParts * 6);

  const adapterFactories: Array<(id: string) => AdapterDefinition> = [
    (id) => createCorner3WayTap({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, variant: pick(['white', 'black']) }),
    (id) => createRotatedTopTripleTap({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, color: pick(['#f8fafc', '#272a30']) }),
    (id) => createYSplitterExtension({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, color: pick(['#f4f4f5', '#272a30']) }),
    (id) => createShortBentExtension({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, color: pick(['#f4f4f5', '#272a30']) }),
    (id) => create3PinExtension({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, color: pick(['#27272a', '#f4f4f5']) }),
    (id) => create2Pto3PAdapter({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, variant: pick(['white', 'black']) }),
    (id) => createSingleUsbACharger({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, variant: pick(['white', 'black']) }),
    (id) => createDualUsbACharger({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, variant: pick(['white', 'black']) }),
    (id) => createSlimDualUsbACharger({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, variant: pick(['white', 'black']) }),
    (id) => createComboUsbCharger({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, color: pick(['#f8fafc', '#272a30']) }),
    (id) => createCompactCubeUsbACharger({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, variant: pick(['white', 'black']) }),
    (id) => createSidePortUsbACharger({ id, homePosition: { x: -4.5, y: deskY, z: 3.5 }, variant: pick(['white', 'black']) }),
  ];

  // Phase 1: Grow branching adapter tree (breadths first with randomness for maximum tako-ashi chaos!)
  let guard = 0;
  let failStreak = 0;
  while (adapters.length < maxAdapters && guard < maxGuard && failStreak < 120) {
    guard++;
    const acSlots = openSlots.filter((s) => s.type === 'ac' && s.depth < maxDepth);
    if (acSlots.length === 0) break;

    // Slightly favor shallower slots so the tower blooms outward before spiraling upward
    acSlots.sort((a, b) => a.depth - b.depth + (Math.random() - 0.5) * 1.6);
    const slot = acSlots[0];
    const slotIdx = openSlots.indexOf(slot);

    let placed = false;
    const factories = shuffle(adapterFactories);
    for (const makeAdapter of factories) {
      const id = `mega-ad-${++adSeq}`;
      const ad = makeAdapter(id);
      if (ad.pinType === 'ac-3pin' && !slot.supports3Pin) continue;
      // Avoid stacking two 3P converters back-to-back
      if (id.includes('ad') && ad.ports.length === 1 && ad.ports[0].supports3Pin && slot.depth >= 2) {
        continue;
      }

      const anchor = getSlotAnchor(slot, ad.pinType);
      const baseOri = getSlotExpectedBaseOri(slot);
      const stepsToTry = shuffle(getAllowedStepsForPin(ad.pinType));

      for (const rotStep of stepsToTry) {
        let ori = baseOri;
        for (let r = 0; r < rotStep; r++) {
          ori = rotateOrientationAroundNormal(ori, slot.normal, -1);
        }
        const boxes = getAdapterWorldBoxes(ad, anchor, ori);
        if (!fits(boxes)) continue;

        const initialAdOri = orientationFromYStep(ad.initialRotation ?? 0);
        const startOri = alignOrientationToNormal(initialAdOri, slot.normal);
        const rotCount = countClockwiseRotations(startOri, slot.normal, ori);
        if (rotCount < 0) continue;

        placedBoxes.push(...boxes);
        adapters.push(ad);
        openSlots.splice(slotIdx, 1);

        if (slot.kind === 'socket' && slot.socket) {
          const sockId = slot.socket.id;
          steps.push({ kind: 'place', run: () => getGame().placeAdapter(id, sockId, false) });
        } else {
          const parentId = slot.parentAdapterId!;
          const parentPortId = slot.parentPort!.id;
          steps.push({
            kind: 'place',
            run: () => getGame().placeAdapterOnAdapter(id, parentId, parentPortId, false),
          });
        }
        for (let r = 0; r < rotCount; r++) {
          steps.push({ kind: 'rotate', run: () => getGame().rotateAdapter(id, false) });
        }

        // Push child ports to open pool
        for (const childPort of ad.ports) {
          const childNormal = getAdapterPortWorldNormal(childPort, ori);
          openSlots.push({
            kind: 'adapter-port',
            parentAdapterId: id,
            parentPort: childPort,
            parentAnchor: anchor,
            parentOri: ori,
            type: childPort.type,
            supports3Pin: childPort.supports3Pin,
            normal: childNormal,
            baseRotation: childPort.baseRotation ?? 0,
            depth: slot.depth + 1,
          });
        }

        placed = true;
        break;
      }
      if (placed) break;
    }

    if (!placed) {
      failStreak++;
      // Remove unfillable slot from adapter expansion (leave it for Phase 2 small devices)
      slot.depth = maxDepth + 1;
    } else {
      failStreak = 0;
    }
  }

  // Phase 2: Pack EVERY remaining open port with compatible devices/cables up to targetParts!
  const acDeviceFactories: Array<(id: string) => DeviceDefinition> = [
    (id) => createPlain2PinPlug({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, color: pick(['#1e293b', '#f8fafc', '#64748b']) }),
    (id) => createSideExitPlug({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, color: pick(['#1e293b', '#f8fafc', '#64748b']) }),
    (id) => createLShapedPlug({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, color: pick(['#1e293b', '#f8fafc', '#64748b']) }),
    (id) => createLargeWallWart({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, color: pick(['#1e293b', '#f8fafc', '#475569']) }),
    (id) => createGrounded3PinPlug({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, color: pick(['#1e293b', '#475569']) }),
  ];

  const remainingSlots = shuffle(openSlots);
  for (const slot of remainingSlots) {
    if (adapters.length + devices.length >= targetParts) break;

    let candidates: Array<(id: string) => DeviceDefinition>;
    if (slot.type === 'usb-a') {
      candidates = shuffle([
        (id) => createUsbACable({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, variant: pick(['white', 'black', 'red', 'silver-braid']) }),
        (id) => createLShapedUsbACable({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, variant: pick(['white', 'black', 'red', 'silver-braid']) }),
      ]);
    } else if (slot.type === 'usb-c') {
      candidates = shuffle([
        (id) => createUsbCCable({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, variant: pick(['teal', 'silver', 'dark', 'red', 'silver-braid']) }),
        (id) => createLShapedUsbCCable({ id, name: id, homePosition: { x: 4.5, y: deskY, z: -3.5 }, variant: pick(['teal', 'silver', 'dark', 'red', 'silver-braid']) }),
      ]);
    } else {
      candidates = shuffle(acDeviceFactories);
    }

    let placed = false;
    for (const makeDev of candidates) {
      const id = `mega-dev-${++devSeq}`;
      const dev = makeDev(id);
      const variant = getActiveVariant(dev, dev.defaultMode);
      if (variant.pinType === 'ac-3pin' && !slot.supports3Pin) continue;

      const anchor = getSlotAnchor(slot, variant.pinType);
      const baseOri = getSlotExpectedBaseOri(slot);
      const stepsToTry = shuffle(getAllowedStepsForPin(variant.pinType));

      for (const rotStep of stepsToTry) {
        let ori = baseOri;
        for (let r = 0; r < rotStep; r++) {
          ori = rotateOrientationAroundNormal(ori, slot.normal, -1);
        }
        const boxes = getPlugWorldBoxes(variant, anchor, ori);
        if (!fits(boxes)) continue;

        const initDevOri = orientationFromYStep(
          variant.initialRotation ?? variant.allowedRotations[0] ?? 0
        );
        const startOri = alignOrientationToNormal(initDevOri, slot.normal);
        const rotCount = countClockwiseRotations(startOri, slot.normal, ori);
        if (rotCount < 0) continue;

        placedBoxes.push(...boxes);
        devices.push(dev);

        if (slot.kind === 'socket' && slot.socket) {
          const sockId = slot.socket.id;
          steps.push({ kind: 'place', run: () => getGame().placeDevice(id, sockId, false) });
        } else {
          const parentId = slot.parentAdapterId!;
          const parentPortId = slot.parentPort!.id;
          steps.push({
            kind: 'place',
            run: () => getGame().placeDeviceOnAdapter(id, parentId, parentPortId, false),
          });
        }
        for (let r = 0; r < rotCount; r++) {
          steps.push({ kind: 'rotate', run: () => getGame().rotateDevice(id, false) });
        }
        placed = true;
        break;
      }
      if (placed) break;
    }
  }

  const stage: StageDefinition = {
    id: `mega-sandbox-${Date.now()}`,
    number: 0,
    title: `MEGA TAKO-ASHI (${adapters.length + devices.length} parts)`,
    parMoves: 1,
    strip,
    adapters,
    devices,
    rankThresholds: { S: 60000, A: 120000, B: 180000 },
  };

  // Compute exact bounding box of the whole assembly (strip + all placed parts) to frame it automatically
  let minX = -strip.width / 2;
  let maxX = strip.width / 2;
  let minY = -strip.height;
  let maxY = 0;
  let minZ = -strip.depth / 2;
  let maxZ = strip.depth / 2;
  for (const b of placedBoxes) {
    if (b.minX < minX) minX = b.minX;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxY > maxY) maxY = b.maxY;
    if (b.minZ < minZ) minZ = b.minZ;
    if (b.maxZ > maxZ) maxZ = b.maxZ;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const spanZ = maxZ - minZ;
  const radius = 0.5 * Math.hypot(spanX, spanY, spanZ);
  // Perspective FOV 40deg => sin(20deg) ≈ 0.342; divide by typical baseDistance (~11.4)
  const fitDistance = (radius / Math.sin((20 * Math.PI) / 180)) * 0.92;
  const suggestedEndZoom = Math.max(1.0, fitDistance / 11.4);

  const suggestedCenter: Vec3 = {
    x: 0.5 * (minX + maxX),
    y: 0.5 * (minY + maxY),
    z: 0.5 * (minZ + maxZ),
  };

  return {
    stage,
    steps,
    adapterCount: adapters.length,
    deviceCount: devices.length,
    suggestedEndZoom,
    suggestedRadius: radius,
    suggestedCenter,
  };
}
