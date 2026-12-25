import { SIZES, type SizeId, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';

const n = Number(process.argv[2] ?? 40);
for (const id of ['s', 'm', 'l', 'xxl'] as SizeId[]) {
  let ok = 0;
  let len = 0;
  const kinds: Record<string, number> = {};
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const p = planRun(`seed ${i}`, SIZES[id], trackSpec());
    if (!p) continue;
    ok++;
    len += p.length;
    for (const k of new Set(p.pieces.map((x) => x.kind))) kinds[k] = (kinds[k] ?? 0) + 1;
  }
  console.log(
    id,
    `${ok}/${n}`,
    'len',
    Math.round(len / ok),
    'ms/plan',
    ((performance.now() - t0) / n).toFixed(1),
    kinds,
  );
}
