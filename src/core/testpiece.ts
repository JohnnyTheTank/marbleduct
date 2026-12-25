/** A switch and a joint: two hours of printing that tell whether everything will fit on your printer. */
import { downhill, line, type P } from './curves.ts';
import { PI } from './dmath.ts';
import { to3mf } from './export.ts';
import { buildFlipper, switchLanes } from './flipper.ts';
import { buildRun, describe, type Solid } from './geometry.ts';
import { loadKernel } from './kernel.ts';
import { type Body, MAKING, Maker, type Making } from './make.ts';
import { SLOTS } from './paint.ts';
import { SIZES, type TrackSpec, trackSpec } from './params.ts';
import { measure, setWalls } from './planner.ts';
import { moved } from './pose.ts';
import { type Print, printsOf } from './prints.ts';
import { zonesOf } from './split.ts';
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
  word: 'Test piece',
  name: `marbleduct-test-piece-${marble}mm`,
  title: 'Marbleduct: test piece',
  description: `A joint and the switch of a Marbleduct run for ${marble} mm marbles, to try how the parts fit and whether the flipper turns. Prints without supports.`,
});

export interface TestPiece {
  /** All of it in one piece, before it is cut. */
  solid: Solid;
  /** Two pieces of track that go together, and the flipper. */
  bodies: Body[];
  /** Where the pin stands, and where the track begins and ends. */
  fork: SwitchInfo;
  top: { x: number; y: number; z: number };
}

/** Builds the test piece: a joint, a stretch of track before the fork, the pin, both lanes. */
export async function testPiece(
  marble = 16,
  making: Pick<Making, 'edge' | 'gap'> = MAKING,
  kernelUrl?: string,
): Promise<TestPiece> {
  const k = await loadKernel(kernelUrl);
  const t = trackSpec(marble);
  const plan = switchPlan(t, 128, 12, t.low);
  const fork = plan.pieces[1].fork;
  const zones = zonesOf(plan);
  if (!fork || zones.length !== 2) throw new Error('The test piece has no switch or no joint.');
  const seam = zones[0].from;
  const joint = plan.pieces[0].chunks[0].reduce((a, b) => (b.s <= seam ? b : a)).x;
  const [from, to] = [joint - 34, fork.x + 3.6 * marble];
  // A window cut in half would leave a part of its arch hanging in the air.
  const whole = buildRun(k, plan, { windows: false, seams: [seam] });
  const cube = k.Manifold.cube([to - from, 200, 200]);
  const block = cube.translate([from, -100, -1]);
  const piece = whole.intersect(block);
  const solid = describe(piece);
  for (const m of [whole, cube, block, piece]) m.delete();
  const flipper = buildFlipper(k, t);
  const maker = new Maker(k, { plan, zones, plain: solid.mesh, sign: null, flipper });
  const bodies = await maker.make(
    { ...MAKING, ...making, small: true },
    zones.map(() => 0),
  );
  maker.free();
  const top = plan.pieces[0].chunks[0].reduce((a, b) => (b.x < from ? b : a));
  return { solid, bodies, fork, top: { x: from, y: top.y, z: top.z } };
}

/** The test piece as a file for the printer. */
export async function testPieceFile(
  marble: number,
  making: Making,
  color: string,
  kernelUrl?: string,
): Promise<{ name: string; data: Uint8Array; print: Print }> {
  const { bodies } = await testPiece(marble, making, kernelUrl);
  const { name, title, description } = testPieceInfo(marble);
  const [print] = printsOf(bodies, new Array(SLOTS).fill(0), { ...making, mode: 'parts' }, 1);
  const parts = print.items.map(({ body, pose }) => {
    const object = ['Switch', 'Track', 'Flipper'][body];
    return { name: object, object, mesh: moved(bodies[body].mesh, pose), color };
  });
  const corner: [number, number] = [-making.bed / 2, -making.bed / 2];
  return { name, data: to3mf(parts, { title, description }, undefined, { corner }), print };
}
