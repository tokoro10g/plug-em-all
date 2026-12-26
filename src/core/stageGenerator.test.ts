import { describe, expect, it, vi } from 'vitest';
import {
  formatDateKey,
  generateDailyStage,
  generateRandomStageFast,
  generateStageForVersion,
  shiftDateKey,
} from './stageGenerator';
import { getAdapterRestingDownAxis, getRestingXSpan } from './collision';
import { CLASSIC_GENERATOR_FEATURES, getGeneratorProfile } from './generatorProfiles';
import { orientationFromYStep } from './orientation';
import { FAST_RANDOM_ARCHETYPES } from './randomLink';
import * as solver from './solver';
import { analyzeStageSolutions, formatStageAnalysis } from './solver';

describe('daily challenge generator', () => {
  it('formats and shifts date keys accurately across month and year boundaries', () => {
    expect(formatDateKey(new Date(2026, 11, 25))).toBe('2026-12-25');
    expect(shiftDateKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDateKey('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDateKey('2024-02-28', 1)).toBe('2024-02-29');
  });

  it('is deterministic and cached for identical date keys', () => {
    const a = generateDailyStage('2026-12-01');
    const b = generateDailyStage('2026-12-01');
    expect(a.archetype).toBe(b.archetype);
    expect(a.validCount).toBe(b.validCount);
    expect(a.patterns).toBe(b.patterns);
    expect(a.stage.id).toBe('daily-2026-12-01');
    expect(a).toBe(b);
  });

  it('generates solvable Daily-exclusive stages with valid metadata across sample dates', () => {
    const sampleDates = ['2026-12-01', '2026-12-02', '2026-12-04'];
    for (const dk of sampleDates) {
      const res = generateDailyStage(dk);
      expect(res.validCount).toBeGreaterThan(0);
      expect(res.patterns).toBeGreaterThan(0);
      expect(res.stage.number).toBe(0);
      expect(res.stage.strip.sockets.length).toBeGreaterThan(0);
      expect(res.stage.devices.length).toBeGreaterThan(0);

      // Differently-sized large wall warts must use distinct finishes/colors
      const warts = res.stage.devices.filter((d) => d.id.startsWith('lap-'));
      if (warts.length >= 2) {
        expect(new Set(warts.map((w) => w.color.toLowerCase())).size).toBe(warts.length);
      }

      // Verify zero horizontal overlap between resting adapters and between resting devices
      const checkNoOverlap = (
        items: {
          boxes: { cx: number; cy: number; cz: number; w: number; h: number; d: number; part: 'body' | 'cable' | 'accent' }[];
          x: number;
          rot: 0 | 1 | 2 | 3;
          downAxis?: 'x' | 'z';
        }[]
      ) => {
        const spans = items
          .map((it) => {
            const span = getRestingXSpan(it.boxes, orientationFromYStep(it.rot), it.downAxis ?? 'z');
            return { minX: it.x + span.minX, maxX: it.x + span.maxX };
          })
          .sort((a, b) => a.minX - b.minX);
        for (let i = 1; i < spans.length; i++) {
          expect(spans[i].minX).toBeGreaterThan(spans[i - 1].maxX);
        }
      };

      checkNoOverlap(
        res.stage.adapters.map((a) => ({
          boxes: a.boxes,
          x: a.homePosition.x,
          rot: a.initialRotation ?? 0,
          downAxis: getAdapterRestingDownAxis(a.ports),
        }))
      );
      checkNoOverlap(
        res.stage.devices.map((d) => {
          const v = d.variants[d.defaultMode]!;
          return { boxes: v.boxes, x: d.homePosition.x, rot: v.initialRotation ?? 0 };
        })
      );
    }
  }, 20_000);

  it('generates deterministic, solver-verified v2 random stages across all fast archetypes', () => {
    for (const arch of FAST_RANDOM_ARCHETYPES) {
      const seed = `rand-v2:fixed-${arch}`;
      const first = generateRandomStageFast(seed, arch);
      const second = generateRandomStageFast(seed, arch);
      expect(second).toBe(first);
      expect(first.archetype).toBe(arch);
      expect(first.validCount).toBeGreaterThan(0);

      const check = analyzeStageSolutions(first.stage, {
        maxSolutionsToStore: 0,
        sampleCount: 0,
        collectUniqueSets: false,
        stopAfterSolutions: 1,
      });
      expect(check.validSolutionCount).toBeGreaterThan(0);
      expect(Object.keys(check.solutionsByRoute).length).toBeGreaterThan(0);
      expect(formatStageAnalysis(check)).not.toContain('解法なし');
    }
  });

  it('dispatches v1 and v2 through generateStageForVersion and preserves v2 legacy fallback prefix', () => {
    const v1 = generateStageForVersion('v1', '2026-12-01');
    expect(v1).toBe(generateDailyStage('2026-12-01'));
    expect(v1.patterns).toBeGreaterThan(0);

    const v2 = generateStageForVersion('v2', 'rand-v2:fixed-cube-compact', 'cube-compact');
    expect(v2).toBe(generateRandomStageFast('rand-v2:fixed-cube-compact', 'cube-compact'));
    expect(v2.patterns).toBe(0);

    const fallbackSeed = 'rand-v2:fallback-prefix-check';
    const fallbackPrefix = getGeneratorProfile('v2').fallbackRngPrefix;
    expect(fallbackPrefix).toBe('plug-em-all-v3');
    if (!fallbackPrefix) {
      throw new Error('Expected v2 fallbackRngPrefix');
    }
    const expectedFallback = generateDailyStage(
      fallbackSeed,
      'cube-compact',
      fallbackPrefix
    );
    const spy = vi.spyOn(solver, 'analyzeStageSolutions').mockReturnValue({
      validSolutionCount: 0,
      uniqueSocketAssignmentCount: 0,
      solutionRate: 0,
      totalChecked: 0,
      solutionsByRoute: {},
      sampleSolutions: [],
      specialAchievements: {},
      elapsedMs: 0,
    } as unknown as ReturnType<typeof analyzeStageSolutions>);
    try {
      const actualFallback = generateStageForVersion('v2', fallbackSeed, 'cube-compact');
      expect(spy).toHaveBeenCalledTimes(12);
      expect(actualFallback).toBe(expectedFallback);
    } finally {
      spy.mockRestore();
    }
  }, 15_000);

  it('generates solvable v3 stages drawing from the expanded part pool', () => {
    let saw3PinExt = false;
    let sawSingleUsb = false;
    let sawSideExit = false;
    let sawLPlug = false;
    let sawLUsbA = false;
    let sawLUsbC = false;

    for (let i = 0; i < 40; i++) {
      const res = generateStageForVersion('v3', `v3-pool-sample-${i}`);
      expect(res.validCount).toBeGreaterThan(0);
      for (const ad of res.stage.adapters) {
        if (ad.id === 'ext-3p') saw3PinExt = true;
        if (ad.id === 'single-usb') sawSingleUsb = true;
      }
      for (const dev of res.stage.devices) {
        const v = dev.variants[dev.defaultMode];
        if (v?.pinType === 'ac-2pin' && v.cableExit.dirY === 0 && v.boxes.filter((b) => b.part === 'cable').length === 1) {
          sawSideExit = true;
        }
        if (v?.pinType === 'ac-2pin' && v.cableExit.dirY === 0 && v.boxes.filter((b) => b.part === 'cable').length === 2) {
          sawLPlug = true;
        }
        if (v?.pinType === 'usb-a' && v.cableExit.dirY === 0) {
          sawLUsbA = true;
        }
        if (v?.pinType === 'usb-c' && v.cableExit.dirY === 0) {
          sawLUsbC = true;
        }
      }
      if (saw3PinExt && sawSingleUsb && sawSideExit && sawLPlug && sawLUsbA && sawLUsbC) {
        break;
      }
    }

    expect(saw3PinExt).toBe(true);
    expect(sawSingleUsb).toBe(true);
    expect(sawSideExit).toBe(true);
    expect(sawLPlug).toBe(true);
    expect(sawLUsbA).toBe(true);
    expect(sawLUsbC).toBe(true);
  }, 20_000);

  it('isolates daily cache entries by feature flags when rngPrefix is shared', () => {
    const spy = vi.spyOn(solver, 'analyzeStageSolutions').mockReturnValue({
      validSolutionCount: 1,
      uniqueSocketAssignmentCount: 4,
      solutionRate: 0.1,
      totalChecked: 10,
      solutionsByRoute: {},
      sampleSolutions: [],
      specialAchievements: {},
      elapsedMs: 0,
    } as unknown as ReturnType<typeof analyzeStageSolutions>);
    try {
      const prefix = getGeneratorProfile('v1').rngPrefix;
      const classic = generateDailyStage(
        '2026-12-03',
        'mixed-rot-4',
        prefix,
        CLASSIC_GENERATOR_FEATURES
      );
      const v3Features = generateDailyStage(
        '2026-12-03',
        'mixed-rot-4',
        prefix,
        getGeneratorProfile('v3').features
      );
      expect(v3Features).not.toBe(classic);
      expect(spy).toHaveBeenCalledTimes(2);
      expect(
        generateDailyStage('2026-12-03', 'mixed-rot-4', prefix, CLASSIC_GENERATOR_FEATURES)
      ).toBe(classic);
      expect(
        generateDailyStage('2026-12-03', 'mixed-rot-4', prefix, getGeneratorProfile('v3').features)
      ).toBe(v3Features);
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
  });

  it('allows single-usb as primary charger in solvable dual-device layouts', () => {
    const archs = ['cube-compact', 'dual-side-wing', 'twin-tower-3'] as const;
    let sawSingleUsbPrimary = false;
    for (const arch of archs) {
      for (let i = 0; i < 40; i++) {
        const res = generateStageForVersion('v3', `single-usb-${arch}-${i}`, arch);
        expect(res.validCount).toBeGreaterThan(0);
        const usbCharger = res.stage.adapters.find((a) => a.id === 'single-usb');
        const hasOtherUsbPort =
          res.stage.strip.sockets.some((s) => s.type === 'usb-a' || s.type === 'usb-c') ||
          res.stage.adapters.some(
            (a) =>
              a.id !== 'single-usb' && a.ports.some((p) => p.type === 'usb-a' || p.type === 'usb-c')
          );
        if (usbCharger && !hasOtherUsbPort) {
          const usbDevices = res.stage.devices.filter(
            (d) => d.defaultMode === 'usb-a' || d.defaultMode === 'usb-c'
          );
          expect(usbDevices.length).toBe(1);
          expect(usbDevices[0].defaultMode).toBe('usb-a');
          sawSingleUsbPrimary = true;
          break;
        }
      }
      if (sawSingleUsbPrimary) break;
    }
    expect(sawSingleUsbPrimary).toBe(true);
  }, 60_000);
});
