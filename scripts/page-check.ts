/**
 * Uses the built page like a visitor would: npx tsx scripts/page-check.ts [group ...]
 * Types, plays, downloads, changes language and size, and does it all with the keyboard.
 */
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import type { Page } from 'playwright-core';
import { openPage, playable, STARS } from './browser.ts';

let failed = 0;
const check = (what: string, ok: boolean, more: unknown = '') => {
  if (!ok) failed++;
  console.log(ok ? 'ok  ' : 'FAIL', what, ok ? '' : more);
};
const status = (page: Page) => page.locator('#status').textContent();
const unpack = (name: string, data: Uint8Array) => {
  const files = unzipSync(data);
  const model = strFromU8(files['3D/3dmodel.model']);
  return {
    name,
    items: model.match(/<item /g)?.length ?? 0,
    thumbnail: Object.keys(files).some((f) => f.endsWith('.png')),
  };
};
const download = async (page: Page, press: () => Promise<void>) => {
  const [file] = await Promise.all([page.waitForEvent('download'), press()]);
  return { name: file.suggestedFilename(), data: new Uint8Array(readFileSync(await file.path())) };
};
/** Presses something that saves one 3MF. */
const objects = async (page: Page, press: () => Promise<void>) => {
  const { name, data } = await download(page, press);
  return unpack(name, data);
};
/** Presses something that saves an archive with one 3MF per print and a guide. */
const archive = async (page: Page, press: () => Promise<void>) => {
  const { name, data } = await download(page, press);
  const files = Object.entries(unzipSync(data));
  const prints = files.filter(([n]) => n.endsWith('.3mf')).map(([n, d]) => unpack(n, d));
  const guide = files.find(([n]) => n.endsWith('.html'));
  return { name, prints, guide: guide ? strFromU8(guide[1]) : '', files: files.map(([n]) => n) };
};

/** Somebody without a link gets a run of medium size in four colours, and can have a larger one. */
async function newcomer() {
  const { page, problems, close } = await openPage({ width: 390, height: 844, touch: true });
  await playable(page);
  const first = await page.evaluate(() => ({
    size: new URLSearchParams(location.hash.slice(1)).get('z'),
    colours: new URLSearchParams(location.hash.slice(1)).get('c')?.split('.').length,
    dots: document.querySelectorAll('#workshop-open .dot').length,
  }));
  check(
    'begins with a run of medium size in four colours',
    first.size === 'm' && first.colours === 4 && first.dots === 4,
    first,
  );
  await page.tap('label:has(input[value=l])');
  await page.waitForFunction(() => location.hash.includes('z=l'));
  await playable(page);
  const [, wide, deep] = ((await status(page)) ?? '').match(/(\d+) × (\d+) × \d+/) ?? [];
  check(
    'a large run is larger than a bed',
    Math.max(Number(wide), Number(deep)) > 256,
    await status(page),
  );
  await page.tap('#workshop-open');
  await page.waitForTimeout(500);
  const tabs = page.locator('#workshop [role=tab]');
  let warnings = 0;
  for (let i = 0; i < (await tabs.count()); i++) {
    await tabs.nth(i).tap();
    warnings += await page.locator('#workshop .warning').count();
  }
  check('and each of its parts fits one', warnings === 0, warnings);
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** The largest size has a time instead of a height, and stands on storeys. */
async function storeys() {
  const { page, problems, close } = await openPage({ hash: '#w=Emma&s=xxl' });
  const size = () => page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('z'));
  const time = () => page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('t'));
  await page.waitForFunction(() => location.hash.includes('z='));
  check('an old link leads to the same run', (await size()) === 'l', await size());
  check('which has no field for a time', !(await page.locator('#seconds').isVisible()));
  await page.click('#sizes label:has(input[value=xxl])');
  await page.waitForFunction(() => location.hash.includes('t='));
  check('size XXL has one', await page.locator('#seconds').isVisible());
  check('and starts with 8 seconds', (await time()) === '8', await time());
  await page.waitForFunction(() =>
    /Storey 2 of 2/.test(document.getElementById('status')?.textContent ?? ''),
  );
  check('tells which storey it is at', true);
  await playable(page);
  const text = (await status(page)) ?? '';
  const seconds = Number(text.match(/after ([\d.]+)\ss/)?.[1]);
  check('rolls for about as long', Math.abs(seconds - 8) <= 0.5, text);
  const run = await archive(page, () => page.click('#download'));
  check('has its time in the name', run.name === 'marbleduct-emma-xxl-8s.zip', run.name);
  const inGuide = /Pillar 1\.1/.test(run.guide) && /Floor 2\.1/.test(run.guide);
  check('its guide knows floors and pillars', inGuide);
  for (const view of ['apart', 'beds', 'build', 'whole']) {
    await page.click(`label:has(input[value=${view}])`);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `out/check-storeys-${view}.png` });
  }
  await page.click('#workshop-open');
  await page.click('[data-key=tab-print]');
  const modes = await page.locator('[data-key^=mode-]').count();
  check('comes in parts only', modes === 0, modes);
  await page.click('#workshop .shut');

  await page.fill('#seconds', '5');
  await page.waitForFunction(() => location.hash.includes('t=5'));
  await playable(page);
  const quick = Number(((await status(page)) ?? '').match(/after ([\d.]+)\ss/)?.[1]);
  check('grows again for another time', Math.abs(quick - 5) <= 0.6, await status(page));
  await page.fill('#seconds', '1');
  await page.locator('#seconds').blur();
  check('knows its limits', (await page.inputValue('#seconds')) === '5');
  await page.click('#sizes label:has(input[value=s])');
  await playable(page);
  check('the time goes with the size', (await time()) === null, await time());
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

async function desktop() {
  const { page, problems, close } = await openPage({ hash: '#w=marbleduct&z=m' });
  await playable(page);
  check('says what it built', /All 9 test marbles arrived/.test((await status(page)) ?? ''));
  const run = await archive(page, () => page.click('#download'));
  check('saves all prints', run.name === 'marbleduct-marbleduct-m.zip', run.name);
  check(
    'one print per colour, each with a picture',
    run.prints.length === 4 && run.prints.every((p) => p.items > 0 && p.thumbnail),
    run.files,
  );
  check('with a guide to put them together', /<img/.test(run.guide) && /flipper/.test(run.guide));
  const counted = (await page.locator('#github .stars').textContent()) ?? '';
  check('shows the stars', counted.includes(String(STARS)), counted);

  const [poster] = await Promise.all([page.waitForEvent('download'), page.click('#picture')]);
  await poster.saveAs('out/check-poster.png');
  // PNG keeps width and height as big-endian numbers right after its first chunk's name.
  const png = readFileSync('out/check-poster.png');
  check(
    'saves a poster',
    poster.suggestedFilename() === 'marbleduct-marbleduct-m.png' &&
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
  await page.click('#new-run');
  await playable(page);
  check('grows a new run', (await page.inputValue('#input')) !== before);
  await chance(page);
  await page.click('#rain');
  await page.keyboard.type('Trevi');
  await page.waitForFunction(() => location.hash.includes('w=Trevi'));
  await playable(page);
  check('starts a new word by typing', (await page.inputValue('#input')) === 'Trevi');
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** Colours by chance: with every new word, with the die, and only then. */
async function chance(page: Page) {
  const colours = () =>
    page.evaluate(() => new URLSearchParams(location.hash.slice(1)).get('c') ?? '');
  const own = await colours();
  check('gives a new run its own colours', own.split('.').length === 4, own);
  await page.click('#sizes label:has(input[value=s])');
  await playable(page);
  check('keeps them for another size', (await colours()) === own);
  await page.click('#mix');
  const mixed = await colours();
  check('mixes new colours with the die', mixed !== own && mixed.split('.').length === 4, mixed);
  await page.click('#workshop-open');
  await page.click('.mix');
  check('mixes them in the panel as well', (await colours()) !== mixed);
  await page.click('[data-key=unmix]');
  check('finds the way back to the last ones', (await colours()) === mixed);
  await page.click('.switch:has([data-key=surprise])');
  await page.click('#workshop .shut');
  await page.click('#new-run');
  await playable(page);
  check('leaves the colours alone if somebody wants that', (await colours()) === mixed);
  await page.click('#workshop-open');
  await page.click('.switch:has([data-key=surprise])');
  await page.click('#workshop .shut');
}

async function keyboard() {
  const { page, problems, close } = await openPage({ hash: '#w=keys&z=s' });
  await playable(page);
  const seen: string[] = [];
  for (let i = 0; i < 24; i++) {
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
    'github',
    'view',
    'input',
    'rain',
    'drop',
    'ride',
    'pause',
    'stop',
    'restart',
    'new-run',
    'workshop-open',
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

/** Pause, stop, restart, and the ride. */
async function controls() {
  const { page, problems, close } = await openPage({
    hash: '#w=marbleduct&z=s',
    width: 960,
    height: 600,
  });
  await playable(page);
  const look = () =>
    page.evaluate(() => {
      const { stage } = (window as any).marbleduct;
      const count: number = stage.stats.marbles;
      return {
        count,
        places: [...stage.marbles.offset.array.slice(0, count * 4)].join(),
        clock: stage.clock as number,
        riding: stage.isRiding as boolean,
        moment: stage.rideMoment as number,
        ahead: stage.frames.length as number,
      };
    });
  const label = () => page.locator('#pause').textContent();
  await page.click('#rain');
  await page.waitForTimeout(1800);
  await page.click('#pause');
  await page.waitForTimeout(100);
  const held = await look();
  await page.waitForTimeout(500);
  const still = await look();
  check('pause holds the marbles', held.count > 2 && held.places === still.places, held.count);
  check('the button now resumes', (await label()) === 'Resume', await label());
  await page.click('#pause');
  await page.waitForTimeout(50);
  const on = await look();
  await page.waitForTimeout(400);
  const later = await look();
  check('they go on from where they were', on.clock - still.clock < 250, on.clock - still.clock);
  check('and roll again', later.places !== still.places && (await label()) === 'Pause');

  await page.click('#stop');
  const gone: number[] = [];
  for (let i = 0; i < 6; i++) {
    gone.push((await look()).count);
    await page.waitForTimeout(100);
  }
  check('stop takes all marbles away', Math.max(...gone) === 0, gone);
  await page.click('#restart');
  await page.waitForTimeout(2700);
  const rain = await look();
  check('restart repeats the rain', rain.count > 2, rain.count);
  check('the rain falls marble by marble', rain.count < 6, rain.count);
  await page.click('#drop');
  await page.waitForTimeout(1200);
  const more = await look();
  check('one more marble does not hurry the rain', more.count < rain.count + 5, more.count);

  await page.click('#stop');
  await page.click('#ride');
  await page.waitForTimeout(3000);
  const ride = await look();
  check('rides along', ride.riding && ride.moment > 60, ride);
  const free = await page.evaluate(() => {
    const top = document.querySelector('.play')?.getBoundingClientRect().top ?? 0;
    return top / innerHeight;
  });
  check('the controls leave the marble free', free > 0.65, free);
  await page.click('#pause');
  await page.waitForTimeout(100);
  const a = await look();
  await page.waitForTimeout(300);
  const b = await look();
  check('pause holds the ride, too', a.riding && a.moment === b.moment, [a.moment, b.moment]);
  await page.click('#restart');
  await page.waitForTimeout(700);
  const again = await look();
  check('restart rides again from the top', again.riding && again.moment < 80, again);
  await page.waitForFunction(() => !(window as any).marbleduct.stage.isRiding, null, {
    timeout: 30_000,
  });
  check('the ride ends at the bowl', true);
  await page.click('#ride');
  await page.waitForTimeout(1500);
  await page.click('#stop');
  await page.waitForTimeout(1600);
  const over = await look();
  const back = await page.evaluate(() => (window as any).marbleduct.stage.rideBlend);
  check('stop ends the ride', !over.riding && over.count === 0 && back === 0, [over, back]);
  await page.click('#pause');
  await page.click('#drop');
  await page.waitForTimeout(400);
  check('a new marble ends the pause', (await look()).count === 1 && (await label()) === 'Pause');
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** The run whole, taken apart, on its beds, and step by step. */
async function views() {
  const { page, problems, close } = await openPage({ hash: '#w=Emma&z=s&n=3' });
  await playable(page);
  const look = () =>
    page.evaluate(() => {
      const { stage } = (window as any).marbleduct;
      const { poses = [], shown = [], beds = [] } = stage.arrangement ?? {};
      return {
        whole: stage.arrangement === null,
        moved: poses.filter((p: any) => p.shift.some((x: number) => Math.abs(x) > 1)).length,
        shown: shown.filter(Boolean).length,
        beds: beds.length,
        marbles: stage.stats.marbles as number,
        hash: location.hash,
      };
    });
  const go = async (view: string) => {
    await page.click(`label:has(input[value=${view}])`);
    await page.waitForTimeout(1500);
    return look();
  };
  check('starts with the whole run', (await look()).whole);
  const apart = await go('apart');
  check('takes the run apart', apart.moved > 2 && apart.marbles === 0, apart);
  await page.locator('.far input').fill('0');
  await page.waitForTimeout(600);
  const near = await look();
  check('the slider puts it together', near.moved === 0 && !near.whole, near);
  const beds = await go('beds');
  check('lays the parts on one bed per colour', beds.beds === 3, beds);
  await page.screenshot({ path: 'out/check-beds.png' });

  const first = await go('build');
  const next = page.locator('.walk .after');
  let steps = 1;
  for (; steps < 20 && (await next.getAttribute('aria-disabled')) !== 'true'; steps++)
    await next.click();
  await page.waitForTimeout(1000);
  const last = await look();
  check('builds it step by step', first.shown < last.shown && steps > 3, [steps, first, last]);
  check('and all parts are there in the end', last.moved === 0, last);
  await page.reload();
  await playable(page);
  await page.waitForTimeout(1500);
  check('a link shows the same view', !(await look()).whole, await look());
  await page.click('#drop');
  await page.waitForFunction(() => (window as any).marbleduct.stage.stats.marbles > 0);
  check('a marble finds the run in one piece', (await look()).whole, await look());
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** All settings for colours and prints. */
async function workshop() {
  const { page, problems, close } = await openPage({ hash: '#w=Emma&z=s&n=3' });
  await playable(page);
  const ready = () =>
    page.waitForFunction(() => !(document.getElementById('download') as any).disabled, null, {
      timeout: 60_000,
    });
  const at = (key: string) => page.locator(`[data-key="${key}"]`);
  const costs = () => page.locator('.modes .cost').allTextContents();
  /** Changes something and waits until it is made. */
  const change = async (what: () => Promise<unknown>) => {
    await what();
    await ready();
  };
  await page.click('#workshop-open');
  await change(() => at('count-5').click());
  await at('tab-print').click();
  check('five colours make five prints', /^5 prints/.test((await costs())[0]), await costs());
  const file = async (key: string) => {
    await at('tab-files').click();
    const saved = await download(page, () => at(key).click());
    await at('tab-print').click();
    return saved;
  };

  await change(() => at('mode-stripes').click());
  check('stripes come off the bed in one piece', /1 print\b/.test((await status(page)) ?? ''));
  const striped = await file('file-0');
  check('and in one file', striped.name === 'marbleduct-emma-s.3mf', striped.name);
  await change(() => at('mode-mixed').click());
  const mixed = await file('file-0');
  check('a run for an AMS is one file, too', mixed.name.endsWith('.3mf'), mixed.name);

  await change(() => at('mode-parts').click());
  await change(() => at('base').click());
  await change(() => page.selectOption('[data-key="bed"]', '180'));
  await at('tab-files').click();
  const listed = await page.locator('.prints li').count();
  const all = await archive(page, () => at('zip').click());
  check('lists every print', listed === all.prints.length && listed >= 5, [listed, all.files]);
  const one = await objects(page, () => at('file-1').click());
  check('saves a single print', all.files.includes(one.name), [one.name, all.files]);

  const address = await page.evaluate(() => location.hash);
  await page.reload();
  await playable(page);
  await ready();
  const again = await page.evaluate(() => location.hash);
  check('a link keeps all settings', again === address && /g=1/.test(again), [address, again]);
  await page.click('#workshop-open');
  await at('tab-files').click();
  check('and leads to the same prints', (await page.locator('.prints li').count()) === listed);
  await page.keyboard.press('Escape');
  check('Escape closes the panel', !(await page.locator('#workshop').isVisible()));
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** Everything at the wrong moment: settings while a run grows, stop while its parts are exchanged. */
/** No marble rolls before the whole run is there with every part in its place. */
async function patient() {
  const { page, problems, close } = await openPage({ hash: '#w=Emma&z=s&n=3' });
  // As text: the loader puts names into functions that the page does not know.
  await page.evaluate(`(() => {
    window.seen = { early: 0, first: 0, moving: false };
    const watch = () => {
      const { summary, pieces, growing, arrangement, stats } = window.marbleduct.stage;
      const ready = summary && !growing && !arrangement && !pieces.moving;
      if (!ready) window.seen.moving = true;
      if (stats.marbles > 0) {
        if (!ready) window.seen.early++;
        window.seen.first ||= performance.now();
      }
      requestAnimationFrame(watch);
    };
    watch();
  })()`);
  /** Does something and tells whether marbles came, and whether any of them was too early. */
  const after = async (act: () => Promise<unknown>, wait = 6000) => {
    await page.evaluate(() => {
      (window as any).seen = { early: 0, first: 0, moving: false };
    });
    await act();
    const came = await page
      .waitForFunction(() => (window as any).seen.first > 0, null, { timeout: wait })
      .then(() => true)
      .catch(() => false);
    const seen = await page.evaluate(() => (window as any).seen);
    return { came, ...seen } as { came: boolean; early: number; moving: boolean };
  };
  /** Presses several things within the same moment. */
  const press = (...selectors: string[]) =>
    page.evaluate((all) => {
      for (const s of all) (document.querySelector(s) as HTMLElement).click();
    }, selectors);
  const apart = async () => {
    await press('#stop', 'input[value=apart]');
    await page.waitForTimeout(1500);
  };
  const good = (s: { came: boolean; early: number; moving: boolean }) =>
    s.came && s.early === 0 && s.moving;

  const start = await after(() => playable(page), 60_000);
  check('the first marble waits until the run has grown', good(start), start);
  for (const button of ['drop', 'rain', 'ride', 'restart']) {
    await apart();
    const s = await after(() => press('input[value=whole]', `#${button}`));
    check(`${button} waits until the parts have come together`, good(s), s);
  }
  await apart();
  const swapped = await after(() => press('#drop', '#mix', '#workshop-open', '[data-key=count-5]'));
  check('even if new parts arrive on the way', good(swapped), swapped);
  await apart();
  const stopped = await after(() => press('#drop', '#stop'), 2500);
  check('and stop calls it off', !stopped.came, stopped);

  await page.evaluate(() => {
    location.hash = '#w=Pisa&z=s&v=apart';
  });
  await page.waitForTimeout(500);
  const linked = await after(() => playable(page), 3000);
  check('no marble rolls while the run is apart', !linked.came, linked);
  const whole = await after(() => press('input[value=whole]'));
  check('they come by themselves once it is whole', good(whole), whole);
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

async function nimble() {
  const { page, problems, close } = await openPage({ hash: '#w=Emma&z=s&n=3' });
  const at = (key: string) => page.locator(`[data-key="${key}"]`);
  const ready = () =>
    page
      .waitForFunction(() => !(document.getElementById('download') as any).disabled, null, {
        timeout: 60_000,
      })
      .then(() => true)
      .catch(() => false);
  const rolls = () =>
    page
      .waitForFunction(() => (window as any).marbleduct.stage.stats.marbles > 0, null, {
        timeout: 6000,
      })
      .then(() => true)
      .catch(() => false);
  const hash = () => page.evaluate(() => new URLSearchParams(location.hash.slice(1)));
  const get = (key: string) =>
    page.evaluate((key) => new URLSearchParams(location.hash.slice(1)).get(key), key);

  // One throw of the die before anything is there, and more while it grows.
  await page.click('#mix');
  check('new colours before the first run is there', await ready(), await status(page));
  await page.fill('#input', 'Pisa');
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(250);
    await page.click('#mix');
  }
  check('and all the time while one grows', await ready(), await status(page));

  await page.click('#workshop-open');
  await page.click('#rain');
  await at('count-4').click();
  await ready();
  await page.click('#stop');
  await page.click('#drop');
  check('marbles roll after stop, even with new parts', await rolls());

  await at('tab-print').click();
  await page.selectOption('[data-key="bed"]', 'own');
  await at('bed-size').click({ clickCount: 3 });
  await page.keyboard.type('200');
  check(
    'the width of the bed is typed where it belongs',
    (await page.inputValue('#input')) === 'Pisa',
  );
  await page.keyboard.press('Tab');
  check('and is taken over', (await get('b')) === '200', await get('b'));
  await at('base').focus();
  await page.keyboard.press(' ');
  check('the space bar turns a switch', (await get('g')) === '1', String(await hash()));
  await ready();

  await at('tab-colours').click();
  if (await at('reset').count()) await at('reset').click();
  await at('spool-0').click();
  await at('shelf-10700').click();
  await at('count-6').click();
  const six = ((await get('c')) ?? '').split('.').length;
  check('a colour from the shelf leaves room for more of them', six === 6, await get('c'));
  await page.click('#workshop .shut');
  await ready();

  await page.fill('#input', '');
  await page.click('#mix');
  check('an empty field does not lose the word', (await get('w')) === 'Pisa', await get('w'));
  await page.fill('#input', 'Pisa');

  await page.evaluate(() => {
    location.hash = '#w=Pisa&z=s&c=10700.10400&p=stripes';
  });
  await page.waitForFunction(
    () => /1 print\b/.test(document.getElementById('status')?.textContent ?? ''),
    null,
    { timeout: 60_000 },
  );
  const saved = await download(page, () => page.click('#download'));
  check(
    'a link in the open page changes the look',
    saved.name === 'marbleduct-pisa-s.3mf',
    saved.name,
  );
  await page.evaluate(() => {
    location.hash = '#w=Noah&z=s&c=10700.10400&o=0-1';
  });
  await page.waitForTimeout(500);
  check('and keeps what was painted by hand', (await get('o')) === '0-1', await get('o'));
  await ready();

  // The beds wait for prints that are not there yet, and the marble must not wait with them.
  await page.click('#mix');
  await page.click('label:has(input[value=beds])');
  await page.click('#drop');
  check('a marble does not wait for the print beds', await rolls());
  await ready();
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** What only happens on phones, on weak connections or once a night. */
async function rough() {
  const phone = await openPage({ hash: '#w=Emma&z=s', width: 390, height: 844, touch: true });
  await playable(phone.page);
  await phone.page.tap('#ride');
  await phone.page.waitForTimeout(1200);
  const sound = await phone.page.locator('#sound').boundingBox();
  if (sound) await phone.page.touchscreen.tap(sound.x + 8, sound.y + 8);
  await swipe(phone.page, 0, -300);
  const ride = await phone.page.evaluate(() => ({
    at: scrollY,
    loud: document.getElementById('sound')?.getAttribute('aria-pressed'),
    riding: (window as any).marbleduct.stage.isRiding,
  }));
  check('the ride starts at the top of the page', ride.at === 0 && ride.riding, ride);
  check('a finger does not press what the ride hides', ride.loud === 'false', ride);
  await phone.page.tap('#ride');
  await phone.page.waitForTimeout(700);
  await phone.page.tap('label:has(input[value=m])');
  await phone.page.waitForFunction(() => location.hash.includes('z=m'));
  check('the controls are back after the ride', true);
  await phone.close();

  const small = await openPage({
    hash: `#${new URLSearchParams({ w: 'I ♥ Kyōto 東', z: 'm' })}`,
    width: 700,
    height: 900,
    locale: 'de-DE',
  });
  await playable(small.page);
  await small.page.waitForTimeout(300);
  const room = await small.page.evaluate(() => ({
    needed: document.querySelector('main')?.offsetHeight ?? 0,
    kept: Number.parseFloat(document.documentElement.style.getPropertyValue('--bottom')),
  }));
  check('the run makes room for a long status', room.kept >= room.needed, room);
  await small.page.screenshot({ path: 'out/check-long-status.png' });
  await small.close();

  const { page, close } = await openPage({ hash: '#w=marbleduct&z=s', width: 1200, height: 800 });
  await playable(page);
  const word = () =>
    page.evaluate(() => {
      const lines = [...document.querySelectorAll('#word span')];
      return Math.max(...lines.map((e) => (e as HTMLElement).offsetWidth)) / innerWidth;
    });
  await page.evaluate(() => {
    location.hash = '#w=Łōřşğł&z=s';
  });
  await playable(page);
  await page.waitForTimeout(500);
  const share = await word();
  check('the big word fits in every alphabet', share > 0.8 && share < 1, share);

  // Zoomed in, then a longer text in the status.
  const distance = () =>
    page.evaluate(() => {
      const { camera, controls } = (window as any).marbleduct.stage;
      return camera.position.distanceTo(controls.target);
    });
  await page.mouse.move(600, 300);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(1500);
  const near = await distance();
  await page.setViewportSize({ width: 1200, height: 780 });
  await page.waitForTimeout(300);
  const after = await distance();
  check('a new window size keeps the zoom', Math.abs(after / near - 1) < 0.1, { near, after });

  const picture = async () => {
    const pending = page.waitForEvent('download', { timeout: 3000 }).catch(() => null);
    await page.click('#picture');
    return (await pending) !== null;
  };
  const shadows = () =>
    page.evaluate(() => {
      const { stage } = (window as any).marbleduct;
      const canvas = stage.still(300, 300, 0.9) as HTMLCanvasElement;
      const context = canvas.getContext('2d') as CanvasRenderingContext2D;
      const { data } = context.getImageData(0, 0, 300, 300);
      // Shadows on the ground are the only half transparent pixels.
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 60 && data[i] < 200) count++;
      return count;
    });
  const lit = await shadows();
  await page.evaluate(() => {
    const { renderer } = (window as any).marbleduct.stage;
    (window as any).loss = renderer.getContext().getExtension('WEBGL_lose_context');
    (window as any).loss.loseContext();
  });
  await page.waitForTimeout(300);
  check('no empty poster without a GPU', !(await picture()));
  check('but a word about it', /could not be saved/.test((await status(page)) ?? ''));
  await page.evaluate(() => (window as any).loss.restoreContext());
  await page.waitForTimeout(700);
  const again = await shadows();
  check('shadows return with the GPU', lit > 500 && Math.abs(again / lit - 1) < 0.1, {
    lit,
    again,
  });
  check('and so does the poster', await picture());
  check('and the text', !/could not be saved/.test((await status(page)) ?? ''), await status(page));
  await close();
}

/** Things people do faster than the page expects. */
async function hasty() {
  const { page, problems, close } = await openPage({ hash: '#w=&z=m' });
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

  const run = await archive(page, async () => {
    await page.click('#download');
    await page.click('label:has(input[value=l])');
  });
  check('a download survives a change of size', run.name === 'marbleduct-olga-s.zip', run.name);
  const piece = await objects(page, async () => {
    await page.evaluate(() => document.getElementById('test-piece')?.click());
    await page.click('label:has(input[value=m])');
  });
  check('so does the test piece', piece.name === 'marbleduct-test-piece-16mm.3mf', piece);
  await playable(page);
  const tip = (await status(page)) ?? '';
  check('the hint for the test piece stays', /slide into the one with the switch/.test(tip), tip);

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
    hash: '#w=offline&z=s',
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
      { timeout: 40_000 },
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

/** A finger that moves over the run, from the middle of its window. */
async function swipe(page: Page, dx: number, dy: number) {
  const session = await page.context().newCDPSession(page);
  await session.send('Input.synthesizeScrollGesture', {
    x: 190 - dx / 2,
    y: dy ? 420 : 160,
    xDistance: dx,
    yDistance: dy,
    speed: 1600,
    preventFling: true,
    gestureSourceType: 'touch',
  });
  await session.detach();
  await page.waitForTimeout(500);
}

/** On phones the run has the first window to itself, and the page scrolls under it. */
async function scrolling() {
  const { page, problems, close } = await openPage({
    hash: '#w=marbleduct&z=s',
    width: 390,
    height: 664,
    touch: true,
  });
  await playable(page);
  await page.waitForTimeout(600);
  const look = () =>
    page.evaluate(() => {
      const { stage } = (window as any).marbleduct;
      const from = stage.camera.position.clone().sub(stage.controls.target);
      const { x, y, z } = from;
      const seen = stage.outline(from.normalize(), stage.whole, true);
      const { low, high, left, right } = seen;
      const { top, bottom } = stage.insets;
      const run = ((high - low) / 2) * stage.height;
      return {
        at: Math.round(scrollY),
        turn: Math.atan2(y, x),
        tilt: Math.atan2(z, Math.hypot(x, y)),
        zoom: Math.hypot(x, y, z) / stage.whole,
        run,
        // How much of the free room it fills, in the direction in which it fits tighter.
        fills: Math.max(
          run / (stage.height - top - bottom),
          (((right - left) / 2) * stage.height) / innerWidth,
        ),
        scene: document.getElementById('scene')?.offsetHeight ?? 0,
        drop: document.getElementById('drop')?.getBoundingClientRect().top ?? 0,
      };
    });
  const start = await look();
  check('the run fills most of the first window', start.run > 0.55 * 664, start);
  const steps = [];
  for (const y of [60, 120, 190, 280, 360, 9999]) {
    await page.evaluate((y) => scrollTo(0, y), y);
    await page.waitForTimeout(150);
    steps.push(await look());
  }
  check(
    'on the way down it fills the room there is',
    // A few pixels more than all of it are still inside, because there is an edge around the room.
    steps.every((s) => s.fills > 0.88 && s.fills < 1.03),
    steps,
  );
  check(
    'it only gets smaller when the controls need the room',
    steps[1].run > start.run * 0.97 && steps[5].run < start.run * 0.75,
    [start, steps],
  );
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(150);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const tall = await look();
  check('and of a tall one', tall.run > 0.45 * 844, tall);
  await page.setViewportSize({ width: 390, height: 664 });
  await page.waitForTimeout(300);
  await swipe(page, 0, -200);
  const down = await look();
  check('a finger that moves up scrolls the page', down.at > 120, down);
  check('and does not tilt the run', Math.abs(down.tilt - start.tilt) < 0.02, [start, down]);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  const before = await look();
  await swipe(page, 160, 0);
  const turned = await look();
  const angle = Math.abs(
    Math.atan2(Math.sin(turned.turn - before.turn), Math.cos(turned.turn - before.turn)),
  );
  check('one that moves sideways turns the run', turned.at === 0 && angle > 0.3, [before, turned]);
  await page.tap('#down');
  await page.waitForTimeout(1200);
  const below = await look();
  check('the arrow leads to the controls', below.scene < 300 && below.drop > below.scene, below);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(400);
  const end = await look();
  check('the small run stays at the top', end.scene === below.scene && end.run > 120, end);
  check('and the page keeps the zoom', Math.abs(end.zoom - start.zoom) < 0.02, [start, end]);

  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('#input').focus();
  await page.waitForTimeout(400);
  const word = await page.evaluate(() => ({
    scene: document.getElementById('scene')?.getBoundingClientRect().bottom ?? 0,
    top: document.getElementById('form')?.getBoundingClientRect().top ?? 0,
    end: document.getElementById('input')?.getBoundingClientRect().bottom ?? 0,
  }));
  check(
    'the word stands right below the small run, above a keyboard',
    word.top >= word.scene && word.end < word.scene + 90,
    word,
  );

  // The marble rolls into its place between its neighbours and goes under the run with them.
  await page.tap('#features article:nth-child(5) button');
  await page.waitForTimeout(1500);
  const apart = await page.evaluate(() => location.hash);
  check('a part of the text shows itself on the run', /v=apart/.test(apart), apart);
  await page.tap('#features article:nth-child(6) button');
  const rolls = await page
    .waitForFunction(() => (window as any).marbleduct.stage.stats.marbles > 0, null, {
      timeout: 6000,
    })
    .then(() => true)
    .catch(() => false);
  check('and marbles roll there as well', rolls);
  const piece = await objects(page, () => page.tap('#features-piece'));
  check(
    'saves the test piece from the page',
    piece.name === 'marbleduct-test-piece-16mm.3mf',
    piece,
  );

  await page.tap('#workshop-open');
  await page.waitForTimeout(500);
  const panel = await page.evaluate(() => ({
    top: document.getElementById('workshop')?.getBoundingClientRect().top ?? 0,
    scene: document.getElementById('scene')?.getBoundingClientRect().bottom ?? 0,
  }));
  check('the panel leaves the run free', panel.top >= panel.scene - 1, panel);
  await page.tap('#workshop .shut');
  await page.fill('#input', 'Pisa');
  await page.waitForFunction(() => location.hash.includes('w=Pisa'));
  const again = await playable(page).then(
    () => true,
    () => false,
  );
  check('a new word grows from down here', again, await status(page));
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

async function phone(width: number, height: number, locale = 'en-US', size = 's') {
  const { page, problems, close } = await openPage({
    hash: `#w=Pont+du+Gard&z=${size}`,
    width,
    height,
    scale: 3,
    locale,
    reducedMotion: true,
  });
  await playable(page);
  const name = `${width}x${height}-${locale.slice(0, 2)}-${size.slice(0, 3)}`;
  const scrolls = width < 600;
  if (scrolls) await firstWindow(page, name, width, height);
  // The longest of what the bar over the run can show.
  await page.click('label:has(input[value=build])');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `out/check-${name}.png` });
  const layout = await page.evaluate((scrolls) => {
    const out: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth) out.push('scrolls sideways');
    const small = document.getElementById('scene')?.offsetHeight ?? 0;
    const buttons = [
      ...document.querySelectorAll<HTMLElement>(
        'header button, header a, #views label, #views button, main button, main a, input#input, main select',
      ),
    ].filter((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible');
    const boxes: { id: string; r: DOMRect }[] = [];
    for (const e of buttons) {
      const id = e.id || (e.textContent ?? '');
      const below = scrolls && !e.closest('header');
      if (below) {
        // Where the page scrolls, everything is looked at in the middle of the room under the run.
        const { top, height } = e.getBoundingClientRect();
        scrollBy({ top: top + height / 2 - (small + innerHeight) / 2, behavior: 'instant' });
      }
      const r = e.getBoundingClientRect();
      if (below) {
        const seen = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!seen || !(e.contains(seen) || seen.contains(e))) out.push(`${id} is covered`);
      }
      if (r.left < 0 || r.right > innerWidth) out.push(`${id} is cut off`);
      if (!scrolls && (r.top < 0 || r.bottom > innerHeight)) out.push(`${id} is cut off`);
      if (e.matches('button:not(#drop)') && e.scrollWidth > e.clientWidth)
        out.push(`${id} is too narrow for its text`);
      if (e.matches('.throw button:not(#drop)')) {
        const text = document.createRange();
        text.selectNodeContents(e);
        if (r.width - text.getBoundingClientRect().width < 14) out.push(`${id} has no air`);
      }
      if (r.height < 24 || r.width < 24) out.push(`${id} is too small to hit`);
      boxes.push({ id, r: new DOMRect(r.x, r.y + scrollY, r.width, r.height) });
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
  }, scrolls);
  check(`fits ${name}`, layout.length === 0, layout);
  check('no complaints in the console', problems.length === 0, problems);
  await close();
}

/** What a phone shows before anybody scrolls: the run, as large as it can be, and a marble. */
async function firstWindow(page: Page, name: string, width: number, height: number) {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `out/check-${name}-first.png` });
  const first = await page.evaluate(() => {
    const { stage } = (window as any).marbleduct;
    const from = stage.camera.position.clone().sub(stage.controls.target).normalize();
    const { low, high, left, right } = stage.outline(from, stage.whole, true);
    const { top, bottom } = stage.insets;
    const run = ((high - low) / 2) * stage.height;
    const wide = ((right - left) / 2) * stage.height;
    stage.renderer.render(stage.scene, stage.view);
    const shown = document.createElement('canvas');
    const { width, height } = stage.renderer.domElement;
    Object.assign(shown, { width, height });
    const options = { willReadFrequently: true };
    const context = shown.getContext('2d', options) as CanvasRenderingContext2D;
    context.drawImage(stage.renderer.domElement, 0, 0);
    // The run is all that nothing shines through.
    let cut = 0;
    for (const x of [0, width - 1]) {
      const { data } = context.getImageData(x, 0, 1, height);
      for (let i = 3; i < data.length; i += 4) if (data[i] > 250) cut++;
    }
    const controls = document.querySelectorAll<HTMLElement>('main button, main input, main select');
    const seen = [...controls].filter((e) => {
      const { top, bottom, height } = e.getBoundingClientRect();
      return height > 0 && top < innerHeight && bottom > 0 && getComputedStyle(e).opacity !== '0';
    });
    return {
      run: run / innerHeight,
      fills: Math.max(run / (stage.height - top - bottom), wide / innerWidth),
      cut,
      seen: seen.map((e) => e.id).sort(),
    };
  });
  // This run is wider and flatter than most, so on a tall phone the sides are what stops it.
  const least = height > width * 2 ? 0.38 : 0.46;
  check(`${name}: the run comes first`, first.run >= least && first.fills > 0.9, first);
  check(`${name}: all of it can be seen`, first.cut === 0, first);
  check(`${name}: only the marble is there`, first.seen.join() === 'down,drop', first.seen);
}

/** The visits, by what they look at. */
const GROUPS: Record<string, (() => Promise<void>)[]> = {
  visit: [desktop, keyboard, newcomer],
  play: [hasty, rough, controls, scrolling],
  workshop: [views, patient, workshop, nimble],
  storeys: [storeys],
  offline: [
    () => offline('the geometry kernel', /manifold.*\.wasm/, true),
    () => offline('the generator', /generator\.worker/, false),
    () => offline('the physics engine', /physics\.worker/, false),
  ],
  english: [
    () => phone(390, 844),
    () => phone(844, 390),
    () => phone(320, 568),
    () => phone(375, 667),
    () => phone(1024, 768),
  ],
  german: [
    () => phone(390, 844, 'de-DE'),
    // With the field for the seconds.
    () => phone(390, 844, 'de-DE', 'xxl&t=5'),
    () => phone(844, 390, 'de-DE'),
    () => phone(320, 568, 'de-DE'),
    () => phone(375, 667, 'de-DE'),
    () => phone(1200, 800, 'de-DE'),
  ],
};
const wanted = process.argv.slice(2);
for (const [name, group] of Object.entries(GROUPS))
  if (wanted.length === 0 || wanted.includes(name)) {
    // Each page keeps several cores busy, so no more than two are open.
    const rest = [...group];
    const lane = async () => {
      for (let next = rest.shift(); next; next = rest.shift()) await next();
    };
    await Promise.all([lane(), lane()]);
  }
console.log(failed ? `${failed} failed` : 'All fine');
process.exit(failed ? 1 : 0);
