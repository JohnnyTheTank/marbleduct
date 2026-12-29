/** Prepares a finished solid for the screen: shading normals and a volume of sky visibility. */
import type { MeshData } from '../core/geometry.ts';

export interface RenderMesh {
  /** Three corners per triangle, x y z. */
  positions: Float32Array;
  /** x, y, z and the slot of the colour, four bytes per corner. */
  normals: Int8Array;
}

/** Joins parts to one mesh. The fourth byte of a normal is the number that each of them comes with. */
export function shade(parts: readonly (readonly [MeshData, number])[]): RenderMesh {
  const shaded = parts.map(([mesh, slot]) => shadePart(mesh, slot));
  const count = shaded.reduce((sum, p) => sum + p.positions.length / 3, 0);
  const positions = new Float32Array(count * 3);
  const normals = new Int8Array(count * 4);
  let at = 0;
  for (const p of shaded) {
    positions.set(p.positions, at * 3);
    normals.set(p.normals, at * 4);
    at += p.positions.length / 3;
  }
  return { positions, normals };
}

/** Corner normals that are smooth on curved faces and sharp at edges. */
function shadePart(mesh: MeshData, slot: number, creaseDegrees = 34): RenderMesh {
  const { positions: v, indices } = mesh;
  const triangles = indices.length / 3;
  const face = new Float32Array(triangles * 3);
  const size = new Float32Array(triangles);
  const start = new Uint32Array(v.length / 3 + 1);
  for (let t = 0; t < triangles; t++) {
    const a = indices[t * 3] * 3;
    const b = indices[t * 3 + 1] * 3;
    const c = indices[t * 3 + 2] * 3;
    const ux = v[b] - v[a];
    const uy = v[b + 1] - v[a + 1];
    const uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a];
    const wy = v[c + 1] - v[a + 1];
    const wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    face[t * 3] = nx / len;
    face[t * 3 + 1] = ny / len;
    face[t * 3 + 2] = nz / len;
    size[t] = len;
    for (let j = 0; j < 3; j++) start[indices[t * 3 + j] + 1]++;
  }
  for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
  const fill = start.slice();
  const around = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) around[fill[indices[i]]++] = (i / 3) | 0;

  const limit = Math.cos((creaseDegrees * Math.PI) / 180);
  const positions = new Float32Array(indices.length * 3);
  const normals = new Int8Array(indices.length * 4);
  for (let i = 0; i < indices.length; i++) {
    const t = (i / 3) | 0;
    const vertex = indices[i];
    const fx = face[t * 3];
    const fy = face[t * 3 + 1];
    const fz = face[t * 3 + 2];
    let nx = 0;
    let ny = 0;
    let nz = 0;
    for (let j = start[vertex]; j < start[vertex + 1]; j++) {
      const q = around[j];
      const qx = face[q * 3];
      const qy = face[q * 3 + 1];
      const qz = face[q * 3 + 2];
      if (qx * fx + qy * fy + qz * fz < limit) continue;
      nx += qx * size[q];
      ny += qy * size[q];
      nz += qz * size[q];
    }
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    positions[i * 3] = v[vertex * 3];
    positions[i * 3 + 1] = v[vertex * 3 + 1];
    positions[i * 3 + 2] = v[vertex * 3 + 2];
    normals[i * 4] = Math.round((nx / len) * 127);
    normals[i * 4 + 1] = Math.round((ny / len) * 127);
    normals[i * 4 + 2] = Math.round((nz / len) * 127);
    normals[i * 4 + 3] = slot;
  }
  return { positions, normals };
}

export interface SkyVolume {
  /** Visible share of the sky per voxel, 0 to 255. */
  data: Uint8Array;
  dims: [number, number, number];
  min: [number, number, number];
  /** Extent in mm. */
  size: [number, number, number];
}

const SUB = 2;
/** Runs up to size L stay below that with cells of 3 mm. */
const MOST_CELLS = 2.5e6;

/**
 * How much sky every point in space sees. For each of 25 directions, light is carried down layer by
 * layer through a voxel copy of the solid. The shader then needs a single texture read for soft
 * shading that a screen-space effect would have to compute every frame.
 */
export function bakeSky(mesh: MeshData, min: readonly number[], max: readonly number[]): SkyVolume {
  // Room for the soft shade on the ground around the run.
  const margin = 42;
  const room = (max[0] - min[0] + 2 * margin) * (max[1] - min[1] + 2 * margin) * max[2];
  // Several storeys would take too long in such small steps.
  const cell = Math.max(3, Math.cbrt(room / MOST_CELLS));
  const x0 = min[0] - margin;
  const y0 = min[1] - margin;
  const z0 = -cell;
  const nx = Math.ceil((max[0] - min[0] + 2 * margin) / cell);
  const ny = Math.ceil((max[1] - min[1] + 2 * margin) / cell);
  const nz = Math.ceil((max[2] + 9 - z0) / cell);
  const fill = voxelize(mesh, x0, y0, z0, nx, ny, nz, cell);

  const layer = nx * ny;
  const sky = new Float32Array(layer * nz);
  let total = 0;
  const rings: [number, number, number][] = [
    [90, 1, 0],
    [66, 7, 0.2],
    [42, 8, 0.6],
    [20, 9, 0.1],
  ];
  for (const [elevation, count, turn] of rings) {
    const e = (elevation * Math.PI) / 180;
    const weight = (elevation === 90 ? 0.5 : 1) * (0.35 + 0.65 * Math.sin(e));
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI * 2;
      const c = Math.cos(e) / Math.sin(e);
      carry(fill, nx, ny, nz, Math.cos(a) * c, Math.sin(a) * c, sky, weight);
      total += weight;
    }
  }
  const data = new Uint8Array(layer * nz);
  for (let i = 0; i < data.length; i++) data[i] = Math.round((sky[i] / total) * 255);
  return {
    data,
    dims: [nx, ny, nz],
    min: [x0, y0, z0],
    size: [nx * cell, ny * cell, nz * cell],
  };
}

/** Carries light down along one direction; (dx, dy) is the shift in cells per layer upwards. */
function carry(
  fill: Float32Array,
  nx: number,
  ny: number,
  nz: number,
  dx: number,
  dy: number,
  into: Float32Array,
  weight: number,
): void {
  const layer = nx * ny;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
  let above = new Float32Array(layer).fill(1);
  let here = new Float32Array(layer);
  for (let k = nz - 1; k >= 0; k--) {
    const top = (k + 1) * layer;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let light = 1;
        if (k < nz - 1) {
          light = bilinear(above, 0, nx, ny, i + dx, j + dy, 1);
          for (let s = 1; s <= steps && light > 0.01; s++) {
            const f = s / steps;
            const solid = bilinear(fill, top, nx, ny, i + dx * f, j + dy * f, 0);
            light *= 1 - Math.min(1, solid * (steps > 1 ? 0.75 : 1));
          }
        }
        here[j * nx + i] = light;
        into[k * layer + j * nx + i] += light * weight;
      }
    }
    [above, here] = [here, above];
  }
}

function bilinear(
  a: Float32Array,
  offset: number,
  nx: number,
  ny: number,
  x: number,
  y: number,
  outside: number,
): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return outside;
  const fx = x - i;
  const fy = y - j;
  const o = offset + j * nx + i;
  return (
    (a[o] * (1 - fx) + a[o + 1] * fx) * (1 - fy) + (a[o + nx] * (1 - fx) + a[o + nx + 1] * fx) * fy
  );
}

/** Share of every voxel that is solid, from the heights at which vertical lines cross the surface. */
function voxelize(
  mesh: MeshData,
  x0: number,
  y0: number,
  z0: number,
  nx: number,
  ny: number,
  nz: number,
  cell: number,
): Float32Array {
  const { positions: v, indices } = mesh;
  const step = cell / SUB;
  const w = nx * SUB;
  const h = ny * SUB;
  const columns: number[][] = Array.from({ length: w * h });
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ax = (v[a] - x0) / step - 0.5;
    const ay = (v[a + 1] - y0) / step - 0.5;
    const bx = (v[b] - x0) / step - 0.5;
    const by = (v[b + 1] - y0) / step - 0.5;
    const cx = (v[c] - x0) / step - 0.5;
    const cy = (v[c + 1] - y0) / step - 0.5;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-7) continue;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx)));
    const i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy)));
    const j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const u = ((bx - i) * (cy - j) - (cx - i) * (by - j)) / area;
        const s = ((cx - i) * (ay - j) - (ax - i) * (cy - j)) / area;
        const r = 1 - u - s;
        if (u < 0 || s < 0 || r < 0) continue;
        const z = u * v[a + 2] + s * v[b + 2] + r * v[c + 2];
        const o = j * w + i;
        columns[o] ??= [];
        columns[o].push(z);
      }
    }
  }
  const out = new Float32Array(nx * ny * nz);
  const share = 1 / (SUB * SUB);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const zs = columns[j * w + i];
      if (!zs) continue;
      zs.sort((p, q) => p - q);
      const base = ((j / SUB) | 0) * nx + ((i / SUB) | 0);
      for (let q = 0; q + 1 < zs.length; q += 2) {
        const lo = (zs[q] - z0) / cell;
        const hi = (zs[q + 1] - z0) / cell;
        for (let k = Math.max(0, Math.floor(lo)); k <= Math.min(nz - 1, Math.floor(hi)); k++) {
          const cover = Math.min(hi, k + 1) - Math.max(lo, k);
          if (cover > 0) out[k * nx * ny + base] += cover * share;
        }
      }
    }
  }
  return out;
}
