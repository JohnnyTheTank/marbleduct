import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { soften } from '../src/core/edges.ts';
import { estimate } from '../src/core/estimate.ts';
import { toStl } from '../src/core/export.ts';
import { type Order, printFile } from '../src/core/files.ts';
import { generate, type MarbleRun } from '../src/core/generate.ts';
import { toMesh } from '../src/core/geometry.ts';
import { titlesOf } from '../src/core/guide.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { MAKING, type Making, standing } from '../src/core/make.ts';
import { fileName } from '../src/core/names.ts';
import { paint } from '../src/core/paint.ts';
import { SIZES, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import { printsOf } from '../src/core/prints.ts';
import { BACK, buildSign, freeSign, missingLetters, type Sign } from '../src/core/sign.ts';
import { rollMarble } from '../src/core/sim.ts';
import { TRIALS } from '../src/core/stress.ts';
import { testPiece } from '../src/core/testpiece.ts';
import type { Plan } from '../src/core/types.ts';
import { signErrors } from './fit.ts';
import { box, join, openEdges } from './shapes.ts';
import { growTiny } from './tiny.ts';

const WORD = 'Grüße & <Küsse> "3"';
const HEXES = ['#F2B632', '#1F3FA8', '#FFFFFF'];
const MIXED: Making = { ...MAKING, mode: 'mixed' };
let run: MarbleRun;
let colours: number[] = [];
beforeAll(async () => {
  run = await generate(WORD, {
    size: 'm',
    making: MIXED,
    colours: (zones) => {
      colours = paint(
        zones.map((z) => z.kind),
        HEXES,
        'kind',
        WORD,
      );
      return colours;
    },
  });
}, 60_000);
afterAll(() => run.maker.free());

const order = (making: Making): Order => ({
  word: WORD,
  size: 'm',
  seconds: 8,
  marble: 16,
  bodies: run.bodies,
  colours,
  making,
  hexes: HEXES,
  names: ['Sun', 'Sea', 'Snow'],
  titles: titlesOf(run.bodies, run.zones, 'en').map((t) => `${t} & "co"`),
});

describe('a finished run', () => {
  it('is one watertight solid on the bed', () => {
    expect(run.solid.bodies).toBe(1);
    expect(run.solid.volume).toBeGreaterThan(50_000);
    expect(run.solid.min[2]).toBeCloseTo(0, 5);
    expect(openEdges(run.solid.mesh)).toBe(0);
    expect(openEdges(run.parts.run)).toBe(0);
    expect(openEdges(run.parts.letters ?? run.parts.run)).toBe(0);
    for (const body of run.bodies) expect(openEdges(body.mesh)).toBe(0);
  });

  it('fits the bed it was made for', () => {
    expect(run.solid.size[0]).toBeLessThanOrEqual(244.5);
    expect(run.solid.size[1]).toBeLessThanOrEqual(244.5);
  });

  it('brought every test marble home', () => {
    expect(run.report.passed).toBe(true);
    expect(run.report.trials.map((t) => t.id)).toEqual(TRIALS.map((t) => t.id));
    for (const t of run.report.trials) expect(t.result.outcome).toBe('finished');
  });

  it('is rejected by the simulation as soon as something blocks the track', () => {
    const track = run.plan.pieces.flatMap((p) => p.chunks.flat());
    const q = track[Math.floor(track.length / 2)];
    const plug = box(q.x - 9, q.y - 9, q.z - 9, q.x + 9, q.y + 9, q.z + 9);
    const { outcome } = rollMarble(join(standing(run.bodies), plug), run.plan);
    expect(outcome).not.toBe('finished');
  });
});

describe('the print estimate', () => {
  // As Bambu Studio's slicer counted it, two walls and 15 % infill.
  it('knows the filament of the test piece', async () => {
    const { bodies } = await testPiece(16);
    const { grams, hours } = estimate(bodies.map((b) => b.mesh));
    expect(Math.abs(grams / 39.1 - 1)).toBeLessThan(0.06);
    expect(Math.abs(hours / 1.79 - 1)).toBeLessThan(0.08);
  });

  it('knows the filament of a run', async () => {
    const { bodies, maker } = await generate('Emma', { size: 's' });
    maker.free();
    const { grams, hours } = estimate(bodies.map((b) => b.mesh));
    expect(Math.abs(grams / 249.56 - 1)).toBeLessThan(0.04);
    expect(Math.abs(hours / 9.74 - 1)).toBeLessThan(0.08);
  });
});

describe('the sign', () => {
  // The seams between these letters once passed for parts that start in mid-air.
  it('never gets a run rejected', async () => {
    const run = await generate('MERRY CHRISTMAS EVERYONE', { size: 's' });
    run.maker.free();
    expect(run.rejected).toBe(0);
    expect(run.missing).toEqual([]);
  });

  it('shows its own colour between and inside the letters', async () => {
    const k = await loadKernel();
    const plan = planRun('sign', SIZES.s, trackSpec(16), 0) as Plan;
    for (const text of ['Schnabeltier', 'ÄÖÜ gjpqy', 'LTAVAWAY %&@8', 'Grüße "ja!"'])
      for (const gap of [0.1, 0.2, 0.4]) {
        const sign = buildSign(k, plan, text) as Sign;
        const { inlay } = sign;
        const frame = inlay.frame.subtract(inlay.holes(gap));
        const pierced = inlay.back.subtract(inlay.wells(gap));
        const back = pierced.add(inlay.raised);
        // Both are printed on their own, so neither may fall apart.
        expect([text, gap, frame.decompose().length, back.decompose().length]).toEqual([
          text,
          gap,
          1,
          1,
        ]);
        // Seen from above, only the letters and a hair around them have their colour.
        const { ink } = inlay;
        const seen = pierced.slice(BACK / 2).subtract(frame.slice(BACK + 0.5));
        const stray = seen.subtract(ink.offset(gap + 0.15, 'Round', 2, 32));
        expect(stray.area()).toBeLessThan(ink.area() * 0.01);
        freeSign(sign);
      }
  });

  // The track may stand behind the desk if all of the run is one part. The shortest border, which needs
  // a very long word, lets the sign tip out from a gap of 0.3 mm on.
  it.each([
    [undefined, 14, [0.1, 0.2, 0.4]],
    [22, 7.8, [0.1, 0.2, 0.4]],
    [18, 5, [0.1, 0.2]],
  ])(
    'stays in its desk without glue, with a wall %s mm behind the front',
    async (far, top, gaps) => {
      const k = await loadKernel();
      const plan = planRun('sign', SIZES.s, trackSpec(16), 0) as Plan;
      const { inlay, block } = buildSign(k, plan, 'Ägypten') as Sign;
      const front = 1 - plan.size.footprint / 2;
      const wall = k.Manifold.cube([200, 9, 60]).translate(-100, front + (far ?? 0), 0);
      const part = far ? block.add(wall) : block;
      // With soft edges, as they are printed.
      const plate = soften(k, inlay.back, 0.3);
      const rim = soften(k, inlay.frame, 0.4);
      for (const gap of gaps) {
        const seat = inlay.seat(part, gap);
        // The border is as high as the way of the sign allows, and needs no supports.
        expect(seat.subtract(part).boundingBox().max[2]).toBeCloseTo(top, 0);
        const desk = soften(k, seat, 0.6);
        const back = plate.subtract(inlay.wells(gap)).add(inlay.raised);
        expect(signErrors(desk, inlay.place(back.add(rim.subtract(inlay.holes(gap)))))).toEqual([]);
        const { worstOverhang, floating } = checkPrint(toMesh(desk));
        expect(worstOverhang).toBeLessThan(1);
        expect(floating).toEqual([]);
      }
    },
  );

  it('tells which letters the font lacks', () => {
    expect(missingLetters('I ♥ Kyōto, 東京 ♥')).toEqual(['♥', '東', '京']);
    expect(missingLetters('Grüße, Zoë & Ærøskøbing!')).toEqual([]);
  });
});

describe('a wall that ends above a lower track', () => {
  // Without a slope or a leg under its end, a tooth hangs into the tunnel on each of these.
  it.each(['seed 20176', 'seed 20205', 'seed 20312'])(
    'does not start in mid-air: %s',
    async (word) => {
      const rejected: string[] = [];
      const { maker } = await growTiny(word, undefined, (s) => {
        if (s.id === 'rejected') rejected.push(s.reason);
      });
      maker.free();
      expect(rejected).toEqual([]);
    },
    60_000,
  );
});

describe('print check', () => {
  it('passes a plain box', () => {
    const { worstOverhang, floating } = checkPrint(box(0, 0, 0, 20, 20, 20));
    expect(worstOverhang).toBe(0);
    expect(floating).toHaveLength(0);
  });

  it('notices parts that start in mid-air', () => {
    const { floating } = checkPrint(join(box(0, 0, 0, 20, 20, 5), box(5, 5, 9, 9, 9, 14)));
    expect(floating.length).toBeGreaterThan(0);
  });

  it('does not take a pit under a leaning wall for something in mid-air', async () => {
    const k = await loadKernel();
    for (const lean of [-10, 10]) {
      const corners = [0, 1].flatMap((x) => [0, 1].map((y) => [x, y] as const));
      const pit = k.Manifold.hull([
        ...corners.map(([x, y]): [number, number, number] => [x, y, 2]),
        ...corners.map(([x, y]): [number, number, number] => [x + lean, y, 12]),
      ]);
      const block = k.Manifold.cube([40, 40, 11]).translate(-20, -20, 0).subtract(pit);
      expect(checkPrint(toMesh(block)).floating).toEqual([]);
    }
  });
});

describe('3MF', () => {
  const unpack = async (making: Making) => {
    const prints = printsOf(run.bodies, colours, making, HEXES.length);
    expect(prints).toHaveLength(1);
    const files = unzipSync(printFile(await loadKernel(), order(making), prints[0]));
    return Object.fromEntries(Object.entries(files).map(([n, d]) => [n, strFromU8(d)]));
  };
  const filaments = (config: string) =>
    [...config.matchAll(/<part .*?key="extruder" value="(\d+)"/g)].map((m) => Number(m[1]));

  it('is well-formed, whatever the word', async () => {
    const files = await unpack(MIXED);
    expect(Object.keys(files)).toContain('[Content_Types].xml');
    for (const xml of Object.values(files)) {
      expect(xml).not.toMatch(/&(?!(amp|lt|gt|quot|apos);)/);
      expect(xml).not.toContain('\u0007');
      const open: string[] = [];
      for (const [, close, name, self] of xml.matchAll(/<(\/?)([\w:]+)(?:\s[^<>]*?)?(\/?)>/g)) {
        if (close) expect(open.pop()).toBe(name);
        else if (!self) open.push(name);
      }
      expect(open).toEqual([]);
    }
    expect(files['3D/3dmodel.model']).toContain('Grüße &amp; &lt;Küsse&gt;');
  });

  it('keeps all colours of the run together and the flipper apart', async () => {
    const files = await unpack(MIXED);
    const model = files['3D/3dmodel.model'];
    const objects = [...model.matchAll(/<components>(.*?)<\/components>/g)].map(
      ([, inside]) => inside.match(/<component /g)?.length,
    );
    const [whole] = run.bodies;
    expect(objects).toEqual([whole.shares.length, ...run.bodies.slice(1).map(() => 1)]);
    expect(model.match(/<item /g)).toHaveLength(objects.length);
    const used = filaments(files['Metadata/model_settings.config']);
    expect(new Set(used).size).toBe(3);
  });

  it('cuts stripes for an AMS, and takes one spool without', async () => {
    const stripes: Making = { ...MAKING, mode: 'stripes' };
    const config = 'Metadata/model_settings.config';
    expect(new Set(filaments((await unpack({ ...stripes, ams: true }))[config])).size).toBe(3);
    expect(new Set(filaments((await unpack(stripes))[config])).size).toBe(1);
  });

  it('only uses corners that exist, on or above the bed', async () => {
    const model = (await unpack({ ...MAKING, mode: 'stripes', ams: true }))['3D/3dmodel.model'];
    for (const [, mesh] of model.matchAll(/<mesh>(.*?)<\/mesh>/gs)) {
      const corners = mesh.match(/<vertex /g)?.length ?? 0;
      const used = [...mesh.matchAll(/v[123]="(\d+)"/g)].map((m) => Number(m[1]));
      expect(used.reduce((a, b) => Math.max(a, b), 0)).toBe(corners - 1);
      for (const [, z] of mesh.matchAll(/z="(-?[\d.]+)"/g))
        expect(Number(z)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('STL and names', () => {
  it('holds every triangle', () => {
    const { mesh } = run.bodies[0];
    const stl = toStl(mesh);
    expect(new DataView(stl.buffer).getUint32(80, true)).toBe(mesh.indices.length / 3);
    expect(stl.length).toBe(84 + (50 * mesh.indices.length) / 3);
  });

  it('makes safe file names', () => {
    expect(fileName('Pont du Gard', 's')).toBe('marbleduct-pont-du-gard-s');
    expect(fileName('Анна', 'm')).toBe('marbleduct-анна-m');
    expect(fileName('Kyōto', 's', 14)).toBe('marbleduct-kyōto-s-14mm');
    expect(fileName(WORD, 'l')).toMatch(/^marbleduct-grüße-küsse-3-[0-9a-f]{4}-l$/);
    expect(fileName('../../etc/passwd', 's')).toMatch(/^marbleduct-etc-passwd-[0-9a-f]{4}-s$/);
    expect(fileName('🎉', 'm')).toMatch(/^marbleduct-run-[0-9a-f]{4}-m$/);
    expect(fileName('x'.repeat(300), 's')).toHaveLength('marbleduct--s'.length + 40);
  });

  it('gives different runs different names', () => {
    const words = ['Zoe', 'Zoë', 'C', 'C++', 'C#', 'a b', 'a-b', 'I you', 'I ♥ you', '🎉', '🎈'];
    expect(new Set(words.map((word) => fileName(word, 'm'))).size).toBe(words.length);
    expect(fileName(' pont  DU gard ', 's')).toBe(fileName('Pont du Gard', 's'));
  });
});
