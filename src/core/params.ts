/** All lengths in millimetres, z is up, z = 0 is the print bed. */

export type SizeId = 's' | 'm' | 'l' | 'xxl';

export interface SizeSpec {
  id: SizeId;
  /** Largest outer width and depth of the print. */
  footprint: number;
  /** Largest height of the print. */
  height: number;
  /** How often waves, helices, stairs and funnels may be in a run, each of them. */
  most: number;
  /** Largest radius of a funnel. */
  funnel: number;
  /** Funnels stay within so many millimetres of the top. */
  funnels: number;
  /** Length of track per height that a run should have at least. */
  worth: number;
}

export const SIZES: Record<SizeId, SizeSpec> = {
  s: { id: 's', footprint: 172, height: 128, most: 1, funnel: 34, funnels: 84, worth: 3.3 },
  m: { id: 'm', footprint: 208, height: 168, most: 2, funnel: 40, funnels: 84, worth: 3.3 },
  l: { id: 'l', footprint: 244, height: 215, most: 2, funnel: 40, funnels: 120, worth: 3.3 },
  // Wider than most beds, but no higher: its parts stand side by side on several of them.
  xxl: { id: 'xxl', footprint: 340, height: 250, most: 3, funnel: 40, funnels: 190, worth: 8 },
};

/** What a run is like if nobody says otherwise. */
export const USUAL = { size: 'l', colours: 4 } as const;

export interface TrackSpec {
  /** Marble radius. */
  ball: number;
  /** Radius of the channel: marble plus clearance. */
  rc: number;
  /** Channel wall. */
  wall: number;
  /** Outer radius of the channel. */
  ro: number;
  /** Thickness of the arcade walls that carry the track. */
  curtain: number;
  /** Height above the marble's centre line that the 45 degree roof of its tunnel reaches. */
  apex: number;
  /** Distance from the centre line down to where the channel's V meets the arcade wall. */
  keel: number;
  /** Least height between two tracks that cross. */
  clear: number;
  /** Centre line height of the track where it reaches the finish bowl. */
  low: number;
  /** Radius of the round pillars under starts and funnels. */
  pillar: number;
  /**
   * The hopper's inner radius, its height above the first centre line, and the height over which
   * its underside leans out from the shaft at 45 degrees. Wide and flat jams least: between steep
   * walls, two marbles that fall in side by side hold each other. See scripts/hopper.ts.
   */
  hopper: { radius: number; height: number; flare: number };
}

const SQRT2 = Math.SQRT2;

export function trackSpec(marbleDiameter = 16): TrackSpec {
  const ball = marbleDiameter / 2;
  const rc = ball + 1.5;
  const wall = 1.8;
  const ro = rc + wall;
  const curtain = 2.4;
  const radius = ball * 2.875;
  return {
    ball,
    rc,
    wall,
    ro,
    curtain,
    apex: rc * SQRT2,
    keel: ro * SQRT2 - curtain / 2,
    clear: rc * SQRT2 + ro + 1.2,
    low: rc + 3.4,
    pillar: 5,
    hopper: { radius, height: ball * 2.25, flare: 2 * (radius - rc) },
  };
}
