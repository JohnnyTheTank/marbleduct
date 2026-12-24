/** Development check: cost of simulating many marbles at once, for different time steps. */
import RAPIER from '@dimforge/rapier3d-compat';
import { generate } from '../src/core/generate.ts';
import { MarbleWorld } from '../src/core/sim.ts';

const run = await generate('crowd', { size: 'l' });
void RAPIER;
for (const hz of [600, 360, 240]) {
  for (const count of [1, 20, 60, 120]) {
    const w = new MarbleWorld(run.solid.mesh);
    w.world.timestep = 1 / hz;
    const { start } = run.plan;
    let added = 0;
    let out = 0;
    const t0 = performance.now();
    const seconds = 4;
    for (let i = 0; i < seconds * hz; i++) {
      if (added < count && i % Math.ceil(hz * 0.03) === 0) {
        w.addMarble(
          start.x + ((added * 7) % 13) - 6,
          start.y + ((added * 5) % 11) - 5,
          start.z + 26 + (added % 6) * 17,
          8,
        );
        added++;
      }
      w.step();
    }
    const ms = performance.now() - t0;
    for (const m of w.marbles) {
      const p = m.body.translation();
      const x = p.x * 10,
        y = p.y * 10;
      if (p.z < 1.2 && Math.hypot(x - run.plan.finish.x, y - run.plan.finish.y) > 27) out++;
    }
    console.log(
      `${hz} Hz`,
      added,
      'marbles',
      (ms / seconds).toFixed(0),
      'ms per second',
      'spilled',
      out,
    );
    w.free();
  }
}
