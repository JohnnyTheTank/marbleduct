/** Test bench for the funnels, counts jams of marbles that circle together: npx tsx scripts/funnel.ts [trials] */
import { Crowd } from '../src/core/crowd.ts';
import { buildRun, describe } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { SIZES, trackSpec } from '../src/core/params.ts';
import { funnelSurface, planRun } from '../src/core/planner.ts';
import { createRng } from '../src/core/rng.ts';
import { loadPhysics } from '../src/core/sim.ts';

await loadPhysics();
const k = await loadKernel();
const trials = Number(process.argv[2] ?? 60);
const track = trackSpec(Number(process.env.MARBLE ?? 16));
const rng = createRng('funnel');
const benches = [];
for (let i = 0; benches.length < 4; i++) {
  const plan = planRun(`seed ${i}`, SIZES.s, track, 0);
  const f = plan?.pieces.find((p) => p.funnel)?.funnel;
  if (plan && f) benches.push({ plan, f, mesh: describe(buildRun(k, plan)).mesh });
}
const line: string[] = [];
for (const count of [1, 2, 3, 4]) {
  let jams = 0;
  let time = 0;
  for (let n = 0; n < trials; n++) {
    const { plan, f, mesh } = benches[n % benches.length];
    const crowd = new Crowd(mesh, {
      marble: track.ball * 2,
      start: plan.start,
      finish: plan.finish,
      forks: [],
    });
    const turn = n % 8 < 4 ? 1 : -1;
    const first = rng.range(0, 6.283);
    for (let i = 0; i < count; i++) {
      const a = first + (i / count) * 6.283 + rng.range(-0.3, 0.3);
      const d = f.r - track.ball - rng.range(1, 5);
      const m = crowd.drop();
      const z = f.z + funnelSurface(d, f.hole) + track.ball + 1;
      const { body } = m.marble;
      const v = rng.range(15, 45) * turn;
      body.setTranslation(
        { x: (f.cx + Math.cos(a) * d) / 10, y: (f.cy + Math.sin(a) * d) / 10, z: z / 10 },
        true,
      );
      body.setLinvel({ x: -Math.sin(a) * v, y: Math.cos(a) * v, z: 0 }, true);
    }
    let t = 0;
    while (t < 15) {
      crowd.advance(30);
      t += 0.05;
      for (const m of [...crowd.marbles])
        if (Math.hypot(m.x - f.cx, m.y - f.cy) > f.r + 4 || m.z < f.exitZ - 25) crowd.remove(m);
      if (crowd.marbles.length === 0 || crowd.marbles.every((m) => m.still > 1)) break;
    }
    if (crowd.marbles.length > 0) jams++;
    else time += t;
    crowd.free();
  }
  line.push(
    `${count}: ${jams}/${trials} jams, ${(time / Math.max(1, trials - jams)).toFixed(1)} s`,
  );
}
console.log(line.join(' | '));
