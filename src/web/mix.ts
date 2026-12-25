/** Colours by chance that still look as if somebody had chosen them. */
import { FILAMENTS } from '../core/filaments.ts';
import { MAX_COLOURS } from '../core/paint.ts';
import { apart, LOST, lab, PALETTES } from './palettes.ts';

interface Spool {
  code: string;
  hex: string;
  /** Direction on the colour wheel, in degrees. */
  hue: number;
  /** Greys, browns and the like: one of them calms a mix down, several make it dull. */
  quiet: boolean;
  /** What a mix loses with it. White and its neighbours go with everything. */
  dull: number;
}

const SPOOLS: readonly Spool[] = FILAMENTS.map(({ code, hex }) => {
  const [light, a, b] = lab(hex);
  const quiet = Math.hypot(a, b) < 0.08;
  return {
    code,
    hex,
    hue: (Math.atan2(b, a) * 180) / Math.PI,
    quiet,
    dull: quiet && light < 0.9 ? 0.55 : 0,
  };
});

/** Steps around the colour wheel that go well together. */
const CHORDS = [
  [0, 180],
  [0, 120, 240],
  [0, 150, 210],
  [0, 35, 70],
  [0, 30, 180, 210],
  [0, 90, 180, 270],
];

/** From this distance on, two colours are different enough. */
const DISTINCT = 0.24;
const TRIES = 80;
/** After so many, even the old colours will do. */
const PATIENCE = 1000;

const turn = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** How far colours miss the chord that fits them best, 0 for not at all, 1 for a lot. */
function discord(spools: readonly Spool[]): number {
  const hues = spools.filter((s) => !s.quiet).map((s) => s.hue);
  if (hues.length < 2) return 0;
  const misses = CHORDS.flatMap((chord) =>
    hues.map((root) => {
      const off = hues.map((hue) => Math.min(...chord.map((step) => turn(hue, root + step))));
      return off.reduce((sum, x) => sum + x, 0) / hues.length;
    }),
  );
  return Math.min(1, Math.min(...misses) / 30);
}

/** Distance of a colour to the nearest of some others. */
const nearest = (hex: string, others: readonly Spool[]) =>
  Math.min(1, ...others.map((o) => apart(hex, o.hex)));

/**
 * Numbers for all eight spools; the first `count` of them belong together, the others wait until
 * somebody wants more colours. It never gives the colours of `before` again.
 */
export function mix(count: number, before: readonly string[], random = Math.random): string[] {
  const draw = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)];
  const same = (spools: readonly Spool[]) => {
    const old = before.slice(0, count);
    return spools.every((s) => old.includes(s.code));
  };
  // One quiet colour among few, up to two among eight.
  const calm = count === 1 ? 0 : Math.ceil(count / 5);
  let best: Spool[] = [];
  let top = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < TRIES || best.length === 0; i++) {
    const spools: Spool[] = [];
    while (spools.length < count) {
      const room = spools.filter((s) => s.quiet).length < calm;
      // The largest parts get the first colour, and that should be a lively one.
      const pool = SPOOLS.filter(
        (s) => !spools.includes(s) && (!s.quiet || (room && spools.length > 0)),
      );
      spools.push(draw(pool));
    }
    if (same(spools) && i < PATIENCE) continue;
    const gap = Math.min(
      ...spools.map((s) =>
        nearest(
          s.hex,
          spools.filter((o) => o !== s),
        ),
      ),
    );
    const clear = Math.max(...PALETTES.map((p) => nearest(p.ground, spools)));
    const score =
      1.6 * Math.min(1, gap / DISTINCT) -
      discord(spools) +
      Math.min(1, clear / LOST) -
      spools.reduce((sum, s) => sum + s.dull, 0) +
      0.5 * random();
    if (score > top) [top, best] = [score, spools];
  }
  const all = [...best];
  while (all.length < MAX_COLOURS) {
    const rest = SPOOLS.filter((s) => !all.includes(s) && !s.quiet);
    all.push(rest.reduce((a, b) => (nearest(b.hex, all) > nearest(a.hex, all) ? b : a)));
  }
  return all.map((s) => s.code);
}

const KEY = 'surprise';
let surprising = true;
try {
  surprising = localStorage.getItem(KEY) !== 'off';
} catch {
  // Storage can be blocked, or missing in a test.
}

/** Whether every new run gets new colours, remembered for the next visit. */
export const surprises = {
  get colours(): boolean {
    return surprising;
  },
  set colours(on: boolean) {
    surprising = on;
    try {
      localStorage.setItem(KEY, on ? 'on' : 'off');
    } catch {
      // Not remembered, nothing lost.
    }
  },
};
