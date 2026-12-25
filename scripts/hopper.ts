/** Test bench for the hopper alone, counts jams: [MARBLE=16] [COUNTS=2,3] npx tsx scripts/hopper.ts [trials] */
import { writeFileSync } from 'node:fs';
import { Crowd } from '../src/core/crowd.ts';
import { buildRun, describe } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { SIZES, trackSpec } from '../src/core/params.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import { createRng } from '../src/core/rng.ts';
import { loadPhysics } from '../src/core/sim.ts';
import type { Plan, Sample } from '../src/core/types.ts';

await loadPhysics();
const k = await loadKernel();
const trials = Number(process.argv[2] ?? 60);
const track = trackSpec(Number(process.env.MARBLE ?? 16));
const slope = Number(process.env.GRADE ?? 0.057);
const line: Sample[] = [];
for (let s = 0; s <= 90; s += 2.5)
  line.push({
    x: s - 30,
    y: 0,
    z: 40 - (s < 40 ? s * slope : 40 * slope + (s - 40) * 0.057),
    h: 0,
    k: 0,
    wl: 7,
    wr: 7,
    s,
  });
const plan: Plan = {
  seed: 'bench',
  size: SIZES.m,
  track,
  pieces: [{ kind: 'straight', chunks: [line] }],
  start: { x: -30, y: 0, z: 40, hopper: { x: -30 - (track.hopper.radius - track.rc), y: 0 } },
  finish: { x: 200, y: 0, r: 24 },
  length: 90,
  drop: 5,
  score: 0,
};
const solid = describe(buildRun(k, plan));
const check = checkPrint(solid.mesh);
console.log(
  'overhang',
  check.worstOverhang.toFixed(1),
  'floating',
  check.floating.length,
  'volume',
  (solid.volume / 1000).toFixed(1),
);
if (process.env.OUT)
  writeFileSync(
    process.env.OUT,
    JSON.stringify({ p: [...solid.mesh.positions], i: [...solid.mesh.indices] }),
  );
const rng = createRng('hopper');
// Marbles fall in pairs of the same height, side by side: the worst way to pour them in.
for (const count of (process.env.COUNTS ?? '1,2,3,5').split(',').map(Number)) {
  let jams = 0;
  let lost = 0;
  let time = 0;
  for (let n = trials; n > 0; n--) {
    const crowd = new Crowd(solid.mesh, {
      marble: track.ball * 2,
      start: plan.start,
      finish: plan.finish,
      forks: [],
    });
    const side = track.ball + 0.3;
    for (let i = 0; i < count; i += 2) {
      const a = rng.range(0, 6.283);
      const height = track.hopper.height + 9 + 9 * i;
      const [x, y] = [Math.cos(a) * side, Math.sin(a) * side];
      crowd.drop(x, y, height);
      if (i + 1 < count) crowd.drop(-x, -y, height);
    }
    let over = 0;
    let t = 0;
    while (t < 10) {
      crowd.advance(30);
      t += 0.05;
      for (const m of [...crowd.marbles]) {
        const out = m.z < 26;
        if (out) over++;
        if (out || (m.x > 40 && m.z > 25)) crowd.remove(m);
      }
      if (crowd.marbles.length === 0 || crowd.marbles.every((m) => m.still > 1)) break;
    }
    if (crowd.marbles.length > 0) jams++;
    else time += t;
    lost += over;
    crowd.free();
  }
  console.log(
    `${count} marbles: jams ${jams}/${trials}, over the edge ${lost}/${count * trials}, ${(time / Math.max(1, trials - jams)).toFixed(1)} s`,
  );
}
