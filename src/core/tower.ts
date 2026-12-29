/**
 * Runs that roll for as long as somebody wants, up to half a minute. That is more than a printer can
 * reach, so they are built in storeys: every storey is a run of its own that stands on a floor, and
 * its track ends in a hole above the hopper of the storey below.
 *
 * It is planned from the ground up. How long a marble takes is measured and not computed, so every
 * storey makes up for what the ones below it are off.
 */

import { BASE, buildBase } from './base.ts';
import type { Crew } from './crew.ts';
import {
  buildDeck,
  buildPillar,
  buildPin,
  DECK,
  downFrom,
  footprints,
  GIRTH,
  GRID,
  PILLAR,
  PILLARS,
  type Post,
  ribs,
} from './deck.ts';
import { fromMesh, join, type MeshData, toMesh } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import { type Body, MAKING, type Making, platesOf, standing } from './make.ts';
import { LETTERS, PLATE, SLOTS, slotOf, zoneOf } from './paint.ts';
import { type SizeSpec, secondsWithin, storeysFor } from './params.ts';
import { plansFor, type Site } from './planner.ts';
import { follow, inverse, moved, type Turned } from './pose.ts';
import type { Zone } from './split.ts';
import { grow, type Job, NoRunError, type Stage, type Storey } from './storey.ts';
import { stressTest } from './stress.ts';
import type { Plan, Sample } from './types.ts';

type V3 = [number, number, number];

/** So close to the wanted time is good enough, in seconds. */
export const CLOSE = 0.5;
/** Plans whose time is measured at most before one of them is built, and how many at once. */
const CANDIDATES = 12;
const ABREAST = 3;
/** How far a run may be off, try after try. In the end, any time will do. */
const PATIENCE = [CLOSE, CLOSE, CLOSE, CLOSE, 0.7, 1, 1.5, Number.POSITIVE_INFINITY];

/** Attempts that belong to one storey. */
const STRIDE = 100;
/** A pillar has to fit on the usual bed. */
const HIGHEST = 238;

/** The box for a storey that keeps a marble busy for about so long. */
export function storeySpec(seconds: number, floor: number): SizeSpec {
  const height = Math.round(Math.min(HIGHEST, Math.max(110, 62 + 26 * seconds)));
  return {
    id: 'xxl',
    seed: `xxl/${floor}`,
    footprint: 340,
    height,
    most: height < 160 ? 2 : 3,
    funnel: 40,
    funnels: height - 60,
    worth: 8,
  };
}

/** From the floor of one storey to the floor of the next. */
const riseOf = ({ start, track }: Plan) => start.z + track.hopper.height + DECK.air + DECK.floor;

const siteFor = (floor: number, storeys: number, below: Plan | null): Site => {
  const last = floor === storeys - 1;
  return {
    pillars: last ? [] : PILLARS,
    girth: GIRTH,
    outlet: below && { ...below.start.hopper },
    seams: last ? null : { x: GRID.x[1], y: GRID.y[1], clear: 24 },
  };
};

/**
 * About how long a marble takes for a plan, in seconds. Only good enough to tell which plans are worth
 * a closer look: it speeds up down the slope and loses more in the bends the faster it is.
 */
export function guessTime(plan: Plan): number {
  const FALL = 9810;
  let v = 60;
  let time = 0.35;
  for (const piece of plan.pieces) {
    for (const chunk of piece.chunks) {
      for (let i = 1; i < chunk.length; i++) {
        const [a, b] = [chunk[i - 1], chunk[i]];
        const ds = b.s - a.s;
        if (ds <= 0) continue;
        const slope = (a.z - b.z) / ds;
        const push = (5 / 7) * FALL * (slope - 0.012) - 0.2 * v * v * Math.abs(b.k);
        const faster = Math.sqrt(Math.max(900, v * v + 2 * push * ds));
        time += (2 * ds) / (v + faster);
        v = faster;
      }
    }
    if (piece.kind === 'funnel') {
      time += 0.6;
      v = 60;
    }
  }
  return time;
}

const lift = (z: number): Turned => ({ turn: [0, 0, 0, 1], shift: [0, 0, z] });

const liftSamples = (line: readonly Sample[], z: number, s: number): Sample[] =>
  line.map((p) => ({ ...p, z: p.z + z, s: p.s + s }));

function liftPlan(plan: Plan, z: number, s: number): Plan['pieces'] {
  return plan.pieces.map((p) => ({
    ...p,
    chunks: p.chunks.map((c) => liftSamples(c, z, s)),
    ...(p.funnel && { funnel: { ...p.funnel, z: p.funnel.z + z, exitZ: p.funnel.exitZ + z } }),
    ...(p.lane && { lane: liftSamples(p.lane, z, s) }),
    ...(p.fork && { fork: { ...p.fork, z: p.fork.z + z } }),
  }));
}

const liftZone = (zone: Zone, z: number, s: number): Zone => ({
  ...zone,
  from: zone.from + s,
  to: zone.to + s,
  lines: zone.lines.map((l) => liftSamples(l, z, s)),
  funnels: zone.funnels.map((f) => ({ ...f, z: f.z + z, exitZ: f.exitZ + z })),
  forks: zone.forks.map((f) => ({ ...f, z: f.z + z })),
});

/** Heights of the floors, the lowest first. */
const heightsOf = (plans: readonly Plan[]): number[] => {
  let z = 0;
  return plans.map((p) => {
    const here = z;
    z += riseOf(p);
    return here;
  });
};

/** Distance rolled before a marble gets to each storey. */
const waysOf = (plans: readonly Plan[]): number[] =>
  plans.map((_, i) => plans.slice(i + 1).reduce((sum, p) => sum + p.length, 0));

/** One plan for all storeys, which are given from the ground up. */
export function stack(plans: readonly Plan[]): Plan {
  if (plans.length === 1) return plans[0];
  const heights = heightsOf(plans);
  const ways = waysOf(plans);
  const top = plans[plans.length - 1];
  const [ground] = plans;
  const { start } = top;
  return {
    ...ground,
    pieces: plans
      .map((p, i) => liftPlan(p, heights[i], ways[i]))
      .reverse()
      .flat(),
    start: { ...start, z: start.z + heights[plans.length - 1] },
    length: plans.reduce((sum, p) => sum + p.length, 0),
    drop: plans.reduce((sum, p) => sum + p.drop, 0),
    score: Math.min(...plans.map((p) => p.score)),
  };
}

/** The colours as one storey counts them. */
const coloursFrom = (colours: readonly number[], first: number, zones: number): number[] =>
  colours.map((colour, slot) => {
    const i = zoneOf(slot);
    return i === null || i >= zones ? colour : colours[slotOf(first + i)];
  });

/**
 * Storeys come in small parts, cut in the same places whatever their colours are. So nothing has to
 * be tested again when somebody picks others, and the floors are what they stand on.
 */
const inStoreys = (making: Making): Making => ({
  ...making,
  mode: 'parts',
  small: true,
  base: false,
});

/**
 * What storeys are made of while they grow. How long a marble takes depends on every gap and edge, and
 * the next storey makes up for it. So a run would be another one for another gap or other colours if
 * it grew with them. They come last instead, once the run is what it is.
 */
const GROWING = inStoreys(MAKING);
/** Only the letters have a colour of their own, as they mostly do. */
const PLAIN = Array.from({ length: SLOTS }, (_, slot) => (slot === LETTERS ? 1 : 0));

const liftBody = (body: Body, floor: number, z: number, zone: number): Body => {
  const mesh = moved(body.mesh, lift(z));
  return {
    ...body,
    storey: floor,
    zones: body.zones.map((i) => i + zone),
    mesh,
    shares: body.shares.map((s) => {
      const own = zoneOf(s.slot);
      return {
        slot: own === null ? s.slot : slotOf(own + zone),
        mesh: s.mesh === body.mesh ? mesh : moved(s.mesh, lift(z)),
      };
    }),
    down: follow(inverse(lift(z)), body.down),
  };
};

/** A storey, and the drafts up to it as marbles were clocked on them. */
interface Raised extends Storey {
  draft: MeshData | null;
}

type Layer = Pick<Storey, 'plan' | 'zones' | 'maker'>;

/** Makes the bodies of all storeys and of what holds them together. */
export class TowerMaker {
  /** The storeys that are there so far, from the ground up. */
  layers: readonly Layer[] = [];
  private readonly k: ManifoldToplevel;
  private readonly crew: Crew;
  /** How many storeys there will be. */
  private readonly count: number;
  /** Bodies in their final places, by the body of the storey that they are. */
  private readonly lifted = new WeakMap<Body, Body>();
  private readonly posts = new Map<string, Promise<{ mesh: MeshData; down: Turned }>>();
  private readonly frames = new Map<string, Promise<Body[]>>();
  private readonly numbers = new WeakMap<Body, number>();
  private known = 0;

  constructor(k: ManifoldToplevel, crew: Crew, count: number) {
    this.k = k;
    this.crew = crew;
    this.count = count;
  }

  free(): void {
    for (const { maker } of this.layers) maker.free();
    this.posts.clear();
    this.frames.clear();
  }

  async make(
    making: Making,
    colours: readonly number[],
    checkpoint: () => Promise<void> = async () => {},
  ): Promise<Body[]> {
    const storeys: Body[][] = [];
    let first = 0;
    for (const { maker, zones } of this.layers) {
      const local = coloursFrom(colours, first, zones.length);
      storeys.push(await maker.make(inStoreys(making), local, checkpoint));
      first += zones.length;
    }
    return this.assemble(storeys, making, checkpoint);
  }

  /** Puts the bodies of the storeys on top of each other, with all that is in between. */
  async assemble(
    storeys: readonly Body[][],
    making: Making,
    checkpoint: () => Promise<void> = async () => {},
  ): Promise<Body[]> {
    const heights = heightsOf(this.layers.map((l) => l.plan));
    const out: Body[] = [];
    let zone = 0;
    for (const [floor, bodies] of storeys.entries()) {
      out.push(...(await this.plate(floor, bodies, making)));
      await checkpoint();
      for (const body of bodies) {
        const there = this.lifted.get(body) ?? liftBody(body, floor, heights[floor], zone);
        this.lifted.set(body, there);
        out.push(there);
      }
      if (floor < storeys.length - 1) out.push(...(await this.columns(floor, making)));
      await checkpoint();
      zone += this.layers[floor].zones.length;
    }
    return out;
  }

  /** Whether a body of a storey is among these. */
  has(body: Body, all: readonly Body[]): boolean {
    const there = this.lifted.get(body);
    return there !== undefined && all.includes(there);
  }

  private once(key: string, make: () => Promise<Body[]>): Promise<Body[]> {
    let bodies = this.frames.get(key);
    if (!bodies) {
      bodies = make();
      this.frames.set(key, bodies);
      bodies.catch(() => this.frames.delete(key));
    }
    return bodies;
  }

  private numberOf(body: Body): number {
    const n = this.numbers.get(body) ?? this.known++;
    this.numbers.set(body, n);
    return n;
  }

  /** What a storey stands on: a plate on the table or a floor on pillars. */
  private plate(floor: number, bodies: readonly Body[], making: Making): Promise<Body[]> {
    const { k, crew, layers } = this;
    const { gap, edge, bed } = making;
    const parts = bodies.filter((b) => b.kind === 'part');
    const key = ['plate', floor, gap, edge, bed, ...parts.map((b) => this.numberOf(b))].join('/');
    return this.once(key, async () => {
      const feet = parts.map((b) => fromMesh(k, b.mesh));
      const more = floor === 0 ? footprints(k) : [];
      let pieces: Manifold[];
      if (floor === 0) {
        pieces = buildBase(k, [...feet, ...more], { gap, bed: bed - 8, ribs: ribs() });
      } else {
        const { hopper } = layers[floor - 1].plan.start;
        const r = layers[floor].plan.finish.r + 0.6;
        const pillars = floor < this.count - 1;
        pieces = buildDeck(k, { feet, pillars, hole: { ...hopper, r }, gap });
      }
      for (const m of [...feet, ...more]) m.delete();
      const depth = floor === 0 ? BASE.floor : DECK.floor;
      const kind = floor === 0 ? 'base' : 'deck';
      const plates = await platesOf(crew, pieces, kind, edge, depth);
      const z = heightsOf(layers.map((l) => l.plan))[floor];
      return plates.map((b) => liftBody(b, floor, z, 0));
    });
  }

  /** The pillars on a floor, and the pins that go from them through the floor above. */
  private columns(floor: number, making: Making): Promise<Body[]> {
    const { k, layers } = this;
    const { gap, edge, bed } = making;
    const key = ['columns', floor, gap, edge, bed].join('/');
    return this.once(key, async () => {
      const plans = layers.map((l) => l.plan);
      const z = heightsOf(plans)[floor];
      const length = riseOf(plans[floor]) - DECK.floor;
      // Smaller beds get pillars in pieces, with a pin between them.
      const pieces = length < bed - 10 ? 1 : Math.ceil(length / (bed - 16));
      const each = length / pieces;
      const last = floor === this.count - 2;
      const above = DECK.floor + (last ? -0.2 : PILLAR.deep);
      const out: Body[] = [];
      const put = async (kind: 'pillar' | 'pin', name: string, make: () => Post, at: number) => {
        const { mesh, down } = await this.post(`${name}/${edge}`, make, edge);
        for (const [x, y] of PILLARS) {
          const there = moved(mesh, { turn: [0, 0, 0, 1], shift: [x, y, at] });
          out.push({
            kind,
            zones: [],
            mesh: there,
            shares: [{ slot: PLATE, mesh: there }],
            down: downFrom(x, y, at, down),
            slim: 0,
            storey: floor,
          });
        }
      };
      for (let i = 0; i < pieces; i++) {
        const at = z + i * each;
        await put('pillar', `pillar/${each}/${gap}`, () => buildPillar(k, each, gap), at);
        const deep = PILLAR.deep;
        const pin = i < pieces - 1 ? 2 * deep : deep + above;
        await put('pin', `pin/${pin}`, () => buildPin(k, pin), at + each - deep);
      }
      return out;
    });
  }

  /** Pillars and pins are all the same, so one of a kind is enough. */
  private post(key: string, make: () => Post, edge: number) {
    let post = this.posts.get(key);
    if (!post) {
      post = (async () => {
        const { solid, down } = make();
        const raw = moved(toMesh(solid), down);
        solid.delete();
        const { mesh } = await this.crew.soften(raw, Math.min(edge, 0.4));
        return { mesh: moved(mesh, inverse(down)), down };
      })();
      this.posts.set(key, post);
      post.catch(() => this.posts.delete(key));
    }
    return post;
  }
}

export interface Tower extends Omit<Storey, 'maker'> {
  maker: Pick<TowerMaker, 'make' | 'free'>;
}

export interface TowerJob
  extends Pick<Job, 'track' | 'making' | 'colours' | 'crew' | 'hands' | 'checkpoint'> {
  seed: string;
  text: string;
  /** How long a marble should roll. */
  seconds: number;
  onStage?: (stage: Stage, storey: { n: number; of: number }) => void;
}

const timeOf = ({ report }: Storey) => report.trials[0].result.time;

/** Plans, builds and proves all storeys from the ground up. */
export async function buildTower(k: ManifoldToplevel, job: TowerJob): Promise<Tower> {
  const seconds = secondsWithin(job.seconds);
  const count = storeysFor(seconds);
  for (let round = 0; ; round++) {
    const maker = new TowerMaker(k, job.crew, count);
    const storeys: Raised[] = [];
    try {
      while (storeys.length < count) {
        storeys.push(await raise(k, { ...job, seconds }, maker, storeys, round));
        maker.layers = [...storeys];
      }
      return await finished(job, maker, storeys);
    } catch (error) {
      maker.layers = storeys;
      maker.free();
      // A storey that nothing fits on is the fault of the one below.
      if (error instanceof NoRunError && round < 2) continue;
      throw error;
    }
  }
}

/** Adds one storey to those that are there. */
async function raise(
  k: ManifoldToplevel,
  job: TowerJob,
  maker: TowerMaker,
  lower: readonly Raised[],
  round: number,
): Promise<Raised> {
  const { seed, seconds, track, crew, hands, checkpoint, onStage, text } = job;
  const count = storeysFor(seconds);
  const floor = lower.length;
  const last = floor === count - 1;
  const site = count > 1 ? siteFor(floor, count, lower[floor - 1]?.plan ?? null) : null;
  const below = floor > 0 ? timeOf(lower[floor - 1]) : 0;
  const want = (seconds - below) / (count - floor);
  const under = lower[floor - 1]?.draft ?? null;
  const plans = lower.map((s) => s.plan);
  const size = storeySpec(want, floor);

  let draft: MeshData | null = null;
  let clocked = 0;
  /** So much longer than guessed it takes: a marble that falls into a hopper goes round in it. */
  let slower = floor > 0 ? 1.2 : 0.2;
  /** And so much longer than clocked it takes once everything is cut and has its windows. */
  let drift = 0;
  const gaps: number[] = [];
  let tries = 0;
  let skipped = 0;
  /** Of the plans that look right, the one that comes closest when a marble rolls through. */
  const plan = async (attempt: number) => {
    const drafts = plansFor(seed, size, track, attempt, site).map((plan) => {
      const guess = guessTime(plan);
      return { plan, guess, wrong: 0, off: 0, mesh: null as MeshData | null, middle: 0 };
    });
    const known: typeof drafts = [];
    const good = last ? CLOSE * 0.7 : CLOSE;
    const farOff = (d: (typeof drafts)[0]) => Math.abs(d.guess + slower - want + drift);
    for (let n = 0; n < CANDIDATES && !known.some((d) => d.off <= good); n += ABREAST) {
      await checkpoint();
      // Every marble tells more about how far off the guesses are.
      const next = drafts.sort((a, b) => farOff(a) - farOff(b)).splice(0, ABREAST);
      const rolled = await Promise.all(
        next.map(async (draft) => {
          const all = [...plans, draft.plan];
          const [z, course] = [heightsOf(all)[floor], stack(all)];
          const goal = below + want - drift;
          const { times, mesh } = await crew.clock({ plan: draft.plan, z, under, course, goal });
          if (!times) return [];
          const middle = (times[0] + times[1]) / 2;
          const off = Math.max(...times.map((t) => Math.abs(t - goal)));
          return [{ ...draft, mesh, middle, off, wrong: middle - below - draft.guess }];
        }),
      );
      known.push(...rolled.flat());
      if (known.length > 0) slower = known.reduce((sum, d) => sum + d.wrong, 0) / known.length;
    }
    const [best] = known.sort((a, b) => a.off - b.off);
    if (!best) return null;
    // It takes less time to look for another one than to build one that is of no use.
    if (last && best.off > 2 * CLOSE && skipped++ < 3) return null;
    draft = best.mesh;
    clocked = best.middle;
    return best.plan;
  };
  /** Everything up to the new storey, for the marbles. */
  const scene = async (bodies: Body[], own: Plan) => {
    maker.layers = [...lower, { plan: own, zones: [], maker: lower[0].maker }];
    const all = await maker.assemble([...lower.map((s) => s.bodies), bodies], GROWING);
    return { mesh: standing(all), plan: stack(maker.layers.map((l) => l.plan)) };
  };
  const own: Job = {
    size,
    track,
    text: floor === 0 ? text : null,
    plan,
    scene: floor > 0 ? scene : undefined,
    onTime: (time) => {
      gaps.push(time - clocked);
      // Half of it is chance.
      drift = gaps.reduce((sum, g) => sum + g, 0) / (2 * gaps.length);
      return !last || Math.abs(time - seconds) <= PATIENCE[Math.min(tries++, PATIENCE.length - 1)];
    },
    whole: false,
    making: GROWING,
    colours: () => PLAIN,
    onStage: (stage) => {
      // The bodies of a single storey are shown as well, but only those that are wanted.
      if (count > 1 || stage.id !== 'made') onStage?.(stage, { n: floor, of: count });
    },
    crew,
    hands,
    checkpoint,
  };
  const storey = await grow(k, own, round * STRIDE);
  return { ...storey, draft };
}

/** A run of size XXL on one storey, with the base plate only if somebody wants one. */
const alone = ({ maker }: Storey): Tower['maker'] => ({
  make: (making, ...rest) => maker.make({ ...making, mode: 'parts', small: true }, ...rest),
  free: () => maker.free(),
});

/** All storeys as one run, in the colours and with the gaps that are wanted. */
async function finished(job: TowerJob, tower: TowerMaker, storeys: Storey[]): Promise<Tower> {
  const { making, colours, crew, hands, checkpoint, onStage } = job;
  const single = storeys.length === 1;
  const maker = single ? alone(storeys[0]) : tower;
  const floor = { n: storeys.length - 1, of: storeys.length };
  const plans = storeys.map((s) => s.plan);
  const plan = stack(plans);
  const [heights, ways] = [heightsOf(plans), waysOf(plans)];
  const zones = storeys.flatMap((s, i) => s.zones.map((z) => liftZone(z, heights[i], ways[i])));
  const bodies = await maker.make(
    typeof making === 'function' ? making() : making,
    colours(zones),
    checkpoint,
  );
  const mesh = standing(bodies);
  if (single) onStage?.({ id: 'made', bodies }, floor);
  let { report } = storeys[storeys.length - 1];
  const has = (b: Body) => (single ? bodies.includes(b) : tower.has(b, bodies));
  if (!storeys.every((s) => s.bodies.every(has))) {
    report = await stressTest(mesh, plan, {
      failFast: true,
      roll: crew.trial,
      abreast: hands,
      onTrial: async (trial, result) => {
        onStage?.({ id: 'trial', trial, result }, floor);
        await checkpoint();
      },
    });
    if (!report.passed) throw new NoRunError('The run as it is wanted failed its test.');
  }
  if (single) return { ...storeys[0], maker, bodies, report };
  const { min, max } = boxOf(mesh);
  min[2] = 0;
  const raised = storeys.map((s, i) => moved(s.parts.run, lift(heights[i])));
  const sum = (of: (s: Storey) => number) => storeys.reduce((total, s) => total + of(s), 0);
  return {
    plan,
    solid: {
      mesh,
      min,
      max,
      size: [max[0] - min[0], max[1] - min[1], max[2]],
      volume: sum((s) => s.solid.volume),
      bodies: storeys.length,
      genus: sum((s) => s.solid.genus),
    },
    parts: { run: join(raised), letters: storeys[0].parts.letters, flipper: null },
    zones,
    bodies,
    maker,
    check: storeys
      .map((s) => s.check)
      .reduce((a, b) => (a.worstOverhang > b.worstOverhang ? a : b)),
    report,
    rejected: sum((s) => s.rejected),
  };
}

function boxOf({ positions: p }: MeshData): { min: V3; max: V3 } {
  const min: V3 = [1e9, 1e9, 1e9];
  const max: V3 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  return { min, max };
}
