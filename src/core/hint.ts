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

function solve(stage: StageDefinition, fixedBoard: FixedBoard): StageSolution | undefined {
  return analyzeStageSolutions(stage, {
    fixedBoard,
    stopAfterSolutions: 1,
    maxSolutionsToStore: 1,
    sampleCount: 0,
    collectUniqueSets: false,
  }).solutions[0];
}

export function findHint(snapshot: GameSnapshot): HintResult {
  const fixed: FixedBoard = { devices: snapshot.placements, adapters: snapshot.adapters };
  const solution = solve(snapshot.stage, fixed);
  if (solution) return firstMove(solution, fixed);

  for (const kind of ['device', 'adapter'] as const) {
    const states = kind === 'device' ? fixed.devices : fixed.adapters;
    for (const [id, state] of Object.entries(states)) {
      if (!state.socketId && !state.hostAdapterId) continue;
      const released = { ...state, socketId: null, hostAdapterId: null, hostPortId: null };
      const relaxed: FixedBoard = kind === 'device'
        ? { ...fixed, devices: { ...fixed.devices, [id]: released } }
        : { ...fixed, adapters: { ...fixed.adapters, [id]: released } };
      if (solve(snapshot.stage, relaxed)) return { type: 'move', kind, id };
    }
  }
  return { type: 'unavailable' };
}
