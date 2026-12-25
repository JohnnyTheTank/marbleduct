/**
 * The switch: the track parts around an island and joins again behind it. On the tip of the island a
 * T-shaped flipper turns on a pin. Its tongue closes one lane; the marble that takes the other lane
 * catches one of the arms and carries it along like a turnstile, which sets the tongue for the next.
 */
import { arc, chain, line, type P } from './curves.ts';
import { acos, atan2, cos, PI, sin } from './dmath.ts';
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
  /** Underside and top, measured from the centre line beside the pin. */
  bottom: number;
  top: number;
  /** From the fork to the pin. */
  setback: number;
}

/** Everything is drawn for marbles of 16 mm; larger ones need a larger switch. */
const scale = (t: TrackSpec) => Math.max(1, t.ball / 8);
/** Radius of the bends at the fork, and of the wider ones where the lanes join. */
const forkRadius = (t: TrackSpec) => 26 * scale(t);
const joinRadius = (t: TrackSpec) => 40 * scale(t);

export function flipperSpec(t: TrackSpec): FlipperSpec {
  const f = scale(t);
  const r = forkRadius(t);
  const hub = 4.4;
  // Distance between pin and centre line where the marble passes the hub.
  const pass = t.ball + hub + 1.3 * f;
  const setback = Math.sqrt((r + pass) ** 2 - r ** 2);
  // The tongue ends a little past the fork, close to the outer wall of the lane it closes. Any
  // longer, and it runs into the next marble while it turns.
  const past = 10.5 * f;
  const reach = setback - past;
  const side = t.rc + (r - Math.sqrt(r * r - past * past)) - BAR - 0.8;
  const swing = atan2(side, reach);
  const arm = pass - 1.5;
  // At the end of its turn, the arm is this far out of the marble's way.
  const clear = 3.4 * f;
  const nearest = atan2(-r, -setback);
  const released = nearest + acos((pass - t.ball - BAR - clear) / (arm - BAR));
  return {
    tongue: Math.sqrt(side * side + reach * reach),
    arm,
    swing,
    spread: swing - released,
    hub,
    bore: 2.6,
    pin: 2.2,
    bottom: -2.5,
    top: t.rc * 0.68,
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

/** The flipper as a part of its own, standing on the bed around the origin. */
export function buildFlipper(k: ManifoldToplevel, t: TrackSpec): Manifold {
  const f = flipperSpec(t);
  const section = k.CrossSection.nonZero(flipperOutlines(f));
  const body = section.extrude(f.top - f.bottom);
  const bore = k.Manifold.cylinder(f.top - f.bottom + 2, f.bore, f.bore, 32);
  const lowered = bore.translate(0, 0, -1);
  const out = body.subtract(lowered);
  for (const m of [section, body, bore, lowered]) m.delete();
  return out;
}

/** The room the flipper needs in every position, with its pin left standing. */
export function flipperPocket(k: ManifoldToplevel, t: TrackSpec, at: SwitchInfo): Manifold {
  const f = flipperSpec(t);
  const floor = f.bottom - 0.4;
  const height = t.rc + 4 - floor;
  const shapes: V2[][] = [];
  const steps = 6;
  for (let i = -steps; i <= steps; i++)
    shapes.push(...flipperOutlines(f, (f.swing * i) / steps, 0.7));
  const section = k.CrossSection.nonZero(shapes);
  const room = section.extrude(height);
  const pin = k.Manifold.cylinder(f.top - 1 - floor, f.pin, f.pin, 32);
  const hollow = room.subtract(pin);
  const turned = hollow.rotate([0, 0, (at.h * 180) / PI]);
  const out = turned.translate(at.x, at.y, at.z + floor);
  for (const m of [section, room, pin, hollow, turned]) m.delete();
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
  const other = chain(from, lane(-dir));
  const main = chain(from, [...lane(dir), (p) => line(p, LEAD, grade)]);
  const f = flipperSpec(t);
  const tip = other[other.length - 1];
  return {
    main,
    other,
    fork: {
      x: tip.x - cos(from.h) * f.setback,
      y: tip.y - sin(from.h) * f.setback,
      z: tip.z - grade * r * atan2(f.setback, r),
      h: from.h + PI,
    },
  };
}
