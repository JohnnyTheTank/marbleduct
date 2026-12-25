import { describe, expect, it } from 'vitest';
import { STRINGS } from '../src/web/i18n.ts';
import { PALETTES } from '../src/web/palettes.ts';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('palettes', () => {
  it.each(PALETTES.map((p) => [p.ground, p] as const))('%s is readable', (_, p) => {
    expect(contrast(p.ink, p.ground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.ink, p.word)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.paper, p.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.sign, p.run)).toBeGreaterThanOrEqual(3);
  });
});

describe('translations', () => {
  it('fill in the same values', () => {
    const holes = (text: string | string[]) =>
      [...String(text).matchAll(/\{\w+\}/g)].map(String).sort();
    for (const key of Object.keys(STRINGS.en) as (keyof typeof STRINGS.en)[])
      expect(holes(STRINGS.de[key]), key).toEqual(holes(STRINGS.en[key]));
    expect(STRINGS.de.aboutText).toHaveLength(STRINGS.en.aboutText.length);
  });
});
