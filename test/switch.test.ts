import { beforeAll, describe, expect, it } from 'vitest';
import { type SwitchBench, SwitchTrack, switchBench } from '../scripts/switch-bench.ts';
import { trackSpec } from '../src/core/params.ts';
import { checkPrint } from '../src/core/printcheck.ts';
import { loadPhysics } from '../src/core/sim.ts';
import { testPiece } from '../src/core/testpiece.ts';
import { openEdges } from './shapes.ts';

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

describe.each([12, 14, 15, 16, 17, 18, 20])('test piece for marbles of %i mm', (marble) => {
  it('prints without supports and works like the switch in a run', async () => {
    const [{ solid, parts, fork, top }] = await Promise.all([testPiece(marble), loadPhysics()]);
    expect(solid.bodies).toBe(1);
    expect(solid.min[2]).toBeCloseTo(0, 5);
    expect(openEdges(parts.run)).toBe(0);
    const { floating, worstOverhang } = checkPrint(solid.mesh);
    expect(floating).toEqual([]);
    expect(worstOverhang).toBeLessThan(5);
    expect(parts.flipper).not.toBeNull();

    const track = new SwitchTrack({ t: trackSpec(marble), fork, top, solid, end: solid.max[0] });
    for (let i = 0; i < 4; i++) {
      track.add(marble / 2, 4);
      for (let j = 0; j < 60; j++) track.advance();
    }
    while (track.rolling) track.advance();
    expect(track.travellers.map((o) => o.side)).toEqual([-1, 1, -1, 1]);
    track.world.free();
  });
});
