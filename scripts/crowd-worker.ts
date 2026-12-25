import { parentPort } from 'node:worker_threads';
import { Crowd } from '../src/core/crowd.ts';
import { generate } from '../src/core/generate.ts';
import { standing } from '../src/core/make.ts';

parentPort?.on('message', async ({ seed, size }) => {
  const run = await generate(seed, { size });
  const { plan, bodies, maker } = run;
  const mesh = standing(bodies);
  maker.free();
  const forks = plan.pieces.flatMap((p) => p.fork ?? []);
  const course = { marble: plan.track.ball * 2, start: plan.start, finish: plan.finish, forks };
  const funnels = plan.pieces.flatMap((p) => (p.funnel ? [p.funnel] : []));
  const out: any[] = [];
  for (const [name, together, count] of [
    ['pair', 2, 2],
    ['handful', 5, 5],
    ['stream', 0, 24],
  ] as const) {
    const crowd = new Crowd(mesh, course);
    for (let i = 0; i < together; i++)
      crowd.drop(i % 2 ? -8 : 8, ((i * 5) % 9) - 4, 26 + 17 * (i >> 1));
    if (!together) crowd.waiting = count;
    let t = 0;
    for (; t < 40 && crowd.arrived + crowd.spilled < count; t += 0.05) {
      crowd.advance(30);
      // The finish bowl holds about seven marbles; somebody has to take them out.
      for (const m of [...crowd.marbles])
        if (m.state !== 'rolling' && m.done > 0.8) crowd.remove(m);
      if (crowd.waiting === 0 && crowd.marbles.every((m) => m.state !== 'rolling' || m.still > 3))
        break;
      if (!together && crowd.marbles.some((m) => m.still > 3 && m.state === 'rolling')) break;
    }
    const stuck = crowd.marbles
      .filter((m) => m.state === 'rolling' && m.still > 1)
      .map((m) => {
        if (Math.hypot(m.x - plan.start.x, m.y - plan.start.y) < 32 && m.z > plan.start.z - 2)
          return 'hopper';
        if (
          funnels.some((f) => Math.hypot(m.x - f.cx, m.y - f.cy) < f.r && Math.abs(m.z - f.z) < 25)
        )
          return 'funnel';
        if (forks.some((f) => Math.hypot(m.x - f.x, m.y - f.y) < 50 && Math.abs(m.z - f.z) < 14))
          return 'switch';
        return 'track';
      });
    out.push({
      name,
      count,
      arrived: crowd.arrived,
      spilled: crowd.spilled,
      t,
      stuck: [...new Set(stuck)],
    });
    crowd.free();
  }
  parentPort?.postMessage({ seed, size, out });
});
