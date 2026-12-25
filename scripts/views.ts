/**
 * A run taken apart, on the print beds and halfway through its assembly, side by side:
 * npx tsx scripts/views.ts <out.webp> <word> [size]
 * Needs magick. Env: HEIGHT
 */
import { execFileSync } from 'node:child_process';
import { openPage, playable } from './browser.ts';

const [out, word, size = 'm'] = process.argv.slice(2);
const height = Number(process.env.HEIGHT ?? 480);
const { page, problems, close } = await openPage({
  hash: `#${new URLSearchParams({ w: word, s: size })}`,
  width: 1200,
  height,
  scale: 2,
});
await playable(page);
// Nothing else is on the page, so the run gets all of it.
await page.addStyleTag({ content: 'header, main, #views, #word { display: none !important }' });

/** Every view with the share of the width it needs. */
const views: [string, number][] = [
  ['apart', 420],
  ['beds', 1080],
  ['build', 420],
];
const files: string[] = [];
for (const [view, width] of views) {
  await page.setViewportSize({ width, height });
  await page.evaluate((view) => {
    document.querySelector<HTMLElement>(`#views input[value=${view}]`)?.click();
  }, view);
  if (view === 'build') {
    for (let i = 0; i < Number(process.env.STEP ?? 2); i++) {
      await page.waitForTimeout(1200);
      await page.evaluate(() => document.querySelector<HTMLElement>('.walk .after')?.click());
    }
  }
  await page.waitForTimeout(2600);
  files.push(`out/view-${view}.png`);
  await page.screenshot({ path: files[files.length - 1] });
}
await close();
execFileSync('magick', [...files, '+append', '-resize', '1920x', '-quality', '86', out]);
console.log(out, problems);
