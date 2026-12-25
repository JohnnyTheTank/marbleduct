import { beforeAll, describe, expect, it } from 'vitest';
import { Crowd } from '../src/core/crowd.ts';
import { generate } from '../src/core/generate.ts';
import { standing } from '../src/core/make.ts';
import { bakeSky } from '../src/web/bake.ts';
import { type Pose, RIDE_LEAD, Ride, type Surroundings } from '../src/web/ride.ts';

type Point = [number, number, number];
const DEGREE = Math.PI / 180;
const LEAD = Math.floor((RIDE_LEAD * 120) / 1000);
const nothing = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };

/** Shows a ride like the page does: states arrive a little ahead of the pictures. */
function show(states: Point[], around: Surroundings, pictures: number, slow = false) {
  const ride = new Ride(around);
  const poses: (Pose & { moment: number })[] = [];
  let fed = 0;
  for (let moment = 0; moment < states.length - 1; ) {
    while (fed < Math.min(states.length, Math.floor(moment) + LEAD)) ride.push(...states[fed++]);
    poses.push({ ...ride.at(moment, { ...nothing }), moment });
    moment += ((slow ? ride.speed(moment) : 1) * 120) / pictures;
  }
  return poses;
}
const at = (states: Point[], moment: number): Point => {
  const [a, b] = [states[Math.floor(moment)], states[Math.ceil(moment)]];
  return a.map((x, i) => x + (b[i] - x) * (moment % 1)) as Point;
};

describe('the ride on a spiral', () => {
  const RADIUS = 28;
  /** Turns twice a second and rocks in its channel, 1.5 mm to each side. */
  const spiral = (rocking: number): Point[] =>
    Array.from({ length: 360 }, (_, i) => {
      const angle = (i / 120) * 4 * Math.PI;
      const r = RADIUS + rocking * Math.sin((i / 120) * 2 * Math.PI * 11);
      return [Math.cos(angle) * r, Math.sin(angle) * r, 200 - i * 0.2];
    });
  const around = { sky: () => 1, arrived: () => false, yaw: 0 };
  const calm = show(spiral(0), around, 144);
  const rocky = show(spiral(1.5), around, 144);
  const inside = calm.map((p) => p.moment > 60 && p.moment < 300);

  it('does not cut the curve', () => {
    calm.forEach((p, i) => {
      if (inside[i]) expect(Math.hypot(p.x, p.y)).toBeCloseTo(RADIUS, 0);
    });
  });

  it('does not rock with the marble', () => {
    const shift = calm.map((p, i) =>
      inside[i] ? Math.hypot(p.x - rocky[i].x, p.y - rocky[i].y) : 0,
    );
    const turn = calm.map((p, i) => (inside[i] ? Math.abs(p.yaw - rocky[i].yaw) : 0));
    expect(Math.max(...shift)).toBeLessThan(0.6);
    expect(Math.max(...turn) / DEGREE).toBeLessThan(2);
  });

  it('is the same with any number of pictures a second', () => {
    const slow = show(spiral(1.5), around, 48);
    slow.forEach((p, i) => {
      expect(p.x).toBeCloseTo(rocky[i * 3].x, 6);
      expect(p.yaw).toBeCloseTo(rocky[i * 3].yaw, 6);
    });
  });

  it('goes slower where the picture would turn too fast', () => {
    const poses = show(spiral(0), around, 144, true);
    const turns = poses.slice(1).map((p, i) => Math.abs(p.yaw - poses[i].yaw) * 144);
    expect(Math.max(...turns.slice(200, -200)) / DEGREE).toBeLessThan(300);
  });
});

describe('the ride on a run with a funnel', () => {
  const states: Point[] = [];
  let poses: ReturnType<typeof show> = [];
  let arrival = 0;

  beforeAll(async () => {
    const { plan, solid, bodies, maker } = await generate('Domino', { size: 'm' });
    maker.free();
    expect(plan.pieces.some((p) => p.funnel)).toBe(true);
    const { start, finish, track } = plan;
    const forks = plan.pieces.flatMap((p) => p.fork ?? []);
    const crowd = new Crowd(standing(bodies), { marble: track.ball * 2, start, finish, forks });
    const m = crowd.drop(2, 0);
    while (m.done < 0.8 && states.length < 3000) {
      crowd.advance(5);
      states.push([m.x, m.y, m.z]);
    }
    crowd.free();
    arrival = states.length - Math.round(0.8 * 120);
    const { data, dims, min, size } = bakeSky(solid.mesh, solid.min, solid.max);
    const sky = (...p: Point) => {
      const [i, j, k] = p.map((x, a) => Math.floor(((x - min[a]) / size[a]) * dims[a]));
      if (i < 0 || j < 0 || k < 0 || i >= dims[0] || j >= dims[1] || k >= dims[2]) return 1;
      return data[(k * dims[1] + j) * dims[0] + i] / 255;
    };
    const arrived = (x: number, y: number, z: number) =>
      z < 26 && Math.hypot(x - finish.x, y - finish.y) < finish.r;
    poses = show(states, { sky, arrived, yaw: 0 }, 144, true);
  }, 30_000);

  it('never whirls around, not even when the marble falls through the hole', () => {
    const turns = poses.slice(1).map((p, i) => (Math.abs(p.yaw - poses[i].yaw) * 144) / DEGREE);
    // Looking straight down, a careless camera turns by half a circle from one picture to the next.
    expect(Math.max(...turns)).toBeLessThan(500);
  });

  it('keeps the marble in the picture', () => {
    for (const p of poses.filter((p) => p.moment > 90)) {
      const [x, y, z] = at(states, p.moment);
      const [dx, dy, dz] = [x - p.x, y - p.y, z - p.z];
      const flat = Math.cos(p.pitch);
      const ahead =
        (dx * Math.cos(p.yaw) * flat + dy * Math.sin(p.yaw) * flat + dz * Math.sin(p.pitch)) /
        Math.hypot(dx, dy, dz);
      expect(Math.acos(ahead) / DEGREE).toBeLessThan(42);
    }
  });

  it('comes to rest at the bowl', () => {
    const [last, before] = [poses[poses.length - 1], poses[poses.length - 30]];
    expect(before.moment).toBeGreaterThan(arrival);
    expect(Math.hypot(last.x - before.x, last.y - before.y, last.z - before.z)).toBeLessThan(0.1);
  });
});
