/**
 * Turns a plan into one watertight, support-free solid.
 *
 * Solids first: every channel is a hexagonal gutter whose underside runs down at 45 degrees into a
 * thin arcade wall that reaches the bed. Cuts last: the tunnel a marble needs is swept along the whole
 * centre line and subtracted from everything at once. Its roof is a 45 degree gable, so wherever a wall
 * crosses an older track, the crossing prints as an arch and the marble has room by construction.
 */
import { clamp, cos, dist, lerp, PI, sin, TAU } from './dmath.ts';
import { flipperPocket } from './flipper.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import type { TrackSpec } from './params.ts';
import { FINISH_WALL, funnelSurface, rimOf } from './planner.ts';
import type { FunnelInfo, HelixInfo, Piece, Plan, Sample, SwitchInfo } from './types.ts';

export type V2 = [number, number];
type V3 = [number, number, number];

export const FOOT = 1.6;
export const FOOT_HALF = 6.5;
/** Spacing and storey height of the arcades. */
const ARCH_PITCH = 26;
const STOREY = 46;

export interface MeshData {
  positions: Float32Array;
  indices: Uint32Array;
}

export interface Solid {
  mesh: MeshData;
  volume: number;
  size: V3;
  min: V3;
  max: V3;
  bodies: number;
  genus: number;
}

export function toMesh(m: Manifold): MeshData {
  const mesh = m.getMesh();
  const n = mesh.vertProperties.length / mesh.numProp;
  const positions = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    positions[i * 3] = mesh.vertProperties[i * mesh.numProp];
    positions[i * 3 + 1] = mesh.vertProperties[i * mesh.numProp + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * mesh.numProp + 2];
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}

export function fromMesh(k: ManifoldToplevel, mesh: MeshData): Manifold {
  return new k.Manifold(
    new k.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices }),
  );
}

/** Collects everything the kernel allocates, so that it can be freed in one go. */
export class Arena {
  // A set, because the union of a single part is that part itself.
  private readonly items = new Set<{ delete(): void }>();
  keep<T extends { delete(): void }>(item: T): T {
    this.items.add(item);
    return item;
  }
  free(): void {
    for (const m of this.items) m.delete();
    this.items.clear();
  }
}

/** Neighbouring sweeps overlap by this much: faces that merely touch can leave a skin behind. */
export const OVERLAP = 0.3;

/**
 * Sweeps a convex profile, given counter-clockwise in (left, up), along the samples. `exact` ends it
 * at the first and the last one instead of a little beyond.
 */
export function sweep(
  k: ManifoldToplevel,
  line: Sample[],
  profile: (p: Sample) => V2[],
  exact = false,
): Manifold {
  const samples = exact
    ? line
    : [extend(line[1], line[0]), ...line, extend(line[line.length - 2], line[line.length - 1])];
  const rings = samples.map(profile);
  const m = rings[0].length;
  const verts = new Float32Array(samples.length * m * 3);
  samples.forEach((p, i) => {
    const nx = -sin(p.h);
    const ny = cos(p.h);
    rings[i].forEach(([u, v], j) => {
      const o = (i * m + j) * 3;
      verts[o] = p.x + nx * u;
      verts[o + 1] = p.y + ny * u;
      verts[o + 2] = p.z + v;
    });
  });
  const tris: number[] = [];
  const last = samples.length - 1;
  for (let i = 0; i < last; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * m + j;
      const b = i * m + ((j + 1) % m);
      const c = b + m;
      const d = a + m;
      tris.push(a, b, c, a, c, d);
    }
  }
  for (let j = 1; j < m - 1; j++) {
    tris.push(0, j + 1, j);
    tris.push(last * m, last * m + j, last * m + j + 1);
  }
  return new k.Manifold(
    new k.Mesh({ numProp: 3, vertProperties: verts, triVerts: new Uint32Array(tris) }),
  );
}

/** The point `OVERLAP` past `end`, on the line that comes from `before`. */
function extend(before: Sample, end: Sample): Sample {
  const f = OVERLAP / Math.max(1e-6, dist(before.x, before.y, end.x, end.y));
  return {
    ...end,
    x: end.x + (end.x - before.x) * f,
    y: end.y + (end.y - before.y) * f,
    z: end.z + (end.z - before.z) * f,
  };
}

/** The marble's tunnel: round below, a 45 degree gable above. */
export function tunnelProfile(r: number, segments = 30): V2[] {
  const out: V2[] = [];
  const from = (3 * PI) / 4;
  const sweepAngle = (3 * PI) / 2;
  for (let i = 0; i <= segments; i++) {
    const a = from + (sweepAngle * i) / segments;
    out.push([cos(a) * r, sin(a) * r]);
  }
  out.push([0, r * Math.SQRT2]);
  return out;
}

function gutterProfile(t: TrackSpec, p: Sample): V2[] {
  const half = t.curtain / 2;
  const shoulder = t.ro * (1 - Math.SQRT2);
  return [
    [-half, -t.keel],
    [half, -t.keel],
    [t.ro, shoulder],
    [t.ro, p.wl],
    [-t.ro, p.wr],
    [-t.ro, shoulder],
  ];
}

/** Pointed arch, nowhere flatter than 45 degrees. Returned counter-clockwise, sill first. */
export function archPolygon(width: number, height: number): V2[] {
  const half = width / 2;
  const rise = clamp(height * 0.62, half, width * 1.05);
  const spring = height - rise;
  // Between a straight line and a parabola, so that the two sides meet at 45 degrees or steeper.
  const bend = clamp(rise / half, 1, 2) - 1;
  const right: V2[] = [];
  const n = 5;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    right.push([half * (1 - t * (1 - bend + bend * t)), spring + rise * t]);
  }
  const left = right.map(([x, y]): V2 => [-x, y]).reverse();
  return [[-half, 0], [half, 0], ...right, [0, height], ...left];
}

/** A stretch of track that stands on an unbroken arcade wall. */
class WallRun {
  readonly chunks: Sample[][] = [];

  get first(): Sample {
    return this.chunks[0][0];
  }

  get last(): Sample {
    const chunk = this.chunks[this.chunks.length - 1];
    return chunk[chunk.length - 1];
  }

  /** Lowest centre line between two distances, and the pose in the middle. */
  span(s0: number, s1: number): { z: number; x: number; y: number; h: number } {
    const all = this.chunks.flat();
    const sm = (s0 + s1) / 2;
    let z = Number.POSITIVE_INFINITY;
    let mid = 0;
    for (let i = 0; i < all.length; i++) {
      const next = all[Math.min(i + 1, all.length - 1)];
      const prev = all[Math.max(i - 1, 0)];
      if (next.s >= s0 && prev.s <= s1) z = Math.min(z, all[i].z);
      if (all[i].s <= sm) mid = i;
    }
    const a = all[mid];
    const b = all[Math.min(mid + 1, all.length - 1)];
    const f = b.s > a.s ? clamp((sm - a.s) / (b.s - a.s), 0, 1) : 0;
    return { z, x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), h: lerp(a.h, b.h, f) };
  }

  /** Height ranges in which other tracks run through the wall between two distances. */
  occupied(
    track: Sample[],
    s0: number,
    s1: number,
    z: number,
    t: TrackSpec,
    seams: readonly number[],
  ): V2[] {
    const wall = this.chunks.flat().filter((p) => p.s >= s0 - 4 && p.s <= s1 + 4);
    // Taken apart, the wall also makes room for the outside of the channel below.
    const reach = t.ro + 4;
    const zone = (s: number) => seams.filter((x) => x < s).length;
    const mine = zone((s0 + s1) / 2);
    const out: V2[] = [];
    for (const q of track) {
      if (z - q.z < t.clear * 0.7) continue;
      if (!wall.some((p) => dist(p.x, p.y, q.x, q.y) < reach)) continue;
      // Under the channel, the wall belongs to the part below. A window across the border between
      // the two would leave its rim without a hold.
      const across =
        zone(q.s) !== mine &&
        !wall.every((p) =>
          track.some((o) => Math.abs(o.z - q.z) < 8 && dist(p.x, p.y, o.x, o.y) < t.ro - 1),
        );
      out.push([across ? 0 : q.z - t.keel - 1, q.z + t.apex + 5]);
    }
    return out;
  }
}

/** Free parts of [lo, hi] after removing the taken ranges. */
function freeRanges(lo: number, hi: number, taken: V2[]): V2[] {
  let ranges: V2[] = [[lo, hi]];
  for (const [a, b] of taken) {
    ranges = ranges.flatMap(([x, y]): V2[] => {
      if (b <= x || a >= y) return [[x, y]];
      const out: V2[] = [];
      if (a > x) out.push([x, a]);
      if (b < y) out.push([b, y]);
      return out;
    });
  }
  return ranges;
}

export interface BuildOptions {
  /** Skip the arcades' windows: faster, and the marble does not notice. */
  windows?: boolean;
  /** Spots that floated in an earlier build: no windows around them. */
  solid?: readonly { at: readonly [number, number, number] }[];
  /** Distances from the start where the run may be cut: a pillar stands there instead of a window. */
  seams?: readonly number[];
}

/** Builds the run as one solid. The caller frees the result. */
export function buildRun(k: ManifoldToplevel, plan: Plan, options: BuildOptions = {}): Manifold {
  const { windows = true, solid = [], seams = [] } = options;
  const { Manifold: M } = k;
  const t = plan.track;
  const arena = new Arena();
  const solids: Manifold[] = [];
  const cuts: Manifold[] = [];
  const add = (m: Manifold) => solids.push(arena.keep(m));
  const cut = (m: Manifold) => cuts.push(arena.keep(m));
  const runs: WallRun[] = [new WallRun()];
  const lanes: WallRun[] = [];
  const tunnel = tunnelProfile(t.rc);

  for (const line of tunnelLines(plan.pieces)) cut(sweep(k, line, () => tunnel));
  for (const { lane, fork } of plan.pieces) {
    if (!lane || !fork) continue;
    const alone: Piece = { kind: 'switch', chunks: [lane] };
    cut(sweep(k, lane, () => tunnel));
    for (const chunk of splitChunks(alone)) add(sweep(k, chunk, (p) => gutterProfile(t, p)));
    const run = new WallRun();
    run.chunks.push(...splitChunks(alone));
    lanes.push(run);
    island(k, add, fork, t);
    cut(flipperPocket(k, t, fork));
  }
  for (const piece of plan.pieces) {
    for (const chunk of splitChunks(piece)) {
      add(sweep(k, chunk, (p) => gutterProfile(t, p)));
      if (piece.sink) {
        const sink = piece.sink;
        add(
          sweep(k, chunk, (p) =>
            gutterProfile(t, { ...p, wl: 0, wr: 0 }).map(([u, v]) => [u, v - sink]),
          ),
        );
        // Coming off the step above, the marble is still that much higher.
        cut(sweep(k, chunk, () => tunnel.map(([u, v]) => [u, v + sink])));
      }
      const turn = piece.helix ? TAU * piece.helix.r : 0;
      const end = lastSample(piece).s;
      // On a helix only the lowest turn stands on a wall, the turns above stand on it.
      const walled = piece.helix ? chunk.filter((p) => end - p.s <= turn + 1) : chunk;
      if (walled.length > 1) {
        const run = runs[runs.length - 1];
        const gap = run.chunks.length > 0 && walled[0].s - run.last.s > 0.01;
        if (gap) runs.push(new WallRun());
        runs[runs.length - 1].chunks.push(walled);
      }
    }
    if (piece.helix) helixTower(k, arena, add, piece, piece.helix, t, windows);
    if (piece.funnel) {
      funnel(k, add, cut, piece.funnel, t);
      runs.push(new WallRun());
    }
  }
  const all = plan.pieces.flatMap((p) => [...p.chunks.flat(), ...(p.lane ?? [])]);
  for (const run of [...runs, ...lanes])
    if (run.chunks.length > 0) arcade(k, arena, add, run, all, t, windows, solid, seams);

  start(k, add, cut, plan, t);
  finish(k, add, cut, plan);

  const body = arena.keep(M.union(solids));
  const voids = arena.keep(M.union(cuts));
  const carved = arena.keep(body.subtract(voids));
  const trimmed = arena.keep(carved.trimByPlane([0, 0, 1], 0));
  const result = largestBody(arena, trimmed);
  arena.free();
  return result;
}

/** Where walls and tunnels graze each other, crumbs can come loose. They are no part of the run. */
function largestBody(arena: Arena, solid: Manifold): Manifold {
  const parts = solid.decompose();
  if (parts.length === 1) return parts[0];
  let best = parts[0];
  for (const part of parts) if (part.volume() > best.volume()) best = part;
  for (const part of parts) if (part !== best) arena.keep(part);
  return best;
}

function lastSample(piece: Piece): Sample {
  const chunk = piece.chunks[piece.chunks.length - 1];
  return chunk[chunk.length - 1];
}

/** Centre lines as long as the marble rolls without a step or a fall, so tunnels have no joints. */
function tunnelLines(pieces: Piece[]): Sample[][] {
  const out: Sample[][] = [];
  let open: Sample[] | null = null;
  for (const piece of pieces) {
    for (const chunk of piece.chunks) {
      const last: Sample | undefined = open?.[open.length - 1];
      const joined =
        last !== undefined &&
        dist(last.x, last.y, chunk[0].x, chunk[0].y) < 0.01 &&
        Math.abs(last.z - chunk[0].z) < 0.01;
      if (joined && open) open.push(...chunk.slice(1));
      else {
        open = [...chunk];
        out.push(open);
      }
    }
    if (piece.funnel) open = null;
  }
  return out;
}

/** Long bends are cut up so that no sweep touches itself. */
function splitChunks(piece: Piece): Sample[][] {
  const out: Sample[][] = [];
  for (const chunk of piece.chunks) {
    let from = 0;
    for (let i = 1; i < chunk.length; i++) {
      if (Math.abs(chunk[i].h - chunk[from].h) > 2.6 || chunk[i].s - chunk[from].s > 110) {
        out.push(chunk.slice(from, i + 1));
        from = i;
      }
    }
    if (chunk.length - from > 1) out.push(chunk.slice(from));
  }
  return out;
}

/** The wall that carries a stretch of track, with a foot on the bed and pointed arches in storeys. */
function arcade(
  k: ManifoldToplevel,
  arena: Arena,
  add: (m: Manifold) => void,
  run: WallRun,
  track: Sample[],
  t: TrackSpec,
  windows: boolean,
  solid: NonNullable<BuildOptions['solid']>,
  seams: readonly number[],
): void {
  const half = t.curtain / 2;
  const holes: { from: number; to: number; hole: Manifold }[] = [];
  const teeth = [...teethAt(run.first, 1, track, t), ...teethAt(run.last, -1, track, t)];
  const bevels = teeth.filter((b) => b.room >= 0);
  for (const b of bevels) {
    const hole = arena.keep(bevelPrism(k, b, t));
    holes.push({ from: b.end.s - 2 * t.rc, to: b.end.s + 2 * t.rc, hole });
  }
  for (const tooth of teeth) if (tooth.room < 0) buttress(k, add, tooth, t);
  if (windows) {
    const inside = seams.filter((s) => s > run.first.s + 9 && s < run.last.s - 9);
    const stops = [run.first.s, ...inside.toSorted((a, b) => a - b), run.last.s];
    const bays = stops.slice(1).flatMap((until, i): V2[] => {
      const from = stops[i] + 2;
      const length = until - 2 - from;
      const count = Math.max(1, Math.round(length / ARCH_PITCH));
      const pitch = length / count;
      return Array.from({ length: count }, (_, n) => [from + n * pitch, from + (n + 1) * pitch]);
    });
    for (const [s0, s1] of bays) {
      const pitch = s1 - s0;
      const span = run.span(s0, s1);
      const taken = run.occupied(track, s0, s1, span.z, t, seams);
      for (const b of bevels) {
        if (b.end.s < s0 - 2 * t.rc || b.end.s > s1 + 2 * t.rc) continue;
        taken.push([b.over.z - t.keel - 1, b.over.z + t.apex + b.past + 5]);
      }
      for (const [lo, hi] of storeys(span.z - t.keel - 1.4)) {
        for (const [a, b] of freeRanges(lo, hi, taken)) {
          const height = b - a;
          const width = Math.min(pitch - 4.4, height * 0.95);
          if (height < 9 || width < 7) continue;
          const spoiled = solid.some(
            ({ at }) =>
              dist(at[0], at[1], span.x, span.y) < pitch * 0.75 && at[2] > a - 8 && at[2] < b + 8,
          );
          if (spoiled) continue;
          const hole = arena.keep(archPrism(k, span, a, archPolygon(width, height), 7));
          holes.push({ from: s0, to: s1, hole });
        }
      }
    }
  }
  for (const chunk of run.chunks) {
    add(
      sweep(k, chunk, (p) => [
        [-FOOT_HALF, -p.z],
        [FOOT_HALF, -p.z],
        [FOOT_HALF, FOOT - p.z],
        [-FOOT_HALF, FOOT - p.z],
      ]),
    );
    const plain = sweep(k, chunk, (p) => {
      const top = Math.max(-t.keel + 0.6, 1 - p.z);
      return [
        [-half, -p.z],
        [half, -p.z],
        [half, top],
        [-half, top],
      ];
    });
    const s0 = chunk[0].s;
    const s1 = chunk[chunk.length - 1].s;
    const mine = holes.filter((h) => h.to > s0 && h.from < s1).map((h) => h.hole);
    if (mine.length === 0) {
      add(plain);
      continue;
    }
    arena.keep(plain);
    add(plain.subtract(arena.keep(k.Manifold.union(mine))));
  }
}

interface Tooth {
  /** The end of the wall. */
  end: Sample;
  /** The point of the lower track that it ends above. */
  over: Sample;
  /** How far beyond the middle of the lower track the wall ends, and on which side. */
  past: number;
  side: number;
  /** Direction in which the wall would go on. */
  out: number;
  /** Distance in that direction until it is clear of the lower track's tunnel. */
  reach: number;
  /** Height left for a slope under the end of the wall. */
  room: number;
}

/**
 * A wall that ends just past the middle of a lower track would leave a tooth hanging from the roof
 * of the tunnel, with nothing below it. `inward` is 1 at the start of a wall and -1 at its end.
 */
function teethAt(end: Sample, inward: 1 | -1, track: Sample[], t: TrackSpec): Tooth[] {
  const found: Tooth[] = [];
  const near = (q: Sample) => dist(end.x, end.y, q.x, q.y);
  for (let i = 1; i < track.length - 1; i++) {
    const over = track[i];
    const d = near(over);
    // Where one step ends and the next begins, two points share a place: both count.
    if (d > t.rc + 1 || d > near(track[i - 1]) || d > near(track[i + 1])) continue;
    if (end.z - over.z < t.clear * 0.7) continue;
    const across = (end.y - over.y) * cos(over.h) - (end.x - over.x) * sin(over.h);
    const past = Math.abs(across);
    const side = across < 0 ? -1 : 1;
    const leaving = -inward * side * sin(end.h - over.h);
    if (leaving < 0.15 || past < 0.2) continue;
    found.push({
      end,
      over,
      past,
      side,
      out: inward > 0 ? end.h + PI : end.h,
      reach: (t.rc + 1.6 - past) / leaving,
      room: end.z - t.keel - (over.z + t.apex + past + 1),
    });
  }
  return found;
}

/** Without room for a slope, the end of the wall gets a leg on the other side of the tunnel. */
function buttress(
  k: ManifoldToplevel,
  add: (m: Manifold) => void,
  { end, over, reach, out }: Tooth,
  t: TrackSpec,
): void {
  const top = end.z - t.keel + 0.6;
  const length = reach + 2.4;
  // The slope of its top must still meet the roof of the tunnel from above.
  if (reach > 14 || top - length < over.z + 2) return;
  const half = t.curtain / 2;
  const tx = cos(out);
  const ty = sin(out);
  const points: V3[] = [];
  for (const u of [-half, half])
    for (const [a, z] of [
      [-1, 0],
      [length, 0],
      [length, top - length],
      [0, top],
      [-1, top],
    ])
      points.push([end.x + tx * a - ty * u, end.y + ty * a + tx * u, z]);
  add(k.Manifold.hull(points));
}

/** Lets one half of the tunnel's roof climb on at 45 degrees beyond the ridge. */
function bevelPrism(k: ManifoldToplevel, { over, side }: Tooth, t: TrackSpec): Manifold {
  const wide = t.rc + 2;
  const outline: V2[] = [
    [0, 0],
    [0, t.apex],
    [wide, t.apex + wide],
    [wide, 0],
  ];
  const tx = cos(over.h);
  const ty = sin(over.h);
  const points: V3[] = [];
  for (const [u, z] of outline)
    for (const a of [-wide, wide])
      points.push([over.x + tx * a - ty * u * side, over.y + ty * a + tx * u * side, over.z + z]);
  return k.Manifold.hull(points);
}

/** Storeys of an arcade below the given height; the top one takes up the remainder. */
function storeys(ceiling: number): V2[] {
  const out: V2[] = [];
  let lo = FOOT;
  while (ceiling - lo > 9) {
    let hi = lo + STOREY - 3;
    if (ceiling - hi < 22) hi = ceiling;
    out.push([lo, hi]);
    lo = hi + 3;
  }
  return out;
}

/** A window through a wall: the arch, `depth` to both sides of the centre line. */
function archPrism(
  k: ManifoldToplevel,
  at: { x: number; y: number; h: number },
  sill: number,
  arch: V2[],
  depth: number,
): Manifold {
  const tx = cos(at.h);
  const ty = sin(at.h);
  const points: V3[] = [];
  for (const [a, b] of arch) {
    for (const u of [-depth, depth]) {
      points.push([at.x + tx * a - ty * u, at.y + ty * a + tx * u, sill + b]);
    }
  }
  return k.Manifold.hull(points);
}

/**
 * From the second turn on, a helix stands on two rings of arches above the turn below: the block
 * between two turns is filled, the marble's tunnel and the windows are cut out of it.
 */
function helixTower(
  k: ManifoldToplevel,
  arena: Arena,
  add: (m: Manifold) => void,
  piece: Piece,
  helix: HelixInfo,
  t: TrackSpec,
  windows: boolean,
): void {
  const samples = piece.chunks[0];
  const turn = TAU * helix.r;
  const end = samples[samples.length - 1].s;
  const upper = samples.filter((p) => end - p.s >= turn - 0.01);
  if (upper.length < 3) return;
  const grade = helix.pitch / turn;
  const blocks: Manifold[] = [];
  for (let from = 0; from < upper.length - 1; ) {
    let to = from + 1;
    while (to < upper.length - 1 && Math.abs(upper[to].h - upper[from].h) < 2.4) to++;
    blocks.push(
      arena.keep(
        sweep(k, upper.slice(from, to + 1), (p) => [
          [-t.ro, -helix.pitch],
          [t.ro, -helix.pitch],
          [t.ro, p.wl],
          [-t.ro, p.wr],
        ]),
      ),
    );
    from = to;
  }
  const block = arena.keep(k.Manifold.union(blocks));
  if (!windows) {
    add(block);
    return;
  }
  const count = Math.round(turn / 15.5);
  const step = TAU / count;
  const inner = helix.r - t.ro - 1;
  const outer = helix.r + t.ro + 1;
  const open = 0.72;
  // Window heights are measured from the centre line of the turn below.
  const sill = 3.4;
  const holes: Manifold[] = [];
  const h0 = upper[0].h;
  const total = Math.abs(upper[upper.length - 1].h - h0);
  for (let i = 0; (i + 1) * step <= total + 1e-6; i++) {
    const turned = (i + 0.5) * step;
    const z = upper[0].z - grade * helix.r * turned - helix.pitch;
    // Radial direction from the axis: right of a left turn's heading.
    const angle = h0 + helix.dir * turned - (helix.dir * PI) / 2;
    const slopeDrop = (grade * helix.r * step * open) / 2;
    const top = helix.pitch - t.ro - 1.2 - slopeDrop;
    const outerWidth = outer * step * open;
    const arch = archPolygon(outerWidth, top - sill);
    const points: V3[] = [];
    for (const [a, b] of arch) {
      for (const r of [inner, outer]) {
        const u = (a * r) / outer;
        points.push([
          helix.cx + cos(angle) * r - sin(angle) * u,
          helix.cy + sin(angle) * r + cos(angle) * u,
          z + sill + b,
        ]);
      }
    }
    holes.push(arena.keep(k.Manifold.hull(points)));
  }
  add(
    holes.length ? block.subtract(arena.keep(k.Manifold.union(holes))) : block.translate(0, 0, 0),
  );
}

/** Revolves an outline given as [radius, height] from the bottom of the axis to its top. */
function lathe(k: ManifoldToplevel, outline: V2[], x: number, y: number, segments = 64): Manifold {
  const section = new k.CrossSection([outline]);
  const solid = section.revolve(segments);
  section.delete();
  const moved = solid.translate(x, y, 0);
  solid.delete();
  return moved;
}

/** Round end of a tunnel: the lower half of a ball, as an outline from the axis outwards. */
function roundEnd(r: number, z: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i <= 10; i++) {
    const a = (PI / 2) * (i / 10);
    out.push([i === 0 ? 0 : sin(a) * r, z - cos(a) * r]);
  }
  return out;
}

function funnel(
  k: ManifoldToplevel,
  add: (m: Manifold) => void,
  cut: (m: Manifold) => void,
  f: FunnelInfo,
  t: TrackSpec,
): void {
  const surface = (d: number) => f.z + funnelSurface(d, f.hole);
  const rim = surface(f.r) + 11.5;
  const lip = 1.8;
  const outer = f.r + lip;
  const column = f.hole + 2.4;
  // Both undersides are 45 degree cones, height = offset + radius.
  const bowl = surface(f.r) - 2.6 - outer;
  const end = f.exitZ - column * Math.SQRT2;
  const low = Math.min(bowl, end);
  const outline: V2[] = [
    [0, 0],
    [t.pillar + 3, 0],
    [t.pillar + 3, FOOT],
    [t.pillar, FOOT],
    [t.pillar, low + t.pillar],
  ];
  if (end < bowl) outline.push([column, end + column], [column, bowl + column]);
  outline.push([outer, bowl + outer], [outer, rim], [0, rim]);
  add(lathe(k, outline, f.cx, f.cy, 72));

  // A throat that opens evenly by half a marble's radius. With a sharp edge, or with a wider throat,
  // marbles that arrive together hold each other; see scripts/funnel.ts.
  const inside: V2[] = [...roundEnd(t.rc, f.exitZ), [f.hole, f.exitZ + 0.01]];
  for (const d of [t.ball / 2, 9]) inside.push([f.hole + d, surface(f.hole + d)]);
  // Up past the walls of the arriving channel, which reach into the bowl.
  inside.push([f.r, surface(f.r)], [f.r, rim + 9], [0, rim + 9]);
  cut(lathe(k, inside, f.cx, f.cy, 72));
}

/** The tip of a switch's island, on a pillar of its own: it carries the flipper's pin. */
function island(
  k: ManifoldToplevel,
  add: (m: Manifold) => void,
  fork: SwitchInfo,
  t: TrackSpec,
): void {
  const r = 9;
  const top = fork.z + t.rc * 0.7;
  const under = fork.z - 5;
  const low = under - (r - t.pillar);
  add(
    lathe(
      k,
      [
        [0, 0],
        [t.pillar + 3, 0],
        [t.pillar + 3, FOOT],
        [t.pillar, FOOT],
        [t.pillar, low],
        [r, under],
        [r, top],
        [0, top],
      ],
      fork.x,
      fork.y,
    ),
  );
}

function start(
  k: ManifoldToplevel,
  add: (m: Manifold) => void,
  cut: (m: Manifold) => void,
  plan: Plan,
  t: TrackSpec,
): void {
  const { x, y, z, hopper } = plan.start;
  const { radius, height, flare: rise } = t.hopper;
  const top = z + height;
  const outer = radius + 1.8;
  const brim = top - 5;
  const flare = brim - rise;
  const tip = flare - t.ro;
  add(
    lathe(
      k,
      [
        [0, 0],
        [6, 0],
        [6, FOOT],
        [3, FOOT],
        [3, tip + 3],
        [t.ro, flare],
        [t.ro, z],
        [0, z],
      ],
      x,
      y,
    ),
  );
  add(cone(k, [x, y, flare, t.ro], [hopper.x, hopper.y, brim, outer]));
  add(disc(k, hopper.x, hopper.y, brim, top, outer));
  cut(lathe(k, [...roundEnd(t.rc, z), [t.rc, z + 3.1], [0, z + 3.1]], x, y));
  const slope = top - 3;
  const mouth = t.rc + 1.2;
  cut(cone(k, [x, y, z, t.rc], [x, y, z + 3, mouth]));
  cut(cone(k, [x, y, z + 3, mouth], [hopper.x, hopper.y, slope, radius]));
  cut(disc(k, hopper.x, hopper.y, slope - 0.05, top + 1, radius));
}

function disc(
  k: ManifoldToplevel,
  x: number,
  y: number,
  z0: number,
  z1: number,
  r: number,
  segments = 64,
): Manifold {
  return lathe(
    k,
    [
      [0, z0],
      [r, z0],
      [r, z1],
      [0, z1],
    ],
    x,
    y,
    segments,
  );
}

/** A cone between two horizontal circles [x, y, z, radius] that need not be above each other. */
function cone(
  k: ManifoldToplevel,
  a: [number, number, number, number],
  b: [number, number, number, number],
): Manifold {
  const low = disc(k, a[0], a[1], a[2], a[2] + 0.01, a[3]);
  const high = disc(k, b[0], b[1], b[2] - 0.01, b[2], b[3]);
  const hull = k.Manifold.hull([low, high]);
  low.delete();
  high.delete();
  return hull;
}

function finish(
  k: ManifoldToplevel,
  add: (m: Manifold) => void,
  cut: (m: Manifold) => void,
  plan: Plan,
): void {
  const { x, y, r } = plan.finish;
  const rim = rimOf(plan);
  add(disc(k, x, y, 0, rim.wall, rim.r, 96));
  if (plan.outlet) {
    cut(disc(k, x, y, -1, rim.wall + 30, r, 96));
    return;
  }
  cut(
    lathe(
      k,
      [
        [0, 2],
        [r - 1, 2],
        [r, 3],
        [r, FINISH_WALL + 30],
        [0, FINISH_WALL + 30],
      ],
      x,
      y,
      96,
    ),
  );
}

export function describe(solid: Manifold): Solid {
  const box = solid.boundingBox();
  const parts = solid.decompose();
  const bodies = parts.length;
  for (const p of parts) p.delete();
  return {
    mesh: toMesh(solid),
    volume: solid.volume(),
    min: [...box.min] as V3,
    max: [...box.max] as V3,
    size: [box.max[0] - box.min[0], box.max[1] - box.min[1], box.max[2] - box.min[2]],
    bodies,
    genus: solid.genus(),
  };
}

/** Several meshes as one, without joining what touches. */
export function join(meshes: readonly MeshData[]): MeshData {
  const positions = new Float32Array(meshes.reduce((n, m) => n + m.positions.length, 0));
  const indices = new Uint32Array(meshes.reduce((n, m) => n + m.indices.length, 0));
  let p = 0;
  let i = 0;
  for (const m of meshes) {
    positions.set(m.positions, p);
    for (const [at, index] of m.indices.entries()) indices[i + at] = index + p / 3;
    p += m.positions.length;
    i += m.indices.length;
  }
  return { positions, indices };
}
