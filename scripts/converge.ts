/** Development check: does a finer mesh or a smaller time step change how long a marble takes? */
import { buildRun, toMesh } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { SIZES, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { loadPhysics, rollMarble } from '../src/core/sim.ts';
import type { Plan, Sample } from '../src/core/types.ts';

const k = await loadKernel();
await loadPhysics();
const t = trackSpec();
const straight = (length: number, grade: number): Plan => {
  const samples: Sample[] = [];
  const n = Math.round(length / 2.5);
  for (let i = 0; i <= n; i++) {
    const s = (length * i) / n;
    samples.push({
      x: -length / 2 + s,
      y: 0,
      z: t.low + grade * (length - s),
      h: 0,
      k: 0,
      wl: 1.6,
      wr: 1.6,
      s,
    });
  }
  return {
    seed: 'x',
    size: SIZES.l,
    track: t,
    pieces: [{ kind: 'straight', chunks: [samples] }],
    start: { x: -length / 2, y: 0, z: samples[0].z, hopper: { x: -length / 2, y: 0 } },
    finish: { x: length / 2 + 20, y: 0, r: 24 },
    length,
    drop: 0,
    score: 0,
  };
};
const plan = straight(600, 0.06);
const mesh = toMesh(buildRun(k, plan, { windows: false }));
const r = rollMarble(mesh, plan, {
  record: true,
  surface: { friction: 0.35, restitution: 0.3, rolling: 0.012 },
});
const p = r.path!;
const at = (time: number) => p[Math.round(time * 60) * 3];
// Constant acceleration between two moments: compare with 5/7 g (sin - c cos).
const [t0, t1, t2] = [0.6, 1.0, 1.4];
const a = (at(t2) - 2 * at(t1) + at(t0)) / (t1 - t0) ** 2;
console.log(
  'straight channel: acceleration',
  a.toFixed(1),
  'expected',
  ((5 / 7) * 9810 * (0.06 - 0.012)).toFixed(1),
  r.outcome,
);
for (const refine of [1, 2, 4]) {
  const times: number[] = [];
  for (let i = 0; i < 6; i++) {
    const q = planRun(`seed ${i}`, SIZES.m, t)!;
    if (refine > 1)
      for (const piece of q.pieces) piece.chunks = piece.chunks.map((c) => densify(c, refine));
    const m = buildRun(k, q, { windows: false });
    times.push(rollMarble(toMesh(m), q).time);
    m.delete();
  }
  console.log(
    'refine',
    refine,
    times.map((x) => x.toFixed(2)).join(' '),
    'mean',
    (times.reduce((x, y) => x + y) / times.length).toFixed(2),
  );
}
function densify(c: Sample[], n: number): Sample[] {
  const out: Sample[] = [c[0]];
  for (let i = 1; i < c.length; i++) {
    const [u, v] = [c[i - 1], c[i]];
    for (let j = 1; j <= n; j++) {
      const f = j / n;
      const h = u.h + (v.h - u.h) * f;
      const mix = (x: number, y: number) => x + (y - x) * f;
      let [x, y] = [mix(u.x, v.x), mix(u.y, v.y)];
      if (v.k !== 0 && Math.abs(v.h - u.h) > 1e-6) {
        // Stay on the arc.
        const R = 1 / v.k;
        const [cx, cy] = [u.x - Math.sin(u.h) * R, u.y + Math.cos(u.h) * R];
        x = cx + Math.sin(h) * R;
        y = cy - Math.cos(h) * R;
      }
      out.push({
        ...v,
        x,
        y,
        z: mix(u.z, v.z),
        h,
        wl: mix(u.wl, v.wl),
        wr: mix(u.wr, v.wr),
        s: mix(u.s, v.s),
      });
    }
  }
  return out;
}
