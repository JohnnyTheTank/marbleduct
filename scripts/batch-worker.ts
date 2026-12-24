import { parentPort } from 'node:worker_threads';
import { buildRun, toMesh } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { SIZES, type SizeId, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { loadPhysics, rollMarble } from '../src/core/sim.ts';

const k = await loadKernel();
await loadPhysics();
parentPort?.on('message', ({ seed, size }: { seed: string; size: SizeId }) => {
  const plan = planRun(seed, SIZES[size], trackSpec());
  if (!plan) return parentPort?.postMessage({ seed, size, outcome: 'noplan' });
  const t0 = performance.now();
  const solid = buildRun(k, plan, { windows: false });
  const mesh = toMesh(solid);
  solid.delete();
  const t1 = performance.now();
  const r = rollMarble(mesh, plan, {});
  const t2 = performance.now();
  let where = '';
  for (const p of plan.pieces) {
    const last = p.chunks[p.chunks.length - 1];
    where = p.kind;
    if (last[last.length - 1].s >= r.s) break;
  }
  parentPort?.postMessage({
    seed,
    size,
    outcome: r.outcome,
    where,
    time: r.time,
    top: r.topSpeed,
    length: plan.length,
    at: r.at.map(Math.round),
    kinds: plan.pieces.map((p) => p.kind),
    buildMs: t1 - t0,
    simMs: t2 - t1,
  });
});
