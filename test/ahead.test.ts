import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PhysicsMessage, PhysicsRequest } from '../src/web/protocol.ts';

/** The worker's side of the page, which counts along with everything that begins anew. */
const sent: PhysicsMessage[] = [];
const scope = {
  onmessage: (_: { data: unknown }): unknown => undefined,
  postMessage: (message: PhysicsMessage) => sent.push(message),
  // The physics engine asks a worker for the time.
  performance,
};
vi.stubGlobal('self', scope);
beforeAll(() => import('../src/web/physics.worker.ts'));

const mesh = {
  positions: new Float32Array([-500, -500, 0, 500, -500, 0, 0, 900, 0]),
  indices: new Uint32Array([0, 1, 2]),
};
const place = { x: 0, y: 0, z: 100, r: 20, h: 0, hopper: { x: 0, y: 0, r: 20 } };
const run = { marble: 16, start: place, finish: place, forks: [] };

let count = 0;
let time = 0;
const tell = (data: Partial<PhysicsRequest>) => scope.onmessage({ data });
const load = (soft: boolean) => {
  if (!soft) count++;
  return tell({ type: 'load', mesh, run, soft } as unknown as PhysicsRequest);
};
const clear = () => {
  count++;
  return tell({ type: 'clear' });
};
/** The number under which the worker sends what it simulates. */
async function number(): Promise<number> {
  sent.length = 0;
  time += 100;
  await tell({ type: 'advance', now: time, until: time + 90 });
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0));
  return (sent[0] as Extract<PhysicsMessage, { type: 'frames' }>).run;
}

describe('the simulation and the page', () => {
  it('count the same after new parts, whenever they come', async () => {
    await load(false);
    expect(await number()).toBe(count);
    await clear();
    expect(await number()).toBe(count);

    // New parts wait for the last marble, and then somebody presses stop.
    await tell({ type: 'drop', count: 1, every: 0.1 });
    expect(await number()).toBe(count);
    await load(true);
    expect(await number()).toBe(count);
    await clear();
    expect(await number()).toBe(count);

    // Without marbles they take over by themselves, and nobody has to know.
    await load(true);
    expect(await number()).toBe(count);
    await clear();
    await load(false);
    expect(await number()).toBe(count);
  });
});
