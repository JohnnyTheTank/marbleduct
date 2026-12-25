import { createRng, normalizeSeed } from '../core/rng.ts';

export interface Palette {
  /** Page and backdrop. */
  ground: string;
  /** The word behind the run, close to the ground colour. */
  word: string;
  /** Numbers of PLA Basic spools for the run, the first ones for the largest parts. */
  filaments: string;
  /** Glass of the marbles and the ribbon inside them. */
  marbles: [string, string][];
  /** Text and controls. */
  ink: string;
  /** Text on top of the ink colour. */
  paper: string;
}

export const PALETTES: Palette[] = [
  {
    ground: '#2746d8',
    word: '#3a5cf0',
    filaments: '10402 10200 10100 10503 10300 10203 10605 10401',
    marbles: [
      ['#ff5a3c', '#fff1e0'],
      ['#f4f6ff', '#2746d8'],
      ['#19c2a0', '#fff1a8'],
    ],
    ink: '#ffffff',
    paper: '#1c33a3',
  },
  {
    ground: '#ffd12e',
    word: '#ffc000',
    filaments: '10604 10200 10100 10501 10202 10101 10605 10700',
    marbles: [
      ['#ff3f6e', '#ffffff'],
      ['#0fa37c', '#eaffd0'],
      ['#fdfdfd', '#ff3f6e'],
    ],
    ink: '#231a00',
    paper: '#ffd12e',
  },
  {
    ground: '#8fdcc2',
    word: '#7ccfb3',
    filaments: '10300 10601 10402 10100 10202 10700 10200 10101',
    marbles: [
      ['#1b3fa6', '#d8e6ff'],
      ['#ffd23f', '#ff5a36'],
      ['#ffffff', '#1b3fa6'],
    ],
    ink: '#0a2e24',
    paper: '#8fdcc2',
  },
  {
    ground: '#ffa3c7',
    word: '#ff90bb',
    filaments: '10502 10400 10604 10100 10700 10300 10605 10200',
    marbles: [
      ['#ffd84a', '#e8344a'],
      ['#e8344a', '#ffe9ef'],
      ['#ffffff', '#0b8f6c'],
    ],
    ink: '#3a0b1f',
    paper: '#ffa3c7',
  },
  {
    ground: '#ff7426',
    word: '#ff8840',
    filaments: '10100 10700 10402 10605 10601 10201 10101 10202',
    marbles: [
      ['#4423b8', '#d9ccff'],
      ['#ffd84a', '#4423b8'],
      ['#12a08a', '#eafff6'],
    ],
    ink: '#2b0f00',
    paper: '#ff7426',
  },
  {
    ground: '#b7a2ff',
    word: '#aa92ff',
    filaments: '10300 10701 10400 10100 10501 10202 10601 10605',
    marbles: [
      ['#0e7a5f', '#d5ffe9'],
      ['#ffe04d', '#6a3df0'],
      ['#ffffff', '#ff6b1a'],
    ],
    ink: '#1d0f4a',
    paper: '#b7a2ff',
  },
  {
    ground: '#0f7a58',
    word: '#11825e',
    filaments: '10203 10402 10100 10300 10603 10201 10503 10200',
    marbles: [
      ['#ffd84a', '#ff5a36'],
      ['#ffffff', '#0f7a58'],
      ['#3a5cf0', '#dfe6ff'],
    ],
    ink: '#ffffff',
    paper: '#0b5c42',
  },
  {
    ground: '#7cc9ff',
    word: '#68bdfa',
    filaments: '10200 10400 10100 10601 10300 10501 10202 10101',
    marbles: [
      ['#ffe04d', '#f0402b'],
      ['#1d3fae', '#e4edff'],
      ['#ffffff', '#7cc9ff'],
    ],
    ink: '#06263d',
    paper: '#7cc9ff',
  },
  {
    ground: '#d93226',
    word: '#cb291e',
    filaments: '10100 10603 10402 10601 10201 10101 10203 10503',
    marbles: [
      ['#ffd84a', '#ffffff'],
      ['#ffffff', '#e23a2e'],
      ['#1d3fae', '#9fe0ff'],
    ],
    ink: '#ffffff',
    paper: '#a81f15',
  },
];

export function paletteFor(word: string): Palette {
  return createRng(`palette/${normalizeSeed(word)}`).pick(PALETTES);
}

/** A colour in Oklab: how light it is, how red or green, how yellow or blue. */
export function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
}

/** Distance of two colours, roughly as the eye sees it: 0 is the same, 1 black and white. */
export function apart(a: string, b: string): number {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Below this, a part of the run gets lost in front of the page. */
export const LOST = 0.13;

/** The page of a word, or another one if the chosen colours would not stand out from it. */
export function pageFor(word: string, hexes: readonly string[]): Palette {
  const mine = paletteFor(word);
  const clear = ({ ground }: Palette) => Math.min(...hexes.map((hex) => apart(hex, ground)));
  if (clear(mine) >= LOST) return mine;
  return PALETTES.reduce((best, p) => (clear(p) > clear(best) ? p : best), mine);
}
