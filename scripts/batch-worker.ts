import { parentPort } from 'node:worker_threads';
import { generate, type Stage } from '../src/core/generate.ts';
import type { SizeId } from '../src/core/params.ts';

parentPort?.on('message', async ({ seed, size }: { seed: string; size: SizeId }) => {
  const t0 = performance.now();
  const rejections: string[] = [];
  let repairs = 0;
  let last = '';
  try {
    const run = await generate(seed, {
      size,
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
    parentPort?.postMessage({
      seed,
      size,
      ok: true,
      rejections,
      repairs,
      ms: performance.now() - t0,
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
