/** The desk in front of the finish bowl that carries the word. */
import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import { clamp } from './dmath.ts';
import font from './font.json' with { type: 'json' };
import { FINISH_WALL } from './planner.ts';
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

/** Characters of a text that the font cannot write, each once. */
export function missingLetters(text: string): string[] {
  const marks = /^[\s\p{Cf}\p{M}]$/u;
  const missing = [...text.normalize('NFC')].filter((c) => !GLYPHS[c] && !marks.test(c));
  return [...new Set(missing)];
}

/** Outlines of a text, in units of the font size, with the baseline at 0. */
export function outlines(text: string): { polygons: V2[][]; width: number } {
  const polygons: V2[][] = [];
  let pen = 0;
  for (const char of text.normalize('NFC')) {
    const glyph = GLYPHS[char];
    if (!glyph) continue;
    const [advance, path] = glyph;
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
    pen += advance;
  }
  return { polygons, width: pen / 1000 };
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
}

/** Builds the sign for a run, or nothing if the font has none of the characters. */
export function buildSign(k: ManifoldToplevel, plan: Plan, text: string): Sign | null {
  const { polygons, width } = outlines(text.trim());
  if (polygons.length === 0) return null;
  const edge = plan.size.footprint / 2 - 1;
  const rise = FINISH_WALL - TOE;
  const slope = rise * Math.SQRT2;

  const section = k.CrossSection.nonZero(polygons);
  const box = section.bounds();
  // Large enough to read, small enough for the slope and the bed.
  const size = Math.min(
    10.2 / CAP,
    (slope - 3) / (box.max[1] - box.min[1]),
    (2 * edge - 2 * MARGIN) / width,
  );
  const inkWidth = (box.max[0] - box.min[0]) * size;
  const deskWidth = Math.max(34, inkWidth + 2 * MARGIN);
  const { finish } = plan;
  const middle = clamp(finish.x, -edge + deskWidth / 2, edge - deskWidth / 2);
  const front = -edge;

  // Capital letters sit in the middle of the slope, unless a tail needs the room.
  const low = Math.min(box.min[1], 0) * size;
  const high = Math.max(box.max[1], CAP) * size;
  const base = clamp((slope - CAP * size) / 2, 1.4 - low, slope - 1.4 - high);
  const scaled = section.scale(size);
  const placed = scaled.translate([-((box.min[0] + box.max[0]) / 2) * size, base]);
  const flat = placed.extrude(RAISED + SUNK);
  const lowered = flat.translate(0, 0, -SUNK);
  const tilted = lowered.rotate([45, 0, 0]);
  const letters = tilted.translate(middle, front, TOE);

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
  for (const m of [section, scaled, placed, profile]) m.delete();
  for (const m of [flat, lowered, tilted, bar, upright, wedge]) m.delete();
  for (const m of [bridge, bridged, bowl, hollow, joint]) m.delete();
  return { desk, letters, block };
}
