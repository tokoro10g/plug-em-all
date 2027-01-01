import { analyzeStageSolutions, type FixedBoard, type StageSolution } from './solver';
import type { GameSnapshot } from './gameState';
import type { Orientation3D } from './orientation';
import type { StageDefinition } from './types';

export type HintTarget =
  | { socketId: string }
  | { adapterId: string; portId: string };

export type HintResult =
  | { type: 'place'; kind: 'device' | 'adapter'; id: string; target: HintTarget; orientation: Orientation3D }
  | { type: 'move'; kind: 'device' | 'adapter'; id: string }
  | { type: 'unavailable' };

function firstMove(solution: StageSolution, fixed: FixedBoard): HintResult {
  for (const entry of solution.entries) {
    const chain = entry.adapterChain ?? [];
    // Seat the adapter chain from the strip outwards, then the device.
    const steps = [
      ...chain.map((link, i) => ({
        kind: 'adapter' as const, id: link.adapterId, orientation: link.orientation, host: chain[i - 1],
      })),
      {
        kind: 'device' as const, id: entry.deviceId, orientation: entry.orientation,
        host: entry.adapterId && entry.portId ? { adapterId: entry.adapterId, portId: entry.portId } : undefined,
      },
    ];
    for (const { kind, id, orientation, host } of steps) {
      const state = (kind === 'device' ? fixed.devices : fixed.adapters)[id];
      const seated = host
        ? state.hostAdapterId === host.adapterId && state.hostPortId === host.portId
        : state.socketId === entry.socketId;
      if (seated) continue;
      const target = host ? { adapterId: host.adapterId, portId: host.portId } : { socketId: entry.socketId };
      return { type: 'place', kind, id, target, orientation };
    }
  }
  return { type: 'unavailable' };
}

function solve(stage: StageDefinition, fixedBoard?: FixedBoard): StageSolution | undefined {
  return analyzeStageSolutions(stage, {
    fixedBoard,
    stopAfterSolutions: 1,
    maxSolutionsToStore: 1,
    sampleCount: 0,
    collectUniqueSets: false,
  }).solutions[0];
}

function orientationsEqual(a: Orientation3D, b: Orientation3D): boolean {
  for (let i = 0; i < 9; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function matchesSolution(
  kind: 'device' | 'adapter',
  id: string,
  state: FixedBoard['devices'][string] | FixedBoard['adapters'][string],
  solution: StageSolution
): boolean {
  if (kind === 'device') {
    const entry = solution.entries.find((e) => e.deviceId === id);
    if (!entry || !orientationsEqual(state.orientation, entry.orientation)) return false;
    const chain = entry.adapterChain ?? [];
    if (chain.length > 0) {
      const leaf = chain[chain.length - 1];
      return state.hostAdapterId === leaf.adapterId && state.hostPortId === leaf.portId;
    }
    if (entry.adapterId && entry.portId) {
      return state.hostAdapterId === entry.adapterId && state.hostPortId === entry.portId;
    }
    return state.socketId === entry.socketId;
  }

  for (const entry of solution.entries) {
    const chain = entry.adapterChain ?? [];
    const idx = chain.findIndex((link) => link.adapterId === id);
    if (idx >= 0) {
      const link = chain[idx];
      if (!orientationsEqual(state.orientation, link.orientation)) return false;
      if (idx === 0) return state.socketId === entry.socketId;
      const parent = chain[idx - 1];
      return state.hostAdapterId === parent.adapterId && state.hostPortId === parent.portId;
    }
    if (entry.adapterId === id && entry.adapterOrientation) {
      if (!orientationsEqual(state.orientation, entry.adapterOrientation)) return false;
      return state.socketId === entry.socketId;
    }
  }
  return false;
}

export function findHint(snapshot: GameSnapshot): HintResult {
  const fixed: FixedBoard = { devices: snapshot.placements, adapters: snapshot.adapters };
  const solution = solve(snapshot.stage, fixed);
  if (solution) return firstMove(solution, fixed);

  const attached: Array<{
    kind: 'device' | 'adapter';
    id: string;
    state: FixedBoard['devices'][string] | FixedBoard['adapters'][string];
    hasIssue: boolean;
  }> = [];

  for (const kind of ['device', 'adapter'] as const) {
    const states = kind === 'device' ? fixed.devices : fixed.adapters;
    const evalMap = kind === 'device' ? snapshot.evaluation.devices : snapshot.evaluation.adapters;
    for (const [id, state] of Object.entries(states)) {
      if (!state.socketId && !state.hostAdapterId) continue;
      const status = evalMap[id]?.status;
      attached.push({
        kind,
        id,
        state,
        hasIssue: status === 'conflict' || status === 'wrong_orientation',
      });
      const released = { ...state, socketId: null, hostAdapterId: null, hostPortId: null };
      const relaxed: FixedBoard = kind === 'device'
        ? { ...fixed, devices: { ...fixed.devices, [id]: released } }
        : { ...fixed, adapters: { ...fixed.adapters, [id]: released } };
      if (solve(snapshot.stage, relaxed)) return { type: 'move', kind, id };
    }
  }

  // Multiple attached pieces are blocking or misaligned: suggest unplugging one
  // attached piece that does not match a valid solution (prioritizing visible issues).
  if (attached.length > 0) {
    const baseSolution = solve(snapshot.stage);
    if (baseSolution) {
      const mismatch =
        attached.find((p) => p.hasIssue && !matchesSolution(p.kind, p.id, p.state, baseSolution)) ??
        attached.find((p) => !matchesSolution(p.kind, p.id, p.state, baseSolution));
      if (mismatch) return { type: 'move', kind: mismatch.kind, id: mismatch.id };
    }
  }

  return { type: 'unavailable' };
}
