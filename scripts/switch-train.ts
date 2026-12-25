/**
 * Touching marbles on the switch: npx tsx scripts/switch-train.ts [trials]
 * Env: MARBLE, RAMP=drop of the ramp ahead of the fork in mm, SPEEDS=mm/s,...
 */
import { downhill, line, type P } from '../src/core/curves.ts';
import { switchLanes } from '../src/core/flipper.ts';
import { buildRun, describe } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { SIZES, trackSpec } from '../src/core/params.ts';
import { measure, setWalls } from '../src/core/planner.ts';
import { DEFAULT_SURFACE, loadPhysics, MarbleWorld } from '../src/core/sim.ts';
import type { Piece, Plan } from '../src/core/types.ts';

await loadPhysics();
const k = await loadKernel();
const trials = Number(process.argv[2] ?? 24);
const t = trackSpec(Number(process.env.MARBLE ?? 16));
const from: P = { x: 90, y: 0, z: 30, h: Math.PI, k: 0 };
const below = line(from, 30, 0.057);
const lanes = switchLanes(below[below.length - 1], 1, 0.062, t);
const top = lanes.main[lanes.main.length - 1];
const above = line(top, 60, 0.057);
const pieces: Piece[] = [
  { kind: 'straight', chunks: [downhill(above)] },
  { kind: 'switch', chunks: [downhill(lanes.main)], lane: downhill(lanes.other), fork: lanes.fork },
  { kind: 'straight', chunks: [downhill(below)] },
];
const length = measure(pieces);
setWalls(pieces, t);
const end = above[above.length - 1];
const plan: Plan = {
  seed: 'bench',
  size: SIZES.m,
  track: t,
  pieces,
  start: { x: end.x, y: end.y, z: end.z, hopper: { x: end.x - 13, y: end.y } },
  finish: { x: 160, y: 0, r: 24 },
  length,
  drop: 5,
  score: 0,
};
const solid = describe(buildRun(k, plan));
const summary: string[] = [];
let score = 0;
for (const group of (process.env.GROUPS ?? '1,2,3').split(',').map(Number)) {
  for (const speed of (process.env.SPEEDS ?? '150,250,350,450').split(',').map(Number)) {
    let jammed = 0;
    let split = 0;
    let wrong = 0;
    for (let trial = 0; trial < trials; trial++) {
      const world = new MarbleWorld(solid.mesh, DEFAULT_SURFACE);
      world.addFlipper(lanes.fork, t, trial % 2 ? 1 : -1);
      const live = Array.from({ length: group }, (_, i) => {
        const radius = t.ball - 0.12 * ((i + trial) % 3);
        // Touching, or up to 6 mm apart.
        const x = end.x + 4 + (group - 1 - i) * (t.ball * 2 + (trial % 4) * 2);
        const m = world.addMarble(
          x,
          ((trial * 7) % 5) * 0.4 - 0.8,
          end.z - 0.057 * (x - end.x) + 0.4,
          radius,
        );
        const v = speed + ((trial * 11) % 7) * 6 - 18;
        m.body.setLinvel({ x: v / 10, y: 0, z: -0.0057 * v }, true);
        m.body.setAngvel({ x: 0, y: v / radius, z: 0 }, true);
        return { m, side: 0, still: 0, done: false };
      });
      for (let step = 0; step < 600 * 6 && live.some((o) => !o.done && o.still < 90); step++) {
        world.step();
        if (step % 10) continue;
        for (const o of live) {
          if (o.done) continue;
          const p = o.m.body.translation();
          const v = o.m.body.linvel();
          o.still = Math.hypot(v.x, v.y, v.z) * 10 < 6 ? o.still + 1 : 0;
          if (!o.side && p.x * 10 > lanes.fork.x + 15) o.side = Math.sign(p.y);
          if (p.x * 10 > 88 || p.z < 1.2) {
            o.done = true;
            world.removeMarble(o.m);
          }
        }
      }
      if (process.env.TRACE) {
        const q = world.flippers[0].rotation();
        const a = 2 * Math.atan2(q.z, q.w) - lanes.fork.h;
        console.log(
          `${group}@${speed} #${trial}`,
          live
            .map((o) => {
              if (o.done) return `done ${o.side}`;
              const p = o.m.body.translation();
              return `${(p.x * 10 - lanes.fork.x).toFixed(1)},${(p.y * 10).toFixed(1)},${(p.z * 10 - lanes.fork.z).toFixed(1)}`;
            })
            .join('  '),
          `flipper ${((Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI).toFixed(0)}`,
        );
      }
      if (live.some((o) => !o.done)) jammed++;
      else if (live[0].side !== (trial % 2 ? -1 : 1)) wrong++;
      else if (live.every((o, i) => i === 0 || o.side !== live[i - 1].side)) split++;
      world.free();
    }
    summary.push(`${group}@${speed}: ${jammed}/${wrong}/${split}`);
    score += (group === 1 ? 4 : 1) * (trials - split);
  }
}
console.log(
  `${String(score).padStart(4)} bad, jam/wrong/alternating of ${trials}  ${summary.join(' | ')}`,
);
