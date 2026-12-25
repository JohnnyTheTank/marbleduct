import { describe, expect, it } from 'vitest';
import { Pace } from '../src/web/pace.ts';

/** Plays frames against a device; `frame` tells how long one takes at a resolution. */
function play(
  pace: Pace,
  ratio: number,
  frames: number,
  frame: (ratio: number, i: number) => number,
  gpu: (ratio: number) => number = () => -1,
): { ratio: number; seen: number[] } {
  const seen = [ratio];
  for (let i = 0; i < frames; i++) {
    const next = pace.next(frame(ratio, i), gpu(ratio), ratio, 2);
    if (next !== ratio) seen.push(next);
    ratio = next;
  }
  return { ratio, seen };
}
/** A display with 60 pictures a second that shows a picture when it is done. */
const at60 = (ms: number) => Math.ceil(ms / 16.7) * 16.7;

describe('the resolution', () => {
  it('stays as it is on a device that keeps up', () => {
    expect(play(new Pace(), 2, 5000, () => 16.7).seen).toEqual([2]);
    expect(play(new Pace(), 2, 5000, () => 13.9).seen).toEqual([2]);
    const known = play(
      new Pace(),
      2,
      5000,
      () => 6.9,
      () => 2,
    );
    expect(known.seen).toEqual([2]);
  });

  it('goes down on a steady 30 or 20 pictures a second', () => {
    for (const load of [28, 45]) {
      // The GPU needs time for every pixel.
      const { ratio } = play(new Pace(), 2, 6000, (r) => at60(load * (r / 2) ** 2));
      expect(at60(load * (ratio / 2) ** 2)).toBeCloseTo(16.7);
    }
  });

  it('goes back up when the reason is gone', () => {
    const pace = new Pace();
    const low = play(pace, 2, 1200, (_, i) => (i % 5 ? 16.7 : 50));
    expect(low.ratio).toBeLessThan(1.5);
    expect(play(pace, low.ratio, 8000, () => 16.7).ratio).toBe(2);
  });

  it('returns to full sharpness when fewer pixels are no help', () => {
    const { ratio, seen } = play(new Pace(), 2, 6000, () => 33.4);
    expect(Math.min(...seen)).toBe(0.8);
    expect(ratio).toBe(2);
    expect(seen).toHaveLength(5);
  });

  it('does not swing back and forth at the edge of what is possible', () => {
    const { seen } = play(new Pace(), 2, 60_000, (r) => at60(20 * (r / 2) ** 2));
    expect(seen.length).toBeLessThan(20);
    // The longer it lasts, the calmer it gets.
    expect(seen.at(-1)).toBeGreaterThan(1.5);
  });

  it('listens to the GPU where it can', () => {
    const slow = play(
      new Pace(),
      2,
      4000,
      () => 16.7,
      (r) => 14 * (r / 2) ** 2,
    );
    expect(slow.ratio).toBeLessThan(2);
    expect(14 * (slow.ratio / 2) ** 2).toBeLessThan(16.7 * 0.62);
  });
});
