/** Pictures of the ride, the rain and a close-up: npx tsx scripts/scenes.ts <prefix> <word> [size] */
import { openPage, playable } from './browser.ts';

const [prefix, word, size = 'm'] = process.argv.slice(2);
const { page, problems, close } = await openPage({
  hash: `#${new URLSearchParams({ w: word, s: size })}`,
  scale: 1,
});
await playable(page);
await page.click('#rain');
await page.waitForTimeout(3500);
await page.screenshot({ path: `${prefix}-rain.png` });
await page.evaluate(() => (window as any).marbleduct.stage.setView(-2.2, 0.75, 2.6));
await page.waitForTimeout(150);
await page.screenshot({ path: `${prefix}-close.png` });
await page.waitForTimeout(6000);
await page.click('#ride');
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(i === 0 ? 900 : 250);
  await page.screenshot({ path: `${prefix}-ride${i}.png` });
}
console.log(problems);
await close();
