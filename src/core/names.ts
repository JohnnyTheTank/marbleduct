import { createRng, normalizeSeed } from './rng.ts';

/**
 * Name of the file for a word, without the ending. Different runs get different names: where a word
 * loses more than its spaces on the way, a few digits tell it apart from its neighbours.
 */
export function fileName(word: string, size: string, marble = 16): string {
  const seed = normalizeSeed(word);
  const slug = seed.replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-|-$/g, '');
  const digits = createRng(seed).int(0, 0xffff).toString(16).padStart(4, '0');
  const parts = ['marbleduct', slug || 'run'];
  if (slug.replaceAll('-', ' ') !== seed) parts.push(digits);
  parts.push(size);
  if (marble !== 16) parts.push(`${marble}mm`);
  return parts.join('-');
}
