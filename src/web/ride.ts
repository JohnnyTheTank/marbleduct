/**
 * The camera behind a marble. The physics is ahead of the picture, so the camera knows where the
 * marble will be: it smooths over what was and what comes, and nothing lags behind.
 */

/** Seconds between two states of the physics. */
const STATE = 1 / 120;
/** The ride is in slow motion: a real marble takes a spiral in less than half a second. */
export const RIDE_SPEED = 0.5;
/** In tight turns it gets even slower, so that the picture turns no faster than this, in rad/s. */
const DIZZY = 5;
/** Slowest where a marble drops through a funnel and the camera has to turn around in one place. */
const SLOWEST = 0.1;
/** States around a moment whose turns decide about its speed. */
const HURRY = 12;

/** How far the camera follows behind the marble along its trail, in mm. */
const BEHIND = 34;
/** The camera stops this far before the bowl at the end and watches the marble settle. */
const BEFORE_BOWL = 10;
/** Height of the camera above the marble's trail: under arches and in the open. */
const LOW = 8.5;
const HIGH = 20;
/** Steepest look down, in radians. Straight down there is no telling where the front is. */
const STEEPEST = 1.15;

/** Reach of the smoothing to both sides, in states of the physics (1/120 s). */
const PATH = 8;
const PLACE = 8;
const DUCK = 4;
const TURN = 12;
const WIDE = 32;
/** How far the physics has to be ahead for all of that, in ms of its own time. */
export const RIDE_LEAD = (PATH + PLACE + WIDE + 6) * STATE * 1000;

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Direction of the look, in radians: around the vertical axis and up. */
  yaw: number;
  pitch: number;
}

export interface Surroundings {
  /** Share of the sky that can be seen from a point, 0 to 1. */
  sky: (x: number, y: number, z: number) => number;
  /** Whether a marble there has reached the end. */
  arrived: (x: number, y: number, z: number) => boolean;
  /** Direction to look at until the marble has one. */
  yaw: number;
}

export class Ride {
  /** Number of the state in which the marble arrived, -1 before. */
  arrival = -1;
  private readonly around: Surroundings;
  /** States of the marble, x, y and z in turn. */
  private readonly raw: number[] = [];
  private readonly path = new Track();
  private readonly arc: number[] = [];
  private readonly place: number[] = [];
  private readonly height: number[] = [];
  private readonly eye = new Track();
  /** Raw yaw and pitch, and how much the yaw can be trusted. */
  private readonly yaw: number[] = [];
  private readonly pitch: number[] = [];
  private readonly sure: number[] = [];
  private readonly look = new Track();
  private stale = false;

  constructor(around: Surroundings) {
    this.around = around;
  }

  /** Number of states it knows. */
  get length(): number {
    return this.raw.length / 3;
  }

  /** Takes the next state of the marble. */
  push(x: number, y: number, z: number): void {
    this.raw.push(x, y, z);
    this.stale = true;
  }

  /** Where the camera is at a moment, counted in states. */
  at(moment: number, out: Pose): Pose {
    if (this.stale) this.update();
    const last = this.length - 1;
    const i = Math.floor(moment);
    const k = moment - i;
    // A cubic B-spline: no kinks between the states, however many pictures lie in between.
    const weights = [
      (1 - k) ** 3 / 6,
      (3 * k ** 3 - 6 * k * k + 4) / 6,
      (-3 * k ** 3 + 3 * k * k + 3 * k + 1) / 6,
      k ** 3 / 6,
    ];
    out.x = out.y = out.z = out.yaw = out.pitch = 0;
    weights.forEach((w, j) => {
      const q = Math.max(0, Math.min(last, i - 1 + j));
      out.x += w * this.eye.data[q * 3];
      out.y += w * this.eye.data[q * 3 + 1];
      out.z += w * this.eye.data[q * 3 + 2];
      out.yaw += w * this.look.data[q * 2];
      out.pitch += w * this.look.data[q * 2 + 1];
    });
    return out;
  }

  /** Share of the real speed that is right for a moment. */
  speed(moment: number): number {
    const last = this.length - 1;
    const yaw = (i: number) => this.look.data[Math.max(0, Math.min(last, i)) * 2];
    const i = Math.floor(moment);
    const k = moment - i;
    // Between the mean and the largest turn, so that it slows down early and never abruptly.
    let sum = 0;
    let total = 0;
    for (let j = -HURRY; j <= HURRY + 1; j++) {
      const w = Math.max(0, 1 - ((j - k) / (HURRY + 1)) ** 2);
      sum += w * (Math.abs(yaw(i + j + 1) - yaw(i + j - 1)) / (2 * STATE)) ** 4;
      total += w;
    }
    const turn = (sum / total) ** 0.25;
    return Math.max(SLOWEST, Math.min(RIDE_SPEED, DIZZY / turn));
  }

  /**
   * Every step keeps what cannot change any more and works out the rest again, with the last state
   * standing in for those that are still to come.
   */
  private update(): void {
    this.stale = false;
    const { raw, path, arc, place, height, eye, yaw, pitch, sure, look, around } = this;
    const n = this.length;

    const first = path.done;
    for (let i = first; i < n; i++)
      for (let a = 0; a < 3; a++) path.data[i * 3 + a] = blend(raw, 3, a, i, n, CURVE);
    path.done = Math.max(0, n - PATH);

    const p = path.data;
    if (this.arrival >= first) this.arrival = -1;
    for (let i = first; i < n; i++) {
      const o = i * 3;
      const step = i ? Math.hypot(p[o] - p[o - 3], p[o + 1] - p[o - 2], p[o + 2] - p[o - 1]) : 0;
      arc[i] = (i ? arc[i - 1] : 0) + step;
      if (this.arrival < 0 && around.arrived(p[o], p[o + 1], p[o + 2])) this.arrival = i;
      const end = this.arrival < 0 ? Number.POSITIVE_INFINITY : arc[this.arrival] - BEFORE_BOWL;
      this.along(Math.min(arc[i] - BEHIND, end), i, place, o);
      height[i] = this.headroom(i);
    }

    const from = eye.done;
    for (let i = from; i < n; i++) {
      for (let a = 0; a < 3; a++) eye.data[i * 3 + a] = blend(place, 3, a, i, n, STEADY);
      eye.data[i * 3 + 2] += this.lift(i, n);
    }
    eye.done = Math.max(0, path.done - PLACE);

    for (let i = from; i < n; i++) {
      const x = p[i * 3] - eye.data[i * 3];
      const y = p[i * 3 + 1] - eye.data[i * 3 + 1];
      const z = p[i * 3 + 2] - eye.data[i * 3 + 2];
      const flat = Math.hypot(x, y);
      const before = i ? yaw[i - 1] : around.yaw;
      // Falling through a funnel, the marble is right below. What counts is where it goes next.
      sure[i] = smoothstep(flat, 6, 20) + 1e-4;
      const turn = Math.atan2(y, x) - before;
      yaw[i] = before + (sure[i] > 0.02 ? Math.atan2(Math.sin(turn), Math.cos(turn)) : 0);
      pitch[i] = Math.max(-STEEPEST, Math.atan2(z, flat));
    }

    for (let i = look.done; i < n; i++) {
      const near = blend(yaw, 1, 0, i, n, QUICK, sure);
      const far = blend(yaw, 1, 0, i, n, SLOW, sure);
      const trust = blend(sure, 1, 0, i, n, QUICK);
      look.data[i * 2] = far + (near - far) * trust;
      look.data[i * 2 + 1] = blend(pitch, 1, 0, i, n, QUICK);
    }
    look.done = Math.max(0, eye.done - WIDE);
  }

  /** The point of the trail at a distance from its beginning. */
  private along(distance: number, last: number, out: number[], o: number): void {
    const { arc } = this;
    const p = this.path.data;
    let lo = 0;
    let hi = last;
    while (hi - lo > 1) {
      const middle = (lo + hi) >> 1;
      if (arc[middle] <= distance) lo = middle;
      else hi = middle;
    }
    const span = arc[hi] - arc[lo];
    const k = span > 0 ? Math.max(0, Math.min(1, (distance - arc[lo]) / span)) : 0;
    for (let a = 0; a < 3; a++) out[o + a] = p[lo * 3 + a] + (p[hi * 3 + a] - p[lo * 3 + a]) * k;
  }

  /** In the open the camera looks over the walls; it is down before the track dives under an arch. */
  private headroom(i: number): number {
    const { arc } = this;
    const p = this.path.data;
    let open = 1;
    let seen = Number.POSITIVE_INFINITY;
    for (let j = i; j >= 0 && arc[i] - arc[j] < BEHIND + 8; j--) {
      if (seen - arc[j] < 2) continue;
      seen = arc[j];
      open = Math.min(open, this.around.sky(p[j * 3], p[j * 3 + 1], p[j * 3 + 2] + 15));
    }
    return LOW + (HIGH - LOW) * smoothstep(open, 0.3, 0.6);
  }

  private lift(i: number, n: number): number {
    let sum = 0;
    for (let j = -DUCK; j <= DUCK; j++) {
      let least = HIGH;
      for (let q = -DUCK; q <= DUCK; q++)
        least = Math.min(least, this.height[Math.max(0, Math.min(n - 1, i + j + q))]);
      sum += least * GENTLE[j + DUCK];
    }
    return sum;
  }
}

/** Numbers for every state, of which the first `done` are final. */
class Track {
  readonly data: number[] = [];
  done = 0;
}

/** Weights that fade out to both sides. */
function bell(reach: number): number[] {
  const w = Array.from(
    { length: 2 * reach + 1 },
    (_, i) => 1 + Math.cos((Math.PI * (i - reach)) / (reach + 1)),
  );
  const sum = w.reduce((a, b) => a + b);
  return w.map((x) => x / sum);
}

/** Like a bell, but parabolas stay what they are: the camera does not cut corners into the wall. */
function curved(reach: number): number[] {
  const w = bell(reach);
  const moment = (power: number) => w.reduce((sum, x, i) => sum + x * (i - reach) ** power, 0);
  const [a, b, c] = [moment(0), moment(2), moment(4)];
  return w.map((x, i) => (x * (c - b * (i - reach) ** 2)) / (a * c - b * b));
}

const CURVE = curved(PATH);
const STEADY = curved(PLACE);
const GENTLE = bell(DUCK);
const QUICK = bell(TURN);
const SLOW = bell(WIDE);

/** Weighted mean around state `i` of `n`; `width` numbers belong to a state, `a` is the one meant. */
function blend(
  data: number[],
  width: number,
  a: number,
  i: number,
  n: number,
  weights: number[],
  trust?: number[],
): number {
  const reach = (weights.length - 1) / 2;
  let sum = 0;
  let total = 0;
  for (let j = -reach; j <= reach; j++) {
    const q = Math.max(0, Math.min(n - 1, i + j));
    const w = weights[j + reach] * (trust ? trust[q] : 1);
    sum += data[q * width + a] * w;
    total += w;
  }
  return sum / total;
}

function smoothstep(x: number, from: number, to: number): number {
  const k = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
}
