import type { PowerStripDefinition } from '../core/types';

export type SurfaceTheme = NonNullable<PowerStripDefinition['surfaceTheme']>;

export interface SceneAtmosphere {
  bg: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  keyColor: number;
  keyInt: number;
  rimColor: number;
  rimInt: number;
  exposure: number;
}

const DEFAULT_COOL_ATMOSPHERE: SceneAtmosphere = {
  bg: 0xe2eaf4,
  hemiSky: 0xffffff,
  hemiGround: 0xcbd5e1,
  hemiInt: 1.08,
  keyColor: 0xfffbeb,
  keyInt: 1.32,
  rimColor: 0xbae6fd,
  rimInt: 0.45,
  exposure: 1.06,
};

/** Per-surface-theme background, fog, lighting, and exposure presets (pure config, zero DOM/Three deps). */
export const SURFACE_ATMOSPHERES: Record<SurfaceTheme, SceneAtmosphere> = {
  'desk-light': DEFAULT_COOL_ATMOSPHERE,
  'desk-wood': DEFAULT_COOL_ATMOSPHERE,
  'desk-walnut': {
    bg: 0x4d3d31,
    hemiSky: 0xfff4e6,
    hemiGround: 0x7c5a40,
    hemiInt: 1.32,
    keyColor: 0xffe4bd,
    keyInt: 1.72,
    rimColor: 0xfed7aa,
    rimInt: 0.55,
    exposure: 1.2,
  },
  'desk-linen': {
    bg: 0xf5ece2,
    hemiSky: 0xffffff,
    hemiGround: 0xe6d4c0,
    hemiInt: 1.22,
    keyColor: 0xfff0d4,
    keyInt: 1.5,
    rimColor: 0xffe4c4,
    rimInt: 0.42,
    exposure: 1.12,
  },
  'desk-sage': DEFAULT_COOL_ATMOSPHERE,
  'desk-charcoal': {
    bg: 0x333a45,
    hemiSky: 0xf1f5f9,
    hemiGround: 0x2c3440,
    hemiInt: 1.34,
    keyColor: 0xfff0dc,
    keyInt: 1.75,
    rimColor: 0xbae6fd,
    rimInt: 0.6,
    exposure: 1.22,
  },
  'desk-slate': DEFAULT_COOL_ATMOSPHERE,
  'floor-tile': DEFAULT_COOL_ATMOSPHERE,
  'floor-grass': {
    bg: 0xd8ebfc,
    hemiSky: 0xf4faff,
    hemiGround: 0x5c8a47,
    hemiInt: 1.12,
    keyColor: 0xfff8e6,
    keyInt: 1.38,
    rimColor: 0xd9f99d,
    rimInt: 0.36,
    exposure: 1.06,
  },
  warehouse: DEFAULT_COOL_ATMOSPHERE,
};

export function getAtmosphereForTheme(theme?: SurfaceTheme | string | null): SceneAtmosphere {
  if (!theme) return DEFAULT_COOL_ATMOSPHERE;
  return SURFACE_ATMOSPHERES[theme as SurfaceTheme] ?? DEFAULT_COOL_ATMOSPHERE;
}
