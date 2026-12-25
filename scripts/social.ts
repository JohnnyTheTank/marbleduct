/** The picture that shows up when someone shares the link: npx tsx scripts/social.ts <out.png> [word] [size] */
import { openPage, playable } from './browser.ts';

const [out, word = 'marbleduct', size = 'l'] = process.argv.slice(2);
const { page, problems, close } = await openPage({
  hash: `#${new URLSearchParams({ w: word, s: size })}`,
  width: 1280,
  height: 640,
  scale: 1,
});
await playable(page);
await page.addStyleTag({
  content: `
    header, main, #views { display: none !important }
    body::after {
      position: fixed; left: 48px; bottom: 40px; width: 330px;
      color: var(--ink); content: 'Type a word. Print a marble run.';
      font: 700 34px/1.12 'Schibsted Grotesk Variable', sans-serif;
    }`,
});
await page.evaluate(() => window.dispatchEvent(new Event('resize')));
// The page notices by itself that its controls are gone, and only then the margins can be set.
await page.waitForTimeout(500);
await page.evaluate(() => {
  const { stage, drop } = (window as any).marbleduct;
  stage.resize(innerWidth, innerHeight, { top: 14, right: 0, bottom: 14, left: 240 });
  drop(16, 0.3);
});
await page.waitForTimeout(5200);
await page.screenshot({ path: out });
console.log(out, problems);
await close();
