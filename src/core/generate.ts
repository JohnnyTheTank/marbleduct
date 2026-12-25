/** From a word to a run that is planned, built, checked for printing and proven by simulation. */
import { buildFlipper } from './flipper.ts';
import { buildRun, describe, type MeshData, type Solid, toMesh } from './geometry.ts';
import { loadKernel } from './kernel.ts';
import { SIZES, type SizeId, trackSpec } from './params.ts';
import { park } from './parking.ts';
import { planRun } from './planner.ts';
import { checkPrint, type PrintCheck } from './printcheck.ts';
import { MAX_WORD, normalizeSeed } from './rng.ts';
import { buildSign, missingLetters } from './sign.ts';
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

/** All plans for a word were thrown away. Every other error means that something is broken. */
export class NoRunError extends Error {}

/** What is printed: the run with its desk, the letters on it, and the flipper of the switch. */
export interface Parts {
  run: MeshData;
  letters: MeshData | null;
  /** In place, around the origin; `at` is where the middle of it goes on the bed, upside down. */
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
  /** Characters that the letters on the desk had to leave out. */
  missing: string[];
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
  const text = [...word.trim().replace(/\s+/g, ' ')].slice(0, MAX_WORD).join('');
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
      // Letters and hollows share their faces, so the whole is made of the plain desk instead.
      const plain = sign ? bare.add(sign.block) : bare;
      const whole = sign ? plain.add(sign.letters) : bare;
      parts = { run: toMesh(run), letters: sign ? toMesh(sign.letters) : null, flipper: null };
      solid = describe(whole);
      // The letters stand on the desk. Checking them would only find the seams of the font.
      check = checkPrint(toMesh(plain));
      for (const m of new Set([bare, run, plain, whole])) m.delete();
      bad = check.floating.filter((f) => f.height > MAX_FLOATING);
      if (bad.length === 0 || repairs === 3) break;
      filled.push(...bad);
      repairs++;
    }
    sign?.desk.delete();
    sign?.letters.delete();
    sign?.block.delete();
    onStage?.({ id: 'checked', check, repairs });
    if (bad.length > 0) {
      onStage?.({ id: 'rejected', reason: 'floating' });
      continue;
    }
    if (plan.pieces.some((p) => p.fork)) {
      const flipper = buildFlipper(k, track);
      const { min, max } = flipper.boundingBox();
      const mesh = toMesh(flipper);
      flipper.delete();
      const room = Math.max(max[0] - min[0], max[1] - min[1]);
      const at = park(solid.mesh, SIZES[size].footprint, room);
      if (!at) {
        onStage?.({ id: 'rejected', reason: 'crowded' });
        continue;
      }
      parts.flipper = { mesh, at };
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
    return { plan, solid, parts, check, report, missing: missingLetters(text), rejected: attempt };
  }
  throw new NoRunError(`No run found for "${word}" after ${MAX_ATTEMPTS} plans.`);
}
