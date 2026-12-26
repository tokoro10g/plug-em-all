import { describe, expect, it } from 'vitest';
import {
  GENERATOR_PROFILES,
  getGeneratorProfile,
  isGeneratorVersion,
  LATEST_GENERATOR_VERSION,
} from './generatorProfiles';

describe('generatorProfiles', () => {
  it('recognizes registered generator versions and rejects unknown ones', () => {
    expect(isGeneratorVersion('v1')).toBe(true);
    expect(isGeneratorVersion('v2')).toBe(true);
    expect(isGeneratorVersion('v3')).toBe(true);
    expect(isGeneratorVersion('v0')).toBe(false);
    expect(isGeneratorVersion('v99')).toBe(false);
    expect(isGeneratorVersion('toString')).toBe(false);
  });

  it('keeps historical v1/v2 RNG prefixes frozen and unique', () => {
    expect(getGeneratorProfile('v1').rngPrefix).toBe('plug-em-all-v3');
    expect(getGeneratorProfile('v1').useFastPath).toBe(false);
    expect(getGeneratorProfile('v2').rngPrefix).toBe('plug-em-all-fast-v2');
    expect(getGeneratorProfile('v2').useFastPath).toBe(true);
    expect(getGeneratorProfile('v2').fallbackRngPrefix).toBe('plug-em-all-v3');
    expect(getGeneratorProfile('v3').rngPrefix).toBe('plug-em-all-v3-parts');
    expect(getGeneratorProfile('v3').useFastPath).toBe(true);
    expect(getGeneratorProfile('v3').features.include3PinExtension).toBe(true);
    expect(getGeneratorProfile('v3').features.includeSingleUsbCharger).toBe(true);
    expect(getGeneratorProfile('v3').features.includeSideExitPlug).toBe(true);
    expect(getGeneratorProfile('v3').features.includeLShapedPlug).toBe(true);
    expect(getGeneratorProfile('v3').features.includeLShapedUsb).toBe(true);
    expect(LATEST_GENERATOR_VERSION).toBe('v3');

    const prefixes = Object.values(GENERATOR_PROFILES).map((p) => p.rngPrefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
    expect(isGeneratorVersion(LATEST_GENERATOR_VERSION)).toBe(true);
  });

  it('deep-freezes the registry and every profile entry at runtime', () => {
    expect(Object.isFrozen(GENERATOR_PROFILES)).toBe(true);
    for (const profile of Object.values(GENERATOR_PROFILES)) {
      expect(Object.isFrozen(profile)).toBe(true);
      expect(Object.isFrozen(profile.features)).toBe(true);
      expect(() => {
        (profile as { rngPrefix: string }).rngPrefix = 'tampered';
      }).toThrow(TypeError);
      expect(() => {
        (profile.features as { includeLShapedPlug: boolean }).includeLShapedPlug = false;
      }).toThrow(TypeError);
    }
    expect(getGeneratorProfile('v1').rngPrefix).toBe('plug-em-all-v3');
    expect(getGeneratorProfile('v2').rngPrefix).toBe('plug-em-all-fast-v2');
  });
});
