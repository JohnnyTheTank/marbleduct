/** The switch on its own: ninety minutes of printing that tell whether the flipper turns on your printer. */
import { downhill, line, type P } from './curves.ts';
import { PI } from './dmath.ts';
import { buildFlipper, switchLanes } from './flipper.ts';
import type { Parts } from './generate.ts';
import { buildRun, describe, type Solid, toMesh } from './geometry.ts';
import { loadKernel } from './kernel.ts';
import { SIZES, type TrackSpec, trackSpec } from './params.ts';
import { park } from './parking.ts';
import { measure, setWalls } from './planner.ts';
import type { Piece, Plan, SwitchInfo } from './types.ts';

const GRADE = 0.057;

/** A straight track along the x axis with one switch in it. `below` it ends at x = 0, `z` high. */
export function switchPlan(t: TrackSpec, above: number, below: number, z: number): Plan {
  const from: P = { x: 0, y: 0, z, h: PI, k: 0 };
  const outlet = line(from, below, GRADE);
  const lanes = switchLanes(outlet[outlet.length - 1], 1, 0.062, t);
  const inlet = line(lanes.main[lanes.main.length - 1], above, GRADE);
  const pieces: Piece[] = [
    { kind: 'straight', chunks: [downhill(inlet)] },
    {
      kind: 'switch',
      chunks: [downhill(lanes.main)],
      lane: downhill(lanes.other),
      fork: lanes.fork,
    },
    { kind: 'straight', chunks: [downhill(outlet)] },
  ];
  const length = measure(pieces);
  setWalls(pieces, t);
  const top = inlet[inlet.length - 1];
  return {
    seed: 'switch',
    size: SIZES.m,
    track: t,
    pieces,
    start: { x: top.x, y: top.y, z: top.z, hopper: { x: top.x - 13, y: top.y } },
    finish: { x: 70, y: 0, r: 24 },
    length,
    drop: top.z - z,
    score: 0,
  };
}

/** Names and texts for the file. */
export const testPieceInfo = (marble: number) => ({
  word: 'Switch test piece',
  name: `marbleduct-test-piece-${marble}mm`,
  title: 'Marbleduct: switch test piece',
  description: `The switch of a Marbleduct run for ${marble} mm marbles, to try the fit of the flipper on its pin. Prints without supports.`,
});

export interface TestPiece {
  solid: Solid;
  parts: Parts;
  /** Where the pin stands, and where the track begins. */
  fork: SwitchInfo;
  top: { x: number; y: number; z: number };
}

/** Builds the test piece: a stretch of track before the fork, the pin and the beginning of both lanes. */
export async function testPiece(marble = 16, kernelUrl?: string): Promise<TestPiece> {
  const k = await loadKernel(kernelUrl);
  const t = trackSpec(marble);
  const plan = switchPlan(t, 60, 12, t.low);
  const fork = plan.pieces[1].fork;
  if (!fork) throw new Error('The test piece has no switch.');
  const [from, to] = [fork.x - 45, fork.x + 3.6 * marble];
  // A window cut in half would leave a part of its arch hanging in the air.
  const whole = buildRun(k, plan, { windows: false });
  const cube = k.Manifold.cube([to - from, 200, 200]);
  const block = cube.translate([from, -100, -1]);
  const cut = whole.intersect(block);
  // The bed is centred on the origin.
  const shift = -(from + to) / 2;
  const piece = cut.translate([shift, 0, 0]);
  const flipper = buildFlipper(k, t);
  const { min, max } = flipper.boundingBox();
  const run = toMesh(piece);
  const solid = describe(piece);
  const room = Math.max(max[0] - min[0], max[1] - min[1]);
  // A square just large enough for both keeps the flipper next to the piece.
  const at = park(run, Math.max(solid.size[0], solid.size[1] + 2 * (room + 10)), room);
  const mesh = toMesh(flipper);
  for (const m of [whole, cube, block, cut, piece, flipper]) m.delete();
  if (!at) throw new Error('No room for the flipper beside the test piece.');
  const top = plan.pieces[0].chunks[0].reduce((a, b) => (b.x < from ? b : a));
  return {
    solid,
    parts: { run, letters: null, flipper: { mesh, at } },
    fork: { ...fork, x: fork.x + shift },
    top: { x: from + shift, y: top.y, z: top.z },
  };
}
