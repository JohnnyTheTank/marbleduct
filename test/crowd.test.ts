import { beforeAll, describe, expect, it } from 'vitest';
import { Crowd } from '../src/core/crowd.ts';
import { loadPhysics, SIM_DT } from '../src/core/sim.ts';

beforeAll(loadPhysics);

/** Feeds marbles into an empty world and returns the seconds at which they fell. */
function feed(crowd: Crowd, seconds: number, at: Record<number, () => void> = {}): number[] {
  const fell: number[] = [];
  crowd.polite = false;
  for (let step = 0, seen = -1; step * SIM_DT < seconds; step += 5) {
    at[step]?.();
    crowd.advance(5);
    const newest = Math.max(-1, ...crowd.marbles.map((m) => m.id));
    if (newest > seen) fell.push(step * SIM_DT);
    seen = Math.max(seen, newest);
  }
  return fell;
}

describe('the rain', () => {
  const floor = {
    positions: new Float32Array([-500, -500, 0, 500, -500, 0, 0, 900, 0]),
    indices: new Uint32Array([0, 1, 2]),
  };
  const place = { x: 0, y: 0, z: 100, r: 20, h: 0, hopper: { x: 0, y: 0, r: 20 } };
  const rain = () => {
    const crowd = new Crowd(floor, { marble: 16, start: place, finish: place, forks: [] });
    crowd.waiting = 60;
    crowd.every = 0.6;
    return crowd;
  };

  it('does not begin before somebody asks for it', () => {
    const crowd = rain();
    crowd.waiting = 0;
    expect(feed(crowd, 3)).toEqual([]);
    crowd.waiting = 2;
    expect(feed(crowd, 3)).toHaveLength(2);
  });

  it('lets the marbles fall one by one', () => {
    const fell = feed(rain(), 6);
    const gaps = fell.slice(1).map((t, i) => t - fell[i]);
    expect(Math.min(...gaps)).toBeGreaterThan(0.58);
    expect(Math.max(...gaps)).toBeLessThan(0.65);
  });

  it('keeps its pace when somebody drops one more', () => {
    const crowd = rain();
    const second = Math.round(3 / SIM_DT / 5) * 5;
    const fell = feed(crowd, 6, { [second]: () => crowd.urgent++ });
    expect(fell.length).toBeLessThanOrEqual(feed(rain(), 6).length + 1);
    expect(fell.some((t) => t >= 3 && t < 3.15)).toBe(true);
  });
});
