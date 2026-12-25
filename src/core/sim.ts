/**
 * Rolls marbles through the finished solid.
 *
 * The collider is the exported mesh itself, not a simplified stand-in, so what the simulation passes is
 * what the printer makes. Rapier works in centimetres here, everything outside in millimetres.
 */
import type { RevoluteImpulseJoint, RigidBody, World } from '@dimforge/rapier3d-compat';
import { cos, sin, square } from './dmath.ts';
import { flipperOutlines, flipperSpec, undersides } from './flipper.ts';
import type { MeshData } from './geometry.ts';
import type { TrackSpec } from './params.ts';
import type { Plan, SwitchInfo } from './types.ts';

export const SIM_DT = 1 / 600;
const CM = 0.1;
const GRAVITY = 981;

/** Loaded on demand, so that both workers of the page share one file. */
let RAPIER: typeof import('@dimforge/rapier3d-compat').default;
let ready: Promise<void> | null = null;
export function loadPhysics(): Promise<void> {
  ready ??= import('@dimforge/rapier3d-compat').then((module) => {
    RAPIER = module.default;
    return RAPIER.init();
  });
  // A failed download must not stay failed for good.
  ready.catch(() => {
    ready = null;
  });
  return ready;
}

export interface Surface {
  /** Coulomb friction between marble and print. */
  friction: number;
  restitution: number;
  /** Rolling resistance: loss as a share of the weight, layer lines included. */
  rolling: number;
}

export const DEFAULT_SURFACE: Surface = { friction: 0.35, restitution: 0.3, rolling: 0.012 };

const GLASS_FRICTION = 0.15;

/** Collision groups, as memberships and filter: a flipper meets marbles and nothing else. */
const FIXED = 0x0001ffff;
const FLIPPER = 0x00020004;

/** Friction of the flipper on its pin, as a rate at which its spin fades per second. */
const FLIPPER_DRAG = 9;

export interface Marble {
  body: RigidBody;
  radius: number;
}

export class MarbleWorld {
  readonly world: World;
  readonly marbles: Marble[] = [];
  readonly flippers: RigidBody[] = [];
  private readonly surface: Surface;
  private readonly spin = { x: 0, y: 0, z: 0 };

  constructor(mesh: MeshData | null, surface: Surface = DEFAULT_SURFACE) {
    this.surface = surface;
    this.world = new RAPIER.World({ x: 0, y: 0, z: -GRAVITY });
    this.world.timestep = SIM_DT;
    this.world.integrationParameters.numSolverIterations = 4;
    if (mesh) this.addMesh(mesh);
    const floor = RAPIER.ColliderDesc.cuboid(200, 200, 1).setTranslation(0, 0, -1);
    this.world.createCollider(floor.setFriction(0.5).setRestitution(0.2).setCollisionGroups(FIXED));
  }

  /** Puts a flipper on its pin, with the tongue to the left (1) or to the right (-1). */
  addFlipper(at: SwitchInfo, track: TrackSpec, side: 1 | -1 = 1): void {
    const f = flipperSpec(track);
    const place = { x: at.x * CM, y: at.y * CM, z: at.z * CM };
    const turn = (a: number) => ({ x: 0, y: 0, z: sin(a / 2), w: cos(a / 2) });
    const base = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(place.x, place.y, place.z)
        .setRotation(turn(at.h)),
    );
    // Seen from above, a tongue to the left is a turn to the right.
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(place.x, place.y, place.z)
        .setRotation(turn(at.h - side * f.swing))
        .setAngularDamping(FLIPPER_DRAG)
        .setCanSleep(false),
    );
    const under = undersides(f);
    for (const [i, outline] of flipperOutlines(f).entries()) {
      const points = outline.flatMap(([x, y]) => [
        ...[x * CM, y * CM, under[i] * CM],
        ...[x * CM, y * CM, f.top * CM],
      ]);
      const shape = RAPIER.ColliderDesc.convexHull(new Float32Array(points));
      if (!shape) continue;
      this.world.createCollider(
        shape
          .setDensity(1.24)
          .setFriction(this.surface.friction)
          .setRestitution(0.1)
          .setCollisionGroups(FLIPPER),
        body,
      );
    }
    const none = { x: 0, y: 0, z: 0 };
    const joint = this.world.createImpulseJoint(
      RAPIER.JointData.revolute(none, none, { x: 0, y: 0, z: 1 }),
      base,
      body,
      true,
    ) as RevoluteImpulseJoint;
    joint.setLimits(-f.swing, f.swing);
    this.flippers.push(body);
  }

  addMesh(mesh: MeshData): void {
    const scaled = new Float32Array(mesh.positions.length);
    for (let i = 0; i < scaled.length; i++) scaled[i] = mesh.positions[i] * CM;
    const desc = RAPIER.ColliderDesc.trimesh(
      scaled,
      mesh.indices,
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
    );
    this.world.createCollider(
      desc
        .setFriction(this.surface.friction)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setRestitution(this.surface.restitution)
        .setCollisionGroups(FIXED),
    );
  }

  addMarble(x: number, y: number, z: number, radius: number): Marble {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x * CM, y * CM, z * CM)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.ball(radius * CM)
        .setDensity(2.5)
        // Glass on glass slides much better than glass on plastic; the rougher partner decides.
        .setFriction(GLASS_FRICTION)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Max)
        .setRestitution(this.surface.restitution),
      body,
    );
    const marble = { body, radius };
    this.marbles.push(marble);
    return marble;
  }

  removeMarble(marble: Marble): void {
    this.world.removeRigidBody(marble.body);
    this.marbles.splice(this.marbles.indexOf(marble), 1);
  }

  step(): void {
    this.world.step();
    // Rolling resistance as a torque against the spin: 5/2 · c · g / r for a solid ball.
    for (const { body, radius } of this.marbles) {
      const w = body.angvel();
      const speed = Math.sqrt(w.x * w.x + w.y * w.y + w.z * w.z);
      if (speed < 1e-6) continue;
      const loss = (2.5 * this.surface.rolling * GRAVITY * SIM_DT) / (radius * CM);
      const f = Math.max(0, 1 - loss / speed);
      this.spin.x = w.x * f;
      this.spin.y = w.y * f;
      this.spin.z = w.z * f;
      body.setAngvel(this.spin, false);
    }
  }

  free(): void {
    this.world.free();
  }
}

export type RunOutcome = 'finished' | 'escaped' | 'stuck' | 'timeout';

export interface RunResult {
  outcome: RunOutcome;
  /** Seconds until the marble reached the finish bowl, or until it was given up. */
  time: number;
  /** Highest speed in mm/s. */
  topSpeed: number;
  /** Where the marble was at the end, in mm. */
  at: [number, number, number];
  /** Rolled distance along the track where it was last seen. */
  s: number;
  /** x, y, z in mm every `RECORD_DT` seconds, if recorded. */
  path?: Float32Array;
}

export const RECORD_DT = 1 / 60;

export interface RunOptions {
  surface?: Surface;
  /** Marble radius if it differs from the plan's. */
  radius?: number;
  /** Where the marble is dropped, relative to the middle of the hopper. */
  offset?: [number, number];
  /** Drops a second marble at the same moment, which has to arrive as well. */
  partner?: [number, number];
  /** Side the flipper's tongue starts on. */
  side?: 1 | -1;
  maxTime?: number;
  record?: boolean;
}

/** Rolls one marble, or two, and reports how it went. */
export function rollMarble(mesh: MeshData, plan: Plan, options: RunOptions = {}): RunResult {
  const world = new MarbleWorld(mesh, options.surface);
  for (const { fork } of plan.pieces) if (fork) world.addFlipper(fork, plan.track, options.side);
  const { record = false, maxTime = 12 + plan.length / 40, offset = [0, 0], partner } = options;
  const radius = options.radius ?? plan.track.ball;
  const samples = plan.pieces.flatMap((p) => p.chunks.flat());
  const followers = (partner ? [offset, partner] : [offset]).map(
    ([dx, dy]) => new Follower(world, plan, samples, dx, dy, radius),
  );
  const path: number[] = [];
  const every = Math.round(RECORD_DT / SIM_DT);
  const steps = Math.ceil(maxTime / SIM_DT);
  let i = 0;
  let last = followers[0];
  for (; i < steps; i++) {
    world.step();
    if (i % every !== 0) continue;
    if (record) path.push(followers[0].x, followers[0].y, followers[0].z);
    for (const f of followers) f.look();
    const lost = followers.find((f) => f.outcome === 'escaped' || f.outcome === 'stuck');
    const rolling = followers.find((f) => f.outcome === null);
    last = lost ?? rolling ?? last;
    if (lost || !rolling) break;
  }
  world.free();
  const result: RunResult = {
    outcome: last.outcome ?? 'timeout',
    time: i * SIM_DT,
    topSpeed: Math.max(...followers.map((f) => f.topSpeed)),
    at: [last.x, last.y, last.z],
    s: samples[last.near].s,
  };
  if (record) result.path = new Float32Array(path);
  return result;
}

/** Keeps an eye on one marble. */
class Follower {
  outcome: Exclude<RunOutcome, 'timeout'> | null = null;
  topSpeed = 0;
  x = 0;
  y = 0;
  z = 0;
  /** Index of the closest point of the track. */
  near = 0;
  private still = 0;
  private readonly marble: Marble;
  private readonly plan: Plan;
  private readonly samples: Plan['pieces'][0]['chunks'][0];

  constructor(
    world: MarbleWorld,
    plan: Plan,
    samples: Follower['samples'],
    dx: number,
    dy: number,
    radius: number,
  ) {
    const { hopper, z } = plan.start;
    this.plan = plan;
    this.samples = samples;
    this.marble = world.addMarble(hopper.x + dx, hopper.y + dy, z + 28, radius);
  }

  look(): void {
    if (this.outcome) return;
    const { finish } = this.plan;
    const { samples } = this;
    const p = this.marble.body.translation();
    const v = this.marble.body.linvel();
    const x = p.x / CM;
    const y = p.y / CM;
    const z = p.z / CM;
    this.x = x;
    this.y = y;
    this.z = z;
    const speed = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) / CM;
    this.topSpeed = Math.max(this.topSpeed, speed);
    if (square(x - finish.x) + square(y - finish.y) < square(finish.r) && z < 26) {
      this.outcome = 'finished';
      return;
    }
    // The track is followed forwards only, so crossings cannot confuse it.
    let best = Number.POSITIVE_INFINITY;
    const { near } = this;
    for (let j = Math.max(0, near - 12); j < Math.min(samples.length, near + 40); j++) {
      const q = samples[j];
      const d = square(q.x - x) + square(q.y - y) + square(q.z - z);
      if (d < best) {
        best = d;
        this.near = j;
      }
    }
    this.still = speed < 6 ? this.still + 1 : 0;
    if (best > square(75) || z < this.marble.radius + 0.6) this.outcome = 'escaped';
    else if (this.still > 90) this.outcome = 'stuck';
  }
}
