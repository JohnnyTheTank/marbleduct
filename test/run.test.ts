import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { estimatePrint } from '../src/core/estimate.ts';
import { exportParts, to3mf, toStl } from '../src/core/export.ts';
import { generate, type MarbleRun } from '../src/core/generate.ts';
import { fileName } from '../src/core/names.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import { missingLetters } from '../src/core/sign.ts';
import { rollMarble } from '../src/core/sim.ts';
import { TRIALS } from '../src/core/stress.ts';
import { testPiece } from '../src/core/testpiece.ts';
import { box, join, openEdges } from './shapes.ts';

const WORD = 'Grüße & <Küsse> "3"';
let run: MarbleRun;
beforeAll(async () => {
  run = await generate(WORD, { size: 'l' });
}, 60_000);

describe('a finished run', () => {
  it('is one watertight solid on the bed', () => {
    expect(run.solid.bodies).toBe(1);
    expect(run.solid.volume).toBeGreaterThan(50_000);
    expect(run.solid.min[2]).toBeCloseTo(0, 5);
    expect(openEdges(run.solid.mesh)).toBe(0);
    expect(openEdges(run.parts.run)).toBe(0);
    expect(openEdges(run.parts.letters ?? run.parts.run)).toBe(0);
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
    const { outcome } = rollMarble(join(run.solid.mesh, plug), run.plan);
    expect(outcome).not.toBe('finished');
  });
});

describe('the print estimate', () => {
  // Filament as Bambu Studio's slicer counted it, two walls and 15 % infill.
  it('knows the filament of the test piece', async () => {
    const { parts } = await testPiece(16);
    const { grams, hours } = estimatePrint(parts);
    expect(Math.abs(grams / 29.76 - 1)).toBeLessThan(0.06);
    expect(Math.abs(hours / 1.42 - 1)).toBeLessThan(0.15);
  });

  it('knows the filament of a run', async () => {
    const { parts } = await generate('Pont du Gard', { size: 's' });
    expect(Math.abs(estimatePrint(parts).grams / 132.2 - 1)).toBeLessThan(0.03);
  });
});

describe('the sign', () => {
  // The seams between these letters once passed for parts that start in mid-air.
  it('never gets a run rejected', async () => {
    const run = await generate('MERRY CHRISTMAS EVERYONE', { size: 's' });
    expect(run.rejected).toBe(0);
    expect(run.missing).toEqual([]);
  });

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
      await generate(word, {
        size: 's',
        onStage: (s) => {
          if (s.id === 'rejected') rejected.push(s.reason);
        },
      });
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
});

describe('3MF', () => {
  const unpack = () => {
    const files = unzipSync(
      to3mf(exportParts(WORD, run.parts, ['#F2B632', '#1F3FA8']), {
        title: WORD,
        description: 'a "test" with a bell\u0007',
      }),
    );
    return Object.fromEntries(Object.entries(files).map(([n, d]) => [n, strFromU8(d)]));
  };

  it('is well-formed, whatever the word', () => {
    const files = unpack();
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

  it('keeps the letters on their desk and the flipper apart', () => {
    const model = unpack()['3D/3dmodel.model'];
    const objects = [...model.matchAll(/<components>(.*?)<\/components>/g)].map(
      ([, inside]) => inside.match(/<component /g)?.length,
    );
    expect(objects).toEqual(run.parts.flipper ? [2, 1] : [2]);
    expect(model.match(/<item /g)).toHaveLength(objects.length);
  });

  it('only uses corners that exist, on or above the bed', () => {
    const model = unpack()['3D/3dmodel.model'];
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
  it('holds every triangle of every part', () => {
    const parts = exportParts(WORD, run.parts, ['#F2B632', '#1F3FA8']);
    const stl = toStl(parts);
    const triangles = parts.reduce((n, p) => n + p.mesh.indices.length / 3, 0);
    expect(new DataView(stl.buffer).getUint32(80, true)).toBe(triangles);
    expect(stl.length).toBe(84 + 50 * triangles);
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
