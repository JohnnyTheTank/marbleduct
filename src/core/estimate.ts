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
export function estimatePrint({ run, letters, flipper }: Parts): PrintEstimate {
  let volume = 0;
  let area = 0;
  for (const mesh of [run, letters, flipper?.mesh]) {
    if (!mesh) continue;
    const m = measure(mesh);
    volume += m.volume;
    area += m.area;
  }
  return { grams: 0.1197 * volume + 0.106 * area, hours: 0.0058 * volume + 0.0042 * area };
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
