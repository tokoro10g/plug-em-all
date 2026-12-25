import { describe, expect, it } from 'vitest';
import {
  ARCHETYPE_LABELS,
  formatDateKey,
  generateDailyStage,
  generateRandomStageFast,
  shiftDateKey,
} from './dailyGenerator';
import { localBoxToWorldBox3D, orientationFromYStep } from './orientation';
import { FAST_RANDOM_ARCHETYPES } from './randomLink';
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
      expect(ARCHETYPE_LABELS[res.archetype]).toBeDefined();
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
          blankSideRest?: boolean;
        }[]
      ) => {
        const spans = items
          .map((it) => {
            const src = it.blankSideRest ? it.boxes : it.boxes.filter((b) => b.part === 'body');
            const ori = orientationFromYStep(it.rot);
            const wbs = src.map((b) => localBoxToWorldBox3D(b, { x: it.x, y: 0, z: 0 }, ori));
            return {
              minX: Math.min(...wbs.map((w) => (it.blankSideRest ? it.x - w.maxY : w.minX))),
              maxX: Math.max(...wbs.map((w) => (it.blankSideRest ? it.x - w.minY : w.maxX))),
            };
          })
          .sort((a, b) => a.minX - b.minX);
        for (let i = 1; i < spans.length; i++) {
          expect(spans[i].minX).toBeGreaterThan(spans[i - 1].maxX);
        }
      };

      checkNoOverlap(
        res.stage.adapters.map((a) => {
          const hasZ = a.ports.some((p) => Math.abs(p.normal?.z ?? 0) > 0.5);
          const hasX = a.ports.some((p) => Math.abs(p.normal?.x ?? 0) > 0.5);
          return {
            boxes: a.boxes,
            x: a.homePosition.x,
            rot: a.initialRotation ?? 0,
            blankSideRest: hasZ && !hasX,
          };
        })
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
});
