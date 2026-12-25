import type { PrintEstimate } from '../core/estimate.ts';
import type { MeshData } from '../core/geometry.ts';
import type { SizeId } from '../core/params.ts';
import type { ZoneKind } from '../core/split.ts';
import type { TrialId } from '../core/stress.ts';
import type { PieceKind, Start, SwitchInfo } from '../core/types.ts';
import type { RenderMesh, SkyVolume } from './bake.ts';

export type GeneratorRequest = GenerateRequest | ExportRequest | TestPieceRequest;

/** Asks for the file of the run that was finished last. */
export interface ExportRequest {
  type: 'export';
  id: number;
  /** Of the run and of the letters. */
  colors: [string, string];
  thumbnail: Uint8Array;
}

/** Asks for the switch on its own, to try the fit before printing a whole run. */
export interface TestPieceRequest {
  type: 'testpiece';
  id: number;
  marble: number;
  color: string;
}

export interface GenerateRequest {
  type: 'generate';
  id: number;
  word: string;
  size: SizeId;
  marble: number;
}

export interface RunSummary {
  word: string;
  size: SizeId;
  marble: number;
  length: number;
  pieces: PieceKind[];
  dimensions: [number, number, number];
  min: [number, number, number];
  max: [number, number, number];
  print: PrintEstimate;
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

export type GeneratorMessage =
  | { type: 'planned'; id: number; path: Float32Array; length: number; pieces: number }
  | {
      type: 'built';
      id: number;
      run: RunSummary;
      mesh: MeshData;
      render: RenderMesh;
      flipper: RenderMesh | null;
      sky: SkyVolume;
    }
  | { type: 'trial'; id: number; trial: TrialSummary }
  | { type: 'rejected'; id: number }
  | { type: 'done'; id: number; ms: number }
  | { type: 'file'; id: number; what: 'run' | 'testpiece'; name: string; data: Uint8Array }
  /** `broken`: something did not load or crashed. Otherwise every plan was thrown away. */
  | { type: 'failed'; id: number; broken: boolean; message: string };

export type PhysicsRequest =
  | { type: 'load'; mesh: MeshData; run: RunSummary }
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
