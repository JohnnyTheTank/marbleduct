/**
 * Deterministic trigonometry.
 *
 * `Math.sin` and friends may differ in the last bit between browsers. A planner that compares
 * distances would then, once in a while, grow a different run from the same word. These versions use
 * only +, -, * and /, which IEEE 754 defines exactly, so a word gives the same run everywhere.
 */
export const PI = Math.PI;
export const TAU = Math.PI * 2;

export function sin(a: number): number {
  let x = a - Math.round(a / TAU) * TAU;
  if (x > PI / 2) x = PI - x;
  else if (x < -PI / 2) x = -PI - x;
  const x2 = x * x;
  return (
    x *
    (1 +
      x2 *
        (-1 / 6 +
          x2 *
            (1 / 120 +
              x2 *
                (-1 / 5040 +
                  x2 *
                    (1 / 362880 +
                      x2 * (-1 / 39916800 + x2 * (1 / 6227020800 - x2 / 1307674368000)))))))
  );
}

export function cos(a: number): number {
  return sin(a + PI / 2);
}

function atan(z: number): number {
  if (z < 0) return -atan(-z);
  if (z > 1) return PI / 2 - atan(1 / z);
  // Halving the angle twice brings the series down to a few terms.
  const a = z / (1 + Math.sqrt(1 + z * z));
  const b = a / (1 + Math.sqrt(1 + a * a));
  const b2 = b * b;
  let sum = 0;
  for (let n = 23; n >= 1; n -= 2) sum = 1 / n - b2 * sum;
  return 4 * b * sum;
}

export function atan2(y: number, x: number): number {
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
  return y > 0 ? PI / 2 : y < 0 ? -PI / 2 : 0;
}

export function acos(c: number): number {
  return atan2(Math.sqrt(Math.max(0, 1 - c * c)), c);
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export const square = (x: number): number => x * x;

export function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smooth 0..1 ramp. */
export function smooth(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/** Area of a closed ring, negative if it runs clockwise. */
export function signedArea(ring: readonly (readonly [number, number])[]): number {
  let sum = 0;
  ring.forEach(([x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length];
    sum += x * v - u * y;
  });
  return sum / 2;
}
