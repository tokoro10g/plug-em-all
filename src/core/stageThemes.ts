import { createRng } from './seededRandom';
import type { StageDefinition } from './types';

// Weighted so the crisp classic cool themes appear most often, while dark/warm moods are rarer treats
export const SURFACE_THEMES = [
  'desk-light',
  'desk-light',
  'desk-wood',
  'desk-wood',
  'desk-slate',
  'desk-slate',
  'floor-tile',
  'warehouse',
  'desk-sage',
  'desk-linen',
  'desk-walnut',
  'desk-charcoal',
  'floor-grass',
] as const;

export const STRIP_PALETTES = [
  { body: '#e2e8f0', seam: '#94a3b8', plate: '#f8fafc', cord: '#334155' },
  { body: '#1f2937', seam: '#111827', plate: '#e5e7eb', cord: '#111827' },
  { body: '#d6d3d1', seam: '#78716c', plate: '#fafaf9', cord: '#44403c' },
  { body: '#334155', seam: '#0f172a', plate: '#f1f5f9', cord: '#1e293b' },
  { body: '#f5f5f4', seam: '#a8a29e', plate: '#e7e5e4', cord: '#292524' },
  // Real-world white/beige strips with dark charcoal sockets
  { body: '#f8fafc', seam: '#cbd5e1', plate: '#27272a', cord: '#27272a' },
  { body: '#e7e0d2', seam: '#a89f8d', plate: '#27272a', cord: '#44403c' },
  { body: '#f5f5f4', seam: '#a8a29e', plate: '#1f2937', cord: '#1f2937' },
] as const;

export const BRICK_COLORS_LARGE = ['#1e293b', '#27272a', '#1f2937'] as const;
export const BRICK_COLORS_SMALL = ['#9ca3af', '#94a3b8', '#a8a29e'] as const;
export const BRICK_COLORS_THIRD = ['#b45309', '#64748b', '#57534e'] as const;
export const CHARGER_COLORS = ['#334155', '#0f172a', '#475569', '#52525b', '#e2e8f0'] as const;

/**
 * Apply cosmetic USB cable finishes (orange / dull-silver braided) using an independent PRNG
 * so existing v1/v2 shared-link RNG sequences and collision box dimensions remain unchanged.
 */
export function applyCosmeticUsbFinishes(seedKey: string, stage: StageDefinition): void {
  const finishRng = createRng(`plug-em-all-usb-finish:${seedKey}`);
  for (const dev of stage.devices) {
    if (dev.defaultMode !== 'usb-a' && dev.defaultMode !== 'usb-c') continue;
    const roll = finishRng();
    let nextCableColor: string | null = null;
    if (roll < 0.1) {
      dev.color = '#d95b1e';
      dev.accentColor = '#fb923c';
      dev.cableColor = '#c2410c';
      dev.cableStyle = 'smooth';
      nextCableColor = '#c2410c';
    } else if (roll < 0.34) {
      dev.color = '#7d8590';
      dev.accentColor = '#cbd5e1';
      dev.cableColor = '#949ca6';
      dev.cableStyle = 'braided';
      nextCableColor = '#949ca6';
    }
    if (nextCableColor) {
      const variant = dev.variants[dev.defaultMode];
      if (variant) {
        for (const box of variant.boxes) {
          if (box.part === 'cable') {
            box.color = nextCableColor;
          }
        }
      }
    }
  }
}
