/** All lengths in millimetres, z is up, z = 0 is the print bed. */

export type SizeId = 's' | 'm' | 'l';

export interface SizeSpec {
  id: SizeId;
  /** Largest outer width and depth of the print. */
  footprint: number;
  /** Largest height of the print. */
  height: number;
}

export const SIZES: Record<SizeId, SizeSpec> = {
  s: { id: 's', footprint: 172, height: 128 },
  m: { id: 'm', footprint: 208, height: 168 },
  l: { id: 'l', footprint: 244, height: 215 },
};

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
}

const SQRT2 = Math.SQRT2;

export function trackSpec(marbleDiameter = 16): TrackSpec {
  const ball = marbleDiameter / 2;
  const rc = ball + 1.5;
  const wall = 1.8;
  const ro = rc + wall;
  const curtain = 2.4;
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
  };
}
