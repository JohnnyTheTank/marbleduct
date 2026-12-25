/** Straight and round stretches of a centre line, planned uphill. */
import { cos, PI, sin } from './dmath.ts';
import type { Sample } from './types.ts';

/** Point while climbing: heading points uphill. */
export interface P {
  x: number;
  y: number;
  z: number;
  h: number;
  k: number;
}

const STEP = 2.5;

export function line(from: P, length: number, grade: number): P[] {
  const n = Math.max(2, Math.ceil(length / STEP));
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const d = (length * i) / n;
    out.push({
      x: from.x + cos(from.h) * d,
      y: from.y + sin(from.h) * d,
      z: from.z + grade * d,
      h: from.h,
      k: 0,
    });
  }
  return out;
}

export function arc(from: P, dir: number, r: number, angle: number, grade: number): P[] {
  const n = Math.max(3, Math.ceil((r * angle) / STEP));
  const cx = from.x - sin(from.h) * dir * r;
  const cy = from.y + cos(from.h) * dir * r;
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = (angle * i) / n;
    const h = from.h + dir * a;
    out.push({
      x: cx + sin(h) * dir * r,
      y: cy - cos(h) * dir * r,
      z: from.z + grade * r * a,
      h,
      k: dir / r,
    });
  }
  return out;
}

/** Several stretches in a row; each one is given the end of the one before. */
export function chain(from: P, parts: ((from: P) => P[])[]): P[] {
  const out: P[] = [];
  let at = from;
  for (const part of parts) {
    const points = part(at);
    out.push(...(out.length ? points.slice(1) : points));
    at = points[points.length - 1];
  }
  return out;
}

/** The same stretch in rolling direction. */
export function downhill(points: P[]): Sample[] {
  return points
    .map((q) => ({ x: q.x, y: q.y, z: q.z, h: q.h + PI, k: -q.k, wl: 0, wr: 0, s: 0 }))
    .reverse();
}
