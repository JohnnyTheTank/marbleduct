/** Close-ups of the switch at work: npx tsx scripts/switch-look.ts <prefix> <word> [size] */
import { openPage, playable } from './browser.ts';

const [prefix, word, size = 'm'] = process.argv.slice(2);
const { page, problems, close } = await openPage({
  hash: `#${new URLSearchParams({ w: word, s: size })}`,
  width: 1000,
  height: 800,
  scale: 1,
});
await playable(page);
const kinds = await page.evaluate(() => {
  const { stage } = (window as any).marbleduct;
  const [fork] = stage.summary.forks;
  if (!fork) return null;
  stage.controls.minDistance = 10;
  stage.controls.target.set(fork.x, fork.y, fork.z);
  stage.lift = stage.middleX = stage.middleY = 0;
  stage.controls.autoRotate = false;
  stage.touched = Number.POSITIVE_INFINITY;
  const a = fork.h + 2.4;
  const d = 210;
  stage.camera.position.set(
    fork.x + Math.cos(a) * d * 0.5,
    fork.y + Math.sin(a) * d * 0.5,
    fork.z + d * 0.85,
  );
  return stage.summary.pieces;
});
console.log(kinds?.join(' ') ?? 'no switch in this run');
await page.click('#rain');
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(i ? 260 : 2600);
  await page.screenshot({
    path: `${prefix}-${i}.png`,
    clip: { x: 200, y: 100, width: 600, height: 560 },
  });
}
console.log(problems);
await close();
