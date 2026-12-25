import { describe, expect, it } from 'vitest';
import { contrast, filament } from '../src/core/filaments.ts';
import { MAX_COLOURS } from '../src/core/paint.ts';
import { USUAL } from '../src/core/params.ts';
import { STRINGS } from '../src/web/i18n.ts';
import { apart, PALETTES } from '../src/web/palettes.ts';

describe('palettes', () => {
  it.each(PALETTES.map((p) => [p.ground, p] as const))('%s is readable', (_, p) => {
    expect(contrast(p.ink, p.ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.ink, p.word)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.paper, p.ink)).toBeGreaterThanOrEqual(4.5);
    const spools = p.filaments.split(' ').map(filament);
    expect(new Set(spools).size).toBe(MAX_COLOURS);
    // The first ones cover the largest parts.
    for (const { hex, en } of spools.slice(0, USUAL.colours))
      expect(apart(hex, p.ground), en).toBeGreaterThan(0.13);
    expect(
      Math.max(...spools.slice(1, 3).map((s) => contrast(s.hex, spools[0].hex))),
    ).toBeGreaterThan(1.5);
  });
});

describe('translations', () => {
  it('fill in the same values', () => {
    const holes = (text: string | string[]) =>
      [...String(text).matchAll(/\{\w+\}/g)].map(String).sort();
    for (const key of Object.keys(STRINGS.en) as (keyof typeof STRINGS.en)[])
      expect(holes(STRINGS.de[key]), key).toEqual(holes(STRINGS.en[key]));
    expect(STRINGS.de.aboutText).toHaveLength(STRINGS.en.aboutText.length);
    for (const { aboutHeads, aboutText } of Object.values(STRINGS))
      expect(aboutHeads).toHaveLength(aboutText.length);
  });
});
