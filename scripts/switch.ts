/** Test bench for the switch: npx tsx scripts/switch.ts [marbles]. Env: MARBLE, OUT=mesh.json */
import { writeFileSync } from 'node:fs';
import { downhill, line, type P } from '../src/core/curves.ts';
import { buildFlipper, flipperSpec, switchLanes } from '../src/core/flipper.ts';
import { buildRun, describe, toMesh } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { SIZES, trackSpec } from '../src/core/params.ts';
import { measure, setWalls } from '../src/core/planner.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import { DEFAULT_SURFACE, loadPhysics, MarbleWorld } from '../src/core/sim.ts';
import type { Piece, Plan } from '../src/core/types.ts';

await loadPhysics();
const k = await loadKernel();
const count = Number(process.argv[2] ?? 12);
const t = trackSpec(Number(process.env.MARBLE ?? 16));
const from: P = { x: 90, y: 0, z: 30, h: Math.PI, k: 0 };
const below = line(from, 30, 0.057);
const lanes = switchLanes(below[below.length - 1], 1, 0.062, t);
const above = line(lanes.main[lanes.main.length - 1], 40, 0.057);
const pieces: Piece[] = [
  { kind: 'straight', chunks: [downhill(above)] },
  {
    kind: 'switch',
    chunks: [downhill(lanes.main)],
    lane: downhill(lanes.other),
    fork: lanes.fork,
  },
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
const check = checkPrint(solid.mesh);
console.log(
  `overhang ${check.worstOverhang.toFixed(1)} at ${check.worstAt?.map((x) => x.toFixed(0))}`,
  `floating ${check.floating.map((f) => `${f.at.map((x) => x.toFixed(0))}+${f.height.toFixed(1)}`).join(' ')}`,
  `bodies ${solid.bodies}`,
);
if (process.env.OUT) {
  const flipper = toMesh(buildFlipper(k, t));
  const dump = (m: typeof flipper) => ({ p: [...m.positions], i: [...m.indices] });
  writeFileSync(
    process.env.OUT,
    JSON.stringify({
      run: dump(solid.mesh),
      flipper: dump(flipper),
      fork: lanes.fork,
      swing: flipperSpec(t).swing,
    }),
  );
}
for (const [name, surface, gap, radius] of [
  ['one at a time', DEFAULT_SURFACE, 1.6, t.ball],
  ['close behind', DEFAULT_SURFACE, 0.35, t.ball],
  ['slippery', { friction: 0.15, restitution: 0.3, rolling: 0.006 }, 0.9, t.ball],
  ['rough', { friction: 0.6, restitution: 0.2, rolling: 0.02 }, 0.9, t.ball],
  ['small', DEFAULT_SURFACE, 0.9, t.ball - 0.5],
  ['large', DEFAULT_SURFACE, 0.9, t.ball + 0.4],
] as const) {
  const world = new MarbleWorld(solid.mesh, surface);
  world.addFlipper(lanes.fork, t);
  let sides = '';
  let stuck = 0;
  const where: string[] = [];
  const live: {
    m: ReturnType<MarbleWorld['addMarble']>;
    side: string;
    still: number;
    age: number;
  }[] = [];
  let made = 0;
  let slowest = 0;
  for (let step = 0; step < 600 * (count * gap + 12); step++) {
    if (made < count && step >= made * gap * 600) {
      const wobble = ((made * 7) % 5) - 2;
      live.push({
        m: world.addMarble(end.x + 2, end.y + wobble * 0.5, end.z + 1, radius),
        side: '',
        still: 0,
        age: 0,
      });
      made++;
    }
    world.step();
    if (step % 10) continue;
    for (const o of [...live]) {
      const p = o.m.body.translation();
      const v = o.m.body.linvel();
      const speed = Math.hypot(v.x, v.y, v.z) * 10;
      o.age += 1 / 60;
      o.still = speed < 6 ? o.still + 1 : 0;
      const past = p.x * 10 > lanes.fork.x + 15;
      if (!o.side && past) o.side = p.y > 0 ? 'L' : 'R';
      const done = p.x * 10 > 88 || p.z < 1.2;
      if (done || o.still > 90) {
        if (!done) {
          stuck++;
          where.push(`${(p.x * 10 - lanes.fork.x).toFixed(0)},${(p.y * 10).toFixed(0)}`);
        }
        sides += p.z < 1.2 ? 'x' : o.side || '?';
        slowest = Math.max(slowest, o.age);
        world.removeMarble(o.m);
        live.splice(live.indexOf(o), 1);
      }
    }
    if (process.env.TRACE && step % 30 === 0 && live[0] && step < 1800) {
      const p = live[0].m.body.translation();
      console.log(
        `${(step / 600).toFixed(2)} s  x ${(p.x * 10 - lanes.fork.x).toFixed(1)} y ${(p.y * 10).toFixed(1)} z ${(p.z * 10 - lanes.fork.z).toFixed(1)}  flipper ${angle(world).toFixed(1)}`,
      );
    }
    if (made === count && live.length === 0) break;
  }
  const swaps = [...sides].filter((c, i) => i > 0 && c !== sides[i - 1]).length;
  console.log(
    `${name.padEnd(14)} ${sides}  alternated ${swaps}/${sides.length - 1}, stuck ${stuck}, slowest ${slowest.toFixed(1)} s ${where.slice(0, 4).join(' ')}`,
  );
  world.free();
}

function angle(world: MarbleWorld): number {
  const q = world.flippers[0].rotation();
  const a = 2 * Math.atan2(q.z, q.w) - lanes.fork.h;
  return (Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI;
}
