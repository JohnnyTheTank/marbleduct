/**
 * Takes a finished run apart so that every part can be lifted off the ones below it.
 *
 * The planner climbs from the finish to the start, and where two tracks cross, the later one is
 * always the upper one. So the run is shared out from the finish upwards: every zone gets all that is
 * below the top of its channel, down to the bed, unless a zone before it has it already. Nothing of a
 * zone is ever below something of an earlier one, which makes each part a stack of its own.
 */
import { dist, lerp } from './dmath.ts';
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
  funnel?: FunnelInfo;
  fork?: SwitchInfo;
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
/** Room on the bed that two joined ends need on both sides of a seam. */
const JOINT_ROOM = 9;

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
  const cutIn = (lo: number, hi: number, wish: number) => bestSeam(seams, lo, hi, wish);

  // Cuts from the start to the finish, each with the kind of the stretch before it.
  const stretches: { kind: ZoneKind; to: number; feature?: Feature }[] = [];
  const first = features[0];
  if (!first) {
    const cut = end > 2 * SHORT ? cutIn(end * 0.4, end - 30, end - 45) : null;
    if (cut) stretches.push({ kind: 'track', to: cut });
  } else if (first.from > LONG_START) {
    const cut = cutIn(first.from * 0.6, first.from, first.from - 4);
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
    if (gap < SHORT) {
      const cut = cutIn(f.to, until, (f.to + until) / 2);
      stretches.push({ kind: f.kind, to: cut ?? (f.to + until) / 2, feature: f });
      return;
    }
    const a = cutIn(f.to, f.to + gap * 0.35, f.to + 4) ?? f.to + 4;
    const b = cutIn(until - gap * 0.35, until, until - 4) ?? until - 4;
    stretches.push({ kind: f.kind, to: a, feature: f }, { kind: 'track', to: b });
  });
  const lastFeature = features[features.length - 1];
  const claimed = stretches.some((s) => s.feature === lastFeature);
  stretches.push({ kind: 'finish', to: end, feature: claimed ? undefined : lastFeature });

  let from = pieces[0].chunks[0][0].s;
  const zones = stretches.map(({ kind, to, feature }): Zone => {
    const lines = linesBetween(plan, from, to);
    if (feature?.lane) lines.push(feature.lane);
    const zone: Zone = { kind, from, to, lines, funnel: feature?.funnel, fork: feature?.fork };
    from = to;
    return zone;
  });
  return zones.reverse();
}

interface Spot {
  s: number;
  /** Free ground between the wall here and the nearest track below. */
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
      for (const q of all)
        if (a.z - q.z > t.clear * 0.6) room = Math.min(room, dist(a.x, a.y, q.x, q.y) - t.ro);
      out.push({ s: a.s, room });
    }
  }
  return out;
}

/** The spot closest to the wish that leaves room for a joint, else the one with the most room. */
function bestSeam(spots: Spot[], lo: number, hi: number, wish: number): number | null {
  const near = spots.filter((p) => p.s >= lo - 0.01 && p.s <= hi + 0.01);
  if (near.length === 0) return null;
  const good = near.filter((p) => p.room > FOOT_HALF + JOINT_ROOM);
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

function between(a: Sample, b: Sample, s: number): Sample {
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

/**
 * All that belongs to a zone if nobody had it before: its channel and everything below. With a `gap`
 * it is what the zones above have to keep clear of, under a gable, so that they print over it.
 */
function claim(k: ManifoldToplevel, arena: Arena, zone: Zone, plan: Plan, gap: number): Manifold {
  const { track: t } = plan;
  const solids: Manifold[] = [];
  const add = (m: Manifold) => solids.push(arena.keep(m));
  // Round things are built with many corners, so a little more than their size is claimed.
  const half = t.ro + (gap || SLACK);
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
  for (const line of zone.lines) for (const bend of bends(line)) add(sweep(k, bend, profile));
  const disc = (x: number, y: number, r: number, top: number) => {
    const wide = r + (gap || SLACK);
    const flat = k.Manifold.cylinder(top + gap + 1, wide, wide, 96);
    add(flat.translate(x, y, -1));
    flat.delete();
  };
  const { funnel: f, fork } = zone;
  if (f) disc(f.cx, f.cy, f.r + 1.8, f.z + funnelSurface(f.r, f.hole) + 11.5);
  if (fork) disc(fork.x, fork.y, 9, fork.z + t.rc * 0.7);
  if (zone.kind === 'finish') {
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
  return arena.keep(k.Manifold.union(solids));
}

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
    const [mine, others] = rest.split(claim(k, arena, zone, plan, 0));
    out.push(toMesh(arena.keep(mine)));
    rest = arena.keep(others);
  });
  arena.free();
  return out;
}
