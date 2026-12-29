import './style.css';
import { listOf, stepsOf, titlesOf } from '../core/guide.ts';
import { FLIPPER, paint as shareColours } from '../core/paint.ts';
import {
  SECONDS,
  type SizeId,
  secondsWithin,
  sizeName,
  storeysFor,
  USUAL,
} from '../core/params.ts';
import { type Print, stripeHeights } from '../core/prints.ts';
import { normalizeSeed } from '../core/rng.ts';
import { TEST_MARBLES, TRIALS } from '../core/stress.ts';
import { aboutHeads, aboutText, decimal, type Key, language, setLanguage, t } from './i18n.ts';
import {
  type Look,
  PLAIN,
  readLook,
  readSize,
  spoolsOf,
  stockOf,
  writeLook,
  writeSize,
} from './look.ts';
import { mix, surprises } from './mix.ts';
import { type Palette, pageFor, paletteFor } from './palettes.ts';
import { drawPicture } from './picture.ts';
import { Poster } from './poster.ts';
import type {
  Floor,
  GeneratorMessage,
  GeneratorRequest,
  PhysicsMessage,
  PhysicsRequest,
  RunSummary,
  Wish,
} from './protocol.ts';
import { Sound } from './sound.ts';
import { Stage } from './stage.ts';
import { stars } from './stars.ts';
import { ViewBar } from './viewbar.ts';
import { arrange, type BodyInfo, VIEWS, type View, type ViewKind, WHOLE } from './views.ts';
import { surprise } from './words.ts';
import { type Bench, partsOf, Workshop } from './workshop.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLInputElement>('input');
const status = $('status');
/** The same on phones, where the status is further down on the page. */
const progress = $('progress');
const download = $<HTMLButtonElement>('download');
const picture = $<HTMLButtonElement>('picture');
const marble = $<HTMLSelectElement>('marble');
const sizes = document.querySelectorAll<HTMLInputElement>('input[name=size]');
const seconds = $<HTMLInputElement>('seconds');
const about = $<HTMLDialogElement>('about');
const playButtons = ['drop', 'rain', 'ride', 'pause', 'stop', 'restart'].map((id) =>
  $<HTMLButtonElement>(id),
);

const FIRST_WORD = 'marbleduct';
/** Marbles, and seconds between two of them: slow enough to follow each one with the eyes. */
const RAIN = { count: 60, every: 0.6 };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Same as in the styles: the page scrolls, and the run has the first window to itself. */
const phone = matchMedia('(max-width: 599px)');

let stage: Stage;
try {
  stage = new Stage($<HTMLCanvasElement>('stage'));
} catch (error) {
  status.textContent = progress.textContent = t('noWebgl');
  throw error;
}
const poster = new Poster($('word'));
const workshop = new Workshop($('workshop'));
const viewBar = new ViewBar($('views'), WHOLE);
const sound = new Sound();
const generator = new Worker(new URL('./generator.worker.ts', import.meta.url), { type: 'module' });
const physics = new Worker(new URL('./physics.worker.ts', import.meta.url), { type: 'module' });
const ask = (message: GeneratorRequest, transfer: Transferable[] = []) =>
  generator.postMessage(message, transfer);
const tell = (message: PhysicsRequest) => physics.postMessage(message);

let request = 0;
/** Counts the wishes for colours and prints. Only the answer to the last one counts. */
let turn = 0;
let palette: Palette = paletteFor(FIRST_WORD);
let look: Look = PLAIN;
/** The colour of every slot of the run on the page. */
let tints: string[] = [];
let current: RunSummary | null = null;
/** The parts of the run on the page, and how they are printed once that is worked out. */
let bodies: BodyInfo[] = [];
let prints: Print[] | null = null;
let costs: Bench['costs'] = null;
let notice: Key | null = null;
let view: View = WHOLE;
let firstTime = 0;
let trials = 0;
let proven = false;
let grown = false;
let playable = false;
let physicsRun = 0;
let state: () => string = () => '';

const say = (next: () => string) => {
  state = next;
  status.textContent = progress.textContent = next();
};

/** A hint that stays until the next run, whatever the workers report in the meantime. */
let hint = false;
const report = (next: () => string) => {
  if (!hint) say(next);
};

interface Settings {
  word: string;
  size: SizeId;
  /** Only size XXL goes by it. */
  seconds: number;
  marble: number;
}

function settings(): Settings {
  const size = ([...sizes].find((r) => r.checked)?.value ?? USUAL.size) as SizeId;
  const time = seconds.value ? secondsWithin(seconds.valueAsNumber) : SECONDS.usual;
  return { word: input.value.trim(), size, seconds: time, marble: Number(marble.value) };
}

/** How runs of the other sizes are printed, while size XXL is chosen. */
let otherwise: Look['making']['mode'] | null = null;

/** Size XXL has a field for its time, and there is only one way to print it. */
function suit(): void {
  const { size } = settings();
  const { mode } = look.making;
  $('time').hidden = size !== 'xxl';
  if (size === 'xxl' && mode !== 'parts') {
    otherwise = mode;
    look = { ...look, making: { ...look.making, mode: 'parts' } };
  } else if (size !== 'xxl' && otherwise) {
    look = { ...look, making: { ...look.making, mode: otherwise } };
    otherwise = null;
  }
}

function readAddress(): void {
  const hash = new URLSearchParams(location.hash.slice(1));
  const word = (hash.get('w') ?? '').slice(0, 40);
  input.value = normalizeSeed(word) ? word : FIRST_WORD;
  const { size, seconds: time } = readSize(hash);
  for (const r of sizes) r.checked = r.value === size;
  seconds.value = String(time);
  const d = hash.get('d') ?? '16';
  marble.value = [...marble.options].some((o) => o.value === d) ? d : '16';
  look = readLook(hash);
  otherwise = null;
  // Who comes without a link gets colours that nobody else has.
  if (!hash.has('w')) look = { ...look, spools: mix(look.count, []) };
  suit();
  // A run in one piece has nothing to take apart.
  const views = look.making.mode === 'parts' ? VIEWS : (['whole', 'beds'] as const);
  view = { ...WHOLE, kind: views.find((v) => v === hash.get('v')) ?? 'whole' };
}

function writeAddress(): void {
  const { size, seconds: time, marble: d } = settings();
  // The field may be empty or on its way to another word.
  const hash = new URLSearchParams({ w: painted });
  writeSize(size, time, hash);
  if (d !== 16) hash.set('d', String(d));
  writeLook(look, hash);
  if (view.kind !== 'whole') hash.set('v', view.kind);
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
  refresh();
}

const wish = (): Wish => {
  const { scheme, overrides, making } = look;
  const spools = spoolsOf(look, paletteFor(painted)).map((s) => s.code);
  return { making, spools, scheme, overrides };
};

const topOfRun = () => bodies[0]?.max[2] ?? current?.max[2] ?? 100;

/** Whether the run that is shown makes room for the next one. */
let leaving = false;

/** Shares the colours out to the parts of the run. */
function colour(shown: Look = look): number[] {
  const spools = spoolsOf(shown, paletteFor(painted));
  const hexes = spools.map((s) => s.hex);
  const zones = current?.zones ?? [];
  const numbers = shareColours(zones, hexes, shown.scheme, painted, shown.overrides);
  const striped = shown.making.mode === 'stripes';
  tints = numbers.map((n) => hexes[striped ? 0 : n]);
  stage.setTints(tints, leaving);
  if (leaving) return numbers;
  const heights = striped ? stripeHeights(shown.making, hexes.length, topOfRun()) : [];
  stage.setStripes(heights.map((z, i) => ({ z, hex: hexes[i + 1] })));
  return numbers;
}

/** Brings the panel up to date with everything that is known by now. */
function refresh(): void {
  const numbers = colour();
  const xxl = settings().size === 'xxl';
  const storeys = bodies.some((b) => b.storey !== undefined);
  const names = titles();
  const extras = {
    letters: current?.letters ?? false,
    flipper: (current?.forks.length ?? 0) > 0,
    plate: storeys
      ? ('frame' as const)
      : look.making.mode === 'parts' && look.making.base
        ? ('plate' as const)
        : null,
  };
  workshop.show({
    look,
    spools: spoolsOf(look, paletteFor(painted)),
    stock: stockOf(look, paletteFor(painted)),
    parts: partsOf(current?.zones ?? [], extras, numbers, (zone) => {
      const i = storeys ? bodies.findIndex((b) => b.zones.includes(zone)) : -1;
      return names[i] ?? null;
    }),
    top: topOfRun(),
    prints,
    costs,
    contents: ({ items }) =>
      listOf(
        items.map((x) => x.body),
        bodies,
        names,
        language(),
      ),
    slots: bodies.map((b) => b.slots),
    mixed: shelved.length > 0,
    surprise: surprises.colours,
    xxl,
    storeys: xxl && storeysFor(settings().seconds) > 1,
    notice,
  });
  showViews();
  const several = (prints?.length ?? (look.making.mode === 'parts' ? 2 : 1)) > 1;
  download.dataset.t = several ? 'downloadAll' : 'download';
  download.textContent = t(several ? 'downloadAll' : 'download');
  download.disabled = !playable || !prints;
}

const titles = () => {
  const zones = (current?.zones ?? []).map((kind) => ({ kind }));
  return titlesOf(bodies, zones, language());
};
const steps = () => stepsOf(bodies, titles(), language());

/** Views in which there is something to see. A run in one piece has nothing to take apart. */
function possible(): ViewKind[] {
  if (!grown || bodies.length === 0) return ['whole'];
  const parts = look.making.mode === 'parts';
  return VIEWS.filter((v) => v === 'whole' || v === 'beds' || parts);
}

function showViews(): void {
  const { offsetHeight } = $('views');
  document.body.classList.toggle(
    'viewing',
    view.kind !== 'whole' && possible().includes(view.kind),
  );
  viewBar.show(view, possible(), bodies.length > 0 ? steps() : []);
  showFeatures();
  if ($('views').offsetHeight !== offsetHeight) layout();
}

/** What waits until the run is there with every part in its place. */
let afterwards: (() => void) | null = null;
/** The first marbles of a run come by themselves, as soon as it can be seen in one piece. */
let greeted = false;
const GREETING = { count: 3, every: 0.55 };
/** Between the last part and the first marble there is a moment to look at the run, in ms. */
const MOMENT = 350;

/** Lets go what waited for the run to be put together. */
function assembled(): void {
  if (!playable || !stage.together) return;
  if (!greeted) afterwards ??= () => play(GREETING.count, GREETING.every);
  if (!afterwards) return;
  setTimeout(() => {
    if (!playable || !stage.together) return;
    const next = afterwards;
    afterwards = null;
    next?.();
  }, MOMENT);
}

/** Shows the run the way it was chosen, as soon as that is possible. */
function present(how: { seconds?: number; soft?: boolean } = {}): void {
  if (!grown) return;
  const able = possible().includes(view.kind);
  if (!able || view.kind === 'whole') {
    stage.arrange(null, how);
    return;
  }
  // The beds of the last wish stay until the new ones are known.
  if (view.kind === 'beds' && !prints) return;
  const next = arrange(view, bodies, prints ?? [], look.making.bed, steps(), stage.wide);
  const seconds = view.kind === 'build' ? 0.8 : 1.2;
  stage.arrange(next, { seconds, ...how, flat: view.kind === 'beds' });
}

function changeView(next: View, dragged = false): void {
  const leaving = view.kind === 'whole' && next.kind !== 'whole';
  view = next;
  if (leaving) {
    setPaused(false);
    sweep();
  }
  afterwards = null;
  present(dragged ? { seconds: 0.35, soft: true } : {});
  showViews();
  writeAddress();
  layout();
}

function setPlayable(on: boolean): void {
  playable = on;
  for (const b of playButtons) b.disabled = !on;
  picture.disabled = !on;
  document.body.classList.toggle('waiting', !on);
  showFeatures();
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
  greeted = true;
  // No marble without a run: it is put together first.
  if (view.kind !== 'whole') changeView({ ...view, kind: 'whole' });
  if (!stage.together) {
    afterwards = () => play(count, every, along);
    return;
  }
  last = { count, every, along };
  setPaused(false);
  if (along) {
    stage.startRide();
    $('ride').setAttribute('aria-pressed', 'true');
    document.body.classList.add('riding');
    // The ride takes the whole window.
    if (phone.matches) scrollPage(0);
    share();
  }
  tell({ type: 'drop', count, every });
}

/** Colours from before the last mixes, the newest at the end. */
const shelved: Look['spools'][] = [];
/** The look with colours by chance. */
function mixed(): Look {
  const before = stockOf(look, paletteFor(painted));
  shelved.push(look.spools);
  return { ...look, spools: mix(look.count, before) };
}

let lastKey = '';
let lastWord = '';
/**
 * Grows the run for what is in the field, unless it is there already. A new word brings new colours,
 * but what a link has `given` stays.
 */
function grow(given = false): boolean {
  const { word, size, seconds: time, marble: d } = settings();
  if (broken || !normalizeSeed(word)) return false;
  const key = `${word}/${size === 'xxl' ? sizeName(size, time) : size}/${d}`;
  if (key === lastKey) return false;
  // Parts that were painted by hand belong to the run they were painted on.
  if (lastKey && !given)
    look = { ...look, overrides: {}, making: { ...look.making, stripes: null } };
  const seed = normalizeSeed(word);
  if (!given && lastWord && seed !== lastWord && surprises.colours) look = mixed();
  lastWord = seed;
  suit();
  lastKey = key;
  request++;
  turn++;
  bodies = [];
  prints = null;
  costs = null;
  notice = null;
  held = null;
  afterwards = null;
  greeted = false;
  hint = false;
  proven = false;
  grown = false;
  trials = 0;
  setPlayable(false);
  setPaused(false);
  sweep();
  leaving = true;
  paint(word);
  const of = size === 'xxl' ? storeysFor(time) : 1;
  say(() => onFloor(of > 1 ? { n: 0, of } : undefined, t('planning')));
  writeAddress();
  ask({ type: 'generate', id: request, turn, word, size, seconds: time, marble: d, wish: wish() });
  return true;
}

function describe(): string {
  if (!current) return '';
  if (!costs) return t(notice ?? 'waiting');
  const { missing } = current;
  const cost = costs[look.making.mode];
  const ready = t('ready', {
    length: decimal(current.length / 1000, 2),
    size: current.dimensions.map((x) => Math.ceil(x)).join(' × '),
    prints: cost.prints === 1 ? t('onePrint') : t('prints', { n: cost.prints }),
    grams: Math.round(cost.grams / 5) * 5,
    hours: Math.round(cost.hours),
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
  refresh();
  report(describe);
  assembled();
}

/** Asks for the same run in other colours or for another way to print it. */
function remake(): void {
  if (broken) return;
  // When the last run failed there are no parts to change, so all of it is tried again.
  if (!lastKey) {
    grow(true);
    return;
  }
  turn++;
  prints = null;
  notice = 'waiting';
  ask({ type: 'make', id: request, turn, wish: wish() });
}

type Made = Extract<GeneratorMessage, { type: 'made' }>;
/** New parts that wait for their places on the print beds. */
let held: Made | null = null;

function install(made: Made): void {
  held = null;
  bodies = made.bodies;
  const floor = Math.min(0, ...bodies.map((b) => b.min[2]));
  stage.swap(made.pieces, floor);
  present({ seconds: 0 });
  // The old parts may have been on their way back when the new ones took their places.
  assembled();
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

/** Says which storey it is about, if there are several. */
const onFloor = (storey: Floor | undefined, text: string) =>
  storey ? t('storey', { n: storey.n + 1, of: storey.of, text }) : text;

generator.onmessage = ({ data }: MessageEvent<GeneratorMessage>) => {
  if (broken) return;
  const answered = data.type === 'file' ? data.what === 'run' : data.type === 'missed';
  if (answered || (data.type === 'failed' && data.what === 'file')) exporting = false;
  // A file that was asked for is saved, even if the page has moved on to another run.
  if (data.type === 'file') {
    const type = data.name.endsWith('.zip') ? 'application/zip' : 'model/3mf';
    save(data.name, new Blob([data.data as Uint8Array<ArrayBuffer>], { type }));
  }
  if (data.type === 'file' && data.what === 'testpiece') {
    say(() => t('savedPiece'));
    hint = true;
    return;
  }
  if (data.type === 'failed' && data.what === 'file') {
    console.error(data.message);
    say(() => t('noFile'));
    return;
  }
  if (data.id !== request) return;
  switch (data.type) {
    case 'storey':
      report(() => onFloor(data.storey, t('planning')));
      break;
    case 'planned':
      stage.showPath(data.path);
      trials = 0;
      grown = false;
      report(() => onFloor(data.storey, t('building', { length: decimal(data.length / 1000, 2) })));
      break;
    case 'built':
      current = data.run;
      leaving = false;
      bodies = [];
      refresh();
      stage.showRun({ pieces: data.pieces, sky: data.sky, run: data.run });
      break;
    case 'made': {
      if (!current) break;
      // The marbles on the run may arrive before its parts are exchanged.
      const soft = proven;
      tell({ type: 'load', mesh: data.mesh, run: current, soft });
      if (!soft) physicsRun++;
      if (view.kind === 'beds' && proven) held = data;
      else install(data);
      refresh();
      break;
    }
    case 'trial':
      // Several trials are under way at once and end in any order.
      if (data.trial.id === 'standard') firstTime = data.trial.time;
      trials++;
      if (trials < TRIALS.length) {
        const { id } = TRIALS[trials];
        const n = trials + 1;
        report(() =>
          onFloor(data.storey, t('testing', { n, of: TRIALS.length, name: t(`test_${id}`) })),
        );
      }
      break;
    case 'rejected':
      report(() => onFloor(data.storey, t(data.late ? 'late' : 'rejected')));
      break;
    case 'done':
      if (data.turn === turn) {
        ({ prints, costs } = data);
        notice = null;
        if (held) install(held);
        if (view.kind === 'beds') present({ seconds: playable ? 0.8 : 1.2 });
      }
      if (proven) {
        refresh();
        report(describe);
      }
      proven = true;
      start();
      break;
    case 'stuck':
      if (data.turn !== turn) break;
      notice = 'stuck';
      costs = null;
      if (held) install(held);
      refresh();
      report(describe);
      break;
    case 'file':
      say(() => t(data.name.endsWith('.zip') ? 'savedAll' : 'saved'));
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
      say(() => t(settings().size === 'xxl' ? 'failedLong' : 'failed'));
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
  present();
  showViews();
  start();
};

stage.onArranged = assembled;
viewBar.onChange = changeView;

$('drop').addEventListener('click', () => play());
$('rain').addEventListener('click', () => play(RAIN.count, RAIN.every));
$('ride').addEventListener('click', () => {
  if (stage.isRiding) stage.endRide();
  else play(1, 0.12, true);
});
$('pause').addEventListener('click', () => setPaused(!stage.paused));
$('stop').addEventListener('click', () => {
  afterwards = null;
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
  share();
};

// The buttons stay enabled meanwhile: a disabled one would lose the focus of the keyboard.
let exporting = false;
async function deliver(print: number | null): Promise<void> {
  if (exporting || !prints || !playable) return;
  exporting = true;
  // Whatever changes while the pictures are taken, the file is the run of this moment.
  const [id, now] = [request, turn];
  const apart = arrange({ ...WHOLE, kind: 'apart', far: 0.75 }, bodies, prints, 0, []);
  let thumbnail: Uint8Array = new Uint8Array();
  let picture: string | undefined;
  try {
    thumbnail = await stage.snapshot();
    if (print === null) picture = stage.photo(1280, 960, apart);
  } catch (error) {
    // The browser can take the GPU away. The files are complete without their pictures.
    console.warn(error);
  }
  const message: GeneratorRequest = {
    type: 'export',
    id,
    turn: now,
    print,
    tongue: language(),
    thumbnail,
    picture,
  };
  ask(message, [thumbnail.buffer as ArrayBuffer]);
}
download.addEventListener('click', () => deliver((prints?.length ?? 0) > 1 ? null : 0));
workshop.onDownload = deliver;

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
  about.close();
  testPiece();
});
function testPiece(): void {
  const { marble: d } = settings();
  const { making } = look;
  ask({ type: 'testpiece', id: request, marble: d, making, color: tints[FLIPPER] ?? '#ffffff' });
}
workshop.onTestPiece = testPiece;

workshop.onChange = (next) => {
  look = next;
  writeAddress();
  remake();
  paint(painted);
  if (playable) report(describe);
  if (!possible().includes(view.kind)) changeView({ ...view, kind: 'whole' });
};
const mixColours = () => workshop.onChange(mixed());
workshop.onMix = mixColours;
workshop.onSurprise = (on) => {
  surprises.colours = on;
  refresh();
};
workshop.onUnmix = () => {
  const spools = shelved.pop();
  if (spools !== undefined) workshop.onChange({ ...look, spools });
};
$('mix').addEventListener('click', mixColours);
workshop.onPreview = (next) => colour(next);
workshop.onPoint = (slots) => stage.highlight(slots);
workshop.onToggle = (open) => {
  $('workshop-open').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('working', open);
  // The panel takes the room under the small run.
  if (open && phone.matches) window.scrollTo({ top: Math.max(window.scrollY, page.way) });
  share();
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
  typing = window.setTimeout(() => grow(), 420);
});
function newRun(): void {
  clearTimeout(typing);
  input.value = surprise(language(), input.value);
  poster.set(input.value);
  grow();
}
$('new-run').addEventListener('click', newRun);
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
for (const r of sizes)
  r.addEventListener('change', () => {
    suit();
    layout();
    resize();
  });
seconds.addEventListener('input', () => {
  clearTimeout(typing);
  // A single digit may be the first of two.
  typing = window.setTimeout(resize, 700);
});
seconds.addEventListener('change', () => {
  clearTimeout(typing);
  seconds.value = String(settings().seconds);
  resize();
});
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
  // Whatever takes letters or numbers itself keeps them.
  if (target.closest('select, input:not([type=radio], [type=checkbox], [type=range])')) return;
  if (event.key === ' ') {
    // The space bar presses buttons and turns switches.
    if (target.closest('button, [type=checkbox]')) return;
    event.preventDefault();
    play();
  } else if (event.key.length === 1) {
    // Typing anywhere starts a new word.
    input.value = '';
    input.focus();
  }
});

window.addEventListener('hashchange', () => {
  const before = view;
  readAddress();
  poster.set(input.value.trim());
  if (grow(true)) return;
  // The same run in another look.
  const next = view;
  view = before;
  workshop.onChange(look);
  changeView(next);
});

/** Shows what the largest size is like. */
function tryStoreys(): void {
  for (const r of sizes) r.checked = r.value === 'xxl';
  suit();
  layout();
  resize();
}

/** What each part of the text about the page can show with the run above it. */
const SHOWN: { text: Key; act: () => void; able?: () => boolean }[][] = [
  [{ text: 'newRun', act: newRun }],
  [],
  [{ text: 'huge', act: tryStoreys }],
  [{ text: 'rain', act: () => play(RAIN.count, RAIN.every), able: () => playable }],
  [
    {
      text: 'view_apart',
      act: () => changeView({ ...view, kind: 'apart' }),
      able: () => possible().includes('apart'),
    },
  ],
  [{ text: 'drop', act: () => play(), able: () => playable }],
  [
    {
      text: 'view_beds',
      act: () => changeView({ ...view, kind: 'beds' }),
      able: () => possible().includes('beds'),
    },
  ],
];
const features = SHOWN.map((shown) => {
  const article = document.createElement('article');
  const buttons = shown.map(({ text, act }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.t = text;
    button.addEventListener('click', act);
    return button;
  });
  article.append(document.createElement('h2'), document.createElement('p'), ...buttons);
  return { article, buttons };
});
$('features').prepend(...features.map((f) => f.article));
$('features-piece').addEventListener('click', testPiece);

function showFeatures(): void {
  features.forEach(({ buttons }, i) => {
    buttons.forEach((button, j) => {
      button.disabled = !(SHOWN[i][j].able?.() ?? true);
    });
  });
}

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
  features.forEach(({ article }, i) => {
    (article.querySelector('h2') as HTMLElement).textContent = aboutHeads()[i];
    (article.querySelector('p') as HTMLElement).textContent = aboutText()[i];
  });
  for (const name of ['aria-label', 'title']) $('mix').setAttribute(name, t('mix'));
  status.textContent = progress.textContent = state();
  refresh();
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

/** The smallest window for the run on phones, as a share of the height and in pixels. */
const MINI = { share: 0.36, least: 170, most: 310 };
/** Around the small run, in pixels. */
const EDGE = 10;
/** The page on phones: heights of the canvas and of the first window, and the way to the small one. */
const page = { tall: 0, hero: 0, way: 1, head: 0, foot: 0 };

const scrollPage = (top: number) =>
  window.scrollTo({ top, behavior: calm.matches ? 'instant' : 'smooth' });
$('down').addEventListener('click', () => scrollPage(page.way));
// The keyboard of a phone takes the lower half of the window. Right below the small run there is
// room for the word, so that the new run can be seen while it is typed.
$('input').addEventListener('focus', () => {
  if (!phone.matches) return;
  const top = $('form').getBoundingClientRect().top - (page.hero - page.way) - EDGE;
  window.scrollBy({ top, behavior: 'instant' });
});

/** What a finger on the run moves: the page, or the run where the page has to stay. */
function share(): void {
  stage.scrolls = phone.matches && !stage.isRiding && !workshop.isOpen;
}

/** How the run is framed after some scrolling, from the whole window to the small one. */
function framing() {
  const { tall, hero, way, head, foot } = page;
  const gone = Math.min(way, Math.max(0, window.scrollY));
  const seen = hero - gone;
  // Name and marble leave with the page, and the run takes their room before it gets smaller.
  const top = Math.max(EDGE, head - gone);
  const below = Math.max(EDGE, foot - gone);
  const insets = { top, right: 0, bottom: tall - seen + below, left: 0 };
  return { k: gone / way, seen, free: seen - top - below, insets };
}

/** Everything that goes along with the page while it scrolls. */
function follow(): void {
  if (!phone.matches) return;
  const { k, seen, free, insets } = framing();
  stage.reframe(insets);
  // With the keyboard open, Safari shows a lower part of the window without moving what is fixed.
  // The run follows, but its window stays at the edge: that is where Safari looks for the colour
  // behind its status bar.
  const { offsetTop, scale } = window.visualViewport ?? { offsetTop: 0, scale: 1 };
  const shift = scale < 1.01 ? Math.max(0, offsetTop) : 0;
  const { style } = document.documentElement;
  style.setProperty('--shift', `${shift}px`);
  style.setProperty('--scene', `${seen + shift}px`);
  const { classList } = document.body;
  classList.toggle('scrolled', k > 0.04);
  classList.toggle('small', k > 0.5);
  classList.toggle('docked', k === 1);
  // Measuring the word anew takes too long for every step.
  const down = shift + insets.top - page.head;
  const size = Math.min(1, free / poster.height);
  $('word').style.transform = `translateY(${down}px) scale(${size})`;
}

function layoutPhone(header: HTMLElement, main: HTMLElement): void {
  const canvas = $('stage');
  const drop = $('drop');
  const hero = Number.parseFloat(getComputedStyle(main).minHeight);
  const head = header.offsetHeight;
  // On the ride the marble stands somewhere else.
  const lift = Number.parseFloat(getComputedStyle(drop).bottom);
  const bars = Number.parseFloat(getComputedStyle($('down')).marginBottom);
  const mini = Math.min(MINI.most, Math.max(MINI.least, (hero - bars) * MINI.share));
  const foot = lift ? bars + lift + drop.offsetHeight + EDGE : page.foot;
  const free = hero - head - foot;
  Object.assign(page, { tall: canvas.clientHeight, hero, way: hero - mini, head, foot });
  stage.resize(canvas.clientWidth, canvas.clientHeight, framing().insets, true);
  const { style } = document.documentElement;
  style.setProperty('--mini', `${mini}px`);
  style.setProperty('--top', `${head}px`);
  style.setProperty('--free', `${free}px`);
  poster.show();
  follow();
}

function layout(): void {
  const header = document.querySelector('header') as HTMLElement;
  const main = document.querySelector('main') as HTMLElement;
  share();
  if (phone.matches) {
    layoutPhone(header, main);
    return;
  }
  $('word').style.transform = '';
  const wide = window.innerWidth > 1080;
  const head = header.offsetHeight;
  const bar = $('views');
  document.documentElement.style.setProperty('--head', `${head * 0.86}px`);
  const top = head * 0.8 + bar.offsetHeight;
  const beside = sideways.matches;
  const panel = $('workshop');
  // The panel stands beside the run, on phones below it.
  const below = panel.offsetWidth > window.innerWidth * 0.9;
  const right = Math.max(beside ? main.offsetWidth : 0, below ? 0 : panel.offsetWidth);
  const covered = below ? panel.offsetHeight : 0;
  document.documentElement.style.setProperty('--panel', `${below ? 0 : panel.offsetWidth}px`);
  const bottom = beside ? 0 : Math.max(covered, main.offsetHeight * (wide ? 0.86 : 1.02));
  const { wide: before } = stage;
  stage.resize(window.innerWidth, window.innerHeight, { top, bottom, left: 0, right });
  // Other rows of beds may use the room better.
  if (view.kind === 'beds' && Math.abs(stage.wide / before - 1) > 0.1) present({ seconds: 0.5 });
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
window.addEventListener('scroll', follow, { passive: true });
window.visualViewport?.addEventListener('scroll', follow);
window.visualViewport?.addEventListener('resize', follow);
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
stars().then((count) => {
  const number = document.querySelector('#github .stars') as HTMLElement;
  number.hidden = count === null;
  number.textContent = count === null ? '' : decimal(count, 0);
});

// For measuring and filming, see scripts/.
Object.assign(window, { marbleduct: { stage, drop: play, isPlayable: () => playable } });
