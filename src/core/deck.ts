/**
 * What stands between two storeys: pillars, the floor on top of them, and the pins that go through the
 * floor and hold everything in line. The floor is cut into four tiles that meet on the pillars.
 */
import type { CrossSection } from 'manifold-3d';
import { around, BASE, feetOf, halve, pocketsFor, slabs, square } from './base.ts';
import { cos, PI, sin } from './dmath.ts';
import { Arena, type V2 } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import { follow, inverse, type Turned, around as turnAround } from './pose.ts';

/** Thickness of a floor below the feet that stand on it, and the air above the hopper under it. */
export const DECK = { floor: 3.2, air: 2 };
/** Middles of the pillars. In front they leave room for the desk with the word. */
export const GRID = { x: [-155, 0, 155], y: [-144, 5.5, 155] } as const;
export const PILLARS: readonly V2[] = GRID.y.flatMap((y) => GRID.x.map((x): V2 => [x, y]));
/** Half the width across the flats of a pillar and of a pin, and how deep a pin sits in a pillar. */
export const PILLAR = { half: 9, pin: 4.5, deep: 20 };
/** No track comes closer to the middle of a pillar than this. */
export const GIRTH = PILLAR.half / cos(PI / 8);
/** The floor ends here. */
const EDGE = { side: 166, front: -155 };
/** The tiles meet a little beside the middle, so that those with tabs are as wide as the others. */
const SEAM = { x: -3.5, y: 2 };
/** Half the width of the beams at the border and at the seams. */
const BEAM = { border: 11, seam: 13.5 };

/** An octagon that stands on one of its flats when it lies down. */
const octagon = (half: number, x = 0, y = 0): V2[] =>
  Array.from({ length: 8 }, (_, i): V2 => {
    const a = ((i + 0.5) * PI) / 4;
    const r = half / cos(PI / 8);
    return [x + r * cos(a), y + r * sin(a)];
  });

/** The hole for a pin in a pillar, with a gable above it when the pillar lies on its front. */
function socket(half: number): V2[] {
  const ring = octagon(half);
  // The flat at the back reaches from corner 1 to corner 2.
  const flat = ring[1][0];
  return [ring[0], ring[1], [0, half + flat], ...ring.slice(2)];
}

/** From standing on the ground to lying on the front. */
const lying = (half: number): Turned => ({
  turn: turnAround([1, 0, 0], PI / 2),
  shift: [0, 0, half],
});

/** A pillar or a pin that stands on z = 0 in the middle, and how it lies on the bed. */
export interface Post {
  solid: Manifold;
  down: Turned;
}

export function buildPillar(k: ManifoldToplevel, length: number, gap: number): Post {
  const arena = new Arena();
  const shaft = arena.keep(k.Manifold.extrude([octagon(PILLAR.half)], length));
  const hole = arena.keep(k.Manifold.extrude([socket(PILLAR.pin + gap)], PILLAR.deep + 1.5));
  const low = arena.keep(hole.translate(0, 0, -1));
  const high = arena.keep(hole.translate(0, 0, length - PILLAR.deep - 0.5));
  const lower = arena.keep(shaft.subtract(low));
  const solid = lower.subtract(high);
  arena.free();
  return { solid, down: lying(PILLAR.half) };
}

export const buildPin = (k: ManifoldToplevel, length: number): Post => ({
  solid: k.Manifold.extrude([octagon(PILLAR.pin)], length),
  down: lying(PILLAR.pin),
});

/** How something that stands at a place gets onto the bed. */
export const downFrom = (x: number, y: number, z: number, down: Turned): Turned =>
  follow(inverse({ turn: [0, 0, 0, 1], shift: [x, y, z] }), down);

/** The beams between the pillars. */
export function ribs(): V2[][] {
  const [x0, x1, x2] = GRID.x;
  const [y0, y1, y2] = GRID.y;
  const { border: b, seam: s } = BEAM;
  return [
    ...[x0, x2].map((x) => square(x - b, y0 - b, x + b, y2 + b)),
    ...[y0, y2].map((y) => square(x0 - b, y - b, x2 + b, y + b)),
    square(x1 - s, y0 - b, x1 + s, y2 + b),
    square(x0 - b, y1 - s, x2 + b, y1 + s),
  ];
}

export interface DeckOptions {
  /** What stands on the floor, on z = 0. */
  feet: Manifold[];
  /** Whether pillars stand on it as well. */
  pillars: boolean;
  /** The hole that marbles fall through. */
  hole: { x: number; y: number; r: number };
  gap: number;
}

/** The four tiles of a floor in their places. Their pockets are at z = 0. */
export function buildDeck(k: ManifoldToplevel, options: DeckOptions): Manifold[] {
  const { hole, gap } = options;
  const arena = new Arena();
  const shape = (rings: V2[][]) => arena.keep(k.CrossSection.nonZero(rings));
  const feet = feetOf(k, arena, options.feet);
  const wide = around(k, arena, feet, [...ribs(), octagon(hole.r + 9, hole.x, hole.y)]);
  const { side, front } = EDGE;
  const inside = arena.keep(wide.intersect([square(-side, front, side, side)]));
  const pins = PILLARS.map(([x, y]) => octagon(PILLAR.pin + gap, x, y));
  const well = arena.keep(k.CrossSection.circle(hole.r, 64));
  const moved = arena.keep(well.translate([hole.x, hole.y]));
  const holes = arena.keep(shape(pins).add(moved));
  const outline = arena.keep(inside.subtract(holes));
  const pockets = [pocketsFor(k, arena, feet, gap)];
  if (options.pillars)
    pockets.push(shape(PILLARS.map(([x, y]) => octagon(PILLAR.half + gap, x, y))));
  const sunk = arena.keep(k.CrossSection.union(pockets));
  const cut = (p: CrossSection, at: number, turned: boolean) => halve(k, arena, p, at, turned, gap);
  const tiles = cut(outline, SEAM.x, false).flatMap((p) => cut(p, SEAM.y, true));
  const out = tiles.flatMap((tile) => slabs(tile, sunk, DECK.floor));
  arena.free();
  return out;
}

/** The outline of a pillar's foot, for the plate on the table. */
export const footprints = (k: ManifoldToplevel): Manifold[] =>
  PILLARS.map(([x, y]) => k.Manifold.extrude([octagon(PILLAR.half, x, y)], BASE.pocket + 2));
