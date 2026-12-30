import type { DailyArchetype } from './dailyClient';
import {
  isGeneratorVersion,
  LATEST_GENERATOR_VERSION,
  type GeneratorVersion,
} from './generatorProfiles';

/** Fast browser-friendly archetypes (excludes mixed-rot-4 which can take 10–30s on some seeds). */
export const FAST_RANDOM_ARCHETYPES: readonly DailyArchetype[] = [
  'cube-compact',
  'dual-side-wing',
  'twin-tower-3',
  'wide-end',
];

const ARCH_TO_CODE: Record<DailyArchetype, string> = {
  'cube-compact': 'cube',
  'dual-side-wing': 'wing',
  'twin-tower-3': 'tower',
  'wide-end': 'wide',
  'mixed-rot-4': 'mix4',
};

const CODE_TO_ARCH: Record<string, DailyArchetype> = {
  cube: 'cube-compact',
  wing: 'dual-side-wing',
  tower: 'twin-tower-3',
  wide: 'wide-end',
  mix4: 'mixed-rot-4',
};

export interface ParsedRandomLink {
  version: GeneratorVersion;
  archetype: DailyArchetype;
  code: string;
  seed: string;
}

/** Generate a short readable 6-char base36 seed (`a-z0-9`). */
export function generateRandomSeed(randomFn: () => number = Math.random): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(randomFn() * chars.length)];
  }
  return out;
}

export function pickRandomArchetype(randomFn: () => number = Math.random): DailyArchetype {
  return FAST_RANDOM_ARCHETYPES[Math.floor(randomFn() * FAST_RANDOM_ARCHETYPES.length)];
}

/** Encode a shareable URL hash like `#r=v2-cube-k9x2m4`. */
export function encodeRandomHash(
  archetype: DailyArchetype,
  seed: string,
  version: GeneratorVersion = LATEST_GENERATOR_VERSION
): string {
  const code = ARCH_TO_CODE[archetype] ?? 'cube';
  return `#r=${version}-${code}-${seed.toLowerCase()}`;
}

/** Parse a shareable `#r=v<N>-<code>-<seed>` hash (returns null if invalid or unsupported). */
export function parseRandomHash(hash: string): ParsedRandomLink | null {
  const clean = hash.replace(/^#/, '');
  const match = /^r=(v\d+)-([a-z0-9]+)-([a-z0-9]{4,12})$/i.exec(clean);
  if (!match) return null;
  const version = match[1].toLowerCase();
  if (!isGeneratorVersion(version)) return null;
  const code = match[2].toLowerCase();
  const archetype = CODE_TO_ARCH[code];
  if (!archetype) return null;
  return {
    version,
    archetype,
    code,
    seed: match[3].toLowerCase(),
  };
}

/** Recover versioned random stage metadata from a saved stage ID. */
export function parseRandomStageId(stageId: string): ParsedRandomLink | null {
  const match = /^random-(v\d+)-(.+)-([a-z0-9]{4,12})$/i.exec(stageId);
  if (!match) return null;
  const version = match[1].toLowerCase();
  if (!isGeneratorVersion(version) || version === 'v1') return null;
  const entry = Object.entries(CODE_TO_ARCH).find(([, archetype]) => archetype === match[2]);
  if (!entry) return null;
  return { version, code: entry[0], archetype: entry[1], seed: match[3].toLowerCase() };
}
