/** The files for the print jobs of a run. */
import { strToU8, type Zippable, zipSync } from 'fflate';
import { type ExportPart, to3mf } from './export.ts';
import { fromMesh, type MeshData, toMesh } from './geometry.ts';
import { type GuideOptions, guide } from './guide.ts';
import type { ManifoldToplevel } from './kernel.ts';
import type { Body, Making } from './make.ts';
import { fileName } from './names.ts';
import { type SizeId, sizeName } from './params.ts';
import { moved, type Turned } from './pose.ts';
import type { Print } from './prints.ts';

/** Bodies that are higher than this, compared to their foot, get a brim. */
const BRIM = 3.5;

export interface Order {
  word: string;
  size: SizeId;
  /** How long a marble rolls, for size XXL. */
  seconds: number;
  marble: number;
  bodies: readonly Body[];
  colours: readonly number[];
  making: Making;
  /** Hex values of the colours in use, and their names. */
  hexes: readonly string[];
  names: readonly string[];
  /** Names of the bodies, for the list in the slicer. */
  titles: readonly string[];
  thumbnail?: Uint8Array;
}

/** Name of the file for one of the jobs, without the ending. */
export function printName(
  { word, size, seconds, marble, names }: Order,
  prints: readonly Print[],
  i: number,
) {
  const base = fileName(word, sizeName(size, seconds), marble);
  const { kind, colours } = prints[i];
  const number = String(i + 1).padStart(2, '0');
  // In one piece the flipper needs a bed of its own when there is no room left beside the run.
  if (kind === 'whole') return prints.length > 1 ? `${base}-${number}` : base;
  const slug = names[colours[0]].toLowerCase().replace(/[^a-z0-9]+/g, '-');
  // Several beds of one colour are told apart by their number.
  return `${base}-${number}-${slug}`;
}

/** A mesh in slices, cut at the given heights. */
function sliced(k: ManifoldToplevel, mesh: MeshData, heights: number[]): MeshData[] {
  let rest = fromMesh(k, mesh);
  const out: MeshData[] = [];
  for (const z of heights) {
    const [above, below] = rest.splitByPlane([0, 0, 1], z);
    rest.delete();
    out.push(toMesh(below));
    below.delete();
    rest = above;
  }
  out.push(toMesh(rest));
  rest.delete();
  return out;
}

/** The colours and shapes that a body consists of, on the bed. */
function coloured(k: ManifoldToplevel, body: Body, pose: Turned, order: Order, print: Print) {
  const { mode, ams } = order.making;
  if (mode === 'mixed')
    return body.shares.map(({ slot, mesh }) => ({
      colour: order.colours[slot],
      mesh: moved(mesh, pose),
    }));
  const mesh = moved(body.mesh, pose);
  // Without an AMS it is printed from one spool, and the printer has to be told when to stop.
  if (mode !== 'stripes' || !ams) return [{ colour: print.colours[0], mesh }];
  return sliced(
    k,
    mesh,
    print.changes.map((c) => c.z),
  ).flatMap((m, i) => (m.indices.length ? { colour: print.colours[i], mesh: m } : []));
}

/** One job as a 3MF, everything in its place on the bed. */
export function printFile(k: ManifoldToplevel, order: Order, print: Print): Uint8Array {
  const { bodies, making, hexes, names, titles, word } = order;
  const brims = new Set<string>();
  const parts = print.items.flatMap(({ body: i, pose }): ExportPart[] => {
    const object = titles[i];
    if (bodies[i].slim > BRIM) brims.add(object);
    const list = coloured(k, bodies[i], pose, order, print);
    return list.map(({ colour, mesh }) => ({
      name: list.length > 1 ? `${object}, ${names[colour]}` : object,
      object,
      mesh,
      color: hexes[colour],
    }));
  });
  const used = making.mode === 'stripes' && !making.ams ? print.colours.slice(0, 1) : print.colours;
  return to3mf(
    parts,
    {
      title: `Marbleduct: ${word}`,
      description: `Marble run grown from the word "${word}", size ${sizeName(order.size, order.seconds)}, for ${order.marble} mm marbles. Prints without supports.`,
    },
    order.thumbnail,
    {
      corner: [-making.bed / 2, -making.bed / 2],
      brims,
      filaments: used.map((c) => hexes[c]),
    },
  );
}

export interface Bundle extends Omit<GuideOptions, 'files'> {
  /** The same for all entries, so that the same run gives the same file. */
  date?: Date;
}

/** All prints of a run with the instructions, as a ZIP. */
export function bundle(k: ManifoldToplevel, options: Bundle): Uint8Array {
  const { order, prints, tongue } = options;
  const files = prints.map((_, i) => `${printName(order, prints, i)}.3mf`);
  const entries: Zippable = {
    [tongue === 'de' ? 'Anleitung.html' : 'Instructions.html']: strToU8(
      guide({ ...options, files }),
    ),
  };
  prints.forEach((print, i) => {
    // Compressed already.
    entries[files[i]] = [printFile(k, order, print), { level: 0 }];
  });
  return zipSync(entries, { mtime: options.date ?? new Date() });
}
