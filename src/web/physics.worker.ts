/** Simulates the marbles a little ahead of the clock, so that a slow moment here never shows. */
import { loadPhysics, type Marble, MarbleWorld, SIM_DT } from '../core/sim.ts';
import {
  type PhysicsFrame,
  type PhysicsMessage,
  type PhysicsRequest,
  type RunSummary,
  STRIDE,
} from './protocol.ts';

const LEAD = 0.09;
const STEPS_PER_FRAME = 5;
const MAX_MARBLES = 140;

interface Rolling {
  marble: Marble;
  id: number;
  age: number;
  /** Seconds since it came to rest in the bowl or on the floor, -1 while it is on its way. */
  done: number;
  arrived: boolean;
  vx: number;
  vy: number;
  vz: number;
}

let world: MarbleWorld | null = null;
let run: RunSummary | null = null;
let generation = 0;
let marbles: Rolling[] = [];
let nextId = 0;
let waiting = 0;
let every = 0.4;
let sinceDrop = 0;
let stream = false;
let paused = false;
let clock = 0;
let arrived = 0;
let spilled = 0;

const now = () => performance.timeOrigin + performance.now();

self.onmessage = async ({ data }: MessageEvent<PhysicsRequest>) => {
  switch (data.type) {
    case 'load':
      await loadPhysics();
      world?.free();
      world = new MarbleWorld(data.mesh);
      run = data.run;
      generation++;
      marbles = [];
      waiting = 0;
      arrived = 0;
      spilled = 0;
      clock = now();
      break;
    case 'drop':
      waiting = Math.min(waiting + data.count, MAX_MARBLES);
      every = data.every;
      sinceDrop = Math.max(sinceDrop, every);
      break;
    case 'stream':
      stream = data.on;
      break;
    case 'clear':
      for (const m of marbles) world?.removeMarble(m.marble);
      marbles = [];
      waiting = 0;
      break;
    case 'pause':
      paused = data.paused;
      clock = now();
      break;
  }
};

function drop(): void {
  if (!world || !run) return;
  // Alternate around the middle of the hopper, never exactly on it.
  const a = nextId * 2.4;
  const r = run.marble / 2 - 0.15 * ((nextId * 7) % 3);
  const spread = 2 + ((nextId * 5) % 5);
  const marble = world.addMarble(
    run.start.x + Math.cos(a) * spread,
    run.start.y + Math.sin(a) * spread,
    run.start.z + 34,
    r,
  );
  marbles.push({ marble, id: nextId++, age: 0, done: -1, arrived: false, vx: 0, vy: 0, vz: 0 });
}

const FADE = 0.35;

function advance(hits: number[]): PhysicsFrame | null {
  if (!world || !run) return null;
  const dt = SIM_DT * STEPS_PER_FRAME;
  sinceDrop += dt;
  if (waiting > 0 && sinceDrop >= every && marbles.length < MAX_MARBLES) {
    drop();
    waiting--;
    sinceDrop = 0;
  } else if (stream && waiting === 0 && sinceDrop > 0.95 && marbles.length < 18) {
    drop();
    sinceDrop = 0;
  }
  for (let i = 0; i < STEPS_PER_FRAME; i++) world.step();
  const data = new Float32Array(marbles.length * STRIDE);
  let o = 0;
  for (let i = marbles.length - 1; i >= 0; i--) {
    const m = marbles[i];
    const p = m.marble.body.translation();
    const v = m.marble.body.linvel();
    const q = m.marble.body.rotation();
    const x = p.x * 10;
    const y = p.y * 10;
    const z = p.z * 10;
    m.age += dt;
    const jolt = Math.hypot(v.x - m.vx, v.y - m.vy, v.z - m.vz + 981 * dt);
    if (jolt > 14 && m.age > 0.05) hits.push(Math.min(1, jolt / 90));
    m.vx = v.x;
    m.vy = v.y;
    m.vz = v.z;
    const r = m.marble.radius;
    if (m.done < 0) {
      const inBowl = Math.hypot(x - run.finish.x, y - run.finish.y) < run.finish.r && z < 26;
      if (inBowl) {
        m.done = 0;
        m.arrived = true;
        arrived++;
      } else if (z < r + 0.6) {
        m.done = 0;
        spilled++;
      }
    } else {
      m.done += dt;
    }
    const limit = m.arrived ? 1.6 : 3.2;
    const far = Math.abs(x) > 700 || Math.abs(y) > 700;
    if (m.done > limit + FADE || far || m.age > 60) {
      world.removeMarble(m.marble);
      marbles.splice(i, 1);
      continue;
    }
    const grow = Math.min(1, m.age / 0.12);
    const shrink = m.done > limit ? 1 - (m.done - limit) / FADE : 1;
    data.set([m.id, x, y, z, q.x, q.y, q.z, q.w, r * Math.max(0.001, grow * shrink)], o);
    o += STRIDE;
  }
  return { at: 0, count: o / STRIDE, data: data.subarray(0, o).slice() };
}

setInterval(() => {
  if (!world || paused) return;
  const target = now() + LEAD * 1000;
  // After a pause of the browser, continue from now instead of catching up.
  if (target - clock > 400) clock = target - 20;
  const frames: PhysicsFrame[] = [];
  const hits: number[] = [];
  const frameMs = SIM_DT * STEPS_PER_FRAME * 1000;
  const began = performance.now();
  while (clock < target) {
    const frame = advance(hits);
    if (!frame) return;
    clock += frameMs;
    frame.at = clock;
    frames.push(frame);
    if (performance.now() - began > 24) break;
  }
  if (frames.length === 0) return;
  let rolling = 0;
  for (const m of marbles) if (m.done < 0) rolling += Math.hypot(m.vx, m.vy, m.vz) / 100;
  const message: PhysicsMessage = {
    type: 'frames',
    run: generation,
    frames,
    hits,
    rolling,
    arrived,
    spilled,
  };
  (self as unknown as Worker).postMessage(
    message,
    frames.map((f) => f.data.buffer),
  );
}, 8);
