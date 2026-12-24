/**
 * Deterministic trigonometry.
 *
 * `Math.sin` and friends may differ in the last bit between browsers. A planner that compares
 * distances would then, once in a while, grow a different run from the same word. These versions use
 * only +, -, * and /, which IEEE 754 defines exactly, so a word gives the same run everywhere.
 */
export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;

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

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.sqrt(dx * dx + dy * dy);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smooth 0..1 ramp. */
export function smooth(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}
