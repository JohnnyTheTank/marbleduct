/** Many marbles on one run: feeding them in, noticing which arrive, and unsticking jams. */
import type { MeshData } from './geometry.ts';
import { trackSpec } from './params.ts';
import { type Marble, MarbleWorld, SIM_DT, type Surface } from './sim.ts';
import type { Start, SwitchInfo } from './types.ts';

export interface Course {
  /** Marble diameter in mm. */
  marble: number;
  start: Start;
  finish: { x: number; y: number; r: number };
  /** Switches with a flipper. */
  forks: SwitchInfo[];
}

export interface Rolling {
  id: number;
  marble: Marble;
  /** Position in mm. */
  x: number;
  y: number;
  z: number;
  /** Speed in mm/s. */
  speed: number;
  age: number;
  /** Seconds without moving. */
  still: number;
  state: 'rolling' | 'arrived' | 'spilled';
  /** Seconds since it arrived or fell off. */
  done: number;
}

/** Marbles in the hopper at which the feeder waits. */
const FULL = 2;
/** Seconds between two marbles that are wanted at once. */
const AT_ONCE = 0.12;

export class Crowd {
  readonly world: MarbleWorld;
  readonly marbles: Rolling[] = [];
  arrived = 0;
  spilled = 0;
  /** Marbles still to be dropped, one after the other. */
  waiting = 0;
  /** Marbles that cut in: they fall as soon as there is room. */
  urgent = 0;
  /** Seconds between two marbles, if the hopper has room. */
  every = 0.35;
  /** Keep the hopper from overflowing. */
  polite = true;
  readonly course: Course;
  private sinceDrop = Number.POSITIVE_INFINITY;
  private nextId = 0;

  constructor(mesh: MeshData, course: Course, surface?: Surface) {
    this.world = new MarbleWorld(mesh, surface);
    this.course = course;
    for (const fork of course.forks) this.world.addFlipper(fork, trackSpec(course.marble));
  }

  drop(dx = 0, dy = 0, height = 34): Rolling {
    const { start, marble } = this.course;
    const id = this.nextId++;
    // No two marbles are the same size.
    const radius = marble / 2 - 0.12 * ((id * 7) % 3);
    const x = start.hopper.x + dx;
    const y = start.hopper.y + dy;
    const z = start.z + height;
    const m: Rolling = {
      id,
      marble: this.world.addMarble(x, y, z, radius),
      x,
      y,
      z,
      speed: 0,
      age: 0,
      still: 0,
      state: 'rolling',
      done: 0,
    };
    this.marbles.push(m);
    this.sinceDrop = 0;
    return m;
  }

  remove(m: Rolling): void {
    this.world.removeMarble(m.marble);
    this.marbles.splice(this.marbles.indexOf(m), 1);
  }

  clear(): void {
    for (const m of [...this.marbles]) this.remove(m);
    this.waiting = 0;
    this.urgent = 0;
  }

  /** Moves everything on by `steps` simulation steps. */
  advance(steps: number): void {
    const dt = SIM_DT * steps;
    this.sinceDrop += dt;
    const wanted = this.urgent > 0 || this.waiting > 0;
    const due = this.urgent > 0 ? AT_ONCE : this.every;
    if (wanted && this.sinceDrop >= due && !(this.polite && this.hopperFull())) {
      if (this.urgent > 0) this.urgent--;
      else this.waiting--;
      const a = this.nextId * 2.4;
      const spread = 2 + ((this.nextId * 5) % 5);
      this.drop(Math.cos(a) * spread, Math.sin(a) * spread);
    }
    for (let i = 0; i < steps; i++) this.world.step();
    const { finish } = this.course;
    for (const m of this.marbles) {
      const p = m.marble.body.translation();
      const v = m.marble.body.linvel();
      m.x = p.x * 10;
      m.y = p.y * 10;
      m.z = p.z * 10;
      m.speed = Math.hypot(v.x, v.y, v.z) * 10;
      m.age += dt;
      if (m.state !== 'rolling') {
        m.done += dt;
        continue;
      }
      m.still = m.speed < 6 ? m.still + dt : 0;
      if (Math.hypot(m.x - finish.x, m.y - finish.y) < finish.r && m.z < 26) {
        m.state = 'arrived';
        this.arrived++;
      } else if (m.z < m.marble.radius + 0.6) {
        m.state = 'spilled';
        this.spilled++;
      }
    }
  }

  private hopperFull(): boolean {
    const { start } = this.course;
    let n = 0;
    for (const m of this.marbles)
      if (
        m.state === 'rolling' &&
        m.z > start.z + 2 &&
        Math.hypot(m.x - start.hopper.x, m.y - start.hopper.y) < 40
      )
        n++;
    return n >= FULL;
  }

  /** A little tap against marbles that got wedged. Returns how many needed one. */
  tap(after = 1.2): number {
    let n = 0;
    for (const m of this.marbles) {
      if (m.state !== 'rolling' || m.still < after) continue;
      const a = m.id * 1.7 + m.age * 9;
      const { body } = m.marble;
      const v = body.linvel();
      body.setLinvel({ x: v.x + Math.cos(a) * 9, y: v.y + Math.sin(a) * 9, z: v.z + 16 }, true);
      m.still = after * 0.5;
      n++;
    }
    return n;
  }

  free(): void {
    this.world.free();
  }
}
