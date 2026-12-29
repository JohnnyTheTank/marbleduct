/** Which part of a run gets which of the chosen colours. */
import { contrast } from './filaments.ts';
import { createRng, normalizeSeed } from './rng.ts';
import type { ZoneKind } from './split.ts';

/** Everything that has a colour has a number: first the zones, and at the end what is not one. */
export const SLOTS = 64;
export const LETTERS = 29;
export const FLIPPER = 30;
export const PLATE = 31;

/** The number of a zone. High runs have more zones than there is room below the letters. */
export const slotOf = (zone: number): number =>
  zone < LETTERS ? zone : zone + PLATE - LETTERS + 1;
/** And back; nothing for what is no zone. */
export const zoneOf = (slot: number): number | null =>
  slot < LETTERS ? slot : slot > PLATE ? slot - (PLATE - LETTERS + 1) : null;

export const MAX_COLOURS = 8;

export const SCHEMES = ['kind', 'section', 'word'] as const;
export type Scheme = (typeof SCHEMES)[number];

/** From this contrast on, letters can be read well. */
const STANDS_OUT = 3;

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
  const rng = createRng(`paint/${normalizeSeed(seed)}`);
  /** Colours beyond the number of kinds go to further parts of the same kind. */
  let spare = present.length;
  zones.forEach((kind, i) => {
    if (scheme === 'kind') {
      const first = zones.indexOf(kind) === i;
      out[i] = !first && spare < n ? spare++ : present.indexOf(kind) % n;
    }
    // Counted from the start, because the marble comes that way.
    if (scheme === 'section') out[i] = (zones.length - 1 - i) % n;
    if (scheme === 'word') {
      const before = i > 0 ? out[i - 1] : -1;
      const pool = hexes.map((_, c) => c).filter((c) => n === 1 || c !== before);
      out[i] = rng.pick(pool);
    }
  });
  const picked = zones.map((_, i) => clampTo(overrides[slotOf(i)], n) ?? out[i]);
  out.fill(0);
  picked.forEach((colour, i) => {
    out[slotOf(i)] = colour;
  });
  const used = new Set(picked);
  /** The colour that stands out most, if possible one that would otherwise be left on the shelf. */
  const against = (slot: number) => {
    const behind = hexes[out[slot]];
    const all = hexes.map((hex, colour) => ({ colour, far: contrast(hex, behind) }));
    const fresh = all.filter((c) => !used.has(c.colour) && c.far > STANDS_OUT);
    const [best] = (fresh.length > 0 ? fresh : all).sort((a, b) => b.far - a.far);
    used.add(best.colour);
    return best.far > 1 ? best.colour : out[slot];
  };
  const fork = zones.indexOf('switch');
  out[LETTERS] = clampTo(overrides[LETTERS], n) ?? against(0);
  out[FLIPPER] = clampTo(overrides[FLIPPER], n) ?? against(slotOf(Math.max(0, fork)));
  // Floors and pillars are all around the track of several storeys.
  const storeys = zones.filter((kind) => kind === 'finish').length > 1;
  const inside = storeys ? Math.max(0, zones.indexOf('track')) : 0;
  out[PLATE] = clampTo(overrides[PLATE], n) ?? against(slotOf(inside));
  return out;
}

const clampTo = (colour: number | undefined, n: number): number | undefined =>
  colour === undefined || colour >= n ? undefined : colour;
