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
  onTrial?: (id: TrialId, result: RunResult) => Promise<void> | void;
}

/** Runs the trials in order. */
export async function stressTest(
  mesh: MeshData,
  plan: Plan,
  options: StressOptions = {},
): Promise<StressReport> {
  const trials: StressReport['trials'] = [];
  let passed = true;
  for (const trial of TRIALS) {
    // Every other trial finds the switch set to the other lane.
    const side = trials.length % 2 ? -1 : 1;
    const result = rollMarble(mesh, plan, { side, ...trial.options(plan) });
    trials.push({ id: trial.id, result });
    await options.onTrial?.(trial.id, result);
    if (result.outcome !== 'finished') {
      passed = false;
      if (options.failFast) break;
    }
  }
  return { passed, trials };
}
