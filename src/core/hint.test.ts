import { describe, expect, it } from 'vitest';
import { GameStateManager, type GameSnapshot } from './gameState';
import { findHint } from './hint';
import { analyzeStageSolutions } from './solver';
import { STAGE_1, STAGES } from './stages';

function solveFrom(snap: GameSnapshot) {
  return analyzeStageSolutions(snap.stage, {
    fixedBoard: { devices: snap.placements, adapters: snap.adapters },
    maxSolutionsToStore: 1,
    stopAfterSolutions: 1,
  }).solutions[0];
}

describe('live hints', () => {
  it('finds a move compatible with the exact current placements', () => {
    const game = new GameStateManager(STAGES[1]);
    const first = findHint(game.getSnapshot());
    expect(first.type).toBe('place');
    if (first.type !== 'place' || first.kind !== 'device' || !('socketId' in first.target)) {
      throw new Error('Expected a direct device hint');
    }
    const initialSolution = solveFrom(game.getSnapshot());
    expect(first.orientation).toEqual(initialSolution.entries.find((item) => item.deviceId === first.id)?.orientation);
    game.placeDevice(first.id, first.target.socketId);
    const snap = game.getSnapshot();
    const solution = solveFrom(snap);
    expect(solution).toBeDefined();
    const entry = solution.entries.find((item) => item.deviceId === first.id);
    expect(entry?.socketId).toBe(first.target.socketId);
    expect(entry?.orientation).toEqual(snap.placements[first.id].orientation);
  });

  it('identifies one blocking connection without silently moving other pieces', () => {
    const game = new GameStateManager(STAGE_1);
    const before = game.getSnapshot();
    expect(findHint(before)).toEqual({ type: 'move', kind: 'device', id: 'phone' });
    expect(game.getSnapshot().placements).toEqual(before.placements);
    game.unplugDevice('phone');
    expect(findHint(game.getSnapshot()).type).toBe('place');
  });

  it('suggests unplugging one misaligned piece when multiple pieces block a solution', () => {
    const game = new GameStateManager(STAGE_1);
    game.rotateDevice('phone');
    game.rotateDevice('earbuds');

    const first = findHint(game.getSnapshot());
    expect(first.type).toBe('move');
    if (first.type !== 'move' || first.kind !== 'device') {
      throw new Error('Expected a move hint for one of the misaligned devices');
    }
    game.unplugDevice(first.id);

    const second = findHint(game.getSnapshot());
    expect(second.type).toBe('move');
    if (second.type !== 'move' || second.kind !== 'device') {
      throw new Error('Expected a move hint for the remaining misaligned device');
    }
    expect(second.id).not.toBe(first.id);
    game.unplugDevice(second.id);

    expect(findHint(game.getSnapshot()).type).toBe('place');
  });

  it('respects fixed stacked adapters when finding a completion', () => {
    const game = new GameStateManager(STAGES[4]);
    game.placeAdapter('triple-tap-w', 'ac-top');
    game.placeAdapterOnAdapter('triple-tap-b', 'triple-tap-w', 'ac-top');
    const snap = game.getSnapshot();
    const solution = solveFrom(snap);
    expect(solution).toBeDefined();
    expect(solution.entries.some((entry) =>
      entry.adapterChain?.some((link, index, chain) =>
        link.adapterId === 'triple-tap-b' &&
        link.orientation.every((v, i) => v === snap.adapters['triple-tap-b'].orientation[i]) &&
        chain[index - 1]?.adapterId === 'triple-tap-w' &&
        chain[index - 1]?.portId === 'ac-top'
      )
    )).toBe(true);
    expect(findHint(snap).type).toBe('place');
  });

  it('keeps a plugged but unused adapter as a physical obstacle', () => {
    const game = new GameStateManager(STAGE_1);
    game.unplugDevice('phone');
    game.unplugDevice('earbuds');
    game.placeAdapter('charger-black', 'ac-1');
    game.placeDevice('phone', 'usb-a-1');
    game.rotateDevice('phone');
    game.rotateDevice('phone');
    game.placeDevice('earbuds', 'usb-a-2');
    const snap = game.getSnapshot();
    const solution = solveFrom(snap);
    expect(solution).toBeDefined();
    expect(solution.entries.every((entry) =>
      entry.adapterId !== 'charger-black' && entry.socketId !== 'ac-1'
    )).toBe(true);
  });
});
