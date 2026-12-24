import type { MeshData } from './geometry.ts';

export interface PrintCheck {
  /** Area of downward faces flatter than the limit, away from the bed, in mm². */
  overhang: number;
  /** Largest connected such area. */
  worstOverhang: number;
  /** A point on it. */
  worstAt: [number, number, number] | null;
  /** Points where a layer would start in mid-air: [x, y, z]. */
  floating: [number, number, number][];
}

/** Checks what a printer without supports cannot do: flat ceilings and parts that start in mid-air. */
export function checkPrint(mesh: MeshData, maxAngle = 50): PrintCheck {
  const { positions: v, indices } = mesh;
  // The angle is measured from the vertical: 45 is a gable, 90 a flat ceiling.
  const limit = -Math.sin((maxAngle * Math.PI) / 180);
  const bed = 0.05;
  const flat: number[] = [];
  const area: number[] = [];
  let overhang = 0;
  const n = v.length / 3;
  const lower = new Uint8Array(n);
  // Sum of the face normals around a vertex: a low point only starts in mid-air when it faces down,
  // the bottom of a bowl faces up.
  const facing = new Float64Array(n);
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => {
    let r = i;
    while (parent[r] !== r) r = parent[r];
    while (parent[i] !== r) {
      const next = parent[i];
      parent[i] = r;
      i = next;
    }
    return r;
  };
  const eps = 1e-3;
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
    facing[a] += nz;
    facing[b] += nz;
    facing[c] += nz;
    // Join vertices of equal height, note vertices that have something below them.
    for (const [p, q] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const dz = v[p * 3 + 2] - v[q * 3 + 2];
      if (Math.abs(dz) < eps) parent[find(p)] = find(q);
      else lower[dz > 0 ? p : q] = 1;
    }
  }
  const grounded = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (lower[i] || v[i * 3 + 2] < bed) grounded[find(i)] = 1;
  const down = new Float64Array(n);
  for (let i = 0; i < n; i++) down[find(i)] += facing[i];
  const floating: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (find(i) === i && !grounded[i] && down[i] < 0)
      floating.push([v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]);
  }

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
