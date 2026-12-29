import type { MeshData } from '../core/geometry.ts';
import type { Tongue } from '../core/guide.ts';
import type { Making, Mode } from '../core/make.ts';
import type { Overrides, Scheme } from '../core/paint.ts';
import type { SizeId } from '../core/params.ts';
import type { Cost, Print } from '../core/prints.ts';
import type { ZoneKind } from '../core/split.ts';
import type { TrialId } from '../core/stress.ts';
import type { PieceKind, Start, SwitchInfo } from '../core/types.ts';
import type { SkyVolume } from './bake.ts';
import type { Piece } from './pieces.ts';
import type { BodyInfo } from './views.ts';

export type GeneratorRequest = GenerateRequest | MakeRequest | ExportRequest | TestPieceRequest;

/** Everything about a print that people choose, apart from the run itself. */
export interface Wish {
  making: Making;
  /** Numbers of the PLA Basic spools in use. */
  spools: string[];
  scheme: Scheme;
  overrides: Overrides;
}

export interface GenerateRequest {
  type: 'generate';
  id: number;
  /** Running number of the wish. Answers to older ones do not count. */
  turn: number;
  word: string;
  size: SizeId;
  /** How long a marble rolls, for size XXL. */
  seconds: number;
  marble: number;
  wish: Wish;
}

/** Asks for the same run in other colours or for another way to print it. */
export interface MakeRequest {
  type: 'make';
  id: number;
  turn: number;
  wish: Wish;
}

/** Asks for the files of the run that was finished last. */
export interface ExportRequest {
  type: 'export';
  id: number;
  turn: number;
  /** The number of one print, or null for all of them. */
  print: number | null;
  tongue: Tongue;
  thumbnail: Uint8Array;
  /** The run taken apart, for the instructions, as an address with the data in it. */
  picture?: string;
}

/** Asks for a joint and a switch on their own, to try the fit before printing a whole run. */
export interface TestPieceRequest {
  type: 'testpiece';
  id: number;
  marble: number;
  making: Making;
  color: string;
}

export interface RunSummary {
  word: string;
  size: SizeId;
  seconds: number;
  marble: number;
  length: number;
  pieces: PieceKind[];
  dimensions: [number, number, number];
  min: [number, number, number];
  max: [number, number, number];
  start: Start;
  finish: { x: number; y: number; r: number };
  /** Characters that the sign had to leave out. */
  missing: string[];
  /** Switches, each with a flipper. */
  forks: SwitchInfo[];
  /** What the run is made of, in the order in which it is put together. */
  zones: ZoneKind[];
  /** Whether the desk carries letters. */
  letters: boolean;
}

export interface TrialSummary {
  id: TrialId;
  arrived: boolean;
  time: number;
}

/** The storey that is being worked on, counted from 0, if there is more than one. */
export interface Floor {
  n: number;
  of: number;
}

export type GeneratorMessage =
  /** The work on the next storey begins. */
  | { type: 'storey'; id: number; storey: Floor }
  | {
      type: 'planned';
      id: number;
      /** The way of the marble through everything that is planned so far. */
      path: Float32Array;
      length: number;
      storey?: Floor;
    }
  /** The run as it was drawn, to be shown while its bodies are being made. Storeys have theirs. */
  | { type: 'built'; id: number; run: RunSummary; pieces: Piece[]; sky: SkyVolume }
  /** The bodies that come off the print bed, and all that marbles can touch of them. */
  | {
      type: 'made';
      id: number;
      turn: number;
      bodies: BodyInfo[];
      /** Nothing if they are those that the run was built with. */
      pieces: Piece[] | null;
      mesh: MeshData;
    }
  | { type: 'trial'; id: number; trial: TrialSummary; storey?: Floor }
  /** Another plan is tried. `late`: the marble took too long, or not long enough. */
  | { type: 'rejected'; id: number; late: boolean; storey?: Floor }
  /** Everything was tested, and this is how it is printed. */
  | {
      type: 'done';
      id: number;
      turn: number;
      prints: Print[];
      costs: Record<Mode, Cost>;
      ms: number;
    }
  /** The marbles did not get through the bodies of the last wish. */
  | { type: 'stuck'; id: number; turn: number }
  | { type: 'file'; id: number; what: 'run' | 'testpiece'; name: string; data: Uint8Array }
  /** The parts have changed since the file was asked for. */
  | { type: 'missed'; id: number }
  /** `broken`: something did not load or crashed. Otherwise every plan was thrown away. */
  | { type: 'failed'; id: number; what: 'run' | 'file'; broken: boolean; message: string };

export type PhysicsRequest =
  /** `soft`: the run is the same, so the marbles on it may arrive first. */
  | { type: 'load'; mesh: MeshData; run: RunSummary; soft: boolean }
  | { type: 'drop'; count: number; every: number }
  | { type: 'clear' }
  /** The page shows the moment `now` and wants everything up to `until`, both in ms. */
  | { type: 'advance'; now: number; until: number };

/** Numbers per marble and frame: id, x, y, z, quaternion, size. */
export const STRIDE = 9;

export interface PhysicsFrame {
  /** Moment on the page's clock this state is meant for, in ms. */
  at: number;
  /** Running number. */
  n: number;
  count: number;
  data: Float32Array;
  /** Direction of every flipper in radians. */
  turns: number[];
  /** Strength of the hits since the state before, 0 to 1. */
  hits: number[];
  /** Sum of the rolling speeds in m/s. */
  rolling: number;
}

export interface PhysicsMessage {
  type: 'frames';
  /** Counts how often marbles were cleared away or a new run was loaded. */
  run: number;
  frames: PhysicsFrame[];
}
