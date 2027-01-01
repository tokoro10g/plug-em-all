import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResultEffects } from './ResultEffects';

function setupEffects() {
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    globalAlpha: 1,
    fillStyle: '',
  };
  const canvas = {
    width: 0,
    height: 0,
    parentElement: { clientWidth: 400, clientHeight: 600 },
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement;
  let nextFrame: FrameRequestCallback | undefined;
  const cancelFrame = vi.fn();
  vi.stubGlobal('window', { devicePixelRatio: 3 });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    nextFrame = callback;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', cancelFrame);
  vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.spyOn(Math, 'random').mockReturnValue(0.5);

  return {
    canvas,
    ctx,
    cancelFrame,
    effects: new ResultEffects(canvas),
    hasFrame: () => nextFrame !== undefined,
    frame(now: number) {
      if (!nextFrame) throw new Error('No animation frame scheduled');
      const callback = nextFrame;
      nextFrame = undefined;
      callback(now);
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ResultEffects', () => {
  it('keeps overlapping result bursts within the rendering budget and stops cleanly', () => {
    const { effects, canvas, ctx, frame, cancelFrame } = setupEffects();
    effects.burst('S', false);
    effects.burst('S', true);

    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(600);
    ctx.fillRect.mockClear();
    frame(1000 / 60);
    expect(ctx.fillRect).not.toHaveBeenCalled();
    frame(1000 / 30);
    expect(ctx.fillRect.mock.calls.length).toBeLessThanOrEqual(160);
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(0);

    for (let i = 3; i <= 60; i++) frame(i * 1000 / 60);
    expect(ctx.clearRect.mock.calls.length).toBeLessThanOrEqual(31);
    expect(ctx.clearRect.mock.calls.length).toBeGreaterThanOrEqual(30);
    effects.stop();
    expect(cancelFrame).toHaveBeenCalled();
    const clearCount = ctx.clearRect.mock.calls.length;
    frame(1100);
    expect(ctx.clearRect).toHaveBeenCalledTimes(clearCount);
  });

  it('retains the higher resolution and frame rate for gameplay sparks', () => {
    const { effects, canvas, ctx, frame } = setupEffects();
    effects.sparkAt(0.5, 0.5, 1);
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(1200);
    expect(ctx.clearRect).toHaveBeenCalledTimes(1);
    frame(1000 / 60);
    expect(ctx.clearRect).toHaveBeenCalledTimes(2);
  });

  it('finishes naturally and can start another burst', () => {
    const { effects, hasFrame, frame } = setupEffects();
    effects.burst('C', false);
    for (let i = 1; i <= 180 && hasFrame(); i++) frame(i * 1000 / 60);
    expect(hasFrame()).toBe(false);
    effects.burst('C', false);
    expect(hasFrame()).toBe(true);
    effects.stop();
  });

  it('stops and clears the canvas if its container becomes hidden mid-burst', () => {
    const { effects, canvas, ctx, hasFrame, frame } = setupEffects();
    effects.burst('S', true);
    expect(hasFrame()).toBe(true);

    (canvas.parentElement as { clientWidth: number; clientHeight: number }).clientWidth = 0;
    (canvas.parentElement as { clientWidth: number; clientHeight: number }).clientHeight = 0;
    frame(1000 / 30);

    expect(hasFrame()).toBe(false);
    expect(ctx.setTransform).toHaveBeenLastCalledWith(1, 0, 0, 1, 0, 0);
    expect(ctx.clearRect).toHaveBeenLastCalledWith(0, 0, canvas.width, canvas.height);
  });
});
