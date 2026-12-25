/**
 * Takes a finished run apart so that every part can be lifted off the ones below it.
 *
 * The planner climbs from the finish to the start, and where two tracks cross, the later one is
 * always the upper one. So the run is shared out from the finish upwards: every zone gets all that is
 * below the top of its channel, down to the bed, unless a zone before it has it already. Nothing of a
 * zone is ever below something of an earlier one, which makes each part a stack of its own.
 */
import { dist, lerp, square } from './dmath.ts';
import { Arena, FOOT_HALF, fromMesh, type MeshData, sweep, toMesh, type V2 } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import { FINISH_WALL, funnelSurface, NAMEPLATE_DEPTH } from './planner.ts';
import type { FunnelInfo, Plan, Sample, SwitchInfo } from './types.ts';

export type ZoneKind = 'finish' | 'track' | 'switch' | 'helix' | 'funnel';

export interface Zone {
  kind: ZoneKind;
  /** Stretch of the main track, in mm from the start. */
  from: number;
  to: number;
  /** Centre lines without a jump in them, those of a second lane included. */
  lines: Sample[][];
  funnels: FunnelInfo[];
  forks: SwitchInfo[];
}

interface Feature {
  kind: 'switch' | 'helix' | 'funnel';
  from: number;
  to: number;
  funnel?: FunnelInfo;
  fork?: SwitchInfo;
  lane?: Sample[];
}

/** A stretch between two features that is shorter than this belongs to one of them. */
const SHORT = 70;
/** So much track before the first feature stands on its own. */
const LONG_START = 110;
const SLACK = 0.25;
/** The largest width and depth of a part, with some room to the edge of a bed of 256 mm. */
const WIDE = 244;
/** So much track is left on both sides when a wide stretch is cut. */
const REST = 60;
/** Room on the bed that two joined ends need around the middle of a seam. */
const JOINT_ROOM = 15;

/** The zones of a run in the order in which their parts are put together, the finish first. */
export function zonesOf(plan: Plan): Zone[] {
  const { pieces } = plan;
  const features: Feature[] = [];
  for (const p of pieces) {
    if (p.kind !== 'helix' && p.kind !== 'funnel' && p.kind !== 'switch') continue;
    const from = p.chunks[0][0].s;
    const last = p.chunks[p.chunks.length - 1];
    // The channel below a funnel begins inside the funnel's column.
    const beyond = p.funnel ? p.funnel.hole + 9 : 0;
    const to = last[last.length - 1].s + beyond;
    features.push({ kind: p.kind, from, to, funnel: p.funnel, fork: p.fork, lane: p.lane });
  }
  const end = plan.length;
  const seams = seamSpots(plan);
  /** How far a seam keeps from the feature below it. The guides need a wall on both sides to stand on,
   * and the last bit before a funnel is open to the bowl. */
  const ahead = ({ funnel: f }: Feature) =>
    f ? 9 + Math.sqrt(square(f.r) - square(Math.max(0, f.r - 2 * plan.track.ro))) : 11;
  const cutIn = (lo: number, hi: number, wish: number) => bestSeam(seams, lo, hi, wish);

  // Cuts from the start to the finish, each with the kind of the stretch before it.
  const stretches: Stretch[] = [];
  const first = features[0];
  if (!first) {
    const cut = end > 2 * SHORT ? cutIn(end * 0.4, end - 30, end - 45) : null;
    if (cut) stretches.push({ kind: 'track', to: cut });
  } else if (first.from > LONG_START) {
    const cut = cutIn(first.from * 0.5, first.from - ahead(first), first.from - ahead(first));
    if (cut) stretches.push({ kind: 'track', to: cut });
  }
  features.forEach((f, i) => {
    const next = features[i + 1];
    const until = next ? next.from : end - 28;
    const gap = until - f.to;
    if (!next) {
      const cut = gap > 6 ? cutIn(f.to, f.to + gap * (gap > 2 * SHORT ? 0.4 : 1), f.to + 4) : null;
      if (!cut) return;
      stretches.push({ kind: f.kind, to: cut, feature: f });
      if (gap <= 2 * SHORT) return;
      const other = cutIn(Math.max(cut + SHORT, f.to + gap * 0.6), until, until - 14);
      if (other) stretches.push({ kind: 'track', to: other });
      return;
    }
    const before = until - ahead(next);
    if (gap < SHORT) {
      const wish = Math.max(f.to, Math.min((f.to + until) / 2, before));
      const cut = cutIn(f.to, Math.max(f.to, before), wish);
      stretches.push({ kind: f.kind, to: cut ?? wish, feature: f });
      return;
    }
    const a = cutIn(f.to, f.to + gap * 0.35, f.to + 4) ?? f.to + 4;
    const b = cutIn(Math.min(until - gap * 0.4, before), before, before) ?? before;
    stretches.push({ kind: f.kind, to: a, feature: f }, { kind: 'track', to: b });
  });
  const lastFeature = features[features.length - 1];
  const claimed = stretches.some((s) => s.feature === lastFeature);
  stretches.push({ kind: 'finish', to: end, feature: claimed ? undefined : lastFeature });

  let from = pieces[0].chunks[0][0].s;
  const narrow = stretches.flatMap((s, i) =>
    halved(plan, seams, i > 0 ? stretches[i - 1].to : from, s),
  );
  const zones = narrow.map(({ kind, to, feature }): Zone => {
    const lines = linesBetween(plan, from, to);
    if (feature?.lane) lines.push(feature.lane);
    const zone: Zone = {
      kind,
      from,
      to,
      lines,
      funnels: feature?.funnel ? [feature.funnel] : [],
      forks: feature?.fork ? [feature.fork] : [],
    };
    from = to;
    return zone;
  });
  return zones.reverse();
}

/** Two neighbours as one zone. It is named after the one that is more than a plain track. */
export function joinZones(low: Zone, high: Zone): Zone {
  const plain = low.kind === 'track' || (low.kind === 'finish' && high.kind !== 'track');
  return {
    kind: plain ? high.kind : low.kind,
    from: high.from,
    to: low.to,
    lines: [...low.lines, ...high.lines],
    funnels: [...low.funnels, ...high.funnels],
    forks: [...low.forks, ...high.forks],
  };
}

interface Stretch {
  kind: ZoneKind;
  to: number;
  feature?: Feature;
}

/** Whether a zone is too wide for the usual bed. Only runs that are larger than that have such zones. */
export function isWide(plan: Plan, { from, to, lines, funnels }: Omit<Zone, 'kind' | 'forks'>) {
  const { start, finish, track } = plan;
  const { radius } = track.hopper;
  const discs = lines.flat().map(({ x, y }) => ({ x, y, r: track.ro }));
  for (const { cx: x, cy: y, r } of funnels) discs.push({ x, y, r });
  if (from <= plan.pieces[0].chunks[0][0].s) discs.push({ ...start.hopper, r: radius });
  if (to >= plan.length) discs.push(finish);
  return widthOf(discs) > WIDE;
}

const widthOf = (discs: readonly { x: number; y: number; r: number }[]): number =>
  (['x', 'y'] as const).reduce((widest, key) => {
    let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const d of discs) {
      low = Math.min(low, d[key] - d.r);
      high = Math.max(high, d[key] + d.r);
    }
    return Math.max(widest, high - low);
  }, 0);

/** Cuts a stretch beside its feature until every piece of it fits a bed. */
function halved(plan: Plan, seams: Spot[], from: number, stretch: Stretch): Stretch[] {
  const { kind, to, feature } = stretch;
  const wide = (lo: number, hi: number, own = feature) => {
    const funnels = own?.funnel ? [own.funnel] : [];
    return isWide(plan, { from: lo, to: hi, lines: linesBetween(plan, lo, hi), funnels });
  };
  if (!wide(from, to)) return [stretch];
  const free = seams.filter(
    ({ s }) =>
      s > from + REST && s < to - REST && !(feature && s > feature.from - 11 && s < feature.to),
  );
  const good = free.filter((p) => p.room > JOINT_ROOM);
  // As close to the middle as it can be, if possible where both halves are narrow enough.
  const spots = good.length > 0 ? good : free;
  const above = (s: number) => feature !== undefined && feature.to <= s;
  const fine = spots.filter(
    ({ s }) =>
      !wide(from, s, above(s) ? feature : undefined) &&
      !wide(s, to, above(s) ? undefined : feature),
  );
  const middle = (from + to) / 2;
  const [cut] = (fine.length > 0 ? fine : spots).sort(
    (a, b) => Math.abs(a.s - middle) - Math.abs(b.s - middle),
  );
  if (!cut) return [stretch];
  // The bowl stays with the finish, and the rest of a stretch is nothing but track.
  const upper = above(cut.s);
  const [first, second]: Stretch[] = [
    {
      kind: upper && feature ? feature.kind : 'track',
      to: cut.s,
      feature: upper ? feature : undefined,
    },
    { kind: upper && kind !== 'finish' ? 'track' : kind, to, feature: upper ? undefined : feature },
  ];
  return [...halved(plan, seams, from, first), ...halved(plan, seams, cut.s, second)];
}

interface Spot {
  s: number;
  /** Free ground around the wall here, up to the nearest thing that is not this track. */
  room: number;
}

/** Places where the track can be cut: level going, and what they have around them on the bed. */
function seamSpots(plan: Plan): Spot[] {
  const { track: t } = plan;
  const all = plan.pieces.flatMap((p) => [...p.chunks.flat(), ...(p.lane ?? [])]);
  const out: Spot[] = [];
  for (const p of plan.pieces) {
    if (!['straight', 'curve', 'wave', 'finish'].includes(p.kind)) continue;
    for (const a of p.chunks.flat()) {
      let room = 60;
      for (const q of all) {
        // What comes right before and after is the track itself.
        if (Math.abs(a.s - q.s) < 34 && Math.abs(a.z - q.z) < t.clear * 0.5) continue;
        const taken = a.z > q.z ? t.ro : FOOT_HALF;
        room = Math.min(room, dist(a.x, a.y, q.x, q.y) - taken);
      }
      for (const { funnel: f, fork } of plan.pieces) {
        if (f) room = Math.min(room, dist(a.x, a.y, f.cx, f.cy) - t.pillar - 3);
        if (fork) room = Math.min(room, dist(a.x, a.y, fork.x, fork.y) - t.pillar - 3);
      }
      const { start } = plan;
      room = Math.min(room, dist(a.x, a.y, start.x, start.y) - 6);
      out.push({ s: a.s, room });
    }
  }
  return out;
}

/** The spot closest to the wish that leaves room for a joint, else the one with the most room. */
function bestSeam(spots: Spot[], lo: number, hi: number, wish: number): number | null {
  const near = spots.filter((p) => p.s >= lo - 0.01 && p.s <= hi + 0.01);
  if (near.length === 0) return null;
  const good = near.filter((p) => p.room > JOINT_ROOM);
  if (good.length > 0)
    return good.reduce((a, b) => (Math.abs(b.s - wish) < Math.abs(a.s - wish) ? b : a)).s;
  return near.reduce((a, b) => (b.room > a.room ? b : a)).s;
}

/** The main track between two distances, in pieces without a jump. */
function linesBetween(plan: Plan, from: number, to: number): Sample[][] {
  const out: Sample[][] = [];
  for (const { chunks } of plan.pieces) {
    for (const chunk of chunks) {
      const mine: Sample[] = [];
      chunk.forEach((p, i) => {
        const before = chunk[i - 1];
        for (const cut of [from, to])
          if (before && before.s < cut - 0.01 && p.s > cut + 0.01)
            mine.push(between(before, p, cut));
        if (p.s >= from - 0.01 && p.s <= to + 0.01) mine.push(p);
      });
      if (mine.length > 1) out.push(mine);
    }
  }
  return out;
}

export function between(a: Sample, b: Sample, s: number): Sample {
  const f = (s - a.s) / (b.s - a.s);
  const mix = (key: keyof Sample) => lerp(a[key], b[key], f);
  return {
    x: mix('x'),
    y: mix('y'),
    z: mix('z'),
    h: mix('h'),
    k: mix('k'),
    wl: mix('wl'),
    wr: mix('wr'),
    s,
  };
}

/** Cuts a line where it bends so far that its sweep would touch itself. The pieces overlap. */
function bends(line: Sample[]): Sample[][] {
  const out: Sample[][] = [];
  let from = 0;
  for (let i = 1; i < line.length; i++) {
    if (Math.abs(line[i].h - line[from].h) < 2.2 && line[i].s - line[from].s < 90) continue;
    out.push(line.slice(from, Math.min(i + 2, line.length)));
    from = i;
  }
  if (line.length - from > 1) out.push(line.slice(from));
  return out;
}

/** Adds a point to both ends of a line, `d` further on. */
function stretch(line: Sample[], d: number): Sample[] {
  if (d <= 0) return line;
  const on = (a: Sample, b: Sample): Sample => {
    const f = d / Math.max(1e-6, dist(a.x, a.y, b.x, b.y));
    return { ...b, x: b.x + (b.x - a.x) * f, y: b.y + (b.y - a.y) * f, z: b.z + (b.z - a.z) * f };
  };
  return [on(line[1], line[0]), ...line, on(line[line.length - 2], line[line.length - 1])];
}

/**
 * All that belongs to a zone if nobody had it before: its channel and everything below. With a `gap`
 * it is what the zones above have to keep clear of, under a gable, so that they print over it.
 */
export function claim(
  k: ManifoldToplevel,
  arena: Arena,
  zone: Zone,
  plan: Plan,
  gap: number,
): Manifold[] {
  const { track: t } = plan;
  const solids: Manifold[] = [];
  const add = (m: Manifold) => solids.push(arena.keep(m));
  // Round things are built with many corners, so a little more than their size is claimed.
  const half = t.ro + SLACK + gap;
  // As much height as the channel above can spare. The rest is a short bridge.
  const ceiling = t.clear - t.rc - 1.2;
  const profile = (p: Sample): V2[] => {
    if (gap === 0)
      return [
        [-half, -p.z - 1],
        [half, -p.z - 1],
        [half, p.wl + 0.01],
        [-half, p.wr + 0.01],
      ];
    const eaves = Math.max(p.wl, p.wr) + gap;
    const ridge = Math.max(1, half + eaves - ceiling);
    return [
      [-half, -p.z - 1],
      [half, -p.z - 1],
      [half, eaves],
      [ridge, eaves + half - ridge],
      [-ridge, eaves + half - ridge],
      [-half, eaves],
    ];
  };
  for (const line of zone.lines)
    for (const bend of bends(stretch(line, gap))) add(sweep(k, bend, profile));
  const disc = (x: number, y: number, r: number, top: number) => {
    const wide = r + SLACK + gap;
    const flat = k.Manifold.cylinder(top + gap + 1, wide, wide, 96);
    add(flat.translate(x, y, -1));
    flat.delete();
  };
  for (const f of zone.funnels)
    disc(f.cx, f.cy, f.r + 1.8, f.z + funnelSurface(f.r, f.hole) + 11.5);
  for (const fork of zone.forks) disc(fork.x, fork.y, 9, fork.z + t.rc * 0.7);
  if (zone.to > plan.length - 1) {
    const { x, y, r } = plan.finish;
    disc(x, y, r + 2, FINISH_WALL);
    const edge = plan.size.footprint / 2;
    const front = -edge - 2;
    const box = (x0: number, x1: number, y1: number) => {
      const cube = k.Manifold.cube([x1 - x0, y1 - front, FINISH_WALL + gap + 1.01]);
      add(cube.translate(x0, front, -1));
      cube.delete();
    };
    box(-edge - 2, edge + 2, -edge + NAMEPLATE_DEPTH + 0.7);
    box(x - r * 0.62 - 0.1, x + r * 0.62 + 0.1, y);
  }
  return solids;
}

/** What is smaller than this, in mm³, is a chip and no part of its own. */
const CHIP = 6;
/** Soft edges stray this far from the shape that a zone claims. */
const STRAY = 0.12;

/** Shares a run out to its zones. Together, the meshes are the run again, without a gap. */
export function shareOut(
  k: ManifoldToplevel,
  plan: Plan,
  zones: Zone[],
  run: MeshData,
): MeshData[] {
  const arena = new Arena();
  let rest = arena.keep(fromMesh(k, run));
  const out: MeshData[] = [];
  zones.forEach((zone, i) => {
    if (i === zones.length - 1) {
      out.push(toMesh(rest));
      return;
    }
    const own = arena.keep(k.Manifold.union(claim(k, arena, zone, plan, 0)));
    const [mine, others] = rest.split(own).map((m) => arena.keep(m));
    const pieces = others.decompose().map((m) => arena.keep(m));
    const chips = pieces.filter((m) => m.volume() < CHIP);
    if (chips.length === 0) {
      out.push(toMesh(mine));
      rest = others;
      return;
    }
    // Chips along the edges of a zone would be specks in the colour of another one.
    const around = arena.keep(k.Manifold.union(claim(k, arena, zone, plan, STRAY)));
    const strays = new Set(
      chips.filter((chip) => {
        const beyond = arena.keep(chip.subtract(around));
        return beyond.volume() < chip.volume() * 0.1;
      }),
    );
    out.push(toMesh(arena.keep(k.Manifold.union([mine, ...strays]))));
    rest = arena.keep(k.Manifold.union(pieces.filter((m) => !strays.has(m))));
  });
  arena.free();
  return out;
}
