import {
  boxListsIntersect,
  boxesIntersect,
  DESK_SURFACE_OBSTACLE_ID,
  getActiveVariant,
  getAdapterPortExpectedOrientation,
  getAdapterPortSeatedAnchor,
  getAdapterRestingOrientation,
  getAdapterWorldBoxes,
  getAllStripObstacles,
  getPlacedDeviceBoxes,
  getPlugWorldBoxes,
  getSocketSeatedAnchor,
  isSwitchObstacleId,
  STRIP_BODY_OBSTACLE_ID,
  STRIP_CORD_OBSTACLE_ID,
} from './collision';
import { buildSocketBaseOrientation, multiplyOrientation, type Orientation3D } from './orientation';
import type {
  AdapterDefinition,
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

interface ResolvedWorldPose {
  attached: boolean;
  anchor: Vec3 | null;
  orientation: Orientation3D;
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
  getMismatchIssueCode: (
    expectedBase: Orientation3D,
    pinType: PinType,
    supports3Pin: boolean,
    actualOrientation: Orientation3D
  ) => IssueCode;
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
  reason?: string,
  obstacleId?: string
): void {
  target.collidingWith.push(collidingId);
  target.status = 'conflict';
  target.issueCode = issueCode;
  if (obstacleId !== undefined) target.obstacleId = obstacleId;
  if (reason !== undefined) target.reason = reason;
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
        const issueCode = ctx.getMismatchIssueCode(
          expectedBase,
          ad.pinType,
          sock.supports3Pin !== false,
          adState.orientation
        );
        adaptersEval[ad.id] = {
          adapterId: ad.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode,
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
        const issueCode = ctx.getMismatchIssueCode(
          expectedBase,
          ad.pinType,
          hostPort.supports3Pin !== false,
          adState.orientation
        );
        adaptersEval[ad.id] = {
          adapterId: ad.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode,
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
        const issueCode = ctx.getMismatchIssueCode(
          expectedBase,
          variant.pinType,
          sock.supports3Pin !== false,
          p.orientation
        );
        devicesEval[dev.id] = {
          deviceId: dev.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode,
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
        const issueCode = ctx.getMismatchIssueCode(
          expectedBase,
          variant.pinType,
          port.supports3Pin !== false,
          p.orientation
        );
        devicesEval[dev.id] = {
          deviceId: dev.id,
          status: 'wrong_orientation',
          collidingWith: [],
          issueCode,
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
        const isKnownEnvObstacle =
          obs.id === DESK_SURFACE_OBSTACLE_ID ||
          obs.id === STRIP_BODY_OBSTACLE_ID ||
          obs.id === STRIP_CORD_OBSTACLE_ID ||
          isSwitchObstacleId(obs.id);
        recordConflict(
          ev,
          obs.id,
          'obstacle_collision',
          isKnownEnvObstacle ? undefined : obs.label,
          obs.id
        );
      }
    }
  }

  // Pass 4: Pairwise 3D interference between all attached entities (including cables & siblings!)
  // Also evaluate pairwise interference within each unplugged adapter tree on the desk so
  // colliding sub-assemblies (e.g. two L-shaped USB cables on a desk charger) are caught immediately.
  const checkPairwiseInterference = (list: AttachedEntityBoxes[]): void => {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const evA = getEval(a);
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (boxListsIntersect(a.boxes, b.boxes)) {
          recordConflict(evA, b.id, 'entity_overlap');
          recordConflict(getEval(b), a.id, 'entity_overlap');
        }
      }
    }
  };

  checkPairwiseInterference(Array.from(boxesByEntity.values()));

  // Unplugged adapter trees (adapters resting on the desk with hosted devices/adapters)
  const adapterById = new Map<string, AdapterDefinition>(
    ctx.stage.adapters.map((ad) => [ad.id, ad])
  );
  const unpluggedAdapterPose = new Map<
    string,
    { rootId: string; rootRestingOri: Orientation3D; anchor: Vec3; orientation: Orientation3D }
  >();
  const resolveUnpluggedAdapterPose = (
    adapterId: string,
    visited = new Set<string>()
  ): { rootId: string; rootRestingOri: Orientation3D; anchor: Vec3; orientation: Orientation3D } | null => {
    const cached = unpluggedAdapterPose.get(adapterId);
    if (cached) return cached;
    if (visited.has(adapterId)) return null;
    visited.add(adapterId);

    const adState = ctx.adapters[adapterId];
    const adDef = adapterById.get(adapterId);
    if (!adState || !adDef || adState.socketId) return null;

    if (!adState.hostAdapterId) {
      const rootRestingOri = getAdapterRestingOrientation(adDef.ports);
      const pose = {
        rootId: adapterId,
        rootRestingOri,
        anchor: { x: 0, y: 0, z: 0 },
        orientation: multiplyOrientation(rootRestingOri, adState.orientation),
      };
      unpluggedAdapterPose.set(adapterId, pose);
      return pose;
    }

    if (!adState.hostPortId) return null;
    const parentPose = resolveUnpluggedAdapterPose(adState.hostAdapterId, visited);
    const parentPort = ctx.getAdapterPort(adState.hostAdapterId, adState.hostPortId);
    if (!parentPose || !parentPort) return null;

    const pose = {
      rootId: parentPose.rootId,
      rootRestingOri: parentPose.rootRestingOri,
      anchor: getAdapterPortSeatedAnchor(
        parentPort,
        parentPose.anchor,
        parentPose.orientation,
        adDef.pinType
      ),
      orientation: multiplyOrientation(parentPose.rootRestingOri, adState.orientation),
    };
    unpluggedAdapterPose.set(adapterId, pose);
    return pose;
  };

  const unpluggedTrees = new Map<string, AttachedEntityBoxes[]>();
  const ensureUnpluggedRootEntry = (
    rootId: string,
    rootRestingOri: Orientation3D
  ): AttachedEntityBoxes[] => {
    let list = unpluggedTrees.get(rootId);
    if (!list) {
      const rootDef = adapterById.get(rootId)!;
      const rootState = ctx.adapters[rootId];
      list = [
        {
          kind: 'adapter',
          id: rootId,
          boxes: getAdapterWorldBoxes(
            rootDef,
            { x: 0, y: 0, z: 0 },
            multiplyOrientation(rootRestingOri, rootState.orientation)
          ),
        },
      ];
      unpluggedTrees.set(rootId, list);
    }
    return list;
  };

  for (const ad of ctx.stage.adapters) {
    const adState = ctx.adapters[ad.id];
    if (!adState || adState.socketId || !adState.hostAdapterId) continue;
    if (adaptersEval[ad.id]?.status !== 'unplugged') continue;
    const pose = resolveUnpluggedAdapterPose(ad.id);
    if (!pose) continue;
    const list = ensureUnpluggedRootEntry(pose.rootId, pose.rootRestingOri);
    list.push({
      kind: 'adapter',
      id: ad.id,
      boxes: getAdapterWorldBoxes(ad, pose.anchor, pose.orientation),
    });
  }

  for (const dev of ctx.stage.devices) {
    const p = ctx.placements[dev.id];
    if (!p || p.socketId || !p.hostAdapterId || !p.hostPortId) continue;
    if (devicesEval[dev.id]?.status !== 'unplugged') continue;
    const hostPose = resolveUnpluggedAdapterPose(p.hostAdapterId);
    const port = ctx.getAdapterPort(p.hostAdapterId, p.hostPortId);
    if (!hostPose || !port) continue;
    const variant = getActiveVariant(dev, p.mode);
    const anchor = getAdapterPortSeatedAnchor(
      port,
      hostPose.anchor,
      hostPose.orientation,
      variant.pinType
    );
    const list = ensureUnpluggedRootEntry(hostPose.rootId, hostPose.rootRestingOri);
    list.push({
      kind: 'device',
      id: dev.id,
      boxes: getPlugWorldBoxes(
        variant,
        anchor,
        multiplyOrientation(hostPose.rootRestingOri, p.orientation)
      ),
    });
  }

  for (const treeEntities of unpluggedTrees.values()) {
    if (treeEntities.length >= 2) {
      checkPairwiseInterference(treeEntities);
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
