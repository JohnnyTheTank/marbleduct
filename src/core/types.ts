import type { SizeSpec, TrackSpec } from './params.ts';

/** A point on the centre line of the channel, in rolling direction. */
export interface Sample {
  x: number;
  y: number;
  z: number;
  /** Heading in radians. */
  h: number;
  /** Curvature in 1/mm, positive to the left. */
  k: number;
  /** Height of the left and right channel wall above the centre line. */
  wl: number;
  wr: number;
  /** Distance rolled since the start. */
  s: number;
}

export type PieceKind =
  | 'start'
  | 'straight'
  | 'curve'
  | 'wave'
  | 'helix'
  | 'stairs'
  | 'funnel'
  | 'switch'
  | 'drop'
  | 'finish';

export interface HelixInfo {
  cx: number;
  cy: number;
  r: number;
  pitch: number;
  turns: number;
  /** 1 turns left, -1 turns right, in rolling direction. */
  dir: 1 | -1;
}

export interface FunnelInfo {
  cx: number;
  cy: number;
  /** Inner radius at the rim. */
  r: number;
  /** Radius of the hole. */
  hole: number;
  /** Height the bowl's surface is measured from, see `funnelSurface`. */
  z: number;
  /** Centre line height of the channel under the hole. */
  exitZ: number;
}

export interface Piece {
  kind: PieceKind;
  /** Runs of samples; each is swept on its own, so a jump between two chunks is a step. */
  chunks: Sample[][];
  helix?: HelixInfo;
  funnel?: FunnelInfo;
  /** Height of a step: the channel's underside is that much lower, so that the risers are closed. */
  sink?: number;
  /** The second lane of a switch; the first one is in `chunks`. */
  lane?: Sample[];
  fork?: SwitchInfo;
}

export interface Bowl {
  x: number;
  y: number;
  r: number;
}

export interface SwitchInfo {
  /** The flipper's pin, and the height of the centre lines beside it. */
  x: number;
  y: number;
  z: number;
  /** Heading of the marble arriving at the switch. */
  h: number;
}

export interface Start {
  x: number;
  y: number;
  z: number;
  /** Middle of the hopper. It leans to one side of the shaft, so that marbles queue up instead of
   * holding each other in place. */
  hopper: { x: number; y: number };
}

export interface Plan {
  seed: string;
  size: SizeSpec;
  track: TrackSpec;
  /** In rolling direction, from the start to the finish. */
  pieces: Piece[];
  start: Start;
  finish: Bowl;
  /** The end is a shaft through the floor, down into the hopper of the storey below. */
  outlet?: boolean;
  /** Length of the main track. */
  length: number;
  drop: number;
  score: number;
}
