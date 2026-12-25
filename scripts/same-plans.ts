/**
 * Plans 75 runs in Node and in the JavaScript engine of Safari and compares them bit for bit:
 * npx tsx scripts/same-plans.ts (macOS only)
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { build } from 'vite';

const JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc';
const ENTRY = 'virtual:plans';
const SOURCE = `
import { SIZES, trackSpec } from '/src/core/params.ts';
import { planRun } from '/src/core/planner.ts';
let sum = 2166136261;
let points = 0;
const number = new Float64Array(1);
const bytes = new Uint8Array(number.buffer);
const add = (x) => {
  number[0] = x;
  for (const b of bytes) sum = Math.imul(sum ^ b, 16777619);
};
for (const size of ['s', 'm', 'l', 'xxl'])
  for (let i = 0; i < 25; i++) {
    const plan = planRun('engine ' + i, SIZES[size], trackSpec(12 + (i % 5) * 2));
    for (const p of plan.pieces.flatMap((q) => [...q.chunks.flat(), ...(q.lane ?? [])])) {
      for (const x of [p.x, p.y, p.z, p.h, p.wl, p.wr]) add(x);
      points++;
    }
  }
(globalThis.print ?? console.log)((sum >>> 0) + ' over ' + points + ' points');
`;

const result = await build({
  configFile: false,
  logLevel: 'error',
  plugins: [
    {
      name: 'plans',
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : null),
      load: (id) => (id === `\0${ENTRY}` ? SOURCE : null),
    },
  ],
  build: { write: false, minify: false, rollupOptions: { input: ENTRY } },
});
const [bundle] = Array.isArray(result) ? result : [result];
if (!('output' in bundle)) throw new Error('Nothing was built.');
writeFileSync('out/same-plans.js', bundle.output[0].code);
const run = (command: string) =>
  execFileSync(command, ['out/same-plans.js'], { encoding: 'utf8' }).trim();
const [node, safari] = [run(process.execPath), run(JSC)];
console.log(`Node   ${node}\nSafari ${safari}\n${node === safari ? 'The same' : 'DIFFERENT'}`);
process.exit(node === safari ? 0 : 1);
