import './style.css';
import { FLIPPER, LETTERS, paint as shareColours } from '../core/paint.ts';
import type { SizeId } from '../core/params.ts';
import { normalizeSeed } from '../core/rng.ts';
import { TEST_MARBLES, TRIALS } from '../core/stress.ts';
import { aboutText, decimal, type Key, language, setLanguage, t } from './i18n.ts';
import { type Look, PLAIN, readLook, spoolsOf, writeLook } from './look.ts';
import { type Palette, pageFor, paletteFor } from './palettes.ts';
import { drawPicture } from './picture.ts';
import { Poster } from './poster.ts';
import type {
  GeneratorMessage,
  GeneratorRequest,
  PhysicsMessage,
  PhysicsRequest,
  RunSummary,
} from './protocol.ts';
import { Sound } from './sound.ts';
import { Stage } from './stage.ts';
import { surprise } from './words.ts';
import { partsOf, Workshop } from './workshop.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLInputElement>('input');
const status = $('status');
const download = $<HTMLButtonElement>('download');
const picture = $<HTMLButtonElement>('picture');
const marble = $<HTMLSelectElement>('marble');
const sizes = document.querySelectorAll<HTMLInputElement>('input[name=size]');
const about = $<HTMLDialogElement>('about');
const playButtons = ['drop', 'rain', 'ride', 'pause', 'stop', 'restart'].map((id) =>
  $<HTMLButtonElement>(id),
);

const FIRST_WORD = 'marbleduct';
/** Marbles, and seconds between two of them: slow enough to follow each one with the eyes. */
const RAIN = { count: 60, every: 0.6 };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let stage: Stage;
try {
  stage = new Stage($<HTMLCanvasElement>('stage'));
} catch (error) {
  status.textContent = t('noWebgl');
  throw error;
}
const poster = new Poster($('word'));
const workshop = new Workshop($('workshop'));
const sound = new Sound();
const generator = new Worker(new URL('./generator.worker.ts', import.meta.url), { type: 'module' });
const physics = new Worker(new URL('./physics.worker.ts', import.meta.url), { type: 'module' });
const ask = (message: GeneratorRequest, transfer: Transferable[] = []) =>
  generator.postMessage(message, transfer);
const tell = (message: PhysicsRequest) => physics.postMessage(message);

let request = 0;
let palette: Palette = paletteFor(FIRST_WORD);
let look: Look = PLAIN;
/** The colour of every slot of the run on the page. */
let tints: string[] = [];
let current: RunSummary | null = null;
let firstTime = 0;
let trials = 0;
let proven = false;
let grown = false;
let playable = false;
let physicsRun = 0;
let state: () => string = () => '';

const say = (next: () => string) => {
  state = next;
  status.textContent = next();
};

/** A hint that stays until the next run, whatever the workers report in the meantime. */
let hint = false;
const report = (next: () => string) => {
  if (!hint) say(next);
};

function settings(): { word: string; size: SizeId; marble: number } {
  const size = [...sizes].find((r) => r.checked)?.value ?? 'm';
  return { word: input.value.trim(), size: size as SizeId, marble: Number(marble.value) };
}

function readAddress(): void {
  const hash = new URLSearchParams(location.hash.slice(1));
  const word = (hash.get('w') ?? '').slice(0, 40);
  input.value = normalizeSeed(word) ? word : FIRST_WORD;
  const size = hash.get('s') ?? (window.innerWidth < 700 ? 's' : 'm');
  for (const r of sizes) r.checked = r.value === size;
  if (![...sizes].some((r) => r.checked)) sizes[1].checked = true;
  const d = hash.get('d') ?? '16';
  marble.value = [...marble.options].some((o) => o.value === d) ? d : '16';
  look = readLook(hash);
}

function writeAddress(): void {
  const { word, size, marble: d } = settings();
  const hash = new URLSearchParams({ w: word, s: size });
  if (d !== 16) hash.set('d', String(d));
  writeLook(look, hash);
  history.replaceState(null, '', `#${hash}`);
}

/** The word whose colours are on the page. */
let painted = FIRST_WORD;

function paint(word: string): void {
  painted = word;
  // Chosen spools stay whatever the word is, and the page makes room for them.
  const spools = spoolsOf(look, paletteFor(word));
  const hexes = spools.map((s) => s.hex);
  palette = look.spools ? pageFor(word, hexes) : paletteFor(word);
  const style = document.documentElement.style;
  style.setProperty('--ground', palette.ground);
  style.setProperty('--word', palette.word);
  style.setProperty('--ink', palette.ink);
  style.setProperty('--paper', palette.paper);
  style.setProperty('--glass', palette.marbles[0][0]);
  style.setProperty('--ribbon', palette.marbles[0][1]);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', palette.ground);
  stage.setPalette(palette);
  document.querySelector('#workshop-open .dots')?.replaceChildren(
    ...hexes.map((hex) => {
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.setProperty('--dot', hex);
      return dot;
    }),
  );
  colour();
}

/** Shares the colours out to the parts of the run. */
function colour(): void {
  const spools = spoolsOf(look, paletteFor(painted));
  const hexes = spools.map((s) => s.hex);
  const zones = current?.zones ?? [];
  const numbers = shareColours(zones, hexes, look.scheme, normalizeSeed(painted), look.overrides);
  tints = numbers.map((n) => hexes[n]);
  stage.setTints(tints);
  const extras = { letters: current?.letters ?? false, flipper: (current?.forks.length ?? 0) > 0 };
  workshop.show({ look, spools, parts: partsOf(zones, extras, numbers) });
}

function setPlayable(on: boolean): void {
  playable = on;
  for (const b of playButtons) b.disabled = !on;
  download.disabled = !on;
  picture.disabled = !on;
}

/** Takes all marbles off the run, those included that the physics already knows about. */
function sweep(): void {
  physicsRun++;
  tell({ type: 'clear' });
  stage.clearMarbles();
}

function setPaused(on: boolean): void {
  stage.paused = on;
  const button = $('pause');
  button.dataset.t = on ? 'resume' : 'pause';
  button.textContent = t(on ? 'resume' : 'pause');
}

/** What was thrown in last, for the restart. */
let last = { count: 1, every: 0.12, along: false };

function play(count = 1, every = 0.12, along = false): void {
  if (!playable) return;
  last = { count, every, along };
  setPaused(false);
  if (along) {
    stage.startRide();
    $('ride').setAttribute('aria-pressed', 'true');
    document.body.classList.add('riding');
  }
  tell({ type: 'drop', count, every });
}

let lastKey = '';
function grow(): void {
  const { word, size, marble: d } = settings();
  if (broken || !normalizeSeed(word)) return;
  const key = `${word}/${size}/${d}`;
  if (key === lastKey) return;
  // Parts that were painted by hand belong to the run they were painted on.
  if (lastKey) look = { ...look, overrides: {} };
  lastKey = key;
  request++;
  hint = false;
  proven = false;
  grown = false;
  trials = 0;
  setPlayable(false);
  setPaused(false);
  sweep();
  paint(word);
  say(() => t('planning'));
  writeAddress();
  ask({ type: 'generate', id: request, word, size, marble: d });
}

function describe(): string {
  if (!current) return '';
  const { missing } = current;
  const ready = t('ready', {
    length: decimal(current.length / 1000, 2),
    size: current.dimensions.map((x) => Math.ceil(x)).join(' × '),
    grams: Math.round(current.print.grams / 5) * 5,
    hours: Math.round(current.print.hours),
    marbles: TEST_MARBLES,
    time: decimal(firstTime, 1),
  });
  if (missing.length === 0) return ready;
  return `${ready} ${t('missing', { letters: missing.slice(0, 6).join(' ') })}`;
}

function start(): void {
  if (!proven || !grown || playable) return;
  setPlayable(true);
  exporting = false;
  report(describe);
  play(3, 0.55);
}

function save(name: string, data: Blob): void {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

let broken = false;
function giveUp(message: string): void {
  console.error(message);
  broken = true;
  setPlayable(false);
  say(() => t('broken'));
}
for (const worker of [generator, physics])
  worker.onerror = (event) => giveUp(event.message || 'A worker could not be loaded.');

generator.onmessage = ({ data }: MessageEvent<GeneratorMessage>) => {
  if (broken) return;
  if (data.type === 'file' && data.what !== 'testpiece') exporting = false;
  // A file that was asked for is saved, even if the page has moved on to another run.
  if (data.type === 'file')
    save(data.name, new Blob([data.data as Uint8Array<ArrayBuffer>], { type: 'model/3mf' }));
  if (data.type === 'file' && data.what === 'testpiece') {
    say(() => t('savedPiece'));
    hint = true;
    return;
  }
  if (data.id !== request) return;
  switch (data.type) {
    case 'planned':
      stage.showPath(data.path);
      trials = 0;
      grown = false;
      report(() => t('building', { length: decimal(data.length / 1000, 2) }));
      break;
    case 'built':
      current = data.run;
      colour();
      stage.showRun({ mesh: data.render, flipper: data.flipper, sky: data.sky, run: data.run });
      tell({ type: 'load', mesh: data.mesh, run: data.run });
      physicsRun++;
      break;
    case 'trial':
      if (trials === 0) firstTime = data.trial.time;
      trials++;
      if (trials < TRIALS.length) {
        const { id } = TRIALS[trials];
        const n = trials + 1;
        report(() => t('testing', { n, of: TRIALS.length, name: t(`test_${id}`) }));
      }
      break;
    case 'rejected':
      report(() => t('rejected'));
      break;
    case 'done':
      proven = true;
      start();
      break;
    case 'file':
      say(() => t(current?.forks.length ? 'savedFlipper' : 'saved'));
      break;
    case 'failed':
      lastKey = '';
      if (data.broken) {
        // The next word tries to load it again.
        console.error(data.message);
        say(() => t('broken'));
        break;
      }
      console.error(data.message);
      say(() => t('failed'));
      break;
  }
};

physics.onmessage = ({ data }: MessageEvent<PhysicsMessage>) => {
  if (data.run !== physicsRun) return;
  stage.pushFrames(data.frames);
};

stage.onAdvance = (now, until) => tell({ type: 'advance', now, until });
stage.onHear = (hits, rolling) => sound.update(hits, rolling);

stage.onGrown = () => {
  grown = true;
  start();
};

$('drop').addEventListener('click', () => play());
$('rain').addEventListener('click', () => play(RAIN.count, RAIN.every));
$('ride').addEventListener('click', () => {
  if (stage.isRiding) stage.endRide();
  else play(1, 0.12, true);
});
$('pause').addEventListener('click', () => setPaused(!stage.paused));
$('stop').addEventListener('click', () => {
  setPaused(false);
  sweep();
  stage.endRide();
});
$('restart').addEventListener('click', () => {
  sweep();
  play(last.count, last.every, last.along || stage.isRiding);
});
stage.onNear = (near) => document.body.classList.toggle('near', near);
stage.onRideEnd = () => {
  $('ride').setAttribute('aria-pressed', 'false');
  document.body.classList.remove('riding');
};

// The buttons stay enabled meanwhile: a disabled one would lose the focus of the keyboard.
let exporting = false;
download.addEventListener('click', async () => {
  if (exporting) return;
  exporting = true;
  // Whatever changes while the picture is taken, the file is the run of this moment.
  const id = request;
  const colors: [string, string] = [tints[0], tints[LETTERS]];
  const thumbnail = await stage.snapshot();
  ask({ type: 'export', id, colors, thumbnail }, [thumbnail.buffer as ArrayBuffer]);
});

let drawing = false;
const noPicture = () => t('noPicture');
picture.addEventListener('click', async () => {
  if (drawing || !current) return;
  drawing = true;
  try {
    const { name, data } = await drawPicture(stage, poster, current, palette);
    save(name, data);
    if (state === noPicture) say(describe);
  } catch (error) {
    console.error(error);
    say(noPicture);
  } finally {
    drawing = false;
  }
});

$('test-piece').addEventListener('click', () => {
  const { marble: d } = settings();
  ask({ type: 'testpiece', id: request, marble: d, color: tints[FLIPPER] });
  about.close();
});

workshop.onChange = (next) => {
  look = next;
  writeAddress();
  paint(painted);
};
workshop.onPoint = (slot) => stage.highlight(slot);
workshop.onToggle = (open) => {
  $('workshop-open').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('working', open);
  layout();
  if (!open) $('workshop-open').focus({ preventScroll: true });
};
$('workshop-open').addEventListener('click', () => workshop.toggle());
stage.onPick = (slot) => {
  if (workshop.isOpen) workshop.pick(slot);
};

$('sound').addEventListener('click', async ({ currentTarget }) => {
  const button = currentTarget as HTMLElement;
  button.setAttribute('aria-pressed', String(await sound.toggle()));
});

let typing = 0;
input.addEventListener('input', () => {
  poster.set(input.value.trim());
  clearTimeout(typing);
  typing = window.setTimeout(grow, 420);
});
$('new-run').addEventListener('click', () => {
  clearTimeout(typing);
  input.value = surprise(language(), input.value);
  poster.set(input.value);
  grow();
});
$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(typing);
  grow();
  input.blur();
});
/** Sizes change the run on the page. Without a word in the field, that is the last one. */
function resize(): void {
  if (!normalizeSeed(input.value)) {
    input.value = current?.word ?? FIRST_WORD;
    poster.set(input.value);
  }
  grow();
}
for (const r of sizes) r.addEventListener('change', resize);
let byPointer = false;
window.addEventListener('pointerdown', () => {
  byPointer = true;
});
marble.addEventListener('change', () => {
  // Chosen with the mouse, the list has done its job; the arrow keys still need the focus.
  if (byPointer) marble.blur();
  resize();
});

window.addEventListener('keydown', (event) => {
  byPointer = false;
  if (event.ctrlKey || event.metaKey || event.altKey || about.open) return;
  const target = event.target as HTMLElement;
  if (event.key === 'Escape' && stage.isRiding) stage.endRide();
  if (target === input || target === marble) return;
  if (event.key === ' ') {
    // On a button, the space bar presses it.
    if (target.closest('button')) return;
    event.preventDefault();
    play();
  } else if (event.key.length === 1) {
    // Typing anywhere starts a new word.
    input.value = '';
    input.focus();
  }
});

window.addEventListener('hashchange', () => {
  readAddress();
  poster.set(input.value.trim());
  grow();
});

function translate(): void {
  document.documentElement.lang = language();
  for (const element of document.querySelectorAll<HTMLElement>('[data-t]'))
    element.textContent = t(element.dataset.t as Key);
  $('about-text').replaceChildren(
    ...aboutText().map((text) => {
      const p = document.createElement('p');
      p.textContent = text;
      return p;
    }),
  );
  status.textContent = state();
  if (current) colour();
}
$('language').addEventListener('click', () => {
  setLanguage(language() === 'de' ? 'en' : 'de');
  translate();
});

$('about-open').addEventListener('click', () => about.showModal());
about.addEventListener('click', (event) => {
  if (event.target === about) about.close();
});

/** Same as in the styles: the controls stand beside the run instead of below it. */
const sideways = matchMedia('(max-height: 560px) and (min-width: 600px)');

function layout(): void {
  const header = document.querySelector('header') as HTMLElement;
  const main = document.querySelector('main') as HTMLElement;
  const wide = window.innerWidth > 1080;
  const top = header.offsetHeight * 0.7;
  const beside = sideways.matches;
  const panel = $('workshop');
  // The panel stands beside the run, on phones below it.
  const below = panel.offsetWidth > window.innerWidth * 0.9;
  const right = Math.max(beside ? main.offsetWidth : 0, below ? 0 : panel.offsetWidth);
  const covered = below ? panel.offsetHeight : 0;
  document.documentElement.style.setProperty('--panel', `${below ? 0 : panel.offsetWidth}px`);
  const bottom = beside ? 0 : Math.max(covered, main.offsetHeight * (wide ? 0.86 : 1.02));
  stage.resize(window.innerWidth, window.innerHeight, { top, bottom, left: 0, right });
  document.documentElement.style.setProperty('--top', `${top}px`);
  document.documentElement.style.setProperty('--bottom', `${bottom}px`);
  document.documentElement.style.setProperty('--right', `${right}px`);
  // On the ride the rest of the controls is hidden, so these move down and leave the marble free.
  const controls = document.querySelector('.play') as HTMLElement;
  const room = main.offsetHeight - Number.parseFloat(getComputedStyle(main).paddingBottom);
  const down = room - controls.offsetTop - controls.offsetHeight;
  document.documentElement.style.setProperty('--down', `${down}px`);
  poster.show();
}
window.addEventListener('resize', layout);
// The text of the status can take more lines than there was room for.
new ResizeObserver(layout).observe(document.querySelector('main') as HTMLElement);

const applyCalm = () => {
  stage.calm = calm.matches;
};
calm.addEventListener('change', applyCalm);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && sound.enabled) $('sound').click();
});

applyCalm();
readAddress();
translate();
setPlayable(false);
paint(input.value);
layout();
poster.set(input.value.trim());
// Each part of the alphabet is a file of its own, loaded with the first word that needs it.
document.fonts.addEventListener('loadingdone', () => poster.show());
grow();

// For measuring and filming, see scripts/.
Object.assign(window, { marbleduct: { stage, drop: play, isPlayable: () => playable } });
