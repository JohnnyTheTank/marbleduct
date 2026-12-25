import { describe, expect, it } from 'vitest';
import { LIMITS, MAKING } from '../src/core/make.ts';
import { STILL } from '../src/core/pose.ts';
import type { Print } from '../src/core/prints.ts';
import { PLAIN, readLook, writeLook } from '../src/web/look.ts';
import { arrange, type BodyInfo, bedsOf, offsets, WHOLE } from '../src/web/views.ts';

const body = (kind: BodyInfo['kind'], x: number, z: number): BodyInfo => ({
  kind,
  zones: [],
  slots: [],
  down: STILL,
  min: [x, 0, 0],
  max: [x + 40, 40, z],
});
const BODIES = [
  body('part', 0, 40),
  body('part', 50, 80),
  body('part', 20, 120),
  body('flipper', 60, 60),
];

describe('views', () => {
  it('lays the beds side by side without touching', () => {
    for (let count = 1; count <= 12; count++)
      for (const wide of [0.5, 1, 2.5]) {
        const beds = bedsOf(count, 256, wide);
        expect(beds).toHaveLength(count);
        beds.forEach(([x, y], i) => {
          for (const [u, v] of beds.slice(i + 1))
            expect(Math.max(Math.abs(x - u), Math.abs(y - v))).toBeGreaterThan(256);
        });
      }
  });

  it('uses the room of the window', () => {
    const rows = (wide: number) => new Set(bedsOf(3, 256, wide).map(([, y]) => y)).size;
    expect(rows(3)).toBe(1);
    expect(rows(0.4)).toBe(3);
    expect(bedsOf(2, 256, 2)[0][0]).toBeLessThan(bedsOf(2, 256, 2)[1][0]);
  });

  it('lifts the parts off each other in the order in which they were put together', () => {
    const lifts = offsets(BODIES).map((v) => v[2]);
    expect(lifts[0]).toBe(0);
    expect(lifts[1]).toBeGreaterThan(lifts[0]);
    expect(lifts[2]).toBeGreaterThan(lifts[1]);
  });

  it('moves nothing while the slider is at its beginning', () => {
    const { poses } = arrange({ kind: 'apart', far: 0, step: 0 }, BODIES, [], 256, []);
    for (const { shift } of poses) for (const v of shift) expect(Math.abs(v)).toBe(0);
  });

  it('puts every part onto the bed of its print', () => {
    const items = (...list: number[]) => list.map((b) => ({ body: b, pose: STILL }));
    const prints = [{ items: items(0, 3) }, { items: items(1, 2) }] as unknown as Print[];
    const { poses, beds } = arrange({ ...WHOLE, kind: 'beds' }, BODIES, prints, 180, [], 2);
    expect(beds).toHaveLength(2);
    for (const [i, bed] of [0, 1, 1, 0].entries())
      expect(poses[i].shift.slice(0, 2)).toEqual(beds[bed]);
  });

  it('shows what is there after each step', () => {
    const steps = [{ bodies: [0] }, { bodies: [1, 3] }, { bodies: [2] }];
    const shown = (step: number) =>
      arrange({ ...WHOLE, kind: 'build', step }, BODIES, [], 256, steps).shown;
    expect(shown(0)).toEqual([true, false, false, false]);
    expect(shown(1)).toEqual([true, true, false, true]);
    expect(shown(2)).toEqual([true, true, true, true]);
  });
});

describe('the address', () => {
  const through = (text: string) => {
    const hash = new URLSearchParams();
    writeLook(readLook(new URLSearchParams(text)), hash);
    return hash.toString();
  };

  it('is empty for what is usual', () => {
    expect(through('')).toBe('');
    expect(readLook(new URLSearchParams())).toEqual(PLAIN);
  });

  it('keeps every setting', () => {
    const all = 'c=10100.10200&f=word&o=3-1&p=stripes&a=1&h=20-40&b=180&k=1&g=1&e=0.3&x=0.25';
    expect(through(all)).toBe(all);
  });

  it('survives nonsense', () => {
    const { making, count } = readLook(
      new URLSearchParams('n=99&p=magic&b=-5&e=9&x=NaN&h=a-b&o=99-1.x'),
    );
    expect(count).toBe(PLAIN.count);
    expect(making.mode).toBe(MAKING.mode);
    expect(making.bed).toBe(LIMITS.bed[0]);
    expect(making.edge).toBe(LIMITS.edge[1]);
    expect(making.gap).toBe(MAKING.gap);
    expect(making.stripes).toBeNull();
  });
});
