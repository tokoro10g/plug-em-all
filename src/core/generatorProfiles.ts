/**
 * Versioned generator profile registry.
 *
 * Keeps historical random-link & daily generator behavior frozen by design:
 * - Never mutate an existing version's `rngPrefix` or feature flags.
 * - Add a new version key (e.g. `'v3'`) when introducing new part pools or layout rules,
 *   then bump `LATEST_GENERATOR_VERSION` so old shared links still reproduce the exact board.
 */

export type GeneratorVersion = 'v1' | 'v2' | 'v3';

/**
 * Declarative, additive feature flags controlling which parts/rules a generator version enables.
 * When adding `v4`, spread the previous version's features (e.g. `{ ...V3_FEATURES, ... }`)
 * so earlier versions stay completely frozen and zero RNG calls change for them.
 */
export interface GeneratorFeatures {
  readonly include3PinExtension: boolean;
  readonly includeSingleUsbCharger: boolean;
  readonly includeSideExitPlug: boolean;
  readonly includeLShapedPlug: boolean;
  readonly includeLShapedUsb: boolean;
}

export const CLASSIC_GENERATOR_FEATURES: GeneratorFeatures = Object.freeze({
  include3PinExtension: false,
  includeSingleUsbCharger: false,
  includeSideExitPlug: false,
  includeLShapedPlug: false,
  includeLShapedUsb: false,
});

const V3_GENERATOR_FEATURES: GeneratorFeatures = Object.freeze({
  ...CLASSIC_GENERATOR_FEATURES,
  include3PinExtension: true,
  includeSingleUsbCharger: true,
  includeSideExitPlug: true,
  includeLShapedPlug: true,
  includeLShapedUsb: true,
});

export interface GeneratorProfile {
  /** Deterministic PRNG namespace prefix for this version. */
  readonly rngPrefix: string;
  /** Whether to stop solver search after the first valid solution for fast browser generation. */
  readonly useFastPath: boolean;
  /** Optional legacy fallback PRNG prefix when a fast-path search exhausts its retries. */
  readonly fallbackRngPrefix?: string;
  /** Deep-frozen feature flags selecting which part pools/behaviors are enabled. */
  readonly features: GeneratorFeatures;
}

export const GENERATOR_PROFILES: Readonly<Record<GeneratorVersion, GeneratorProfile>> =
  Object.freeze({
    v1: Object.freeze({
      rngPrefix: 'plug-em-all-v3',
      useFastPath: false,
      features: CLASSIC_GENERATOR_FEATURES,
    }),
    v2: Object.freeze({
      rngPrefix: 'plug-em-all-fast-v2',
      useFastPath: true,
      fallbackRngPrefix: 'plug-em-all-v3',
      features: CLASSIC_GENERATOR_FEATURES,
    }),
    v3: Object.freeze({
      rngPrefix: 'plug-em-all-v3-parts',
      useFastPath: true,
      fallbackRngPrefix: 'plug-em-all-v3',
      features: V3_GENERATOR_FEATURES,
    }),
  });

export const LATEST_GENERATOR_VERSION: GeneratorVersion = 'v3';

export function isGeneratorVersion(value: string): value is GeneratorVersion {
  return Object.prototype.hasOwnProperty.call(GENERATOR_PROFILES, value);
}

export function getGeneratorProfile(version: GeneratorVersion): GeneratorProfile {
  return GENERATOR_PROFILES[version];
}
