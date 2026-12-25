/**
 * Posters side by side, saved with the button of the page: npx tsx scripts/posters.ts <out.webp> <word:size> ...
 * Needs magick.
 */
import { execFileSync } from 'node:child_process';
import { openPage, playable } from './browser.ts';

const [out, ...list] = process.argv.slice(2);
const files: string[] = [];
for (const [i, entry] of list.entries()) {
  const [word, size = 'm'] = entry.split(':');
  const { page, close } = await openPage({ hash: `#${new URLSearchParams({ w: word, s: size })}` });
  await playable(page);
  await page.evaluate(() => (window as any).marbleduct.drop(6, 0.45));
  await page.waitForTimeout(3300);
  const [poster] = await Promise.all([page.waitForEvent('download'), page.click('#picture')]);
  files.push(`out/poster-${i}.png`);
  await poster.saveAs(files[i]);
  await close();
}
execFileSync('magick', [
  ...files.flatMap((file) => ['(', file, '-resize', '480x', ')']),
  ...['+append', '-quality', '86', out],
]);
