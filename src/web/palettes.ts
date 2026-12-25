import { createRng, normalizeSeed } from '../core/rng.ts';

export interface Palette {
  /** Page and backdrop. */
  ground: string;
  /** The word behind the run, close to the ground colour. */
  word: string;
  run: string;
  /** The letters on the desk. */
  sign: string;
  /** Glass of the marbles and the ribbon inside them. */
  marbles: [string, string][];
  /** Text and controls. */
  ink: string;
  /** Text on top of the ink colour. */
  paper: string;
}

/** Pairs of filament colours that people really put next to each other on a shelf. */
export const PALETTES: Palette[] = [
  {
    ground: '#2746d8',
    word: '#3a5cf0',
    run: '#ffc31f',
    sign: '#d5281a',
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
    run: '#2160e8',
    sign: '#ffd12e',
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
    run: '#ff5a36',
    sign: '#fff4d6',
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
    run: '#0b8f6c',
    sign: '#ffd84a',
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
    run: '#f3ecff',
    sign: '#4423b8',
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
    run: '#ff6b1a',
    sign: '#2a1470',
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
    word: '#148a65',
    run: '#ffb1d0',
    sign: '#0b5c42',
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
    run: '#f0402b',
    sign: '#ffe04d',
    marbles: [
      ['#ffe04d', '#f0402b'],
      ['#1d3fae', '#e4edff'],
      ['#ffffff', '#7cc9ff'],
    ],
    ink: '#06263d',
    paper: '#7cc9ff',
  },
  {
    ground: '#e23a2e',
    word: '#ee4c3f',
    run: '#9fe0ff',
    sign: '#c3231a',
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
