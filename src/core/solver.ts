import {
  boxListsIntersect,
  boxesIntersect,
  getActiveVariant,
  getAdapterPortExpectedOrientation,
  getAdapterPortSeatedAnchor,
  getAdapterPortWorldAnchor,
  getAdapterPortWorldNormal,
  getAdapterWorldBoxes,
  getAllStripObstacles,
  getPlugWorldBoxes,
  getSeatedAnchorOffset,
  getSocketSeatedAnchor,
} from './collision';
import { GameStateManager } from './gameState';
import {
  alignOrientationToNormal,
  buildSocketBaseOrientation,
  multiplyOrientation,
  orientationFromYStep,
  transposeOrientation,
  type Orientation3D,
} from './orientation';
import {
  buildSearchShards,
  countMultiplicityDP,
  solveShardKernel,
  type FlatSolverModel,
  type SearchShard,
  type ShardResult,
} from './solverKernel.js';
import type {
  AdapterDefinition,
  AdapterPlacementState,
  AdapterPortDefinition,
  Box3D,
  DeviceDefinition,
  DevicePlacementState,
  PortType,
  RotationStep,
  StageDefinition,
  Vec3,
} from './types';

import { decodeRouteCode, formatStageAnalysis } from './solverFormat';

export { formatStageAnalysis };

interface AdapterChainLink {
  adapterId: string;
  portId: string;
  orientation: Orientation3D;
}

interface CandidateMeta {
  deviceIndex: number;
  deviceId: string;
  mode: PortType;
  /** Resource bitmask occupying socket (and optional reusable adapter brick!). */
  resourceMask: number;
  socketIndex: number;
  socketId: string;
  adapterId: string | null;
  portId: string | null;
  /** Full root-to-leaf adapter chain when using multi-port or daisy-chained adapters. */
  adapterChain?: AdapterChainLink[];
  rotationStep: RotationStep;
  orientation: Orientation3D;
  adapterOrientation: Orientation3D | null;
  boxes: Box3D[];
  hitsObstacle: boolean;
  geometryKey: string;
  assignKey: string;
}

export interface PreparedStageModel {
  stage: StageDefinition;
  searchOrderOriginalIdx: number[];
  candidates: CandidateMeta[];
  flatModel: FlatSolverModel;
  totalRawRotationCombinations: number;
}

interface SolutionEntry {
  deviceId: string;
  mode: PortType;
  socketId: string;
  adapterId: string | null;
  portId: string | null;
  adapterChain?: AdapterChainLink[];
  rotationStep: RotationStep;
  orientation: Orientation3D;
  adapterOrientation: Orientation3D | null;
}

export interface StageSolution {
  entries: SolutionEntry[];
  routeKey: string;
  geometrySignature: string;
}

export interface FixedBoard {
  devices: Record<string, DevicePlacementState>;
  adapters: Record<string, AdapterPlacementState>;
}

interface SolverOptions {
  maxSolutionsToStore?: number;
  sampleCount?: number;
  collectUniqueSets?: boolean;
  stopAfterSolutions?: number;
  fixedBoard?: FixedBoard;
}

export interface StageAnalysisResult {
  stageId: string;
  stageTitle: string;
  deviceCount: number;
  socketCount: number;
  totalPinAlignedCombinations: number;
  totalRawRotationCombinations: number;
  validSolutionCount: number;
  uniqueGeometrySolutionCount: number;
  uniqueSocketAssignmentCount: number;
  solutionRate: number;
  solutionsByRoute: Record<
    string,
    { total: number; uniqueGeometry: number; uniqueAssignments: number }
  >;
  failureBreakdown: {
    obstacleCollision: number;
    plugToPlugCollision: number;
  };
  solutions: StageSolution[];
  sampleUniqueSolutions: StageSolution[];
  elapsedMs: number;
  workersUsed: number;
}

function roundBoxKey(box: Box3D): string {
  const r = (n: number) => Math.round(n * 1000);
  return `${r(box.minX)},${r(box.maxX)},${r(box.minY)},${r(box.maxY)},${r(box.minZ)},${r(box.maxZ)}`;
}

function makeGeometryKey(
  deviceId: string,
  mode: PortType,
  socketId: string,
  adapterSig: string | null,
  boxes: Box3D[]
): string {
  const boxSig = boxes.map(roundBoxKey).sort().join('|');
  return `${deviceId}:${mode}${adapterSig ? `(${adapterSig})` : ''}@${socketId}[${boxSig}]`;
}

function stageNeedsMultiPortOrChainSolver(stage: StageDefinition): boolean {
  return stage.adapters.some(
    (ad) => ad.ports.length > 1 || ad.ports.some((p) => p.type === 'ac')
  );
}

function buildCandidatesForDevice(
  stage: StageDefinition,
  dev: DeviceDefinition,
  deviceIndex: number,
  checker: GameStateManager
): {
  aligned: CandidateMeta[];
  rawByMask: [number, number][];
} {
  const aligned: CandidateMeta[] = [];
  const rawMap = new Map<number, number>();
  const numSockets = stage.strip.sockets.length;
  const allObstacles = getAllStripObstacles(stage.strip);
  const modes: PortType[] = (['ac', 'usb-a', 'usb-c'] as PortType[]).filter((m) =>
    Boolean(dev.variants[m])
  );

  for (const mode of modes) {
    const variant = getActiveVariant(dev, mode);

    // 1. Direct placements onto matching power-strip sockets
    stage.strip.sockets.forEach((socket, socketIndex) => {
      if (socket.type !== mode) return;
      const mask = 1 << socketIndex;
      rawMap.set(mask, (rawMap.get(mask) ?? 0) + 4);

      const baseOri = buildSocketBaseOrientation(
        socket.normal ?? { x: 0, y: 1, z: 0 },
        socket.baseRotation ?? 0
      );
      const steps: RotationStep[] = [0, 1, 2, 3];
      for (const step of steps) {
        const ori = multiplyOrientation(baseOri, orientationFromYStep(step));
        if (!checker.isOrientationAccepted3D(socket, variant.pinType, ori)) continue;

        const boxes = getPlugWorldBoxes(variant, getSocketSeatedAnchor(socket, variant.pinType), ori);
        const hitsObstacle = allObstacles.some((obs) =>
          boxes.some((b) => boxesIntersect(b, obs.box))
        );

        aligned.push({
          deviceIndex,
          deviceId: dev.id,
          mode,
          resourceMask: mask,
          socketIndex,
          socketId: socket.id,
          adapterId: null,
          portId: null,
          rotationStep: step,
          orientation: ori,
          adapterOrientation: null,
          boxes,
          hitsObstacle,
          geometryKey: makeGeometryKey(dev.id, mode, socket.id, null, boxes),
          assignKey: `${dev.id}@${socket.id}`,
        });
      }
    });

    // 2. Placements hosted via ANY compatible single-port reusable AC adapter on ANY AC socket!
    stage.adapters.forEach((ad, adapterIdx) => {
      const adapterBit = 1 << (numSockets + adapterIdx);
      for (const port of ad.ports) {
        if (port.type !== mode) continue;

        stage.strip.sockets.forEach((socket, socketIndex) => {
          if (socket.type !== 'ac') return;
          const mask = (1 << socketIndex) | adapterBit;
          rawMap.set(mask, (rawMap.get(mask) ?? 0) + 4);

          const baseOri = buildSocketBaseOrientation(
            socket.normal ?? { x: 0, y: 1, z: 0 },
            socket.baseRotation ?? 0
          );
          const steps: RotationStep[] = [0, 1, 2, 3];
          for (const step of steps) {
            const adOri = multiplyOrientation(baseOri, orientationFromYStep(step));
            if (!checker.isOrientationAccepted3D(socket, ad.pinType, adOri)) continue;

            const portExpectedOri = getAdapterPortExpectedOrientation(port, adOri);
            const cableSteps: RotationStep[] = [0, 1, 2, 3];
            for (const cStep of cableSteps) {
              const cableOri = multiplyOrientation(portExpectedOri, orientationFromYStep(cStep));
              if (!checker.isOrientationAcceptedByAdapterPort(port, adOri, variant.pinType, cableOri)) {
                continue;
              }

              const adAnchor = getSocketSeatedAnchor(socket, ad.pinType);
              const brickBoxes = getAdapterWorldBoxes(
                ad,
                adAnchor,
                adOri
              );
              const portAnchor = getAdapterPortSeatedAnchor(
                port,
                adAnchor,
                adOri,
                variant.pinType
              );
              const cableBoxes = getPlugWorldBoxes(variant, portAnchor, cableOri);
              const selfCollides = boxListsIntersect(brickBoxes, cableBoxes);
              const boxes = [...brickBoxes, ...cableBoxes];

              const hitsObstacle =
                selfCollides ||
                allObstacles.some((obs) => boxes.some((b) => boxesIntersect(b, obs.box)));

              aligned.push({
                deviceIndex,
                deviceId: dev.id,
                mode,
                resourceMask: mask,
                socketIndex,
                socketId: socket.id,
                adapterId: ad.id,
                portId: port.id,
                adapterChain: [{ adapterId: ad.id, portId: port.id, orientation: adOri }],
                rotationStep: step,
                orientation: cableOri,
                adapterOrientation: adOri,
                boxes,
                hitsObstacle,
                geometryKey: makeGeometryKey(dev.id, mode, socket.id, `${ad.id}:${port.id}`, boxes),
                assignKey: `${dev.id}(${ad.id}:${port.id})@${socket.id}`,
              });
            }
          }
        });
      }
    });
  }

  return { aligned, rawByMask: Array.from(rawMap.entries()) };
}

export function prepareStageSearchModel(stage: StageDefinition): PreparedStageModel {
  if (stage.strip.sockets.length + stage.adapters.length > 30) {
    throw new Error('Solver bitmask currently supports up to 30 total sockets + adapters.');
  }

  const checker = new GameStateManager(stage);
  const perDeviceRaw = stage.devices.map((dev, idx) => ({
    origIdx: idx,
    ...buildCandidatesForDevice(stage, dev, idx, checker),
  }));

  const sorted = [...perDeviceRaw].sort((a, b) => {
    const validA = a.aligned.filter((c) => !c.hitsObstacle).length;
    const validB = b.aligned.filter((c) => !c.hitsObstacle).length;
    return validA - validB;
  });

  const numDevices = sorted.length;
  const deviceOffsets = new Int32Array(numDevices);
  const deviceCounts = new Int32Array(numDevices);
  const candidates: CandidateMeta[] = [];
  const alignedSocketCounts: [number, number][][] = [];

  for (let d = 0; d < numDevices; d++) {
    deviceOffsets[d] = candidates.length;
    deviceCounts[d] = sorted[d].aligned.length;
    const maskMap = new Map<number, number>();
    for (const c of sorted[d].aligned) {
      candidates.push(c);
      maskMap.set(c.resourceMask, (maskMap.get(c.resourceMask) ?? 0) + 1);
    }
    alignedSocketCounts.push(Array.from(maskMap.entries()));
  }

  const totalCandidates = candidates.length;
  const candSocketBit = new Int32Array(totalCandidates);
  const candHitsObstacle = new Uint8Array(totalCandidates);
  const candModeCode = new Uint8Array(totalCandidates);
  const candGeometryKey: string[] = new Array(totalCandidates);
  const candAssignKey: string[] = new Array(totalCandidates);

  for (let i = 0; i < totalCandidates; i++) {
    const c = candidates[i];
    candSocketBit[i] = c.resourceMask;
    candHitsObstacle[i] = c.hitsObstacle ? 1 : 0;
    candModeCode[i] = c.adapterId !== null || c.mode === 'ac' ? 0 : c.mode === 'usb-a' ? 1 : 2;
    candGeometryKey[i] = c.geometryKey;
    candAssignKey[i] = c.assignKey;
  }

  const conflictMatrix = new Uint8Array(totalCandidates * totalCandidates);
  for (let dA = 0; dA < numDevices; dA++) {
    const offA = deviceOffsets[dA];
    const endA = offA + deviceCounts[dA];
    for (let dB = dA + 1; dB < numDevices; dB++) {
      const offB = deviceOffsets[dB];
      const endB = offB + deviceCounts[dB];
      for (let i = offA; i < endA; i++) {
        const cA = candidates[i];
        if (cA.hitsObstacle) continue;
        for (let j = offB; j < endB; j++) {
          const cB = candidates[j];
          if (cB.hitsObstacle) continue;
          if ((cA.resourceMask & cB.resourceMask) !== 0) continue;
          if (boxListsIntersect(cA.boxes, cB.boxes)) {
            conflictMatrix[i * totalCandidates + j] = 1;
            conflictMatrix[j * totalCandidates + i] = 1;
          }
        }
      }
    }
  }

  const totalRawRotationCombinations = countMultiplicityDP(
    sorted.map((s) => s.rawByMask),
    0,
    0
  );

  return {
    stage,
    searchOrderOriginalIdx: sorted.map((s) => s.origIdx),
    candidates,
    flatModel: {
      numDevices,
      deviceOffsets,
      deviceCounts,
      totalCandidates,
      candSocketBit,
      candHitsObstacle,
      candModeCode,
      candGeometryKey,
      candAssignKey,
      alignedSocketCounts,
      conflictMatrix,
    },
    totalRawRotationCombinations,
  };
}

export function createShardsForStage(
  prepared: PreparedStageModel,
  targetShardCount: number
): SearchShard[] {
  return buildSearchShards(prepared.flatModel, targetShardCount);
}

function hydrateSolution(prepared: PreparedStageModel, chosenIds: number[]): StageSolution {
  const byOrig = new Array<CandidateMeta>(prepared.stage.devices.length);
  for (let d = 0; d < chosenIds.length; d++) {
    const meta = prepared.candidates[chosenIds[d]];
    byOrig[meta.deviceIndex] = meta;
  }

  const entries: SolutionEntry[] = byOrig.map((m) => ({
    deviceId: m.deviceId,
    mode: m.mode,
    socketId: m.socketId,
    adapterId: m.adapterId,
    portId: m.portId,
    adapterChain: m.adapterChain,
    rotationStep: m.rotationStep,
    orientation: m.orientation,
    adapterOrientation: m.adapterOrientation,
  }));

  let ac = 0;
  let usbA = 0;
  let usbC = 0;
  for (const e of entries) {
    if (e.adapterId !== null || e.mode === 'ac') ac++;
    else if (e.mode === 'usb-a') usbA++;
    else usbC++;
  }
  const routeKey = decodeRouteCode(ac | (usbA << 8) | (usbC << 16));
  const geometrySignature = byOrig.map((m) => m.geometryKey).join(' ; ');
  return { entries, routeKey, geometrySignature };
}

export function mergeShardResults(
  prepared: PreparedStageModel,
  shardResults: ShardResult[],
  elapsedMs: number,
  workersUsed: number,
  options?: { maxSolutionsToStore?: number; sampleCount?: number }
): StageAnalysisResult {
  const maxStore = options?.maxSolutionsToStore ?? 2000;
  const sampleCount = options?.sampleCount ?? 10;

  let totalPinAlignedCombinations = 0;
  let validSolutionCount = 0;
  let obstacleCollision = 0;
  let plugToPlugCollision = 0;

  const uniqueGeoAll = new Set<string>();
  const uniqueAssignAll = new Set<string>();
  const routeTotals = new Map<
    number,
    { total: number; geoSet: Set<string>; assignSet: Set<string> }
  >();

  const solutions: StageSolution[] = [];
  const sampleUniqueSolutions: StageSolution[] = [];
  const seenSampleGeo = new Set<string>();

  for (const sr of shardResults) {
    totalPinAlignedCombinations += sr.totalPinAlignedCombinations;
    validSolutionCount += sr.validSolutionCount;
    obstacleCollision += sr.obstacleFailureCount;
    plugToPlugCollision += sr.plugCollisionFailureCount;

    for (const k of sr.uniqueGeoKeys) uniqueGeoAll.add(k);
    for (const k of sr.uniqueAssignKeys) uniqueAssignAll.add(k);

    for (const rs of sr.routeStats) {
      let bucket = routeTotals.get(rs.routeCode);
      if (!bucket) {
        bucket = { total: 0, geoSet: new Set<string>(), assignSet: new Set<string>() };
        routeTotals.set(rs.routeCode, bucket);
      }
      bucket.total += rs.total;
      for (const k of rs.uniqueGeoKeys) bucket.geoSet.add(k);
      for (const k of rs.uniqueAssignKeys) bucket.assignSet.add(k);
    }

    for (const ids of sr.storedSolutionIds) {
      if (solutions.length >= maxStore) break;
      solutions.push(hydrateSolution(prepared, ids));
    }

    for (const ids of sr.sampleUniqueIds) {
      if (sampleUniqueSolutions.length >= sampleCount) break;
      const sol = hydrateSolution(prepared, ids);
      if (!seenSampleGeo.has(sol.geometrySignature)) {
        seenSampleGeo.add(sol.geometrySignature);
        sampleUniqueSolutions.push(sol);
      }
    }
  }

  const solutionsByRoute: Record<
    string,
    { total: number; uniqueGeometry: number; uniqueAssignments: number }
  > = {};
  for (const [code, stats] of routeTotals.entries()) {
    solutionsByRoute[decodeRouteCode(code)] = {
      total: stats.total,
      uniqueGeometry: stats.geoSet.size,
      uniqueAssignments: stats.assignSet.size,
    };
  }

  return {
    stageId: prepared.stage.id,
    stageTitle: prepared.stage.title,
    deviceCount: prepared.stage.devices.length,
    socketCount: prepared.stage.strip.sockets.length,
    totalPinAlignedCombinations,
    totalRawRotationCombinations: prepared.totalRawRotationCombinations,
    validSolutionCount,
    uniqueGeometrySolutionCount: uniqueGeoAll.size,
    uniqueSocketAssignmentCount: uniqueAssignAll.size,
    solutionRate:
      totalPinAlignedCombinations > 0
        ? validSolutionCount / totalPinAlignedCombinations
        : 0,
    solutionsByRoute,
    failureBreakdown: {
      obstacleCollision,
      plugToPlugCollision,
    },
    solutions,
    sampleUniqueSolutions,
    elapsedMs,
    workersUsed,
  };
}

interface PlacedAdapterNode {
  adapter: AdapterDefinition;
  rootSocketId: string;
  anchor: Vec3;
  orientation: Orientation3D;
  boxes: Box3D[];
  chain: AdapterChainLink[];
  /** Virtual port key of the parent slot this adapter occupies. */
  parentSlotKey: string;
}

interface VirtualPortSlot {
  key: string;
  type: PortType;
  supports3Pin: boolean;
  anchor: Vec3;
  expectedBaseOri: Orientation3D;
  rootSocketId: string;
  adapterId: string | null;
  portId: string | null;
  adapterChain: AdapterChainLink[];
}

/**
 * Exact solver for stages containing multi-port adapters (e.g. 2-port USB chargers, 3-way corner taps)
 * or daisy-chained AC adapters (e.g. 2P-3P converter -> 3-pin plug or corner tap -> USB charger -> USB cable).
 */
function analyzeMultiPortOrChainStage(
  stage: StageDefinition,
  options?: SolverOptions
): StageAnalysisResult {
  const t0 = performance.now();
  const maxStore = options?.maxSolutionsToStore ?? 2000;
  const sampleCount = options?.sampleCount ?? 10;
  const collectUniqueSets = options?.collectUniqueSets !== false;
  const stopAfterSolutions = options?.stopAfterSolutions ?? Infinity;
  const checker = new GameStateManager(stage);
  const allObstacles = getAllStripObstacles(stage.strip);
  const fixed = options?.fixedBoard;

  function matchesFixed(
    state: DevicePlacementState | AdapterPlacementState | undefined,
    slot: VirtualPortSlot,
    orientation: Orientation3D
  ): boolean {
    if (!state || (!state.socketId && !state.hostAdapterId)) return true;
    if (state.socketId) {
      return slot.adapterId === null && slot.rootSocketId === state.socketId &&
        state.orientation.every((v, i) => v === orientation[i]);
    }
    if (state.hostAdapterId !== slot.adapterId || state.hostPortId !== slot.portId) return false;
    if (!state.hostAdapterId) return false;
    const oldHost = fixed?.adapters[state.hostAdapterId];
    const newHost = slot.adapterChain[slot.adapterChain.length - 1];
    if (!oldHost || !newHost) return false;
    const oldRelative = multiplyOrientation(transposeOrientation(oldHost.orientation), state.orientation);
    const newRelative = multiplyOrientation(transposeOrientation(newHost.orientation), orientation);
    return oldRelative.every((v, i) => v === newRelative[i]);
  }

  function slotReservedForOther(slot: VirtualPortSlot, id: string): boolean {
    if (!fixed) return false;
    const states = [...Object.values(fixed.devices), ...Object.values(fixed.adapters)];
    return states.some((state) => {
      const stateId = 'deviceId' in state ? state.deviceId : state.adapterId;
      if (stateId === id) return false;
      return slot.adapterId === null
        ? state.socketId === slot.rootSocketId
        : state.hostAdapterId === slot.adapterId && state.hostPortId === slot.portId;
    });
  }

  const baseSlots: VirtualPortSlot[] = stage.strip.sockets.map((s) => ({
    key: `strip:${s.id}`,
    type: s.type,
    supports3Pin: s.supports3Pin !== false,
    anchor: { x: s.x, y: s.y, z: s.z },
    expectedBaseOri: buildSocketBaseOrientation(s.normal ?? { x: 0, y: 1, z: 0 }, s.baseRotation ?? 0),
    rootSocketId: s.id,
    adapterId: null,
    portId: null,
    adapterChain: [],
  }));

  let totalPinAlignedCombinations = 0;
  let validSolutionCount = 0;
  let obstacleCollision = 0;
  let plugToPlugCollision = 0;
  const uniqueGeoAll = new Set<string>();
  const uniqueAssignAll = new Set<string>();
  const routeTotals = new Map<
    string,
    { total: number; geoSet: Set<string>; assignSet: Set<string> }
  >();
  const solutions: StageSolution[] = [];
  const sampleUniqueSolutions: StageSolution[] = [];
  const seenSampleGeo = new Set<string>();

  const usedAdapters = new Set<string>();
  const placedAdapters: PlacedAdapterNode[] = [];
  const occupiedSlots = new Set<string>();

  // Geometry shared across adapter layouts: candidates per (slot placement, device) and overlap results
  interface Candidate {
    id: number;
    devIdx: number;
    slotKey: string;
    entry: SolutionEntry;
    boxes: Box3D[];
    hitsStrip: boolean;
    geoKey: string;
    assignKey: string;
    routeBucket: 'ac' | 'usb-a' | 'usb-c';
    adapterHits: Map<string, boolean>;
    plugHits: Map<number, boolean>;
  }
  const slotCache = new Map<string, Candidate[][]>();
  let nextCandidateId = 0;

  function candidatesForSlot(slot: VirtualPortSlot): Candidate[][] {
    const signature = `${slot.key}|${slot.rootSocketId}|${Object.values(slot.anchor).join(',')}|${slot.expectedBaseOri.join(',')}|${slot.adapterChain
      .map((c) => `${c.adapterId}:${c.portId}:${c.orientation.join(',')}`)
      .join('>')}`;
    let perDevice = slotCache.get(signature);
    if (perDevice) return perDevice;

    const chainSig =
      slot.adapterChain.length > 0
        ? slot.adapterChain.map((c) => `${c.adapterId}:${c.portId}`).join('>')
        : null;
    perDevice = stage.devices.map((dev, devIdx) => {
      const list: Candidate[] = [];
      const state = fixed?.devices[dev.id];
      if (state && (state.mode !== slot.type || slotReservedForOther(slot, dev.id))) return list;
      const variant = dev.variants[slot.type] ? getActiveVariant(dev, slot.type) : null;
      if (!variant) return list;
      for (const step of [0, 1, 2, 3] as RotationStep[]) {
        const ori = multiplyOrientation(slot.expectedBaseOri, orientationFromYStep(step));
        if (!matchesFixed(state, slot, ori)) continue;
        if (!checker.isOrientationAcceptedForBase(slot.expectedBaseOri, variant.pinType, slot.supports3Pin, ori)) {
          continue;
        }
        const devOff = getSeatedAnchorOffset(slot.type, slot.supports3Pin, slot.expectedBaseOri, variant.pinType);
        const boxes = getPlugWorldBoxes(
          variant,
          {
            x: slot.anchor.x + devOff.x,
            y: slot.anchor.y + devOff.y,
            z: slot.anchor.z + devOff.z,
          },
          ori
        );
        list.push({
          id: nextCandidateId++,
          devIdx,
          slotKey: slot.key,
          entry: {
            deviceId: dev.id,
            mode: slot.type,
            socketId: slot.rootSocketId,
            adapterId: slot.adapterId,
            portId: slot.portId,
            adapterChain: slot.adapterChain.length > 0 ? slot.adapterChain : undefined,
            rotationStep: step,
            orientation: ori,
            adapterOrientation:
              slot.adapterChain.length > 0
                ? slot.adapterChain[slot.adapterChain.length - 1].orientation
                : null,
          },
          boxes,
          hitsStrip: allObstacles.some((obs) => boxes.some((b) => boxesIntersect(b, obs.box))),
          geoKey: makeGeometryKey(dev.id, slot.type, slot.rootSocketId, chainSig, boxes),
          assignKey: `${dev.id}${chainSig ? `(${chainSig})` : ''}@${slot.rootSocketId}`,
          routeBucket: slot.adapterId !== null || slot.type === 'ac' ? 'ac' : slot.type,
          adapterHits: new Map(),
          plugHits: new Map(),
        });
      }
      return list;
    });
    slotCache.set(signature, perDevice);
    return perDevice;
  }

  function hitsAdapter(cand: Candidate, node: PlacedAdapterNode, nodeKey: string): boolean {
    let hit = cand.adapterHits.get(nodeKey);
    if (hit === undefined) {
      hit = boxListsIntersect(cand.boxes, node.boxes);
      cand.adapterHits.set(nodeKey, hit);
    }
    return hit;
  }

  function plugsCollide(a: Candidate, b: Candidate): boolean {
    let hit = a.plugHits.get(b.id);
    if (hit === undefined) {
      hit = boxListsIntersect(a.boxes, b.boxes);
      a.plugHits.set(b.id, hit);
    }
    return hit;
  }

  // Evaluate all device placements on a given valid adapter-tree configuration
  function solveDevicesOnAdapterLayout(openSlots: VirtualPortSlot[]): void {
    if (fixed && Object.values(fixed.adapters).some(
      (state) => (state.socketId || state.hostAdapterId) && !usedAdapters.has(state.adapterId)
    )) return;
    const nodeKeys = placedAdapters.map(
      (n) => `${n.adapter.id}|${n.orientation.join(',')}|${Object.values(n.boxes[0]).join(',')}`
    );
    const bySlot = openSlots.map(candidatesForSlot);
    const blocked = new Set<Candidate>();
    for (const perDevice of bySlot) {
      for (const list of perDevice) {
        for (const cand of list) {
          if (cand.hitsStrip || placedAdapters.some((node, i) => hitsAdapter(cand, node, nodeKeys[i]))) {
            blocked.add(cand);
          }
        }
      }
    }

    // Same candidate order as a device -> mode -> slot -> rotation enumeration
    const perDevCands = stage.devices.map((_, devIdx) =>
      (['ac', 'usb-a', 'usb-c'] as PortType[]).flatMap((mode) =>
        openSlots.flatMap((slot, s) => (slot.type === mode ? bySlot[s][devIdx] : []))
      )
    );

    const usedSlots = new Set<string>();
    const chosen: Candidate[] = [];

    function dfsDev(idx: number): void {
      if (validSolutionCount >= stopAfterSolutions) return;
      if (idx === stage.devices.length) {
        // Require every placed adapter in this layout to actually host at least one device/descendant
        // so unused decorative adapters don't inflate solution counts.
        const activeAdapterIds = new Set<string>();
        for (const c of chosen) {
          if (c.entry.adapterChain) {
            for (const link of c.entry.adapterChain) activeAdapterIds.add(link.adapterId);
          }
        }
        if (placedAdapters.some((node) =>
          !activeAdapterIds.has(node.adapter.id) &&
          !placedAdapters.some((descendant) =>
            (descendant.adapter.id === node.adapter.id ||
              descendant.chain.some((link) => link.adapterId === node.adapter.id)) &&
            (fixed?.adapters[descendant.adapter.id]?.socketId ||
              fixed?.adapters[descendant.adapter.id]?.hostAdapterId)
          )
        )) return;

        totalPinAlignedCombinations += 1;
        validSolutionCount += 1;

        let ac = 0;
        let usbA = 0;
        let usbC = 0;
        for (const c of chosen) {
          if (c.routeBucket === 'ac') ac++;
          else if (c.routeBucket === 'usb-a') usbA++;
          else usbC++;
        }
        const routeKey = decodeRouteCode(ac | (usbA << 8) | (usbC << 16));
        let rBucket = routeTotals.get(routeKey);
        if (!rBucket) {
          rBucket = { total: 0, geoSet: new Set(), assignSet: new Set() };
          routeTotals.set(routeKey, rBucket);
        }
        rBucket.total += 1;

        if (!collectUniqueSets && maxStore === 0 && sampleCount === 0) {
          return;
        }

        const adapterGeoSig = placedAdapters
          .map((n) => `${n.adapter.id}@${n.rootSocketId}[${n.boxes.map(roundBoxKey).sort().join('|')}]`)
          .sort()
          .join('+');
        const geoSig = `${adapterGeoSig}||${chosen.map((c) => c.geoKey).join(' ; ')}`;
        const assignSig = chosen.map((c) => c.assignKey).join(';');

        uniqueGeoAll.add(geoSig);
        uniqueAssignAll.add(assignSig);
        rBucket.geoSet.add(geoSig);
        rBucket.assignSet.add(assignSig);

        const sol: StageSolution = {
          entries: chosen.map((c) => c.entry),
          routeKey,
          geometrySignature: geoSig,
        };
        if (solutions.length < maxStore) solutions.push(sol);
        if (!seenSampleGeo.has(geoSig) && sampleUniqueSolutions.length < sampleCount) {
          seenSampleGeo.add(geoSig);
          sampleUniqueSolutions.push(sol);
        }
        return;
      }

      for (const cand of perDevCands[idx]) {
        if (validSolutionCount >= stopAfterSolutions) return;
        if (usedSlots.has(cand.slotKey)) continue;
        if (blocked.has(cand)) {
          totalPinAlignedCombinations += 1;
          obstacleCollision += 1;
          continue;
        }
        if (chosen.some((prev) => plugsCollide(prev, cand))) {
          totalPinAlignedCombinations += 1;
          plugToPlugCollision += 1;
          continue;
        }

        usedSlots.add(cand.slotKey);
        chosen.push(cand);
        dfsDev(idx + 1);
        chosen.pop();
        usedSlots.delete(cand.slotKey);
      }
    }

    dfsDev(0);
  }

  // Canonical deduplication of adapter placement trees (order-independent across subsets of adapters)
  const visitedLayouts = new Set<string>();
  function layoutSignature(): string {
    return placedAdapters
      .map((n) => `${n.adapter.id}@${n.parentSlotKey}:${n.orientation.join(',')}`)
      .sort()
      .join('|');
  }

  function dfsAdapters(currentSlots: VirtualPortSlot[]): void {
    if (validSolutionCount >= stopAfterSolutions) return;
    const sig = layoutSignature();
    if (visitedLayouts.has(sig)) return;
    visitedLayouts.add(sig);

    const openSlots = currentSlots.filter((s) => !occupiedSlots.has(s.key));
    solveDevicesOnAdapterLayout(openSlots);
    if (validSolutionCount >= stopAfterSolutions) return;

    for (const ad of stage.adapters) {
      if (validSolutionCount >= stopAfterSolutions) return;
      if (usedAdapters.has(ad.id)) continue;

      for (const slot of openSlots) {
        if (validSolutionCount >= stopAfterSolutions) return;
        if (slot.type !== 'ac') continue;
        if (slotReservedForOther(slot, ad.id)) continue;
        for (const step of [0, 1, 2, 3] as RotationStep[]) {
          const adOri = multiplyOrientation(slot.expectedBaseOri, orientationFromYStep(step));
          if (!matchesFixed(fixed?.adapters[ad.id], slot, adOri)) continue;
          if (!checker.isOrientationAcceptedForBase(slot.expectedBaseOri, ad.pinType, slot.supports3Pin, adOri)) {
            continue;
          }
          const adOff = getSeatedAnchorOffset(slot.type, slot.supports3Pin, slot.expectedBaseOri, ad.pinType);
          const adAnchor = {
            x: slot.anchor.x + adOff.x,
            y: slot.anchor.y + adOff.y,
            z: slot.anchor.z + adOff.z,
          };
          const boxes = getAdapterWorldBoxes(ad, adAnchor, adOri);
          if (allObstacles.some((obs) => boxes.some((b) => boxesIntersect(b, obs.box)))) {
            continue;
          }
          if (placedAdapters.some((other) => boxListsIntersect(other.boxes, boxes))) {
            continue;
          }

          const newPorts: VirtualPortSlot[] = ad.ports.map((p: AdapterPortDefinition) => {
            const pAnchor = getAdapterPortWorldAnchor(p, adAnchor, adOri);
            const pNormal = getAdapterPortWorldNormal(p, adOri);
            const pBase = getAdapterPortExpectedOrientation(p, adOri);
            void alignOrientationToNormal(pBase, pNormal);
            return {
              key: `adapter:${ad.id}:${p.id}`,
              type: p.type,
              supports3Pin: p.supports3Pin !== false,
              anchor: pAnchor,
              expectedBaseOri: pBase,
              rootSocketId: slot.rootSocketId,
              adapterId: ad.id,
              portId: p.id,
              adapterChain: [...slot.adapterChain, { adapterId: ad.id, portId: p.id, orientation: adOri }],
            };
          });

          usedAdapters.add(ad.id);
          occupiedSlots.add(slot.key);
          placedAdapters.push({
            adapter: ad,
            rootSocketId: slot.rootSocketId,
            anchor: slot.anchor,
            orientation: adOri,
            boxes,
            chain: slot.adapterChain,
            parentSlotKey: slot.key,
          });

          dfsAdapters([...currentSlots, ...newPorts]);

          placedAdapters.pop();
          occupiedSlots.delete(slot.key);
          usedAdapters.delete(ad.id);
        }
      }
    }
  }

  dfsAdapters(baseSlots);

  const solutionsByRoute: Record<
    string,
    { total: number; uniqueGeometry: number; uniqueAssignments: number }
  > = {};
  for (const [key, stats] of routeTotals.entries()) {
    solutionsByRoute[key] = {
      total: stats.total,
      uniqueGeometry: stats.geoSet.size,
      uniqueAssignments: stats.assignSet.size,
    };
  }

  return {
    stageId: stage.id,
    stageTitle: stage.title,
    deviceCount: stage.devices.length,
    socketCount: stage.strip.sockets.length,
    totalPinAlignedCombinations,
    totalRawRotationCombinations: totalPinAlignedCombinations,
    validSolutionCount,
    uniqueGeometrySolutionCount: uniqueGeoAll.size,
    uniqueSocketAssignmentCount: uniqueAssignAll.size,
    solutionRate:
      totalPinAlignedCombinations > 0
        ? validSolutionCount / totalPinAlignedCombinations
        : 0,
    solutionsByRoute,
    failureBreakdown: {
      obstacleCollision,
      plugToPlugCollision,
    },
    solutions,
    sampleUniqueSolutions,
    elapsedMs: performance.now() - t0,
    workersUsed: 1,
  };
}

export function analyzeStageSolutions(
  stage: StageDefinition,
  options?: SolverOptions
): StageAnalysisResult {
  if (options?.fixedBoard || stageNeedsMultiPortOrChainSolver(stage)) {
    return analyzeMultiPortOrChainStage(stage, options);
  }
  const t0 = performance.now();
  const prepared = prepareStageSearchModel(stage);
  const res = solveShardKernel(prepared.flatModel, { chosenIds: [], usedMask: 0 }, options);
  return mergeShardResults(prepared, [res], performance.now() - t0, 1, options);
}
