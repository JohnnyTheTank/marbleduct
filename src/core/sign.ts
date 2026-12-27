/** The desk in front of the finish bowl that carries the word. */
import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import { clamp, dist, lerp, PI, signedArea } from './dmath.ts';
import font from './font.json' with { type: 'json' };
import { FINISH_WALL } from './planner.ts';
import { around, follow, type Turned } from './pose.ts';
import type { Plan } from './types.ts';

type V2 = [number, number];
const GLYPHS = font.glyphs as unknown as Record<string, [number, string]>;
const CAP = font.cap / 1000;

/** Letters stand out this far, and reach as deep into the desk. */
const RAISED = 0.8;
const SUNK = 0.8;
/** Height of the front edge below the slope. */
const TOE = 1.2;
const MARGIN = 5;
/** Narrowest web of the frame between two letters: two lines of a nozzle of 0.4 mm. */
const WEB = 0.8;
/** Free space between two letters, for such a web with the usual gap on both sides. */
const APART = WEB + 2 * 0.2 + 0.05;
/** From the edges of the slope to those of the frame, and to the letters: its rim holds it together. */
const INSET = 1.2;
const RIM = INSET + 0.4 + WEB;
/**
 * The border around the desk that holds frame and letters without glue: how thick it is, and how far
 * it reaches over the frame at the sides and at the bottom. At the top it is open.
 */
const LIP = { thick: 1.1, side: 1.5, low: 0.9 };
/** So far up the slope the sides of the border reach if something is in the way of all of it. */
const SHORT_LIPS = [8, 4];

/** Characters of a text that the font cannot write, each once. */
export function missingLetters(text: string): string[] {
  const marks = /^[\s\p{Cf}\p{M}]$/u;
  const missing = [...text.normalize('NFC')].filter((c) => !GLYPHS[c] && !marks.test(c));
  return [...new Set(missing)];
}

/** Outlines of the letters of a text, in units of the font size, with the baseline at 0. */
function outlines(text: string): { letters: V2[][][]; width: number } {
  const letters: V2[][][] = [];
  let pen = 0;
  for (const char of text.normalize('NFC')) {
    const glyph = GLYPHS[char];
    if (!glyph) continue;
    const [advance, path] = glyph;
    const polygons: V2[][] = [];
    let open: V2[] = [];
    let last: V2 = [0, 0];
    for (const [, letter, args] of path.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
      const n = args.trim().split(' ').map(Number);
      const at = (i: number): V2 => [(pen + n[i]) / 1000, n[i + 1] / 1000];
      if (letter === 'M') open = [at(0)];
      if (letter === 'L') open.push(at(0));
      if (letter === 'Q' || letter === 'C') {
        const curve = letter === 'Q' ? [last, at(0), at(2)] : [last, at(0), at(2), at(4)];
        for (let i = 1; i <= 6; i++) open.push(bezier(curve, i / 6));
      }
      if (letter === 'Z') {
        if (open.length > 2) polygons.push(open);
        continue;
      }
      last = open[open.length - 1];
    }
    if (polygons.length > 0) letters.push(polygons);
    pen += advance;
  }
  return { letters, width: pen / 1000 };
}

/** Points on the outlines, close enough together to stand for all of it. */
function dotted(letter: V2[][], size: number): V2[] {
  return letter.flatMap((ring) =>
    ring.flatMap(([x, y], i): V2[] => {
      const [u, v] = ring[(i + 1) % ring.length];
      const n = Math.ceil((dist(x, y, u, v) * size) / 0.2) || 1;
      return Array.from({ length: n }, (_, j): V2 => [lerp(x, u, j / n), lerp(y, v, j / n)]);
    }),
  );
}

/** How far every letter has to move, in mm, so that all of them keep apart from the one before. */
function spacing(letters: V2[][][], size: number): number[] {
  const dots = letters.map((l) => dotted(l, size));
  let sum = 0;
  return dots.map((own, i) => {
    let more = 0;
    for (const [px, py] of dots[i - 1] ?? [])
      for (const [qx, qy] of own) {
        const dy = (qy - py) * size;
        if (dy * dy < APART * APART)
          more = Math.max(more, Math.sqrt(APART * APART - dy * dy) - (qx - px) * size);
      }
    sum += more;
    return sum;
  });
}

function bezier(points: V2[], t: number): V2 {
  let p = points;
  while (p.length > 1)
    p = p
      .slice(1)
      .map(([x, y], i): V2 => [p[i][0] + (x - p[i][0]) * t, p[i][1] + (y - p[i][1]) * t]);
  return p[0];
}

export interface Sign {
  /** With hollows for the letters. */
  desk: Manifold;
  letters: Manifold;
  /** The desk without the hollows. */
  block: Manifold;
  inlay: Inlay;
}

/**
 * The sign for a run in parts, without a change of filament: the letters stand on a plate of their own
 * colour, and a frame of the desk's colour with holes for them goes on top. Both slide down the slope
 * of the desk, below a border that keeps them there without glue. Everything is drawn lying on the bed,
 * the frame where it goes.
 */
export interface Inlay {
  back: Manifold;
  frame: Manifold;
  /** Outline of the letters on the slope. */
  ink: CrossSection;
  /** Holes for the letters in the frame. */
  holes: (gap: number) => Manifold;
  /** Where the frame is open and there is no letter, one looks through the back at the desk. */
  wells: (gap: number) => Manifold;
  /** The letters, to be joined with the back. */
  raised: Manifold;
  /** The part with the desk, with a bed for back and frame and the border that holds them. */
  seat: (part: Manifold, gap: number) => Manifold;
  /** Puts something that lies on the bed into its place in the desk. */
  place: (lying: Manifold) => Manifold;
  /** The way back from there to the bed. */
  down: Turned;
}

/** Thickness of the back and of the frame, whole layers of 0.2 mm. */
export const BACK = 0.8;
const FRAME = 1;

export function freeSign({ desk, letters, block, inlay }: Sign): void {
  const { back, frame, raised, ink } = inlay;
  for (const m of [desk, letters, block, back, frame, raised, ink]) m.delete();
}

/** Builds the sign for a run, or nothing if the font has none of the characters. */
export function buildSign(k: ManifoldToplevel, plan: Plan, text: string): Sign | null {
  const { letters: glyphs, width } = outlines(text.trim());
  if (glyphs.length === 0) return null;
  const edge = plan.size.footprint / 2 - 1;
  const rise = FINISH_WALL - TOE;
  const slope = rise * Math.SQRT2;

  const heights = glyphs.flat(2).map(([, y]) => y);
  const [bottom, top] = [Math.min(...heights), Math.max(...heights)];
  // Large enough to read, small enough for the slope and the bed.
  const room = 2 * edge - 2 * MARGIN;
  let size = Math.min(10.2 / CAP, (slope - 2 * RIM) / (top - bottom), room / width);
  let shifts = spacing(glyphs, size);
  for (let i = 0; i < 6; i++) {
    const more = shifts[shifts.length - 1];
    if (width * size + more <= room + 0.1) break;
    size = (room - more) / width;
    shifts = spacing(glyphs, size);
  }
  const scaled = k.CrossSection.nonZero(
    glyphs.flatMap((letter, i) =>
      letter.map((ring) => ring.map(([x, y]): V2 => [x * size + shifts[i], y * size])),
    ),
  );
  const box = scaled.bounds();
  const inkWidth = box.max[0] - box.min[0];
  const deskWidth = Math.max(34, inkWidth + 2 * MARGIN);
  const { finish } = plan;
  const middle = clamp(finish.x, -edge + deskWidth / 2, edge - deskWidth / 2);
  const front = -edge;

  // Capital letters sit in the middle of the slope, unless a tail needs the room.
  const low = Math.min(bottom, 0) * size;
  const high = Math.max(top, CAP) * size;
  const base = clamp((slope - CAP * size) / 2, RIM - low, slope - RIM - high);
  const placed = scaled.translate([-(box.min[0] + box.max[0]) / 2, base]);
  const flat = placed.extrude(RAISED + SUNK);
  const lowered = flat.translate(0, 0, -SUNK);
  const tilted = lowered.rotate([45, 0, 0]);
  const letters = tilted.translate(middle, front, TOE);

  const place = (lying: Manifold): Manifold => {
    const down = lying.translate(0, 0, -BACK - FRAME);
    const turned = down.rotate([45, 0, 0]);
    const out = turned.translate(middle, front, TOE);
    down.delete();
    turned.delete();
    return out;
  };
  /** A board that lies on the bed: half its width, from where to where up the slope, and its height. */
  const slab = (half: number, from: number, to: number, low: number, high: number): Manifold => {
    const cube = k.Manifold.cube([2 * half, to - from, high - low]);
    const out = cube.translate(-half, from, low);
    cube.delete();
    return out;
  };
  const wide = deskWidth / 2 - 2;
  const board = (height: number): Manifold => slab(wide, INSET, slope, 0, height);
  const SURFACE = BACK + FRAME;
  /** The openings of the frame. */
  const openings = (gap: number): CrossSection => {
    // Webs that are too thin to print are left out.
    const grown = placed.offset(gap + WEB / 2, 'Round', 2, 32);
    const narrow = grown.offset(-WEB / 2, 'Round', 2, 32);
    // The inside of an "o" would fall out of the frame, so it is open as well.
    const outer = narrow.toPolygons().filter((ring) => signedArea(ring) > 0);
    for (const m of [grown, narrow]) m.delete();
    return k.CrossSection.nonZero(outer);
  };
  const tall = placed.extrude(FRAME + RAISED + 0.01);
  const board1 = board(FRAME);
  const inlay: Inlay = {
    back: board(BACK),
    frame: board1.translate(0, 0, BACK),
    raised: tall.translate(0, 0, BACK - 0.01),
    ink: placed,
    holes: (gap) => {
      const shape = openings(gap);
      const deep = shape.extrude(FRAME + 2);
      const out = deep.translate(0, 0, BACK - 1);
      for (const m of [shape, deep]) m.delete();
      return out;
    },
    wells: (gap) => {
      const shape = openings(gap);
      const bare = shape.subtract(placed);
      // The gap that runs around every letter stays: the letters need the back to stand on.
      const slim = gap / 2 + 0.06;
      const thin = bare.offset(-slim, 'Round', 2, 32);
      const wide = thin.offset(slim, 'Round', 2, 32);
      const free = wide.intersect(bare);
      const deep = free.extrude(BACK + 2);
      const out = deep.translate(0, 0, -1);
      for (const m of [shape, bare, thin, wide, free, deep]) m.delete();
      return out;
    },
    place,
    down: follow(
      { turn: [0, 0, 0, 1], shift: [-middle, -front, -TOE] },
      { turn: around([1, 0, 0], -PI / 4), shift: [0, 0, BACK + FRAME] },
    ),
    seat: (part, gap) => {
      const bin: Manifold[] = [];
      const keep = (m: Manifold): Manifold => {
        bin.push(m);
        return m;
      };
      /** Puts something into its place, but only up to the height of the desk and behind its front. */
      const onDesk = (lying: Manifold): Manifold => {
        const cut = keep(keep(place(keep(lying))).trimByPlane([0, 0, -1], -FINISH_WALL));
        return keep(cut.trimByPlane([0, 1, 0], front));
      };
      // What is above the desk may be in the way of the two boards.
      const isFree = (reach: number): boolean => {
        const way = keep(place(keep(slab(wide, INSET, slope + reach, 0, SURFACE + RAISED))));
        return keep(way.intersect(bare)).volume() < 0.1;
      };
      const bed = slab(wide + gap, INSET - gap, slope + 4, 0, 9);
      const bare = keep(part.subtract(onDesk(bed)));
      const reach = [slope, ...SHORT_LIPS].find(isFree) ?? INSET + LIP.low;
      const top = SURFACE + gap;
      const border = slab(
        deskWidth / 2,
        -2,
        reach < slope ? reach : slope + 4,
        SURFACE - 0.5,
        top + LIP.thick,
      );
      // Its front is upright, so that what carries the lip at the bottom stays thick enough.
      const below = keep(slab(wide + gap, INSET - gap, slope + 9, 0, top)).trimByPlane(
        [0, Math.SQRT1_2, -Math.SQRT1_2],
        (INSET - SURFACE) * Math.SQRT1_2 - gap,
      );
      const window = slab(wide - LIP.side, INSET - gap + LIP.low, slope + 9, 0, 9);
      const hollow = keep(keep(border).subtract(keep(below)));
      const out = bare.add(onDesk(hollow.subtract(keep(window))));
      for (const m of bin) m.delete();
      return out;
    },
  };
  tall.delete();
  board1.delete();

  const profile = new k.CrossSection([
    [
      [0, 0],
      [rise + 1.6, 0],
      [rise + 1.6, FINISH_WALL],
      [rise, FINISH_WALL],
      [0, TOE],
    ],
  ]);
  const bar = profile.extrude(deskWidth);
  // Extruded along z, then laid down: x to y, y to z.
  const upright = bar.rotate([90, 0, 90]);
  const wedge = upright.translate(middle - deskWidth / 2, front, 0);

  // A bridge to the bowl, cut to the bowl's round.
  const reach = finish.r * 0.62;
  const bridge = k.Manifold.cube([2 * reach, finish.y - front - rise, FINISH_WALL]);
  const bridged = bridge.translate(finish.x - reach, front + rise, 0);
  const bowl = k.Manifold.cylinder(FINISH_WALL + 2, finish.r + 0.6, finish.r + 0.6, 96);
  const hollow = bowl.translate(finish.x, finish.y, -1);
  const joint = bridged.subtract(hollow);
  const block = wedge.add(joint);
  const desk = block.subtract(letters);
  for (const m of [scaled, profile]) m.delete();
  for (const m of [flat, lowered, tilted, bar, upright, wedge]) m.delete();
  for (const m of [bridge, bridged, bowl, hollow, joint]) m.delete();
  return { desk, letters, block, inlay };
}
