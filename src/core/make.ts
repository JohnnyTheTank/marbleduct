/** Turns a finished run into the bodies that are printed: in parts or in one piece, with soft edges. */
import { BASE, buildBase } from './base.ts';
import { alone, type Crew } from './crew.ts';
import { fromMesh, type MeshData, toMesh } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import { FLIPPER, LETTERS, PLATE } from './paint.ts';
import { Cutter } from './parts.ts';
import { fitsBed } from './plates.ts';
import { around, follow, inverse, moved, STILL, type Turned } from './pose.ts';
import { BACK, freeSign, type Sign } from './sign.ts';
import { shareOut, type Zone } from './split.ts';
import type { Plan, SwitchInfo } from './types.ts';

/** In parts, in one piece with stripes of colour, or in one piece for a printer that mixes colours. */
export const MODES = ['parts', 'stripes', 'mixed'] as const;
export type Mode = (typeof MODES)[number];

/** Everything that people can choose about the print besides the colours. */
export interface Making {
  mode: Mode;
  /** Colours change by themselves; else the printer stops and waits for the next spool. */
  ams: boolean;
  /** Heights at which the stripes change, in mm; null for stripes of equal height. */
  stripes: readonly number[] | null;
  /** Width and depth of the print bed. */
  bed: number;
  /** Also cuts between parts of the same colour. */
  small: boolean;
  /** Puts the parts on a base plate. */
  base: boolean;
  /** Width of the cut that takes the sharpness off the edges. */
  edge: number;
  /** Free space between two parts. */
  gap: number;
}

export const MAKING: Making = {
  mode: 'parts',
  ams: false,
  stripes: null,
  bed: 256,
  small: false,
  base: false,
  edge: 0.6,
  gap: 0.2,
};
export const LIMITS = { bed: [120, 500], edge: [0, 0.8], gap: [0.1, 0.4] } as const;

export type BodyKind = 'part' | 'sign' | 'flipper' | 'base';

/** Something that comes off the print bed in one piece. */
export interface Body {
  kind: BodyKind;
  /** Zones that it is made of, the lowest first. Empty for sign, flipper and base. */
  zones: number[];
  /** All of it, in its place in the run. */
  mesh: MeshData;
  /** The same by the slot of the colour. */
  shares: { slot: number; mesh: MeshData }[];
  /** From its place in the run to the pose in which it is printed. */
  down: Turned;
  /** Height compared to the narrowest width of the foot. */
  slim: number;
}

/** What a run has to offer for making something of it. */
export interface Stock {
  plan: Plan;
  zones: Zone[];
  /** The run with its desk, but without letters. */
  plain: MeshData;
  sign: Sign | null;
  flipper: Manifold | null;
}

/** Makes the bodies of one run, again and again, and keeps what does not change in between. */
export class Maker {
  private readonly k: ManifoldToplevel;
  private readonly stock: Stock;
  private readonly run: Manifold;
  private cutter: Cutter | null = null;
  private gap = 0;
  private readonly crew: Crew;
  private readonly made = new Map<string, Promise<Body>>();
  private readonly plates = new Map<string, Body[]>();

  constructor(k: ManifoldToplevel, stock: Stock, crew: Crew = alone(k)) {
    this.k = k;
    this.crew = crew;
    this.stock = stock;
    this.run = fromMesh(k, stock.plain);
  }

  /** Frees everything, the stock included. */
  free(): void {
    this.run.delete();
    this.cutter?.free();
    this.made.clear();
    this.plates.clear();
    if (this.stock.sign) freeSign(this.stock.sign);
    this.stock.flipper?.delete();
  }

  /** `colours` holds the number of the colour of every slot. */
  async make(
    making: Making,
    colours: readonly number[],
    checkpoint: () => Promise<void> = async () => {},
  ): Promise<Body[]> {
    const jobs: Promise<Body>[] = [];
    try {
      return await this.begin(making, colours, checkpoint, jobs);
    } finally {
      // Whoever gives up frees everything next, so nothing may still be at work with it.
      await Promise.allSettled(jobs);
    }
  }

  /** Begins one job per body, notes them all in `jobs`, and waits for them. */
  private async begin(
    making: Making,
    colours: readonly number[],
    checkpoint: () => Promise<void>,
    jobs: Promise<Body>[],
  ): Promise<Body[]> {
    const { zones, sign, flipper } = this.stock;
    const { gap, edge, bed } = making;
    const inParts = making.mode === 'parts';
    const begin = async (key: unknown[], make: () => Promise<Body>) => {
      const job = this.once(key.join('/'), make);
      jobs.push(job);
      await checkpoint();
      return { job };
    };
    /** Letters in a colour of their own go onto a plate that is printed lying down. */
    const flat = inParts && sign !== null && colours[LETTERS] !== colours[0];
    const small: { job: Promise<Body> }[] = [];
    if (flat) {
      small.push(await begin(['back', edge, gap], () => this.back(sign, making)));
      small.push(await begin(['frame', edge, gap], () => this.frame(sign, making)));
    }
    if (flipper) small.push(await begin(['flipper', edge], () => this.lever(flipper, edge)));

    let large: Body[] = [];
    if (inParts) {
      /** Zones above a cut. */
      const cuts = new Set(
        zones.flatMap((_, i) =>
          i > 0 && (making.small || colours[i] !== colours[i - 1]) ? [i] : [],
        ),
      );
      for (;;) {
        const parts: { job: Promise<Body> }[] = [];
        let group = 0;
        const groups = zones.map((_, i) => (cuts.has(i) ? ++group : group));
        for (let g = 0; g <= group; g++) {
          const own = zones.flatMap((_, i) => (groups[i] === g ? [i] : []));
          const before = groups.slice(0, own[0]).join('.');
          const key = [gap, edge, before, own, g === group, flat && g === 0];
          parts.push(await begin(key, () => this.part(making, groups, g, own, flat)));
        }
        large = await Promise.all(parts.map((p) => p.job));
        // What is too large for the bed is cut between its zones, whatever their colour.
        const over = large.filter((b) => b.zones.length > 1 && !fitsBed(b.mesh, bed));
        if (over.length === 0) break;
        for (const b of over) for (const i of b.zones.slice(1)) cuts.add(i);
      }
    } else large = [await (await begin(['whole', edge], () => this.whole(edge))).job];

    const out = [...large, ...(await Promise.all(small.map((s) => s.job)))];
    await checkpoint();
    if (inParts && making.base) {
      const cuts = large.map((p) => p.zones.length);
      const key = [bed, edge, gap, cuts, flat].join('/');
      const plates = this.plates.get(key) ?? (await this.bases(making, large));
      this.plates.set(key, plates);
      out.push(...plates);
    }
    return out;
  }

  private once(key: string, make: () => Promise<Body>): Promise<Body> {
    let body = this.made.get(key);
    if (!body) {
      body = make();
      this.made.set(key, body);
      // What went wrong is tried again.
      body.catch(() => this.made.delete(key));
    }
    return body;
  }

  /** Takes the sharpness off. The caller frees the solid. */
  private async soft(solid: Manifold, width: number): Promise<{ solid: Manifold; slim: number }> {
    const { mesh, slim } = await this.crew.soften(toMesh(solid), width);
    return { solid: fromMesh(this.k, mesh), slim };
  }

  private async part(
    { gap, edge }: Making,
    groups: number[],
    group: number,
    own: number[],
    flat: boolean,
  ): Promise<Body> {
    const { k, stock } = this;
    const { plan, zones, sign } = stock;
    if (!this.cutter || this.gap !== gap) {
      this.cutter?.free();
      this.cutter = new Cutter(k, plan, { gap });
      this.gap = gap;
    }
    const [{ mesh }] = this.cutter.cut(this.run, zones, groups, (n) => n === group);
    let raw = fromMesh(k, mesh);
    if (group === 0 && flat && sign) {
      const pocket = sign.inlay.pocket(gap);
      const cut = raw.subtract(pocket);
      raw.delete();
      pocket.delete();
      raw = cut;
    }
    const { solid, slim } = await this.soft(raw, edge);
    raw.delete();
    const body = this.lettered(solid, own, group === 0 && !flat ? sign : null, slim);
    solid.delete();
    return body;
  }

  /** A solid by zones, for painting and picking. */
  private shares(solid: Manifold, own: number[]): Body['shares'] {
    const { plan, zones } = this.stock;
    const mesh = toMesh(solid);
    if (own.length === 1) return [{ slot: own[0], mesh }];
    const parts = shareOut(
      this.k,
      plan,
      own.map((i) => zones[i]),
      mesh,
    );
    return parts.map((m, i) => ({ slot: own[i], mesh: m }));
  }

  private async whole(edge: number): Promise<Body> {
    const { sign, zones } = this.stock;
    const { solid, slim } = await this.soft(this.run, edge);
    const own = zones.map((_, i) => i);
    const body = this.lettered(solid, own, sign, slim);
    solid.delete();
    return body;
  }

  /** A body with letters that stand on its desk and reach into it. They stay sharp to be read. */
  private lettered(solid: Manifold, own: number[], sign: Sign | null, slim: number): Body {
    if (!sign)
      return {
        kind: 'part',
        zones: own,
        mesh: toMesh(solid),
        shares: this.shares(solid, own),
        down: STILL,
        slim,
      };
    const hollow = solid.subtract(sign.letters);
    const full = solid.add(sign.letters);
    const shares = this.shares(hollow, own);
    shares.push({ slot: LETTERS, mesh: toMesh(sign.letters) });
    const mesh = toMesh(full);
    hollow.delete();
    full.delete();
    return { kind: 'part', zones: own, mesh, shares, down: STILL, slim };
  }

  private async back({ inlay }: Sign, { edge, gap }: Making): Promise<Body> {
    const { solid } = await this.soft(inlay.back, Math.min(edge, 0.3));
    const wells = inlay.wells(gap);
    const pierced = solid.subtract(wells);
    const full = pierced.add(inlay.raised);
    const placed = inlay.place(full);
    const mesh = toMesh(placed);
    for (const m of [solid, wells, pierced, full, placed]) m.delete();
    const shares = [{ slot: LETTERS, mesh }];
    return { kind: 'sign', zones: [], mesh, shares, down: inlay.down, slim: 0 };
  }

  private async frame({ inlay }: Sign, { edge, gap }: Making): Promise<Body> {
    const { solid } = await this.soft(inlay.frame, Math.min(edge, 0.4));
    const holes = inlay.holes(gap);
    const cut = solid.subtract(holes);
    const placed = inlay.place(cut);
    const mesh = toMesh(placed);
    for (const m of [solid, holes, cut, placed]) m.delete();
    const { turn, shift } = inlay.down;
    const down: Turned = { turn, shift: [shift[0], shift[1], shift[2] - BACK] };
    return { kind: 'sign', zones: [], mesh, shares: [{ slot: 0, mesh }], down, slim: 0 };
  }

  private async lever(flipper: Manifold, edge: number): Promise<Body> {
    // It is printed upside down, with its flat top on the bed.
    const turned = flipper.rotate([180, 0, 0]);
    const { min } = turned.boundingBox();
    const down = turned.translate(0, 0, -min[2]);
    const { solid } = await this.soft(down, Math.min(edge, 0.5));
    const up = solid.translate(0, 0, min[2]);
    const upright = up.rotate([180, 0, 0]);
    const free = toMesh(upright);
    for (const m of [turned, down, solid, up, upright]) m.delete();
    const [fork] = this.stock.plan.pieces.flatMap((p) => p.fork ?? []);
    const home = placeOf(fork);
    const mesh = moved(free, home);
    return {
      kind: 'flipper',
      zones: [],
      mesh,
      shares: [{ slot: FLIPPER, mesh }],
      down: follow(inverse(home), { turn: [1, 0, 0, 0], shift: [0, 0, -min[2]] }),
      slim: 0,
    };
  }

  private bases({ bed, edge, gap }: Making, parts: Body[]): Promise<Body[]> {
    const solids = parts.map((p) => fromMesh(this.k, p.mesh));
    const pieces = buildBase(this.k, solids, { gap, bed: bed - 8 });
    for (const m of solids) m.delete();
    return Promise.all(
      pieces.map(async (piece): Promise<Body> => {
        const raw = toMesh(piece);
        piece.delete();
        const { mesh } = await this.crew.soften(raw, edge);
        return {
          kind: 'base',
          zones: [],
          mesh,
          shares: [{ slot: PLATE, mesh }],
          down: { turn: STILL.turn, shift: [0, 0, BASE.floor] },
          slim: 0,
        };
      }),
    );
  }
}

/** Where the flipper goes, whose own origin is the middle of its pin. */
export const placeOf = ({ x, y, z, h }: SwitchInfo): Turned => ({
  turn: around([0, 0, 1], h),
  shift: [x, y, z],
});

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

/** All that a marble can touch: everything but the flipper, which moves. */
export const standing = (bodies: readonly Body[]): MeshData =>
  join(bodies.filter((b) => b.kind !== 'flipper' && b.kind !== 'base').map((b) => b.mesh));
