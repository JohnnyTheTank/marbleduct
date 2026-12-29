/**
 * Presses, types, drags and resizes at random and then looks whether the page still works:
 * npx tsx scripts/monkey.ts [seconds] [seed] (after npm run build)
 */
import { createRng } from '../src/core/rng.ts';
import { openPage, playable } from './browser.ts';

const [seconds = '60', seed = '1'] = process.argv.slice(2);

async function monkey(touch: boolean): Promise<boolean> {
  const name = touch ? 'phone' : 'desktop';
  const rng = createRng(`monkey ${seed} ${name}`);
  const size = touch ? { width: 390, height: 844 } : { width: 1200, height: 800 };
  const { page, problems, close } = await openPage({
    hash: '#w=monkey&z=s',
    scale: 1,
    touch,
    ...size,
  });
  let files = 0;
  page.on('download', () => files++);
  await playable(page);
  const buttons = [
    '#drop',
    '#rain',
    '#ride',
    '#new-run',
    '#mix',
    '.mix',
    '#pause',
    '#stop',
    '#restart',
    '#picture',
    '#download',
    '#language',
  ];
  const settings = [
    ...['whole', 'apart', 'beds', 'build'].map((v) => `label:has(input[value=${v}])`),
    ...['colours', 'print', 'files'].map((tab) => `[data-key=tab-${tab}]`),
    ...['parts', 'stripes', 'mixed'].map((mode) => `[data-key=mode-${mode}]`),
    ...[1, 3, 8].map((n) => `[data-key=count-${n}]`),
    '.walk .before',
    '.walk .after',
    '[data-key=base]',
    '[data-key=small]',
    '[data-key=zip]',
    '[data-key=file-0]',
    '[data-key=part-1-0]',
    '#down',
    '#features article:nth-child(5) button',
    '#features article:nth-child(7) button',
    '#features-piece',
  ];
  const press = (target: string) => page.click(target, { timeout: 400, noWaitAfter: true });
  const actions: [number, () => Promise<unknown>][] = [
    [10, () => press(rng.pick(buttons))],
    [3, () => press(`label:has(input[value=${rng.pick(['s', 'm', 'l', 'xxl'])}])`)],
    [2, () => press('#workshop-open')],
    [9, () => press(rng.pick(settings))],
    [1, () => page.fill('#seconds', rng.pick(['8', '1', '99', '']), { timeout: 400 })],
    [2, () => page.fill('.far input', String(rng.int(0, 100)), { timeout: 400 })],
    [2, () => page.selectOption('#marble', rng.pick(['14', '16', '18']), { timeout: 400 })],
    [3, () => page.keyboard.type(rng.pick(['Anna', 'ß', '♥', ' ', 'x y z', '<b>']), { delay: 20 })],
    [2, () => page.keyboard.press(rng.pick(['Escape', 'Enter', 'Tab', 'Backspace', 'Space']))],
    [1, () => press('#about-open').then(() => press('#test-piece'))],
    [
      1,
      () =>
        page.evaluate(
          (w) => {
            location.hash = w;
          },
          rng.pick(['#w=Pisa&s=s', '#w=&z=q', '#%', '#w=Łódź&d=18', '#w=Oslo&z=xxl&t=99']),
        ),
    ],
    [
      2,
      async () => {
        await page.mouse.move(rng.range(50, 350), rng.range(100, 400));
        await page.mouse.down();
        await page.mouse.move(rng.range(50, 350), rng.range(100, 400), { steps: 4 });
        await page.mouse.up();
        if (!touch) await page.mouse.wheel(0, rng.range(-500, 500));
      },
    ],
    [
      1,
      () =>
        rng.chance(0.5)
          ? page.setViewportSize(size)
          : page.setViewportSize({ width: size.height, height: size.width }),
    ],
  ];
  const weights = actions.map(([weight]) => weight);
  let count = 0;
  const end = Date.now() + Number(seconds) * 1000;
  while (Date.now() < end) {
    // Much of it hits something that is hidden or disabled at that moment, as with people.
    await actions[rng.weighted(weights)][1]().catch(() => {});
    if (rng.chance(0.3)) await page.waitForTimeout(rng.range(50, 2500));
    count++;
  }

  await page.keyboard.press('Escape');
  await page.setViewportSize(size);
  await page.click('#workshop .shut', { timeout: 500 }).catch(() => {});
  await page.evaluate(() => {
    location.hash = `#w=after&z=${location.hash.includes('z=s') ? 'm' : 's'}`;
  });
  await page.waitForFunction(() =>
    /after/.test(document.getElementById('word')?.textContent ?? ''),
  );
  const alive = await playable(page).then(
    () => true,
    () => false,
  );
  const [file] = await Promise.all([
    page.waitForEvent('download', { timeout: 5000 }).catch(() => null),
    page.click('#download', { timeout: 5000 }).catch(() => {}),
  ]);
  const saved = /^marbleduct-after-/.test(file?.suggestedFilename() ?? '');
  await page.screenshot({ path: `out/monkey-${name}.png` });
  const fine = alive && saved && problems.length === 0;
  console.log(fine ? 'ok  ' : 'FAIL', name, { count, files, alive, saved, problems });
  await close();
  return fine;
}

const results = await Promise.all([monkey(false), monkey(true)]);
process.exit(results.every(Boolean) ? 0 : 1);
