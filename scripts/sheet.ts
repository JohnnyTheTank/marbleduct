/**
 * A sheet of posters, one per word: npx tsx scripts/sheet.ts <out.webp> <columns> <word:size> ...
 * Needs magick. Env: TILE=WxH
 */
import { execFileSync } from 'node:child_process';
import { openPage, playable } from './browser.ts';

const [out, columns, ...list] = process.argv.slice(2);
const [width, height] = (process.env.TILE ?? '640x480').split('x').map(Number);
const words = list.map((entry) => entry.split(':'));
const files = words.map((_, i) => `out/sheet-${i}.png`);

async function picture(i: number): Promise<void> {
  const [word, size = 'm'] = words[i];
  const { page, problems, close } = await openPage({
    hash: `#${new URLSearchParams({ w: word, s: size })}`,
    width,
    height,
    scale: 2,
  });
  await playable(page);
  await page.addStyleTag({ content: 'header, main, #views { display: none !important }' });
  await page.evaluate(() => {
    (window as any).marbleduct.stage.controls.autoRotate = false;
    // Lays the word out anew, now that nothing else is on the page.
    window.dispatchEvent(new Event('resize'));
  });
  // The page notices by itself that its controls are gone, and only then the margins can be set.
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const { stage } = (window as any).marbleduct;
    stage.resize(innerWidth, innerHeight, { top: 26, right: 0, bottom: 26, left: 0 });
  });
  await page.evaluate(() => (window as any).marbleduct.drop(4, 0.4));
  await page.waitForTimeout(2600);
  await page.screenshot({ path: files[i] });
  if (problems.length) console.log(word, problems);
  await close();
}
// Two browsers at a time: more would fight over the GPU.
const queue = words.map((_, i) => i);
await Promise.all(
  [0, 1].map(async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift()) await picture(i);
  }),
);
const rows = Array.from({ length: Math.ceil(files.length / Number(columns)) }, (_, r) =>
  files.slice(r * Number(columns), (r + 1) * Number(columns)),
);
execFileSync('magick', [
  ...rows.flatMap((row) => ['(', ...row, '+append', ')']),
  ...['-append', '-resize', '1920x', '-quality', '86', out],
]);
