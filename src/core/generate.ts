/** From a word to a run that is planned, built, checked for printing and proven by simulation. */
import { buildFlipper, flipperSpec } from './flipper.ts';
import { buildRun, describe, type MeshData, type Solid, toMesh } from './geometry.ts';
import { loadKernel } from './kernel.ts';
import { SIZES, type SizeId, trackSpec } from './params.ts';
import { park } from './parking.ts';
import { planRun } from './planner.ts';
import { checkPrint, type PrintCheck } from './printcheck.ts';
import { normalizeSeed } from './rng.ts';
import { buildSign } from './sign.ts';
import { loadPhysics, type RunResult } from './sim.ts';
import { type StressReport, stressTest, type TrialId } from './stress.ts';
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

/** What is printed: the run with its desk, the letters on it, and the flipper of the switch. */
export interface Parts {
  run: MeshData;
  letters: MeshData | null;
  /** Its pin's hole is at the origin; `at` is its place on the bed. */
  flipper: { mesh: MeshData; at: [number, number] } | null;
}

export type Stage =
  | { id: 'planned'; plan: Plan; attempt: number }
  | { id: 'built'; plan: Plan; solid: Solid; parts: Parts }
  | { id: 'checked'; check: PrintCheck; repairs: number }
  | { id: 'trial'; trial: TrialId; result: RunResult }
  | { id: 'proven'; report: StressReport }
  | { id: 'rejected'; reason: 'floating' | 'stress' | 'crowded' };

export interface MarbleRun {
  plan: Plan;
  /** Everything in one piece. */
  solid: Solid;
  parts: Parts;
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
  const text = word.trim().replace(/\s+/g, ' ').slice(0, 40);
  const track = trackSpec(marble);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const plan = planRun(seed, SIZES[size], track, attempt);
    if (!plan) continue;
    onStage?.({ id: 'planned', plan, attempt });
    await checkpoint();

    const sign = buildSign(k, plan, text);
    const filled: PrintCheck['floating'] = [];
    let solid: Solid;
    let parts: Parts;
    let check: PrintCheck;
    let bad: PrintCheck['floating'];
    let repairs = 0;
    for (;;) {
      const bare = buildRun(k, plan, { solid: filled });
      const run = sign ? bare.add(sign.desk) : bare;
      const whole = sign ? run.add(sign.letters) : run;
      parts = { run: toMesh(run), letters: sign ? toMesh(sign.letters) : null, flipper: null };
      solid = describe(whole);
      for (const m of new Set([bare, run, whole])) m.delete();
      check = checkPrint(solid.mesh);
      bad = check.floating.filter((f) => f.height > MAX_FLOATING);
      if (bad.length === 0 || repairs === 3) break;
      filled.push(...bad);
      repairs++;
    }
    sign?.desk.delete();
    sign?.letters.delete();
    onStage?.({ id: 'checked', check, repairs });
    if (bad.length > 0) {
      onStage?.({ id: 'rejected', reason: 'floating' });
      continue;
    }
    if (plan.pieces.some((p) => p.fork)) {
      const { tongue, arm } = flipperSpec(track);
      const at = park(solid.mesh, SIZES[size].footprint, tongue + arm);
      if (!at) {
        onStage?.({ id: 'rejected', reason: 'crowded' });
        continue;
      }
      const flipper = buildFlipper(k, track);
      // The pin is not in the middle of the part.
      parts.flipper = { mesh: toMesh(flipper), at: [at[0] + (tongue - arm * 0.4) / 2, at[1]] };
      flipper.delete();
    }
    onStage?.({ id: 'built', plan, solid, parts });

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
    return { plan, solid, parts, check, report, rejected: attempt };
  }
  throw new Error(`No run found for "${word}" after ${MAX_ATTEMPTS} plans.`);
}
