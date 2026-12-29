import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { alone, type Crew } from '../src/core/crew.ts';
import { sharpLength } from '../src/core/edges.ts';
import { countChanges } from '../src/core/estimate.ts';
import { filament } from '../src/core/filaments.ts';
import { bundle, type Order } from '../src/core/files.ts';
import { generate, type MarbleRun } from '../src/core/generate.ts';
import { fromMesh } from '../src/core/geometry.ts';
import { layerAbove, titlesOf } from '../src/core/guide.ts';
import { loadKernel, type ManifoldToplevel } from '../src/core/kernel.ts';
import { MAKING, type Making } from '../src/core/make.ts';
import { LETTERS, paint } from '../src/core/paint.ts';
import type { SizeId } from '../src/core/params.ts';
import { layOut } from '../src/core/plates.ts';
import { around, follow, moved, rotate } from '../src/core/pose.ts';
import { printsOf, stripeHeights } from '../src/core/prints.ts';
import { zonesOf } from '../src/core/split.ts';
import { fitErrors, layoutErrors, looseWays } from './fit.ts';
import { box } from './shapes.ts';
import { growTiny } from './tiny.ts';

const SPOOLS = ['10402', '10604', '10100'].map(filament);
const HEXES = SPOOLS.map((s) => s.hex);
const paintAll = (word: string) => (zones: { kind: MarbleRun['zones'][number]['kind'] }[]) =>
  paint(
    zones.map((z) => z.kind),
    HEXES,
    'kind',
    word,
  );

let k: ManifoldToplevel;
beforeAll(async () => {
  k = await loadKernel();
});

describe.each<[string, SizeId, Partial<Making>]>([
  ['Berlin', 's', { base: true, bed: 180 }],
  ['Kugel', 's', {}],
  ['Emma', 's', { small: true, gap: 0.3, edge: 0.4 }],
  ['Jonathan', 'm', { base: true }],
])('%s in size %s, taken apart', (word, size, change) => {
  const making = { ...MAKING, ...change };
  let run: MarbleRun;
  beforeAll(async () => {
    run = await generate(word, { size, making, colours: paintAll(word) });
  }, 60_000);
  afterAll(() => run.maker.free());

  it('fits together, and every part prints on its own and comes off again', () => {
    expect(run.bodies.filter((b) => b.kind === 'part').length).toBeGreaterThan(1);
    expect(fitErrors(k, run.bodies)).toEqual([]);
  });

  it('lies on its beds without touching', () => {
    const prints = printsOf(run.bodies, paintAll(word)(run.zones), making, 3);
    expect(layoutErrors(run.bodies, prints, making)).toEqual([]);
    expect(prints.every((p) => p.fits)).toBe(true);
    for (const p of prints) expect(p.swaps).toBe(0);
  });

  it('has hardly any sharp edge left', () => {
    const before = sharpLength(run.solid.mesh);
    const after = run.bodies
      .filter((b) => b.kind === 'part')
      .reduce((sum, b) => sum + sharpLength(b.mesh), 0);
    // Most of what is left are short edges inside the joints: too little room there to cut them off.
    expect(after / before).toBeLessThan(0.15);
  });
});

describe.each<[string, SizeId, string]>([
  ['seed 150', 's', 'guides beside a bowl that a later part comes close to'],
  ['seed 141', 'm', 'a foot that reaches into the room of a later part'],
  ['seed 13', 'm', 'a spiral with too little height above it for a joint'],
])('%s in size %s', (word, size, what) => {
  it(`fits together in spite of ${what}`, async () => {
    const run = await generate(word, { size, colours: paintAll(word) });
    expect(run.bodies.filter((b) => b.kind === 'part').length).toBeGreaterThan(1);
    expect(fitErrors(k, run.bodies)).toEqual([]);
    run.maker.free();
  }, 60_000);
});

it('fits together in spite of a pit with walls that lean inwards', async () => {
  const run = await growTiny('seed 47', paintAll('seed 47'));
  expect(run.bodies.filter((b) => b.kind === 'part').length).toBeGreaterThan(1);
  expect(fitErrors(k, run.bodies)).toEqual([]);
  run.maker.free();
}, 60_000);

describe('the hold of a part', () => {
  it('is not enough if there is one narrow way out', () => {
    // Like guides, and a slot that has lost its lips: 100 mm² on either side.
    const channel = (heading: number, gap: number) => (x: number, y: number) =>
      100 * Math.max(0, Math.abs(y * Math.cos(heading) - x * Math.sin(heading)) - gap);
    for (const gap of [0.1, 0.01])
      for (let degrees = 0; degrees < 180; degrees += 1)
        expect(looseWays(channel((degrees * Math.PI) / 180, gap)).length).toBeGreaterThan(0);
    expect(looseWays(() => 5)).toEqual([]);
  });

  it('is there for small marbles too, so no zones have to be joined', async () => {
    const run = await growTiny('berlin', paintAll('Berlin'), undefined, 12);
    expect(run.zones.length).toBe(zonesOf(run.plan).length);
    expect(fitErrors(k, run.bodies)).toEqual([]);
    run.maker.free();
  }, 60_000);
});

describe('making something else of the same run', () => {
  const word = 'Rom';
  let run: MarbleRun;
  beforeAll(async () => {
    run = await generate(word, { size: 's', colours: paintAll(word) });
  }, 60_000);
  afterAll(() => run.maker.free());

  it('is one part with one colour, letters and all', async () => {
    const bodies = await run.maker.make(MAKING, new Array(32).fill(0));
    expect(bodies.map((b) => b.kind)).toEqual(['part', 'flipper']);
    expect(fitErrors(k, bodies)).toEqual([]);
  });

  it('takes the sign without glue, even if the desk is part of the whole run', async () => {
    const colours = new Array(32).fill(0);
    colours[LETTERS] = 1;
    const bodies = await run.maker.make(MAKING, colours);
    expect(bodies.map((b) => b.kind)).toEqual(['part', 'sign', 'sign', 'flipper']);
    expect(fitErrors(k, bodies)).toEqual([]);
  });

  it('gives the same parts again for the same colours', async () => {
    const bodies = await run.maker.make(MAKING, paintAll(word)(run.zones));
    expect(bodies).toEqual(run.bodies);
  });

  it('leaves no specks of a neighbour on any part', async () => {
    const colours = paintAll(word)(run.zones);
    const [whole] = await run.maker.make({ ...MAKING, mode: 'mixed' }, colours);
    expect(whole.shares.length).toBeGreaterThan(2);
    let sum = 0;
    for (const { mesh } of whole.shares) {
      const pieces = fromMesh(k, mesh).decompose();
      for (const piece of pieces) expect(piece.volume()).toBeGreaterThan(1);
      sum += pieces.reduce((v, piece) => v + piece.volume(), 0);
    }
    expect(sum / fromMesh(k, whole.mesh).volume()).toBeCloseTo(1, 4);
  });

  it('comes out the same when a crew does the work in any order', async () => {
    const crew = alone(k);
    let turn = 0;
    const later = () => new Promise((resolve) => setTimeout(resolve, [30, 0, 15][turn++ % 3]));
    const busy: Crew = {
      soften: (...job) => later().then(() => crew.soften(...job)),
      trial: (...job) => later().then(() => crew.trial(...job)),
      clock: (...job) => later().then(() => crew.clock(...job)),
    };
    const shared = await generate(word, {
      size: 's',
      colours: paintAll(word),
      crew: busy,
      hands: 3,
    });
    expect(shared.bodies).toEqual(run.bodies);
    expect(shared.report).toEqual(run.report);
    shared.maker.free();
  }, 60_000);

  it('cuts what is too large for the bed, whatever its colour', async () => {
    const making = { ...MAKING, bed: 140 };
    const bodies = await run.maker.make(making, new Array(32).fill(0));
    expect(bodies.length).toBeGreaterThan(1);
    expect(fitErrors(k, bodies)).toEqual([]);
  });

  it('comes as a ZIP with instructions', () => {
    const colours = paintAll(word)(run.zones);
    const prints = printsOf(run.bodies, colours, MAKING, 3);
    const order: Order = {
      word: '<Rom>',
      size: 's',
      seconds: 8,
      marble: 16,
      bodies: run.bodies,
      colours,
      making: MAKING,
      hexes: HEXES,
      names: SPOOLS.map((s) => s.en),
      titles: titlesOf(run.bodies, run.zones, 'de'),
    };
    const files = unzipSync(bundle(k, { order, prints, spools: SPOOLS, tongue: 'de' }));
    const names = Object.keys(files);
    expect(names).toHaveLength(prints.length + 1);
    const page = strFromU8(files['Anleitung.html']);
    for (const name of names.slice(1)) {
      expect(name).toMatch(/^marbleduct-.*\.3mf$/);
      expect(page).toContain(name);
    }
    for (const title of order.titles) expect(page).toContain(title);
    expect(page).toContain('&lt;Rom&gt;');
    expect(page).not.toContain('undefined');
  });
});

describe('beds', () => {
  const plank = (x: number, y: number) => box(0, 0, 0, x, y, 10);

  it('takes as few as it can', () => {
    const plates = layOut([plank(100, 100), plank(100, 100), plank(100, 100)], 256);
    expect(plates.map((p) => p.items.length)).toEqual([3]);
  });

  it('turns what is too long for the side', () => {
    const [{ fits, items }] = layOut([plank(300, 10)], 256);
    expect(fits).toBe(true);
    expect(Math.abs(Math.sin(2 * items[0].spot.angle))).toBeCloseTo(1, 5);
  });

  it('tells what never fits', () => {
    expect(layOut([plank(260, 200)], 256)[0].fits).toBe(false);
    expect(layOut([box(0, 0, 0, 10, 10, 200)], 180)[0].fits).toBe(false);
  });
});

describe('stripes', () => {
  it('change on whole layers, evenly or where they were put', () => {
    expect(stripeHeights(MAKING, 3, 100)).toEqual([33.4, 66.6]);
    expect(stripeHeights({ ...MAKING, stripes: [80, 10.13] }, 3, 100)).toEqual([10.2, 80]);
    expect(stripeHeights(MAKING, 1, 100)).toEqual([]);
    expect(layerAbove(33.4)).toBe(168);
  });
});

describe('changes of filament', () => {
  it('count for every layer with more than one colour', () => {
    const shares = [
      { colour: 0, mesh: box(0, 0, 0, 10, 10, 20) },
      { colour: 1, mesh: box(10, 0, 0, 20, 10, 10) },
      { colour: 1, mesh: box(30, 0, 0, 40, 10, 10) },
      { colour: 2, mesh: box(0, 10, 19, 10, 20, 20) },
    ];
    expect(countChanges(shares)).toBe(50 + 5);
    expect(countChanges(shares.slice(0, 1))).toBe(0);
  });
});

describe('poses', () => {
  it('follow one another', () => {
    const a = { turn: around([1, 0, 0], 0.7), shift: [1, 2, 3] as [number, number, number] };
    const b = { turn: around([0, 0, 1], -1.2), shift: [-4, 0, 9] as [number, number, number] };
    const mesh = box(0, 1, 2, 3, 5, 7);
    const one = moved(moved(mesh, a), b).positions;
    moved(mesh, follow(a, b)).positions.forEach((v, i) => {
      expect(v).toBeCloseTo(one[i], 4);
    });
    const [x, y, z] = rotate(around([0, 0, 1], Math.PI / 2), [1, 0, 0]);
    expect([x, y, z].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0, 1, 0]);
  });
});
