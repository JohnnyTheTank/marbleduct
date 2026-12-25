import { describe, expect, it } from 'vitest';
import { SIZES, type SizeId, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { normalizeSeed } from '../src/core/rng.ts';
import { isWide, zonesOf } from '../src/core/split.ts';
import type { Plan } from '../src/core/types.ts';

const words = ['aqueduct', 'Pont du Gard', 'Segovia', 'hello', 'Grüße', '🎉', 'x', '1234567890'];
const plan = (word: string, size: SizeId, marble = 16) => {
  const p = planRun(normalizeSeed(word), SIZES[size], trackSpec(marble));
  if (!p) throw new Error(`no plan for ${word}`);
  return p;
};
const samples = (p: Plan) => p.pieces.flatMap((q) => q.chunks.flat());

/** Folds every coordinate of a plan into 32 bits. */
function checksum(p: Plan): number {
  let h = 2166136261;
  const number = new Float64Array(1);
  const bytes = new Uint8Array(number.buffer);
  for (const q of samples(p))
    for (const x of [q.x, q.y, q.z, q.h, q.wl, q.wr]) {
      number[0] = x;
      for (const b of bytes) h = Math.imul(h ^ b, 16777619);
    }
  return h >>> 0;
}

describe('planner', () => {
  it('grows the same run from the same word', () => {
    expect(checksum(plan('aqueduct', 'l'))).toBe(checksum(plan('  AQUEDUCT ', 'l')));
  });

  // Guards the promise that a word means the same run on every computer. A change to the planner is
  // allowed to change these numbers, a different machine is not.
  it('grows the same run on every computer', () => {
    expect(words.map((w) => checksum(plan(w, 'm')))).toMatchSnapshot();
  });

  it('grows different runs from different words', () => {
    expect(new Set(words.map((w) => checksum(plan(w, 'm')))).size).toBe(words.length);
  });

  it.each(['s', 'm', 'l', 'xxl'] as const)(
    'stays on the bed and goes downhill all the way (%s)',
    (id) => {
      for (const word of words) {
        const p = plan(word, id);
        const half = SIZES[id].footprint / 2;
        let z = Number.POSITIVE_INFINITY;
        for (const q of samples(p)) {
          expect(Math.abs(q.x) + p.track.ro).toBeLessThanOrEqual(half + 0.5);
          expect(Math.abs(q.y) + p.track.ro).toBeLessThanOrEqual(half + 0.5);
          expect(q.z).toBeLessThanOrEqual(z + 1e-9);
          z = q.z;
        }
      }
    },
  );

  it('cuts runs that are wider than a bed into zones that are not', () => {
    for (const word of words) {
      const p = plan(word, 'xxl');
      expect(p.length, word).toBeGreaterThan(1200);
      const wide = zonesOf(p).filter((zone) => isWide(p, zone));
      expect(wide, word).toEqual([]);
    }
  });

  it('puts a switch into large runs', () => {
    const withSwitch = words.filter((w) => plan(w, 'l').pieces.some((p) => p.fork));
    expect(withSwitch.length).toBeGreaterThan(words.length / 2);
  });

  it.each([12, 14, 18, 20])('finds runs for marbles of %i mm', (marble) => {
    for (const word of words.slice(0, 4))
      expect(plan(word, 'm', marble).length).toBeGreaterThan(200);
  });
});
