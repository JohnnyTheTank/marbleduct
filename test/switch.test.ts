import { beforeAll, describe, expect, it } from 'vitest';
import { type SwitchBench, SwitchTrack, switchBench } from '../scripts/switch-bench.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { MAKING, standing } from '../src/core/make.ts';
import { trackSpec } from '../src/core/params.ts';
import { moved } from '../src/core/pose.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import { loadPhysics } from '../src/core/sim.ts';
import { testPiece } from '../src/core/testpiece.ts';
import { fitErrors } from './fit.ts';

describe.each([14, 16, 20])('switch for marbles of %i mm', (diameter) => {
  let bench: SwitchBench;
  beforeAll(async () => {
    bench = await switchBench(diameter);
  }, 30_000);

  it('sends marbles left and right in turn', () => {
    const track = new SwitchTrack(bench);
    for (let i = 0; i < 6; i++) {
      track.add(diameter / 2, 2);
      for (let j = 0; j < 50; j++) track.advance();
    }
    while (track.rolling) track.advance();
    expect(track.travellers.map((o) => o.side)).toEqual([-1, 1, -1, 1, -1, 1]);
    track.world.free();
  });

  it('tells touching marbles apart', () => {
    for (const side of [1, -1] as const) {
      const track = new SwitchTrack(bench, undefined, side);
      for (let i = 0; i < 3; i++) track.add(diameter / 2 - 0.1, 4 + (2 - i) * diameter, 0.3, 300);
      while (track.rolling) track.advance();
      expect(track.travellers.map((o) => o.state)).toEqual(['through', 'through', 'through']);
      expect(track.travellers.map((o) => o.side)).toEqual([-side, side, -side]);
      track.world.free();
    }
  });
});

it.each([0.1, 0.4])('the test piece fits together with a gap of %f mm', async (gap) => {
  const [k, { bodies }] = await Promise.all([loadKernel(), testPiece(16, { ...MAKING, gap })]);
  expect(fitErrors(k, bodies)).toEqual([]);
  for (const { mesh, down } of bodies)
    expect(checkPrint(moved(mesh, down)).worstOverhang).toBeLessThan(5);
});

describe.each([12, 14, 15, 16, 17, 18, 20])('test piece for marbles of %i mm', (marble) => {
  it('prints without supports and works like the switch in a run', async () => {
    const [k, { solid, bodies, fork, top }] = await Promise.all([
      loadKernel(),
      testPiece(marble),
      loadPhysics(),
    ]);
    expect(solid.bodies).toBe(1);
    expect(bodies.map((b) => b.kind)).toEqual(['part', 'part', 'flipper']);
    expect(fitErrors(k, bodies)).toEqual([]);
    for (const { mesh, down } of bodies)
      expect(checkPrint(moved(mesh, down)).worstOverhang).toBeLessThan(5);

    const t = trackSpec(marble);
    const mesh = standing(bodies);
    const track = new SwitchTrack({ t, fork, top, solid: { mesh }, end: solid.max[0] });
    for (let i = 0; i < 4; i++) {
      track.add(marble / 2, 4);
      for (let j = 0; j < 60; j++) track.advance();
    }
    while (track.rolling) track.advance();
    expect(track.travellers.map((o) => o.side)).toEqual([-1, 1, -1, 1]);
    track.world.free();
  });
});
