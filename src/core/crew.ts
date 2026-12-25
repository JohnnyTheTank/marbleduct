import { soften } from './edges.ts';
import { fromMesh, type MeshData, toMesh } from './geometry.ts';
import type { ManifoldToplevel } from './kernel.ts';
import { flawsOf } from './parts.ts';
import type { RunResult } from './sim.ts';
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
}

/** Does one job after the other, right here. */
export const alone = (k: ManifoldToplevel): Crew => ({
  soften: async (mesh, width) => softened(k, mesh, width),
  trial: async (mesh, plan, index) => runTrial(mesh, plan, index),
});

/** Where softening an edge leaves something in the air, this much around it stays as it was, in mm. */
const KEEP = { half: 3, below: 4, above: 1 };
/** Points closer to a flat face than this are not worth a corner. */
const FLAT = 0.03;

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
    const out = toMesh(result);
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
