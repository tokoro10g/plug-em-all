import { describe, expect, it } from 'vitest';
import {
  getAtmosphereForTheme,
  SURFACE_ATMOSPHERES,
  SurfaceTheme,
} from './surfaceAtmosphere';

describe('surfaceAtmosphere', () => {
  const defaultAtm = getAtmosphereForTheme(undefined);

  it('defines valid finite atmosphere values for every registered theme', () => {
    const themes = Object.keys(SURFACE_ATMOSPHERES) as SurfaceTheme[];
    expect(themes.length).toBeGreaterThanOrEqual(9);

    for (const theme of themes) {
      const atm = SURFACE_ATMOSPHERES[theme];
      for (const color of [atm.bg, atm.hemiSky, atm.hemiGround, atm.keyColor, atm.rimColor]) {
        expect(Number.isInteger(color)).toBe(true);
        expect(color).toBeGreaterThanOrEqual(0);
        expect(color).toBeLessThanOrEqual(0xffffff);
      }
      expect(atm.hemiInt).toBeGreaterThan(0);
      expect(atm.keyInt).toBeGreaterThan(0);
      expect(atm.rimInt).toBeGreaterThan(0);
      expect(atm.exposure).toBeGreaterThan(0);
    }
  });

  it('falls back to cool daylight atmosphere when theme is omitted, unknown, or default', () => {
    expect(getAtmosphereForTheme(undefined)).toEqual(defaultAtm);
    expect(getAtmosphereForTheme(null)).toEqual(defaultAtm);
    expect(getAtmosphereForTheme('desk-wood')).toEqual(defaultAtm);
    expect(getAtmosphereForTheme('desk-sage')).toEqual(defaultAtm);
    expect(getAtmosphereForTheme('unknown-surface')).toEqual(defaultAtm);
  });

  it('returns distinct custom atmospheres for special surface themes', () => {
    const customThemes: SurfaceTheme[] = [
      'desk-walnut',
      'desk-charcoal',
      'desk-linen',
      'floor-grass',
    ];
    for (const theme of customThemes) {
      const atm = getAtmosphereForTheme(theme);
      expect(atm).toEqual(SURFACE_ATMOSPHERES[theme]);
      expect(atm).not.toEqual(defaultAtm);
    }
  });
});
