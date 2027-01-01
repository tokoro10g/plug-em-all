import { describe, expect, it } from 'vitest';
import { GameStateManager, type GameSnapshot } from './gameState';
import { findHint, type HintResult } from './hint';
import { analyzeStageSolutions } from './solver';
import { STAGE_1, STAGES } from './stages';

function solveFrom(snap: GameSnapshot) {
  return analyzeStageSolutions(snap.stage, {
    fixedBoard: { devices: snap.placements, adapters: snap.adapters },
    maxSolutionsToStore: 1,
    stopAfterSolutions: 1,
  }).solutions[0];
}

function applyHint(game: GameStateManager, hint: HintResult): void {
  if (hint.type === 'move') {
    if (hint.kind === 'device') {
      expect(game.unplugDevice(hint.id)).toBe(true);
    } else {
      expect(game.unplugAdapter(hint.id)).toBe(true);
    }
    return;
  }
  if (hint.type !== 'place') {
    throw new Error(`Unexpected hint type: ${hint.type}`);
  }
  if (hint.kind === 'adapter') {
    if ('socketId' in hint.target) {
      expect(game.placeAdapter(hint.id, hint.target.socketId)).toBe(true);
    } else {
      expect(game.placeAdapterOnAdapter(hint.id, hint.target.adapterId, hint.target.portId)).toBe(true);
    }
    for (let i = 0; i < 4; i++) {
      const st = game.getAdapterPlacement(hint.id)!;
      if (st.orientation.every((v, idx) => v === hint.orientation[idx])) break;
      expect(game.rotateAdapter(hint.id)).toBe(true);
    }
    expect(game.getAdapterPlacement(hint.id)?.orientation).toEqual(hint.orientation);
    return;
  }
  if ('socketId' in hint.target) {
    expect(game.placeDevice(hint.id, hint.target.socketId)).toBe(true);
  } else {
    expect(game.placeDeviceOnAdapter(hint.id, hint.target.adapterId, hint.target.portId)).toBe(true);
  }
  for (let i = 0; i < 4; i++) {
    const st = game.getPlacement(hint.id)!;
    if (st.orientation.every((v, idx) => v === hint.orientation[idx])) break;
    expect(game.rotateDevice(hint.id)).toBe(true);
  }
  expect(game.getPlacement(hint.id)?.orientation).toEqual(hint.orientation);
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

  it('recovers from multiple blocking adapters including a daisy-chained child', () => {
    const game = new GameStateManager(STAGES[4]);
    const baseSolution = solveFrom(game.getSnapshot());
    const rootEntry = baseSolution.entries.find((e) => (e.adapterChain?.length ?? 0) >= 2)!;
    const rootLink = rootEntry.adapterChain![0];
    const childLink = rootEntry.adapterChain![1];

    // Seat the root adapter exactly as in the base solution, then attach its
    // daisy-chained child and another adapter in conflicting/wrong placements.
    expect(game.placeAdapter(rootLink.adapterId, rootEntry.socketId)).toBe(true);
    for (let i = 0; i < 4; i++) {
      const st = game.getAdapterPlacement(rootLink.adapterId)!;
      if (st.orientation.every((v, idx) => v === rootLink.orientation[idx])) break;
      expect(game.rotateAdapter(rootLink.adapterId)).toBe(true);
    }

    const wrongPort = rootLink.portId === 'ac-top' ? 'ac-back' : 'ac-top';
    expect(game.placeAdapterOnAdapter(childLink.adapterId, rootLink.adapterId, wrongPort)).toBe(true);
    expect(game.rotateAdapter(childLink.adapterId)).toBe(true);

    expect(game.placeAdapter('slim-dual', 'ac-side')).toBe(true);
    expect(game.rotateAdapter('slim-dual')).toBe(true);

    expect(solveFrom(game.getSnapshot())).toBeUndefined();

    const moves: Array<Extract<HintResult, { type: 'move' }>> = [];
    for (let i = 0; i < 4; i++) {
      const hint = findHint(game.getSnapshot());
      if (hint.type !== 'move') break;
      moves.push(hint);
      applyHint(game, hint);
    }

    expect(moves.length).toBeGreaterThanOrEqual(2);
    expect(moves).toContainEqual({ type: 'move', kind: 'adapter', id: childLink.adapterId });
    expect(moves.every((m) => m.id !== rootLink.adapterId)).toBe(true);

    // Follow subsequent hints all the way to stage clear.
    for (let step = 0; step < 20 && !game.getSnapshot().isCleared; step++) {
      const hint = findHint(game.getSnapshot());
      expect(hint.type).toBe('place');
      applyHint(game, hint);
    }
    expect(game.getSnapshot().isCleared).toBe(true);
  });

  it('recovers when an attached adapter and its hosted device block a solution', () => {
    const game = new GameStateManager(STAGES[2]);
    // Plug an unneeded bulky adapter with a hosted USB cable, plus a second blocking adapter.
    expect(game.placeAdapter('bulky-single', 'ac-top-2')).toBe(true);
    expect(game.placeDeviceOnAdapter('usb-1', 'bulky-single', 'usb-1')).toBe(true);
    expect(game.rotateDevice('usb-1')).toBe(true);
    expect(game.placeAdapter('wide-dual', 'ac-top-1')).toBe(true);
    expect(game.rotateAdapter('wide-dual')).toBe(true);

    expect(solveFrom(game.getSnapshot())).toBeUndefined();

    const moves: Array<Extract<HintResult, { type: 'move' }>> = [];
    for (let i = 0; i < 5; i++) {
      const hint = findHint(game.getSnapshot());
      if (hint.type !== 'move') break;
      moves.push(hint);
      applyHint(game, hint);
    }

    expect(moves.some((m) => m.kind === 'adapter')).toBe(true);
    expect(findHint(game.getSnapshot()).type).toBe('place');

    for (let step = 0; step < 15 && !game.getSnapshot().isCleared; step++) {
      const hint = findHint(game.getSnapshot());
      expect(hint.type).toBe('place');
      applyHint(game, hint);
    }
    expect(game.getSnapshot().isCleared).toBe(true);
  });
});
