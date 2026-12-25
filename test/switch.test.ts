import { beforeAll, describe, expect, it } from 'vitest';
import { type SwitchBench, SwitchTrack, switchBench } from '../scripts/switch-bench.ts';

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
