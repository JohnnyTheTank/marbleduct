/** What people choose about colours and parts, and how it travels in the address. */

import { type Filament, filament, isFilament } from '../core/filaments.ts';
import { LIMITS, MAKING, type Making, MODES } from '../core/make.ts';
import { MAX_COLOURS, type Overrides, SCHEMES, type Scheme, SLOTS } from '../core/paint.ts';
import { SECONDS, SIZE_IDS, type SizeId, secondsWithin, USUAL } from '../core/params.ts';
import type { Palette } from './palettes.ts';

export interface Look {
  /** How many colours are in use. */
  count: number;
  /** Numbers of the spools, all eight of them; null for those that go with the word. */
  spools: readonly string[] | null;
  scheme: Scheme;
  overrides: Overrides;
  making: Making;
}

export const PLAIN: Look = {
  count: USUAL.colours,
  spools: null,
  scheme: 'kind',
  overrides: {},
  making: MAKING,
};

/** Numbers of all eight spools, those included that are not in use. */
export const stockOf = (look: Look, palette: Palette): readonly string[] =>
  look.spools ?? palette.filaments.split(' ');

export const spoolsOf = (look: Look, palette: Palette): Filament[] =>
  stockOf(look, palette).slice(0, look.count).map(filament);

/** Whole numbers only, everything else in an address is somebody's typo. */
const whole = (text: string | null, lo: number, hi: number): number | null => {
  const n = Number(text);
  return text !== null && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

const between = (text: string | null, [lo, hi]: readonly [number, number], otherwise: number) => {
  const n = Number(text);
  return text && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : otherwise;
};

/** Before there were storeys, sizes had other names. The runs of old links are still the same. */
const RENAMED = new Map<string | null, SizeId>([
  ['s', 's'],
  ['m', 's'],
  ['l', 'm'],
  ['xxl', 'l'],
]);

/** The size is z, and t is how long a marble rolls in the largest one. Old links have s. */
export function readSize(hash: URLSearchParams): { size: SizeId; seconds: number } {
  const old = hash.has('z') ? undefined : RENAMED.get(hash.get('s'));
  const size = SIZE_IDS.find((id) => id === hash.get('z')) ?? old ?? USUAL.size;
  const time = hash.get('t');
  return { size, seconds: time ? secondsWithin(Number(time)) : SECONDS.usual };
}

export function writeSize(size: SizeId, seconds: number, hash: URLSearchParams): void {
  hash.set('z', size);
  if (size === 'xxl') hash.set('t', String(seconds));
}

/** How it is printed, in letters of its own: p, a, h, b, k, g, e and x. */
function readMaking(hash: URLSearchParams): Making {
  const heights = (hash.get('h') ?? '').split('-').map(Number);
  const some = heights.length < MAX_COLOURS && heights.every((z) => z > 0 && z < 400);
  return {
    mode: MODES.find((m) => m === hash.get('p')) ?? MAKING.mode,
    ams: hash.get('a') === '1',
    stripes: some ? heights : null,
    bed: Math.round(between(hash.get('b'), LIMITS.bed, MAKING.bed)),
    small: hash.get('k') === '1',
    base: hash.get('g') === '1',
    edge: between(hash.get('e'), LIMITS.edge, MAKING.edge),
    gap: between(hash.get('x'), LIMITS.gap, MAKING.gap),
  };
}

function writeMaking(making: Making, hash: URLSearchParams): void {
  const { mode, ams, stripes, bed, small, base, edge, gap } = making;
  if (mode !== MAKING.mode) hash.set('p', mode);
  if (ams) hash.set('a', '1');
  if (stripes && mode === 'stripes') hash.set('h', stripes.join('-'));
  if (bed !== MAKING.bed) hash.set('b', String(bed));
  if (small) hash.set('k', '1');
  if (base) hash.set('g', '1');
  if (edge !== MAKING.edge) hash.set('e', String(edge));
  if (gap !== MAKING.gap) hash.set('x', String(gap));
}

export function readLook(hash: URLSearchParams): Look {
  const spools = (hash.get('c') ?? '').split('.').filter(isFilament);
  const scheme = SCHEMES.find((s) => s === hash.get('f')) ?? PLAIN.scheme;
  const overrides: Record<number, number> = {};
  for (const pair of (hash.get('o') ?? '').split('.')) {
    const [slot, colour] = pair.split('-');
    const s = whole(slot || null, 0, SLOTS - 1);
    const c = whole(colour || null, 0, MAX_COLOURS - 1);
    if (s !== null && c !== null) overrides[s] = c;
  }
  return {
    count: whole(hash.get('n'), 1, MAX_COLOURS) ?? (spools.length || PLAIN.count),
    // With fewer than eight, the rest repeats: it only shows when the number of colours goes up.
    spools: spools.length ? fill(spools.slice(0, MAX_COLOURS)) : null,
    scheme,
    overrides,
    making: readMaking(hash),
  };
}

const SPARE = '10100 10101 10200 10402 10501 10601 10300 10202'.split(' ');
const fill = (codes: string[]) =>
  [...codes, ...SPARE.filter((c) => !codes.includes(c))].slice(0, MAX_COLOURS);

export function writeLook(look: Look, hash: URLSearchParams): void {
  if (look.spools) hash.set('c', look.spools.slice(0, look.count).join('.'));
  else if (look.count !== PLAIN.count) hash.set('n', String(look.count));
  if (look.scheme !== PLAIN.scheme) hash.set('f', look.scheme);
  const pairs = Object.entries(look.overrides).map(([slot, colour]) => `${slot}-${colour}`);
  if (pairs.length > 0) hash.set('o', pairs.join('.'));
  writeMaking(look.making, hash);
}
