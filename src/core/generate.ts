/** From a word to a run that is planned, built, checked for printing and proven by simulation. */

import { alone, type Crew } from './crew.ts';
import { buildFlipper } from './flipper.ts';
import { buildRun, describe, type MeshData, type Solid, toMesh } from './geometry.ts';
import { loadKernel } from './kernel.ts';
import { type Body, MAKING, Maker, type Making, standing } from './make.ts';
import { SIZES, type SizeId, trackSpec, USUAL } from './params.ts';
import { park } from './parking.ts';
import { Cutter, MAX_FLOATING, soundZones } from './parts.ts';
import { planRun } from './planner.ts';
import { checkPrint, type PrintCheck } from './printcheck.ts';
import { MAX_WORD, normalizeSeed } from './rng.ts';
import { buildSign, freeSign, missingLetters } from './sign.ts';
import { loadPhysics, type RunResult } from './sim.ts';
import { isWide, type Zone, zonesOf } from './split.ts';
import { type StressReport, stressTest, type TrialId } from './stress.ts';
import type { Plan } from './types.ts';

export interface GenerateOptions {
  size?: SizeId;
  /** Marble diameter in mm. */
  marble?: number;
  /** What is made of the run, and the number of the colour of every slot. Asked when it is time. */
  making?: Making | (() => Making);
  colours?: (zones: Zone[]) => readonly number[];
  /** Where the browser build finds the geometry kernel. */
  kernelUrl?: string;
  onStage?: (stage: Stage) => void;
  /** Who does the heavy jobs, and how many at the same time. */
  crew?: Crew;
  hands?: number;
  /** Asked between the stages; true ends the work early with a `CancelledError`. */
  cancelled?: () => Promise<boolean>;
}

export class CancelledError extends Error {}

/** All plans for a word were thrown away. Every other error means that something is broken. */
export class NoRunError extends Error {}

/** The run as it was built, still with sharp edges: with its desk, the letters on it, and the flipper. */
export interface Parts {
  run: MeshData;
  letters: MeshData | null;
  /** In place, around the origin; `at` is where the middle of it goes on the bed, upside down. */
  flipper: { mesh: MeshData; at: [number, number] } | null;
}

export type Stage =
  | { id: 'planned'; plan: Plan; attempt: number }
  | { id: 'built'; plan: Plan; solid: Solid; parts: Parts; zones: Zone[] }
  | { id: 'checked'; check: PrintCheck; repairs: number }
  | { id: 'made'; bodies: Body[] }
  | { id: 'trial'; trial: TrialId; result: RunResult }
  | { id: 'proven'; report: StressReport }
  | { id: 'rejected'; reason: 'floating' | 'stress' | 'crowded' | 'wide' };

export interface MarbleRun {
  plan: Plan;
  /** Everything in one piece, as it was built. */
  solid: Solid;
  parts: Parts;
  /** What can be printed on its own, in the order of assembly, the finish first. */
  zones: Zone[];
  /** What comes off the print bed. This is what was tested. */
  bodies: Body[];
  /** Makes the bodies anew for other colours or another way to print. The caller frees it. */
  maker: Maker;
  check: PrintCheck;
  report: StressReport;
  /** Characters that the letters on the desk had to leave out. */
  missing: string[];
  /** Plans that were thrown away before this one. */
  rejected: number;
}

const MAX_ATTEMPTS = 12;
const MAX_REPAIRS = 3;

export async function generate(word: string, options: GenerateOptions = {}): Promise<MarbleRun> {
  const { size = USUAL.size, marble = 16, kernelUrl, onStage, cancelled, hands = 1 } = options;
  const { making = MAKING, colours = (zones) => zones.map(() => 0) } = options;
  const checkpoint = async () => {
    if (await cancelled?.()) throw new CancelledError('Cancelled');
  };
  const [k] = await Promise.all([loadKernel(kernelUrl), loadPhysics()]);
  const crew = options.crew ?? alone(k);
  const seed = normalizeSeed(word) || 'marbleduct';
  const text = [...word.trim().replace(/\s+/g, ' ')].slice(0, MAX_WORD).join('');
  const track = trackSpec(marble);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const plan = planRun(seed, SIZES[size], track, attempt);
    if (!plan) continue;
    onStage?.({ id: 'planned', plan, attempt });
    await checkpoint();

    const sign = buildSign(k, plan, text);
    const flipper = plan.pieces.some((p) => p.fork) ? buildFlipper(k, track) : null;
    let maker: Maker | null = null;
    const giveUp = (reason: 'floating' | 'stress' | 'crowded' | 'wide') => {
      onStage?.({ id: 'rejected', reason });
      if (maker) return maker.free();
      if (sign) freeSign(sign);
      flipper?.delete();
    };
    const built = buildSound(k, plan, sign);
    const { solid, parts, zones, check, repairs } = built;
    onStage?.({ id: 'checked', check, repairs });
    if (check.floating.some((f) => f.height > MAX_FLOATING)) {
      giveUp('floating');
      continue;
    }
    if (zones.some((zone) => isWide(plan, zone))) {
      giveUp('wide');
      continue;
    }
    if (flipper) {
      const { min, max } = flipper.boundingBox();
      const room = Math.max(max[0] - min[0], max[1] - min[1]);
      const at = park(solid.mesh, SIZES[size].footprint, room);
      if (!at) {
        giveUp('crowded');
        continue;
      }
      parts.flipper = { mesh: toMesh(flipper), at };
    }
    onStage?.({ id: 'built', plan, solid, parts, zones });

    maker = new Maker(k, { plan, zones, plain: built.plain, sign, flipper }, crew);
    try {
      await checkpoint();
      const now = typeof making === 'function' ? making() : making;
      const bodies = await maker.make(now, colours(zones), checkpoint);
      onStage?.({ id: 'made', bodies });
      await checkpoint();
      const report = await stressTest(standing(bodies), plan, {
        failFast: true,
        roll: crew.trial,
        abreast: hands,
        onTrial: async (trial, result) => {
          onStage?.({ id: 'trial', trial, result });
          await checkpoint();
        },
      });
      if (!report.passed) {
        giveUp('stress');
        continue;
      }
      onStage?.({ id: 'proven', report });
      const missing = missingLetters(text);
      return {
        plan,
        solid,
        parts,
        zones,
        bodies,
        maker,
        check,
        report,
        missing,
        rejected: attempt,
      };
    } catch (error) {
      maker.free();
      throw error;
    }
  }
  throw new NoRunError(`No run found for "${word}" after ${MAX_ATTEMPTS} plans.`);
}

/** Builds a run so that nothing of it hangs in the air, neither in one piece nor taken apart. */
function buildSound(
  k: Awaited<ReturnType<typeof loadKernel>>,
  plan: Plan,
  sign: ReturnType<typeof buildSign>,
) {
  const all = zonesOf(plan);
  const seams = all.slice(0, -1).map((z) => z.from);
  const cutter = new Cutter(k, plan, { gap: MAKING.gap });
  const filled: PrintCheck['floating'] = [];
  for (let repairs = 0; ; repairs++) {
    const bare = buildRun(k, plan, { solid: filled, seams });
    // Letters and hollows share their faces, so the whole is made of the plain desk instead.
    const plain = sign ? bare.add(sign.block) : bare;
    // The letters stand on the desk. Checking them would only find the seams of the font.
    const plainMesh = toMesh(plain);
    const check = checkPrint(plainMesh);
    const groups = all.map((_, i) => i);
    const flaws = cutter.cut(plain, all, groups).map((p) => p.flaws);
    const bad = [...check.floating, ...flaws.flatMap((f) => f.floating)].filter(
      (f) => f.height > MAX_FLOATING,
    );
    // Spots that are still there although their windows are gone will not go away.
    const news = bad.filter((f) =>
      filled.every((g) => f.at.some((x, i) => Math.abs(x - g.at[i]) > 1)),
    );
    if (news.length > 0 && repairs < MAX_REPAIRS) {
      filled.push(...news);
      for (const m of new Set([bare, plain])) m.delete();
      continue;
    }
    const run = sign ? bare.add(sign.desk) : bare;
    const whole = sign ? plain.add(sign.letters) : bare;
    const parts: Parts = {
      run: toMesh(run),
      letters: sign ? toMesh(sign.letters) : null,
      flipper: null,
    };
    const zones = soundZones(cutter, plan, all, plain, flaws);
    const out = { solid: describe(whole), parts, zones, check, repairs, plain: plainMesh };
    for (const m of new Set([bare, run, plain, whole])) m.delete();
    cutter.free();
    return out;
  }
}
