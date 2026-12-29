import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildDeck, buildPillar, buildPin, DECK, GIRTH, PILLARS } from '../src/core/deck.ts';
import { generate, type MarbleRun, type Stage } from '../src/core/generate.ts';
import { toMesh } from '../src/core/geometry.ts';
import { listOf, stepsOf, titlesOf } from '../src/core/guide.ts';
import { loadKernel, type ManifoldToplevel } from '../src/core/kernel.ts';
import { MAKING } from '../src/core/make.ts';
import { fileName } from '../src/core/names.ts';
import { FLIPPER, LETTERS, PLATE, paint, SLOTS, slotOf, zoneOf } from '../src/core/paint.ts';
import { SECONDS, secondsWithin, sizeName, storeysFor, trackSpec } from '../src/core/params.ts';
import { plansFor } from '../src/core/planner.ts';
import { moved } from '../src/core/pose.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import { costsOf, printsOf } from '../src/core/prints.ts';
import { TRIALS } from '../src/core/stress.ts';
import { CLOSE, stack, storeySpec } from '../src/core/tower.ts';
import { readSize, writeSize } from '../src/web/look.ts';
import { offsets } from '../src/web/views.ts';
import { fitErrors, layoutErrors } from './fit.ts';
import { openEdges } from './shapes.ts';

let k: ManifoldToplevel;
beforeAll(async () => {
  k = await loadKernel();
});

describe('the time to roll', () => {
  it('stays within its limits', () => {
    expect(secondsWithin(1)).toBe(SECONDS.min);
    expect(secondsWithin(99)).toBe(SECONDS.max);
    expect(secondsWithin(12.34)).toBe(12.3);
    expect(secondsWithin(Number.NaN)).toBe(SECONDS.usual);
  });

  it('takes as many storeys as it needs', () => {
    expect([5, 7.5, 8, 15, 15.1, 30].map(storeysFor)).toEqual([1, 1, 2, 2, 3, 4]);
  });

  it('is part of the name', () => {
    expect(fileName('Emma', sizeName('xxl', 20))).toBe('marbleduct-emma-xxl-20s');
    expect(fileName('Emma', sizeName('l', 20))).toBe('marbleduct-emma-l');
  });
});

describe('sizes in links', () => {
  const read = (text: string) => readSize(new URLSearchParams(text));
  it('come back as they were written', () => {
    for (const size of ['s', 'm', 'l', 'xxl'] as const) {
      const hash = new URLSearchParams();
      writeSize(size, 20, hash);
      expect(readSize(hash).size).toBe(size);
      if (size === 'xxl') expect(readSize(hash).seconds).toBe(20);
    }
  });

  it('still lead to the same runs under their old names', () => {
    expect(['s=s', 's=m', 's=l', 's=xxl'].map((s) => read(s).size)).toEqual(['s', 's', 'm', 'l']);
  });

  it('shrug off nonsense', () => {
    expect(read('')).toEqual({ size: 'm', seconds: 8 });
    expect(read('z=huge&s=xxl').size).toBe('m');
    expect(read('s=toString').size).toBe('m');
    expect(read('z=xxl&t=ages')).toEqual({ size: 'xxl', seconds: 8 });
    expect(read('z=xxl&t=400')).toEqual({ size: 'xxl', seconds: 30 });
    expect(read('z=xxl&t=')).toEqual({ size: 'xxl', seconds: 8 });
  });
});

describe('slots', () => {
  it('leave their places to the letters, the flippers and the floors', () => {
    const zones = Array.from({ length: SLOTS - 3 }, (_, i) => i);
    const slots = zones.map(slotOf);
    expect(new Set([...slots, LETTERS, FLIPPER, PLATE]).size).toBe(SLOTS);
    expect(slots.map(zoneOf)).toEqual(zones);
  });

  it('give the floors another colour than the track on them', () => {
    const hexes = ['#ffffff', '#ff6a13', '#0a2989', '#00ae42'];
    const zones = ['finish', 'track', 'helix', 'funnel', 'finish', 'track', 'funnel'] as const;
    const colours = paint(zones, hexes, 'kind', 'emma');
    expect(colours[PLATE]).not.toBe(colours[1]);
  });
});

describe('what storeys stand on', () => {
  it.each([90, 236])('has pillars of %i mm that print lying down', (length) => {
    const { solid, down } = buildPillar(k, length, MAKING.gap);
    const { worstOverhang, floating } = checkPrint(moved(toMesh(solid), down));
    expect(worstOverhang).toBeLessThan(2);
    expect(floating).toEqual([]);
    solid.delete();
  });

  it('has pins that go into them', () => {
    const [pillar, pin] = [buildPillar(k, 100, 0.2), buildPin(k, 40)];
    const there = pin.solid.translate(0, 0, 80);
    const both = pillar.solid.intersect(there);
    expect(both.volume()).toBeLessThan(0.05);
    // And hardly any further than the clearance to the side.
    for (const [x, y] of [
      [1, 0],
      [0, 1],
      [-0.7, 0.7],
    ])
      expect(pillar.solid.intersect(there.translate(x, y, 0)).volume()).toBeGreaterThan(1);
    expect(openEdges(moved(toMesh(pin.solid), pin.down))).toBe(0);
  });

  it('has a floor in four tiles for the usual bed', () => {
    const foot = k.Manifold.cube([30, 30, 60]).translate(-90, 40, 0);
    const tiles = buildDeck(k, {
      feet: [foot],
      pillars: true,
      hole: { x: 60, y: -70, r: 24 },
      gap: 0.2,
    });
    expect(tiles).toHaveLength(4);
    for (const tile of tiles) {
      const { min, max } = tile.boundingBox();
      expect(Math.max(max[0] - min[0], max[1] - min[1])).toBeLessThan(250);
      expect(tile.decompose()).toHaveLength(1);
      expect(
        checkPrint(moved(toMesh(tile), { turn: [0, 0, 0, 1], shift: [0, 0, -min[2]] })).floating,
      ).toEqual([]);
    }
  });
});

describe('the plan of a storey', () => {
  it('stays clear of the pillars and ends where the one below begins', () => {
    const track = trackSpec(16);
    const ground = plansFor('emma', storeySpec(6, 0), track, 0, {
      pillars: PILLARS,
      girth: GIRTH,
      outlet: null,
      seams: null,
    });
    expect(ground.length).toBeGreaterThan(0);
    const outlet = { ...ground[0].start.hopper };
    const upper = plansFor('emma', storeySpec(6, 1), track, 0, {
      pillars: PILLARS,
      girth: GIRTH,
      outlet,
      seams: null,
    });
    expect(upper.length).toBeGreaterThan(0);
    for (const plan of [...ground, ...upper])
      for (const { x, y } of plan.pieces.flatMap((p) => p.chunks.flat()))
        for (const [px, py] of PILLARS)
          expect(Math.hypot(x - px, y - py)).toBeGreaterThan(GIRTH + track.ro - 0.5);
    for (const { finish } of upper)
      expect(Math.hypot(finish.x - outlet.x, finish.y - outlet.y)).toBeLessThan(0.01);
    const both = stack([ground[0], upper[0]]);
    expect(both.length).toBeCloseTo(ground[0].length + upper[0].length, 6);
    const line = both.pieces.flatMap((p) => p.chunks.flat());
    for (let i = 1; i < line.length; i++) {
      expect(line[i].z).toBeLessThanOrEqual(line[i - 1].z + 1e-9);
      expect(line[i].s).toBeGreaterThanOrEqual(line[i - 1].s - 1e-6);
    }
  });
});

describe('a run on two storeys', () => {
  const HEXES = ['#ffffff', '#ff6a13', '#0a2989'];
  const share = (zones: readonly { kind: MarbleRun['zones'][number]['kind'] }[]) =>
    paint(
      zones.map((z) => z.kind),
      HEXES,
      'kind',
      'emma',
    );
  let run: MarbleRun;
  const stages: [Stage['id'], number | undefined][] = [];
  beforeAll(async () => {
    run = await generate('Emma', {
      size: 'xxl',
      seconds: 8,
      colours: share,
      onStage: (stage, storey) => stages.push([stage.id, storey?.n]),
    });
  }, 300_000);
  afterAll(() => run.maker.free());

  it('rolls for as long as it should, and every marble gets home', () => {
    expect(run.report.passed).toBe(true);
    expect(run.report.trials).toHaveLength(TRIALS.length);
    for (const { result } of run.report.trials) expect(result.outcome).toBe('finished');
    expect(Math.abs(run.report.trials[0].result.time - 8)).toBeLessThanOrEqual(CLOSE);
    expect(stages.filter(([id]) => id === 'proven').map(([, n]) => n)).toEqual([0, 1]);
  });

  it('fits together, and every body prints on its own', () => {
    const count = (kind: string) => run.bodies.filter((b) => b.kind === kind).length;
    expect([count('base'), count('deck'), count('pillar'), count('pin')]).toEqual([4, 4, 9, 9]);
    expect(count('sign')).toBe(2);
    expect(fitErrors(k, run.bodies)).toEqual([]);
  });

  it('lies on usual beds without touching', () => {
    const colours = share(run.zones);
    const prints = printsOf(run.bodies, colours, MAKING, 3);
    expect(prints.every((p) => p.fits)).toBe(true);
    expect(layoutErrors(run.bodies, prints, MAKING)).toEqual([]);
    const costs = costsOf(run.bodies, prints, colours, MAKING, 3);
    expect(costs.parts.prints).toBe(prints.length);
  });

  it('stands on its floors', () => {
    const floor = Math.min(...run.bodies.filter((b) => b.kind === 'deck').map((b) => lowest(b)));
    const upper = run.bodies.filter((b) => b.kind === 'part' && b.storey === 1);
    for (const body of upper) expect(lowest(body)).toBeGreaterThan(floor);
    expect(upper.some((b) => lowest(b) < floor + DECK.floor + 0.5)).toBe(true);
  });

  it('has instructions with every body in them once', () => {
    for (const tongue of ['en', 'de'] as const) {
      const titles = titlesOf(run.bodies, run.zones, tongue);
      expect(new Set(titles).size).toBe(titles.length);
      const steps = stepsOf(run.bodies, titles, tongue);
      const all = steps.flatMap((s) => s.bodies).sort((a, b) => a - b);
      expect(all).toEqual(run.bodies.map((_, i) => i));
      for (const { text } of steps) expect(text).not.toContain('undefined');
      const list = listOf(all, run.bodies, titles, tongue);
      expect(list.length).toBe(titles.length - 16);
    }
  });

  it('comes apart upwards', () => {
    const infos = run.bodies.map((b) => {
      const { positions: p } = b.mesh;
      const at = (pick: (...x: number[]) => number, axis: number, start: number) => {
        let out = start;
        for (let i = axis; i < p.length; i += 3) out = pick(out, p[i]);
        return out;
      };
      const ends = (pick: (...x: number[]) => number, start: number) =>
        [0, 1, 2].map((axis) => at(pick, axis, start)) as [number, number, number];
      return { ...b, slots: [], min: ends(Math.min, 1e9), max: ends(Math.max, -1e9) };
    });
    const moves = offsets(infos);
    const reach = (storey: number, pick: 'min' | 'max') =>
      infos.flatMap((b, i) => (b.storey === storey ? [b[pick][2] + moves[i][2]] : []));
    expect(Math.min(...reach(1, 'min'))).toBeGreaterThan(Math.max(...reach(0, 'max')));
  });

  it('gives the same bodies for other colours, and others for another clearance', async () => {
    // Only the letters keep a colour of their own, or they would be part of their desk.
    const colours = new Array(SLOTS).fill(0);
    colours[LETTERS] = 1;
    const other = await run.maker.make(MAKING, colours);
    expect(other).toHaveLength(run.bodies.length);
    other.forEach((b, i) => {
      expect(b).toBe(run.bodies[i]);
    });
    const loose = await run.maker.make({ ...MAKING, gap: 0.3 }, share(run.zones));
    expect(fitErrors(k, loose)).toEqual([]);
  }, 120_000);
});

describe('a run on one storey', () => {
  it('is the same one whatever is made of it, even for beds that are larger than usual', async () => {
    const own = { size: 'xxl', seconds: 5 } as const;
    const made: Stage['id'][] = [];
    const plain = await generate('Emma', { ...own, onStage: ({ id }) => made.push(id) });
    expect(made.filter((id) => id === 'made')).toHaveLength(1);
    const making = { ...MAKING, gap: 0.3, edge: 0.2, bed: 350, base: true };
    const other = await generate('Emma', { ...own, making });
    expect(other.plan).toEqual(plain.plan);
    expect(other.report.passed).toBe(true);
    expect(other.bodies.some((b) => b.kind === 'base')).toBe(true);
    expect(fitErrors(k, other.bodies)).toEqual([]);
    for (const { maker } of [plain, other]) maker.free();
  }, 300_000);
});

const lowest = ({ mesh }: MarbleRun['bodies'][number]) => {
  let z = 1e9;
  for (let i = 2; i < mesh.positions.length; i += 3) z = Math.min(z, mesh.positions[i]);
  return z;
};
