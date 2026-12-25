/** Writes the outlines of the sign's letters to src/core/font.json: npx tsx scripts/make-font.ts */
import { writeFileSync } from 'node:fs';
import * as fontkit from 'fontkit';

const dir = new URL('../node_modules/@fontsource-variable/anybody/files/', import.meta.url)
  .pathname;
const glyphs: Record<string, [number, string]> = {};
let cap = 0;
for (const subset of ['latin', 'latin-ext', 'vietnamese']) {
  const font: any = (fontkit as any)
    .openSync(`${dir}anybody-${subset}-standard-normal.woff2`)
    .getVariation({ wght: 820, wdth: 100 });
  cap = font.capHeight / font.unitsPerEm;
  for (const code of font.characterSet as number[]) {
    const char = String.fromCodePoint(code);
    if (char in glyphs || /\p{C}/u.test(char)) continue;
    const glyph = font.glyphForCodePoint(code);
    const n = (x: number) => Math.round((x / font.unitsPerEm) * 1000);
    const path = glyph.path.commands
      .map(({ command, args }: { command: string; args: number[] }) => {
        const letter = {
          moveTo: 'M',
          lineTo: 'L',
          quadraticCurveTo: 'Q',
          bezierCurveTo: 'C',
          closePath: 'Z',
        }[command];
        return letter + args.map(n).join(' ');
      })
      .join('');
    if (!path && !/\s/.test(char)) continue;
    glyphs[char] = [n(glyph.advanceWidth), path];
  }
}
const sorted = Object.fromEntries(Object.entries(glyphs).sort(([a], [b]) => (a < b ? -1 : 1)));
writeFileSync(
  new URL('../src/core/font.json', import.meta.url),
  `${JSON.stringify({ source: 'Anybody by Tyler Finck, SIL Open Font License 1.1', cap: Math.round(cap * 1000), glyphs: sorted })}\n`,
);
console.log(Object.keys(glyphs).length, 'glyphs, cap height', cap);
