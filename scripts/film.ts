/**
 * Films the page for the README: npx tsx scripts/film.ts <hero|ride|switch> <out.webp> [word] [size]
 * The browser runs in real time and hands over every picture it draws, with its time stamp.
 * Needs img2webp. Env: FPS, DIMS=WxH, SCALE, QUALITY, EFFORT
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { Page } from 'playwright-core';
import { mix } from '../src/web/mix.ts';
import { openPage, playable } from './browser.ts';

const [scene, out, word = 'marbleduct', size = 'l'] = process.argv.slice(2);
const FPS = Number(process.env.FPS ?? 25);
const [width, height] = (process.env.DIMS ?? '1280x720').split('x').map(Number);
const film = `out/film-${scene}`;
rmSync(film, { recursive: true, force: true });
mkdirSync(film, { recursive: true });

/** Chance, but the same one in every film. */
const dice = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647;
  return seed / 2147483647;
};
const colours = (seed: number) => mix(3, [], dice(seed)).slice(0, 3).join('.');
/** Seeds for the colours in the hero: the first run, the typed one, and two throws of the die. */
const LOOP = 18;
const TYPED = 9;
const THROWN = [29, 17];

const first = scene === 'hero' ? 'aqueduct' : word;
const { page, problems, close } = await openPage({
  hash: `#${new URLSearchParams({ w: first, s: size, ...(scene === 'hero' && { c: colours(LOOP) }) })}`,
  width,
  height,
  scale: Number(process.env.SCALE ?? 1),
  published: true,
});
await playable(page);

const shots: { file: string; at: number }[] = [];
const cdp = await page.context().newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  const file = `${String(shots.length).padStart(5, '0')}.jpg`;
  writeFileSync(`${film}/${file}`, Buffer.from(data, 'base64'));
  shots.push({ file, at: metadata.timestamp ?? 0 });
  // The last pictures arrive when the page is already closed.
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
const record = () => cdp.send('Page.startScreencast', { format: 'jpeg', quality: 96 });

/** Seconds to leave out at the end. */
let trim = 0;
/** Stretches of the film that are cut out, in seconds since 1970. */
const cuts: [number, number][] = [];

/** Waits for a run and cuts out the time after it has grown, in which it is only being tested. */
async function grow(page: Page, word: string): Promise<void> {
  await page.waitForFunction((word) => {
    const { stage } = (window as any).marbleduct;
    return stage.summary?.word === word && stage.grown > 0;
  }, word);
  await page.waitForFunction(() => (window as any).marbleduct.stage.together);
  await page.waitForTimeout(150);
  const from = Date.now() / 1000;
  await playable(page);
  const to = Date.now() / 1000 - 0.1;
  if (to > from) cuts.push([from, to]);
}

/** Decides what chance brings next on the page: these numbers first, then the ones of a seed. */
const load = (page: Page, seed: number, ...numbers: number[]) =>
  page.evaluate(
    ({ seed, numbers }) => {
      Math.random = () => {
        if (numbers.length > 0) return numbers.shift() as number;
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
      };
    },
    { seed, numbers },
  );

const scenes: Record<string, (page: Page) => Promise<void>> = {
  async hero(page) {
    await page.waitForTimeout(1500);
    await page.focus('#input');
    await page.keyboard.press('End');
    await record();
    await page.waitForTimeout(700);
    for (let i = 0; i < first.length; i++) {
      await page.keyboard.press('Backspace');
      await page.waitForTimeout(35);
    }
    await load(page, TYPED);
    for (const c of word) {
      await page.keyboard.type(c);
      await page.waitForTimeout(110);
    }
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await grow(page, word);
    await page.waitForTimeout(700);
    await page.click('#rain');
    await page.mouse.move(5, 5);
    await page.waitForTimeout(4600);
    for (const seed of THROWN) {
      await load(page, seed);
      await page.click('#mix');
      await page.waitForTimeout(1100);
    }
    const show = (view: string) => page.click(`label:has(input[value=${view}])`);
    await show('apart');
    await page.mouse.move(5, 5);
    await page.waitForTimeout(2600);
    await show('beds');
    await page.mouse.move(5, 5);
    await page.waitForTimeout(2900);
    await show('whole');
    await page.mouse.move(5, 5);
    await page.waitForTimeout(1500);
    // The new run is the one from the beginning, so the film is a loop.
    await load(page, LOOP, 0);
    await page.click('#new-run');
    await page.mouse.move(5, 5);
    await page.waitForTimeout(500);
    const end = new URLSearchParams(new URL(page.url()).hash.slice(1));
    if (end.get('w') !== first || end.get('c') !== colours(LOOP))
      throw new Error(`The film is no loop: ${end}`);
    await grow(page, first);
    await page.waitForTimeout(1600);
  },
  async ride(page) {
    await page.addStyleTag({ content: 'main, header, #views { opacity: 0 !important }' });
    await page.waitForTimeout(4000);
    await page.click('#ride');
    await page.mouse.move(5, 5);
    await page.waitForTimeout(600);
    await record();
    await page.waitForFunction(() => !(window as any).marbleduct.stage.isRiding, null, {
      timeout: 40_000,
    });
    // The marble rests in the bowl for a while before it goes.
    trim = 1.2;
  },
  async switch(page) {
    await page.addStyleTag({
      content: 'header, main, #views { display: none !important }',
    });
    // The page lays itself out anew and moves the run to the middle.
    await page.waitForTimeout(1200);
    await page.evaluate(
      (angle) => {
        const { stage } = (window as any).marbleduct;
        const [fork] = stage.summary.forks;
        stage.controls.minDistance = 10;
        stage.controls.target.set(fork.x, fork.y, fork.z);
        stage.lift = stage.middleX = stage.middleY = 0;
        stage.setView(fork.h + angle, 0.95);
        const { camera, controls } = stage;
        camera.position.sub(controls.target).setLength(230).add(controls.target);
      },
      Number(process.env.ANGLE ?? 0.6),
    );
    await page.waitForTimeout(300);
    await page.evaluate(() => (window as any).marbleduct.drop(30, 0.42));
    await page.waitForTimeout(Number(process.env.WAIT ?? 4200));
    await record();
    await page.waitForTimeout(8000);
  },
};
await scenes[scene](page);
await cdp.send('Page.stopScreencast');
await close();

// Pictures come as fast as the browser draws them; the film needs an even beat.
const start = shots[0].at;
const length = shots[shots.length - 1].at - start - trim;
const beats: string[] = [];
let shot = 0;
for (let i = 0; i < length * FPS; i++) {
  while (shot + 1 < shots.length && shots[shot + 1].at - start <= i / FPS) shot++;
  const at = start + i / FPS;
  if (!cuts.some(([from, to]) => at > from && at < to)) beats.push(`${film}/${shots[shot].file}`);
}
// The encoder reads its arguments from a file, there are too many pictures for a command line.
// Without a whole picture now and then, small steps of a colour that fades add up to stripes that stay.
const options = `-kmin 3 -kmax 7 -loop 0 -lossy -q ${process.env.QUALITY ?? 70} -m ${process.env.EFFORT ?? 4} -d ${1000 / FPS}`;
writeFileSync(`${film}/args.txt`, `${options}\n${beats.join('\n')}\n-o ${out}\n`);
execFileSync('img2webp', [`${film}/args.txt`]);
console.log(
  `${out}: ${(statSync(out).size / 1e6).toFixed(1)} MB, ${(beats.length / FPS).toFixed(1)} s, ${shots.length} pictures (${(shots.length / length).toFixed(0)}/s)`,
  problems,
);
