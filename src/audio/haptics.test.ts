import { describe, expect, it, vi } from 'vitest';
import {
  CLEAR_HAPTIC_PATTERN,
  Haptics,
  POWER_UP_SNAP_HAPTIC_MS,
  SNAP_HAPTIC_MS,
} from './haptics';

describe('Haptics', () => {
  it('vibrates with a short pulse on plain snap and stronger pulse on power-up snap', () => {
    const vibrate = vi.fn(() => true);
    const haptics = new Haptics({ vibrate, triggerIosFallback: null });

    haptics.playSnap();
    expect(vibrate).toHaveBeenLastCalledWith(SNAP_HAPTIC_MS);

    haptics.playSnap(2);
    expect(vibrate).toHaveBeenLastCalledWith(POWER_UP_SNAP_HAPTIC_MS);
  });

  it('vibrates with the celebratory pattern on stage clear', () => {
    const vibrate = vi.fn(() => true);
    const haptics = new Haptics({ vibrate, triggerIosFallback: null });

    haptics.playClear();
    expect(vibrate).toHaveBeenCalledWith([...CLEAR_HAPTIC_PATTERN]);
  });

  it('falls back to iOS switch haptic when navigator.vibrate is unavailable', () => {
    const iosFallback = vi.fn();
    const haptics = new Haptics({ vibrate: null, triggerIosFallback: iosFallback });

    haptics.playSnap();
    haptics.playClear();
    expect(iosFallback).toHaveBeenCalledTimes(2);
  });

  it('does nothing when disabled', () => {
    const vibrate = vi.fn(() => true);
    const iosFallback = vi.fn();
    const haptics = new Haptics({ vibrate, triggerIosFallback: iosFallback, enabled: false });

    haptics.playSnap();
    haptics.playClear();
    expect(vibrate).not.toHaveBeenCalled();
    expect(iosFallback).not.toHaveBeenCalled();

    haptics.setEnabled(true);
    expect(haptics.isEnabled()).toBe(true);
    haptics.playSnap();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('swallows errors thrown by browser vibration APIs', () => {
    const vibrate = vi.fn(() => {
      throw new Error('Blocked');
    });
    const haptics = new Haptics({ vibrate, triggerIosFallback: null });

    expect(() => haptics.playSnap()).not.toThrow();
    expect(() => haptics.playClear()).not.toThrow();
  });
});
