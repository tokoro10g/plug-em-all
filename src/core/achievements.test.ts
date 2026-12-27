import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_MONOCHROME_FACES, evaluateClearAchievements } from './achievements';
import { GameStateManager } from './gameState';
import { createPlain2PinPlug } from './parts';
import type { StageDefinition } from './types';

function makeTwoFaceColorTestStage(): StageDefinition {
  return {
    id: 'color-test',
    number: 99,
    title: 'Color Test',
    parMoves: 4,
    rankThresholds: { S: 5000, A: 10000, B: 20000 },
    strip: {
      centerX: 0,
      centerZ: 0,
      width: 4,
      height: 0.78,
      depth: 1.5,
      deskY: -0.78,
      sockets: [
        { id: 'top-1', label: 'T1', type: 'ac', x: -0.8, y: 0, z: 0, baseRotation: 0 },
        { id: 'top-2', label: 'T2', type: 'ac', x: 0.8, y: 0, z: 0, baseRotation: 0 },
        { id: 'side-1', label: 'S1', type: 'ac', x: -0.8, y: -0.36, z: -0.75, normal: { x: 0, y: 0, z: -1 }, baseRotation: 0 },
        { id: 'side-2', label: 'S2', type: 'ac', x: 0.8, y: -0.36, z: -0.75, normal: { x: 0, y: 0, z: -1 }, baseRotation: 0 },
      ],
      obstacles: [],
    },
    adapters: [],
    devices: [
      createPlain2PinPlug({ id: 'w1', homePosition: { x: -1, y: -0.78, z: -2 }, color: '#f4f4f5' }),
      createPlain2PinPlug({ id: 'w2', homePosition: { x: -0.3, y: -0.78, z: -2 }, color: '#f8fafc' }),
      createPlain2PinPlug({ id: 'b1', homePosition: { x: 0.3, y: -0.78, z: -2 }, color: '#27272a' }),
      createPlain2PinPlug({ id: 'b2', homePosition: { x: 1, y: -0.78, z: -2 }, color: '#22262c' }),
    ],
  };
}

describe('Secret achievement: monochrome-faces', () => {
  it('unlocks when every occupied strip face has uniform plug/adapter colors', () => {
    const gm = new GameStateManager(makeTwoFaceColorTestStage());
    // Top = all white, Side = all black -> UNLOCKED!
    gm.placeDevice('w1', 'top-1');
    gm.placeDevice('w2', 'top-2');
    gm.placeDevice('b1', 'side-1');
    gm.placeDevice('b2', 'side-2');

    const snap = gm.getSnapshot();
    expect(snap.isCleared).toBe(true);
    expect(evaluateClearAchievements(snap)).toContain(ACHIEVEMENT_MONOCHROME_FACES);
  });

  describe('No Hints achievement', () => {
    it('is withheld after a hint, including after a reset, and restored for a fresh run', () => {
      const game = new GameStateManager(makeTwoFaceColorTestStage());
      const clear = () => {
        game.placeDevice('w1', 'top-1');
        game.placeDevice('w2', 'top-2');
        game.placeDevice('b1', 'side-1');
        game.placeDevice('b2', 'side-2');
        return evaluateClearAchievements(game.getSnapshot());
      };
      game.recordHint();
      game.resetStage();
      expect(clear()).not.toContain('no-hint');
      game.restartFresh();
      expect(clear()).toContain('no-hint');
    });
  });

  it('does NOT unlock when any face mixes white and black plugs', () => {
    const gm = new GameStateManager(makeTwoFaceColorTestStage());
    gm.placeDevice('w1', 'top-1');
    gm.placeDevice('b1', 'top-2'); // mixed!
    gm.placeDevice('w2', 'side-1');
    gm.placeDevice('b2', 'side-2');

    const snap = gm.getSnapshot();
    expect(snap.isCleared).toBe(true);
    expect(evaluateClearAchievements(snap)).not.toContain(ACHIEVEMENT_MONOCHROME_FACES);
  });
});
