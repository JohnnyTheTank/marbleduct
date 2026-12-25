import { atan2, PI, sin } from './dmath.ts';
import type { MeshData } from './geometry.ts';

export interface Floating {
  at: [number, number, number];
  /** How far the part grows on its own before it meets something that stands on the bed, in mm. */
  height: number;
}

export interface PrintCheck {
  /** Area of downward faces flatter than the limit, away from the bed, in mm². */
  overhang: number;
  /** Largest connected such area. */
  worstOverhang: number;
  /** A point on it. */
  worstAt: [number, number, number] | null;
  /** Spots where a layer would start in mid-air and grow for more than a layer before it connects. */
  floating: Floating[];
}

/** Checks what a printer without supports cannot do: flat ceilings and parts that start in mid-air. */
export function checkPrint(mesh: MeshData, maxAngle = 50, layer = LAYER): PrintCheck {
  const { positions: v, indices } = mesh;
  // The angle is measured from the vertical: 45 is a gable, 90 a flat ceiling.
  const limit = -sin((maxAngle * PI) / 180);
  const bed = 0.05;
  const flat: number[] = [];
  const area: number[] = [];
  let overhang = 0;
  const n = v.length / 3;
  // Which way a vertex faces: a low point only starts in mid-air when it faces down, the bottom of a
  // bowl faces up. The faces around it count by their angle there. Counted by their area, a pit with
  // large walls that lean inwards would face down.
  const facing = new Float64Array(n);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i];
    const b = indices[i + 1];
    const c = indices[i + 2];
    const ax = v[a * 3];
    const ay = v[a * 3 + 1];
    const az = v[a * 3 + 2];
    const ux = v[b * 3] - ax;
    const uy = v[b * 3 + 1] - ay;
    const uz = v[b * 3 + 2] - az;
    const wx = v[c * 3] - ax;
    const wy = v[c * 3 + 1] - ay;
    const wz = v[c * 3 + 2] - az;
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    const minZ = Math.min(az, v[b * 3 + 2], v[c * 3 + 2]);
    if (len > 1e-9 && nz / len < limit && minZ > bed) {
      overhang += len / 2;
      flat.push(i);
      area.push(len / 2);
    }
    // A needle has no direction of its own.
    const uu = ux * ux + uy * uy + uz * uz;
    const ww = wx * wx + wy * wy + wz * wz;
    const uw = ux * wx + uy * wy + uz * wz;
    if (len <= 1e-4 * Math.max(uu, ww)) continue;
    const up = nz / len;
    const atA = atan2(len, uw);
    const atB = atan2(len, uu - uw);
    facing[a] += up * atA;
    facing[b] += up * atB;
    facing[c] += up * (PI - atA - atB);
  }
  const floating = findFloating(mesh, facing, bed, layer);

  // Connected flat ceilings, joined through shared vertices.
  const group = new Map<number, number>();
  const root = (i: number): number => {
    let r = i;
    while (group.get(r) !== r) r = group.get(r) as number;
    group.set(i, r);
    return r;
  };
  for (const i of flat) {
    for (let j = 0; j < 3; j++)
      if (!group.has(indices[i + j])) group.set(indices[i + j], indices[i + j]);
    group.set(root(indices[i]), root(indices[i + 1]));
    group.set(root(indices[i + 1]), root(indices[i + 2]));
  }
  const sums = new Map<number, number>();
  flat.forEach((i, j) => {
    const r = root(indices[i]);
    sums.set(r, (sums.get(r) ?? 0) + area[j]);
  });
  let worstOverhang = 0;
  let worstAt: [number, number, number] | null = null;
  for (const [i, s] of sums) {
    if (s <= worstOverhang) continue;
    worstOverhang = s;
    worstAt = [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
  }
  return { overhang, worstOverhang, worstAt, floating };
}

/** Thinnest layer height in common use: what connects within one layer is not worth a warning. */
const LAYER = 0.28;

/**
 * Fills the surface with "water" from the bed upwards. A part that starts in mid-air shows up as a
 * separate puddle; the height at which it joins one that stands on the bed says how bad it is.
 */
function findFloating(
  mesh: MeshData,
  facing: Float64Array,
  bed: number,
  layer: number,
): Floating[] {
  const { positions: v, indices } = mesh;
  const n = facing.length;
  const start = new Uint32Array(n + 1);
  for (const i of indices) start[i + 1]++;
  for (let i = 0; i < n; i++) start[i + 1] += start[i];
  const fill = start.slice();
  const next = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    // Every edge has two triangles, so one neighbour per triangle and corner covers them all.
    next[fill[indices[i]]++] = indices[i + 1];
    next[fill[indices[i + 1]]++] = indices[i + 2];
    next[fill[indices[i + 2]]++] = indices[i];
  }
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  order.sort((a, b) => v[a * 3 + 2] - v[b * 3 + 2] || a - b);
  const parent = new Int32Array(n).fill(-1);
  /** Lowest vertex of a puddle that hangs in the air, -1 once it is connected. */
  const birth = new Int32Array(n);
  const find = (i: number): number => {
    let r = i;
    while (parent[r] !== r) r = parent[r];
    while (parent[i] !== r) {
      const up = parent[i];
      parent[i] = r;
      i = up;
    }
    return r;
  };
  const z = (i: number) => v[i * 3 + 2];
  const out: Floating[] = [];
  const settle = (low: number, at: number) => {
    const height = z(at) - z(low);
    if (height > layer) out.push({ at: [v[low * 3], v[low * 3 + 1], z(low)], height });
  };
  for (const i of order) {
    let root = -1;
    for (let j = start[i]; j < start[i + 1]; j++) {
      const q = next[j];
      if (parent[q] < 0) continue;
      const r = find(q);
      if (root < 0) {
        root = r;
      } else if (r !== root) {
        if (birth[r] < 0 && birth[root] >= 0) {
          settle(birth[root], i);
          birth[root] = -1;
        } else if (birth[root] < 0 && birth[r] >= 0) {
          settle(birth[r], i);
        } else if (birth[r] >= 0 && z(birth[r]) < z(birth[root])) {
          birth[root] = birth[r];
        }
        parent[r] = root;
      }
    }
    if (root < 0) {
      parent[i] = i;
      birth[i] = z(i) > bed && facing[i] < 0 ? i : -1;
    } else {
      parent[i] = root;
    }
  }
  // What never met the bed hangs in the air as a whole.
  const tops = new Map<number, number>();
  for (const i of order) {
    const r = find(i);
    if (birth[r] >= 0) tops.set(r, i);
  }
  for (const [r, top] of tops) settle(birth[r], top);
  return out.sort((a, b) => b.height - a.height);
}
