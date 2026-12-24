/** Pictures of the page: npx tsx scripts/look.ts <prefix> <word> [size] [WxH] [times in ms after start] */
import { openPage, playable } from './browser.ts';

const [prefix, word, size = 'm', dims = '1440x900', times = ''] = process.argv.slice(2);
const [width, height] = dims.split('x').map(Number);
const { page, problems, close } = await openPage({
  hash: `#${new URLSearchParams({ w: word, s: size })}`,
  width,
  height,
  scale: 1,
});
for (const [i, ms] of times.split(',').filter(Boolean).map(Number).entries()) {
  await page.waitForTimeout(ms);
  await page.screenshot({ path: `${prefix}-t${i}.png` });
}
await playable(page);
await page.waitForTimeout(1800);
await page.screenshot({ path: `${prefix}.png` });
console.log(word, await page.locator('#status').textContent(), problems);
await close();
