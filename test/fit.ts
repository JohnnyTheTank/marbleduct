/** What must be true for bodies that are printed apart and put together afterwards. */
import { fromMesh, type MeshData } from '../src/core/geometry.ts';
import type { Manifold, ManifoldToplevel } from '../src/core/kernel.ts';
import type { Body, Making } from '../src/core/make.ts';
import { moved } from '../src/core/pose.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import type { Print } from '../src/core/prints.ts';
import { openEdges } from './shapes.ts';

/** Overlaps smaller than this come from rounding, in mm³. */
const CRUMB = 0.05;
/** Heights in mm over which a part has to come off the ones below it. */
const LIFTS = [0.5, 2, 6, 15, 40, 90, 160];

const bounds = ({ positions: p }: MeshData) => {
  const min = [1e9, 1e9, 1e9];
  const max = [-1e9, -1e9, -1e9];
  p.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v);
    max[i % 3] = Math.max(max[i % 3], v);
  });
  return { min, max };
};

function shared(a: Manifold, b: Manifold, shift: [number, number, number] = [0, 0, 0]): number {
  const there = b.translate(shift);
  const both = a.intersect(there);
  const volume = both.volume();
  there.delete();
  both.delete();
  return volume;
}

/** Everything that is wrong with the bodies, in words. */
export function fitErrors(k: ManifoldToplevel, bodies: readonly Body[]): string[] {
  const errors: string[] = [];
  const names = bodies.map((b, i) => `${b.kind} ${i} [${b.zones}]`);
  const solids = bodies.map((b) => fromMesh(k, b.mesh));
  bodies.forEach((body, i) => {
    const open = openEdges(body.mesh);
    if (open) errors.push(`${names[i]} has ${open} open edges`);
    const pieces = solids[i].decompose();
    if (pieces.length !== 1) errors.push(`${names[i]} consists of ${pieces.length} pieces`);
    for (const p of pieces) p.delete();
    const lying = moved(body.mesh, body.down);
    const foot = bounds(lying).min[2];
    if (Math.abs(foot) > 1e-3) errors.push(`${names[i]} lies at ${foot.toFixed(3)} mm`);
    const { floating } = checkPrint(lying);
    const worst = Math.max(0, ...floating.map((f) => f.height));
    if (worst > 1.2) errors.push(`${names[i]} hangs in the air by ${worst.toFixed(2)} mm`);
  });
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++) {
      // The flipper turns on its pin; the trial with marbles shows that it does.
      if (bodies[i].kind === 'flipper' || bodies[j].kind === 'flipper') continue;
      // What stands on the base plate touches it all over.
      const onBase = bodies[j].kind === 'base';
      const over = shared(solids[i], solids[j], [0, 0, onBase ? -0.03 : 0]);
      if (over > CRUMB)
        errors.push(`${names[i]} and ${names[j]} overlap by ${over.toFixed(2)} mm³`);
    }
  const parts = bodies.flatMap((b, i) => (b.kind === 'part' ? [i] : []));
  const base = bodies.flatMap((b, i) => (b.kind === 'base' ? [i] : []));
  parts.forEach((i, at) => {
    // Later parts go onto earlier ones, and all of them into the base plate.
    for (const j of [...parts.slice(0, at), ...base])
      for (const z of LIFTS) {
        const over = shared(solids[j], solids[i], [0, 0, z]);
        if (over > CRUMB) {
          errors.push(`${names[i]} catches ${names[j]} at ${z} mm: ${over.toFixed(2)} mm³`);
          break;
        }
      }
  });
  for (const s of solids) s.delete();
  return errors;
}

/** Everything that is wrong with the way in which bodies lie on their beds. */
export function layoutErrors(
  bodies: readonly Body[],
  prints: readonly Print[],
  { bed }: Making,
): string[] {
  const errors: string[] = [];
  const seen = prints.flatMap((p) => p.items.map((i) => i.body)).sort((a, b) => a - b);
  if (seen.join() !== bodies.map((_, i) => i).join()) errors.push(`printed: ${seen}`);
  prints.forEach((print, n) => {
    const cells = new Map<number, number>();
    for (const { body, pose } of print.items) {
      const mesh = moved(bodies[body].mesh, pose);
      const { min, max } = bounds(mesh);
      if (Math.abs(min[2]) > 1e-3) errors.push(`print ${n}: body ${body} at height ${min[2]}`);
      if (print.fits && Math.max(-min[0], -min[1], max[0], max[1]) > bed / 2)
        errors.push(`print ${n}: body ${body} sticks out`);
      // Corners of the mesh in cells of 1 mm: two bodies never share one.
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const key =
          Math.floor(mesh.positions[i] + 500) * 1000 + Math.floor(mesh.positions[i + 1] + 500);
        const other = cells.get(key);
        if (other !== undefined && other !== body) {
          errors.push(`print ${n}: bodies ${other} and ${body} touch`);
          return;
        }
        cells.set(key, body);
      }
    }
  });
  return errors;
}
