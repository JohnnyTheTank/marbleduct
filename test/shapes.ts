import type { MeshData } from '../src/core/geometry.ts';

/** An axis-aligned box as a mesh. */
export function box(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): MeshData {
  const positions = new Float32Array(
    [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]),
  );
  const quads = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ];
  return {
    positions,
    indices: new Uint32Array(quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d])),
  };
}

export function join(...meshes: MeshData[]): MeshData {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const m of meshes) {
    const first = positions.length / 3;
    positions.push(...m.positions);
    for (const i of m.indices) indices.push(i + first);
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

/** Edges that do not have exactly one partner running the other way. */
export function openEdges(mesh: MeshData): number {
  const count = mesh.positions.length / 3;
  const edges = new Map<number, number>();
  const { indices } = mesh;
  for (let i = 0; i < indices.length; i += 3)
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j];
      const b = indices[i + ((j + 1) % 3)];
      edges.set(a * count + b, (edges.get(a * count + b) ?? 0) + 1);
    }
  let open = 0;
  for (const [edge, n] of edges) {
    const a = Math.floor(edge / count);
    const b = edge % count;
    if (n !== 1 || edges.get(b * count + a) !== 1) open++;
  }
  return open;
}
