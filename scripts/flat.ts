/** Development helper: lists the flat ceilings of a run. */
import { buildRun, describe } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { type FixedSize, SIZES, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';

const [seed, size] = process.argv.slice(2);
const k = await loadKernel();
const plan = planRun(seed, SIZES[size as FixedSize], trackSpec())!;
const { positions: v, indices } = describe(buildRun(k, plan)).mesh;
const rows: string[] = [];
for (let i = 0; i < indices.length; i += 3) {
  const [a, b, c] = [0, 1, 2].map((j) => [0, 1, 2].map((q) => v[indices[i + j] * 3 + q]));
  const u = b.map((x, j) => x - a[j]);
  const w = c.map((x, j) => x - a[j]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const len = Math.hypot(...n);
  if (n[2] / len < -0.766 && Math.min(a[2], b[2], c[2]) > 0.05 && len / 2 > 3)
    rows.push(
      `${(len / 2).toFixed(1)} nz ${(n[2] / len).toFixed(2)} ${[a, b, c].map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' ')}`,
    );
}
console.log(
  plan.start,
  plan.pieces.filter((p) => p.funnel).map((p) => p.funnel),
);
console.log(rows.slice(0, 14).join('\n'));
