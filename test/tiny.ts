/** Runs of a size that the page no longer has. Some of its words are the only ones known for a flaw. */
import { alone } from '../src/core/crew.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { MAKING } from '../src/core/make.ts';
import { type SizeSpec, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { loadPhysics } from '../src/core/sim.ts';
import type { Zone } from '../src/core/split.ts';
import { grow, type Stage } from '../src/core/storey.ts';

export const TINY: SizeSpec = {
  id: 's',
  seed: 's',
  footprint: 172,
  height: 128,
  most: 1,
  funnel: 34,
  funnels: 84,
  worth: 3.3,
};

export async function growTiny(
  word: string,
  colours: (zones: Zone[]) => readonly number[] = (zones) => zones.map(() => 0),
  onStage?: (stage: Stage) => void,
  marble = 16,
) {
  const [k] = await Promise.all([loadKernel(), loadPhysics()]);
  const track = trackSpec(marble);
  return grow(k, {
    size: TINY,
    track,
    text: word,
    plan: (attempt) => planRun(word, TINY, track, attempt),
    whole: true,
    making: MAKING,
    colours,
    onStage,
    crew: alone(k),
    hands: 1,
    checkpoint: async () => {},
  });
}
