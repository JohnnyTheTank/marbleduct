/** What happens with several marbles at once: npx tsx scripts/crowd.ts <count> [sizes] [-v] */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

const plain = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const count = Number(plain[0] ?? 16);
const jobs = Array.from({ length: count }, (_, i) =>
  (plain[1] ?? 's,m,l').split(',').map((size) => ({ seed: `seed ${i}`, size })),
).flat();
const total = jobs.length;
const workers = Number(process.argv.find((a) => a.startsWith('--workers='))?.slice(10) ?? 8);
const results: any[] = [];
await new Promise<void>((resolve) => {
  for (let w = 0; w < Math.min(availableParallelism() - 2, workers); w++) {
    const worker = new Worker(new URL('./crowd-worker.ts', import.meta.url), {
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
    worker.on('error', (error) => {
      console.error(error);
      process.exit(1);
    });
    next();
  }
});
for (const name of ['pair', 'handful', 'stream']) {
  const rs = results.map((r) => ({
    ...r.out.find((o: any) => o.name === name),
    seed: `${r.size} ${r.seed}`,
  }));
  const jams: Record<string, number> = {};
  for (const r of rs) for (const s of r.stuck) jams[s] = (jams[s] ?? 0) + 1;
  const sum = (f: (r: any) => number) => rs.reduce((a, r) => a + f(r), 0);
  console.log(
    name.padEnd(8),
    `runs without a jam ${rs.filter((r) => r.stuck.length === 0).length}/${rs.length}`,
    `| arrived ${sum((r) => r.arrived)}, spilled ${sum((r) => r.spilled)} of ${sum((r) => r.count)}`,
    '| jams',
    jams,
    `| ${(sum((r) => r.arrived) / sum((r) => r.t)).toFixed(2)} marbles/s`,
  );
  if (process.argv.includes('-v'))
    console.log(
      '  ',
      rs
        .filter((r) => r.stuck.length || r.spilled)
        .map((r) => `${r.seed} ${r.stuck} -${r.spilled}`)
        .join('; '),
    );
}
