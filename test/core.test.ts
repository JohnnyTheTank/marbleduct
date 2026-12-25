import { describe, expect, it } from 'vitest';
import { acos, atan2, cos, sin } from '../src/core/dmath.ts';
import { park } from '../src/core/parking.ts';
import { createRng, normalizeSeed } from '../src/core/rng.ts';
import { box } from './shapes.ts';

describe('arithmetic that is the same everywhere', () => {
  it('agrees with the built-in functions', () => {
    for (let x = -20; x <= 20; x += 0.0137) {
      expect(sin(x)).toBeCloseTo(Math.sin(x), 9);
      expect(cos(x)).toBeCloseTo(Math.cos(x), 9);
      expect(atan2(x, 3 - x)).toBeCloseTo(Math.atan2(x, 3 - x), 9);
      expect(acos(x / 20)).toBeCloseTo(Math.acos(x / 20), 9);
    }
  });
});

describe('seeds', () => {
  it('give the same numbers for the same word', () => {
    const numbers = (word: string) => {
      const rng = createRng(word);
      return Array.from({ length: 5 }, () => rng.next());
    };
    expect(numbers('aqueduct')).toEqual(numbers('aqueduct'));
    expect(numbers('aqueduct')).not.toEqual(numbers('aqueducts'));
  });

  it('do not care about case and stray spaces', () => {
    expect(normalizeSeed('  Pont  du Gard ')).toBe(normalizeSeed('pont du gard'));
    // The same letter, once composed and once with a combining accent.
    expect(normalizeSeed('caf\u00e9')).toBe(normalizeSeed('cafe\u0301'));
  });

  it('draw evenly', () => {
    const rng = createRng('even');
    const counts = Array.from({ length: 8 }, () => 0);
    for (let i = 0; i < 16000; i++) counts[rng.int(0, 7)]++;
    for (const c of counts) expect(Math.abs(c - 2000)).toBeLessThan(200);
  });
});

describe('parking', () => {
  it('finds a free spot beside the run', () => {
    const at = park(box(-50, -50, 0, 50, 20, 30), 100, 20);
    expect(at).not.toBeNull();
    const [x, y] = at as [number, number];
    expect(y - 10).toBeGreaterThanOrEqual(20);
    expect(Math.abs(x) + 10).toBeLessThanOrEqual(50);
  });

  it('gives up on a full bed', () => {
    expect(park(box(-50, -50, 0, 50, 35, 30), 100, 20)).toBeNull();
  });
});
