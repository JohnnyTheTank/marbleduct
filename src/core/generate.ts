/** From a word to a run that is planned, built, checked for printing and proven by simulation. */
import { buildRun, describe, type Solid } from './geometry.ts';
import { loadKernel } from './kernel.ts';
import { SIZES, type SizeId, trackSpec } from './params.ts';
import { planRun } from './planner.ts';
import { checkPrint, type PrintCheck } from './printcheck.ts';
import { normalizeSeed } from './rng.ts';
import { loadPhysics, type RunResult } from './sim.ts';
import { type StressReport, stressTest } from './stress.ts';
import type { Plan } from './types.ts';

export interface GenerateOptions {
  size?: SizeId;
  /** Marble diameter in mm. */
  marble?: number;
  /** Where the browser build finds the geometry kernel. */
  kernelUrl?: string;
  onStage?: (stage: Stage) => void;
  /** Asked between the stages; true ends the work early with a `CancelledError`. */
  cancelled?: () => Promise<boolean>;
}

export class CancelledError extends Error {}

export type Stage =
  | { id: 'planned'; plan: Plan; attempt: number }
  | { id: 'built'; plan: Plan; solid: Solid }
  | { id: 'checked'; check: PrintCheck; repairs: number }
  | { id: 'trial'; trial: string; result: RunResult }
  | { id: 'proven'; report: StressReport }
  | { id: 'rejected'; reason: 'floating' | 'stress' };

export interface MarbleRun {
  plan: Plan;
  solid: Solid;
  check: PrintCheck;
  report: StressReport;
  /** Plans that were thrown away before this one. */
  rejected: number;
}

/** A part that grows on its own for longer than this is not left to chance. */
const MAX_FLOATING = 1.2;
const MAX_ATTEMPTS = 12;

export async function generate(word: string, options: GenerateOptions = {}): Promise<MarbleRun> {
  const { size = 'm', marble = 16, kernelUrl, onStage, cancelled } = options;
  const checkpoint = async () => {
    if (await cancelled?.()) throw new CancelledError('Cancelled');
  };
  const [k] = await Promise.all([loadKernel(kernelUrl), loadPhysics()]);
  const seed = normalizeSeed(word) || 'marbleduct';
  const track = trackSpec(marble);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const plan = planRun(seed, SIZES[size], track, attempt);
    if (!plan) continue;
    onStage?.({ id: 'planned', plan, attempt });
    await checkpoint();

    const solidSpots: PrintCheck['floating'] = [];
    let solid: Solid;
    let check: PrintCheck;
    let repairs = 0;
    for (;;) {
      const body = buildRun(k, plan, { solid: solidSpots });
      solid = describe(body);
      body.delete();
      check = checkPrint(solid.mesh);
      const bad = check.floating.filter((f) => f.height > MAX_FLOATING);
      if (bad.length === 0 || repairs === 3) break;
      solidSpots.push(...bad);
      repairs++;
    }
    onStage?.({ id: 'built', plan, solid });
    onStage?.({ id: 'checked', check, repairs });
    if (check.floating.some((f) => f.height > MAX_FLOATING)) {
      onStage?.({ id: 'rejected', reason: 'floating' });
      continue;
    }

    await checkpoint();
    const report = await stressTest(solid.mesh, plan, {
      failFast: true,
      onTrial: async (trial, result) => {
        onStage?.({ id: 'trial', trial, result });
        await checkpoint();
      },
    });
    if (!report.passed) {
      onStage?.({ id: 'rejected', reason: 'stress' });
      continue;
    }
    onStage?.({ id: 'proven', report });
    return { plan, solid, check, report, rejected: attempt };
  }
  throw new Error(`No run found for "${word}" after ${MAX_ATTEMPTS} plans.`);
}
