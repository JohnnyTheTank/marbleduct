import kernelUrl from 'manifold-3d/manifold.wasm?url';
import { estimatePrint } from '../core/estimate.ts';
import { exportParts, to3mf } from '../core/export.ts';
import { generate, type MarbleRun, NoRunError } from '../core/generate.ts';
import { fileName } from '../core/names.ts';
import { missingLetters } from '../core/sign.ts';
import { testPiece, testPieceInfo } from '../core/testpiece.ts';
import { bakeSky, shade } from './bake.ts';
import type {
  ExportRequest,
  GenerateRequest,
  GeneratorMessage,
  GeneratorRequest,
  TestPieceRequest,
} from './protocol.ts';

const send = (message: GeneratorMessage, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

let queue: GenerateRequest | null = null;
let busy = false;

let latest: { request: GenerateRequest; run: MarbleRun } | null = null;

self.onmessage = ({ data }: MessageEvent<GeneratorRequest>) => {
  if (data.type === 'export') {
    exportFile(data);
    return;
  }
  if (data.type === 'testpiece') {
    exportTestPiece(data).catch((error) => {
      send({ type: 'failed', id: data.id, broken: true, message: String(error) });
    });
    return;
  }
  queue = data;
  if (!busy) void work();
};

function exportFile({ id, colors, thumbnail }: ExportRequest): void {
  if (latest?.request.id !== id) return;
  const { word, size, marble } = latest.request;
  const data = to3mf(
    exportParts(word, latest.run.parts, colors),
    {
      title: `Marbleduct: ${word}`,
      description: `Marble run grown from the word "${word}", size ${size}, for ${marble} mm marbles. Prints without supports.`,
    },
    thumbnail,
  );
  const name = `${fileName(word, size, marble)}.3mf`;
  send({ type: 'file', id, what: 'run', name, data }, [data.buffer]);
}

async function exportTestPiece({ id, marble, color }: TestPieceRequest): Promise<void> {
  const { parts } = await testPiece(marble, kernelUrl);
  const { word, name, ...info } = testPieceInfo(marble);
  const data = to3mf(exportParts(word, parts, [color, color]), info);
  send({ type: 'file', id, what: 'testpiece', name: `${name}.3mf`, data }, [data.buffer]);
}

async function work(): Promise<void> {
  busy = true;
  while (queue) {
    const request: GenerateRequest = queue;
    const { id, word, size, marble } = request;
    queue = null;
    const t0 = performance.now();
    // A newer word makes this one pointless; messages only get in between two stages.
    const yieldToMessages = () => new Promise((resolve) => setTimeout(resolve, 0));
    try {
      const run = await generate(word, {
        size,
        marble,
        kernelUrl,
        cancelled: async () => {
          await yieldToMessages();
          return queue !== null;
        },
        onStage: (stage) => {
          if (stage.id === 'planned') {
            const samples = stage.plan.pieces.flatMap((p) => p.chunks.flat());
            const path = new Float32Array(samples.length * 3);
            samples.forEach((p, i) => {
              path.set([p.x, p.y, p.z], i * 3);
            });
            send(
              {
                type: 'planned',
                id,
                path,
                length: stage.plan.length,
                pieces: stage.plan.pieces.length,
              },
              [path.buffer],
            );
          }
          if (stage.id === 'built') {
            const { plan, solid, parts } = stage;
            const render = shade([parts.run, parts.letters]);
            const flipper = parts.flipper && shade([null, parts.flipper.mesh]);
            const sky = bakeSky(solid.mesh, solid.min, solid.max);
            send(
              {
                type: 'built',
                id,
                run: {
                  word,
                  size,
                  marble,
                  length: plan.length,
                  pieces: plan.pieces.map((p) => p.kind),
                  dimensions: solid.size,
                  min: solid.min,
                  max: solid.max,
                  print: estimatePrint(parts),
                  start: plan.start,
                  finish: plan.finish,
                  missing: missingLetters(word),
                  forks: plan.pieces.flatMap((p) => p.fork ?? []),
                },
                mesh: parts.run,
                render,
                flipper,
                sky,
              },
              [
                render.positions.buffer,
                render.normals.buffer,
                sky.data.buffer,
                ...(flipper ? [flipper.positions.buffer, flipper.normals.buffer] : []),
              ],
            );
          }
          if (stage.id === 'trial') {
            const { result } = stage;
            send({
              type: 'trial',
              id,
              trial: {
                id: stage.trial,
                arrived: result.outcome === 'finished',
                time: result.time,
              },
            });
          }
          if (stage.id === 'rejected') send({ type: 'rejected', id });
        },
      });
      latest = { request, run };
      send({ type: 'done', id, ms: performance.now() - t0 });
    } catch (error) {
      const broken = !(error instanceof NoRunError);
      if (!queue) send({ type: 'failed', id, broken, message: String(error) });
    }
  }
  busy = false;
}
