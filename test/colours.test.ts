import { describe, expect, it } from 'vitest';
import { FILAMENTS, filament, isFilament } from '../src/core/filaments.ts';
import { buildRun, toMesh } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { FLIPPER, LETTERS, paint, SCHEMES } from '../src/core/paint.ts';
import { SIZES, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { createRng } from '../src/core/rng.ts';
import { shareOut, type ZoneKind, zonesOf } from '../src/core/split.ts';
import type { Plan } from '../src/core/types.ts';
import { PLAIN, readLook, writeLook } from '../src/web/look.ts';
import { mix } from '../src/web/mix.ts';
import { apart } from '../src/web/palettes.ts';
import { openEdges } from './shapes.ts';

const ZONES: ZoneKind[] = ['finish', 'track', 'switch', 'track', 'funnel', 'track', 'helix'];
const hexes = (n: number) => FILAMENTS.slice(0, n).map((f) => f.hex);

describe('filaments', () => {
  it('have a number and a colour of their own', () => {
    expect(new Set(FILAMENTS.map((f) => f.code)).size).toBe(30);
    for (const f of FILAMENTS) expect(f.hex).toMatch(/^#[0-9A-F]{6}$/);
    expect(() => filament('12345')).toThrow();
  });
});

describe('colours by chance', () => {
  const dice = (seed: string) => {
    const rng = createRng(seed);
    return () => rng.next();
  };

  it('are eight different spools, whatever the number of colours', () => {
    for (let n = 1; n <= 8; n++)
      for (let i = 0; i < 20; i++) {
        const codes = mix(n, [], dice(`${n}/${i}`));
        expect(new Set(codes).size).toBe(8);
        for (const code of codes) expect(isFilament(code)).toBe(true);
      }
  });

  it('can be told apart', () => {
    for (const n of [2, 3, 4])
      for (let i = 0; i < 40; i++) {
        const hexes = mix(n, [], dice(`${n}/${i}`))
          .slice(0, n)
          .map((code) => filament(code).hex);
        for (const a of hexes)
          for (const b of hexes) if (a !== b) expect(apart(a, b)).toBeGreaterThan(0.12);
      }
  });

  it('are never the ones from before', () => {
    let before: string[] = [];
    for (const n of [1, 2, 3])
      for (let i = 0; i < 40; i++) {
        const next = mix(n, before, dice(`${n}/${i}`));
        expect([...next.slice(0, n)].sort()).not.toEqual([...before.slice(0, n)].sort());
        before = next;
      }
  });

  it('come to an end with a die that always shows the same', () => {
    const first = mix(1, [], () => 0);
    expect(mix(1, first, () => 0)).toHaveLength(8);
  });
});

describe('painting', () => {
  it.each(SCHEMES)('uses only the chosen colours, shared out by %s', (scheme) => {
    for (let n = 1; n <= 8; n++) {
      const out = paint(ZONES, hexes(n), scheme, 'aqueduct');
      expect(Math.max(...out)).toBeLessThan(n);
      expect(out).toEqual(paint(ZONES, hexes(n), scheme, 'aqueduct'));
    }
  });

  it('gives parts of the same kind the same colour', () => {
    const out = paint(ZONES, hexes(3), 'kind', '');
    expect(out[1]).toBe(out[3]);
    expect(out[3]).toBe(out[5]);
    expect(out[4]).not.toBe(out[1]);
  });

  it('never paints neighbours alike where the word decides', () => {
    for (const word of ['a', 'b', 'c', 'd']) {
      const out = paint(ZONES, hexes(2), 'word', word);
      for (let i = 1; i < ZONES.length; i++) expect(out[i]).not.toBe(out[i - 1]);
    }
  });

  it('lets people decide, but only for colours that are there', () => {
    const by = (n: number) => paint(ZONES, hexes(n), 'kind', '', { 2: 3, [LETTERS]: 1 });
    expect(by(4)[2]).toBe(3);
    expect(by(4)[LETTERS]).toBe(1);
    expect(by(2)[2]).toBeLessThan(2);
  });

  it('keeps letters and flipper apart from what is behind them', () => {
    const out = paint(ZONES, ['#FFFFFF', '#000000', '#F7E6DE'], 'kind', '');
    expect(out[LETTERS]).not.toBe(out[0]);
    expect(out[FLIPPER]).not.toBe(out[2]);
  });
});

describe('the address', () => {
  const trip = (text: string) => {
    const hash = new URLSearchParams();
    writeLook(readLook(new URLSearchParams(text)), hash);
    return hash.toString();
  };
  it('keeps what was chosen', () => {
    for (const text of ['', 'n=5', 'c=10100.10200.10601', 'f=word&o=2-1.29-0'])
      expect(trip(text)).toBe(text);
  });
  it('shrugs off nonsense', () => {
    expect(readLook(new URLSearchParams('n=99&c=foo&f=bar&o=x-y.99-1.3-'))).toEqual(PLAIN);
  });
});

describe('zones', () => {
  it.each(['s', 'm', 'l', 'xxl'] as const)('share out a whole run of size %s', async (size) => {
    const k = await loadKernel();
    const plan = planRun('emma', SIZES[size], trackSpec(16), 0) as Plan;
    const zones = zonesOf(plan);
    expect(zones[0].kind).toBe('finish');
    for (let i = 1; i < zones.length; i++) expect(zones[i].to).toBeCloseTo(zones[i - 1].from, 6);
    const run = buildRun(k, plan);
    const shares = shareOut(k, plan, zones, toMesh(run));
    const volumes = shares.map((mesh) => {
      const solid = new k.Manifold(
        new k.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices }),
      );
      const volume = solid.volume();
      solid.delete();
      expect(openEdges(mesh)).toBe(0);
      expect(volume).toBeGreaterThan(3000);
      return volume;
    });
    expect(volumes.reduce((a, b) => a + b)).toBeCloseTo(run.volume(), -1);
    run.delete();
  });
});
