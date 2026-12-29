/** From a word to a run that is planned, built, checked for printing and proven by simulation. */

import { alone, type Crew } from './crew.ts';
import { loadKernel } from './kernel.ts';
import { MAKING, type Making } from './make.ts';
import { SECONDS, SIZES, type SizeId, trackSpec, USUAL } from './params.ts';
import { planRun } from './planner.ts';
import { MAX_WORD, normalizeSeed } from './rng.ts';
import { missingLetters } from './sign.ts';
import { loadPhysics } from './sim.ts';
import type { Zone } from './split.ts';
import { CancelledError, grow, NoRunError, type Stage, type Storey } from './storey.ts';
import { buildTower, type Tower } from './tower.ts';

export { CancelledError, NoRunError, type Parts, type Stage } from './storey.ts';

export interface GenerateOptions {
  size?: SizeId;
  /** How long a marble rolls, only for size XXL. */
  seconds?: number;
  /** Marble diameter in mm. */
  marble?: number;
  /** What is made of the run, and the number of the colour of every slot. Asked when it is time. */
  making?: Making | (() => Making);
  colours?: (zones: Zone[]) => readonly number[];
  /** Where the browser build finds the geometry kernel. */
  kernelUrl?: string;
  /** With the storey that is being worked on, if there is more than one. */
  onStage?: (stage: Stage, storey?: { n: number; of: number }) => void;
  /** Who does the heavy jobs, and how many at the same time. */
  crew?: Crew;
  hands?: number;
  /** Asked between the stages; true ends the work early with a `CancelledError`. */
  cancelled?: () => Promise<boolean>;
}

export interface MarbleRun extends Omit<Storey, 'maker'> {
  maker: Tower['maker'];
  /** Characters that the letters on the desk had to leave out. */
  missing: string[];
}

export async function generate(word: string, options: GenerateOptions = {}): Promise<MarbleRun> {
  const { size = USUAL.size, seconds = SECONDS.usual, marble = 16, kernelUrl } = options;
  const { making = MAKING, colours = (zones) => zones.map(() => 0), hands = 1 } = options;
  const { onStage, cancelled } = options;
  const checkpoint = async () => {
    if (await cancelled?.()) throw new CancelledError('Cancelled');
  };
  const [k] = await Promise.all([loadKernel(kernelUrl), loadPhysics()]);
  const crew = options.crew ?? alone(k);
  const seed = normalizeSeed(word) || 'marbleduct';
  const text = [...word.trim().replace(/\s+/g, ' ')].slice(0, MAX_WORD).join('');
  const track = trackSpec(marble);
  const common = { track, making, colours, crew, hands, checkpoint };
  const missing = missingLetters(text);
  try {
    if (size === 'xxl')
      return { ...(await buildTower(k, { ...common, seed, text, seconds, onStage })), missing };
    const spec = SIZES[size];
    const plan = (attempt: number) => planRun(seed, spec, track, attempt);
    return {
      ...(await grow(k, { ...common, size: spec, text, plan, whole: true, onStage })),
      missing,
    };
  } catch (error) {
    if (error instanceof NoRunError) throw new NoRunError(`No run found for "${word}".`);
    throw error;
  }
}
