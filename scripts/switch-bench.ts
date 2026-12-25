/** A straight track with one switch, shared by the test benches and the tests. */
import { buildRun, describe, type MeshData } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { type TrackSpec, trackSpec } from '../src/core/params.ts';
import { loadPhysics, type Marble, MarbleWorld, type Surface } from '../src/core/sim.ts';
import { switchPlan } from '../src/core/testpiece.ts';
import type { SwitchInfo } from '../src/core/types.ts';

export async function switchBench(diameter = 16) {
  const [k] = await Promise.all([loadKernel(), loadPhysics()]);
  const t = trackSpec(diameter);
  const plan = switchPlan(t, 60, 30, 30);
  const fork = plan.pieces[1].fork;
  if (!fork) throw new Error('The bench has no switch.');
  const [top] = plan.pieces[0].chunks[0];
  return { k, t, plan, fork, top, end: 0, solid: describe(buildRun(k, plan)) };
}

/** What the bench needs to know: a solid with a switch in it, where its track begins and ends. */
export interface SwitchBench {
  t: TrackSpec;
  fork: SwitchInfo;
  top: { x: number; y: number; z: number };
  end: number;
  solid: { mesh: MeshData };
}

export interface Traveller {
  marble: Marble;
  /** Lane it took: 1 is left, -1 right, 0 not there yet. */
  side: number;
  /** Seconds without moving, and since it was put on the track. */
  still: number;
  age: number;
  state: 'rolling' | 'through' | 'stuck' | 'lost';
}

/** The bench with marbles on it. */
export class SwitchTrack {
  readonly travellers: Traveller[] = [];
  readonly world: MarbleWorld;
  private readonly bench: SwitchBench;

  constructor(bench: SwitchBench, surface?: Surface, side: 1 | -1 = 1) {
    this.bench = bench;
    this.world = new MarbleWorld(bench.solid.mesh, surface);
    this.world.addFlipper(bench.fork, bench.t, side);
  }

  /** Puts a marble on the track, `ahead` mm from its beginning, rolling at `speed` mm/s. */
  add(radius: number, ahead: number, aside = 0, speed = 0): void {
    const { top } = this.bench;
    const z = top.z - 0.057 * ahead + 0.4;
    const marble = this.world.addMarble(top.x + ahead, top.y + aside, z, radius);
    marble.body.setLinvel({ x: speed / 10, y: 0, z: -0.0057 * speed }, true);
    marble.body.setAngvel({ x: 0, y: speed / radius, z: 0 }, true);
    this.travellers.push({ marble, side: 0, still: 0, age: 0, state: 'rolling' });
  }

  get rolling(): boolean {
    return this.travellers.some((o) => o.state === 'rolling');
  }

  /** One sixtieth of a second. */
  advance(): void {
    for (let i = 0; i < 10; i++) this.world.step();
    for (const o of this.travellers) {
      if (o.state !== 'rolling') continue;
      const p = o.marble.body.translation();
      const v = o.marble.body.linvel();
      o.age += 1 / 60;
      o.still = Math.hypot(v.x, v.y, v.z) * 10 < 6 ? o.still + 1 / 60 : 0;
      if (!o.side && p.x * 10 > this.bench.fork.x + 15) o.side = Math.sign(p.y);
      if (p.z < 1.2) o.state = 'lost';
      else if (p.x * 10 > this.bench.end - 2) o.state = 'through';
      else if (o.still > 1.5) o.state = 'stuck';
      if (o.state !== 'rolling') this.world.removeMarble(o.marble);
    }
  }
}
