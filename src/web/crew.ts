import type { Crew } from '../core/crew.ts';
import type { Job } from './crew.worker.ts';

interface Waiting {
  job: Job;
  resolve: (result: never) => void;
  reject: (error: Error) => void;
}

/** Hands that this device can spare. The page and its marbles need the other cores. */
export function handsHere(): number {
  if (typeof Worker === 'undefined') return 1;
  return Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 3));
}

/** Shares the heavy jobs out to workers, which are only started when there is something to do. */
export function team(size: number): Crew {
  const idle: Worker[] = [];
  const queue: Waiting[] = [];
  let started = 0;

  const next = (): void => {
    if (queue.length === 0) return;
    let worker = idle.pop();
    if (!worker) {
      if (started === size) return;
      started++;
      worker = new Worker(new URL('./crew.worker.ts', import.meta.url), { type: 'module' });
    }
    const hand = worker;
    const { job, resolve, reject } = queue.shift() as Waiting;
    hand.onmessage = ({ data }) => {
      idle.push(hand);
      if ('error' in data) reject(new Error(data.error));
      else resolve(data.done as never);
      next();
    };
    // A worker that does not even start is no help.
    hand.onerror = (event) => {
      event.preventDefault();
      hand.terminate();
      started--;
      reject(new Error(event.message || 'A worker did not start.'));
      next();
    };
    hand.postMessage(job);
  };
  const ask = <T>(job: Job) =>
    new Promise<T>((resolve, reject) => {
      queue.push({ job, resolve, reject });
      next();
    });
  return {
    soften: (mesh, width) => ask({ type: 'soften', mesh, width }),
    trial: (mesh, plan, index) => ask({ type: 'trial', mesh, plan, index }),
    clock: (draft) => ask({ type: 'clock', draft }),
  };
}
