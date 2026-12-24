import { beforeAll, describe, expect, it } from 'vitest';
import type { MeshData } from '../src/core/geometry.ts';
import { loadPhysics, MarbleWorld, SIM_DT } from '../src/core/sim.ts';

beforeAll(loadPhysics);

/** A ramp of many small triangles, like the ones a real run is made of. */
function ramp(grade: number, length = 600, cell = 3): MeshData {
  const nx = Math.round(length / cell);
  const ny = 20;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= ny; j++) {
      positions.push(i * cell, (j - ny / 2) * cell, 200 - i * cell * grade);
      if (i < nx && j < ny) {
        const a = i * (ny + 1) + j;
        indices.push(a, a + ny + 1, a + 1, a + 1, a + ny + 1, a + ny + 2);
      }
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices) };
}

function rollDown(grade: number, rolling: number, seconds: number): number {
  const world = new MarbleWorld(ramp(grade), { friction: 0.4, restitution: 0, rolling });
  const angle = Math.atan(grade);
  const r = 8;
  const m = world.addMarble(
    10 + Math.sin(angle) * r,
    0.7,
    200 - 10 * grade + Math.cos(angle) * r,
    r,
  );
  const x0 = m.body.translation().x;
  for (let i = 0; i < seconds / SIM_DT; i++) world.step();
  const distance = ((m.body.translation().x - x0) * 10) / Math.cos(angle);
  world.free();
  return distance;
}

describe('marble physics', () => {
  it('rolls down a triangulated ramp as fast as a solid ball should', () => {
    const grade = 0.08;
    const angle = Math.atan(grade);
    const expected = 0.5 * (5 / 7) * 9810 * Math.sin(angle) * 1.2 ** 2;
    expect(rollDown(grade, 0, 1.2) / expected).toBeCloseTo(1, 1);
    expect(Math.abs(rollDown(grade, 0, 1.2) / expected - 1)).toBeLessThan(0.02);
  });

  it('loses the energy that rolling resistance takes', () => {
    const grade = 0.08;
    const angle = Math.atan(grade);
    const c = 0.02;
    const expected = 0.5 * (5 / 7) * 9810 * (Math.sin(angle) - c * Math.cos(angle)) * 1.2 ** 2;
    expect(Math.abs(rollDown(grade, c, 1.2) / expected - 1)).toBeLessThan(0.03);
  });

  it('stays put when the slope is weaker than the rolling resistance', () => {
    expect(rollDown(0.008, 0.02, 1)).toBeLessThan(1);
  });
});
