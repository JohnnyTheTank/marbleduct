/** The ways to look at a run: put together, taken apart, on the print beds, and step by step. */
import type { Body, BodyKind } from '../core/make.ts';
import { follow, inverse, rotate, STILL, type Turned } from '../core/pose.ts';
import type { Print } from '../core/prints.ts';

export const VIEWS = ['whole', 'apart', 'beds', 'build'] as const;
export type ViewKind = (typeof VIEWS)[number];

export interface View {
  kind: ViewKind;
  /** How far the parts are away from each other, 0 to 1. */
  far: number;
  /** The step of putting it together that is shown, counted from 0. */
  step: number;
}

export const WHOLE: View = { kind: 'whole', far: 0.6, step: 0 };

type V3 = [number, number, number];

/** What the page knows of a body, besides its picture. */
export interface BodyInfo extends Pick<Body, 'kind' | 'zones' | 'down' | 'storey'> {
  slots: number[];
  /** Corners of the box around it, in its place in the run. */
  min: V3;
  max: V3;
}

/** Where everything goes. */
export interface Arrangement {
  poses: Turned[];
  shown: boolean[];
  /** Middles of the print beds, and their width. */
  beds: [number, number][];
  bed: number;
  /** Height of the table. */
  floor: number;
}

const shifted = (shift: V3): Turned => ({ turn: STILL.turn, shift });

/** Direction in which something moves away when the run is taken apart. */
function wayOut({ kind, down }: BodyInfo): V3 {
  if (kind !== 'sign') return [0, 0, 1];
  // Really it slides up its slope, but in front of the desk one sees it better.
  return rotate(inverse(down).turn, [0, 0, 1]);
}

/** Free space between neighbours when the run is all the way apart, in shares of the height. */
const SPREAD = { lift: 0.34, side: 0.3, sign: 0.42, flipper: 0.3 };

/** Free space above a storey when it is taken apart, and how far its pillars and pins rise. */
const STOREY = { gap: 0.25, pillar: 0.12, pin: 0.5 };

/** How far every body is from its place when the run is taken apart. */
export function offsets(bodies: readonly BodyInfo[]): V3[] {
  const top = bodies.reduce((highest, b) => Math.max(highest, b.storey ?? 0), 0);
  if (top === 0) return spread(bodies);
  const out: V3[] = bodies.map(() => [0, 0, 0]);
  // Every storey on its own, and all of it so high that nothing gets into the one below.
  let rise = 0;
  for (let storey = 0; storey <= top; storey++) {
    const own = bodies.flatMap((b, i) => (b.storey === storey ? [i] : []));
    const floor = Math.min(...own.map((i) => bodies[i].min[2]));
    const high = Math.max(...own.map((i) => bodies[i].max[2])) - floor;
    const moved = spread(own.map((i) => bodies[i])).map(([x, y, z]): V3 => [x, y, z * 0.55]);
    own.forEach((i, j) => {
      const { kind } = bodies[i];
      if (kind === 'pillar' || kind === 'pin') moved[j] = [0, 0, high * STOREY[kind]];
      out[i] = [moved[j][0], moved[j][1], moved[j][2] + rise];
    });
    const above = Math.max(...own.map((i, j) => bodies[i].max[2] + moved[j][2])) - floor;
    rise += above - high + high * STOREY.gap;
  }
  return out;
}

function spread(bodies: readonly BodyInfo[]): V3[] {
  const parts = bodies.filter((b) => b.kind === 'part');
  const low = Math.max(0, Math.min(...bodies.map((b) => b.min[2])));
  const top = Math.max(...bodies.map((b) => b.max[2])) - low;
  const middle = (axis: 0 | 1, list: readonly BodyInfo[]) =>
    (Math.min(...list.map((b) => b.min[axis])) + Math.max(...list.map((b) => b.max[axis]))) / 2;
  const [cx, cy] = [middle(0, parts), middle(1, parts)];
  // Many parts share the room that a few have for themselves.
  const step = (top * SPREAD.lift * 3) / Math.max(3, parts.length);
  const grounded = bodies.some((b) => b.kind === 'base' || b.kind === 'deck') ? 1 : 0;
  let n = grounded;
  const lifts = new Map<BodyKind, number>();
  const out = bodies.map((body): V3 => {
    const { kind } = body;
    if (kind !== 'part' && kind !== 'sign' && kind !== 'flipper') return [0, 0, 0];
    if (kind === 'part') {
      const lift = step * n++;
      if (!lifts.has('part')) lifts.set('part', lift);
      const dx = middle(0, [body]) - cx;
      const dy = middle(1, [body]) - cy;
      return [dx * 2 * SPREAD.side, dy * 2 * SPREAD.side, lift];
    }
    const way = wayOut(body);
    const count = (lifts.get(kind) ?? 0) + 1;
    lifts.set(kind, count);
    const far = top * (kind === 'sign' ? SPREAD.sign * (0.4 + 0.6 * count) : SPREAD.flipper);
    return [way[0] * far, way[1] * far, way[2] * far];
  });
  // Sign and flipper leave together with the part that carries them.
  const [first] = bodies.flatMap((b, i) => (b.kind === 'part' ? [i] : []));
  bodies.forEach(({ kind, min, max }, i) => {
    let carrier = -1;
    if (kind === 'sign') carrier = first;
    if (kind === 'flipper') {
      const [x, y] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2];
      carrier = bodies.findIndex(
        (b) =>
          b.kind === 'part' &&
          b.min[0] < x &&
          b.max[0] > x &&
          b.min[1] < y &&
          b.max[1] > y &&
          b.max[2] > min[2] &&
          b.min[2] < max[2],
      );
    }
    if (carrier >= 0) out[i] = out[i].map((v, axis) => v + out[carrier][axis]) as V3;
  });
  return out;
}

/** How much of their depth the beds show, seen from the front and above. */
const TILT = 0.85;

/**
 * Rows of beds, the first one at the back on the left. There are as many rows as make the beds
 * largest in a picture that is so many times as wide as it is high.
 */
export function bedsOf(count: number, bed: number, wide = 2): [number, number][] {
  const size = (columns: number) =>
    Math.min(wide / columns, 1 / (TILT * Math.ceil(count / columns)));
  let columns = count;
  for (let n = count - 1; n > 0; n--) if (size(n) > size(columns) * 1.02) columns = n;
  const rows = Math.ceil(count / columns);
  const step = bed * 1.09;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    const inRow = row === rows - 1 ? count - row * columns : columns;
    return [((i % columns) - (inRow - 1) / 2) * step, ((rows - 1) / 2 - row) * step];
  });
}

export function arrange(
  { kind, far, step }: View,
  bodies: readonly BodyInfo[],
  prints: readonly Print[],
  bed: number,
  steps: readonly { bodies: readonly number[] }[],
  wide?: number,
): Arrangement {
  const floor = Math.min(0, ...bodies.map((b) => b.min[2]));
  const table = { beds: [], bed, floor };
  const shown = bodies.map(() => true);
  if (kind === 'beds' && prints.length > 0) {
    const beds = bedsOf(prints.length, bed, wide);
    const poses = bodies.map((b) => b.down);
    prints.forEach(({ items }, i) => {
      for (const { body, pose } of items)
        poses[body] = follow(pose, shifted([beds[i][0], beds[i][1], 0]));
    });
    return { poses, shown, beds, bed, floor: 0 };
  }
  if (kind === 'apart') {
    const poses = offsets(bodies).map((v) => shifted(v.map((x) => x * far) as V3));
    return { ...table, poses, shown };
  }
  if (kind === 'build') {
    const there = new Set(steps.slice(0, step + 1).flatMap((s) => s.bodies));
    return { ...table, poses: bodies.map(() => STILL), shown: bodies.map((_, i) => there.has(i)) };
  }
  return { ...table, poses: bodies.map(() => STILL), shown };
}
