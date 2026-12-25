/** Moves and turns without scaling. */
import { cos, sin } from './dmath.ts';
import type { MeshData } from './geometry.ts';

export interface Turned {
  /** Rotation as a quaternion x, y, z, w. It comes first. */
  turn: [number, number, number, number];
  shift: [number, number, number];
}

export const STILL: Turned = { turn: [0, 0, 0, 1], shift: [0, 0, 0] };

type V3 = [number, number, number];

export function rotate([x, y, z, w]: Turned['turn'], [a, b, c]: V3): V3 {
  const tx = 2 * (y * c - z * b);
  const ty = 2 * (z * a - x * c);
  const tz = 2 * (x * b - y * a);
  return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
}

/** Rotation around an axis of length 1, in radians. */
export function around([x, y, z]: V3, angle: number): Turned['turn'] {
  const s = sin(angle / 2);
  return [x * s, y * s, z * s, cos(angle / 2)];
}

/** First `a`, then `b`. */
export function follow(a: Turned, b: Turned): Turned {
  const [x, y, z, w] = b.turn;
  const [p, q, r, s] = a.turn;
  const [i, j, k] = rotate(b.turn, a.shift);
  return {
    turn: [
      w * p + x * s + y * r - z * q,
      w * q - x * r + y * s + z * p,
      w * r + x * q - y * p + z * s,
      w * s - x * p - y * q - z * r,
    ],
    shift: [i + b.shift[0], j + b.shift[1], k + b.shift[2]],
  };
}

/** The way back. */
export function inverse({ turn: [x, y, z, w], shift }: Turned): Turned {
  const turn: Turned['turn'] = [-x, -y, -z, w];
  const [a, b, c] = rotate(turn, shift);
  return { turn, shift: [-a, -b, -c] };
}

export function moved({ positions: v, indices }: MeshData, { turn, shift }: Turned): MeshData {
  const positions = new Float32Array(v.length);
  for (let i = 0; i < v.length; i += 3) {
    const p = rotate(turn, [v[i], v[i + 1], v[i + 2]]);
    positions[i] = p[0] + shift[0];
    positions[i + 1] = p[1] + shift[1];
    // What lies on the bed lies exactly on it.
    const z = p[2] + shift[2];
    positions[i + 2] = Math.abs(z) < 5e-3 ? 0 : z;
  }
  return { positions, indices };
}
