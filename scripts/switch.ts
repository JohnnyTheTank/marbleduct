/** Test bench for the switch, one marble after the other: npx tsx scripts/switch.ts [marbles]. Env: MARBLE */
import { checkPrint } from '../src/core/printcheck.ts';
import { DEFAULT_SURFACE } from '../src/core/sim.ts';
import { SwitchTrack, switchBench } from './switch-bench.ts';

const count = Number(process.argv[2] ?? 12);
const bench = await switchBench(Number(process.env.MARBLE ?? 16));
const { solid, t } = bench;
const check = checkPrint(solid.mesh);
console.log(
  `overhang ${check.worstOverhang.toFixed(1)}`,
  `floating ${check.floating.map((f) => `${f.at.map((x) => x.toFixed(0))}+${f.height.toFixed(1)}`).join(' ') || 'nothing'}`,
  `bodies ${solid.bodies}`,
);
for (const [name, surface, gap, radius] of [
  ['one at a time', DEFAULT_SURFACE, 1.6, t.ball],
  ['close behind', DEFAULT_SURFACE, 0.35, t.ball],
  ['slippery', { friction: 0.15, restitution: 0.3, rolling: 0.006 }, 0.9, t.ball],
  ['rough', { friction: 0.6, restitution: 0.2, rolling: 0.02 }, 0.9, t.ball],
  ['small', DEFAULT_SURFACE, 0.9, t.ball - 0.5],
  ['large', DEFAULT_SURFACE, 0.9, t.ball + 0.4],
] as const) {
  const track = new SwitchTrack(bench, surface);
  let made = 0;
  for (let time = 0; made < count || track.rolling; time += 1 / 60) {
    if (made < count && time >= made * gap) track.add(radius, 2, (((made++ * 7) % 5) - 2) * 0.5);
    track.advance();
  }
  const sides = track.travellers.map((o) =>
    o.state === 'through' ? (o.side > 0 ? 'L' : 'R') : o.state === 'lost' ? 'x' : '?',
  );
  const swaps = sides.filter((c, i) => i > 0 && c !== sides[i - 1]).length;
  const slowest = Math.max(...track.travellers.map((o) => o.age));
  console.log(
    `${name.padEnd(14)} ${sides.join('')}  alternated ${swaps}/${count - 1}, slowest ${slowest.toFixed(1)} s`,
  );
  track.world.free();
}
