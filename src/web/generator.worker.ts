import kernelUrl from 'manifold-3d/manifold.wasm?url';
import { filament } from '../core/filaments.ts';
import { bundle, type Order, printFile, printName } from '../core/files.ts';
import { CancelledError, generate, type MarbleRun, NoRunError } from '../core/generate.ts';
import type { MeshData } from '../core/geometry.ts';
import { titlesOf } from '../core/guide.ts';
import { loadKernel } from '../core/kernel.ts';
import { type Body, placeOf, standing } from '../core/make.ts';
import { FLIPPER, LETTERS, paint } from '../core/paint.ts';
import { moved } from '../core/pose.ts';
import { costsOf, type Print, printsOf } from '../core/prints.ts';
import { missingLetters } from '../core/sign.ts';
import { shareOut, type Zone } from '../core/split.ts';
import { stressTest } from '../core/stress.ts';
import { testPieceFile } from '../core/testpiece.ts';
import { stack } from '../core/tower.ts';
import type { Plan } from '../core/types.ts';
import { bakeSky, shade } from './bake.ts';
import { handsHere, team } from './crew.ts';
import type { Piece } from './pieces.ts';
import type {
  ExportRequest,
  Floor,
  GenerateRequest,
  GeneratorMessage,
  GeneratorRequest,
  MakeRequest,
  RunSummary,
  TestPieceRequest,
  Wish,
} from './protocol.ts';
import type { BodyInfo } from './views.ts';

const send = (message: GeneratorMessage, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(message, transfer);

const hands = handsHere();
/** One hand is no better than doing it here. */
const crew = hands > 1 ? team(hands) : undefined;

/** The newest request; whatever came before it is given up. */
let queue: GenerateRequest | MakeRequest | null = null;
let busy = false;

interface Latest {
  request: GenerateRequest;
  run: MarbleRun;
  /** The last wish that was fulfilled. */
  turn: number;
  wish: Wish;
  colours: number[];
  bodies: Body[];
  prints: Print[];
  /** What marbles have rolled through already. */
  proven: Body[][];
}
let latest: Latest | null = null;

self.onmessage = ({ data }: MessageEvent<GeneratorRequest>) => {
  if (data.type === 'export' || data.type === 'testpiece') {
    const work = data.type === 'export' ? exportFiles(data) : exportTestPiece(data);
    work.catch((error) => {
      send({ type: 'failed', id: data.id, what: 'file', broken: true, message: String(error) });
    });
    return;
  }
  // A run whose bodies are still to be made takes the new wish along, a later one has to wait.
  const open = queue?.type === 'generate' ? queue : drawing;
  if (data.type === 'make' && open) Object.assign(open, { wish: data.wish, turn: data.turn });
  else queue = data;
  if (!busy) void work();
};

async function exportFiles(request: ExportRequest): Promise<void> {
  const { id, turn, print, tongue, thumbnail, picture } = request;
  if (latest?.request.id !== id || latest.turn !== turn) return send({ type: 'missed', id });
  const { run, wish, bodies, colours, prints } = latest;
  const { word, size, seconds, marble } = latest.request;
  const spools = wish.spools.map(filament);
  const order: Order = {
    word,
    size,
    seconds,
    marble,
    bodies,
    colours,
    making: wish.making,
    hexes: spools.map((s) => s.hex),
    names: spools.map((s) => s.en),
    titles: titlesOf(bodies, run.zones, tongue),
    thumbnail: thumbnail.length > 0 ? thumbnail : undefined,
  };
  const kernel = await loadKernel(kernelUrl);
  const file = (name: string, data: Uint8Array) =>
    send({ type: 'file', id, what: 'run', name, data }, [data.buffer]);
  if (print === null) {
    const name = printName({ ...order, names: [] }, [{ ...prints[0], kind: 'whole' }], 0);
    file(`${name}.zip`, bundle(kernel, { order, prints, spools, tongue, picture }));
  } else file(`${printName(order, prints, print)}.3mf`, printFile(kernel, order, prints[print]));
}

async function exportTestPiece({ id, marble, making, color }: TestPieceRequest): Promise<void> {
  const { name, data } = await testPieceFile(marble, making, color, kernelUrl);
  send({ type: 'file', id, what: 'testpiece', name: `${name}.3mf`, data }, [data.buffer]);
}

const buffersOf = (pieces: Piece[]) =>
  pieces.flatMap(({ mesh }) => [mesh.positions.buffer, mesh.normals.buffer]);

const coloursOf = ({ spools, scheme, overrides }: Wish, zones: readonly Zone[], word: string) =>
  paint(
    zones.map((z) => z.kind),
    spools.map((s) => filament(s).hex),
    scheme,
    word,
    overrides,
  );

/** Bodies that were on their way to the page before need not be painted for the light again. */
const shaded = new WeakMap<Body, Piece>();
const kept = new WeakSet<Piece>();

const piecesOf = (bodies: readonly Body[]) =>
  bodies.map((body): Piece => {
    const known = shaded.get(body) ?? {
      kind: body.kind,
      mesh: shade(body.shares.map(({ slot, mesh }) => [mesh, slot] as const)),
    };
    shaded.set(body, known);
    kept.add(known);
    return known;
  });

/** With `again`, the page has the pieces already. */
function sendBodies(id: number, turn: number, bodies: Body[], again = false): void {
  const pieces = again ? null : piecesOf(bodies);
  const info = bodies.map(({ kind, zones, down, shares, mesh, storey }): BodyInfo => {
    const [min, max] = boxOf(mesh);
    return { kind, zones, down, storey, slots: shares.map((s) => s.slot), min, max };
  });
  // Copied and not handed over, because they may be asked for again.
  send({ type: 'made', id, turn, bodies: info, pieces, mesh: standing(bodies) });
}

function boxOf({ positions: p }: MeshData) {
  const min: [number, number, number] = [1e9, 1e9, 1e9];
  const max: [number, number, number] = [-1e9, -1e9, -1e9];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  return [min, max] as const;
}

/** Messages only get in between two stages. */
const listen = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The run that is being planned, until somebody begins to make its bodies. */
let drawing: GenerateRequest | null = null;

async function work(): Promise<void> {
  busy = true;
  while (queue) {
    const request: GenerateRequest | MakeRequest = queue;
    queue = null;
    try {
      if (request.type === 'generate') {
        drawing = request;
        await build(request);
      } else await remake(request);
    } catch (error) {
      const broken = !(error instanceof NoRunError);
      // Without a run, a wish for other parts of it is no use either.
      const next = queue as GenerateRequest | MakeRequest | null;
      const over = request.type === 'generate' ? next?.type === 'generate' : next !== null;
      if (!over && !(error instanceof CancelledError))
        send({ type: 'failed', id: request.id, what: 'run', broken, message: String(error) });
    }
    drawing = null;
  }
  busy = false;
}

async function build(request: GenerateRequest): Promise<void> {
  const { id, word, size, seconds, marble } = request;
  const began = performance.now();
  const kernel = await loadKernel(kernelUrl);
  // Kept from the moment in which the bodies are made. The request may change until then.
  let { turn, wish } = request;
  /** Storeys that are planned, from the ground up. */
  let plans: Plan[] = [];
  const run = await generate(word, {
    size,
    seconds,
    marble,
    making: () => {
      ({ turn, wish } = request);
      drawing = null;
      return wish.making;
    },
    colours: (zones) => coloursOf(wish, zones, word),
    kernelUrl,
    crew,
    hands,
    // Another way to print it can wait until this one is done.
    cancelled: async () => {
      await listen();
      return queue?.type === 'generate';
    },
    onStage: (stage, floor) => {
      const storey = floor && floor.of > 1 ? floor : undefined;
      if (stage.id === 'planned') {
        plans = [...plans.slice(0, storey?.n ?? 0), stage.plan];
        sendPlan(id, plans, storey);
      }
      if (stage.id === 'proven' && storey && storey.n < storey.of - 1)
        send({ type: 'storey', id, storey: { ...storey, n: storey.n + 1 } });
      // Storeys are shown when all of them are there.
      if (stage.id === 'built' && !storey) {
        const { plan, parts, zones } = stage;
        const painted = shareOut(kernel, plan, zones, parts.run).map(
          (mesh, i) => [mesh, i] as const,
        );
        const letters = parts.letters ? [[parts.letters, LETTERS] as const] : [];
        const pieces: Piece[] = [{ kind: 'part', mesh: shade([...painted, ...letters]) }];
        const forks = plan.pieces.flatMap((p) => p.fork ?? []);
        if (parts.flipper) {
          const mesh = moved(parts.flipper.mesh, placeOf(forks[0]));
          pieces.push({ kind: 'flipper', mesh: shade([[mesh, FLIPPER]]) });
        }
        sendRun(request, stage, pieces);
      }
      if (stage.id === 'made' && !storey) sendBodies(id, turn, stage.bodies);
      if (stage.id === 'trial') {
        const { outcome, time } = stage.result;
        const trial = { id: stage.trial, arrived: outcome === 'finished', time };
        send({ type: 'trial', id, trial, storey });
      }
      if (stage.id === 'rejected')
        send({ type: 'rejected', id, late: stage.reason === 'time', storey });
    },
  });
  if (run.bodies.some((b) => b.storey !== undefined)) {
    sendRun(request, run, piecesOf(run.bodies));
    sendBodies(id, turn, run.bodies, true);
  }
  latest?.run.maker.free();
  const colours = coloursOf(wish, run.zones, word);
  const prints = printsOf(run.bodies, colours, wish.making, wish.spools.length);
  const { bodies } = run;
  latest = { request, run, turn, wish, colours, bodies, prints, proven: [rolledOver(bodies)] };
  const costs = costsOf(bodies, prints, colours, wish.making, wish.spools.length);
  send({ type: 'done', id, turn, prints, costs, ms: performance.now() - began });
}

/** Hands over what the page has to know of a run, and what it looks like. */
function sendRun(
  { id, word, size, seconds, marble }: GenerateRequest,
  { plan, solid, parts, zones }: Pick<MarbleRun, 'plan' | 'solid' | 'parts' | 'zones'>,
  pieces: Piece[],
): void {
  const sky = bakeSky(solid.mesh, solid.min, solid.max);
  const run: RunSummary = {
    word,
    size,
    seconds,
    marble,
    length: plan.length,
    pieces: plan.pieces.map((p) => p.kind),
    dimensions: solid.size,
    min: solid.min,
    max: solid.max,
    start: plan.start,
    finish: plan.finish,
    missing: missingLetters(word),
    forks: plan.pieces.flatMap((p) => p.fork ?? []),
    zones: zones.map((z) => z.kind),
    letters: parts.letters !== null,
  };
  // Pieces that are kept for later are copied, see `shaded`.
  const own = pieces.some((p) => kept.has(p)) ? [] : buffersOf(pieces);
  send({ type: 'built', id, run, pieces, sky }, [...own, sky.data.buffer]);
}

function sendPlan(id: number, plans: readonly Plan[], storey?: Floor): void {
  const samples = stack(plans).pieces.flatMap((p) => p.chunks.flat());
  const path = new Float32Array(samples.length * 3);
  samples.forEach((p, i) => {
    path.set([p.x, p.y, p.z], i * 3);
  });
  const { length } = plans[plans.length - 1];
  send({ type: 'planned', id, path, length, storey }, [path.buffer]);
}

const same = (a: readonly Body[], b: readonly Body[]) =>
  a.length === b.length && a.every((body, i) => body === b[i]);
/** The bodies that a marble meets, except for the flipper, which every trial brings along. */
const rolledOver = (bodies: readonly Body[]) =>
  bodies.filter((b) => b.kind !== 'base' && b.kind !== 'flipper');

async function remake({ id, turn, wish }: MakeRequest): Promise<void> {
  if (latest?.request.id !== id) return;
  const began = performance.now();
  const { run, request, proven } = latest;
  const checkpoint = async () => {
    await listen();
    if (queue) throw new CancelledError('Cancelled');
  };
  const colours = coloursOf(wish, run.zones, request.word);
  const bodies = await run.maker.make(wish.making, colours, checkpoint);
  // Other colours often leave the bodies as they are.
  if (!same(bodies, latest.bodies)) sendBodies(id, turn, bodies);
  latest = { ...latest, bodies, turn: -1 };
  await checkpoint();
  const track = rolledOver(bodies);
  if (!proven.some((p) => same(p, track))) {
    const report = await stressTest(standing(bodies), run.plan, {
      failFast: true,
      roll: crew?.trial,
      abreast: hands,
      onTrial: checkpoint,
    });
    if (!report.passed) return send({ type: 'stuck', id, turn });
    proven.push(track);
  }
  const prints = printsOf(bodies, colours, wish.making, wish.spools.length);
  latest = { ...latest, turn, wish, colours, bodies, prints };
  const costs = costsOf(bodies, prints, colours, wish.making, wish.spools.length);
  send({ type: 'done', id, turn, prints, costs, ms: performance.now() - began });
}
