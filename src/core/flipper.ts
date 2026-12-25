/**
 * The switch: the track parts around an island and joins again behind it. On the tip of the island a
 * T-shaped flipper turns on a pin. Its tongue closes one lane; the marble that takes the other lane
 * catches one of the arms and carries it along like a turnstile, which sets the tongue for the next.
 *
 * Marbles often arrive in contact with each other, and then the tongue has to get in between them.
 * Two things make that work: the tongue is so short that its tip crosses the track right where two
 * marbles touch, and the lanes drop steeply from the fork to the arms, so that the marble at the arm
 * pushes harder than the one behind it pushes back. `scripts/switch-train.ts` measures it.
 */
import { arc, chain, line, type P } from './curves.ts';
import { acos, atan2, clamp, cos, dist, PI, sin, square } from './dmath.ts';
import type { Manifold, ManifoldToplevel } from './kernel.ts';
import type { TrackSpec } from './params.ts';
import type { SwitchInfo } from './types.ts';

type V2 = [number, number];

const DEG = PI / 180;
/** Angle at which the lanes part. */
const PARTING = 50 * DEG;
const LEAD = 24;
/** Half the thickness of tongue and arms. */
const BAR = 1.2;

export interface FlipperSpec {
  /** From the pin to the tip of the tongue, and to the tip of an arm. */
  tongue: number;
  arm: number;
  /** Half the angle the flipper turns, and the angle between the tongue's back and an arm. */
  swing: number;
  spread: number;
  hub: number;
  /** Radii of the hole in the hub and of the pin. */
  bore: number;
  pin: number;
  /** Undersides of arms and tongue, and the common top, measured from the centre line beside the pin. */
  bottom: number;
  under: number;
  top: number;
  /** From the fork to the pin. */
  setback: number;
}

/** Everything is drawn for marbles of 16 mm and grows with them. */
const scale = (t: TrackSpec) => t.ball / 8;
/** Radius of the bends at the fork, and of the wider ones where the lanes join. */
const forkRadius = (t: TrackSpec) => 26 * scale(t);
const joinRadius = (t: TrackSpec) => 40 * scale(t);

/** From the fork on, the lanes fall by this much more than elsewhere, over this distance. */
const SLIDE = { length: 28, drop: 8 };
/** Height above the end of the slide, at a distance from the fork. */
const lift = (t: TrackSpec, d: number) =>
  SLIDE.drop * Math.max(1, scale(t)) * clamp(1 - d / (SLIDE.length * scale(t)), 0, 1);

export function flipperSpec(t: TrackSpec): FlipperSpec {
  const f = scale(t);
  const r = forkRadius(t);
  const hub = 3.6 - 2.4 * Math.max(0, 1 - f);
  // Distance between pin and centre line where the marble passes the hub.
  const pass = t.ball + hub + f;
  const setback = Math.sqrt(square(r + pass) - square(r));
  const tongue = 14.3 * f;
  // The track is higher at the tongue than it is beside the pin.
  const rise = lift(t, setback - tongue) - lift(t, r * atan2(setback, r));
  return {
    tongue,
    arm: pass - 1.5,
    swing: 32 * DEG,
    spread: 96 * DEG,
    hub,
    bore: hub - 1.2,
    pin: hub - 1.6,
    bottom: -2.5,
    under: rise - 2.5,
    top: rise + t.rc * 0.68,
    setback,
  };
}

/** Tapered bars from the hub outwards, as [angle, length]; 0 points in rolling direction. */
function bars(f: FlipperSpec): V2[] {
  return [
    [PI, f.tongue],
    [f.spread, f.arm],
    [-f.spread, f.arm],
  ];
}

/** Convex outlines of the flipper around its pin, turned by `angle` and grown by `margin`. */
export function flipperOutlines(f: FlipperSpec, angle = 0, margin = 0): V2[][] {
  const disc = (r: number, x: number, y: number, n: number): V2[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (2 * PI * i) / n;
      return [x + cos(a) * r, y + sin(a) * r];
    });
  const outlines = [disc(f.hub + margin, 0, 0, 32)];
  for (const [a, length] of bars(f)) {
    const tip = BAR;
    const d = length - tip;
    const points = [
      ...disc(BAR + margin, 0, 0, 16),
      ...disc(tip + margin, cos(a + angle) * d, sin(a + angle) * d, 16),
    ];
    outlines.push(hull(points));
  }
  return outlines;
}

/** Underside of each of the outlines: the tongue ends higher than hub and arms. */
export const undersides = (f: FlipperSpec) => [f.bottom, f.under, f.bottom, f.bottom];

/** Convex hull, counter-clockwise. */
function hull(points: V2[]): V2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (input: V2[]) => {
    const out: V2[] = [];
    for (const p of input) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The flipper in its place: around the pin, with the tongue pointing uphill. */
export function buildFlipper(k: ManifoldToplevel, t: TrackSpec): Manifold {
  const f = flipperSpec(t);
  const bodies = flipperOutlines(f).map((outline, i) =>
    prism(k, [outline], undersides(f)[i], f.top),
  );
  const whole = k.Manifold.union(bodies);
  const bore = k.Manifold.cylinder(f.top - f.bottom + 2, f.bore, f.bore, 32);
  const lowered = bore.translate(0, 0, f.bottom - 1);
  const out = whole.subtract(lowered);
  for (const m of [...bodies, whole, bore, lowered]) m.delete();
  return out;
}

function prism(k: ManifoldToplevel, outlines: V2[][], from: number, to: number): Manifold {
  const section = k.CrossSection.nonZero(outlines);
  const body = section.extrude(to - from);
  const out = body.translate(0, 0, from);
  section.delete();
  body.delete();
  return out;
}

/** The room the flipper needs in every position, with its pin left standing. */
export function flipperPocket(k: ManifoldToplevel, t: TrackSpec, at: SwitchInfo): Manifold {
  const f = flipperSpec(t);
  const steps = 6;
  const turns = Array.from({ length: 2 * steps + 1 }, (_, i) =>
    flipperOutlines(f, (f.swing * (i - steps)) / steps, 0.7),
  );
  const top = f.top + t.rc;
  const rooms = undersides(f).map((under, i) =>
    prism(
      k,
      turns.map((outlines) => outlines[i]),
      under - 0.4,
      top,
    ),
  );
  const room = k.Manifold.union(rooms);
  const post = k.Manifold.cylinder(f.top - 1 - (f.bottom - 0.4), f.pin, f.pin, 32);
  const pin = post.translate(0, 0, f.bottom - 0.4);
  const hollow = room.subtract(pin);
  const turned = hollow.rotate([0, 0, (at.h * 180) / PI]);
  const out = turned.translate(at.x, at.y, at.z);
  for (const m of [...rooms, room, post, pin, hollow, turned]) m.delete();
  return out;
}

export interface Lanes {
  /** Both lanes from the join up to the fork; the first one goes on to the lead-in. */
  main: P[];
  other: P[];
  fork: SwitchInfo;
}

/** Plans a switch uphill, starting where the lanes join. */
export function switchLanes(from: P, dir: number, grade: number, t: TrackSpec): Lanes {
  const r = forkRadius(t);
  const wide = joinRadius(t);
  const width = 2 * r * (1 - cos(PARTING));
  const join = acos(1 - width / (2 * wide));
  const lane = (side: number) => [
    (p: P) => arc(p, side, wide, join, grade),
    (p: P) => arc(p, -side, wide, join, grade),
    (p: P) => arc(p, -side, r, PARTING, grade),
    (p: P) => arc(p, side, r, PARTING, grade),
  ];
  const slope = (points: P[]) => {
    let d = 0;
    // From the fork, which is the last point, back down.
    for (let i = points.length - 1; i >= 0; i--) {
      if (i < points.length - 1)
        d += dist(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);
      points[i].z += lift(t, d);
    }
    return points;
  };
  const other = slope(chain(from, lane(-dir)));
  const short = slope(chain(from, lane(dir)));
  const main = [...short, ...line(short[short.length - 1], LEAD, grade).slice(1)];
  const f = flipperSpec(t);
  const tip = other[other.length - 1];
  const beside = r * atan2(f.setback, r);
  return {
    main,
    other,
    fork: {
      x: tip.x - cos(from.h) * f.setback,
      y: tip.y - sin(from.h) * f.setback,
      z: tip.z - grade * beside - (lift(t, 0) - lift(t, beside)),
      h: from.h + PI,
    },
  };
}
