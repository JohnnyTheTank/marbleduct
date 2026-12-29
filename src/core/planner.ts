/**
 * Plans the centre line of a run.
 *
 * The plan grows backwards: it starts at the finish bowl on the bed and climbs until it reaches the
 * height of the start. Everything placed so far is then below the piece being placed, which leaves two
 * questions per piece: is there enough height where it crosses older track, and can the arcade wall
 * below it reach the bed? Dead ends are undone step by step.
 */
import { arc, downhill, line, type P } from './curves.ts';
import { atan2, clamp, cos, dist, PI, sin, smooth, square, TAU } from './dmath.ts';
import { flipperSpec, switchLanes } from './flipper.ts';
import type { SizeSpec, TrackSpec } from './params.ts';
import { createRng, type Rng } from './rng.ts';
import type {
  Bowl,
  FunnelInfo,
  HelixInfo,
  Piece,
  PieceKind,
  Plan,
  Sample,
  SwitchInfo,
} from './types.ts';

export const NAMEPLATE_DEPTH = 15;
export const FINISH_RADIUS = 24;
/** Height of the finish bowl's wall. */
export const FINISH_WALL = 14;
/** The shaft at the end of an upper storey: how much wider than the channel, and its height. */
export const OUTLET = { spare: 1.5, wall: 24 };
const BUDGET = 700;
/** Longest stretch of a wall that may lose its footing to a tunnel below. */
const MAX_COVER = 28;

interface Placed {
  kind: PieceKind;
  chunks: P[][];
  helix?: HelixInfo;
  funnel?: FunnelInfo;
  /** How much lower than usual the underside of the piece reaches. */
  sink?: number;
  /** The second lane of a switch, and its flipper. */
  lane?: P[];
  fork?: SwitchInfo;
}

interface Obstacle {
  x: number;
  y: number;
  r: number;
  /** Climbed distance up to which the neighbouring track may be close. */
  until: number;
}

interface GridPoint {
  x: number;
  y: number;
  z: number;
  s: number;
  /** Extra headroom the marble needs here. */
  head: number;
}

const CELL = 24;

class Grid {
  private readonly cells = new Map<number, GridPoint[]>();

  private static key(cx: number, cy: number): number {
    return (cx + 512) * 1024 + (cy + 512);
  }

  add(p: GridPoint): void {
    const key = Grid.key(Math.floor(p.x / CELL), Math.floor(p.y / CELL));
    const cell = this.cells.get(key);
    if (cell) cell.push(p);
    else this.cells.set(key, [p]);
  }

  remove(p: GridPoint): void {
    const cell = this.cells.get(Grid.key(Math.floor(p.x / CELL), Math.floor(p.y / CELL)));
    if (cell) cell.splice(cell.indexOf(p), 1);
  }

  /** Calls `visit` for all points in the cells around (x, y); stops when it returns true. */
  near(x: number, y: number, reach: number, visit: (p: GridPoint) => boolean): boolean {
    const x0 = Math.floor((x - reach) / CELL);
    const x1 = Math.floor((x + reach) / CELL);
    const y0 = Math.floor((y - reach) / CELL);
    const y1 = Math.floor((y + reach) / CELL);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const cell = this.cells.get(Grid.key(cx, cy));
        if (cell) for (const p of cell) if (visit(p)) return true;
      }
    }
    return false;
  }
}

/** Height of a funnel's surface at distance `d` from its axis, relative to `FunnelInfo.z`. */
export function funnelSurface(d: number, hole: number): number {
  const e = d - hole;
  if (e <= 0) return -6;
  if (e < 1.5) return -6 + (e / 1.5) * 3.4;
  if (e < 4) return -2.6 + ((e - 1.5) / 2.5) * 2.4;
  if (e < 9) return -0.2 + ((e - 4) / 5) * 2.4;
  return 2.2 + (e - 9) * 0.32;
}

interface State {
  x: number;
  y: number;
  z: number;
  h: number;
  s: number;
  cover: number;
  counts: Partial<Record<PieceKind, number>>;
  last: PieceKind;
  /** Side the track must turn to after a funnel, 0 for any. */
  away: number;
}

const DEG = PI / 180;

/** What a storey of a high run has to mind besides its own track. */
export interface Site {
  /** Middles of the pillars that carry the floor above. */
  pillars: readonly (readonly [number, number])[];
  /** Where nothing may stand around the middle of a pillar. */
  girth: number;
  /** The track ends in a shaft here instead of a bowl. */
  outlet: { x: number; y: number } | null;
  /** Where the floor above has its seams, and how far the middle of the hopper keeps from them. */
  seams: { x: number; y: number; clear: number } | null;
}

export function planRun(seed: string, size: SizeSpec, track: TrackSpec, attempt = 0): Plan | null {
  let best: Plan | null = null;
  for (const plan of plansFor(seed, size, track, attempt))
    if (!best || plan.score > best.score) best = plan;
  return best;
}

/** All plans that are compared for one attempt. */
export function plansFor(
  seed: string,
  size: SizeSpec,
  track: TrackSpec,
  attempt = 0,
  site: Site | null = null,
): Plan[] {
  const rng = createRng(`${seed}|${size.seed}|${track.ball}|${attempt}`);
  const plans: Plan[] = [];
  for (let i = 0; i < 300 && plans.length < 64; i++) {
    const plan = new Climb(seed, size, track, rng, site).run();
    if (plan) plans.push(plan);
  }
  return plans;
}

class Climb {
  private readonly grid = new Grid();
  private readonly points: GridPoint[] = [];
  private readonly placed: Placed[] = [];
  private readonly obstacles: Obstacle[] = [];
  private readonly half: number;
  private readonly yMin: number;
  private readonly yMax: number;
  private readonly top: number;
  private budget = BUDGET;
  private readonly seed: string;
  private readonly size: SizeSpec;
  private readonly t: TrackSpec;
  private readonly rng: Rng;
  private readonly site: Site | null;

  constructor(seed: string, size: SizeSpec, track: TrackSpec, rng: Rng, site: Site | null) {
    this.site = site;
    this.seed = seed;
    this.size = size;
    this.t = track;
    this.rng = rng;
    this.half = size.footprint / 2 - track.ro - 1;
    this.yMin = -size.footprint / 2 + NAMEPLATE_DEPTH + track.ro + 1;
    this.yMax = this.half;
    this.top = size.height - track.hopper.height - 3;
  }

  run(): Plan | null {
    const { rng, t } = this;
    const edge = this.size.footprint / 2;
    const outlet = this.site?.outlet;
    const bowl: Bowl = outlet
      ? { ...outlet, r: t.rc + OUTLET.spare }
      : {
          x: rng.range(-1, 1) * (edge - FINISH_RADIUS - 6),
          y: -edge + NAMEPLATE_DEPTH + FINISH_RADIUS + 4,
          r: FINISH_RADIUS,
        };
    // Leave the bowl towards the middle of the bed.
    const h = outlet
      ? atan2(-bowl.y, -bowl.x) + rng.range(-1.2, 1.2)
      : PI / 2 + (bowl.x / edge) * 0.9 + rng.range(-0.5, 0.5);
    this.obstacles.push({ x: bowl.x, y: bowl.y, r: bowl.r + 2, until: 46 });
    for (const [x, y] of this.site?.pillars ?? []) {
      const r = this.site?.girth ?? 0;
      if (dist(x, y, bowl.x, bowl.y) < r + bowl.r + 3) return null;
      this.obstacles.push({ x, y, r, until: -1 });
    }
    // A shaft is so narrow that the track has to reach well into it.
    const inside = outlet ? bowl.r - 4 : 3;
    const first = line(
      {
        x: bowl.x + cos(h) * (bowl.r - inside),
        y: bowl.y + sin(h) * (bowl.r - inside),
        z: t.low,
        h,
        k: 0,
      },
      30,
      0.05,
    );
    const state: State = {
      x: 0,
      y: 0,
      z: 0,
      h: 0,
      s: 0,
      cover: 0,
      counts: {},
      last: 'finish',
      away: 0,
    };
    this.push({ kind: 'finish', chunks: [first] }, state);
    const end = this.climb(this.advance(state, 'finish', first, 0), 0);
    if (!end) return null;
    return this.finishPlan(bowl, end);
  }

  // --- search ------------------------------------------------------------------------------------

  private climb(state: State, depth: number): State | null {
    // The longer the search takes, the lower a start is good enough.
    const patience = 1 - Math.max(0, this.budget) / BUDGET;
    if (state.z >= this.top - 20 - 60 * patience && this.startFits(state)) return state;
    if (depth > 60) return null;
    const tries = 7;
    for (let i = 0; i < tries; i++) {
      if (this.budget-- <= 0) return null;
      const piece = this.propose(state);
      if (!piece) continue;
      const cover = this.fits(piece, state);
      if (cover < 0) continue;
      const mark = this.points.length;
      const obstacleMark = this.obstacles.length;
      const last = piece.chunks[piece.chunks.length - 1];
      this.push(piece, state);
      const next = this.advance(state, piece.kind, last, cover);
      if (piece.funnel) {
        this.obstacles.push({
          x: piece.funnel.cx,
          y: piece.funnel.cy,
          r: piece.funnel.r + 2,
          until: next.s + 48,
        });
        const p = last[last.length - 1];
        // The bowl lies on the left when its centre is left of the climbing direction.
        const side =
          cos(p.h) * (piece.funnel.cy - p.y) - sin(p.h) * (piece.funnel.cx - p.x) > 0 ? 1 : -1;
        next.away = -side;
      }
      if (piece.fork) {
        // Nothing may stand in the room where the flipper turns.
        const r = flipperSpec(this.t).tongue - this.t.ro + 1;
        this.obstacles.push({ x: piece.fork.x, y: piece.fork.y, r, until: next.s });
      }
      const result = this.climb(next, depth + 1);
      if (result) return result;
      this.placed.pop();
      this.obstacles.length = obstacleMark;
      while (this.points.length > mark) this.grid.remove(this.points.pop() as GridPoint);
    }
    return null;
  }

  private push(piece: Placed, state: State): void {
    this.placed.push(piece);
    for (const lane of piece.lane ? [[piece.lane], piece.chunks] : [piece.chunks]) {
      let s = state.s;
      let prev: P | null = null;
      for (const chunk of lane) {
        for (const p of chunk) {
          if (prev) s += dist(p.x, p.y, prev.x, prev.y);
          prev = p;
          const q = { x: p.x, y: p.y, z: p.z, s, head: piece.sink ?? 0 };
          this.points.push(q);
          this.grid.add(q);
        }
      }
    }
  }

  private advance(state: State, kind: PieceKind, last: P[], cover: number): State {
    const p = last[last.length - 1];
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      h: p.h,
      s: this.points[this.points.length - 1].s,
      cover,
      counts: { ...state.counts, [kind]: (state.counts[kind] ?? 0) + 1 },
      last: kind,
      away: 0,
    };
  }

  /** Returns the length of wall without footing at the end of the piece, or -1 if it does not fit. */
  private fits(piece: Placed, state: State): number {
    const { t } = this;
    if (piece.lane && piece.fork) {
      const { lane, fork } = piece;
      if (this.fits({ kind: 'curve', chunks: [lane] }, state) < 0) return -1;
      const pillar = t.pillar + t.rc + 0.8;
      if (this.grid.near(fork.x, fork.y, pillar, (q) => dist(fork.x, fork.y, q.x, q.y) < pillar))
        return -1;
    }
    const beside = 2 * t.rc + t.wall + 0.4;
    const footing = t.rc + t.curtain / 2 + 0.6;
    if (piece.funnel && !this.funnelFits(piece.funnel, state)) return -1;
    let cover = piece.funnel ? 0 : state.cover;
    let s = state.s;
    let prev: P | null = null;
    let sinceFirstTurn = 0;
    const turn = piece.helix ? TAU * piece.helix.r : Number.POSITIVE_INFINITY;
    for (const chunk of piece.chunks) {
      for (const p of chunk) {
        if (p.x < -this.half || p.x > this.half || p.y < this.yMin || p.y > this.yMax) return -1;
        if (p.z > this.top) return -1;
        const ds = prev ? dist(p.x, p.y, prev.x, prev.y) : 0;
        prev = p;
        s += ds;
        sinceFirstTurn += ds;
        for (const o of this.obstacles) {
          if (s > o.until && dist(p.x, p.y, o.x, o.y) < o.r + t.ro + 1) return -1;
        }
        let covered = false;
        const hit = this.grid.near(p.x, p.y, beside, (q) => {
          if (s - q.s < 28) return false;
          const d = dist(p.x, p.y, q.x, q.y);
          if (d >= beside) return false;
          const dz = p.z - q.z;
          if (dz < t.clear + (piece.sink ?? 0) + q.head) return true;
          if (d < footing) covered = true;
          return false;
        });
        if (hit) return -1;
        // From the second turn on a helix stands on its own lower turn.
        if (covered && sinceFirstTurn < turn) {
          cover += ds;
          if (cover > MAX_COVER) return -1;
        } else {
          cover = 0;
        }
      }
    }
    return cover;
  }

  private funnelFits(f: FunnelInfo, state: State): boolean {
    const { t } = this;
    const reach = f.r + 2;
    if (Math.abs(f.cx) > this.size.footprint / 2 - reach - 1) return false;
    if (f.cy > this.size.footprint / 2 - reach - 1) return false;
    if (f.cy < -this.size.footprint / 2 + NAMEPLATE_DEPTH + reach + 1) return false;
    for (const o of this.obstacles) if (dist(f.cx, f.cy, o.x, o.y) < reach + o.r + 1) return false;
    return !this.grid.near(f.cx, f.cy, reach + t.rc, (q) => {
      const d = dist(f.cx, f.cy, q.x, q.y);
      if (state.s - q.s < Math.max(24, d * 1.3)) return false;
      if (d < t.pillar + t.rc + 0.8) return true;
      return d < reach + t.rc && q.z + q.head > f.z - t.apex - 6;
    });
  }

  /** The hopper leans away from the track that leaves it. */
  private hopper(state: State): { x: number; y: number } {
    const lean = this.t.hopper.radius - this.t.rc;
    return { x: state.x + cos(state.h) * lean, y: state.y + sin(state.h) * lean };
  }

  private startFits(state: State): boolean {
    const { t } = this;
    const reach = t.hopper.radius + 2;
    const edge = this.size.footprint / 2;
    if (state.last === 'funnel') return false;
    const bowl = this.hopper(state);
    if (Math.abs(bowl.x) > edge - reach - 1 || bowl.y > edge - reach - 1) return false;
    if (bowl.y < -edge + NAMEPLATE_DEPTH + reach) return false;
    const seams = this.site?.seams;
    if (seams && Math.abs(bowl.x - seams.x) < seams.clear) return false;
    if (seams && Math.abs(bowl.y - seams.y) < seams.clear) return false;
    for (const o of this.obstacles) {
      if (dist(bowl.x, bowl.y, o.x, o.y) < reach + o.r + 1) return false;
    }
    const lean = reach - t.rc;
    return !this.grid.near(bowl.x, bowl.y, reach + t.rc, (q) => {
      const d = dist(state.x, state.y, q.x, q.y);
      // The track that leads away from the start may be close, a loop that comes back may not.
      if (state.s - q.s < Math.max(24, d * 1.3)) return false;
      if (d < t.rc + 2.4) return true;
      // The underside is a leaning cone: find the lowest slice of it that is above this point.
      for (let i = 0; i <= 8; i++) {
        const f = i / 8;
        const x = state.x + (bowl.x - state.x) * f;
        const y = state.y + (bowl.y - state.y) * f;
        if (dist(x, y, q.x, q.y) < t.rc + t.ro + (lean - t.wall) * f)
          return q.z + q.head > state.z - t.clear + t.hopper.flare * f;
      }
      return false;
    });
  }

  // --- pieces ------------------------------------------------------------------------------------

  private propose(state: State): Placed | null {
    const { rng } = this;
    const n = (kind: PieceKind) => state.counts[kind] ?? 0;
    const { most, funnels } = this.size;
    if (state.away) {
      return rng.chance(0.5)
        ? { kind: 'straight', chunks: [line(this.pose(state), rng.range(44, 60), 0.07)] }
        : this.curve(state, state.away, rng.range(30, 46), rng.pick([90, 120, 150]) * DEG);
    }
    const left = this.top - state.z;
    const afterTurn = state.last === 'curve' || state.last === 'helix' || state.last === 'wave';
    const kinds: PieceKind[] = ['straight', 'curve', 'wave', 'helix', 'stairs', 'funnel', 'switch'];
    const weights = [
      afterTurn ? 3 : 0.8,
      afterTurn ? 3 : 5,
      n('wave') < most ? 1.3 : 0,
      n('helix') < most && left > 50 && state.last !== 'helix' ? 2.2 : 0,
      n('stairs') < most && left > 24 ? 1.3 : 0,
      n('funnel') < most && left > 38 && left < funnels && state.last !== 'helix' ? 2.6 : 0,
      n('switch') < 1 && left > 16 ? 2.4 : 0,
    ];
    switch (kinds[rng.weighted(weights)]) {
      case 'straight':
        return {
          kind: 'straight',
          chunks: [line(this.pose(state), rng.range(14, 72), rng.range(0.048, 0.066))],
        };
      case 'wave':
        return this.wave(state);
      case 'helix':
        return this.helix(state);
      case 'stairs':
        return this.stairs(state);
      case 'funnel':
        return this.funnel(state);
      case 'switch':
        return this.fork(state);
      default:
        return this.curve(
          state,
          rng.chance(0.5) ? 1 : -1,
          rng.range(24, 48),
          rng.pick([45, 60, 90, 90, 120, 135, 180, 180, 225]) * DEG,
        );
    }
  }

  private pose(state: State): P {
    return { x: state.x, y: state.y, z: state.z, h: state.h, k: 0 };
  }

  private curve(state: State, dir: number, r: number, angle: number): Placed {
    return {
      kind: 'curve',
      chunks: [arc(this.pose(state), dir, r, angle, this.rng.range(0.056, 0.074))],
    };
  }

  private wave(state: State): Placed {
    const { rng } = this;
    const r = rng.range(24, 30);
    const swing = rng.range(42, 58) * DEG;
    let dir = rng.chance(0.5) ? 1 : -1;
    const bends = rng.int(3, 5);
    const points: P[] = [];
    let from = this.pose(state);
    for (let i = 0; i < bends; i++) {
      const angle = i === 0 || i === bends - 1 ? swing : swing * 2;
      const part = arc(from, dir, r, angle, 0.066);
      from = part[part.length - 1];
      points.push(...(i === 0 ? part : part.slice(1)));
      dir = -dir;
    }
    return { kind: 'wave', chunks: [points] };
  }

  private helix(state: State): Placed {
    const { rng, t } = this;
    const r = rng.range(29, 36);
    const dir = rng.chance(0.5) ? 1 : -1;
    const pitch = t.clear + rng.range(8, 13);
    const turns = rng.int(6, 11) / 4;
    const points = arc(this.pose(state), dir, r, turns * TAU, pitch / (TAU * r));
    return {
      kind: 'helix',
      chunks: [points],
      helix: {
        cx: state.x - sin(state.h) * dir * r,
        cy: state.y + cos(state.h) * dir * r,
        r,
        pitch,
        turns,
        // Climbing left is rolling right.
        dir: dir === 1 ? -1 : 1,
      },
    };
  }

  private stairs(state: State): Placed {
    const { rng } = this;
    const steps = rng.int(3, 5);
    const rise = rng.range(3.6, 4.8);
    const chunks: P[][] = [];
    let from = this.pose(state);
    for (let i = 0; i < steps; i++) {
      const tread = line(from, 24, 0.045);
      chunks.push(tread);
      const end = tread[tread.length - 1];
      from = { ...end, z: end.z + (i < steps - 1 ? rise : 0) };
    }
    return { kind: 'stairs', chunks, sink: rise };
  }

  private fork(state: State): Placed {
    const { main, other, fork } = switchLanes(
      this.pose(state),
      this.rng.chance(0.5) ? 1 : -1,
      this.rng.range(0.058, 0.066),
      this.t,
    );
    return { kind: 'switch', chunks: [main], lane: other, fork };
  }

  private funnel(state: State): Placed {
    const { rng, t } = this;
    const hole = t.rc + 0.6;
    const r = rng.range(30, this.size.funnel);
    const z = state.z + t.apex + 6;
    const ring = r - t.rc;
    const phi = rng.range(0, TAU);
    const dir = rng.chance(0.5) ? 1 : -1;
    // The marble arrives tangentially; climbing, the track leaves the rim in that direction.
    const h = phi + (dir * PI) / 2;
    const entry: P = {
      x: state.x + cos(phi) * ring,
      y: state.y + sin(phi) * ring,
      z: z + funnelSurface(ring, hole) + t.rc + 0.6,
      h,
      k: 0,
    };
    const points = line(entry, 6, 0.06);
    return {
      kind: 'funnel',
      chunks: [points],
      funnel: {
        cx: state.x,
        cy: state.y,
        r,
        hole,
        z,
        exitZ: state.z,
      },
    };
  }

  // --- result ------------------------------------------------------------------------------------

  private finishPlan(bowl: Bowl, end: State): Plan {
    const pieces: Piece[] = [];
    for (let i = this.placed.length - 1; i >= 0; i--) {
      const p = this.placed[i];
      const chunks = p.chunks.map(downhill).reverse();
      const piece: Piece = { kind: p.kind, chunks };
      if (p.helix) piece.helix = p.helix;
      if (p.funnel) piece.funnel = p.funnel;
      if (p.sink) piece.sink = p.sink;
      if (p.lane) piece.lane = downhill(p.lane);
      if (p.fork) piece.fork = p.fork;
      pieces.push(piece);
    }
    const length = measure(pieces);
    setWalls(pieces, this.t);
    return {
      seed: this.seed,
      size: this.size,
      track: this.t,
      pieces,
      start: { x: end.x, y: end.y, z: end.z, hopper: this.hopper(end) },
      finish: bowl,
      outlet: Boolean(this.site?.outlet),
      length,
      drop: end.z - this.t.low,
      score: this.rate(pieces, length),
    };
  }

  private rate(pieces: Piece[], length: number): number {
    const kinds = new Set(pieces.map((p) => p.kind));
    let x0 = 1e9;
    let x1 = -1e9;
    let y0 = 1e9;
    let y1 = -1e9;
    for (const p of this.points) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const spread = ((x1 - x0) * (y1 - y0)) / square(2 * this.half);
    const special =
      (kinds.has('helix') ? 1 : 0) +
      (kinds.has('funnel') ? 1.2 : 0) +
      (kinds.has('switch') ? 1.4 : 0) +
      (kinds.has('stairs') ? 0.6 : 0);
    // Attractions are no use when the marble is home before you have looked: a track that is short
    // for its height only wins when there is nothing better.
    const short = Math.max(0, 1 - length / (this.size.height * this.size.worth));
    return (
      length / (this.size.height * 10) +
      special +
      (kinds.has('wave') ? 0.4 : 0) +
      spread * 1.5 -
      short * 5
    );
  }
}

/** Outer radius and height of what stands around the end of the track. */
export const rimOf = ({ finish, outlet }: Pick<Plan, 'finish' | 'outlet'>) => ({
  r: finish.r + 2,
  wall: outlet ? OUTLET.wall : FINISH_WALL,
});

/** Fills in the rolled distance of every sample and returns the total. */
export function measure(pieces: Piece[]): number {
  let s = 0;
  for (const piece of pieces) {
    let prev: Sample | null = null;
    for (const chunk of piece.chunks) {
      for (const p of chunk) {
        if (prev) s += dist(p.x, p.y, prev.x, prev.y);
        p.s = s;
        prev = p;
      }
    }
  }
  return s;
}

/** Sets the wall heights of the track and of the second lanes. */
export function setWalls(pieces: Piece[], t: TrackSpec): void {
  raiseWalls(
    pieces.flatMap((p) => p.chunks.flat()),
    t,
  );
  pieces.forEach((piece, i) => {
    const { lane } = piece;
    if (!lane) return;
    // Both lanes mirror each other, so their samples pair up from the end.
    const main = piece.chunks.flat();
    const fork = main.length - lane.length;
    lane.forEach((p, j) => {
      p.s = main[fork + j].s;
    });
    const before = pieces.slice(0, i).flatMap((p) => p.chunks.flat());
    const after = pieces.slice(i + 1).flatMap((p) => p.chunks.flat());
    raiseWalls([...before, ...main.slice(0, fork), ...lane, ...after], t);
  });
}

/**
 * Sets the wall heights: low on straights so the marble stays visible, high enough in bends that the
 * opening is narrower than the marble. After a bend the walls stay up until its sway has died down.
 */
function raiseWalls(all: Sample[], t: TrackSpec): void {
  const high = t.rc * Math.SQRT1_2 + 0.4;
  const low = 1.6;
  const leadIn = 14;
  const leadOut = 60;
  for (let i = 0; i < all.length; i++) {
    const p = all[i];
    let left = 0;
    let right = 0;
    for (let j = i; j >= 0 && p.s - all[j].s < leadOut; j--) {
      const q = all[j];
      if (q.k === 0) continue;
      const f = smooth(1.15 - (p.s - q.s) / leadOut);
      const outer = q.k > 0 ? 'right' : 'left';
      if (outer === 'right') {
        right = Math.max(right, f);
        left = Math.max(left, f * (j === i ? 0.45 : 0.9));
      } else {
        left = Math.max(left, f);
        right = Math.max(right, f * (j === i ? 0.45 : 0.9));
      }
    }
    for (let j = i; j < all.length && all[j].s - p.s < leadIn; j++) {
      const q = all[j];
      if (q.k === 0) continue;
      const f = smooth(1 - (q.s - p.s) / leadIn);
      if (q.k > 0) right = Math.max(right, f);
      else left = Math.max(left, f);
    }
    p.wl = Math.max(p.wl, low + (high - low) * clamp(left, 0, 1));
    p.wr = Math.max(p.wr, low + (high - low) * clamp(right, 0, 1));
  }
}
