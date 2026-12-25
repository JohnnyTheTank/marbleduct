/** Which part of a run gets which of the chosen colours. */
import { contrast } from './filaments.ts';
import { createRng } from './rng.ts';
import type { ZoneKind } from './split.ts';

/** Everything that has a colour has a number: first the zones, and at the end what is not one. */
export const SLOTS = 32;
export const LETTERS = 29;
export const FLIPPER = 30;
export const PLATE = 31;

export const MAX_COLOURS = 8;

export const SCHEMES = ['kind', 'section', 'word'] as const;
export type Scheme = (typeof SCHEMES)[number];

/** Colours by hand: the slot and the number of the colour, counted from 0. */
export type Overrides = Readonly<Record<number, number>>;

const KINDS: ZoneKind[] = ['track', 'helix', 'funnel', 'switch', 'finish'];

/**
 * The number of the colour for every slot. `zones` are in the order of assembly, `hexes` the chosen
 * colours; the sign and the flipper take the one that stands out most from what is behind them.
 */
export function paint(
  zones: readonly ZoneKind[],
  hexes: readonly string[],
  scheme: Scheme,
  seed: string,
  overrides: Overrides = {},
): number[] {
  const n = hexes.length;
  const out = new Array<number>(SLOTS).fill(0);
  const present = KINDS.filter((kind) => zones.includes(kind));
  const rng = createRng(`paint/${seed}`);
  zones.forEach((kind, i) => {
    if (scheme === 'kind') out[i] = present.indexOf(kind) % n;
    // Counted from the start, because the marble comes that way.
    if (scheme === 'section') out[i] = (zones.length - 1 - i) % n;
    if (scheme === 'word') {
      const before = i > 0 ? out[i - 1] : -1;
      const pool = hexes.map((_, c) => c).filter((c) => n === 1 || c !== before);
      out[i] = rng.pick(pool);
    }
  });
  zones.forEach((_, i) => {
    out[i] = clampTo(overrides[i], n) ?? out[i];
  });
  const against = (slot: number) =>
    hexes.reduce(
      (best, hex, c) =>
        contrast(hex, hexes[out[slot]]) > contrast(hexes[best], hexes[out[slot]]) ? c : best,
      out[slot],
    );
  const fork = zones.indexOf('switch');
  out[LETTERS] = clampTo(overrides[LETTERS], n) ?? against(0);
  out[FLIPPER] = clampTo(overrides[FLIPPER], n) ?? against(Math.max(0, fork));
  out[PLATE] = clampTo(overrides[PLATE], n) ?? against(0);
  return out;
}

const clampTo = (colour: number | undefined, n: number): number | undefined =>
  colour === undefined || colour >= n ? undefined : colour;
