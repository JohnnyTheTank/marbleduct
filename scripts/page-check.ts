/**
 * Uses the built page like a visitor would: npx tsx scripts/page-check.ts
 * Types, plays, downloads, changes language and size, and does it all with the keyboard.
 */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import type { Page } from 'playwright-core';
import { openPage, playable } from './browser.ts';

let failed = 0;
const check = (what: string, ok: boolean, more: unknown = '') => {
  if (!ok) failed++;
  console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : more);
};
const status = (page: Page) => page.locator('#status').textContent();
const objects = async (page: Page, press: () => Promise<void>) => {
  const [download] = await Promise.all([page.waitForEvent('download'), press()]);
  const files = unzipSync(readFileSync(await download.path()));
  const model = strFromU8(files['3D/3dmodel.model']);
  return {
    name: download.suggestedFilename(),
    items: model.match(/<item /g)?.length ?? 0,
    thumbnail: Object.keys(files).some((f) => f.endsWith('.png')),
  };
};

async function desktop() {
  const { page, problems, close } = await openPage({ hash: '#w=marbleduct&s=l' });
  await playable(page);
  check('says what it built', /All 9 test marbles arrived/.test((await status(page)) ?? ''));
  const run = await objects(page, () => page.click('#download'));
  check('saves the run', run.name === 'marbleduct-marbleduct-l.3mf' && run.thumbnail, run);
  check('with a loose flipper', run.items === 2, run);
  check('tells where the flipper goes', /flipper/.test((await status(page)) ?? ''));

  const [poster] = await Promise.all([page.waitForEvent('download'), page.click('#picture')]);
  await poster.saveAs('out/check-poster.png');
  // PNG keeps width and height as big-endian numbers right after its first chunk's name.
  const png = readFileSync('out/check-poster.png');
  check(
    'saves a poster',
    poster.suggestedFilename() === 'marbleduct-marbleduct-l.png' &&
      png.readUInt32BE(16) === 1600 &&
      png.readUInt32BE(20) === 2000,
    poster.suggestedFilename(),
  );
  await page.waitForTimeout(300);
  const canvas = await page.evaluate(() => {
    const { width, height, clientWidth, clientHeight } = document.querySelector('canvas') as any;
    return width / height / (clientWidth / clientHeight);
  });
  check('the page is itself again after the poster', Math.abs(canvas - 1) < 0.01, canvas);

  await page.click('#about-open');
  await page.screenshot({ path: 'out/check-about.png' });
  await page.locator('#test-piece').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'out/check-about-end.png' });
  const piece = await objects(page, () => page.click('#test-piece'));
  check('saves the test piece', piece.name === 'marbleduct-test-piece-16mm.3mf', piece);
  check('closes the dialog', !(await page.locator('#about').evaluate((d: any) => d.open)));

  await page.click('#language');
  check('speaks German', (await page.locator('#rain').textContent()) === 'Murmelregen');
  await page.click('#language');

  await page.click('#ride');
  await page.mouse.move(5, 300);
  await page.waitForTimeout(800);
  const back = await page.locator('#rain').evaluate((e) => getComputedStyle(e).backgroundColor);
  check('buttons stay readable during the ride', back.startsWith('rgb('), back);
  await page.click('#ride');

  const before = await page.inputValue('#input');
  await page.click('#surprise');
  await playable(page);
  check('surprises', (await page.inputValue('#input')) !== before);
  await page.click('#rain');
  await page.keyboard.type('Trevi');
  await page.waitForFunction(() => location.hash.includes('w=Trevi'));
  await playable(page);
  check('starts a new word by typing', (await page.inputValue('#input')) === 'Trevi');
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

async function keyboard() {
  const { page, problems, close } = await openPage({ hash: '#w=keys&s=s' });
  await playable(page);
  const seen: string[] = [];
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement;
      const { outlineStyle, outlineWidth, boxShadow } = getComputedStyle(e);
      const ring = getComputedStyle(e.closest('label') ?? e);
      const visible =
        (outlineStyle !== 'none' && outlineWidth !== '0px') ||
        (ring.outlineStyle !== 'none' && ring.outlineWidth !== '0px') ||
        boxShadow !== 'none' ||
        !!e.nextElementSibling?.matches('span');
      return { id: e.id || (e as HTMLInputElement).name || e.tagName, visible };
    });
    seen.push(at.id);
    if (at.id !== 'BODY') check(`focus is visible on ${at.id}`, at.visible);
  }
  for (const id of [
    'about-open',
    'sound',
    'language',
    'input',
    'rain',
    'drop',
    'ride',
    'picture',
    'download',
  ])
    check(`${id} is reachable with Tab`, seen.includes(id), seen);
  await page.focus('#about-open');
  await page.keyboard.press('Enter');
  check('dialog opens', await page.locator('#about').evaluate((d: any) => d.open));
  await page.keyboard.press('Escape');
  check('dialog closes', !(await page.locator('#about').evaluate((d: any) => d.open)));
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** Things people do faster than the page expects. */
async function hasty() {
  const { page, problems, close } = await openPage({ hash: '#w=&s=m' });
  await playable(page);
  check('an empty link still shows a run', (await page.inputValue('#input')) === 'marbleduct');

  await page.click('label:has(input[value=s])');
  await playable(page);
  const marbles = () => page.evaluate(() => (window as any).marbleduct.stage.marbles ?? -1);
  await page.waitForFunction(() => (window as any).marbleduct.stage.stats.marbles === 0, null, {
    timeout: 30_000,
  });
  await page.keyboard.press(' ');
  const rolled = await page
    .waitForFunction(() => (window as any).marbleduct.stage.stats.marbles > 0, null, {
      timeout: 5000,
    })
    .catch(() => null);
  check('the space bar drops a marble after a size was chosen', !!rolled, await marbles());
  await page.keyboard.type('Olga');
  await page.waitForFunction(() => location.hash.includes('w=Olga'), null, { timeout: 5000 });
  check('typing works after a size was chosen', true);
  await playable(page);

  const run = await objects(page, async () => {
    await page.click('#download');
    await page.click('label:has(input[value=l])');
  });
  check('a download survives a change of size', run.name === 'marbleduct-olga-s.3mf', run);
  const piece = await objects(page, async () => {
    await page.evaluate(() => document.getElementById('test-piece')?.click());
    await page.click('label:has(input[value=m])');
  });
  check('so does the test piece', piece.name === 'marbleduct-test-piece-16mm.3mf', piece);
  await playable(page);
  check('the hint for the test piece stays', /tilt the piece/.test((await status(page)) ?? ''));

  await page.fill('#input', '');
  await page.click('label:has(input[value=s])');
  await playable(page);
  check('a size without a word keeps the run', (await page.inputValue('#input')) === 'Olga');
  await page.fill('#input', 'I ♥ Kyōto 東');
  await page.waitForFunction(() => document.getElementById('status')?.textContent?.includes('♥'));
  check(
    'names letters the font lacks',
    /lacks ♥ 東,/.test((await status(page)) ?? ''),
    await status(page),
  );
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** What a visitor sees when a file does not arrive. */
async function offline(what: string, file: RegExp, comesBack: boolean) {
  let blocked = 0;
  let down = true;
  const { page, close } = await openPage({
    hash: '#w=offline&s=s',
    prepare: async (page) => {
      await page.context().route(file, (route) => {
        if (!down) return route.continue();
        blocked++;
        return route.abort();
      });
    },
  });
  const told = await page
    .waitForFunction(
      () => document.getElementById('status')?.textContent?.startsWith('Something did not load'),
      null,
      { timeout: 15_000 },
    )
    .catch(() => null);
  check(`says so when ${what} does not load`, !!told && blocked > 0, [blocked, await status(page)]);
  if (comesBack) {
    down = false;
    await page.fill('#input', 'again');
    const back = await playable(page).catch(() => null);
    check(`${what}: the next word tries again`, !!back, await status(page));
  } else {
    check(`${what}: no button pretends to work`, await page.locator('#rain').isDisabled());
  }
  await close();
}

async function phone(width: number, height: number, locale = 'en-US') {
  const { page, problems, close } = await openPage({
    hash: '#w=Pont+du+Gard&s=s',
    width,
    height,
    scale: 3,
    locale,
    reducedMotion: true,
  });
  await playable(page);
  await page.waitForTimeout(1500);
  const name = `${width}x${height}-${locale.slice(0, 2)}`;
  await page.screenshot({ path: `out/check-${name}.png` });
  const layout = await page.evaluate(() => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways');
    const boxes = [
      ...document.querySelectorAll<HTMLElement>('header button, main button, input#input, select'),
    ]
      .filter((e) => e.offsetParent)
      .map((e) => ({ id: e.id, r: e.getBoundingClientRect() }));
    for (const { id, r } of boxes) {
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
        out.push(`${id} is cut off`);
      const e = document.getElementById(id);
      if (e?.matches('button:not(#drop)') && e.scrollWidth > e.clientWidth)
        out.push(`${id} is too narrow for its text`);
      if (r.height < 24 || r.width < 24) out.push(`${id} is too small to hit`);
    }
    for (const a of boxes)
      for (const b of boxes)
        if (
          a.id < b.id &&
          a.r.left < b.r.right - 1 &&
          b.r.left < a.r.right - 1 &&
          a.r.top < b.r.bottom - 1 &&
          b.r.top < a.r.bottom - 1
        )
          out.push(`${a.id} covers ${b.id}`);
    return out;
  });
  check(`fits ${name}`, layout.length === 0, layout);
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

await Promise.all([desktop(), keyboard(), hasty()]);
await Promise.all([
  offline('the geometry kernel', /manifold.*\.wasm/, true),
  offline('the generator', /generator\.worker/, false),
  offline('the physics engine', /physics\.worker/, false),
]);
await Promise.all([phone(390, 844), phone(844, 390), phone(320, 568), phone(1024, 768)]);
await Promise.all([phone(390, 844, 'de-DE'), phone(844, 390, 'de-DE'), phone(320, 568, 'de-DE')]);
console.log(failed ? `${failed} failed` : 'All fine');
process.exit(failed ? 1 : 0);
