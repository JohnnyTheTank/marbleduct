/** All lengths in millimetres, z is up, z = 0 is the print bed. */

/** The largest size is not a box to fill but a time to roll, see `tower.ts`. */
export type SizeId = FixedSize | 'xxl';
export type FixedSize = 's' | 'm' | 'l';
export const SIZE_IDS: readonly SizeId[] = ['s', 'm', 'l', 'xxl'];

export interface SizeSpec {
  id: SizeId;
  /** Goes into the seed. Sizes were renamed once, and their runs stayed the same. */
  seed: string;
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

const size = (
  id: SizeId,
  seed: string,
  [footprint, height, most, funnels, worth]: [number, number, number, number, number],
): SizeSpec => ({ id, seed, footprint, height, most, funnel: 40, funnels, worth });

export const SIZES: Record<FixedSize, SizeSpec> = {
  s: size('s', 'm', [208, 168, 2, 84, 3.3]),
  m: size('m', 'l', [244, 215, 2, 120, 3.3]),
  // Wider than most beds, but no higher: its parts stand side by side on several of them.
  l: size('l', 'xxl', [340, 250, 3, 190, 8]),
};

/** How long a marble may be on its way in a run of size XXL, in seconds. */
export const SECONDS = { min: 5, max: 30, usual: 8 } as const;

/** A time within the limits, in tenths of a second. */
export const secondsWithin = (wish: number): number =>
  Number.isFinite(wish)
    ? Math.min(SECONDS.max, Math.max(SECONDS.min, Math.round(wish * 10) / 10))
    : SECONDS.usual;

/** So long, in seconds, one storey can keep a marble busy without a search that takes forever. */
const PER_STOREY = 7.5;
/** How many storeys it takes to roll for so long. */
export const storeysFor = (seconds: number): number => Math.ceil(seconds / PER_STOREY);

/** The size in names of files: runs that roll for another time are other runs. */
export const sizeName = (id: SizeId, seconds: number): string =>
  id === 'xxl' ? `xxl-${secondsWithin(seconds)}s` : id;

/** What a run is like if nobody says otherwise. */
export const USUAL = { size: 'm', colours: 4 } as const;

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
