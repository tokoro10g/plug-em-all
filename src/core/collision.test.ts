import { describe, expect, it } from 'vitest';
import {
  boxesIntersect,
  boxListsIntersect,
  COLLISION_EPSILON,
  getAdapterPortSeatedAnchor,
  getAdapterRestingDownAxis,
  getCompositeAdapterRestingXSpan,
  getInitialRotation,
  getRestingGroundOffset,
  getRestingXSpan,
  getSeatedAnchorOffset,
  getSocketSeatedAnchor,
  getStripEnvironmentObstacles,
  getCableLocalBox,
} from './collision';
import { buildSocketBaseOrientation, ORIENTATION_IDENTITY, orientationFromYStep } from './orientation';
import { createLShapedUsbACable, createUsbACable } from './parts';
import type { AdapterPortDefinition, SocketDefinition } from './types';

describe('cable collision', () => {
  it('covers the faded tail as well as the opaque length', () => {
    const box = getCableLocalBox({ x: 0, y: 1, z: 0, dirX: 0, dirY: 1, dirZ: 0, solidLength: 1.2, fadeLength: 0.5 })!;
    expect(box.cy + box.h / 2).toBeCloseTo(2.7);
  });
});

describe('getInitialRotation', () => {
  it('starts L-shaped USB cables cable-up but keeps straight USB-A upside-down starts', () => {
    const opts = { id: 'u', homePosition: { x: 0, y: 0, z: 0 }, initialRotation: 2 as const };
    expect(getInitialRotation(createLShapedUsbACable(opts).variants['usb-a']!)).toBe(0);
    expect(getInitialRotation(createUsbACable(opts).variants['usb-a']!)).toBe(2);
  });
});

describe('collision helpers & grounded 3-pin blade slot offsets', () => {
  it('shifts ac-2pin plugs by local z = -0.06 inside grounded 3-pin sockets', () => {
    const top3Pin: SocketDefinition = {
      id: 's1',
      label: 'S1',
      type: 'ac',
      x: 1.0,
      y: 0,
      z: 0.5,
      baseRotation: 0,
      supports3Pin: true,
    };
    expect(getSocketSeatedAnchor(top3Pin, 'ac-2pin')).toEqual({ x: 1.0, y: 0, z: 0.44 });
    // 3-pin plugs stay centered because their ground pin matches the D-hole
    expect(getSocketSeatedAnchor(top3Pin, 'ac-3pin')).toEqual({ x: 1.0, y: 0, z: 0.5 });
  });

  it('does not shift plugs inside 2-pin-only or USB sockets', () => {
    const twoPinOnly: SocketDefinition = {
      id: 's2',
      label: 'S2',
      type: 'ac',
      x: 0,
      y: 0,
      z: 0,
      supports3Pin: false,
    };
    const usbA: SocketDefinition = {
      id: 'u1',
      label: 'U1',
      type: 'usb-a',
      x: 2,
      y: 0,
      z: 0,
    };
    expect(getSocketSeatedAnchor(twoPinOnly, 'ac-2pin')).toEqual({ x: 0, y: 0, z: 0 });
    expect(getSocketSeatedAnchor(usbA, 'usb-a')).toEqual({ x: 2, y: 0, z: 0 });
  });

  it('rotates the -0.06 blade slot offset for 90°-rotated and side-facing 3-pin sockets', () => {
    const rot90: SocketDefinition = {
      id: 's90',
      label: 'S90',
      type: 'ac',
      x: 0,
      y: 0,
      z: 0,
      baseRotation: 1,
      supports3Pin: true,
    };
    const off90 = getSocketSeatedAnchor(rot90, 'ac-2pin');
    expect(Math.hypot(off90.x, off90.y, off90.z)).toBeCloseTo(0.06, 6);
    expect(off90.y).toBe(0);
    expect(off90.z).toBe(0);

    const sideBase = buildSocketBaseOrientation({ x: 1, y: 0, z: 0 }, 0);
    const sideOff = getSeatedAnchorOffset('ac', true, sideBase, 'ac-2pin');
    expect(Math.hypot(sideOff.x, sideOff.y, sideOff.z)).toBeCloseTo(0.06, 6);
    expect(sideOff.x).toBe(0);
  });

  it('applies the -0.06 slot offset on 3-pin adapter output ports', () => {
    const port3p: AdapterPortDefinition = {
      id: 'ac-3p',
      type: 'ac',
      localOffset: { x: 0, y: 0.68, z: 0 },
      baseRotation: 0,
      supports3Pin: true,
    };
    expect(
      getAdapterPortSeatedAnchor(port3p, { x: 0, y: 0, z: 0 }, ORIENTATION_IDENTITY, 'ac-2pin')
    ).toEqual({ x: 0, y: 0.68, z: -0.06 });
    expect(
      getAdapterPortSeatedAnchor(port3p, { x: 0, y: 0, z: 0 }, ORIENTATION_IDENTITY, 'ac-3pin')
    ).toEqual({ x: 0, y: 0.68, z: 0 });
  });

  it('treats face-touching boxes within COLLISION_EPSILON as non-overlapping', () => {
    const a = { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    const touching = { minX: 1 - COLLISION_EPSILON * 0.5, maxX: 2, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    const overlapping = { minX: 0.9, maxX: 2, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    expect(boxesIntersect(a, touching)).toBe(false);
    expect(boxesIntersect(a, overlapping)).toBe(true);
  });

  it('grants rounded-corner XZ relief only in boxListsIntersect for barely clipped diagonal corners', () => {
    const a = { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    // Overlap in XZ corner is 0.05 x 0.05 (well inside the 0.09 rounded corner radius)
    const cornerTouch = { minX: 0.95, maxX: 1.95, minY: 0, maxY: 1, minZ: 0.95, maxZ: 1.95 };
    expect(boxesIntersect(a, cornerTouch)).toBe(true);
    expect(boxListsIntersect([a], [cornerTouch])).toBe(false);
  });

  it('builds strip chassis and desk surface environment obstacles', () => {
    const obstacles = getStripEnvironmentObstacles({
      centerX: 0,
      centerZ: 0,
      width: 4,
      height: 0.8,
      depth: 1.5,
      deskY: -0.8,
      sockets: [],
      obstacles: [],
    });
    expect(obstacles.map((o) => o.id)).toEqual([
      '__strip-body__',
      '__strip-cord__',
      '__strip-cord__',
      '__desk-surface__',
    ]);
    expect(obstacles[0].box.maxY).toBe(0);
    expect(obstacles[1].box.maxX).toBeCloseTo(-1.98, 6);
    expect(obstacles[2].box.minX).toBeCloseTo(-3.22, 6);
    expect(obstacles[3].box.maxY).toBe(-0.8);
  });

  it('computes exact resting ground offset for symmetric, asymmetric, and rotated parts', () => {
    const asym = [{ cx: 0, cy: 0.46, cz: 0.14, w: 1.16, h: 0.92, d: 0.86, part: 'body' as const }];
    // At 0°: minZ = 0.14 - 0.43 = -0.29 -> offset = +0.29 (flush on desk!)
    expect(getRestingGroundOffset(asym, ORIENTATION_IDENTITY)).toBeCloseTo(0.29, 6);
    // At 180°: minZ flips to -0.14 - 0.43 = -0.57 -> offset = +0.57 (never sinks into desk!)
    expect(getRestingGroundOffset(asym, orientationFromYStep(2))).toBeCloseTo(0.57, 6);

    // Extension cord: head far out at +Z should NOT make the resting cord float high above the desk
    const extBoxes = [
      { cx: 0, cy: 0.3, cz: 0, w: 0.44, h: 0.6, d: 0.4, part: 'body' as const },
      { cx: 0, cy: 1.06, cz: 1.12, w: 0.44, h: 0.4, d: 0.6, part: 'body' as const },
    ];
    expect(getRestingGroundOffset(extBoxes, ORIENTATION_IDENTITY)).toBeCloseTo(0.2, 6);

    // Blank-side resting (downAxis = 'x', rotateZ(+90°)): uses exact -minX instead of hardcoded 0.39
    const customTap = [{ cx: 0, cy: 0.36, cz: 0, w: 0.9, h: 0.72, d: 0.78, part: 'body' as const }];
    expect(getRestingGroundOffset(customTap, ORIENTATION_IDENTITY, 'x')).toBeCloseTo(0.45, 6);
  });

  it('ignores empty air outside rounded edges symmetrically on XZ, XY, and YZ planes', () => {
    const base = { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
    // YZ corner graze: oy = 0.04, oz = 0.03 -> outside rounded edges (2r = 0.18)
    const yzGraze = { minX: 0, maxX: 1, minY: 0.96, maxY: 1.96, minZ: 0.97, maxZ: 1.97 };
    expect(boxListsIntersect([base], [yzGraze])).toBe(false);

    // XY corner graze: ox = 0.04, oy = 0.03 -> outside rounded edges
    const xyGraze = { minX: 0.96, maxX: 1.96, minY: 0.97, maxY: 1.97, minZ: 0, maxZ: 1 };
    expect(boxListsIntersect([base], [xyGraze])).toBe(false);

    // Deeper YZ overlap: oy = 0.08, oz = 0.08 -> real solid collision
    const yzSolid = { minX: 0, maxX: 1, minY: 0.92, maxY: 1.92, minZ: 0.92, maxZ: 1.92 };
    expect(boxListsIntersect([base], [yzSolid])).toBe(true);
  });

  it('expands resting X span for adapters with pre-attached side-port devices', () => {
    const baseAd = {
      id: 'ad-side',
      name: 'Side Charger',
      color: '#111111',
      accentColor: '#333333',
      pinType: 'ac-2pin' as const,
      homePosition: { x: 0, y: 0, z: 0 },
      boxes: [{ cx: 0, cy: 0.36, cz: 0, w: 0.62, h: 0.72, d: 0.68, part: 'body' as const }],
      ports: [
        {
          id: 'usb-1',
          type: 'usb-a' as const,
          localOffset: { x: 0.31, y: 0.36, z: 0 },
          normal: { x: 1, y: 0, z: 0 },
          initialDeviceId: 'dev-1',
        },
      ],
    };
    const dev = {
      id: 'dev-1',
      name: 'USB Cable',
      shortName: 'USB',
      color: '#ffffff',
      accentColor: '#cccccc',
      defaultMode: 'usb-a' as const,
      homePosition: { x: 0, y: 0, z: 0 },
      variants: {
        'usb-a': {
          mode: 'usb-a' as const,
          pinType: 'usb-a' as const,
          label: 'USB-A',
          allowedRotations: [0, 2] as (0 | 1 | 2 | 3)[],
          boxes: [{ cx: 0, cy: 0.3, cz: 0, w: 0.3, h: 0.6, d: 0.2, part: 'body' as const }],
          cableExit: { x: 0, y: 0.6, z: 0, dirX: 0, dirY: 1, dirZ: 0 },
        },
      },
    };
    expect(getAdapterRestingDownAxis(baseAd.ports)).toBe('z');
    const bare = getRestingXSpan(baseAd.boxes, ORIENTATION_IDENTITY, 'z');
    const composite = getCompositeAdapterRestingXSpan(
      baseAd,
      ORIENTATION_IDENTITY,
      new Map([[dev.id, dev]])
    );
    expect(composite.maxX).toBeGreaterThan(bare.maxX + 0.5);

    // Rotated 180° flips the protruding side port to -X (verifies no double-rotation!)
    const flipped = getCompositeAdapterRestingXSpan(
      baseAd,
      orientationFromYStep(2),
      new Map([[dev.id, dev]])
    );
    expect(flipped.minX).toBeCloseTo(-composite.maxX, 5);
    expect(flipped.maxX).toBeCloseTo(-composite.minX, 5);
  });

  it('includes collidable bent cables in getRestingGroundOffset so rotated L-plugs stay above the desk', () => {
    const lUsbBoxes = [
      { cx: 0, cy: 0.36, cz: 0, w: 0.22, h: 0.72, d: 0.38, part: 'body' as const },
      { cx: 0, cy: 0.88, cz: 0, w: 0.12, h: 0.32, d: 0.12, part: 'cable' as const, collidable: true },
      { cx: 0, cy: 1.04, cz: 0.34, w: 0.12, h: 0.12, d: 0.68, part: 'cable' as const, collidable: true },
    ];
    // At rotation 0 (+Z points up when resting sideways), the body face defines the floor offset.
    const upright = getRestingGroundOffset(lUsbBoxes, ORIENTATION_IDENTITY);
    expect(upright).toBeCloseTo(0.19, 5);
    // At rotation 2 (180° around Y), the bent cable points toward -Z (down into the desk),
    // so getRestingGroundOffset must lift the plug by the cable's full extent (0.68).
    const inverted = getRestingGroundOffset(lUsbBoxes, orientationFromYStep(2));
    expect(inverted).toBeCloseTo(0.68, 5);
  });
});
