import { parentPort } from 'node:worker_threads';
import { generate, type Stage } from '../src/core/generate.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { MAKING, type Mode } from '../src/core/make.ts';
import { paint } from '../src/core/paint.ts';
import type { SizeId } from '../src/core/params.ts';
import { printsOf } from '../src/core/prints.ts';
import { fitErrors } from '../test/fit.ts';

const HEXES = [
  '#ffffff',
  '#ff6a13',
  '#0a2989',
  '#00ae42',
  '#f4ee2a',
  '#c12e1f',
  '#5e43b7',
  '#000000',
];

interface Job {
  seed: string;
  /** With the seconds behind it for xxl. */
  size: string;
  mode: Mode;
  colours: number;
  base: boolean;
  bed: number;
}

parentPort?.on('message', async ({ seed, size, mode, colours, base, bed }: Job) => {
  const making = { ...MAKING, mode, base, bed };
  const hexes = HEXES.slice(0, colours);
  const share = (zones: { kind: Parameters<typeof paint>[0][number] }[]) =>
    paint(
      zones.map((z) => z.kind),
      hexes,
      'kind',
      seed,
    );
  const t0 = performance.now();
  const rejections: string[] = [];
  let repairs = 0;
  let last = '';
  try {
    const seconds = Number(/^xxl(\d+)/.exec(size)?.[1] ?? 8);
    const run = await generate(seed, {
      size: (size.startsWith('xxl') ? 'xxl' : size) as SizeId,
      seconds,
      making,
      colours: share,
      onStage: (s: Stage) => {
        if (s.id === 'checked') {
          repairs += s.repairs;
          last = s.check.floating
            .map((f) => `${f.at.map(Math.round)}+${f.height.toFixed(1)}`)
            .join(' ');
        }
        if (s.id === 'rejected')
          rejections.push(s.reason === 'floating' ? `floating ${last}` : s.reason);
      },
    });
    const d = run.solid;
    const ms = performance.now() - t0;
    const prints = printsOf(run.bodies, share(run.zones), making, colours);
    run.maker.free();
    // Whether the parts are whole, fit into each other and come off again.
    const misfits = mode === 'parts' ? fitErrors(await loadKernel(), run.bodies) : [];
    parentPort?.postMessage({
      seed,
      size,
      ok: true,
      rejections,
      repairs,
      ms,
      parts: run.bodies.length,
      prints: prints.length,
      misfits,
      large: prints.filter((p) => !p.fits).length,
      length: run.plan.length,
      time: run.report.trials[0].result.time,
      top: Math.max(...run.report.trials.map((t) => t.result.topSpeed)),
      volume: d.volume / 1000,
      dims: d.size,
      triangles: d.mesh.indices.length / 3,
      bodies: d.bodies,
      overhang: run.check.worstOverhang,
      floating: run.check.floating[0]?.height ?? 0,
      kinds: run.plan.pieces.map((p) => p.kind),
    });
  } catch (e) {
    parentPort?.postMessage({
      seed,
      size,
      ok: false,
      rejections,
      repairs,
      error: String(e),
      ms: performance.now() - t0,
    });
  }
});
