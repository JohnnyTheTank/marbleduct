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
/** So far, in mm, nothing may be moved sideways once it is in its place: it has to hold without glue. */
const PLAY = 1;
/** What a part runs into at least when it is held, in mm³. Those that are held run into 4 and more. */
const HOLD = 2;
/** The same for the sign, which is much smaller. */
const STOP = 0.3;
/** Angles in degrees: over one of them, a part that is tipped has to jam. */
const TIPS = [1, 2, 3];
/** What only falls beyond this angle stands by itself, in degrees. */
const STEADY = 30;
/** A part that runs into less than this could still slip away right beside that direction, in mm³. */
const FIRM = 40;

type V3 = [number, number, number];

const bounds = ({ positions: p }: MeshData) => {
  const min = [1e9, 1e9, 1e9];
  const max = [-1e9, -1e9, -1e9];
  p.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v);
    max[i % 3] = Math.max(max[i % 3], v);
  });
  return { min, max };
};

function shared(a: Manifold, b: Manifold, shift: V3 = [0, 0, 0]): number {
  const there = b.translate(shift);
  const both = a.intersect(there);
  const volume = both.volume();
  there.delete();
  both.delete();
  return volume;
}

/** Where the weight of a body is, if it is solid. */
function centreOf({ positions: p, indices }: MeshData): V3 {
  const sum = [0, 0, 0];
  let volume = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const v =
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
      p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    volume += v;
    for (let j = 0; j < 3; j++) sum[j] += (v * (p[a + j] + p[b + j] + p[c + j])) / 4;
  }
  return [sum[0] / volume, sum[1] / volume, sum[2] / volume];
}

/**
 * Directions, in degrees, in which a part can be tipped over the edge of its foot until it falls. Low
 * and wide parts may lift out of their joint on the way: they stand by themselves.
 */
function tipWays(below: Manifold, part: Manifold, mesh: MeshData): number[] {
  const { positions: p } = mesh;
  const floor = bounds(mesh).min[2];
  const foot: number[][] = [];
  for (let i = 0; i < p.length; i += 3) if (p[i + 2] < floor + 0.05) foot.push([p[i], p[i + 1]]);
  const [x, y, z] = centreOf(mesh);
  return Array.from({ length: 16 }, (_, i) => i * 22.5).filter((degrees) => {
    const h = (degrees * Math.PI) / 180;
    const far = ([a, b]: number[]) => a * Math.cos(h) + b * Math.sin(h);
    const edge = foot.reduce((a, b) => (far(b) > far(a) ? b : a));
    const falls = (Math.atan2(far(edge) - far([x, y]), z - floor) * 180) / Math.PI;
    if (falls > STEADY) return false;
    const there = part.translate([-edge[0], -edge[1], -floor]).rotate([0, 0, -degrees]);
    const jams = TIPS.some((angle) => {
      const tipped = there.rotate([0, angle, 0]).rotate([0, 0, degrees]);
      const volume = shared(below, tipped, [edge[0], edge[1], floor]);
      tipped.delete();
      return volume > HOLD;
    });
    there.delete();
    return !jams;
  });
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
  const boxes = bodies.map((b) => bounds(b.mesh));
  const apart = (i: number, j: number) =>
    [0, 1, 2].some(
      (a) => boxes[i].min[a] > boxes[j].max[a] + 0.1 || boxes[j].min[a] > boxes[i].max[a] + 0.1,
    );
  const plates = bodies.map((b) => b.kind === 'base' || b.kind === 'deck');
  const storeyOf = (i: number) => bodies[i].storey ?? 0;
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++) {
      // The flipper turns on its pin; the trial with marbles shows that it does.
      if (bodies[i].kind === 'flipper' || bodies[j].kind === 'flipper' || apart(i, j)) continue;
      // What stands on a plate touches it all over, and so does a floor on its pillars.
      let gap = 0;
      if (plates[i] !== plates[j]) {
        const [plate, other] = plates[i] ? [i, j] : [j, i];
        gap = storeyOf(plate) > storeyOf(other) ? 0.03 : -0.03;
        if (plate === i) gap = -gap;
      }
      const over = shared(solids[i], solids[j], [0, 0, gap]);
      if (over > CRUMB)
        errors.push(`${names[i]} and ${names[j]} overlap by ${over.toFixed(2)} mm³`);
    }
  // A floor comes down over the pins of the storey below, and touches nothing on its way.
  for (const [i, { kind }] of bodies.entries())
    if (kind === 'deck')
      for (const [j, other] of bodies.entries())
        if (storeyOf(j) === storeyOf(i) - 1 && other.kind !== 'flipper')
          for (const z of LIFTS.filter((z) => z < boxes[j].max[2] - boxes[i].min[2])) {
            const over = shared(solids[j], solids[i], [0, 0, z]);
            if (over > CRUMB) errors.push(`${names[i]} catches ${names[j]} at ${z} mm`);
          }
  const storeys = [...new Set(bodies.map((_, i) => storeyOf(i)))];
  for (const storey of storeys) {
    const mine = bodies.flatMap((_, i) => (storeyOf(i) === storey ? [i] : []));
    errors.push(...partErrors(k, bodies, solids, names, mine));
  }
  const signs = solids.filter((_, i) => bodies[i].kind === 'sign');
  if (signs.length > 0) {
    const sign = k.Manifold.union(signs);
    errors.push(...signErrors(solids[bodies.findIndex((b) => b.kind === 'part')], sign));
    sign.delete();
  }
  for (const s of solids) s.delete();
  return errors;
}

/** What is wrong with the parts of one storey, once they are in their places. */
function partErrors(
  k: ManifoldToplevel,
  bodies: readonly Body[],
  solids: readonly Manifold[],
  names: readonly string[],
  mine: readonly number[],
): string[] {
  const errors: string[] = [];
  const parts = mine.filter((i) => bodies[i].kind === 'part');
  const base = mine.filter((i) => bodies[i].kind === 'base' || bodies[i].kind === 'deck');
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
    if (at === 0) return;
    const below = k.Manifold.union(parts.slice(0, at).map((j) => solids[j]));
    const loose = looseWays((x, y) => shared(below, solids[i], [x, y, 0]));
    if (loose.length > 0) errors.push(`${names[i]} can be pushed away towards ${loose.join(', ')}`);
    const tips = tipWays(below, solids[i], bodies[i].mesh);
    if (tips.length > 0) errors.push(`${names[i]} can be tipped over towards ${tips.join(', ')}`);
    below.delete();
  });
  return errors;
}

/**
 * Directions on the table, in degrees, in which something can be pushed away. `meets` tells what it
 * runs into. Guides alone leave one narrow way out, so wherever little is in the way, the search goes on
 * to where there is even less.
 */
export function looseWays(meets: (x: number, y: number) => number): number[] {
  const at = (degrees: number) => {
    const h = (degrees * Math.PI) / 180;
    return meets(Math.cos(h) * PLAY, Math.sin(h) * PLAY);
  };
  const found = new Map<number, number>();
  const volumeAt = (degrees: number) => {
    const volume = found.get(degrees) ?? at(degrees);
    found.set(degrees, volume);
    return volume;
  };
  for (const start of Array.from({ length: 8 }, (_, i) => i * 45)) {
    if (volumeAt(start) >= FIRM) continue;
    let best = start;
    for (let step = 22.5; step > 0.5; step /= 2)
      for (const beside of [(best - step + 360) % 360, (best + step) % 360])
        if (volumeAt(beside) < volumeAt(best)) best = beside;
  }
  const loose = [...found].flatMap(([degrees, volume]) => (volume < HOLD ? [degrees] : []));
  return loose.map(Math.round).sort((a, b) => a - b);
}

/** Whether the sign, frame and letters together, gets into its desk, and stays there. */
export function signErrors(desk: Manifold, sign: Manifold): string[] {
  /** What it meets after it has moved to the right, up the slope, and away from it. */
  const meets = (right: number, up: number, out: number) =>
    shared(desk, sign, [right, (up - out) * Math.SQRT1_2, (up + out) * Math.SQRT1_2]);
  const slides = (far: number) =>
    [0.5, 2, 5, 8, 12, 18].every((u) => u > far || meets(0, u, 0) < CRUMB);
  const lifts = (from: number) => [1, 5, 20].every((n) => meets(0, from, n) < CRUMB);
  // All the way up the slope, or out of a shorter border and then off the desk.
  const free = slides(18) || [8, 4].some((u) => slides(u) && lifts(u));
  const errors = free ? [] : ['the sign does not get into its desk'];
  const pushes = {
    out: [0, 0, PLAY],
    left: [-PLAY, 0, 0],
    right: [PLAY, 0, 0],
    down: [0, -PLAY, 0],
  };
  for (const [name, [right, up, out]] of Object.entries(pushes))
    if (meets(right, up, out) < STOP) errors.push(`the sign can be pushed ${name}`);
  // Its upper edge could come out alone, around the lower one, all the more if it is raised a little.
  const { min } = sign.boundingBox();
  const low = sign.translate([0, -min[1], -min[2]]);
  const tipped = low.rotate([15, 0, 0]);
  const up = PLAY * Math.SQRT1_2;
  if (shared(desk, tipped, [0, min[1] + up, min[2] + up]) < STOP)
    errors.push('the sign can tip out');
  for (const m of [low, tipped]) m.delete();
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
