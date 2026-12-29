/** The base plate: follows the feet of a run, holds each of them in a pocket, and splits for small beds. */
import type { CrossSection } from 'manifold-3d';
import { signedArea } from './dmath.ts';
import { Arena, type V2 } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';

/** Thickness below the feet, and how deep they stand in it. */
export const BASE = { floor: 1.6, pocket: 1.4 };
/** The plate stands out this far around the feet. */
const RIM = 4;
/** The tabs that join the pieces: half widths at neck and head, length. */
const TAB = { neck: 3, head: 4.6, length: 7 };

export const square = (x0: number, y0: number, x1: number, y1: number): V2[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** Gaps between two parts that are smaller than this would leave thin posts in a pocket, in mm². */
const POST = 12;

/** Outlines without gaps up to a size. Small feet stay. */
const clean = (k: ManifoldToplevel, arena: Arena, shape: CrossSection, gap: number) =>
  arena.keep(
    k.CrossSection.nonZero(
      shape.toPolygons().filter((ring) => signedArea(ring) > 0.01 || signedArea(ring) < -gap),
    ),
  );

/** Where parts that stand on z = 0 touch the ground, up to the depth of a pocket. */
export function feetOf(k: ManifoldToplevel, arena: Arena, parts: Manifold[]): CrossSection {
  const outlines = parts.map((p) => {
    const low = p.trimByPlane([0, 0, -1], -BASE.pocket);
    // The shadow alone sometimes misses a bulge at half height.
    const heights = [0.25, 0.5, 0.75].map((h) => arena.keep(low.slice(h * BASE.pocket)));
    const shape = k.CrossSection.union([arena.keep(low.project()), ...heights]);
    low.delete();
    return arena.keep(shape);
  });
  const shadows = arena.keep(k.CrossSection.union(outlines));
  return clean(k, arena, arena.keep(shadows.simplify(0.005)), 1);
}

/** The pockets for the feet, with free space around them. */
export function pocketsFor(k: ManifoldToplevel, arena: Arena, feet: CrossSection, gap: number) {
  const wider = clean(k, arena, arena.keep(feet.offset(gap + 0.5, 'Round', 2, 32)), POST);
  return arena.keep(wider.offset(-0.5, 'Round', 2, 32));
}

/** Widens feet to one outline that connects all of them. */
export function around(
  k: ManifoldToplevel,
  arena: Arena,
  feet: CrossSection,
  ribs: V2[][] = [],
): CrossSection {
  const beams = ribs.map((r) => arena.keep(k.CrossSection.nonZero([r])));
  let outline = feet;
  for (const close of [6, 14, 30, 60]) {
    const rims = arena.keep(feet.offset(RIM, 'Round', 2, 32));
    const all = arena.keep(k.CrossSection.union([rims, ...beams]));
    const wider = arena.keep(
      beams.length > 0
        ? all.offset(close, 'Round', 2, 32)
        : feet.offset(RIM + close, 'Round', 2, 32),
    );
    const wide = arena.keep(wider.offset(-close, 'Round', 2, 32));
    // Small holes only make it harder to pick up.
    const rings = wide.toPolygons().filter((p) => signedArea(p) > 0 || signedArea(p) < -500);
    outline = arena.keep(k.CrossSection.nonZero(rings));
    if (rings.filter((p) => signedArea(p) > 0).length === 1) break;
  }
  return outline;
}

/** Cuts an outline along x = `at` (or y, with `turned`) into two that hold each other with tabs. */
export function halve(
  k: ManifoldToplevel,
  arena: Arena,
  shape: CrossSection,
  at: number,
  turned: boolean,
  gap: number,
): CrossSection[] {
  const flip = (p: V2[]): V2[] => (turned ? p.map(([u, v]): V2 => [v, u]).reverse() : p);
  const { min, max } = shape.bounds();
  const [lo, hi] = turned ? [min[0], max[0]] : [min[1], max[1]];
  const far = 1000;
  const area = (p: V2[]) => arena.keep(shape.intersect([flip(p)])).area();
  const tabs: V2[][] = [];
  const { neck, head, length } = TAB;
  let last = Number.NEGATIVE_INFINITY;
  for (let v = lo + 6; v <= hi - 6; v += 1) {
    // Room for the tab, the material around it, and its root on the other side.
    const room = square(at - 6, v - 7, at + length + 2.5, v + 7);
    if (v - last < 42 || area(room) < 14 * (length + 8.5) - 0.5) continue;
    last = v;
    tabs.push(
      flip([
        [at - 0.5, v - neck],
        [at, v - neck],
        [at + length, v - head],
        [at + length, v + head],
        [at, v + neck],
        [at - 0.5, v + neck],
      ]),
    );
  }
  const left = arena.keep(shape.intersect([flip(square(-far, -far, at, far))]));
  const right = arena.keep(shape.intersect([flip(square(at + gap, -far, far, far))]));
  if (tabs.length === 0) return [left, right];
  const all = arena.keep(k.CrossSection.nonZero(tabs));
  const slots = arena.keep(all.offset(gap, 'Miter', 2));
  return [arena.keep(left.add(all)), arena.keep(right.subtract(slots))];
}

export interface BaseOptions {
  gap: number;
  /** Largest width and depth of a piece. */
  bed: number;
  /** Outlines that belong to the plate although nothing stands there. */
  ribs?: V2[][];
}

/** Builds the plate for parts that stand on z = 0. Its pieces are in place, their pockets at z = 0. */
export function buildBase(
  k: ManifoldToplevel,
  parts: Manifold[],
  { gap, bed, ribs = [] }: BaseOptions,
): Manifold[] {
  const arena = new Arena();
  const feet = feetOf(k, arena, parts);
  let outline = around(k, arena, feet, ribs);
  // A rim that is a little narrower at some places beats a plate in two pieces.
  const { min, max } = feet.bounds();
  const middle = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
  const half = bed / 2 - 0.1;
  if (Math.max(max[0] - min[0], max[1] - min[1]) < bed - 3)
    outline = arena.keep(
      outline.intersect([
        square(middle[0] - half, middle[1] - half, middle[0] + half, middle[1] + half),
      ]),
    );
  const pockets = pocketsFor(k, arena, feet, gap);

  let pieces = [outline];
  for (const turned of [false, true]) {
    const axis = turned ? 1 : 0;
    pieces = pieces.flatMap((p) => {
      const { min, max } = p.bounds();
      const length = max[axis] - min[axis];
      // The tabs stand out.
      const count = length <= bed ? 1 : Math.ceil(length / (bed - TAB.length));
      const out: CrossSection[] = [];
      let rest = p;
      for (let i = 1; i < count; i++) {
        const [one, more] = halve(k, arena, rest, min[axis] + (length * i) / count, turned, gap);
        out.push(one);
        rest = more;
      }
      return [...out, rest];
    });
  }
  const out = pieces.flatMap((shape) => slabs(shape, pockets, BASE.floor));
  arena.free();
  return out;
}

/** The pieces of a plate with pockets in it, whose floors are at z = 0. */
export function slabs(shape: CrossSection, pockets: CrossSection, floor: number): Manifold[] {
  const slab = shape.extrude(floor + BASE.pocket);
  const holes = pockets.extrude(BASE.pocket + 1);
  const sunk = holes.translate(0, 0, floor);
  const cut = slab.subtract(sunk);
  const placed = cut.translate(0, 0, -floor);
  for (const m of [slab, holes, sunk, cut]) m.delete();
  const bodies = placed.decompose();
  placed.delete();
  // Crumbs between two cuts hold nothing.
  const large = bodies.filter((b) => b.volume() > 300);
  for (const b of bodies) if (!large.includes(b)) b.delete();
  return large;
}
