/** A helping hand of the generator: softens one body or rolls the marbles of one trial at a time. */
import kernelUrl from 'manifold-3d/manifold.wasm?url';
import { clocked, type Draft, softened } from '../core/crew.ts';
import type { MeshData } from '../core/geometry.ts';
import { loadKernel } from '../core/kernel.ts';
import { loadPhysics } from '../core/sim.ts';
import { runTrial } from '../core/stress.ts';
import type { Plan } from '../core/types.ts';

export type Job =
  | { type: 'soften'; mesh: MeshData; width: number }
  | { type: 'trial'; mesh: MeshData; plan: Plan; index: number }
  | { type: 'clock'; draft: Draft };

self.onmessage = async ({ data }: MessageEvent<Job>) => {
  const answer = (message: unknown, transfer: Transferable[] = []) =>
    (self as unknown as Worker).postMessage(message, transfer);
  try {
    if (data.type === 'soften') {
      const done = softened(await loadKernel(kernelUrl), data.mesh, data.width);
      answer({ done }, [done.mesh.positions.buffer, done.mesh.indices.buffer]);
    } else if (data.type === 'clock') {
      const [k] = await Promise.all([loadKernel(kernelUrl), loadPhysics()]);
      const done = clocked(k, data.draft);
      answer({ done }, [done.mesh.positions.buffer, done.mesh.indices.buffer]);
    } else {
      await loadPhysics();
      answer({ done: runTrial(data.mesh, data.plan, data.index) });
    }
  } catch (error) {
    answer({ error: String(error) });
  }
};
