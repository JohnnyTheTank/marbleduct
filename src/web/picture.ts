/** The run as a poster to share or to hang up, drawn like the page. */
import { fileName } from '../core/names.ts';
import { sizeName } from '../core/params.ts';
import type { Palette } from './palettes.ts';
import type { Poster } from './poster.ts';
import type { RunSummary } from './protocol.ts';
import type { Stage } from './stage.ts';

const WIDTH = 1600;
const HEIGHT = 2000;
const MARGIN = 64;
const FAMILY = 'Anybody Variable';

export interface Picture {
  name: string;
  data: Blob;
}

export async function drawPicture(
  stage: Stage,
  poster: Poster,
  { word, size, seconds, marble }: RunSummary,
  palette: Palette,
): Promise<Picture> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  // The marbles go on rolling while the letters load, so the run is drawn first.
  const run = stage.still(WIDTH, HEIGHT, 0.86);
  const { top, bottom } = extent(run);

  context.fillStyle = palette.ground;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  const { lines, size: height, stretch } = poster.fit(word, WIDTH - MARGIN, HEIGHT * 0.5);
  const giant = await loadStretched('Marbleduct-giant', stretch);
  context.fillStyle = palette.word;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.font = `900 ${height}px "${giant}"`;
  const step = height * 0.82;
  const ink = context.measureText(lines.join(''));
  const block = step * (lines.length - 1) + ink.actualBoundingBoxAscent;
  // The word stands at the top and the run in front of its lower edge, both centred as one.
  const floor = HEIGHT - 2.4 * MARGIN;
  const overlap = Math.max(0.3 * step, block + bottom - top - (floor - MARGIN));
  const start = Math.max(MARGIN, (MARGIN + floor - (block + bottom - top - overlap)) / 2);
  lines.forEach((line, i) => {
    context.fillText(line, WIDTH / 2, start + ink.actualBoundingBoxAscent + i * step);
  });

  context.drawImage(run, 0, Math.round(start + block - overlap - top));

  const mark = await loadStretched('Marbleduct-mark', 140);
  context.fillStyle = palette.ink;
  context.textAlign = 'left';
  context.font = `800 44px "${mark}"`;
  context.fillText('Marbleduct', MARGIN, HEIGHT - MARGIN);

  const data = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!data) throw new Error('The browser could not write the picture.');
  return { name: `${fileName(word, sizeName(size, seconds), marble)}.png`, data };
}

/** The rows of a picture that are not empty, shadows left out. */
function extent(canvas: HTMLCanvasElement): { top: number; bottom: number } {
  const small = document.createElement('canvas');
  small.width = 80;
  small.height = 200;
  const context = small.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  context.drawImage(canvas, 0, 0, small.width, small.height);
  const { data } = context.getImageData(0, 0, small.width, small.height);
  let top = small.height;
  let bottom = 0;
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] as number) < 200) continue;
    const row = Math.floor(i / 4 / small.width);
    top = Math.min(top, row);
    bottom = Math.max(bottom, row + 1);
  }
  const scale = canvas.height / small.height;
  return top < bottom ? { top: top * scale, bottom: bottom * scale } : { top: 0, bottom: 0 };
}

const families = new Map<string, Promise<PromiseSettledResult<FontFace>[]>>();

/**
 * A canvas cannot reach the width axis of a typeface. A copy of the typeface that only knows a
 * single width can be told apart by its name instead.
 */
async function loadStretched(name: string, stretch: number): Promise<string> {
  const width = Math.round(stretch);
  // Hyphens, because Firefox refuses names in which a number stands as a word of its own.
  const family = `${name}-${width}`;
  if (!families.has(family)) {
    const faces = descriptors().map(
      ([source, weight, unicodeRange]) =>
        new FontFace(family, source, { weight, stretch: `${width}%`, unicodeRange }),
    );
    for (const face of faces) document.fonts.add(face);
    // Without a network a part of the alphabet may be missing, the rest is still worth drawing.
    families.set(family, Promise.allSettled(faces.map((face) => face.load())));
  }
  const loaded = await families.get(family);
  if (!loaded?.some(({ status }) => status === 'fulfilled')) {
    families.delete(family);
    throw new Error('The typeface did not load.');
  }
  return family;
}

/** Style sheets from elsewhere, say of a browser extension, keep their rules to themselves. */
function rulesOf(sheet: CSSStyleSheet): Iterable<CSSRule> {
  try {
    return sheet.cssRules;
  } catch {
    return [];
  }
}

/** Source, weights and letters of every file of the typeface, read from the style sheets. */
function descriptors(): [string, string, string][] {
  const out: [string, string, string][] = [];
  for (const sheet of document.styleSheets) {
    for (const rule of rulesOf(sheet)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const read = (key: string) => rule.style.getPropertyValue(key);
      if (!read('font-family').includes(FAMILY)) continue;
      const base = sheet.href ?? document.baseURI;
      const source = read('src').replace(
        /url\("?([^")]+)"?\)/g,
        (_, url) => `url("${new URL(url, base).href}")`,
      );
      out.push([source, read('font-weight'), read('unicode-range')]);
    }
  }
  return out;
}
