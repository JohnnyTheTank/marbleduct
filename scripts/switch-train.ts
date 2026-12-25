/**
 * Test bench for the switch with marbles that touch each other or nearly do:
 * npx tsx scripts/switch-train.ts [trials]. Env: MARBLE, GROUPS=1,2,3,5, SPEEDS=150,300,450 in mm/s
 */
import { DEFAULT_SURFACE } from '../src/core/sim.ts';
import { SwitchTrack, switchBench } from './switch-bench.ts';

const trials = Number(process.argv[2] ?? 24);
const numbers = (text: string) => text.split(',').map(Number);
const bench = await switchBench(Number(process.env.MARBLE ?? 16));
const { ball } = bench.t;
let bad = 0;
const summary: string[] = [];
for (const group of numbers(process.env.GROUPS ?? '1,2,3,5')) {
  for (const speed of numbers(process.env.SPEEDS ?? '150,300,450')) {
    let jammed = 0;
    let alternating = 0;
    for (let trial = 0; trial < trials; trial++) {
      const side = trial % 2 ? 1 : -1;
      const track = new SwitchTrack(bench, DEFAULT_SURFACE, side);
      // Touching, or up to 6 mm apart.
      const pitch = ball * 2 + (trial % 4) * 2;
      for (let i = 0; i < group; i++)
        track.add(
          ball - 0.12 * ((i + trial) % 3),
          4 + (group - 1 - i) * pitch,
          ((trial * 7) % 5) * 0.4 - 0.8,
          speed + ((trial * 11) % 7) * 6 - 18,
        );
      while (track.rolling) track.advance();
      const { travellers } = track;
      if (travellers.some((o) => o.state !== 'through')) jammed++;
      // The first marble takes the lane that is open, the next ones take turns.
      else if (travellers.every((o, i) => o.side === (i % 2 ? side : -side))) alternating++;
      track.world.free();
    }
    bad += trials - alternating;
    summary.push(`${group}@${speed}: ${jammed}/${alternating}`);
  }
}
console.log(`${bad} bad, jammed/alternating of ${trials}  ${summary.join(' | ')}`);
