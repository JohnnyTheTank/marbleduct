import { soften } from './edges.ts';
import { buildRun, fromMesh, join, type MeshData, toMesh } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import { flawsOf, withoutLumps } from './parts.ts';
import { moved } from './pose.ts';
import { checkPrint, type Floating } from './printcheck.ts';
import { type RunResult, rollMarble } from './sim.ts';
import { runTrial } from './stress.ts';
import type { Plan } from './types.ts';

/** A body without sharp edges, and its height compared to the narrowest width of its foot. */
export interface Softened {
  mesh: MeshData;
  slim: number;
}

/**
 * The heavy jobs, which do not depend on each other. Whoever has workers at hand can share them out;
 * the results are the same.
 */
export interface Crew {
  soften(mesh: MeshData, width: number): Promise<Softened>;
  /** Rolls the marbles of one trial, by its number. */
  trial(mesh: MeshData, plan: Plan, index: number): Promise<RunResult>;
  /** Rolls one marble through a draft, to see how long it takes. */
  clock(draft: Draft): Promise<Clocked>;
}

/** Does one job after the other, right here. */
export const alone = (k: ManifoldToplevel): Crew => ({
  soften: async (mesh, width) => softened(k, mesh, width),
  trial: async (mesh, plan, index) => runTrial(mesh, plan, index),
  clock: async (draft) => clocked(k, draft),
});

/** A plan that nobody has built yet. */
export interface Draft {
  plan: Plan;
  /** Height at which it stands, and what is below. */
  z: number;
  under: MeshData | null;
  /** All that the marble rolls through. */
  course: Plan;
  /** The time that it should take, in seconds. */
  goal: number;
}

export interface Clocked {
  /** Seconds that two marbles took, which fell in side by side; nothing if one got lost. */
  times: [number, number] | null;
  /** The draft and what is below it. */
  mesh: MeshData;
}

/** A draft that is further off than this need not be rolled through again, in seconds. */
const HOPELESS = 1.6;

/**
 * Builds a draft without the windows, which marbles do not notice, and rolls two of them. They go
 * round in the hoppers in their own ways. Where they need about the same time, others will as well.
 */
export function clocked(k: ManifoldToplevel, { plan, z, under, course, goal }: Draft): Clocked {
  const solid = buildRun(k, plan, { windows: false });
  const own = moved(toMesh(solid), { turn: [0, 0, 0, 1], shift: [0, 0, z] });
  solid.delete();
  const mesh = under ? join([under, own]) : own;
  const first = runTrial(mesh, course, 0);
  if (first.outcome !== 'finished') return { times: null, mesh };
  if (Math.abs(first.time - goal) > HOPELESS) return { times: [first.time, first.time], mesh };
  const second = rollMarble(mesh, course, { offset: [1, 1] });
  return { times: second.outcome === 'finished' ? [first.time, second.time] : null, mesh };
}

/** Where softening an edge leaves something in the air, this much around it stays as it was, in mm. */
const KEEP = { half: 3, below: 4, above: 1 };
/** What begins in mid-air less than this before it meets the rest never becomes a layer, in mm. */
const SPECK = 0.03;
/** Points closer to a flat face than this are not worth a corner. */
const FLAT = 0.03;

/** How much of a body hangs in the air for a moment, in mm. */
const heightOf = (spots: readonly Floating[]) => spots.reduce((sum, f) => sum + f.height, 0);

/** Whatever is smaller than this and has come off is no part of anything, in mm³. */
const CRUMB = 20;

/** The body without its crumbs, or nothing if it has come apart. */
function inOnePiece(body: Manifold): Manifold | null {
  const pieces = body.decompose();
  if (pieces.length > 1) body.delete();
  else for (const p of pieces) p.delete();
  if (pieces.length < 2) return body;
  const [large, crumbs] = [true, false].map((is) =>
    pieces.filter((p) => p.volume() > CRUMB === is),
  );
  for (const p of large.length === 1 ? crumbs : pieces) p.delete();
  return large.length === 1 ? large[0] : null;
}

/** Takes the sharpness off, but not where something would hang in the air afterwards. */
export function softened(k: ManifoldToplevel, mesh: MeshData, width: number): Softened {
  const solid = fromMesh(k, mesh);
  const light = solid.simplify(FLAT);
  const foot = solid.boundingBox().min[2];
  solid.delete();
  const cut = soften(k, light, width);
  // Rounding must not leave anything below the bed.
  let soft = cut.trimByPlane([0, 0, 1], foot);
  cut.delete();
  const hand = (result: typeof soft, slim: number): Softened => {
    let out = toMesh(result);
    // Ceilings that are almost level begin with a scrap of a layer that nothing holds.
    let scraps = checkPrint(out, undefined, SPECK).floating;
    for (let round = 0; round < 2 && scraps.length > 0; round++) {
      const cut = withoutLumps(k, result, scraps);
      const planed = cut && inOnePiece(cut);
      if (!planed) break;
      const mesh = toMesh(planed);
      const left = checkPrint(mesh, undefined, SPECK).floating;
      if (heightOf(left) >= heightOf(scraps)) {
        planed.delete();
        break;
      }
      if (result !== light) result.delete();
      [result, out, scraps] = [planed, mesh, left];
    }
    light.delete();
    if (result !== light) result.delete();
    return { mesh: out, slim };
  };
  for (let attempt = 0; ; attempt++) {
    const { floating, slim } = flawsOf(toMesh(soft));
    if (floating.length === 0) return hand(soft, slim);
    if (attempt === 3) break;
    const { half, below, above } = KEEP;
    const reach = half * (attempt + 1);
    const boxes = floating.map(({ at: [x, y, z], height }) => {
      const cube = k.Manifold.cube([2 * reach, 2 * reach, below + height + above]);
      const box = cube.translate(x - reach, y - reach, z - below);
      cube.delete();
      return box;
    });
    const all = k.Manifold.union(boxes);
    const sharp = light.intersect(all);
    const next = soft.add(sharp);
    for (const m of [...boxes, all, sharp, soft]) m.delete();
    soft = next;
  }
  soft.delete();
  return hand(light, flawsOf(toMesh(light)).slim);
}
