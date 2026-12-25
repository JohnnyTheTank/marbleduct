/** Lays bodies out on print beds, close together, as few beds as it takes. */
import { cos, dist, PI, sin } from './dmath.ts';
import type { MeshData } from './geometry.ts';

const CELL = 2;
/** Cells in the far left corner where slicers put the tower on which a printer wipes its nozzle. */
const TOWER = { wide: 30, deep: 22 };
/** Free room at the border of the bed. */
const BORDER = 3;
const ANGLES = Array.from({ length: 8 }, (_, i) => (i * PI) / 4);

export interface Spot {
  /** Turned around the middle of its outline by this angle, and that middle put here. */
  angle: number;
  x: number;
  y: number;
  /** Middle of the outline before. */
  from: [number, number];
}

export interface Plate {
  /** Which bodies lie on it, and where; the middle of the bed is the origin. */
  items: { index: number; spot: Spot }[];
  /** False if something on it is larger than the bed. */
  fits: boolean;
}

/** The ground that a body covers, as cells around its middle. */
interface Shadow {
  middle: [number, number];
  /** Offsets of the cells from the middle, in mm. */
  points: [number, number][];
  height: number;
}

function shadowOf({ positions: p, indices }: MeshData): Shadow {
  let [x0, y0, x1, y1, height] = [1e9, 1e9, -1e9, -1e9, 0];
  for (let i = 0; i < p.length; i += 3) {
    x0 = Math.min(x0, p[i]);
    x1 = Math.max(x1, p[i]);
    y0 = Math.min(y0, p[i + 1]);
    y1 = Math.max(y1, p[i + 1]);
    height = Math.max(height, p[i + 2]);
  }
  const nx = Math.ceil((x1 - x0) / CELL) + 1;
  const ny = Math.ceil((y1 - y0) / CELL) + 1;
  const held = new Uint8Array(nx * ny);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const [ux, uy] = [p[b] - p[a], p[b + 1] - p[a + 1]];
    const [vx, vy] = [p[c] - p[a], p[c + 1] - p[a + 1]];
    const longest = Math.max(dist(ux, uy, 0, 0), dist(vx, vy, 0, 0), dist(ux, uy, vx, vy));
    const steps = Math.max(1, Math.ceil(longest / (CELL * 0.8)));
    for (let u = 0; u <= steps; u++)
      for (let v = 0; v <= steps - u; v++) {
        const x = p[a] + (ux * u + vx * v) / steps - x0;
        const y = p[a + 1] + (uy * u + vy * v) / steps - y0;
        held[Math.floor(y / CELL) * nx + Math.floor(x / CELL)] = 1;
      }
  }
  const middle: [number, number] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const points: [number, number][] = [];
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++)
      if (held[y * nx + x])
        points.push([x0 + (x + 0.5) * CELL - middle[0], y0 + (y + 0.5) * CELL - middle[1]]);
  return { middle, points, height };
}

/** Cells of a shadow turned by an angle, with a cell of air around them. */
interface Stamp {
  angle: number;
  w: number;
  h: number;
  /** Cell offsets that must be free, and those that are taken afterwards. */
  need: [number, number][];
  take: [number, number][];
  /** From the middle of the outline to the corner of the stamp, in cells. */
  dx: number;
  dy: number;
}

/** Without a call for each of them as arguments, which has its limits. */
const lowest = (list: number[]) => list.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);

function stampOf(points: [number, number][], angle: number): Stamp {
  const [c, s] = [cos(angle), sin(angle)];
  // A cell that is turned reaches into its neighbours, so its corners count as well.
  const h = 0.49 * CELL;
  const corners = [
    [-h, -h],
    [h, -h],
    [h, h],
    [-h, h],
  ];
  const turned = points.flatMap(([x, y]) =>
    corners.map(([a, b]): [number, number] => [
      ((x + a) * c - (y + b) * s) / CELL,
      ((x + a) * s + (y + b) * c) / CELL,
    ]),
  );
  const [xs, ys] = [turned.map((p) => p[0]), turned.map((p) => p[1])];
  const dx = lowest(xs) - 0.01;
  const dy = lowest(ys) - 0.01;
  const w = Math.floor(-lowest(xs.map((x) => -x)) - dx) + 1;
  const deep = Math.floor(-lowest(ys.map((y) => -y)) - dy) + 1;
  const need = new Set<number>();
  const take = new Set<number>();
  const key = (x: number, y: number) => (y + 4) * 4096 + x + 4;
  for (const [x, y] of turned) {
    const [i, j] = [Math.floor(x - dx), Math.floor(y - dy)];
    need.add(key(i, j));
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) take.add(key(i + a, j + b));
  }
  const cells = (set: Set<number>) =>
    [...set].map((k): [number, number] => [(k % 4096) - 4, Math.floor(k / 4096) - 4]);
  return { angle, w, h: deep, need: cells(need), take: cells(take), dx, dy };
}

class Bed {
  readonly items: Plate['items'] = [];
  fits = true;
  private readonly n: number;
  private readonly tower: boolean;
  private readonly taken: Uint8Array;
  private box: [number, number, number, number] | null = null;

  constructor(n: number, tower: boolean) {
    this.n = n;
    this.tower = tower;
    this.taken = new Uint8Array(n * n);
    if (tower)
      for (let y = n - TOWER.deep; y < n; y++) this.taken.fill(1, y * n, y * n + TOWER.wide);
  }

  /** Everything was put into the corner so far. It prints best in the middle of the bed. */
  done(): Plate {
    const { box, n } = this;
    let [x, y] = box ? [(n - box[0] - box[2]) / 2, (n - box[1] - box[3]) / 2] : [0, 0];
    // Not into the tower in its corner.
    if (box && this.tower && box[0] + x < TOWER.wide) y = Math.min(y, n - TOWER.deep - box[3]);
    if (y < 0) [x, y] = [0, 0];
    [x, y] = [x * CELL, y * CELL];
    const items = this.items.map(({ index, spot }) => ({
      index,
      spot: { ...spot, x: spot.x + x, y: spot.y + y },
    }));
    return { items, fits: this.fits };
  }

  /** Puts a body where it makes the area in use grow least. */
  place(index: number, shadow: Shadow, stamps: Stamp[]): boolean {
    const { n, taken, box } = this;
    let best: { cost: number; stamp: Stamp; x: number; y: number } | null = null;
    for (const stamp of stamps) {
      for (let y = 0; y + stamp.h <= n; y++) {
        for (let x = 0; x + stamp.w <= n; x++) {
          const x0 = Math.min(box?.[0] ?? x, x);
          const y0 = Math.min(box?.[1] ?? y, y);
          const x1 = Math.max(box?.[2] ?? 0, x + stamp.w);
          const y1 = Math.max(box?.[3] ?? 0, y + stamp.h);
          const cost = (x1 - x0) * (y1 - y0) + Math.max(x1 - x0, y1 - y0) ** 2 + (x + y) * 0.01;
          if (best && cost >= best.cost) continue;
          if (stamp.need.some(([i, j]) => taken[(y + j) * n + x + i])) continue;
          best = { cost, stamp, x, y };
        }
      }
    }
    if (!best) return false;
    const { stamp, x, y } = best;
    for (const [i, j] of stamp.take) {
      if (x + i >= 0 && y + j >= 0 && x + i < n && y + j < n) taken[(y + j) * n + x + i] = 1;
    }
    this.box = [
      Math.min(box?.[0] ?? x, x),
      Math.min(box?.[1] ?? y, y),
      Math.max(box?.[2] ?? 0, x + stamp.w),
      Math.max(box?.[3] ?? 0, y + stamp.h),
    ];
    const spot: Spot = {
      angle: stamp.angle,
      x: (x - stamp.dx - n / 2) * CELL,
      y: (y - stamp.dy - n / 2) * CELL,
      from: shadow.middle,
    };
    this.items.push({ index, spot });
    return true;
  }
}

/** Spreads bodies that lie on z = 0 over as few beds as they need, with room for a `tower` if it can. */
export function layOut(meshes: readonly MeshData[], bed: number, tower = false): Plate[] {
  const n = Math.floor((bed - 2 * BORDER) / CELL);
  const shadows = meshes.map(shadowOf);
  const order = meshes
    .map((_, i) => i)
    .sort((a, b) => shadows[b].points.length - shadows[a].points.length || a - b);
  const beds: Bed[] = [];
  for (const i of order) {
    const shadow = shadows[i];
    const stamps = ANGLES.map((angle) => stampOf(shadow.points, angle));
    if (beds.some((b) => b.fits && b.place(i, shadow, stamps))) continue;
    let next = new Bed(n, tower);
    let placed = shadow.height <= bed && next.place(i, shadow, stamps);
    if (!placed && tower && shadow.height <= bed) {
      next = new Bed(n, false);
      placed = next.place(i, shadow, stamps);
    }
    if (!placed) {
      next.fits = false;
      next.items.push({ index: i, spot: { angle: 0, x: 0, y: 0, from: shadow.middle } });
    }
    beds.push(next);
  }
  return beds.map((b) => b.done());
}

/** Whether a body finds a place on an empty bed. */
export const fitsBed = (mesh: MeshData, bed: number): boolean => layOut([mesh], bed)[0].fits;
