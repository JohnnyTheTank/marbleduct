import './style.css';
import type { SizeId } from '../core/params.ts';
import { normalizeSeed } from '../core/rng.ts';
import { TEST_MARBLES, TRIALS } from '../core/stress.ts';
import { aboutText, decimal, type Key, language, setLanguage, t } from './i18n.ts';
import { type Palette, paletteFor } from './palettes.ts';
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

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLInputElement>('input');
const status = $('status');
const download = $<HTMLButtonElement>('download');
const marble = $<HTMLSelectElement>('marble');
const sizes = document.querySelectorAll<HTMLInputElement>('input[name=size]');
const about = $<HTMLDialogElement>('about');
const playButtons = ['drop', 'rain', 'ride'].map((id) => $<HTMLButtonElement>(id));

const FIRST_WORDS = ['marbleduct'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

let stage: Stage;
try {
  stage = new Stage($<HTMLCanvasElement>('stage'));
} catch (error) {
  status.textContent = t('noWebgl');
  throw error;
}
const poster = new Poster($('word'));
const sound = new Sound();
const generator = new Worker(new URL('./generator.worker.ts', import.meta.url), { type: 'module' });
const physics = new Worker(new URL('./physics.worker.ts', import.meta.url), { type: 'module' });
const ask = (message: GeneratorRequest, transfer: Transferable[] = []) =>
  generator.postMessage(message, transfer);
const tell = (message: PhysicsRequest) => physics.postMessage(message);

let request = 0;
let palette: Palette = paletteFor(FIRST_WORDS[0]);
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

function settings(): { word: string; size: SizeId; marble: number } {
  const size = [...sizes].find((r) => r.checked)?.value ?? 'm';
  return { word: input.value.trim(), size: size as SizeId, marble: Number(marble.value) };
}

function readAddress(): void {
  const hash = new URLSearchParams(location.hash.slice(1));
  input.value = (hash.get('w') ?? FIRST_WORDS[0]).slice(0, 40);
  const size = hash.get('s') ?? (window.innerWidth < 700 ? 's' : 'm');
  for (const r of sizes) r.checked = r.value === size;
  if (![...sizes].some((r) => r.checked)) sizes[1].checked = true;
  const d = hash.get('d') ?? '16';
  marble.value = [...marble.options].some((o) => o.value === d) ? d : '16';
}

function writeAddress(): void {
  const { word, size, marble: d } = settings();
  const hash = new URLSearchParams({ w: word, s: size });
  if (d !== 16) hash.set('d', String(d));
  history.replaceState(null, '', `#${hash}`);
}

function paint(word: string): void {
  palette = paletteFor(word);
  const style = document.documentElement.style;
  style.setProperty('--ground', palette.ground);
  style.setProperty('--word', palette.word);
  style.setProperty('--ink', palette.ink);
  style.setProperty('--paper', palette.paper);
  style.setProperty('--glass', palette.marbles[0][0]);
  style.setProperty('--ribbon', palette.marbles[0][1]);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', palette.ground);
  stage.setPalette(palette);
}

function setPlayable(on: boolean): void {
  playable = on;
  for (const b of playButtons) b.disabled = !on;
  download.disabled = !on;
}

let lastKey = '';
function grow(): void {
  const { word, size, marble: d } = settings();
  if (!normalizeSeed(word)) return;
  const key = `${word}/${size}/${d}`;
  if (key === lastKey) return;
  lastKey = key;
  request++;
  proven = false;
  grown = false;
  trials = 0;
  setPlayable(false);
  tell({ type: 'clear' });
  paint(word);
  say(() => t('planning'));
  writeAddress();
  ask({ type: 'generate', id: request, word, size, marble: d });
}

function describe(): string {
  if (!current) return '';
  return t('ready', {
    length: decimal(current.length / 1000, 2),
    size: current.dimensions.map((x) => Math.ceil(x)).join(' × '),
    volume: Math.round(current.volume / 1000),
    marbles: TEST_MARBLES,
    time: decimal(firstTime, 1),
  });
}

function start(): void {
  if (!proven || !grown || playable) return;
  setPlayable(true);
  say(describe);
  tell({ type: 'drop', count: 3, every: 0.55 });
}

generator.onmessage = ({ data }: MessageEvent<GeneratorMessage>) => {
  if (data.id !== request) return;
  switch (data.type) {
    case 'planned':
      stage.showPath(data.path);
      trials = 0;
      grown = false;
      say(() => t('building', { length: decimal(data.length / 1000, 2) }));
      break;
    case 'built':
      current = data.run;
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
        say(() => t('testing', { n, of: TRIALS.length, name: t(`test_${id}`) }));
      }
      break;
    case 'rejected':
      say(() => t('rejected'));
      break;
    case 'done':
      proven = true;
      start();
      break;
    case 'file': {
      const url = URL.createObjectURL(
        new Blob([data.data as Uint8Array<ArrayBuffer>], { type: 'model/3mf' }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = data.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (data.what === 'testpiece') {
        say(() => t('savedPiece'));
        break;
      }
      download.disabled = !playable;
      say(() => t(current?.forks.length ? 'savedFlipper' : 'saved'));
      break;
    }
    case 'failed':
      lastKey = '';
      console.error(data.message);
      say(() => t('failed'));
      break;
  }
};

physics.onmessage = ({ data }: MessageEvent<PhysicsMessage>) => {
  if (data.run !== physicsRun) return;
  stage.pushFrames(data.frames);
  sound.update(data.hits, data.rolling);
};

stage.onGrown = () => {
  grown = true;
  start();
};

const drop = (count = 1, every = 0.12) => {
  if (playable) tell({ type: 'drop', count, every });
};

$('drop').addEventListener('click', () => drop());
$('rain').addEventListener('click', () => drop(60, 0.09));
const ride = $('ride');
ride.addEventListener('click', () => {
  if (stage.isRiding) {
    stage.endRide();
    return;
  }
  stage.ride();
  ride.setAttribute('aria-pressed', 'true');
  document.body.classList.add('riding');
  drop();
});
stage.onNear = (near) => document.body.classList.toggle('near', near);
stage.onRideEnd = () => {
  ride.setAttribute('aria-pressed', 'false');
  document.body.classList.remove('riding');
};

download.addEventListener('click', async () => {
  download.disabled = true;
  const thumbnail = await stage.snapshot();
  ask({ type: 'export', id: request, colors: [palette.run, palette.sign], thumbnail }, [
    thumbnail.buffer as ArrayBuffer,
  ]);
});

$('test-piece').addEventListener('click', () => {
  const { marble: d } = settings();
  ask({ type: 'testpiece', id: request, marble: d, color: palette.run });
  about.close();
});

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
$('surprise').addEventListener('click', () => {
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
for (const r of sizes) r.addEventListener('change', grow);
marble.addEventListener('change', grow);

window.addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || about.open) return;
  const target = event.target as HTMLElement;
  if (event.key === 'Escape' && stage.isRiding) stage.endRide();
  if (target.closest('input, select')) return;
  if (event.key === ' ') {
    // On a button, the space bar presses it.
    if (target.closest('button')) return;
    event.preventDefault();
    drop();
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
  const right = beside ? main.offsetWidth : 0;
  const bottom = beside ? 0 : main.offsetHeight * (wide ? 0.86 : 1.02);
  stage.resize(window.innerWidth, window.innerHeight, { top, bottom, left: 0, right });
  document.documentElement.style.setProperty('--top', `${top}px`);
  document.documentElement.style.setProperty('--bottom', `${bottom}px`);
  document.documentElement.style.setProperty('--right', `${right}px`);
  poster.fit();
}
window.addEventListener('resize', layout);

const applyCalm = () => {
  stage.calm = calm.matches;
};
calm.addEventListener('change', applyCalm);

document.addEventListener('visibilitychange', () => {
  tell({ type: 'pause', paused: document.hidden });
  if (document.hidden && sound.enabled) $('sound').click();
});

applyCalm();
readAddress();
translate();
setPlayable(false);
paint(input.value);
layout();
poster.set(input.value.trim());
document.fonts.ready.then(() => poster.fit());
grow();

// For measuring and filming, see scripts/.
Object.assign(window, { marbleduct: { stage, drop, isPlayable: () => playable } });
