/** From bodies to print jobs: what lies on which bed, in which colour, and what it costs. */
import { CHANGE, countChanges, measure, type PrintEstimate, priceOf } from './estimate.ts';
import type { MeshData } from './geometry.ts';
import type { Body, Making, Mode } from './make.ts';
import { layOut, type Plate, type Spot } from './plates.ts';
import { around, follow, moved, type Turned } from './pose.ts';

export interface Print extends PrintEstimate {
  /** Parts of one colour, or a run in one piece, which can have more of them. */
  kind: 'parts' | 'whole';
  /** Numbers of the colours, in the order in which the printer needs them. */
  colours: number[];
  /** Bodies and how they get from their place in the run onto the bed, whose middle is the origin. */
  items: { body: number; pose: Turned }[];
  /** Stripes: from this height on it is that colour. */
  changes: { z: number; colour: number }[];
  /** How often the filament has to be changed during the print. */
  swaps: number;
  /** False if something is larger than the bed. */
  fits: boolean;
}

/** Heights at which stripes of `n` colours change, up to the given top. */
export function stripeHeights({ stripes }: Making, n: number, top: number): number[] {
  const even = Array.from({ length: n - 1 }, (_, i) => (top * (i + 1)) / n);
  // Whole layers of 0.2 mm, the way it is printed.
  return even
    .map((z, i) => Math.round((stripes?.[i] ?? z) * 5) / 5)
    .sort((a, b) => a - b)
    .filter((z) => z > 0.2 && z < top - 0.2);
}

const topOf = ({ positions }: MeshData) => {
  let top = 0;
  for (let i = 2; i < positions.length; i += 3) top = Math.max(top, positions[i]);
  return top;
};

/** What a way to print costs, as far as it can be told without making its bodies. */
export interface Cost extends PrintEstimate {
  prints: number;
  swaps: number;
}

/** Compares the ways to print a run, starting from the jobs for one of them. */
export function costsOf(
  bodies: readonly Body[],
  prints: readonly Print[],
  colours: readonly number[],
  making: Making,
  count: number,
): Record<Mode, Cost> {
  const byItself = (p: Print) => (making.mode === 'mixed' || making.ams ? p.swaps : 0);
  const bare = (key: 'grams' | 'hours') =>
    prints.reduce((sum, p) => sum + p[key] - byItself(p) * CHANGE[key], 0);
  const [grams, hours] = [bare('grams'), bare('hours')];
  const cost = (swaps: number, paid: number): Cost => ({
    prints: 1,
    swaps,
    grams: grams + paid * CHANGE.grams,
    hours: hours + paid * CHANGE.hours,
  });
  if (bodies.some((b) => b.storey !== undefined)) {
    // Storeys never come in one piece.
    const parts = { ...cost(0, 0), prints: prints.length };
    return { parts, stripes: parts, mixed: parts };
  }
  const stripes = count - 1;
  const mixed = countChanges(
    bodies.flatMap((b) => b.shares.map(({ slot, mesh }) => ({ colour: colours[slot], mesh }))),
  );
  const used = new Set(bodies.flatMap((b) => b.shares.map((s) => colours[s.slot]))).size;
  const out = {
    parts: { ...cost(0, 0), prints: making.mode === 'parts' ? prints.length : used },
    stripes: cost(stripes, making.ams ? stripes : 0),
    mixed: cost(mixed, mixed),
  };
  // Of this one more is known.
  out[making.mode] = {
    prints: prints.length,
    swaps: prints.reduce((sum, p) => sum + p.swaps, 0),
    grams: prints.reduce((sum, p) => sum + p.grams, 0),
    hours: prints.reduce((sum, p) => sum + p.hours, 0),
  };
  return out;
}

/** The colour of a body that has only one. */
export const colourOf = ({ shares }: Body, colours: readonly number[]): number =>
  colours[shares[0].slot];

function placed(body: Body, { angle, x, y, from }: Spot): Turned {
  const centred: Turned = { turn: [0, 0, 0, 1], shift: [-from[0], -from[1], 0] };
  const put: Turned = { turn: around([0, 0, 1], angle), shift: [x, y, 0] };
  return follow(follow(body.down, centred), put);
}

/**
 * The jobs for a run, in the order in which it is put together. `count` is the number of colours in
 * use, `colours` the number of the colour for every slot.
 */
export function printsOf(
  bodies: readonly Body[],
  colours: readonly number[],
  making: Making,
  count: number,
): Print[] {
  const { mode, bed, ams } = making;
  const lying = bodies.map((b) => moved(b.mesh, b.down));
  const measures = lying.map(measure);
  const jobs = (
    kind: Print['kind'],
    own: number[],
    use: number[],
    changes: Print['changes'] = [],
  ): Print[] =>
    layOut(
      own.map((i) => lying[i]),
      bed,
      use.length > 1 && (ams || mode === 'mixed'),
    ).map(({ items, fits }: Plate): Print => {
      const mine = items.map(({ index, spot }) => ({
        body: own[index],
        pose: placed(bodies[own[index]], spot),
      }));
      const swaps =
        mode === 'mixed'
          ? countChanges(
              mine.flatMap(({ body }) =>
                bodies[body].shares.map(({ slot, mesh }) => ({
                  colour: colours[slot],
                  mesh: moved(mesh, bodies[body].down),
                })),
              ),
            )
          : changes.length;
      // Without an AMS, somebody has to come and change it. Nobody knows how long that takes.
      const byItself = mode === 'mixed' || ams ? swaps : 0;
      const price = priceOf(mine.map(({ body }) => measures[body]));
      return {
        kind,
        colours: use,
        items: mine.sort((a, b) => a.body - b.body),
        changes,
        swaps,
        fits,
        grams: price.grams + byItself * CHANGE.grams,
        hours: price.hours + byItself * CHANGE.hours,
      };
    });

  const all = bodies.map((_, i) => i);
  if (mode === 'stripes') {
    const heights = stripeHeights(making, count, topOf(lying[0]));
    const changes = heights.map((z, i) => ({ z, colour: i + 1 }));
    return jobs('whole', all, [0, ...changes.map((c) => c.colour)], changes);
  }
  if (mode === 'mixed') {
    const use = [...new Set(bodies.flatMap((b) => b.shares.map((s) => colours[s.slot])))];
    return jobs('whole', all, use);
  }
  const out: Print[] = [];
  const groups = new Map<number, number[]>();
  bodies.forEach((body, i) => {
    const colour = colourOf(body, colours);
    groups.set(colour, [...(groups.get(colour) ?? []), i]);
  });
  for (const [colour, own] of groups) out.push(...jobs('parts', own, [colour]));
  return out;
}
