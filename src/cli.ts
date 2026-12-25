#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  type ExportInfo,
  type ExportPart,
  exportParts,
  fileName,
  to3mf,
  toStl,
} from './core/export.ts';
import { generate } from './core/generate.ts';
import { SIZES, type SizeId } from './core/params.ts';
import { TEST_MARBLES } from './core/stress.ts';
import { testPiece, testPieceInfo } from './core/testpiece.ts';

const HELP = `marbleduct <word> [options]
marbleduct --test-piece [--marble <mm>] [--out <file>]

Grows a marble run from a word, proves it with a physics simulation and writes a 3MF.

  -s, --size <s|m|l>    largest footprint: 172, 208 or 244 mm (default: m)
  -b, --marble <mm>     marble diameter, 12 to 20 (default: 16)
  -o, --out <file>      output file, .3mf or .stl (default: marbleduct-<word>-<size>.3mf)
      --json            print the report as JSON
      --test-piece      only the switch, to see whether its flipper turns on your printer
  -h, --help            show this help
`;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    size: { type: 'string', short: 's', default: 'm' },
    marble: { type: 'string', short: 'b', default: '16' },
    out: { type: 'string', short: 'o' },
    json: { type: 'boolean', default: false },
    'test-piece': { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});
const word = positionals.join(' ').trim();
if (values.help || (!word && !values['test-piece'])) {
  console.log(HELP);
  process.exit(values.help ? 0 : 1);
}
if (!(values.size in SIZES)) fail(`Unknown size "${values.size}". Use s, m or l.`);
const size = values.size as SizeId;
const marble = Number(values.marble);
if (!(marble >= 12 && marble <= 20)) fail('The marble has to be between 12 and 20 mm.');
const name = values['test-piece'] ? testPieceInfo(marble).name : fileName(word, size);
const out = values.out ?? `${name}.3mf`;
if (!/\.(3mf|stl)$/i.test(out)) fail('The output file has to end in .3mf or .stl.');

const COLORS: [string, string] = ['#F2B632', '#1F3FA8'];
const write = (parts: ExportPart[], info: ExportInfo) =>
  writeFileSync(out, /\.stl$/i.test(out) ? toStl(parts) : to3mf(parts, info));

if (values['test-piece']) {
  const { parts } = await testPiece(marble);
  const info = testPieceInfo(marble);
  write(exportParts(info.word, parts, [COLORS[0], COLORS[0]]), info);
  console.log(`Wrote    ${out}`);
  process.exit(0);
}

const say = (text: string) => {
  if (!values.json) console.log(text);
};
const run = await generate(word, {
  size,
  marble,
  onStage: (stage) => {
    if (stage.id === 'planned')
      say(
        `Planned  ${(stage.plan.length / 1000).toFixed(2)} m of track, ${stage.plan.pieces.length} pieces`,
      );
    if (stage.id === 'built')
      say(
        `Built    ${stage.solid.size.map((x) => x.toFixed(0)).join(' × ')} mm, ${(stage.solid.volume / 1000).toFixed(0)} cm³`,
      );
    if (stage.id === 'rejected') say('Rejected, planning another one');
    if (stage.id === 'proven')
      say(
        `Proven   ${TEST_MARBLES} of ${TEST_MARBLES} marbles arrived, the first after ${stage.report.trials[0].result.time.toFixed(1)} s`,
      );
  },
});
const { solid } = run;
write(exportParts(word, run.parts, COLORS), {
  title: `Marbleduct: ${word}`,
  description: `Marble run grown from the word "${word}", size ${size}, for ${marble} mm marbles. Prints without supports.`,
});
if (values.json) {
  console.log(
    JSON.stringify({
      word,
      size,
      marble,
      file: out,
      dimensions: solid.size,
      volume: solid.volume,
      length: run.plan.length,
      pieces: run.plan.pieces.map((p) => p.kind),
      trials: run.report.trials.map((t) => ({
        id: t.id,
        outcome: t.result.outcome,
        time: t.result.time,
      })),
    }),
  );
} else {
  console.log(`Wrote    ${out}`);
}
