/** Rolls one marble through many runs: npx tsx scripts/batch.ts <count> [sizes] */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

const count = Number(process.argv[2] ?? 60);
const sizes = (process.argv[3] ?? 's,m,l').split(',');
const verbose = process.argv.includes('-v');
const jobs = sizes.flatMap((size) =>
  Array.from({ length: count }, (_, i) => ({ seed: `seed ${i}`, size })),
);
const total = jobs.length;
const results: any[] = [];
const t0 = performance.now();
await new Promise<void>((resolve) => {
  for (let w = 0; w < Math.min(availableParallelism() - 2, 8); w++) {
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
      next();
      if (results.length === total) resolve();
    });
    worker.on('error', (e) => console.error(e));
    next();
  }
});
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
for (const size of sizes) {
  const rs = results.filter((r) => r.size === size);
  const by: Record<string, number> = {};
  for (const r of rs) {
    const key = r.outcome === 'finished' ? 'finished' : `${r.outcome}@${r.where}`;
    by[key] = (by[key] ?? 0) + 1;
  }
  const ok = rs.filter((r) => r.outcome === 'finished');
  console.log(
    size,
    `${ok.length}/${rs.length}`,
    by,
    'time',
    mean(ok.map((r) => r.time)).toFixed(1),
    'top m/s',
    mean(ok.map((r) => r.top / 1000)).toFixed(2),
    'build',
    mean(rs.map((r) => r.buildMs)).toFixed(0),
    'sim',
    mean(rs.map((r) => r.simMs)).toFixed(0),
  );
}
if (verbose)
  for (const r of results.filter((r) => r.outcome !== 'finished'))
    console.log(r.size, r.seed, r.outcome, r.where, r.at?.join(','), r.kinds?.join(' '));
console.log(((performance.now() - t0) / 1000).toFixed(1), 's');
