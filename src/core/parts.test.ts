import { describe, expect, it } from 'vitest';
import {
  createComboUsbCharger,
  createLargeWallWart,
  createPlain2PinPlug,
  createRotatedTopTripleTap,
  createShortBentExtension,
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
