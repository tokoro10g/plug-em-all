import { describe, expect, it } from 'vitest';
import { boxesIntersect } from './collision';
import { formatTimeMs, GameStateManager } from './gameState';
import {
  alignOrientationToNormal,
  applyOrientation,
  getOrientationAxes,
  localBoxToWorldBox3D,
  ORIENTATION_IDENTITY,
  orientationsEqual,
  rotateOrientationWorld,
} from './orientation';
import {
  createComboUsbCharger,
  createLShapedUsbACable,
  createLShapedUsbCCable,
  createPlain2PinPlug,
  createRotatedTopTripleTap,
  createShortBentExtension,
  createSlimDualUsbACharger,
} from './parts';
import { STAGE_1, STAGES } from './stages';
import { effectiveRankThresholds } from './rankThresholds';
import type { StageDefinition } from './types';

describe('24-state 3D discrete orientation & collision math', () => {
  it('returns to identity after four 90-degree rotations around any axis', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      let m = ORIENTATION_IDENTITY;
      for (let i = 0; i < 4; i++) {
        m = rotateOrientationWorld(m, axis, 1);
      }
      expect(orientationsEqual(m, ORIENTATION_IDENTITY)).toBe(true);
    }
  });

  it('transforms vectors and local boxes across 3-axis rotations', () => {
    const tiltedX = rotateOrientationWorld(ORIENTATION_IDENTITY, 'x', -1);
    expect(applyOrientation(tiltedX, { x: 0, y: 1, z: 0 })).toEqual({ x: 0, y: 0, z: -1 });

    const local = {
      cx: 0.4,
      cy: 0.25,
      cz: 0,
      w: 0.6,
      h: 0.5,
      d: 0.2,
      part: 'body' as const,
    };
    const r0 = localBoxToWorldBox3D(local, { x: 1, y: 0, z: 0 }, ORIENTATION_IDENTITY);
    expect(r0.minX).toBeCloseTo(1.1);
    expect(r0.maxX).toBeCloseTo(1.7);

    const r180 = rotateOrientationWorld(
      rotateOrientationWorld(ORIENTATION_IDENTITY, 'y', -1),
      'y',
      -1
    );
    const b180 = localBoxToWorldBox3D(local, { x: 1, y: 0, z: 0 }, r180);
    expect(b180.minX).toBeCloseTo(0.3);
    expect(b180.maxX).toBeCloseTo(0.9);
  });

  it('detects overlapping 3D boxes and ignores separated boxes', () => {
    const a = { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    const b = { minX: 0.5, maxX: 1.5, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    const c = { minX: 1.0, maxX: 2.0, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    expect(boxesIntersect(a, b)).toBe(true);
    expect(boxesIntersect(a, c)).toBe(false);
  });
});

describe('Reusable AC-to-USB adapter bricks, scoring & Stage 1 solutions', () => {
  it('resets the board without resetting the running timer or run statistics', () => {
    const gm = new GameStateManager(STAGE_1);
    const initial = gm.getSnapshot();
    gm.startRun();
    gm.tick(5000);
    gm.placeDevice('phone', 'usb-a-1');
    gm.rotateDevice('phone');
    gm.recordHint();
    const beforeReset = gm.getSnapshot();
    expect(beforeReset.interferenceEvents).toBeGreaterThan(0);

    gm.resetStage();
    const reset = gm.getSnapshot();
    expect(reset.placements).toEqual(initial.placements);
    expect(reset.adapters).toEqual(initial.adapters);
    expect(reset.selectedDeviceId).toBeNull();
    expect(reset.timerRunning).toBe(true);
    expect(reset.elapsedMs).toBe(5000);
    expect(reset.moveCount).toBe(beforeReset.moveCount);
    expect(reset.tapCount).toBe(beforeReset.tapCount);
    expect(reset.dragCount).toBe(beforeReset.dragCount);
    expect(reset.interferenceEvents).toBe(beforeReset.interferenceEvents);
    expect(reset.hintsUsed).toBe(1);
    expect(reset.resetCount).toBe(1);
    gm.tick(13_000);
    gm.placeDevice('lamp', 'ac-1');
    gm.placeDevice('laptop', 'ac-2');
    gm.placeDevice('monitor', 'ac-3');
    gm.placeAdapter('charger-white', 'ac-4');
    gm.placeDevice('earbuds', 'usb-a-2');
    const cleared = gm.getSnapshot();
    expect(cleared.isCleared).toBe(true);
    expect(cleared.clearTimeMs).toBe(18_000);
    expect(cleared.rank).toBe('B');
    expect(cleared.moveCount).toBe(beforeReset.moveCount + 5);

    gm.restartFresh();
    const fresh = gm.getSnapshot();
    expect(fresh.timerRunning).toBe(false);
    expect(fresh.elapsedMs).toBe(0);
    expect(fresh.moveCount).toBe(0);
    expect(fresh.tapCount).toBe(0);
    expect(fresh.dragCount).toBe(0);
    expect(fresh.interferenceEvents).toBe(0);
    expect(fresh.hintsUsed).toBe(0);
    expect(fresh.resetCount).toBe(0);
  });

  it('keeps the timer stopped when resetting before a run starts', () => {
    const gm = new GameStateManager(STAGE_1);
    gm.resetStage();
    gm.tick(1000);
    expect(gm.getSnapshot().timerRunning).toBe(false);
    expect(gm.getSnapshot().elapsedMs).toBe(0);
    expect(gm.getSnapshot().resetCount).toBe(0);
  });

  it('auto-aligns pin face to any socket normal on drop while enforcing in-plane 90° rotation', () => {
    const gm = new GameStateManager(STAGE_1);
    const tilted = rotateOrientationWorld(ORIENTATION_IDENTITY, 'x', 1);
    expect(getOrientationAxes(alignOrientationToNormal(tilted, { x: 0, y: 1, z: 0 })).up).toEqual({
      x: 0,
      y: 1,
      z: 0,
    });
    expect(
      getOrientationAxes(alignOrientationToNormal(ORIENTATION_IDENTITY, { x: 0, y: 0, z: 1 })).up
    ).toEqual({ x: 0, y: 0, z: 1 });

    gm.placeDevice('lamp', 'ac-2');
    expect(gm.evaluateBoard().devices.lamp.status).toBe('valid');
    gm.rotateDevice('lamp');
    expect(gm.evaluateBoard().devices.lamp.status).toBe('wrong_orientation');
    gm.rotateDevice('lamp');
    expect(gm.evaluateBoard().devices.lamp.status).toBe('valid');
  });

  it('allows pulling a USB cable out of one charger and reusing ANOTHER charger brick!', () => {
    const gm = new GameStateManager(STAGE_1);

    // Initially: phone (white USB-A) is in charger-white (180°), earbuds (black USB-A) is in charger-black (0°)
    expect(gm.getPlacement('phone')?.hostAdapterId).toBe('charger-white');
    expect(gm.getPlacement('earbuds')?.hostAdapterId).toBe('charger-black');

    // Pull black earbuds USB cable out of charger-black directly into strip usb-a-2!
    gm.placeDevice('earbuds', 'usb-a-2');
    expect(gm.getAdapterGuest('charger-black')).toBeNull();
    expect(gm.evaluateBoard().devices.earbuds.status).toBe('valid');

    // Plug the empty charger-black into AC-4, then plug the WHITE phone USB cable into charger-black!
    gm.placeAdapter('charger-black', 'ac-4');
    gm.placeDeviceOnAdapter('phone', 'charger-black');

    // Because phone started at 180° (from charger-white) and charger-black's port is 0°,
    // phone is upside-down inside charger-black until tapped 180°!
    expect(gm.evaluateBoard().devices.phone.status).toBe('wrong_orientation');
    gm.rotateDevice('phone');
    gm.rotateDevice('phone');
    expect(gm.evaluateBoard().devices.phone.status).toBe('valid');
    expect(gm.getAdapterGuest('charger-black')).toBe('phone');
  });

  it('rejects upside-down USB-A cable on strip USB-A port until flipped 180°', () => {
    const gm = new GameStateManager(STAGE_1);
    // White phone cable starts at 180° inside charger-white -> arrives upside-down on strip usb-a-1!
    gm.placeDevice('phone', 'usb-a-1');
    expect(gm.evaluateBoard().devices.phone.status).toBe('wrong_orientation');

    gm.rotateDevice('phone');
    expect(gm.evaluateBoard().devices.phone.status).toBe('wrong_orientation');
    gm.rotateDevice('phone');
    expect(gm.evaluateBoard().devices.phone.status).toBe('valid');
  });

  it('supports Solution A (3 AC + 2 USB-A direct) in 7 moves for S Rank', () => {
    const gm = new GameStateManager(STAGE_1);
    gm.tick(1000);

    gm.placeDevice('lamp', 'ac-1'); // 1
    gm.placeDevice('laptop', 'ac-2'); // 2
    gm.placeDevice('monitor', 'ac-3'); // 3
    gm.placeDevice('phone', 'usb-a-1'); // 4 (upside-down)
    gm.rotateDevice('phone'); // 5
    gm.rotateDevice('phone'); // 6 -> valid
    gm.placeDevice('earbuds', 'usb-a-2'); // 7 -> cleared!

    const snap = gm.getSnapshot();
    expect(snap.evaluation.conflictCount).toBe(0);
    expect(snap.evaluation.poweredCount).toBe(5);
    expect(snap.moveCount).toBe(7);
    expect(snap.isCleared).toBe(true);
    expect(snap.rank).toBe('S');
  });

  it('triggers clear when unplugging an interfering empty charger brick leaves all 5 devices valid (3 AC + 2 USB-A)', () => {
    const gm = new GameStateManager(STAGE_1);
    let clearedEvents = 0;
    gm.subscribe((_s, ev) => {
      if (ev?.type === 'cleared') clearedEvents += 1;
    });

    // Plug all 5 devices cleanly on 3 AC + 2 USB-A, PLUS a misaligned empty charger brick in ac-4
    gm.placeDevice('lamp', 'ac-1');
    gm.placeDevice('laptop', 'ac-2');
    gm.placeDevice('monitor', 'ac-3');
    gm.placeDevice('phone', 'usb-a-1');
    gm.rotateDevice('phone');
    gm.rotateDevice('phone');
    gm.placeAdapter('charger-white', 'ac-4');
    gm.rotateAdapter('charger-white'); // misaligned empty brick blocks clear!
    gm.placeDevice('earbuds', 'usb-a-2');

    expect(gm.getSnapshot().evaluation.poweredCount).toBe(5);
    expect(gm.getSnapshot().isCleared).toBe(false);
    expect(clearedEvents).toBe(0);

    // Unplugging the empty brick leaves ac-4 open and MUST trigger clear immediately!
    expect(gm.unplugAdapter('charger-white')).toBe(true);
    expect(gm.getSnapshot().isCleared).toBe(true);
    expect(clearedEvents).toBe(1);
  });

  it('ranks strictly by clear time while tracking move/drag/tap counts as reference', () => {
    const gm = new GameStateManager(STAGE_1);

    // Fast clear (within S threshold) -> S rank, even with extra taps!
    for (let i = 0; i < 8; i++) gm.rotateDevice('lamp');
    gm.placeDevice('lamp', 'ac-1');
    gm.placeDevice('laptop', 'ac-2');
    gm.placeDevice('monitor', 'ac-3');
    gm.placeAdapter('charger-white', 'ac-4');
    gm.tick(5000);
    gm.placeDevice('earbuds', 'usb-a-2');

    const fastSnap = gm.getSnapshot();
    expect(fastSnap.isCleared).toBe(true);
    expect(fastSnap.rank).toBe('S');
    expect(fastSnap.moveCount).toBe(13);
    expect(fastSnap.tapCount).toBe(8);
    expect(fastSnap.dragCount).toBe(5);

    // Slow clear (past A threshold 15s, within B threshold 36s) -> B despite minimal 5 moves.
    gm.restartFresh();
    gm.placeDevice('lamp', 'ac-1');
    gm.placeDevice('laptop', 'ac-2');
    gm.placeDevice('monitor', 'ac-3');
    gm.placeAdapter('charger-white', 'ac-4');
    gm.tick(18_000);
    gm.placeDevice('earbuds', 'usb-a-2');

    const slowSnap = gm.getSnapshot();
    expect(slowSnap.isCleared).toBe(true);
    expect(slowSnap.moveCount).toBe(5);
    expect(slowSnap.rank).toBe('B');
  });

  it('applies the rounded fitted thresholds inclusively for every main stage', () => {
    const thresholds = [
      [9, 15, 36],
      [10, 19, 49],
      [18, 32, 78],
      [33, 54, 122],
      [56, 87, 181],
    ];
    STAGES.forEach((stage, index) => {
      const gm = new GameStateManager(stage);
      const [s, a, b] = thresholds[index].map((seconds) => seconds * 1000);
      expect(effectiveRankThresholds(stage.rankThresholds)).toEqual({ S: s, A: a, B: b });
      expect(gm.computeRank(s)).toBe('S');
      expect(gm.computeRank(s + 1)).toBe('A');
      expect(gm.computeRank(a)).toBe('A');
      expect(gm.computeRank(a + 1)).toBe('B');
      expect(gm.computeRank(b)).toBe('B');
      expect(gm.computeRank(b + 1)).toBe('C');
    });
  });

  it('uses relaxed thresholds for a saved daily snapshot without changing it', () => {
    const stage = {
      ...STAGE_1,
      id: 'daily-2026-01-01',
      rankThresholds: { S: 1_001, A: 2_001, B: 3_001 },
    };
    const gm = new GameStateManager(stage);
    expect(gm.computeRank(1_501)).toBe('S');
    expect(gm.computeRank(1_502)).toBe('A');
    expect(gm.computeRank(6_752)).toBe('B');
    expect(gm.computeRank(6_753)).toBe('C');
    expect(stage.rankThresholds).toEqual({ S: 1_001, A: 2_001, B: 3_001 });
  });

  it('formats timer strings accurately', () => {
    expect(formatTimeMs(0)).toBe('00:00.00');
    expect(formatTimeMs(24895)).toBe('00:24.89');
  });
});

function createMultiPortAndChainTestStage(): StageDefinition {
  return {
    id: 'test-multi-chain',
    number: 99,
    title: 'Test Multi-Port & Chain',
    parMoves: 5,
    rankThresholds: { S: 15000, A: 30000, B: 45000 },
    strip: {
      centerX: 0,
      centerZ: 0,
      width: 4,
      height: 0.72,
      depth: 1.4,
      deskY: -0.72,
      sockets: [
        {
          id: 'ac-top-1',
          label: 'AC Top 1',
          type: 'ac',
          x: -1.0,
          y: 0,
          z: 0,
          normal: { x: 0, y: 1, z: 0 },
          baseRotation: 0,
          supports3Pin: false,
        },
        {
          id: 'ac-top-2',
          label: 'AC Top 2',
          type: 'ac',
          x: 0.4,
          y: 0,
          z: 0,
          normal: { x: 0, y: 1, z: 0 },
          baseRotation: 0,
          supports3Pin: true,
        },
        {
          id: 'ac-side',
          label: 'AC Side',
          type: 'ac',
          x: 2.0,
          y: -0.36,
          z: 0,
          normal: { x: 1, y: 0, z: 0 },
          baseRotation: 0,
          supports3Pin: true,
        },
      ],
      obstacles: [],
    },
    adapters: [
      {
        id: 'conv-2p3p',
        name: '2P-3P変換',
        color: '#272a30',
        accentColor: '#3f444e',
        pinType: 'ac-2pin',
        homePosition: { x: -1, y: -0.72, z: -2 },
        boxes: [{ cx: 0, cy: 0.3, cz: 0, w: 0.6, h: 0.6, d: 0.6, part: 'body' }],
        ports: [
          {
            id: 'ac-out',
            type: 'ac',
              localOffset: { x: 0, y: 0.6, z: 0 },
            supports3Pin: true,
          },
        ],
      },
      {
        id: 'dual-usb',
        name: '2口USB充電器',
        color: '#f8fafc',
        accentColor: '#e2e8f0',
        pinType: 'ac-2pin',
        homePosition: { x: 1, y: -0.72, z: -2 },
        boxes: [{ cx: 0, cy: 0.4, cz: 0, w: 0.68, h: 0.8, d: 0.64, part: 'body' }],
        ports: [
          {
            id: 'usb-1',
            type: 'usb-a',
            localOffset: { x: -0.18, y: 0.8, z: 0 },
            baseRotation: 0,
          },
          {
            id: 'usb-2',
            type: 'usb-a',
            localOffset: { x: 0.18, y: 0.8, z: 0 },
            baseRotation: 0,
          },
        ],
      },
    ],
    devices: [
      {
        id: 'usb-dev-1',
        name: 'USB 1',
        shortName: 'U1',
        color: '#f8fafc',
        accentColor: '#e2e8f0',
        defaultMode: 'usb-a',
        homePosition: { x: 0, y: -0.72, z: -2 },
        variants: {
          'usb-a': {
            mode: 'usb-a',
            pinType: 'usb-a',
            label: 'USB-A 1',
            allowedRotations: [0, 1, 2, 3],
            initialRotation: 0,
            boxes: [{ cx: 0, cy: 0.3, cz: 0, w: 0.2, h: 0.6, d: 0.3, part: 'body' }],
            cableExit: { x: 0, y: 0.6, z: 0, dirX: 0, dirY: 1, dirZ: 0, solidLength: 1.2, fadeLength: 0.5, radius: 0.04 },
          },
        },
      },
      {
        id: 'usb-dev-2',
        name: 'USB 2',
        shortName: 'U2',
        color: '#272a30',
        accentColor: '#3f444e',
        defaultMode: 'usb-a',
        homePosition: { x: 0.5, y: -0.72, z: -2 },
        variants: {
          'usb-a': {
            mode: 'usb-a',
            pinType: 'usb-a',
            label: 'USB-A 2',
            allowedRotations: [0, 1, 2, 3],
            initialRotation: 0,
            boxes: [{ cx: 0, cy: 0.3, cz: 0, w: 0.2, h: 0.6, d: 0.3, part: 'body' }],
            cableExit: { x: 0, y: 0.6, z: 0, dirX: 0, dirY: 1, dirZ: 0, solidLength: 1.2, fadeLength: 0.5, radius: 0.04 },
          },
        },
      },
      {
        id: 'side-cable-plug',
        name: '横出しケーブルプラグ',
        shortName: '横ケーブル',
        color: '#272a30',
        accentColor: '#3f444e',
        defaultMode: 'ac',
        homePosition: { x: -2, y: -0.72, z: -2 },
        variants: {
          ac: {
            mode: 'ac',
            pinType: 'ac-2pin',
            label: '横ケーブル2ピン',
            allowedRotations: [0, 1, 2, 3],
            initialRotation: 0,
            boxes: [{ cx: 0, cy: 0.3, cz: 0, w: 0.4, h: 0.6, d: 0.4, part: 'body' }],
            // Cable exits along +X right toward ac-top-2!
            cableExit: { x: 0.2, y: 0.4, z: 0, dirX: 1, dirY: 0, dirZ: 0, solidLength: 1.6, fadeLength: 0.5, radius: 0.05 },
          },
        },
      },
    ],
  };
}

describe('Multi-port adapters, daisy-chaining, cable/desk/strip collisions & preview fixes', () => {
  it('supports multi-port USB adapters AND multi-level AC daisy-chaining (with cycle guard)', () => {
    const stage = createMultiPortAndChainTestStage();
    const gm = new GameStateManager(stage);

    // Prevent cycles: cannot plug adapter into itself or its own descendant
    expect(gm.placeAdapterOnAdapter('conv-2p3p', 'conv-2p3p', 'ac-out')).toBe(false);

    // Daisy-chain: ac-top-1 (2-pin) -> conv-2p3p -> dual-usb -> usb-dev-1 & usb-dev-2!
    expect(gm.placeAdapter('conv-2p3p', 'ac-top-1')).toBe(true);
    expect(gm.placeAdapterOnAdapter('dual-usb', 'conv-2p3p', 'ac-out')).toBe(true);
    // Cycle guard: conv-2p3p cannot be plugged into dual-usb (not even if dual-usb had an AC port)
    expect(gm.isDescendantAdapter('dual-usb', 'conv-2p3p')).toBe(true);

    expect(gm.placeDeviceOnAdapter('usb-dev-1', 'dual-usb', 'usb-1')).toBe(true);
    expect(gm.placeDeviceOnAdapter('usb-dev-2', 'dual-usb', 'usb-2')).toBe(true);

    const evalRes = gm.evaluateBoard();
    expect(evalRes.adapters['conv-2p3p'].status).toBe('valid');
    expect(evalRes.adapters['dual-usb'].status).toBe('valid');
    expect(evalRes.devices['usb-dev-1'].status).toBe('valid');
    expect(evalRes.devices['usb-dev-2'].status).toBe('valid');

    // Rotating the root adapter rotates the whole subtree cleanly (stays aligned!)
    gm.rotateAdapter('conv-2p3p');
    expect(gm.evaluateBoard().adapters['conv-2p3p'].status).toBe('wrong_orientation');
    // Host failure propagates down to hosted devices!
    expect(gm.evaluateBoard().devices['usb-dev-1'].status).toBe('wrong_orientation');
    gm.rotateAdapter('conv-2p3p');
    expect(gm.evaluateBoard().devices['usb-dev-1'].status).toBe('valid');
    expect(gm.evaluateBoard().devices['usb-dev-2'].status).toBe('valid');
  });

  it('auto-rotates hosted USB cables when moving an adapter onto a side-mounted socket (Bug #2 fix)', () => {
    const stage = createMultiPortAndChainTestStage();
    const gm = new GameStateManager(stage);

    // Attach USB cable to dual-usb while on the desk (upright +Y)
    expect(gm.placeDeviceOnAdapter('usb-dev-1', 'dual-usb', 'usb-1')).toBe(true);
    expect(gm.evaluateBoard().devices['usb-dev-1'].status).toBe('unplugged');

    // Move dual-usb onto the side socket (normal = +X): usb-dev-1 must rotate along with it and stay valid!
    expect(gm.placeAdapter('dual-usb', 'ac-side')).toBe(true);
    const evalRes = gm.evaluateBoard();
    expect(evalRes.adapters['dual-usb'].status).toBe('valid');
    expect(evalRes.devices['usb-dev-1'].status).toBe('valid');
    expect(getOrientationAxes(gm.getPlacement('usb-dev-1')!.orientation).up).toEqual({ x: 1, y: 0, z: 0 });
  });

  it('detects solid cable-to-plug collision AND fixes drag-preview collision for hosted USB cables (Bug #1 fix)', () => {
    const stage = createMultiPortAndChainTestStage();
    const gm = new GameStateManager(stage);

    // Place side-cable-plug at ac-top-1 (x = -1.0) with solid cable shooting along +X to x = +0.8!
    expect(gm.placeDevice('side-cable-plug', 'ac-top-1')).toBe(true);
    expect(gm.evaluateBoard().devices['side-cable-plug'].status).toBe('valid');

    // Now plug usb-dev-1 into dual-usb on desk, then PREVIEW placing dual-usb at ac-top-2 (x = 0.4)
    // where side-cable-plug's solid cable passes right through x = 0.4!
    gm.placeDeviceOnAdapter('usb-dev-1', 'dual-usb', 'usb-1');
    const preview = gm.previewAdapterOnSocket('dual-usb', 'ac-top-2');
    expect(preview.canSnap).toBe(true);
    expect(preview.wouldCollide).toBe(true);

    // Flipping side-cable-plug 180° shoots its solid cable along -X (away from ac-top-2) -> clears collision!
    gm.rotateDevice('side-cable-plug');
    gm.rotateDevice('side-cable-plug');
    expect(gm.previewAdapterOnSocket('dual-usb', 'ac-top-2').wouldCollide).toBe(false);
  });

  it('detects desk-surface and power-strip chassis penetration', () => {
    const stage = createMultiPortAndChainTestStage();
    const gm = new GameStateManager(stage);

    // Plug side-cable-plug into ac-side (x = 2.0, y = -0.36, normal = +X).
    // Its local +X cable maps to world -Y when aligned to +X (straight down into the desk at y = -0.72!)
    expect(gm.placeDevice('side-cable-plug', 'ac-side')).toBe(true);
    const evDown = gm.evaluateBoard().devices['side-cable-plug'];
    expect(evDown.status).toBe('conflict');
    expect(evDown.collidingWith).toContain('__desk-surface__');

    // Rotate 180° around the side socket normal (+X) so its solid cable points UP (+Y) clear of the desk!
    gm.rotateDevice('side-cable-plug');
    gm.rotateDevice('side-cable-plug');
    const evUp = gm.evaluateBoard().devices['side-cable-plug'];
    expect(evUp.status).toBe('valid');
    expect(evUp.collidingWith).toEqual([]);
  });

  it('does not report phantom self-collision when attaching a triple tap to an extension cord in a 3-pin socket', () => {
    const ext = createShortBentExtension({ id: 'ext-l', homePosition: { x: 0, y: -0.84, z: 2 } });
    const tap = createRotatedTopTripleTap({ id: 'rtap', homePosition: { x: 1, y: -0.84, z: 2 } });
    const gm = new GameStateManager({
      id: 'ext-3pin-regression',
      number: 0,
      title: 'Test',
      parMoves: 2,
      rankThresholds: { S: 1000, A: 2000, B: 3000 },
      strip: {
        centerX: 0,
        centerZ: 0,
        width: 4,
        height: 0.84,
        depth: 1.5,
        deskY: -0.84,
        sockets: [{ id: 's-3p', label: '3P', type: 'ac', x: 0, y: 0, z: 0, supports3Pin: true }],
        obstacles: [],
      },
      adapters: [ext, tap],
      devices: [createPlain2PinPlug({ id: 'dummy', homePosition: { x: 2, y: -0.84, z: -2 } })],
    });

    expect(gm.placeAdapter('ext-l', 's-3p')).toBe(true);
    expect(gm.placeAdapterOnAdapter('rtap', 'ext-l', 'ext-ac')).toBe(true);
    const ev = gm.evaluateBoard();
    expect(ev.adapters['ext-l'].status).toBe('valid');
    expect(ev.adapters['rtap'].status).toBe('valid');
  });

  it('detects colliding L-shaped USB cables on an adapter resting on the desk', () => {
    const slim = createSlimDualUsbACharger({ id: 'slim', homePosition: { x: 0, y: -0.84, z: 2.5 } });
    const gan = createComboUsbCharger({ id: 'gan', homePosition: { x: 0, y: -0.84, z: 2.5 } });
    const usbA1 = createLShapedUsbACable({ id: 'l-usb-1', homePosition: { x: -1, y: -0.84, z: -2.5 } });
    const usbA2 = createLShapedUsbACable({ id: 'l-usb-2', homePosition: { x: 0, y: -0.84, z: -2.5 } });
    const usbC1 = createLShapedUsbCCable({ id: 'l-usbc-1', homePosition: { x: 1, y: -0.84, z: -2.5 } });

    const gm = new GameStateManager({
      id: 'desk-usb-collision',
      number: 0,
      title: 'Test',
      parMoves: 4,
      rankThresholds: { S: 1000, A: 2000, B: 3000 },
      strip: {
        centerX: 0,
        centerZ: 0,
        width: 4,
        height: 0.84,
        depth: 1.5,
        deskY: -0.84,
        sockets: [{ id: 's-1', label: 'AC1', type: 'ac', x: 0, y: 0, z: 0 }],
        obstacles: [],
      },
      adapters: [slim, gan],
      devices: [usbA1, usbA2, usbC1],
    });

    // Plug two L-shaped USB-A cables into slim-2 (ports at z = -0.16, rot 0 and z = 0.4, rot 2).
    // Rotate l-usb-2 180° to match port usb-2 (rot 2) so both point toward each other!
    expect(gm.placeDeviceOnAdapter('l-usb-1', 'slim', 'usb-1')).toBe(true);
    expect(gm.placeDeviceOnAdapter('l-usb-2', 'slim', 'usb-2')).toBe(true);
    gm.rotateDevice('l-usb-2');
    gm.rotateDevice('l-usb-2');

    let ev = gm.evaluateBoard();
    expect(ev.adapters['slim'].status).toBe('unplugged');
    expect(ev.devices['l-usb-1'].status).toBe('conflict');
    expect(ev.devices['l-usb-1'].issueCode).toBe('entity_overlap');
    expect(ev.devices['l-usb-1'].collidingWith).toContain('l-usb-2');
    expect(ev.devices['l-usb-2'].status).toBe('conflict');
    expect(ev.devices['l-usb-2'].collidingWith).toContain('l-usb-1');
    expect(ev.conflictCount).toBe(2);

    // Unplugging l-usb-1 clears the collision on l-usb-2 (back to unplugged, 0 conflicts).
    expect(gm.unplugDevice('l-usb-1')).toBe(true);
    ev = gm.evaluateBoard();
    expect(ev.devices['l-usb-2'].status).toBe('unplugged');
    expect(ev.conflictCount).toBe(0);

    // Plugging l-usb-1 and l-usbc-1 into gan's parallel ports (same +Z direction) has no collision.
    expect(gm.placeDeviceOnAdapter('l-usb-1', 'gan', 'usb-a1')).toBe(true);
    expect(gm.placeDeviceOnAdapter('l-usbc-1', 'gan', 'usb-c1')).toBe(true);
    ev = gm.evaluateBoard();
    expect(ev.devices['l-usbc-1'].status).toBe('unplugged');
    expect(ev.devices['l-usb-1'].status).toBe('unplugged');
    expect(ev.conflictCount).toBe(0);
  });

  it('does not falsely collide separate unplugged adapters on the desk with each other', () => {
    const slim = createSlimDualUsbACharger({ id: 'slim', homePosition: { x: 0, y: -0.84, z: 2.5 } });
    const gan = createComboUsbCharger({ id: 'gan', homePosition: { x: 0, y: -0.84, z: 2.5 } });
    const usbA1 = createLShapedUsbACable({ id: 'l-usb-1', homePosition: { x: -1, y: -0.84, z: -2.5 } });
    const usbC1 = createLShapedUsbCCable({ id: 'l-usbc-1', homePosition: { x: 1, y: -0.84, z: -2.5 } });

    const gm = new GameStateManager({
      id: 'separate-desk-adapters',
      number: 0,
      title: 'Test',
      parMoves: 4,
      rankThresholds: { S: 1000, A: 2000, B: 3000 },
      strip: {
        centerX: 0,
        centerZ: 0,
        width: 4,
        height: 0.84,
        depth: 1.5,
        deskY: -0.84,
        sockets: [{ id: 's-1', label: 'AC1', type: 'ac', x: 0, y: 0, z: 0 }],
        obstacles: [],
      },
      adapters: [slim, gan],
      devices: [usbA1, usbC1],
    });

    expect(gm.placeDeviceOnAdapter('l-usb-1', 'slim', 'usb-1')).toBe(true);
    expect(gm.placeDeviceOnAdapter('l-usbc-1', 'gan', 'usb-c1')).toBe(true);
    const ev = gm.evaluateBoard();
    expect(ev.devices['l-usb-1'].status).toBe('unplugged');
    expect(ev.devices['l-usbc-1'].status).toBe('unplugged');
    expect(ev.conflictCount).toBe(0);
  });

  it('detects collisions among children of a nested adapter hosted by an unplugged root adapter', () => {
    const rtap = createRotatedTopTripleTap({ id: 'rtap', homePosition: { x: 0, y: -0.84, z: 2.5 } });
    const slim = createSlimDualUsbACharger({ id: 'slim', homePosition: { x: 1, y: -0.84, z: 2.5 } });
    const gan = createComboUsbCharger({ id: 'gan', homePosition: { x: 2, y: -0.84, z: 2.5 } });
    const usbA1 = createLShapedUsbACable({ id: 'l-usb-1', homePosition: { x: -1, y: -0.84, z: -2.5 } });
    const usbA2 = createLShapedUsbACable({ id: 'l-usb-2', homePosition: { x: 0, y: -0.84, z: -2.5 } });
    const usbC1 = createLShapedUsbCCable({ id: 'l-usbc-1', homePosition: { x: 1, y: -0.84, z: -2.5 } });

    const gm = new GameStateManager({
      id: 'nested-desk-adapter-collision',
      number: 0,
      title: 'Test',
      parMoves: 4,
      rankThresholds: { S: 1000, A: 2000, B: 3000 },
      strip: {
        centerX: 0,
        centerZ: 0,
        width: 4,
        height: 0.84,
        depth: 1.5,
        deskY: -0.84,
        sockets: [{ id: 's-1', label: 'AC1', type: 'ac', x: 0, y: 0, z: 0 }],
        obstacles: [],
      },
      adapters: [rtap, slim, gan],
      devices: [usbA1, usbA2, usbC1],
    });

    // Nest slim into rtap's side AC port while rtap rests on its blank (-X) side on the desk.
    expect(gm.placeAdapterOnAdapter('slim', 'rtap', 'ac-front')).toBe(true);
    expect(gm.placeDeviceOnAdapter('l-usb-1', 'slim', 'usb-1')).toBe(true);
    expect(gm.placeDeviceOnAdapter('l-usb-2', 'slim', 'usb-2')).toBe(true);
    gm.rotateDevice('l-usb-2');
    gm.rotateDevice('l-usb-2');

    let ev = gm.evaluateBoard();
    expect(ev.adapters['rtap'].status).toBe('unplugged');
    expect(ev.adapters['slim'].status).toBe('unplugged');
    expect(ev.devices['l-usb-1'].status).toBe('conflict');
    expect(ev.devices['l-usb-1'].issueCode).toBe('entity_overlap');
    expect(ev.devices['l-usb-1'].collidingWith).toContain('l-usb-2');
    expect(ev.devices['l-usb-2'].status).toBe('conflict');
    expect(ev.devices['l-usb-2'].collidingWith).toContain('l-usb-1');
    expect(ev.conflictCount).toBe(2);

    // Non-colliding control: parallel USB cables on a nested gan charger in the same unplugged tree.
    expect(gm.unplugDevice('l-usb-1')).toBe(true);
    expect(gm.unplugDevice('l-usb-2')).toBe(true);
    expect(gm.unplugAdapter('slim')).toBe(true);
    expect(gm.placeAdapterOnAdapter('gan', 'rtap', 'ac-front')).toBe(true);
    expect(gm.placeDeviceOnAdapter('l-usb-1', 'gan', 'usb-a1')).toBe(true);
    expect(gm.placeDeviceOnAdapter('l-usbc-1', 'gan', 'usb-c1')).toBe(true);

    ev = gm.evaluateBoard();
    expect(ev.adapters['gan'].status).toBe('unplugged');
    expect(ev.devices['l-usb-1'].status).toBe('unplugged');
    expect(ev.devices['l-usbc-1'].status).toBe('unplugged');
    expect(ev.conflictCount).toBe(0);
  });

  it('prefers wrong_orientation over desk-surface and entity_overlap collisions when both occur', () => {
    const gm = new GameStateManager({
      id: 'wrong-ori-and-collisions',
      number: 0,
      title: 'Test',
      parMoves: 1,
      rankThresholds: { S: 1000, A: 2000, B: 3000 },
      strip: {
        centerX: 0,
        centerZ: 0,
        width: 4,
        height: 0.84,
        depth: 1.5,
        deskY: -0.84,
        sockets: [
          {
            id: 'ac-side-3p',
            label: 'Side 3P',
            type: 'ac',
            x: 2.0,
            y: -0.36,
            z: 0,
            normal: { x: 1, y: 0, z: 0 },
            supports3Pin: true,
          },
          {
            id: 'ac-top-1',
            label: 'Top 1',
            type: 'ac',
            x: 0.0,
            y: 0,
            z: 0,
            normal: { x: 0, y: 1, z: 0 },
            supports3Pin: true,
          },
          {
            id: 'ac-top-2',
            label: 'Top 2',
            type: 'ac',
            x: 1.0,
            y: 0,
            z: 0,
            normal: { x: 0, y: 1, z: 0 },
            supports3Pin: true,
          },
        ],
        obstacles: [],
      },
      adapters: [],
      devices: [
        {
          id: 'big-3p',
          name: 'Big 3P',
          shortName: '3P',
          color: '#ffffff',
          accentColor: '#cccccc',
          defaultMode: 'ac',
          homePosition: { x: 0, y: -0.84, z: -2 },
          variants: {
            ac: {
              mode: 'ac',
              label: 'Big 3P',
              pinType: 'ac-3pin',
              allowedRotations: [0, 1, 2, 3],
              boxes: [{ cx: 0, cy: 0.35, cz: 0, w: 0.7, h: 0.7, d: 2.2, part: 'body' }],
              cableExit: {
                x: 0,
                y: 0.35,
                z: 0,
                dirX: 1,
                dirY: 0,
                dirZ: 0,
                solidLength: 1.2,
                radius: 0.1,
              },
            },
          },
        },
        createPlain2PinPlug({ id: 'neighbor-2p', homePosition: { x: 1, y: -0.84, z: -2 } }),
      ],
    });

    // Case 1: wrong_orientation + desk-surface collision
    expect(gm.placeDevice('big-3p', 'ac-side-3p')).toBe(true);
    // Rotate 90° so it is wrong_orientation_3p AND its side cable points straight down into the desk.
    gm.rotateDevice('big-3p');
    let ev = gm.evaluateBoard().devices['big-3p'];
    expect(ev.collidingWith).toContain('__desk-surface__');
    expect(ev.status).toBe('wrong_orientation');
    expect(ev.issueCode).toBe('wrong_orientation_3p');

    // Case 2: wrong_orientation + entity_overlap collision
    gm.resetStage();
    expect(gm.placeDevice('big-3p', 'ac-top-1')).toBe(true);
    expect(gm.placeDevice('neighbor-2p', 'ac-top-2')).toBe(true);
    // Rotate big-3p 90° so it is wrong_orientation_3p AND its 2.2 depth extends along X into neighbor-2p.
    gm.rotateDevice('big-3p');
    const board = gm.evaluateBoard();
    expect(board.devices['big-3p'].collidingWith).toContain('neighbor-2p');
    expect(board.devices['big-3p'].status).toBe('wrong_orientation');
    expect(board.devices['big-3p'].issueCode).toBe('wrong_orientation_3p');
    expect(board.devices['neighbor-2p'].status).toBe('conflict');
    expect(board.devices['neighbor-2p'].issueCode).toBe('entity_overlap');
  });

  it('registers collision boxes for hosted adapters and devices even when wrong_orientation occurs', () => {
    const gm = new GameStateManager({
      id: 'hosted-wrong-ori-and-collisions',
      number: 0,
      title: 'Test',
      parMoves: 1,
      rankThresholds: { S: 1000, A: 2000, B: 3000 },
      strip: {
        centerX: 0,
        centerZ: 0,
        width: 4,
        height: 0.84,
        depth: 1.5,
        deskY: -0.84,
        sockets: [
          {
            id: 'ac-side',
            label: 'Side',
            type: 'ac',
            x: 2.0,
            y: -0.36,
            z: 0,
            normal: { x: 1, y: 0, z: 0 },
            supports3Pin: true,
          },
          {
            id: 'ac-top-1',
            label: 'Top 1',
            type: 'ac',
            x: 0.0,
            y: 0,
            z: 0,
            normal: { x: 0, y: 1, z: 0 },
            supports3Pin: true,
          },
          {
            id: 'ac-top-2',
            label: 'Top 2',
            type: 'ac',
            x: 1.0,
            y: 0,
            z: 0,
            normal: { x: 0, y: 1, z: 0 },
            supports3Pin: true,
          },
        ],
        obstacles: [],
      },
      adapters: [
        {
          id: 'host-tap',
          name: 'Host Tap',
          color: '#ffffff',
          accentColor: '#cccccc',
          pinType: 'ac-2pin',
          homePosition: { x: -1, y: -0.84, z: -2 },
          boxes: [{ cx: 0, cy: 0.25, cz: 0, w: 0.6, h: 0.5, d: 0.6, part: 'body' }],
          ports: [
            {
              id: 'p1',
              type: 'ac',
              localOffset: { x: 0, y: 0.5, z: 0 },
              normal: { x: 0, y: 1, z: 0 },
              baseRotation: 0,
              supports3Pin: true,
            },
          ],
        },
        {
          id: 'child-3p-adapter',
          name: 'Child 3P Adapter',
          color: '#ffffff',
          accentColor: '#cccccc',
          pinType: 'ac-3pin',
          homePosition: { x: -2, y: -0.84, z: -2 },
          boxes: [{ cx: 0, cy: 0.35, cz: 0, w: 0.7, h: 0.7, d: 2.2, part: 'body' }],
          ports: [
            {
              id: 'cp1',
              type: 'ac',
              localOffset: { x: 0, y: 0.7, z: 0 },
              normal: { x: 0, y: 1, z: 0 },
              baseRotation: 0,
              supports3Pin: true,
            },
          ],
        },
      ],
      devices: [
        {
          id: 'hosted-3p',
          name: 'Hosted 3P',
          shortName: 'H3P',
          color: '#ffffff',
          accentColor: '#cccccc',
          defaultMode: 'ac',
          homePosition: { x: 0, y: -0.84, z: -2 },
          variants: {
            ac: {
              mode: 'ac',
              label: 'Hosted 3P',
              pinType: 'ac-3pin',
              allowedRotations: [0, 1, 2, 3],
              boxes: [{ cx: 0, cy: 0.35, cz: 0, w: 0.7, h: 0.7, d: 2.2, part: 'body' }],
              cableExit: {
                x: 0,
                y: 0.35,
                z: 0,
                dirX: 1,
                dirY: 0,
                dirZ: 0,
                solidLength: 1.2,
                radius: 0.1,
              },
            },
          },
        },
        createPlain2PinPlug({ id: 'neighbor-2p', homePosition: { x: 1, y: -0.84, z: -2 } }),
      ],
    });

    // Hosted device: wrong_orientation + desk-surface collision
    expect(gm.placeAdapter('host-tap', 'ac-side')).toBe(true);
    expect(gm.placeDeviceOnAdapter('hosted-3p', 'host-tap', 'p1')).toBe(true);
    gm.rotateDevice('hosted-3p');
    let board = gm.evaluateBoard();
    expect(board.devices['hosted-3p'].collidingWith).toContain('__desk-surface__');
    expect(board.devices['hosted-3p'].status).toBe('wrong_orientation');
    expect(board.devices['hosted-3p'].issueCode).toBe('wrong_orientation_3p');

    // Hosted device: wrong_orientation + entity_overlap collision
    gm.resetStage();
    expect(gm.placeAdapter('host-tap', 'ac-top-1')).toBe(true);
    expect(gm.placeDeviceOnAdapter('hosted-3p', 'host-tap', 'p1')).toBe(true);
    expect(gm.placeDevice('neighbor-2p', 'ac-top-2')).toBe(true);
    gm.rotateDevice('hosted-3p');
    board = gm.evaluateBoard();
    expect(board.devices['hosted-3p'].collidingWith).toContain('neighbor-2p');
    expect(board.devices['hosted-3p'].status).toBe('wrong_orientation');
    expect(board.devices['hosted-3p'].issueCode).toBe('wrong_orientation_3p');
    expect(board.devices['neighbor-2p'].status).toBe('conflict');
    expect(board.devices['neighbor-2p'].issueCode).toBe('entity_overlap');

    // Hosted (daisy-chained) adapter: wrong_orientation + entity_overlap collision
    gm.resetStage();
    expect(gm.placeAdapter('host-tap', 'ac-top-1')).toBe(true);
    expect(gm.placeAdapterOnAdapter('child-3p-adapter', 'host-tap', 'p1')).toBe(true);
    expect(gm.placeDevice('neighbor-2p', 'ac-top-2')).toBe(true);
    gm.rotateAdapter('child-3p-adapter');
    board = gm.evaluateBoard();
    expect(board.adapters['child-3p-adapter'].collidingWith).toContain('neighbor-2p');
    expect(board.adapters['child-3p-adapter'].status).toBe('wrong_orientation');
    expect(board.adapters['child-3p-adapter'].issueCode).toBe('wrong_orientation_3p');
    expect(board.devices['neighbor-2p'].status).toBe('conflict');
    expect(board.devices['neighbor-2p'].issueCode).toBe('entity_overlap');
  });
});
