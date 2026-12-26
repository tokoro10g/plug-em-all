/**
 * Versioned generator profile registry.
 *
 * Keeps historical random-link & daily generator behavior frozen by design:
 * - Never mutate an existing version's `rngPrefix` or feature flags.
 * - Add a new version key (e.g. `'v3'`) when introducing new part pools or layout rules,
 *   then bump `LATEST_GENERATOR_VERSION` so old shared links still reproduce the exact board.
 */

export type GeneratorVersion = 'v1' | 'v2' | 'v3';

export type GeneratorPartPool = 'classic' | 'expanded';

export interface GeneratorProfile {
  /** Deterministic PRNG namespace prefix for this version. */
  readonly rngPrefix: string;
  /** Whether to stop solver search after the first valid solution for fast browser generation. */
  readonly useFastPath: boolean;
  /** Optional legacy fallback PRNG prefix when a fast-path search exhausts its retries. */
  readonly fallbackRngPrefix?: string;
  /** Part catalog pool used when building candidate boards ('classic' keeps v1/v2 frozen). */
  readonly partPool?: GeneratorPartPool;
}

export const GENERATOR_PROFILES: Readonly<Record<GeneratorVersion, GeneratorProfile>> =
  Object.freeze({
    v1: Object.freeze({
      rngPrefix: 'plug-em-all-v3',
      useFastPath: false,
    }),
    v2: Object.freeze({
      rngPrefix: 'plug-em-all-fast-v2',
      useFastPath: true,
      fallbackRngPrefix: 'plug-em-all-v3',
    }),
    v3: Object.freeze({
      rngPrefix: 'plug-em-all-v3-parts',
      useFastPath: true,
      fallbackRngPrefix: 'plug-em-all-v3',
      partPool: 'expanded',
    }),
  });

export const LATEST_GENERATOR_VERSION: GeneratorVersion = 'v3';

export function isGeneratorVersion(value: string): value is GeneratorVersion {
  return Object.prototype.hasOwnProperty.call(GENERATOR_PROFILES, value);
}

export function getGeneratorProfile(version: GeneratorVersion): GeneratorProfile {
  return GENERATOR_PROFILES[version];
}
