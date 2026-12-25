/** Simulates the marbles a little ahead of the page, so that a slow moment here never shows. */
import { Crowd } from '../core/crowd.ts';
import { loadPhysics, SIM_DT } from '../core/sim.ts';
import { type PhysicsFrame, type PhysicsMessage, type PhysicsRequest, STRIDE } from './protocol.ts';

const STEPS_PER_FRAME = 5;
const FRAME_MS = SIM_DT * STEPS_PER_FRAME * 1000;
const MAX_MARBLES = 140;
const FADE = 0.35;

let crowd: Crowd | null = null;
/** The same run, made of other parts. It takes over once the last marble is gone. */
let next: Crowd | null = null;
let generation = 0;
/** Moments on the page's clock: simulated so far, shown right now, wanted. */
let clock = 0;
let now = 0;
let until = 0;
let frameNumber = 0;
let due = false;
/** Lane every flipper leaves open, to hear it turn. */
let open: number[] = [];
/** Velocities of the frame before, to notice hits. */
const before = new Map<number, [number, number, number]>();

self.onmessage = async ({ data }: MessageEvent<PhysicsRequest>) => {
  switch (data.type) {
    case 'load':
      try {
        await loadPhysics();
      } catch (error) {
        // Out of the promise, so that the page hears of it.
        setTimeout(() => {
          throw error;
        });
        break;
      }
      next?.free();
      next = new Crowd(data.mesh, data.run);
      if (data.soft && crowd) break;
      takeOver();
      begin();
      break;
    case 'drop':
      if (!crowd) break;
      // One more in the middle of the rain does not change its pace.
      if (data.count === 1) crowd.urgent = Math.min(crowd.urgent + 1, MAX_MARBLES);
      else {
        crowd.waiting = Math.min(crowd.waiting + data.count, MAX_MARBLES);
        crowd.every = data.every;
      }
      break;
    case 'clear':
      takeOver();
      crowd?.clear();
      begin();
      break;
    case 'advance':
      ({ now, until } = data);
      schedule();
      break;
  }
};

function takeOver(): void {
  if (!next) return;
  crowd?.free();
  crowd = next;
  next = null;
  open = [];
}

/**
 * What was simulated ahead no longer counts: the next state is for the moment that is shown. The page
 * counts along, so this must happen exactly once for each of its wishes.
 */
function begin(): void {
  generation++;
  before.clear();
  clock = 0;
}

/** Several wishes that arrive while the simulation is busy become one. */
function schedule(): void {
  if (due) return;
  due = true;
  setTimeout(work);
}

function advance(crowd: Crowd): PhysicsFrame {
  const hits: number[] = [];
  const dt = SIM_DT * STEPS_PER_FRAME;
  crowd.advance(STEPS_PER_FRAME);
  crowd.tap();
  const data = new Float32Array(crowd.marbles.length * STRIDE);
  let o = 0;
  for (let i = crowd.marbles.length - 1; i >= 0; i--) {
    const m = crowd.marbles[i];
    const { body, radius } = m.marble;
    const v = body.linvel();
    const q = body.rotation();
    const was = before.get(m.id);
    if (was) {
      const jolt = Math.hypot(v.x - was[0], v.y - was[1], v.z - was[2] + 981 * dt);
      if (jolt > 14) hits.push(Math.min(1, jolt / 90));
      was[0] = v.x;
      was[1] = v.y;
      was[2] = v.z;
    } else {
      before.set(m.id, [v.x, v.y, v.z]);
    }
    // Marbles that are done stay for a moment, then make room.
    const stay = m.state === 'arrived' ? 1.6 : 3.2;
    const far = Math.abs(m.x) > 700 || Math.abs(m.y) > 700;
    if (m.done > stay + FADE || far || m.age > 90) {
      before.delete(m.id);
      crowd.remove(m);
      continue;
    }
    const grow = Math.min(1, m.age / 0.12);
    const shrink = m.done > stay ? 1 - (m.done - stay) / FADE : 1;
    const size = radius * Math.max(0.001, grow * shrink);
    data.set([m.id, m.x, m.y, m.z, q.x, q.y, q.z, q.w, size], o);
    o += STRIDE;
  }
  const turns = crowd.world.flippers.map((f) => {
    const q = f.rotation();
    return 2 * Math.atan2(q.z, q.w);
  });
  turns.forEach((turn, i) => {
    const side = Math.sign(Math.sin(turn - crowd.course.forks[i].h));
    if (open[i] && side && side !== open[i]) hits.push(0.5);
    open[i] = side || open[i];
  });
  let rolling = 0;
  for (const m of crowd.marbles) if (m.state === 'rolling') rolling += m.speed / 1000;
  return {
    at: clock,
    n: frameNumber++,
    count: o / STRIDE,
    data: data.slice(0, o),
    turns,
    hits,
    rolling,
  };
}

function work(): void {
  due = false;
  if (!crowd) return;
  const { marbles, waiting, urgent } = crowd;
  if (next && marbles.length + waiting + urgent === 0) {
    takeOver();
    before.clear();
  }
  // Nobody will see what is over: on a slow device the marbles take their time instead.
  clock = Math.max(clock, now);
  const frames: PhysicsFrame[] = [];
  const began = performance.now();
  while (clock < until && performance.now() - began < 24) {
    clock += FRAME_MS;
    frames.push(advance(crowd));
  }
  if (clock < until) schedule();
  if (frames.length === 0) return;
  const message: PhysicsMessage = { type: 'frames', run: generation, frames };
  (self as unknown as Worker).postMessage(
    message,
    frames.map((f) => f.data.buffer),
  );
}
