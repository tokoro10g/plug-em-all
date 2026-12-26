import {
  boxListsIntersect,
  boxesIntersect,
  getActiveVariant,
  getAdapterPortExpectedOrientation,
  getAdapterWorldBoxes,
  getAllStripObstacles,
  getPlacedDeviceBoxes,
  getPlugWorldBoxes,
  getSocketSeatedAnchor,
} from './collision';
import { buildSocketBaseOrientation, type Orientation3D } from './orientation';
import type {
  AdapterPlacementState,
  AdapterPortDefinition,
  BoardEvaluation,
  Box3D,
  DeviceEvaluation,
  DevicePlacementState,
  IssueCode,
  PinType,
  SocketDefinition,
  StageDefinition,
  Vec3,
} from './types';

export interface AdapterEvaluation {
  adapterId: string;
  status: 'unplugged' | 'valid' | 'wrong_orientation' | 'conflict';
  collidingWith: string[];
  issueCode?: IssueCode;
  obstacleId?: string;
  reason?: string;
}

export interface ExtendedBoardEvaluation extends BoardEvaluation {
  adapters: Record<string, AdapterEvaluation>;
}

export interface ResolvedWorldPose {
  attached: boolean;
  anchor: Vec3 | null;
  orientation: Orientation3D;
}

export interface OrientationMismatchInfo {
  issueCode: IssueCode;
  reason: string;
}

export interface BoardEvaluatorContext {
  stage: StageDefinition;
  placements: Record<string, DevicePlacementState>;
  adapters: Record<string, AdapterPlacementState>;
  getSocket: (socketId: string) => SocketDefinition | undefined;
  getAdapterPort: (adapterId: string, portId?: string | null) => AdapterPortDefinition | undefined;
  resolveAdapterWorldPose: (adapterId: string) => ResolvedWorldPose;
  resolveDeviceWorldPose: (deviceId: string) => ResolvedWorldPose;
  isOrientationAccepted3D: (
    sock: SocketDefinition,
    pinType: PinType,
    orientation: Orientation3D
  ) => boolean;
  isOrientationAcceptedByAdapterPort: (
    port: AdapterPortDefinition,
    hostOrientation: Orientation3D,
    pinType: PinType,
    orientation: Orientation3D
  ) => boolean;
  getMismatchInfoForBase: (
    expectedBase: Orientation3D,
    pinType: PinType,
    supports3Pin: boolean,
    actualOrientation: Orientation3D,
    hostLabel: string
  ) => OrientationMismatchInfo;
}

interface AttachedEntityBoxes {
  kind: 'device' | 'adapter';
  id: string;
  boxes: Box3D[];
}

function recordConflict(
  target: DeviceEvaluation | AdapterEvaluation,
  collidingId: string,
  issueCode: IssueCode,
  reason: string,
  obstacleId?: string
): void {
  target.collidingWith.push(collidingId);
  target.status = 'conflict';
  target.issueCode = issueCode;
  if (obstacleId !== undefined) target.obstacleId = obstacleId;
  target.reason = reason;
}

/**
 * Pure 5-pass board evaluation:
 * 1. Validate adapters (strip socket or daisy-chained host port).
 * 2. Validate devices (strip socket or adapter port).
 * 3. Check all attached entities against explicit obstacles, strip chassis, and desk.
 * 4. Check pairwise 3D interference between attached entities (including cables).
 * 5. Propagate host adapter failure down arbitrary daisy-chains.
 */
export function evaluateBoardState(ctx: BoardEvaluatorContext): ExtendedBoardEvaluation {
  const devicesEval: Record<string, DeviceEvaluation> = {};
  const adaptersEval: Record<string, AdapterEvaluation> = {};
  const boxesByEntity = new Map<string, AttachedEntityBoxes>();

  // Pass 1: Evaluate all reusable AC adapters (direct on strip OR daisy-chained inside another adapter)
  for (const ad of ctx.stage.adapters) {
    const adState = ctx.adapters[ad.id];
    if (!adState || (!adState.socketId && !adState.hostAdapterId)) {
      adaptersEval[ad.id] = { adapterId: ad.id, status: 'unplugged', collidingWith: [] };
      continue;
    }

    if (adState.socketId) {
      const sock = ctx.getSocket(adState.socketId);
      if (!sock || sock.type !== 'ac') {
        adaptersEval[ad.id] = {
          adapterId: ad.id,
          status: 'conflict',
          collidingWith: [],
          issueCode: 'wrong_port',
          reason: 'ACコンセントに挿してください',
        };
        continue;
      }
      const boxes = getAdapterWorldBoxes(
        ad,
        getSocketSeatedAnchor(sock, ad.pinType),
        adState.orientation
      );
      boxesByEntity.set(`adapter:${ad.id}`, { kind: 'adapter', id: ad.id, boxes });

      if (!ctx.isOrientationAccepted3D(sock, ad.pinType, adState.orientation)) {
        const expectedBase = buildSocketBaseOrientation(
          sock.normal ?? { x: 0, y: 1, z: 0 },
          sock.baseRotation ?? 0
        );
        const mismatch = ctx.getMismatchInfoForBase(
          expectedBase,
          ad.pinType,
          sock.supports3Pin !== false,
          adState.orientation,
          '穴'
        );
        adaptersEval[ad.id] = {
          adapterId: ad.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode: mismatch.issueCode,
          reason: mismatch.reason,
        };
      } else {
        adaptersEval[ad.id] = { adapterId: ad.id, status: 'valid', collidingWith: [] };
      }
    } else if (adState.hostAdapterId && adState.hostPortId) {
      const hostPort = ctx.getAdapterPort(adState.hostAdapterId, adState.hostPortId);
      const hostState = ctx.adapters[adState.hostAdapterId];
      if (!hostPort || !hostState || hostPort.type !== 'ac') {
        adaptersEval[ad.id] = {
          adapterId: ad.id,
          status: 'conflict',
          collidingWith: [],
          issueCode: 'wrong_port',
          reason: 'AC口に挿してください',
        };
        continue;
      }

      if (
        !ctx.isOrientationAcceptedByAdapterPort(
          hostPort,
          hostState.orientation,
          ad.pinType,
          adState.orientation
        )
      ) {
        const expectedBase = getAdapterPortExpectedOrientation(hostPort, hostState.orientation);
        const mismatch = ctx.getMismatchInfoForBase(
          expectedBase,
          ad.pinType,
          hostPort.supports3Pin !== false,
          adState.orientation,
          'アダプター'
        );
        adaptersEval[ad.id] = {
          adapterId: ad.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode: mismatch.issueCode,
          reason: mismatch.reason,
        };
        continue;
      }

      const worldPose = ctx.resolveAdapterWorldPose(ad.id);
      if (!worldPose.attached || !worldPose.anchor) {
        adaptersEval[ad.id] = { adapterId: ad.id, status: 'unplugged', collidingWith: [] };
        continue;
      }

      const boxes = getAdapterWorldBoxes(ad, worldPose.anchor, worldPose.orientation);
      boxesByEntity.set(`adapter:${ad.id}`, { kind: 'adapter', id: ad.id, boxes });
      adaptersEval[ad.id] = { adapterId: ad.id, status: 'valid', collidingWith: [] };
    }
  }

  // Pass 2: Evaluate all devices (direct on strip socket OR hosted inside any adapter port)
  for (const dev of ctx.stage.devices) {
    const p = ctx.placements[dev.id];
    const variant = getActiveVariant(dev, p.mode);

    if (p.socketId) {
      const sock = ctx.getSocket(p.socketId);
      if (!sock || sock.type !== p.mode) {
        devicesEval[dev.id] = {
          deviceId: dev.id,
          status: 'wrong_port',
          collidingWith: [],
          issueCode: 'wrong_port',
          reason: '端子形状が一致しません',
        };
        continue;
      }
      const boxes = getPlacedDeviceBoxes(dev, p, sock);
      boxesByEntity.set(`device:${dev.id}`, { kind: 'device', id: dev.id, boxes });

      if (!ctx.isOrientationAccepted3D(sock, variant.pinType, p.orientation)) {
        const expectedBase = buildSocketBaseOrientation(
          sock.normal ?? { x: 0, y: 1, z: 0 },
          sock.baseRotation ?? 0
        );
        const mismatch = ctx.getMismatchInfoForBase(
          expectedBase,
          variant.pinType,
          sock.supports3Pin !== false,
          p.orientation,
          '穴'
        );
        devicesEval[dev.id] = {
          deviceId: dev.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode: mismatch.issueCode,
          reason: mismatch.reason,
        };
      } else {
        devicesEval[dev.id] = { deviceId: dev.id, status: 'valid', collidingWith: [] };
      }
    } else if (p.hostAdapterId && p.hostPortId) {
      const port = ctx.getAdapterPort(p.hostAdapterId, p.hostPortId);
      const hostState = ctx.adapters[p.hostAdapterId];
      if (!port || !hostState) {
        devicesEval[dev.id] = { deviceId: dev.id, status: 'unplugged', collidingWith: [] };
        continue;
      }

      if (
        !ctx.isOrientationAcceptedByAdapterPort(
          port,
          hostState.orientation,
          variant.pinType,
          p.orientation
        )
      ) {
        const expectedBase = getAdapterPortExpectedOrientation(port, hostState.orientation);
        const mismatch = ctx.getMismatchInfoForBase(
          expectedBase,
          variant.pinType,
          port.supports3Pin !== false,
          p.orientation,
          '充電器'
        );
        devicesEval[dev.id] = {
          deviceId: dev.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode: mismatch.issueCode,
          reason: mismatch.reason,
        };
        continue;
      }

      const worldPose = ctx.resolveDeviceWorldPose(dev.id);
      if (!worldPose.attached || !worldPose.anchor) {
        devicesEval[dev.id] = { deviceId: dev.id, status: 'unplugged', collidingWith: [] };
        continue;
      }

      const boxes = getPlugWorldBoxes(variant, worldPose.anchor, worldPose.orientation);
      boxesByEntity.set(`device:${dev.id}`, { kind: 'device', id: dev.id, boxes });
      devicesEval[dev.id] = { deviceId: dev.id, status: 'valid', collidingWith: [] };
    } else {
      devicesEval[dev.id] = { deviceId: dev.id, status: 'unplugged', collidingWith: [] };
    }
  }

  // Pass 3: Check all attached entities against explicit obstacles + strip chassis body + desk surface!
  const allObstacles = getAllStripObstacles(ctx.stage.strip);
  const getEval = (ent: AttachedEntityBoxes): DeviceEvaluation | AdapterEvaluation =>
    ent.kind === 'device' ? devicesEval[ent.id] : adaptersEval[ent.id];

  for (const ent of boxesByEntity.values()) {
    const ev = getEval(ent);
    for (const obs of allObstacles) {
      if (ent.boxes.some((b) => boxesIntersect(b, obs.box))) {
        recordConflict(ev, obs.id, 'obstacle_collision', `${obs.label}に干渉しています`, obs.id);
      }
    }
  }

  // Pass 4: Pairwise 3D interference between all attached entities (including cables & siblings!)
  const entities = Array.from(boxesByEntity.values());
  for (let i = 0; i < entities.length; i++) {
    const a = entities[i];
    const evA = getEval(a);
    for (let j = i + 1; j < entities.length; j++) {
      const b = entities[j];
      if (boxListsIntersect(a.boxes, b.boxes)) {
        const msg = '隣のプラグ・ケーブルと物理的に干渉しています';
        recordConflict(evA, b.id, 'entity_overlap', msg);
        recordConflict(getEval(b), a.id, 'entity_overlap', msg);
      }
    }
  }

  // Pass 5: Propagate host adapter failure down arbitrary adapter daisy-chains!
  let changed = true;
  let guard = 0;
  while (changed && guard < ctx.stage.adapters.length + 2) {
    changed = false;
    guard++;
    for (const ad of ctx.stage.adapters) {
      const st = ctx.adapters[ad.id];
      if (!st?.hostAdapterId) continue;
      const parentEval = adaptersEval[st.hostAdapterId];
      const selfEval = adaptersEval[ad.id];
      if (
        parentEval &&
        selfEval &&
        selfEval.status === 'valid' &&
        (parentEval.status === 'conflict' || parentEval.status === 'wrong_orientation')
      ) {
        selfEval.status = parentEval.status;
        selfEval.issueCode = parentEval.issueCode;
        selfEval.obstacleId = parentEval.obstacleId;
        selfEval.reason = parentEval.reason;
        changed = true;
      }
    }
  }

  for (const dev of ctx.stage.devices) {
    const p = ctx.placements[dev.id];
    if (!p.hostAdapterId) continue;
    const hostEval = adaptersEval[p.hostAdapterId];
    if (hostEval && (hostEval.status === 'conflict' || hostEval.status === 'wrong_orientation')) {
      const devEv = devicesEval[dev.id];
      if (devEv.status === 'valid') {
        devEv.status = hostEval.status;
        devEv.issueCode = hostEval.issueCode;
        devEv.obstacleId = hostEval.obstacleId;
        devEv.reason = hostEval.reason;
      }
    }
  }

  let poweredCount = 0;
  let conflictCount = 0;
  for (const ev of Object.values(devicesEval)) {
    if (ev.status === 'valid') poweredCount += 1;
    if (ev.status === 'conflict' || ev.status === 'wrong_orientation') {
      conflictCount += 1;
    }
  }
  for (const ev of Object.values(adaptersEval)) {
    if (ev.status === 'conflict' || ev.status === 'wrong_orientation') {
      conflictCount += 1;
    }
  }

  const totalCount = ctx.stage.devices.length;
  return {
    devices: devicesEval,
    adapters: adaptersEval,
    poweredCount,
    totalCount,
    conflictCount,
    isCleared: poweredCount === totalCount && conflictCount === 0,
  };
}
