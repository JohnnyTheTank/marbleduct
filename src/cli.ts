#!/usr/bin/env node
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { toStl } from './core/export.ts';
import { FILAMENTS, type Filament } from './core/filaments.ts';
import { bundle, type Order, printFile } from './core/files.ts';
import { generate } from './core/generate.ts';
import { join } from './core/geometry.ts';
import { layerAbove, listOf, titlesOf } from './core/guide.ts';
import { loadKernel } from './core/kernel.ts';
import { LIMITS, MAKING, type Making, MODES, type Mode } from './core/make.ts';
import { fileName } from './core/names.ts';
import { MAX_COLOURS, paint, SCHEMES, type Scheme } from './core/paint.ts';
import { SECONDS, SIZE_IDS, SIZES, type SizeId, sizeName, USUAL } from './core/params.ts';
import { moved } from './core/pose.ts';
import { type Print, printsOf } from './core/prints.ts';
import { MAX_WORD } from './core/rng.ts';
import { TEST_MARBLES } from './core/stress.ts';
import { testPieceFile } from './core/testpiece.ts';

const COLOURS = 'sunflower yellow, cobalt blue, jade white, red';
const footprints = Object.values(SIZES)
  .map((s) => s.footprint)
  .join(', ');

const HELP = `marbleduct <word> [options]
marbleduct --test-piece [options]

Grows a marble run from a word, proves it with a physics simulation and writes the files to print it:
a ZIP with one 3MF per colour and instructions, or a single 3MF for a run in one piece.

  -s, --size <${SIZE_IDS.join('|')}>  largest footprint: ${footprints} mm (default: ${USUAL.size});
                          xxl is as high as it takes, in storeys of 340 mm, only in parts
  -t, --seconds <s>       xxl: how long a marble rolls, ${SECONDS.min} to ${SECONDS.max} (default: ${SECONDS.usual})
  -b, --marble <mm>       marble diameter, 12 to 20 (default: 16)
  -o, --out <file>        output file, .zip, .3mf or .stl (default: named after the word)

  -c, --colours <list>    1 to ${MAX_COLOURS} colours of Bambu Lab PLA Basic, by name or number
                          (default: "${COLOURS}")
      --share <how>       ${SCHEMES.join(', ')}: which part gets which colour (default: kind)

      --print <how>       parts: taken apart, a print for every colour (default)
                          stripes: in one piece, the colour changes with the height
                          mixed: in one piece, for printers with an AMS
      --ams               stripes: the printer changes the filament by itself
      --bed <mm>          width of the print bed, ${LIMITS.bed.join(' to ')} (default: ${MAKING.bed})
      --base              parts: with a base plate that holds them
      --small             parts: also cut between parts of the same colour
      --edge <mm>         how much is taken off sharp edges, ${LIMITS.edge.join(' to ')} (default: ${MAKING.edge})
      --gap <mm>          clearance between parts, ${LIMITS.gap.join(' to ')} (default: ${MAKING.gap})

      --test-piece        only a joint and the switch, to see whether they fit on your printer
      --list-colours      show all colours and their numbers
      --json              print the report as JSON
  -h, --help              show this help
`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** Whatever goes wrong is told in one line. */
const orFail = (error: unknown): never => fail(error instanceof Error ? error.message : `${error}`);
process.on('uncaughtException', orFail);
process.on('unhandledRejection', orFail);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    size: { type: 'string', short: 's', default: USUAL.size },
    seconds: { type: 'string', short: 't' },
    marble: { type: 'string', short: 'b', default: '16' },
    out: { type: 'string', short: 'o' },
    colours: { type: 'string', short: 'c', default: COLOURS },
    colors: { type: 'string' },
    share: { type: 'string', default: 'kind' },
    print: { type: 'string', default: MAKING.mode },
    ams: { type: 'boolean', default: false },
    bed: { type: 'string', default: String(MAKING.bed) },
    base: { type: 'boolean', default: false },
    small: { type: 'boolean', default: false },
    edge: { type: 'string', default: String(MAKING.edge) },
    gap: { type: 'string', default: String(MAKING.gap) },
    json: { type: 'boolean', default: false },
    'test-piece': { type: 'boolean', default: false },
    'list-colours': { type: 'boolean', default: false },
    'list-colors': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

/** A number from the command line within its limits. */
function within(
  name: string,
  text: string,
  [lo, hi]: readonly [number, number],
  unit = 'mm',
): number {
  const n = Number(text);
  if (!(text.trim() && n >= lo && n <= hi))
    fail(`--${name} has to be between ${lo} and ${hi} ${unit}.`);
  return n;
}

function oneOf<T extends string>(name: string, text: string, all: readonly T[]): T {
  return all.find((x) => x === text) ?? fail(`--${name} has to be one of ${all.join(', ')}.`);
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function spool(text: string): Filament {
  const found = FILAMENTS.find((f) => [f.code, f.en, f.de].some((x) => plain(x) === plain(text)));
  return found ?? fail(`There is no PLA Basic "${text}". --list-colours shows what there is.`);
}

if (values['list-colours'] || values['list-colors']) {
  console.log(FILAMENTS.map((f) => `${f.code}  ${f.hex}  ${f.en}`).join('\n'));
  process.exit(0);
}
const given = positionals.join(' ').trim().replace(/\s+/g, ' ');
const word = [...given].slice(0, MAX_WORD).join('').trim();
if (values.help || (!word && !values['test-piece'])) {
  console.log(HELP);
  process.exit(values.help ? 0 : 1);
}
const size: SizeId = oneOf('size', values.size, SIZE_IDS);
if (values.seconds !== undefined && size !== 'xxl') fail('--seconds only goes with --size xxl.');
if (size === 'xxl' && values.print !== 'parts') fail('Size xxl only comes in parts.');
const seconds = within(
  'seconds',
  values.seconds ?? String(SECONDS.usual),
  [SECONDS.min, SECONDS.max],
  'seconds',
);
const marble = Number(values.marble);
if (!(marble >= 12 && marble <= 20)) fail('The marble has to be between 12 and 20 mm.');
const spools = (values.colors ?? values.colours)
  .split(',')
  .filter((c) => c.trim())
  .map(spool);
if (spools.length < 1 || spools.length > MAX_COLOURS)
  fail(`Between 1 and ${MAX_COLOURS} colours, please.`);
const scheme = oneOf<Scheme>('share', values.share, SCHEMES);
const making: Making = {
  mode: oneOf<Mode>('print', values.print, MODES),
  ams: values.ams,
  stripes: null,
  bed: within('bed', values.bed, LIMITS.bed),
  small: values.small,
  base: values.base,
  edge: within('edge', values.edge, LIMITS.edge),
  gap: within('gap', values.gap, LIMITS.gap),
};

/** Refuses a name that cannot be written before the work begins. */
function target(name: string, endings: string[]): string {
  const out = values.out ?? `${name}${endings[0]}`;
  if (!endings.some((e) => out.toLowerCase().endsWith(e)))
    fail(`The output file has to end in ${endings.join(' or ')}.`);
  const folder = statSync(dirname(out), { throwIfNoEntry: false });
  if (!folder?.isDirectory()) fail(`There is no folder "${dirname(out)}".`);
  return out;
}

if (values['test-piece']) {
  const { name, data, print } = await testPieceFile(marble, making, spools[0].hex);
  const out = target(name, ['.3mf']);
  writeFileSync(out, data);
  const { grams, hours } = print;
  console.log(
    values.json
      ? JSON.stringify({ marble, file: out, print: { grams, hours } })
      : `Wrote    ${out}, about ${grams.toFixed(0)} g and ${hours.toFixed(1)} h`,
  );
  process.exit(0);
}

const out = target(
  fileName(word, sizeName(size, seconds), marble),
  making.mode === 'parts' ? ['.zip', '.stl'] : ['.3mf', '.zip', '.stl'],
);
const say = (text: string) => {
  if (!values.json) console.log(text);
};
if (word !== given) say(`Cut to   "${word}", ${MAX_WORD} characters are the limit`);
let colours: number[] = [];
const run = await generate(word, {
  size,
  seconds,
  marble,
  making,
  colours: (zones) => {
    colours = paint(
      zones.map((z) => z.kind),
      spools.map((s) => s.hex),
      scheme,
      word,
    );
    return colours;
  },
  onStage: (stage, storey) => {
    if (storey && storey.of > 1 && stage.id === 'planned')
      say(`Storey   ${storey.n + 1} of ${storey.of}`);
    if (stage.id === 'planned')
      say(
        `Planned  ${(stage.plan.length / 1000).toFixed(2)} m of track, ${stage.plan.pieces.length} pieces`,
      );
    if (stage.id === 'built')
      say(`Built    ${stage.solid.size.map((x) => x.toFixed(0)).join(' × ')} mm`);
    if (stage.id === 'rejected') say('Rejected, planning another one');
    if (stage.id === 'proven')
      say(
        `Proven   ${TEST_MARBLES} of ${TEST_MARBLES} marbles arrived, the first after ${stage.report.trials[0].result.time.toFixed(1)} s`,
      );
  },
});
const { solid, bodies, zones } = run;
if (size === 'xxl')
  say(
    `Together ${solid.size.map((x) => x.toFixed(0)).join(' × ')} mm, ${run.report.trials[0].result.time.toFixed(1)} s`,
  );
const prints = printsOf(bodies, colours, making, spools.length);
const titles = titlesOf(bodies, zones, 'en');
const order: Order = {
  word,
  size,
  seconds,
  marble,
  bodies,
  colours,
  making,
  hexes: spools.map((s) => s.hex),
  names: spools.map((s) => s.en),
  titles,
};
const k = await loadKernel();
let wrote = out;
if (/\.zip$/i.test(out)) {
  writeFileSync(out, bundle(k, { order, prints, spools, tongue: 'en' }));
} else {
  // One file for each print, because a STL knows neither beds nor colours and a 3MF only one bed.
  const ending = out.slice(-4).toLowerCase();
  const write = (path: string, print: Print) =>
    writeFileSync(
      path,
      ending === '.stl'
        ? toStl(join(print.items.map(({ body, pose }) => moved(bodies[body].mesh, pose))))
        : printFile(k, order, print),
    );
  if (prints.length === 1) write(out, prints[0]);
  else {
    const folder = out.slice(0, -4);
    wrote = `${folder}/`;
    mkdirSync(folder, { recursive: true });
    prints.forEach((p, i) => {
      write(`${folder}/${String(i + 1).padStart(2, '0')}${ending}`, p);
    });
  }
}
run.maker.free();

if (values.json) {
  console.log(
    JSON.stringify({
      word,
      size,
      ...(size === 'xxl' && { seconds }),
      marble,
      file: wrote,
      dimensions: solid.size,
      volume: solid.volume,
      length: run.plan.length,
      pieces: run.plan.pieces.map((p) => p.kind),
      prints: prints.map((p) => ({
        colours: p.colours.map((c) => spools[c].code),
        parts: p.items.map((i) => titles[i.body]),
        changes: p.changes.map(({ z, colour }) => ({
          layer: layerAbove(z),
          z,
          colour: spools[colour].code,
        })),
        swaps: p.swaps,
        grams: p.grams,
        hours: p.hours,
        fits: p.fits,
      })),
      missing: run.missing,
      trials: run.report.trials.map((t) => ({
        id: t.id,
        outcome: t.result.outcome,
        time: t.result.time,
      })),
    }),
  );
} else {
  prints.forEach((p, i) => {
    say(
      `Print ${i + 1}  ${p.colours.map((c) => spools[c].en).join(', ')}: ${listOf(
        p.items.map((x) => x.body),
        bodies,
        titles,
        'en',
      ).join(
        ', ',
      )}; about ${p.grams.toFixed(0)} g and ${p.hours.toFixed(1)} h${p.fits ? '' : `, too large for a bed of ${making.bed} mm`}`,
    );
    if (!making.ams && making.mode === 'stripes')
      for (const { z, colour } of p.changes)
        say(`         Pause at layer ${layerAbove(z)} (${z} mm), then ${spools[colour].en}`);
  });
  if (run.missing.length > 0)
    console.log(`Left out ${run.missing.join(' ')}, the font has no such letters`);
  console.log(`Wrote    ${wrote}`);
}
