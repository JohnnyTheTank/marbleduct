/** One run on one floor: planned, built, checked for printing, taken apart and proven. */

import type { Crew } from './crew.ts';
import { buildFlipper } from './flipper.ts';
import { buildRun, describe, type MeshData, type Solid, toMesh } from './geometry.ts';
import type { ManifoldToplevel } from './kernel.ts';
import { type Body, MAKING, Maker, type Making, standing } from './make.ts';
import type { SizeSpec, TrackSpec } from './params.ts';
import { park } from './parking.ts';
import { Cutter, MAX_FLOATING, soundZones } from './parts.ts';
import { moved } from './pose.ts';
import { checkPrint, type PrintCheck } from './printcheck.ts';
import { buildSign, freeSign } from './sign.ts';
import type { RunResult } from './sim.ts';
import { isWide, type Zone, zonesOf } from './split.ts';
import { type StressReport, stressTest, TRIALS, type TrialId } from './stress.ts';
import type { Plan } from './types.ts';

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

export type Rejection = 'floating' | 'stress' | 'crowded' | 'wide' | 'time';

export type Stage =
  | { id: 'planned'; plan: Plan; attempt: number }
  | { id: 'built'; plan: Plan; solid: Solid; parts: Parts; zones: Zone[] }
  | { id: 'checked'; check: PrintCheck; repairs: number }
  | { id: 'made'; bodies: Body[] }
  | { id: 'trial'; trial: TrialId; result: RunResult }
  | { id: 'proven'; report: StressReport }
  | { id: 'rejected'; reason: Rejection };

export interface Storey {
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
  /** Plans that were thrown away before this one. */
  rejected: number;
}

export interface Job {
  size: SizeSpec;
  track: TrackSpec;
  /** Stands on the desk in front; an upper storey has none. */
  text: string | null;
  /** The plan for an attempt, or nothing if there is none. */
  plan: (attempt: number) => Promise<Plan | null> | Plan | null;
  /** What the marbles roll through, if there is more than the storey itself. */
  scene?: (bodies: Body[], plan: Plan) => Promise<{ mesh: MeshData; plan: Plan }>;
  /** Whether the first marble took as long as it should. */
  onTime?: (seconds: number) => boolean;
  /**
   * Whether it can be printed in one piece as well. Then the loose flipper needs a place beside it.
   * Otherwise every part has to fit on the usual bed.
   */
  whole: boolean;
  making: Making | (() => Making);
  colours: (zones: Zone[]) => readonly number[];
  onStage?: (stage: Stage) => void;
  crew: Crew;
  hands: number;
  checkpoint: () => Promise<void>;
}

/** Room on the usual bed, without its border. */
const ROOM = 250;

/** Whether a body is larger than the usual bed. The desk is wider than the track that ends there. */
const isTooLarge = ({ mesh, down }: Body): boolean => {
  const low = [1e9, 1e9];
  const high = [-1e9, -1e9];
  const { positions: p } = moved(mesh, down);
  for (let i = 0; i < p.length; i += 3)
    for (const axis of [0, 1]) {
      low[axis] = Math.min(low[axis], p[i + axis]);
      high[axis] = Math.max(high[axis], p[i + axis]);
    }
  return high[0] - low[0] > ROOM || high[1] - low[1] > ROOM;
};

const MAX_ATTEMPTS = 12;
const MAX_REPAIRS = 3;

/** Plans and builds until something passes all tests, beginning with the given attempt. */
export async function grow(k: ManifoldToplevel, job: Job, first = 0): Promise<Storey> {
  const { size, track, text, crew, hands, onStage, checkpoint, making, colours } = job;
  const { onTime = () => true } = job;
  for (let attempt = first; attempt < first + MAX_ATTEMPTS; attempt++) {
    const plan = await job.plan(attempt);
    await checkpoint();
    if (!plan) continue;
    onStage?.({ id: 'planned', plan, attempt });
    await checkpoint();

    const sign = text === null ? null : buildSign(k, plan, text);
    const flipper = plan.pieces.some((p) => p.fork) ? buildFlipper(k, track) : null;
    let maker: Maker | null = null;
    const giveUp = (reason: Rejection) => {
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
      const at = park(solid.mesh, size.footprint, room);
      if (!at && job.whole) {
        giveUp('crowded');
        continue;
      }
      parts.flipper = { mesh: toMesh(flipper), at: at ?? [0, 0] };
    }
    onStage?.({ id: 'built', plan, solid, parts, zones });

    maker = new Maker(k, { plan, zones, plain: built.plain, sign, flipper }, crew);
    try {
      await checkpoint();
      const now = typeof making === 'function' ? making() : making;
      const bodies = await maker.make(now, colours(zones), checkpoint);
      if (!job.whole && bodies.some(isTooLarge)) {
        giveUp('wide');
        continue;
      }
      onStage?.({ id: 'made', bodies });
      await checkpoint();
      const scene = (await job.scene?.(bodies, plan)) ?? { mesh: standing(bodies), plan };
      const report = await stressTest(scene.mesh, scene.plan, {
        failFast: true,
        first: (r) => r.outcome === 'finished' && onTime(r.time),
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
      if (report.trials.length < TRIALS.length) {
        giveUp('time');
        continue;
      }
      onStage?.({ id: 'proven', report });
      return { plan, solid, parts, zones, bodies, maker, check, report, rejected: attempt };
    } catch (error) {
      maker.free();
      throw error;
    }
  }
  throw new NoRunError(`No run found in ${MAX_ATTEMPTS} plans.`);
}

/** Builds a run so that nothing of it hangs in the air, neither in one piece nor taken apart. */
function buildSound(k: ManifoldToplevel, plan: Plan, sign: ReturnType<typeof buildSign>) {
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
