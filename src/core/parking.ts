/** Finds a free spot on the bed for a loose part, so that everything prints on one plate. */
import { dist } from './dmath.ts';
import type { MeshData } from './geometry.ts';

const CELL = 2;
/** Room between the loose part and the run, in mm. */
const GAP = 3;

/**
 * Looks for a square of the given size that nothing stands in or hangs over, inside a bed centred on
 * the origin. Returns its middle, the one closest to the front edge, where it is easy to pick up.
 */
export function park(run: MeshData, footprint: number, size: number): [number, number] | null {
  const n = Math.floor(footprint / CELL);
  const at = (i: number) => (i + 0.5) * CELL - (n * CELL) / 2;
  const cell = (x: number) => Math.floor((x + (n * CELL) / 2) / CELL);
  const taken = new Uint8Array(n * n);
  const { positions: p, indices } = run;
  const hold = (x: number, y: number) => {
    const cx = cell(x);
    const cy = cell(y);
    if (cx >= 0 && cy >= 0 && cx < n && cy < n) taken[cy * n + cx] = 1;
  };
  // Samples each triangle finely enough that no cell between its corners is missed.
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const vx = p[c] - p[a];
    const vy = p[c + 1] - p[a + 1];
    const longest = Math.max(
      Math.sqrt(ux * ux + uy * uy),
      Math.sqrt(vx * vx + vy * vy),
      dist(ux, uy, vx, vy),
    );
    const steps = Math.max(1, Math.ceil(longest / (CELL * 0.7)));
    for (let u = 0; u <= steps; u++)
      for (let v = 0; v <= steps - u; v++)
        hold(p[a] + (ux * u + vx * v) / steps, p[a + 1] + (uy * u + vy * v) / steps);
  }
  // Sums over rectangles make every square a lookup of four numbers.
  const sum = new Int32Array((n + 1) * (n + 1));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++)
      sum[(y + 1) * (n + 1) + x + 1] =
        taken[y * n + x] +
        sum[y * (n + 1) + x + 1] +
        sum[(y + 1) * (n + 1) + x] -
        sum[y * (n + 1) + x];
  const w = Math.ceil((size + 2 * GAP) / CELL);
  for (let y = 0; y + w <= n; y++) {
    for (let x = 0; x + w <= n; x++) {
      const inside =
        sum[(y + w) * (n + 1) + x + w] -
        sum[y * (n + 1) + x + w] -
        sum[(y + w) * (n + 1) + x] +
        sum[y * (n + 1) + x];
      if (inside === 0) return [at(x) + ((w - 1) * CELL) / 2, at(y) + ((w - 1) * CELL) / 2];
    }
  }
  return null;
}
