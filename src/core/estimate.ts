import type { Parts } from './generate.ts';
import type { MeshData } from './geometry.ts';

export interface PrintEstimate {
  /** Filament in grams of PLA. */
  grams: number;
  hours: number;
}

/**
 * What a run costs to print with two walls, 15 % infill and 0.2 mm layers: the walls go with the
 * surface, the infill with the volume. Fitted to nine runs of all sizes, sliced in Bambu Studio for
 * the A1 in one colour. The filament was within 2 % for each of them, the time within 7 %.
 */
export function estimate(meshes: readonly MeshData[]): PrintEstimate {
  let volume = 0;
  let area = 0;
  for (const mesh of meshes) {
    const m = measure(mesh);
    volume += m.volume;
    area += m.area;
  }
  return { grams: 0.1197 * volume + 0.106 * area, hours: 0.0058 * volume + 0.0042 * area };
}

/** The same for a run that is printed as it was built, with everything on one bed. */
export const estimatePrint = ({ run, letters, flipper }: Parts): PrintEstimate =>
  estimate([run, letters, flipper?.mesh].flatMap((m) => m ?? []));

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

/** Volume in cm³ and surface in cm². */
function measure({ positions: v, indices }: MeshData): { volume: number; area: number } {
  let volume = 0;
  let area = 0;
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
  return { volume: volume / 1000, area: area / 100 };
}
