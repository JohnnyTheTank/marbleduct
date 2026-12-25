/**
 * Cuts a run into parts that are printed on their own and put together like a puzzle: the ends of two
 * parts hold each other with dovetails at the foot and with guides beside the channel. Everything goes
 * in from above, one part after the other, from the finish up to the start.
 */

import { cos, dist, sin } from './dmath.ts';
import { Arena, type MeshData, OVERLAP, sweep, toMesh, type V2 } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import { checkPrint, type Floating } from './printcheck.ts';
import { between, claim, isWide, joinZones, type Zone } from './split.ts';
import type { Plan, Sample } from './types.ts';

/** The place where two parts meet, seen in rolling direction: the upper part ends, the lower begins. */
interface Seam {
  at: Sample;
  /** The track around it, both parts of it. */
  line: Sample[];
}

/** How the ends of two parts hold each other. All of it can be lifted straight up. */
const JOINT = {
  /** The guides beside the channel: length on the lower part and on the upper one, thickness. */
  root: 5,
  reach: 5.5,
  cheek: 1.8,
  /** The plates at the foot: length, half their width, height. */
  plate: 11,
  half: 10.8,
  height: 3.4,
  /** The dovetails: length, half widths at neck and head, distance from the middle. */
  tail: 5.5,
  neck: 1.7,
  head: 2.7,
  side: 6.1,
};

function seamAt(plan: Plan, s: number): Seam {
  const track = plan.pieces.flatMap((p) => p.chunks.flat());
  const line = track.filter((p) => Math.abs(p.s - s) < 16);
  const i = Math.max(
    1,
    line.findIndex((p) => p.s >= s - 0.01),
  );
  const [a, b] = [line[i - 1], line[i]];
  return { at: b.s - a.s > 0.01 ? between(a, b, s) : b, line };
}

/**
 * Two guides on the lower part that take the end of the upper channel between them. As a `guard`, it
 * is the room that other parts have to leave for them, down to the bed.
 */
function guides(
  k: ManifoldToplevel,
  { at, line }: Seam,
  plan: Plan,
  gap: number,
  guard = false,
): Manifold[] {
  const { track: t } = plan;
  const along = (us: number[]): Sample[] =>
    us.flatMap((u) => {
      const s = at.s + u;
      const i = line.findIndex((p) => p.s >= s);
      return i > 0 && line[i].s - line[i - 1].s > 1e-6 ? [between(line[i - 1], line[i], s)] : [];
    });
  // The lower part begins a little before the seam.
  const stops = [-JOINT.reach, -2.5, -0.7, -OVERLAP, 2, JOINT.root];
  const near = along(stops);
  if (near.length < stops.length) return [];
  const outer = t.ro + gap + JOINT.cheek;
  const low = t.ro * (1 - Math.SQRT2) - 0.6;
  const top = 6.2;
  const profile = (p: Sample): V2[] => {
    const u = p.s - at.s;
    if (guard) {
      // The end of the upper channel goes in between the guides, but not further.
      const from = u > -OVERLAP - 0.01 ? t.ro - 0.6 - gap : t.ro + 0.02;
      return [
        [from, -p.z - 1],
        [outer + gap, -p.z - 1],
        [outer + gap, top + gap],
        [from, top + gap],
      ];
    }
    // Over the lower part it is one with the wall; beyond, it keeps its distance and rises.
    const inner = u > -OVERLAP - 0.01 ? t.ro - 0.6 : t.ro + gap;
    const base = low + Math.max(0, -u) + (inner - t.ro + 0.6);
    return [
      [inner, base],
      [outer, base + outer - inner],
      [outer, top],
      [inner, top],
    ];
  };
  // Beside a bowl that the channel runs into, there is no wall to stand on. What is a guide and what
  // is kept free for it must agree on that, so both of them ask at the same places.
  const bowls = plan.pieces.flatMap((p) => p.funnel ?? []);
  const sides = [1, -1].filter((side) =>
    near.every((p) =>
      bowls.every((f) => {
        const [x, y] = [p.x - sin(p.h) * side * t.ro, p.y + cos(p.h) * side * t.ro];
        return dist(x, y, f.cx, f.cy) > f.r + 1;
      }),
    ),
  );
  const [first, last] = [stops[0] - gap, stops[stops.length - 1] + gap];
  const path = guard ? along([first, ...stops, last]) : near;
  return sides.map((side) =>
    sweep(
      k,
      path,
      (p) => {
        const ring = profile(p);
        return side > 0 ? ring : ring.map(([v, z]): V2 => [-v, z]).reverse();
      },
      !guard,
    ),
  );
}

type Outline = V2[];

/** Outlines of the foot plate of the lower part with its two dovetails, or of the upper part. */
function footPlate(lower: boolean): Outline[] {
  const { plate, half, tail, neck, head, side } = JOINT;
  if (!lower)
    return [
      [
        [-plate, -half],
        [0, -half],
        [0, half],
        [-plate, half],
      ],
    ];
  const tails = [side, -side].map(
    (v): Outline => [
      [0.5, v - neck],
      [0.5, v + neck],
      [0, v + neck],
      [-tail, v + head],
      [-tail, v - head],
      [0, v - neck],
    ],
  );
  return [
    [
      [0, -half],
      [plate, -half],
      [plate, half],
      [0, half],
    ],
    ...tails,
  ];
}

function standing(
  k: ManifoldToplevel,
  arena: Arena,
  outlines: Outline[],
  { x, y, h }: Sample,
  height: number,
  grow = 0,
): Manifold {
  const shapes = outlines.map((o) => arena.keep(k.CrossSection.nonZero([o])));
  const flat = arena.keep(k.CrossSection.union(shapes));
  const wide = grow > 0 ? arena.keep(flat.offset(grow, 'Miter', 2)) : flat;
  const solid = arena.keep(wide.extrude(height + grow));
  return arena.keep(arena.keep(solid.rotate([0, 0, (h * 180) / Math.PI])).translate(x, y, 0));
}

export interface CutOptions {
  /** Free space between two parts, in mm. */
  gap: number;
}

export interface CutPart {
  /** Zones that make up the part, the lowest first. */
  zones: number[];
  mesh: MeshData;
  flaws: Flaws;
}

/**
 * Cuts runs into parts that are put together from the finish upwards. What a zone claims depends on the
 * plan only, so it is worked out once for all runs that are built from it.
 */
export class Cutter {
  private readonly k: ManifoldToplevel;
  private readonly plan: Plan;
  private readonly options: CutOptions;
  private readonly arena = new Arena();
  private readonly shapes = new Map<string, Manifold>();

  constructor(k: ManifoldToplevel, plan: Plan, options: CutOptions) {
    this.k = k;
    this.plan = plan;
    this.options = options;
  }

  /** Frees the shapes that were kept for the next run. */
  free(): void {
    this.arena.free();
    this.shapes.clear();
  }

  private keep(key: string, make: () => Manifold[]): Manifold {
    const known = this.shapes.get(key);
    if (known) return known;
    const all = make();
    const shape = all.length === 1 ? all[0] : this.arena.keep(this.k.Manifold.union(all));
    // Asked for its size, a solid is worked out now and not again with every use.
    shape.numTri();
    this.shapes.set(key, shape);
    return shape;
  }

  /** All of a zone, or with a gap what others have to keep clear of. */
  private claimed(zone: Zone, gap: number): Manifold {
    return this.keep(`${zone.from}-${zone.to}/${gap}`, () =>
      claim(this.k, this.arena, zone, this.plan, gap),
    );
  }

  /** What the lower part of a seam adds, and what that keeps others from. */
  private joint(s: number, guard: boolean): Manifold {
    const { k, arena } = this;
    const { gap } = this.options;
    return this.keep(`${s}/${guard}`, () => {
      const seam = seamAt(this.plan, s);
      const plate = standing(k, arena, footPlate(true), seam.at, JOINT.height, guard ? gap : 0);
      const sides = guides(k, seam, this.plan, gap, guard);
      return [plate, ...sides.map((g) => arena.keep(g))];
    });
  }

  /** What the upper part of a seam stands on, and what that keeps later parts from. */
  private upperFoot(s: number, guard = false): Manifold {
    const { at } = seamAt(this.plan, s);
    const gap = guard ? this.options.gap : 0;
    return this.keep(`${s}/upper/${guard}`, () => [
      standing(this.k, this.arena, footPlate(false), at, JOINT.height, gap),
    ]);
  }

  /** Everything that the zones up to this one, and their joints, keep others from. */
  private taken(zones: Zone[], ends: boolean[], i: number): Manifold {
    const key = `taken/${zones
      .slice(0, i + 1)
      .map((z, n) => `${z.from}${ends[n] ? '|' : ''}`)
      .join(' ')}`;
    return this.keep(key, () => [
      ...(i > 0 ? [this.taken(zones, ends, i - 1)] : []),
      this.claimed(zones[i], this.options.gap),
      ...(ends[i] ? [this.joint(zones[i].from, true)] : []),
      ...(i > 0 && ends[i - 1] ? [this.upperFoot(zones[i - 1].from, true)] : []),
    ]);
  }

  /**
   * The parts of a run. `groups` says which part a zone belongs to; neighbours with the same number
   * stay in one piece. With `only`, all other parts are left out.
   */
  cut(run: Manifold, zones: Zone[], groups: readonly number[], only?: (n: number) => boolean) {
    const parts: number[][] = [];
    zones.forEach((_, i) => {
      if (i > 0 && groups[i] === groups[i - 1]) parts[parts.length - 1].push(i);
      else parts.push([i]);
    });
    /** Whether a part ends with the zone. */
    const ends = zones.map((_, i) => i < zones.length - 1 && groups[i] !== groups[i + 1]);
    const arena = new Arena();
    const { union } = this.k.Manifold;
    const out: CutPart[] = [];
    parts.forEach((own, n) => {
      if (only && !only(n)) return;
      const [first, last] = [own[0], own[own.length - 1]];
      const extra: Manifold[] = [];
      if (first > 0) extra.push(this.upperFoot(zones[first - 1].from));
      if (ends[last]) extra.push(this.joint(zones[last].from, false));
      let mine = run;
      if (ends[last]) {
        const claims = own.map((i) => this.claimed(zones[i], 0));
        mine = arena.keep(run.intersect(arena.keep(union(claims))));
      }
      if (extra.length > 0) mine = arena.keep(union([mine, ...extra]));
      if (first > 0) mine = arena.keep(mine.subtract(this.taken(zones, ends, first - 1)));
      const bodies = mine.decompose().map((m) => arena.keep(m));
      const body = bodies.reduce((a, b) => (b.volume() > a.volume() ? b : a));
      out.push({ zones: own, ...trimmed(this.k, arena, body) });
    });
    arena.free();
    return out;
  }
}

/** What keeps a part from being printed on its own. */
export interface Flaws {
  /** Spots that would begin in mid-air. */
  floating: Floating[];
  /** Height compared to the narrowest width of the foot. */
  slim: number;
}

/** A part that grows on its own for longer than this is not left to chance, in mm. */
export const MAX_FLOATING = 1.2;
/** Parts that are higher than this, compared to their foot, could be knocked over by the nozzle. */
export const MAX_SLIM = 5.5;

export function flawsOf(mesh: MeshData): Flaws {
  const { positions: v } = mesh;
  let top = 0;
  const foot: V2[] = [];
  for (let i = 0; i < v.length; i += 3) {
    top = Math.max(top, v[i + 2]);
    if (v[i + 2] < 0.05) foot.push([v[i], v[i + 1]]);
  }
  let width = Number.POSITIVE_INFINITY;
  for (let a = 0; a < 180; a += 7.5) {
    const c = Math.cos((a * Math.PI) / 180);
    const s = Math.sin((a * Math.PI) / 180);
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const [x, y] of foot) {
      lo = Math.min(lo, x * c + y * s);
      hi = Math.max(hi, x * c + y * s);
    }
    width = Math.min(width, hi - lo);
  }
  const floating = checkPrint(mesh).floating.filter((f) => f.height > MAX_FLOATING);
  return { floating, slim: top / Math.max(1, width) };
}

/** Largest lump that may be cut off a part: its height in mm, and the ceiling it leaves, in mm². */
const LUMP = { height: 9, ceiling: 16 };

/**
 * Borders between parts sometimes leave a small lump below a wall that hangs in the air. Without it,
 * the printer has a bridge of a few millimetres to draw instead. Returns null if there is none.
 */
export function withoutLumps(
  k: ManifoldToplevel,
  part: Manifold,
  floating: readonly Floating[],
): Manifold | null {
  const arena = new Arena();
  const lumps: Manifold[] = [];
  const reach = 20;
  // Just below the height at which a lump meets the rest, it still is a body of its own.
  for (const { at, height } of floating) {
    if (height > LUMP.height) continue;
    const [x, y, z] = at;
    const cube = arena.keep(k.Manifold.cube([2 * reach, 2 * reach, height + 0.01]));
    const slab = arena.keep(cube.translate(x - reach, y - reach, z - 0.05));
    for (const m of arena.keep(part.intersect(slab)).decompose()) {
      arena.keep(m);
      const { min, max } = m.boundingBox();
      const here =
        min[0] <= x + 0.05 && max[0] >= x - 0.05 && min[1] <= y + 0.05 && max[1] >= y - 0.05;
      const low = Math.abs(min[2] - z) < 0.05;
      const inside =
        max[0] < x + reach - 0.1 && min[0] > x - reach + 0.1 && max[1] < y + reach - 0.1;
      // Ceilings that are almost level become a lot wider within the last bit.
      const ceiling = () => arena.keep(m.slice(max[2] - 0.002)).area();
      if (here && low && inside && ceiling() < LUMP.ceiling) lumps.push(m);
    }
  }
  const cut = lumps.length > 0 ? part.subtract(arena.keep(k.Manifold.union(lumps))) : null;
  arena.free();
  return cut;
}

function trimmed(
  k: ManifoldToplevel,
  arena: Arena,
  part: Manifold,
): { mesh: MeshData; flaws: Flaws } {
  const mesh = toMesh(part);
  const flaws = flawsOf(mesh);
  const cut = withoutLumps(k, part, flaws.floating);
  if (!cut) return { mesh, flaws };
  const better = toMesh(arena.keep(cut));
  return { mesh: better, flaws: flawsOf(better) };
}

/** Whether nothing speaks against printing a part. */
export const isSound = (flaws: Flaws) => flaws.floating.length === 0 && flaws.slim <= MAX_SLIM;

/** The two zones to join when one of them cannot be printed on its own: the lower one of them. */
export function partner(zones: Zone[], weak: number): number {
  // Rather with a plain track than with something that people would like to see in its own colour.
  const plain = (i: number) => zones[i]?.kind === 'track';
  const up = weak === 0 || (weak < zones.length - 1 && plain(weak + 1) && !plain(weak - 1));
  return up ? weak : weak - 1;
}

/**
 * Joins zones that cannot be printed on their own with a neighbour, until each of them can. In the end
 * that is the whole run, so it always works out.
 */
export function soundZones(
  cutter: Cutter,
  plan: Plan,
  zones: Zone[],
  run: Manifold,
  flaws: Flaws[],
): Zone[] {
  let out = zones;
  const known = [...flaws];
  for (;;) {
    const weak = known.findIndex((f) => !isSound(f));
    if (weak < 0 || out.length === 1) return out;
    const attempt = (i: number) => {
      const zones = [...out.slice(0, i), joinZones(out[i], out[i + 1]), ...out.slice(i + 2)];
      const groups = zones.map((_, n) => n);
      return { i, zones, flaws: cutter.cut(run, zones, groups, (n) => n === i)[0].flaws };
    };
    const works = ({ i, zones, flaws }: ReturnType<typeof attempt>) =>
      isSound(flaws) && !isWide(plan, zones[i]);
    const first = partner(out, weak);
    let best = attempt(first);
    // The other neighbour, if this one does not help.
    const other = first === weak ? weak - 1 : weak;
    if (!works(best) && other >= 0 && other < out.length - 1) {
      const second = attempt(other);
      if (works(second) || (!isSound(best.flaws) && isSound(second.flaws))) best = second;
    }
    out = best.zones;
    known.splice(best.i, 2, best.flaws);
  }
}
