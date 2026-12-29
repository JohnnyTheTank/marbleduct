/**
 * Measures the page in the installed Chrome: npx tsx scripts/fps.ts [word] [size] [WxH@scale] [--window]
 * Size xxl takes its seconds along: xxl30.
 * Headless Chrome runs without a frame limit here, so the numbers show how much room is left.
 * With --window a real window follows the display's refresh rate.
 */
import { openPage, playable } from './browser.ts';

const plain = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const [word = 'marbleduct', size = 'm', dims = '1512x860@2'] = plain;
const inWindow = process.argv.includes('--window');
const [area, scale] = dims.split('@');
const [width, height] = area.split('x').map(Number);
const { page, problems, close } = await openPage({
  hash: `#${new URLSearchParams({ w: word, z: size.replace(/\d+$/, ''), t: size.replace(/\D+/, '') })}`,
  width,
  height,
  scale: Number(scale ?? 2),
  headless: !inWindow,
  args:
    inWindow || process.argv.includes('--capped')
      ? []
      : ['--disable-gpu-vsync', '--disable-frame-rate-limit'],
});
await playable(page);

async function measure(label: string, seconds: number) {
  const r = await page.evaluate(
    (ms) =>
      new Promise<any>((resolve) => {
        const deltas: number[] = [];
        const cpu: number[] = [];
        const gpu: number[] = [];
        let marbles = 0;
        const { stage } = (window as any).marbleduct;
        const t0 = performance.now();
        let last = 0;
        stage.onFrame = (s: any) => {
          const now = performance.now();
          if (last) deltas.push(now - last);
          last = now;
          cpu.push(s.cpu);
          gpu.push(s.gpu);
          marbles = Math.max(marbles, s.marbles);
          if (now - t0 > ms) {
            stage.onFrame = null;
            resolve({ deltas, cpu, gpu, marbles, ratio: s.pixelRatio });
          }
        };
      }),
    seconds * 1000,
  );
  const q = (xs: number[], p: number) =>
    [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))].toFixed(2);
  const late = r.deltas.filter((d: number) => d > 1000 / 120 + 1).length;
  console.log(
    label.padEnd(12),
    `${(r.deltas.length / seconds).toFixed(0)} fps`.padStart(9),
    `| frame p50 ${q(r.deltas, 0.5)} p99 ${q(r.deltas, 0.99)} max ${q(r.deltas, 1)} ms`,
    `| cpu p50 ${q(r.cpu, 0.5)} p99 ${q(r.cpu, 0.99)}`,
    `| gpu ${q(r.gpu, 0.5)} ms | over 9.3 ms: ${late} of ${r.deltas.length}`,
    `| slowest after ${(r.deltas.slice(0, r.deltas.indexOf(Math.max(...r.deltas)) + 1).reduce((a: number, b: number) => a + b, 0) / 1000).toFixed(2)} s`,
    `| marbles ${r.marbles} | pixel ratio ${r.ratio.toFixed(2)}`,
  );
}
await measure('three', 4);
// Much denser than the rain of the button: this is about the load.
await page.evaluate(() => (window as any).marbleduct.drop(60, 0.09));
await page.waitForTimeout(3000);
await measure('rain', 5);
await page.waitForTimeout(500);
await page.click('#ride');
await page.waitForTimeout(1200);
await measure('ride', 3);
console.log([...new Set(problems)]);
await close();
