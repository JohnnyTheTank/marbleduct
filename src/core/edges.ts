/**
 * Takes the sharpness off every edge. Edges that point outwards are looked up in the finished mesh,
 * strung together, and cut off with a wedge that follows them: a chamfer. That reaches the edges that
 * only come into being when tunnels, windows and walls are cut out of each other.
 */
import { Arena, type MeshData, toMesh } from './geometry.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';

type V3 = [number, number, number];

/** Faces that meet more bluntly than this are one surface. */
const SMOOTH = Math.cos((35 * Math.PI) / 180);
/** From here on an edge is sharp to the touch. A chamfer turns 90 degrees into twice 45. */
export const SHARP = (50 * Math.PI) / 180;
/** How far a wedge reaches out of the surface, so that nothing of the edge is left. */
const OUT = 0.08;
/** Everything this close above an edge belongs to it, like the skins that cuts leave behind. */
const CLEAR = 0.15;
/** Facets that turn by less than this from one to the next feel round. */
const TURN = (49 * Math.PI) / 180;
/** Lines may stray this far from the edge, in mm, and their surfaces turn by this much. */
const STRAY = 0.02;
const TWIST = Math.cos((2.5 * Math.PI) / 180);

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, f = 1): V3 => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const size = (a: V3) => Math.sqrt(dot(a, a));
const unit = (a: V3): V3 => {
  const l = size(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mean = (a: V3, b: V3): V3 => {
  const m = add(a, b);
  return size(m) > 1e-6 ? unit(m) : a;
};
const mix = (a: V3, b: V3): V3 => add(a, sub(b, a), 0.5);
const between = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

/** An edge that points outwards, with the directions of the surfaces on its left and right. */
interface Edge {
  a: number;
  b: number;
  left: V3;
  right: V3;
}

interface Edges {
  edges: Edge[];
  /** Edges that point inwards. */
  creases: { a: number; b: number }[];
  at: (v: number) => V3;
  /** Directions of all surfaces that meet in a corner. */
  around: (v: number) => V3[];
}

export function edgesOf({ positions, indices }: MeshData): Edges {
  const at = (v: number): V3 => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]];
  const count = indices.length / 3;
  const verts = positions.length / 3;
  const units: V3[] = new Array(count);
  /** Twice the area; a needle, which has no direction of its own, gets none. */
  const areas = new Float64Array(count);
  const faceAt = new Map<number, number>();
  const group = Int32Array.from({ length: count }, (_, i) => i);
  const root = (f: number) => {
    let r = f;
    while (group[r] !== r) r = group[r];
    while (group[f] !== r) [group[f], f] = [r, group[f]];
    return r;
  };
  const longest = new Int32Array(count);
  for (let f = 0; f < count; f++) {
    const [a, b, c] = [indices[f * 3], indices[f * 3 + 1], indices[f * 3 + 2]];
    const [p, q, r] = [at(a), at(b), at(c)];
    const n = cross(sub(q, p), sub(r, p));
    const sides = [size(sub(q, p)), size(sub(r, q)), size(sub(p, r))];
    const long = Math.max(...sides);
    longest[f] = sides.indexOf(long);
    areas[f] = size(n) < long * 0.002 ? 0 : size(n);
    units[f] = unit(n);
    faceAt.set(a * verts + b, f);
    faceAt.set(b * verts + c, f);
    faceAt.set(c * verts + a, f);
  }
  for (let f = 0; f < count; f++) {
    if (areas[f] > 0) continue;
    // A needle lies in the surface on the other side of its longest edge.
    const [a, b] = [indices[f * 3 + longest[f]], indices[f * 3 + ((longest[f] + 1) % 3)]];
    const other = faceAt.get(b * verts + a);
    if (other !== undefined) group[root(f)] = root(other);
  }
  const borders: [number, number, number, number][] = [];
  for (let f = 0; f < count; f++) {
    for (let j = 0; j < 3; j++) {
      const a = indices[f * 3 + j];
      const b = indices[f * 3 + ((j + 1) % 3)];
      const other = a < b ? faceAt.get(b * verts + a) : undefined;
      if (other === undefined) continue;
      if (areas[f] > 0 && areas[other] > 0 && dot(units[f], units[other]) > SMOOTH)
        group[root(f)] = root(other);
      else borders.push([a, b, f, other]);
    }
  }

  // The direction of a surface at one of its corners, from all of its faces there.
  const corners = new Map<number, Map<number, V3>>();
  for (let f = 0; f < count; f++) {
    if (areas[f] === 0) continue;
    const g = root(f);
    for (let j = 0; j < 3; j++) {
      const v = indices[f * 3 + j];
      const p = at(v);
      const angle = between(
        unit(sub(at(indices[f * 3 + ((j + 1) % 3)]), p)),
        unit(sub(at(indices[f * 3 + ((j + 2) % 3)]), p)),
      );
      let here = corners.get(v);
      if (!here) {
        here = new Map();
        corners.set(v, here);
      }
      here.set(g, add(here.get(g) ?? [0, 0, 0], units[f], angle));
    }
  }
  const edges: Edge[] = [];
  const creases: Edges['creases'] = [];
  for (const [a, b, f, other] of borders) {
    if (root(f) === root(other)) continue;
    const along = sub(at(b), at(a));
    const length = size(along);
    // A face too narrow to tell is replaced by what its surface looks like at both ends.
    const facing = (face: number): V3 => {
      if (areas[face] > length * 0.12) return units[face];
      const g = root(face);
      const ends = [corners.get(a)?.get(g), corners.get(b)?.get(g)].filter((n) => n !== undefined);
      return ends.length > 0 ? unit(ends.map(unit).reduce((x, y) => add(x, y))) : units[face];
    };
    const [left, right] = [facing(f), facing(other)];
    const angle = Math.atan2(dot(cross(left, right), along) / (length || 1), dot(left, right));
    if (angle > SHARP) edges.push({ a, b, left, right });
    if (angle < -0.5) creases.push({ a, b });
  }
  const around = (v: number) => [...(corners.get(v)?.values() ?? [])].map(unit);
  return { edges, creases, at, around };
}

/** Length of all sharp edges in mm, without those of tiny steps. `ignore` leaves out some more. */
export function sharpLength(mesh: MeshData, ignore: (middle: V3) => boolean = () => false): number {
  const all = edgesOf(mesh);
  const { edges, at } = withoutSteps(all, new Neighbours(all, 0.5));
  let sum = 0;
  for (const { a, b } of edges) {
    const [p, q] = [at(a), at(b)];
    if (!ignore([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2])) sum += size(sub(p, q));
  }
  return sum;
}

/** Strings together the edges that go on into each other. */
function chainsOf({ edges, at }: Edges): Edge[][] {
  const from = new Map<number, number[]>();
  edges.forEach((e, i) => {
    for (const v of [e.a, e.b]) {
      const list = from.get(v);
      if (list) list.push(i);
      else from.set(v, [i]);
    }
  });
  const follow = (i: number, v: number, ahead: V3): number => {
    const both = from.get(v) as number[];
    if (both.length !== 2) return -1;
    const next = both[0] === i ? both[1] : both[0];
    const e = edges[next];
    const way = unit(sub(at(e.a === v ? e.b : e.a), at(v)));
    return dot(way, ahead) > 0.6 ? next : -1;
  };
  const used = new Uint8Array(edges.length);
  const turned = (e: Edge): Edge => ({ a: e.b, b: e.a, left: e.right, right: e.left });
  return edges.flatMap((first, i) => {
    if (used[i]) return [];
    used[i] = 1;
    const ahead: Edge[] = [first];
    const behind: Edge[] = [];
    for (const list of [ahead, behind]) {
      let now = i;
      for (;;) {
        const e = list[list.length - 1] ?? first;
        const [v, back] = list === ahead ? [e.b, e.a] : [e.a, e.b];
        const next = follow(now, v, unit(sub(at(v), at(back))));
        if (next < 0 || used[next]) break;
        used[next] = 1;
        const n = edges[next];
        list.push((list === ahead ? n.a : n.b) === v ? n : turned(n));
        now = next;
      }
    }
    return [[...behind.reverse(), ...ahead]];
  });
}

/** Joins edges to longer ones where neither the line nor the surfaces beside it turn. */
function straighten(chain: Edge[], at: (v: number) => V3): Edge[] {
  const out: Edge[] = [];
  let from = 0;
  const fits = (to: number): boolean => {
    const first = chain[from];
    if (dot(first.left, chain[to].left) < TWIST) return false;
    if (dot(first.right, chain[to].right) < TWIST) return false;
    const p = at(first.a);
    const way = sub(at(chain[to].b), p);
    const l = dot(way, way);
    for (let i = from; i < to; i++) {
      const d = sub(at(chain[i].b), p);
      const f = l > 0 ? Math.max(0, Math.min(1, dot(d, way) / l)) : 0;
      if (size(sub(d, add([0, 0, 0], way, f))) > STRAY) return false;
    }
    return true;
  };
  for (let to = 1; to <= chain.length; to++) {
    if (to < chain.length && to - from < 60 && fits(to)) continue;
    let [left, right]: V3[] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    for (const e of chain.slice(from, to)) {
      const l = size(sub(at(e.b), at(e.a))) + 1e-6;
      left = add(left, e.left, l);
      right = add(right, e.right, l);
    }
    const joined = { a: chain[from].a, b: chain[to - 1].b, left: unit(left), right: unit(right) };
    if (size(sub(at(joined.b), at(joined.a))) > 0.004) out.push(joined);
    from = to;
  }
  return out;
}

/** A surface narrower than this up to an inward edge is a step that nobody feels or prints. */
const STEP = 0.12;

/** Finds the edges that run beside an edge. */
export class Neighbours {
  private readonly cells = new Map<number, { p: V3; q: V3; outwards: boolean }[]>();
  private readonly reach: number;

  constructor({ edges, creases, at }: Edges, reach: number) {
    this.reach = reach;
    const enter = (list: { a: number; b: number }[], outwards: boolean) => {
      for (const { a, b } of list) {
        const [p, q] = [at(a), at(b)];
        const entry = { p, q, outwards };
        const n = Math.max(1, Math.ceil(size(sub(q, p)) / (reach * 0.7)));
        let last = -1;
        for (let i = 0; i <= n; i++) {
          const m = add(p, sub(q, p), i / n);
          const key = this.key(m[0] / reach, m[1] / reach, m[2] / reach);
          if (key === last) continue;
          last = key;
          const cell = this.cells.get(key);
          if (cell) cell.push(entry);
          else this.cells.set(key, [entry]);
        }
      }
    };
    enter(edges, true);
    enter(creases, false);
  }

  private key(x: number, y: number, z: number): number {
    return ((Math.floor(x) + 512) * 1024 + Math.floor(y) + 512) * 1024 + Math.floor(z);
  }

  /**
   * Width of the surface beside an edge, seen from one of its points: up to the next edge that points
   * outwards and up to the next one that points inwards, infinite beyond the reach.
   */
  width(p: V3, side: V3, along: V3): { outwards: number; inwards: number } {
    const best = { outwards: Number.POSITIVE_INFINITY, inwards: Number.POSITIVE_INFINITY };
    const [x, y, z] = [p[0] / this.reach, p[1] / this.reach, p[2] / this.reach];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let n = -1; n <= 1; n++)
          for (const e of this.cells.get(this.key(x + i, y + j, z + n)) ?? []) {
            const way = sub(e.q, e.p);
            const l = dot(way, way);
            if (Math.abs(dot(way, along)) < 0.8 * Math.sqrt(l)) continue;
            const f = l > 0 ? Math.max(0, Math.min(1, dot(sub(p, e.p), way) / l)) : 0;
            const d = sub(add(e.p, way, f), p);
            const far = size(d);
            const kind = e.outwards ? 'outwards' : 'inwards';
            if (far < 0.003 || far >= Math.min(best[kind], this.reach)) continue;
            if (dot(d, side) > 0.85 * far) best[kind] = far;
          }
    return best;
  }
}

/** Leaves out the edges of tiny steps: a cut would only make a notch of them. */
export function withoutSteps(found: Edges, neighbours: Neighbours): Edges {
  const { at } = found;
  const edges = found.edges.filter(({ a, b, left, right }) => {
    const middle = mix(at(a), at(b));
    const along = unit(sub(at(b), at(a)));
    return [cross(left, along), cross(along, right)].every(
      (side) => neighbours.width(middle, unit(side), along).inwards > STEP,
    );
  });
  return { ...found, edges };
}

/** Joins wedges that go on into each other. Each one is its outline at the beginning and at the end. */
function tube(k: ManifoldToplevel, stretch: V3[][]): Manifold {
  const m = stretch[0].length / 2;
  const rings = [stretch[0].slice(0, m), ...stretch.map((points) => points.slice(m))];
  const last = rings.length - 1;
  const tris: number[] = [];
  for (let i = 0; i < last; i++)
    for (let j = 0; j < m; j++) {
      const a = i * m + j;
      const b = i * m + ((j + 1) % m);
      tris.push(a, b + m, b, a, a + m, b + m);
    }
  for (let j = 1; j < m - 1; j++) {
    tris.push(0, j, j + 1);
    tris.push(last * m, last * m + j + 1, last * m + j);
  }
  return new k.Manifold(
    new k.Mesh({
      numProp: 3,
      vertProperties: new Float32Array(rings.flat(2)),
      triVerts: new Uint32Array(tris),
    }),
  );
}

/** Where a wedge ends: everything is pushed along it onto this plane. */
interface End {
  at: V3;
  /** Points out of the wedge. */
  out: V3;
}

/**
 * Cuts all sharp edges off, `width` along each of the two surfaces where they meet at a right angle.
 * The more acute the edge, the further back the cut and the more facets it has. The caller frees the
 * result.
 */
export function soften(k: ManifoldToplevel, solid: Manifold, width: number): Manifold {
  if (width <= 0) return solid.translate(0, 0, 0);
  const all = edgesOf(toMesh(solid));
  const neighbours = new Neighbours(all, width * 2.6);
  const found = withoutSteps(all, neighbours);
  const { at, around } = found;
  const arena = new Arena();
  const wedges: Manifold[] = [];

  /** The face that a line runs into, or that it ends at; else straight across. */
  const endAt = (v: number, along: V3, { left, right }: Edge): End => {
    const p = at(v);
    let out = along;
    let best = 0.3;
    for (const n of around(v)) {
      if (dot(n, left) > 0.8 || dot(n, right) > 0.8) continue;
      const f = dot(n, along);
      if (Math.abs(f) > best) [best, out] = [Math.abs(f), f > 0 ? n : add([0, 0, 0], n, -1)];
    }
    // Free ends go a little beyond, or a skin could be left; the others stop at the wall.
    return { at: add(p, along, OUT), out };
  };

  for (const chain of chainsOf(found)) {
    const line = straighten(chain, at);
    if (line.length === 0) continue;
    const ways = line.map((e) => unit(sub(at(e.b), at(e.a))));
    const closed = line.length > 2 && line[0].a === line[line.length - 1].b;
    const turn = Math.max(...line.map((e) => between(e.left, e.right)));
    const facets = Math.max(1, Math.ceil(turn / TURN) - 1);
    // For every edge and facet: the outline where it begins, and the same where it ends.
    const cuts = line.map((e, i): V3[][] => {
      const along = ways[i];
      const angle = between(e.left, e.right);
      const before = i > 0 ? ways[i - 1] : closed ? ways[ways.length - 1] : null;
      const after = i < line.length - 1 ? ways[i + 1] : closed ? ways[0] : null;
      const ends: End[] = [
        before
          ? { at: at(e.a), out: mean(before, along) }
          : endAt(e.a, add([0, 0, 0], along, -1), e),
        after ? { at: at(e.b), out: mean(after, along) } : endAt(e.b, along, e),
      ];
      const l = unit(cross(e.left, along));
      const r = unit(cross(along, e.right));
      const middle = add(at(e.a), sub(at(e.b), at(e.a)), 0.5);
      let depth = Math.min(width * 4, (width * Math.SQRT1_2) / Math.max(0.05, Math.cos(angle / 2)));
      for (const p of [at(e.a), middle, at(e.b)])
        for (const side of [l, r]) {
          const { outwards, inwards } = neighbours.width(p, side, along);
          // Two sharp edges share what is between them.
          depth = Math.min(depth, outwards / 2.6, Math.max(STEP / 2, inwards - OUT));
        }

      // From one surface to the other in even turns, seen along the edge.
      const steps = Array.from({ length: facets }, (_, n) => {
        const a = (angle * (n + 1)) / (facets + 1);
        return unit(add(add([0, 0, 0], l, -Math.cos(a)), e.left, -Math.sin(a)));
      });
      const across = sub(add([0, 0, 0], r, depth), add([0, 0, 0], l, depth));
      const step = size(across) / size(steps.reduce((x, y) => add(x, y)));
      const tip = add([0, 0, 0], unit(add(e.left, e.right)), CLEAR * 1.4);
      const outer = [
        add(add([0, 0, 0], l, depth), e.left, CLEAR),
        add(add([0, 0, 0], r, depth), e.right, CLEAR),
      ];
      let from = add([0, 0, 0], l, depth);
      return steps.map((way, n) => {
        const to = add(from, way, step);
        const facet = [add(from, way, -OUT), add(to, way, OUT), tip];
        if (n === facets - 1) facet.splice(2, 0, outer[1]);
        if (n === 0) facet.push(outer[0]);
        from = to;
        const points = ends.flatMap((end) =>
          facet.map((x) => {
            const p = add(at(e.a), x);
            return add(p, along, dot(sub(end.at, p), end.out) / dot(along, end.out));
          }),
        );
        // On the inside of a tight bend, the ends could pass each other.
        const half = facet.length;
        for (let i = 0; i < half; i++) {
          const gap = dot(sub(points[i + half], points[i]), along);
          if (gap < 0) points[i] = points[i + half] = add(points[i], along, gap / 2);
        }
        return points;
      });
    });
    // Where two edges meet, one cut goes on exactly where the other one stops.
    cuts.forEach((cut, i) => {
      const next = cuts[i + 1] ?? (closed ? cuts[0] : null);
      if (!next) return;
      cut.forEach((points, f) => {
        const half = points.length / 2;
        for (let n = 0; n < half; n++)
          points[n + half] = next[f][n] = mix(points[n + half], next[f][n]);
      });
    });
    // Gentle bends make one long wedge, which saves the kernel most of its work.
    let from = 0;
    for (let i = 1; i <= cuts.length; i++) {
      if (i < cuts.length && i - from < 48 && dot(ways[i - 1], ways[i]) > 0.93) continue;
      for (let f = 0; f < facets; f++) {
        const stretch = cuts.slice(from, i).map((cut) => cut[f]);
        wedges.push(
          arena.keep(stretch.length > 1 ? tube(k, stretch) : k.Manifold.hull(stretch[0])),
        );
      }
      from = i;
    }
  }
  if (wedges.length === 0) return solid.translate(0, 0, 0);
  const cut = arena.keep(solid.subtract(arena.keep(k.Manifold.union(wedges))));
  // Chips that lose their hold are no part of anything.
  const pieces = cut.decompose();
  let best = pieces[0];
  for (const p of pieces) if (p.volume() > best.volume()) best = p;
  for (const p of pieces) if (p !== best) p.delete();
  arena.free();
  return best;
}
