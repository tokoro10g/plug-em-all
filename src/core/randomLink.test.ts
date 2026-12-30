import { describe, expect, it } from 'vitest';
import { encodeDailyHash, parseDailyHash } from './dailyClient';
import {
  encodeRandomHash,
  FAST_RANDOM_ARCHETYPES,
  generateRandomSeed,
  parseRandomHash,
  parseRandomStageId,
} from './randomLink';

describe('randomLink share hash codec', () => {
  it('round-trips every fast random archetype cleanly', () => {
    for (const arch of FAST_RANDOM_ARCHETYPES) {
      const seed = generateRandomSeed(() => 0.42);
      const hash = encodeRandomHash(arch, seed);
      const parsed = parseRandomHash(hash);
      expect(parsed).not.toBeNull();
      expect(parsed?.version).toBe('v3');
      expect(parsed?.archetype).toBe(arch);
      expect(parsed?.seed).toBe(seed);
    }
  });

  it('rejects malformed or unknown archetype hashes safely', () => {
    expect(parseRandomHash('')).toBeNull();
    expect(parseRandomHash('#r=v9-cube-abc123')).toBeNull();
    expect(parseRandomHash('#r=v2-cube-abc123')?.version).toBe('v2');
    expect(parseRandomHash('#r=v1-cube-abc123')?.version).toBe('v1');
    expect(parseRandomHash('#r=v1-nope-abc123')).toBeNull();
    expect(parseRandomHash('#r=v1-cube-ab')).toBeNull();
    expect(parseRandomHash('#foo=bar')).toBeNull();
  });

  it('recovers versioned saved stage IDs without guessing legacy v1 archetypes', () => {
    expect(parseRandomStageId('random-v2-dual-side-wing-abc123')).toEqual({
      version: 'v2', archetype: 'dual-side-wing', code: 'wing', seed: 'abc123',
    });
    expect(parseRandomStageId('random-v3-twin-tower-3-abc123')?.archetype).toBe('twin-tower-3');
    expect(parseRandomStageId('random-abc123')).toBeNull();
    expect(parseRandomStageId('random-v2-unknown-abc123')).toBeNull();
  });
});

describe('daily share hash codec', () => {
  it('round-trips valid YYYY-MM-DD dates', () => {
    const hash = encodeDailyHash('2026-12-25');
    expect(hash).toBe('#d=2026-12-25');
    expect(parseDailyHash(hash)).toBe('2026-12-25');
    expect(parseDailyHash('d=2026-01-05')).toBe('2026-01-05');
  });

  it('rejects invalid or malformed daily hashes', () => {
    expect(parseDailyHash('')).toBeNull();
    expect(parseDailyHash('#d=2026-13-01')).toBeNull();
    expect(parseDailyHash('#d=2026-02-30')).toBeNull();
    expect(parseDailyHash('#d=26-12-25')).toBeNull();
    expect(parseDailyHash('#r=v1-cube-abc123')).toBeNull();
  });
});
