import { writeFileSync } from 'node:fs';
import { buildRun, describe } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { type FixedSize, SIZES, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { checkPrint } from '../src/core/printcheck.ts';

const [from, to] = (process.argv[2] ?? '0-8').split('-').map(Number);
const sizes = (process.argv[3] ?? 's,m,l').split(',') as FixedSize[];
const k = await loadKernel();
for (const id of sizes) {
  for (let i = from; i < to; i++) {
    const plan = planRun(`seed ${i}`, SIZES[id], trackSpec());
    if (!plan) continue;
    const t0 = performance.now();
    const m = buildRun(k, plan);
    const ms = performance.now() - t0;
    const d = describe(m);
    const c = checkPrint(d.mesh);
    console.log(
      id,
      i,
      plan.pieces.map((p) => p.kind.slice(0, 2)).join(' '),
      '| ms',
      ms.toFixed(0),
      'tri',
      d.mesh.indices.length / 3,
      'cm3',
      (d.volume / 1000).toFixed(0),
      'size',
      d.size.map((x) => x.toFixed(0)).join('x'),
      'bodies',
      d.bodies,
      m.status(),
      '| over',
      c.overhang.toFixed(1),
      'worst',
      c.worstOverhang.toFixed(1),
      c.worstAt?.map((x) => x.toFixed(0)).join(','),
      'float',
      c.floating.length,
      c.floating
        .slice(0, 4)
        .map((p) => `${p.at.map((x) => x.toFixed(0)).join(',')}+${p.height.toFixed(1)}`)
        .join(' '),
      '| parts',
      m
        .decompose()
        .map((x) => {
          const b = x.boundingBox();
          return `${x.volume().toFixed(0)}@${b.min.map((q) => q.toFixed(0))}..${b.max.map((q) => q.toFixed(0))}`;
        })
        .slice(1, 4)
        .join(' '),
    );
    if (process.argv[4])
      writeFileSync(
        process.argv[4],
        JSON.stringify({ p: [...d.mesh.positions], i: [...d.mesh.indices] }),
      );
    m.delete();
  }
}
