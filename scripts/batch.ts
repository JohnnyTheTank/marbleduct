/**
 * Generates many runs in parallel and reports how often the first plan holds up.
 * npx tsx scripts/batch.ts <count> [sizes] [--from=0] [--mode=parts|stripes|mixed] [--colours=4]
 *   [--base] [--bed=256] [--workers=8] [--log=file] [-v]
 * Size xxl takes its seconds along: xxl8, xxl15, xxl30.
 * The log gets a line of JSON for every run. What is in it already is not done again.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { USUAL } from '../src/core/params.ts';

const flag = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const plain = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const count = Number(plain[0] ?? 40);
const sizes = (plain[1] ?? 's,m,l,xxl8').split(',');
const from = Number(flag('from') ?? 0);
const options = {
  mode: flag('mode') ?? 'parts',
  colours: Number(flag('colours') ?? USUAL.colours),
  base: process.argv.includes('--base'),
  bed: Number(flag('bed') ?? 256),
};
const jobs = Array.from({ length: count }, (_, i) =>
  sizes.map((size) => ({ seed: `seed ${from + i}`, size, ...options })),
).flat();
const total = jobs.length;
const workers = Number(process.argv.find((a) => a.startsWith('--workers='))?.slice(10) ?? 8);
const log = flag('log');
const results: any[] =
  log && existsSync(log)
    ? readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : [];
const done = new Set(results.map((r) => `${r.seed}/${r.size}`));
for (let i = jobs.length - 1; i >= 0; i--)
  if (done.has(`${jobs[i].seed}/${jobs[i].size}`)) jobs.splice(i, 1);
const t0 = performance.now();
await new Promise<void>((resolve) => {
  if (jobs.length === 0) return resolve();
  for (let w = 0; w < Math.min(availableParallelism() - 2, workers); w++) {
    const worker = new Worker(new URL('./batch-worker.ts', import.meta.url), {
      execArgv: ['--import', 'tsx'],
    });
    const next = () => {
      const job = jobs.shift();
      if (job) worker.postMessage(job);
      else worker.terminate();
    };
    worker.on('message', (r) => {
      results.push(r);
      if (log) appendFileSync(log, `${JSON.stringify(r)}\n`);
      next();
      if (results.length === total) resolve();
    });
    worker.on('error', (error) => {
      console.error(error);
      process.exit(1);
    });
    next();
  }
});
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const max = (xs: number[]) => xs.reduce((a, b) => Math.max(a, b), 0);
for (const size of sizes) {
  const rs = results.filter((r) => r.size === size);
  const ok = rs.filter((r) => r.ok);
  const reasons: Record<string, number> = {};
  for (const r of rs)
    for (const x of r.rejections) reasons[x.split(' ')[0]] = (reasons[x.split(' ')[0]] ?? 0) + 1;
  console.log(
    `${size}: ${ok.length}/${rs.length} runs, first plan ${rs.filter((r) => r.ok && r.rejections.length === 0).length},`,
    'rejected',
    reasons,
    'repairs',
    rs.reduce((a, r) => a + r.repairs, 0),
    '| length',
    mean(ok.map((r) => r.length)).toFixed(0),
    'time',
    mean(ok.map((r) => r.time)).toFixed(1),
    'top',
    max(ok.map((r) => r.top)).toFixed(0),
    'cm3',
    mean(ok.map((r) => r.volume)).toFixed(0),
    'max size',
    [0, 1, 2].map((i) => max(ok.map((r) => r.dims[i])).toFixed(0)).join('x'),
    'overhang',
    max(ok.map((r) => r.overhang)).toFixed(0),
    'floating',
    max(ok.map((r) => r.floating)).toFixed(1),
    'bodies',
    max(ok.map((r) => r.bodies)),
    'tri',
    max(ok.map((r) => r.triangles)),
    'parts',
    mean(ok.map((r) => r.parts)).toFixed(1),
    'prints',
    mean(ok.map((r) => r.prints)).toFixed(1),
    'misfits',
    ok.filter((r) => r.misfits.length > 0).length,
    'too large',
    ok.filter((r) => r.large > 0).length,
    'ms',
    mean(rs.map((r) => r.ms)).toFixed(0),
  );
}
if (process.argv.includes('-v'))
  for (const r of results.filter((r) => r.rejections.length || r.misfits?.length || !r.ok))
    console.log(
      r.size,
      r.seed,
      r.ok ? '' : r.error,
      [...r.rejections, ...(r.misfits ?? [])].join(' / '),
    );
console.log(((performance.now() - t0) / 1000).toFixed(1), 's');
