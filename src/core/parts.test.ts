import { describe, expect, it } from 'vitest';
import {
  create3PinExtension,
  createComboUsbCharger,
  createGrounded3PinPlug,
  createLargeWallWart,
  createLShapedPlug,
  createLShapedUsbACable,
  createLShapedUsbCCable,
  createPlain2PinPlug,
  createRotatedTopTripleTap,
  createShortBentExtension,
  createSideExitPlug,
  createUsbCCable,
  createYSplitterExtension,
} from './parts';
import { STAGES } from './stages';

describe('part catalog & stage invariants', () => {
  it('matches short extension and Y-splitter plug/socket head dimensions with plain 2-pin plug', () => {
    const refPlug = createPlain2PinPlug({ id: 'ref', homePosition: { x: 0, y: 0, z: 0 } });
    const refBody = refPlug.variants.ac!.boxes.find((b) => b.part === 'body')!;

    const ext = createShortBentExtension({ id: 'ext', homePosition: { x: 0, y: 0, z: 0 } });
    const extMale = ext.boxes.find((b) => b.part === 'body' && b.cz === 0)!;
    const extFemale = ext.boxes.find((b) => b.part === 'body' && b.cz > 0.6)!;

    expect(extMale.w).toBe(refBody.w);
    expect(extMale.h).toBe(refBody.h);
    expect(extMale.d).toBe(refBody.d);
    expect(extFemale.w).toBe(refBody.w);
    expect(extFemale.h).toBe(refBody.d);
    expect(extFemale.d).toBe(refBody.h);
    expect(ext.ports[0].normal).toEqual({ x: 0, y: 0, z: 1 });
    expect(ext.ports[0].supports3Pin).toBe(false);

    const ySplit = createYSplitterExtension({ id: 'y', homePosition: { x: 0, y: 0, z: 0 } });
    const yMale = ySplit.boxes.find((b) => b.part === 'body' && b.cz === 0)!;
    const yHeads = ySplit.boxes.filter((b) => b.part === 'body' && b.cz > 0.8);
    expect(yMale.w).toBe(refBody.w);
    expect(yMale.h).toBe(refBody.h);
    expect(yMale.d).toBe(refBody.d);
    expect(yHeads).toHaveLength(2);
    for (const h of yHeads) {
      expect(h.w).toBe(refBody.w);
      expect(h.h).toBe(refBody.d);
      expect(h.d).toBe(refBody.h);
    }
    expect(ySplit.ports).toHaveLength(2);
  });

  it('connects Y-splitter arm collision boxes at generated reach and spread extremes', () => {
    const boxesOverlap3D = (
      a: { cx: number; cy: number; cz: number; w: number; h: number; d: number },
      b: { cx: number; cy: number; cz: number; w: number; h: number; d: number },
    ) =>
      Math.abs(a.cx - b.cx) <= (a.w + b.w) / 2 + 1e-6 &&
      Math.abs(a.cy - b.cy) <= (a.h + b.h) / 2 + 1e-6 &&
      Math.abs(a.cz - b.cz) <= (a.d + b.d) / 2 + 1e-6;

    const cases = [
      { reach: undefined, spread: undefined },
      { reach: 1.18, spread: 0.52 },
      { reach: 1.18, spread: 0.64 },
      { reach: 1.42, spread: 0.52 },
      { reach: 1.42, spread: 0.64 },
    ];

    for (const { reach, spread } of cases) {
      const ySplit = createYSplitterExtension({
        id: 'y-ext',
        homePosition: { x: 0, y: 0, z: 0 },
        reach,
        spread,
      });
      const expectedReach = reach ?? 1.38;
      const expectedSpread = spread ?? 0.56;
      const hub = ySplit.boxes.find(
        (b) => b.part === 'body' && Math.abs(b.cz - expectedReach * 0.4) < 1e-6,
      )!;
      expect(hub).toBeDefined();

      for (const sign of [-1, 1] as const) {
        const armBoxes = ySplit.boxes.filter(
          (b) => b.part === 'cable' && (sign < 0 ? b.cx < 0 : b.cx > 0),
        );
        expect(armBoxes).toHaveLength(3);
        const [horiz, corner, forward] = armBoxes;
        const head = ySplit.boxes.find(
          (b) =>
            b.part === 'body' &&
            Math.abs(b.cz - expectedReach) < 1e-6 &&
            Math.abs(b.cx - sign * expectedSpread) < 1e-6,
        )!;
        expect(head).toBeDefined();

        expect(boxesOverlap3D(hub, horiz)).toBe(true);
        expect(boxesOverlap3D(horiz, corner)).toBe(true);
        expect(boxesOverlap3D(corner, forward)).toBe(true);
        expect(boxesOverlap3D(horiz, forward)).toBe(true);
        expect(boxesOverlap3D(forward, head)).toBe(true);
      }
    }
  });

  it('defines Daily-exclusive USB-C, combo charger, and 90°-rotated top triple tap correctly', () => {
    const usbc = createUsbCCable({ id: 'uc', homePosition: { x: 0, y: 0, z: 0 } });
    expect(usbc.defaultMode).toBe('usb-c');
    expect(usbc.variants['usb-c']?.pinType).toBe('usb-c');
    expect(usbc.variants['usb-c']?.allowedRotations).toEqual([0, 1, 2, 3]);

    const combo = createComboUsbCharger({ id: 'c', homePosition: { x: 0, y: 0, z: 0 } });
    expect(combo.ports.map((p) => p.type)).toEqual(['usb-c', 'usb-a']);

    const rtap = createRotatedTopTripleTap({ id: 'r', homePosition: { x: 0, y: 0, z: 0 } });
    const topPort = rtap.ports.find((p) => p.id === 'ac-top')!;
    expect(topPort.baseRotation).toBe(1);
    expect(rtap.ports).toHaveLength(3);

    const topBrick = createLargeWallWart({
      id: 'tb',
      homePosition: { x: 0, y: 0, z: 0 },
      cableExitSide: 'top',
    });
    expect(topBrick.variants.ac?.cableExit.dirY).toBe(1);
    expect(topBrick.variants.ac?.cableExit.dirZ).toBe(0);

    const crossBrick = createLargeWallWart({
      id: 'cb',
      homePosition: { x: 0, y: 0, z: 0 },
      width: 1.4,
      depth: 0.8,
      crossProngs: true,
    });
    const cbBody = crossBrick.variants.ac!.boxes.find((b) => b.part === 'body')!;
    expect(cbBody.w).toBe(0.8);
    expect(cbBody.d).toBe(1.4);
  });

  it('defines 3-pin extension, horizontal side-exit plug, and socketless L-shaped plug correctly', () => {
    const ref3P = createGrounded3PinPlug({ id: 'ref-3p', homePosition: { x: 0, y: 0, z: 0 } });
    const ref3PBody = ref3P.variants.ac!.boxes.find((b) => b.part === 'body')!;
    const ext3P = create3PinExtension({ id: 'ext-3p', homePosition: { x: 0, y: 0, z: 0 } });
    const ext3PMale = ext3P.boxes.find((b) => b.part === 'body' && b.cz < 0.2)!;
    const ext3PFemale = ext3P.boxes.find((b) => b.part === 'body' && b.cz > 0.8)!;

    expect(ext3P.pinType).toBe('ac-3pin');
    expect(ext3PMale.w).toBe(ref3PBody.w);
    expect(ext3PMale.h).toBe(ref3PBody.h);
    expect(ext3PMale.d).toBe(ref3PBody.d);
    expect(ext3PFemale.w).toBe(ref3PBody.w);
    expect(ext3PFemale.h).toBe(ref3PBody.d);
    expect(ext3PFemale.d).toBe(ref3PBody.h);
    expect(ext3P.ports).toHaveLength(1);
    expect(ext3P.ports[0].supports3Pin).toBe(true);
    expect(ext3P.ports[0].normal).toEqual({ x: 0, y: 0, z: 1 });

    const sidePlug = createSideExitPlug({ id: 'side', homePosition: { x: 0, y: 0, z: 0 } });
    expect(sidePlug.variants.ac?.pinType).toBe('ac-2pin');
    expect(sidePlug.variants.ac?.cableExit.dirY).toBe(0);
    expect(sidePlug.variants.ac?.cableExit.dirZ).toBe(1);
    const sideBody = sidePlug.variants.ac!.boxes.find((b) => b.part === 'body')!;
    expect(sideBody.h).toBeLessThan(0.4);

    const lPlug = createLShapedPlug({ id: 'l-plug', homePosition: { x: 0, y: 0, z: 0 } });
    expect(lPlug.variants.ac?.pinType).toBe('ac-2pin');
    expect(lPlug.variants.ac?.boxes.filter((b) => b.part === 'body')).toHaveLength(1);
    expect(lPlug.variants.ac?.boxes.filter((b) => b.part === 'cable')).toHaveLength(2);
    expect(lPlug.variants.ac?.cableExit.dirY).toBe(0);
    expect(lPlug.variants.ac?.cableExit.dirZ).toBe(1);

    const lUsbA = createLShapedUsbACable({ id: 'l-usba', homePosition: { x: 0, y: 0, z: 0 }, variant: 'silver-braid' });
    expect(lUsbA.defaultMode).toBe('usb-a');
    expect(lUsbA.cableStyle).toBe('braided');
    expect(lUsbA.variants['usb-a']?.boxes.filter((b) => b.part === 'body')).toHaveLength(1);
    expect(lUsbA.variants['usb-a']?.boxes.filter((b) => b.part === 'cable')).toHaveLength(2);
    expect(lUsbA.variants['usb-a']?.cableExit.dirZ).toBe(1);

    const lUsbC = createLShapedUsbCCable({ id: 'l-usbc', homePosition: { x: 0, y: 0, z: 0 }, variant: 'dark' });
    expect(lUsbC.defaultMode).toBe('usb-c');
    expect(lUsbC.variants['usb-c']?.boxes.filter((b) => b.part === 'body')).toHaveLength(1);
    expect(lUsbC.variants['usb-c']?.boxes.filter((b) => b.part === 'cable')).toHaveLength(2);
    expect(lUsbC.variants['usb-c']?.cableExit.dirZ).toBe(1);

    const lowRiseA = createLShapedUsbACable({ id: 'low-a', homePosition: { x: 0, y: 0, z: 0 }, rise: 0.2 });
    const lowRiseABody = lowRiseA.variants['usb-a']!.boxes.find((b) => b.part === 'body')!;
    const lowRiseAVert = lowRiseA.variants['usb-a']!.boxes.filter((b) => b.part === 'cable')[0];
    expect(lowRiseA.variants['usb-a']!.cableExit.y).toBeCloseTo(lowRiseABody.h + 0.16);
    expect(lowRiseAVert.cy + lowRiseAVert.h / 2).toBeCloseTo(lowRiseA.variants['usb-a']!.cableExit.y);

    const lowRiseC = createLShapedUsbCCable({ id: 'low-c', homePosition: { x: 0, y: 0, z: 0 }, rise: 0.2 });
    const lowRiseCBody = lowRiseC.variants['usb-c']!.boxes.find((b) => b.part === 'body')!;
    const lowRiseCVert = lowRiseC.variants['usb-c']!.boxes.filter((b) => b.part === 'cable')[0];
    expect(lowRiseC.variants['usb-c']!.cableExit.y).toBeCloseTo(lowRiseCBody.h + 0.16);
    expect(lowRiseCVert.cy + lowRiseCVert.h / 2).toBeCloseTo(lowRiseC.variants['usb-c']!.cableExit.y);
  });

  it('keeps all main stages internally consistent with unique IDs and distinct wall-wart colors', () => {
    expect(STAGES.map((stage) => stage.number)).toEqual([1, 2, 3, 4, 5]);
    for (const stage of STAGES) {
      const socketIds = new Set(stage.strip.sockets.map((s) => s.id));
      expect(socketIds.size).toBe(stage.strip.sockets.length);

      const devIds = new Set(stage.devices.map((d) => d.id));
      expect(devIds.size).toBe(stage.devices.length);

      const adIds = new Set(stage.adapters.map((a) => a.id));
      expect(adIds.size).toBe(stage.adapters.length);

      // Verify differently-sized large wall warts inside the same stage do not share the exact same color
      const warts = stage.devices.filter((d) => d.id.startsWith('laptop'));
      if (warts.length >= 2) {
        const colors = new Set(warts.map((w) => w.color.toLowerCase()));
        expect(colors.size).toBe(warts.length);
      }
    }
  });
});
