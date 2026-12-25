/** Simulates the marbles a little ahead of the clock, so that a slow moment here never shows. */
import { Crowd } from '../core/crowd.ts';
import { loadPhysics, SIM_DT } from '../core/sim.ts';
import { type PhysicsFrame, type PhysicsMessage, type PhysicsRequest, STRIDE } from './protocol.ts';

const LEAD = 90;
const STEPS_PER_FRAME = 5;
const FRAME_MS = SIM_DT * STEPS_PER_FRAME * 1000;
const MAX_MARBLES = 140;
const FADE = 0.35;

let crowd: Crowd | null = null;
let generation = 0;
let paused = false;
let clock = 0;
/** Lane every flipper leaves open, to hear it turn. */
let open: number[] = [];
/** Velocities of the frame before, to notice hits. */
const before = new Map<number, [number, number, number]>();

const now = () => performance.timeOrigin + performance.now();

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
      crowd?.free();
      crowd = new Crowd(data.mesh, data.run);
      generation++;
      before.clear();
      open = [];
      clock = now();
      break;
    case 'drop':
      if (!crowd) break;
      crowd.waiting = Math.min(crowd.waiting + data.count, MAX_MARBLES);
      crowd.every = data.every;
      break;
    case 'clear':
      crowd?.clear();
      break;
    case 'pause':
      paused = data.paused;
      clock = now();
      break;
  }
};

function advance(crowd: Crowd, hits: number[]): PhysicsFrame {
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
  return { at: 0, count: o / STRIDE, data: data.slice(0, o), turns };
}

setInterval(() => {
  if (!crowd || paused) return;
  const target = now() + LEAD;
  // After a pause of the browser, continue from now instead of catching up.
  if (target - clock > 400) clock = target - 20;
  const frames: PhysicsFrame[] = [];
  const hits: number[] = [];
  const began = performance.now();
  while (clock < target && performance.now() - began < 24) {
    const frame = advance(crowd, hits);
    clock += FRAME_MS;
    frame.at = clock;
    frames.push(frame);
  }
  if (frames.length === 0) return;
  let rolling = 0;
  for (const m of crowd.marbles) if (m.state === 'rolling') rolling += m.speed / 1000;
  const message: PhysicsMessage = {
    type: 'frames',
    run: generation,
    frames,
    hits,
    rolling,
    arrived: crowd.arrived,
    spilled: crowd.spilled,
  };
  (self as unknown as Worker).postMessage(
    message,
    frames.map((f) => f.data.buffer),
  );
}, 8);
