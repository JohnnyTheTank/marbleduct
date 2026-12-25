/** What people choose about colours and parts, and how it travels in the address. */
import { type Filament, filament, isFilament } from '../core/filaments.ts';
import { MAX_COLOURS, type Overrides, SCHEMES, type Scheme, SLOTS } from '../core/paint.ts';
import type { Palette } from './palettes.ts';

export interface Look {
  /** How many colours are in use. */
  count: number;
  /** Numbers of the spools, all eight of them; null for those that go with the word. */
  spools: readonly string[] | null;
  scheme: Scheme;
  overrides: Overrides;
}

export const PLAIN: Look = { count: 3, spools: null, scheme: 'kind', overrides: {} };

export function spoolsOf(look: Look, palette: Palette): Filament[] {
  const codes = look.spools ?? palette.filaments.split(' ');
  return codes.slice(0, look.count).map(filament);
}

/** Whole numbers only, everything else in an address is somebody's typo. */
const whole = (text: string | null, lo: number, hi: number): number | null => {
  const n = Number(text);
  return text !== null && Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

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
}
