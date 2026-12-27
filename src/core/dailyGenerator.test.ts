import { describe, expect, it } from 'vitest';
import { generateThemedDailyStage, getDailyRecipe } from './dailyGenerator';
import { shiftDateKey } from './seededRandom';

describe('themed daily generator', () => {
  it('changes theme every day and visits every theme and family', () => {
    const recipes = Array.from({ length: 40 }, (_, i) => getDailyRecipe(shiftDateKey('2027-01-01', i)));
    for (let i = 1; i < recipes.length; i++) {
      expect(recipes[i].theme).not.toBe(recipes[i - 1].theme);
    }
    expect(new Set(recipes.map((r) => r.theme)).size).toBe(8);
    expect(new Set(recipes.map((r) => r.family)).size).toBe(5);
  });

  it('builds deterministic, solvable boards with unique part ids', () => {
    // grounded, bare-strip and brick-wall days
    for (const dateKey of ['2027-01-03', '2027-01-04', '2027-01-06']) {
      const result = generateThemedDailyStage(dateKey);
      expect(result.validCount).toBeGreaterThan(0);
      expect(generateThemedDailyStage(dateKey).stage).toEqual(result.stage);
      const { adapters, devices, strip } = result.stage;
      const ids = [...adapters, ...devices, ...strip.sockets].map((p) => p.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  }, 30_000);
});
