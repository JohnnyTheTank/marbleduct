/**
 * The stress test a run has to pass before it may be exported.
 *
 * A printed run is never the ideal one: filaments differ in friction, marbles in size, and nobody drops
 * a marble in the exact middle. So every run is rolled under a set of harsher conditions as well.
 */
import type { MeshData } from './geometry.ts';
import { DEFAULT_SURFACE, type RunOptions, type RunResult, rollMarble } from './sim.ts';
import type { Plan } from './types.ts';

export type TrialId =
  'standard' | 'offcentre' | 'rough' | 'slippery' | 'bouncy' | 'small' | 'large' | 'pair';

export interface Trial {
  id: TrialId;
  options: (plan: Plan) => RunOptions;
}

const surface = (change: Partial<typeof DEFAULT_SURFACE>) => ({ ...DEFAULT_SURFACE, ...change });

export const TRIALS: Trial[] = [
  { id: 'standard', options: () => ({}) },
  { id: 'offcentre', options: () => ({ offset: [7, -5] }) },
  {
    id: 'rough',
    options: () => ({ surface: surface({ rolling: 0.022, friction: 0.5 }), offset: [-6, 6] }),
  },
  {
    id: 'slippery',
    options: () => ({ surface: surface({ rolling: 0.006, friction: 0.15 }), offset: [4, 8] }),
  },
  { id: 'bouncy', options: () => ({ surface: surface({ restitution: 0.6 }), offset: [-8, -2] }) },
  { id: 'small', options: (p) => ({ radius: p.track.ball - 0.4, offset: [2, -8] }) },
  { id: 'large', options: (p) => ({ radius: p.track.ball + 0.4, offset: [-3, 5] }) },
  // Two at once can hold each other in place where a single one never stops.
  { id: 'pair', options: () => ({ offset: [6, 5], partner: [-6, -5] }) },
];

/** Marbles that take part in the test. */
export const TEST_MARBLES = TRIALS.length + 1;

export interface StressReport {
  passed: boolean;
  trials: { id: TrialId; result: RunResult }[];
}

export interface StressOptions {
  /** End the test with the first failure. */
  failFast?: boolean;
  /** Ends the test after the first trial, unless that one was as it should be. */
  first?: (result: RunResult) => boolean;
  onTrial?: (id: TrialId, result: RunResult) => Promise<void> | void;
  /** Who rolls the marbles. Without it, one trial follows the other right here. */
  roll?: (mesh: MeshData, plan: Plan, index: number) => Promise<RunResult>;
  /** Trials that may be under way at the same time. */
  abreast?: number;
}

/** Rolls the marbles of one trial. */
export function runTrial(mesh: MeshData, plan: Plan, index: number): RunResult {
  // Every other trial finds the switch set to the other lane.
  const side = index % 2 ? -1 : 1;
  return rollMarble(mesh, plan, { side, ...TRIALS[index].options(plan) });
}

/** Runs the trials. The report holds them in their order, whichever ended first. */
export async function stressTest(
  mesh: MeshData,
  plan: Plan,
  options: StressOptions = {},
): Promise<StressReport> {
  const { failFast, onTrial, abreast = 1 } = options;
  const roll = options.roll ?? (async (...job) => runTrial(...job));
  const results: (RunResult | undefined)[] = TRIALS.map(() => undefined);
  let next = 0;
  let over = false;
  const lane = async () => {
    while (!over && next < TRIALS.length) {
      const index = next++;
      try {
        const result = await roll(mesh, plan, index);
        if (over) return;
        results[index] = result;
        if (failFast && result.outcome !== 'finished') over = true;
        await onTrial?.(TRIALS[index].id, result);
      } catch (error) {
        over = true;
        throw error;
      }
    }
  };
  if (options.first) {
    const result = await roll(mesh, plan, next++);
    results[0] = result;
    if (failFast && result.outcome !== 'finished') over = true;
    await onTrial?.(TRIALS[0].id, result);
    if (!options.first(result)) over = true;
  }
  await Promise.all(Array.from({ length: abreast }, lane));
  const trials = TRIALS.flatMap(({ id }, i) => {
    const result = results[i];
    return result ? [{ id, result }] : [];
  });
  return { passed: trials.every((t) => t.result.outcome === 'finished'), trials };
}
