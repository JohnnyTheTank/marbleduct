import type { MeshData } from './geometry.ts';

export interface PrintEstimate {
  /** Filament in grams of PLA. */
  grams: number;
  hours: number;
}

/** What the price of a print goes by. */
export interface Measures {
  /** In cm³. */
  volume: number;
  /** In cm². */
  area: number;
  /** In mm above the bed. */
  top: number;
}

/**
 * What a bed full of meshes costs to print with two walls, 15 % infill and 0.2 mm layers. The filament
 * goes with the surface and the volume, the time with the surface and the number of layers. Fitted to
 * eight prints, whole runs and parts of them, sliced in Bambu Studio for the A1 in one colour: the
 * filament was within 3 % for each of them, the time within 6 %.
 */
export function priceOf(measures: readonly Measures[]): PrintEstimate {
  const sum = (key: 'volume' | 'area') => measures.reduce((total, m) => total + m[key], 0);
  const top = measures.reduce((highest, m) => Math.max(highest, m.top), 0);
  return {
    grams: 0.1197 * sum('volume') + 0.106 * sum('area'),
    hours: 0.0048 * sum('area') + 0.0049 * top,
  };
}

/** The same for meshes that lie on the bed the way they are printed. */
export const estimate = (meshes: readonly MeshData[]): PrintEstimate =>
  priceOf(meshes.map(measure));

/** What one change of colour costs with an AMS: the old filament is flushed out, and a tower grows. */
export const CHANGE = { grams: 0.28, hours: 94 / 3600 };

/** How often the filament changes if meshes of several colours grow together, in layers of 0.2 mm. */
export function countChanges(shares: readonly { colour: number; mesh: MeshData }[]): number {
  const layers = new Map<number, Uint8Array>();
  for (const { colour, mesh } of shares) {
    const { positions: v, indices } = mesh;
    const steps = new Int32Array(4096);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [
        v[indices[i] * 3 + 2],
        v[indices[i + 1] * 3 + 2],
        v[indices[i + 2] * 3 + 2],
      ];
      const low = Math.max(0, Math.floor(Math.min(a, b, c) / 0.2 + 0.01));
      const high = Math.ceil(Math.max(a, b, c) / 0.2 - 0.01);
      if (high <= low || high >= steps.length) continue;
      steps[low]++;
      steps[high]--;
    }
    const seen = layers.get(colour) ?? new Uint8Array(steps.length);
    let open = 0;
    steps.forEach((step, z) => {
      open += step;
      if (open > 0) seen[z] = 1;
    });
    layers.set(colour, seen);
  }
  const all = [...layers.values()];
  let changes = 0;
  for (let z = 0; z < 4096; z++) {
    const here = all.reduce((n, seen) => n + seen[z], 0);
    changes += Math.max(0, here - 1);
  }
  return changes;
}

export function measure({ positions: v, indices }: MeshData): Measures {
  let volume = 0;
  let area = 0;
  let top = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
    const ux = v[b] - v[a];
    const uy = v[b + 1] - v[a + 1];
    const uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a];
    const wy = v[c + 1] - v[a + 1];
    const wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    area += Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
    volume += (v[a] * nx + v[a + 1] * ny + v[a + 2] * nz) / 6;
  }
  for (let i = 2; i < v.length; i += 3) top = Math.max(top, v[i]);
  return { volume: volume / 1000, area: area / 100, top };
}
