/** The printed bodies in the picture. Each can be somewhere else than in its place in the run. */
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  type Intersection,
  Matrix4,
  Mesh,
  Quaternion,
  type Raycaster,
  type ShaderMaterial,
  Vector3,
} from 'three';
import type { BodyKind } from '../core/make.ts';
import { STILL, type Turned } from '../core/pose.ts';
import type { SwitchInfo } from '../core/types.ts';
import type { RenderMesh } from './bake.ts';
import type { Arrangement } from './views.ts';

export interface Piece {
  kind: BodyKind;
  /** In its place in the run. */
  mesh: RenderMesh;
}

/** Height from which a part comes when the run is put together step by step. */
const DROP = 70;

interface Item {
  kind: BodyKind;
  mesh: Mesh<BufferGeometry, ShaderMaterial>;
  /** The same for the sun, which has materials of its own. */
  shadow: Mesh<BufferGeometry, ShaderMaterial>;
  /** Corners of its box. */
  corners: Vector3[];
  from: Place;
  to: Place;
  now: Place;
  /** Seconds that it waits before it sets off. */
  wait: number;
  /** The number of the switch that a flipper belongs to. */
  fork: number;
}

interface Place {
  position: Vector3;
  turn: Quaternion;
  scale: number;
}

const place = ({ turn, shift }: Turned = STILL): Place => ({
  position: new Vector3(...shift),
  turn: new Quaternion(...turn),
  scale: 1,
});

const SCALE = new Vector3();
const MIDDLE = new Vector3();
const OTHER_PLACE = new Vector3();
const OTHER = new Matrix4();

/** Sets off and arrives softly. */
const glide = (t: number) => t * t * (3 - 2 * t);
const settle = (t: number) => 1 - (1 - t) ** 3;

export class Pieces {
  readonly group = new Group();
  readonly shadows = new Group();
  /** Direction of every flipper compared to that in which it was built, in radians. */
  spins: number[] = [];
  private items: Item[] = [];
  private forks: readonly SwitchInfo[] = [];
  private seconds = 0;
  private passed = 0;
  private soft = false;
  /** How far the bodies rise on their way, so that nothing sinks into the table. */
  private arc = 0;

  get moving(): boolean {
    return this.passed < this.seconds;
  }

  set(
    pieces: readonly Piece[],
    forks: readonly SwitchInfo[],
    solid: ShaderMaterial,
    depth: ShaderMaterial,
  ) {
    for (const { mesh } of this.items) mesh.geometry.dispose();
    this.group.clear();
    this.shadows.clear();
    this.forks = forks;
    this.seconds = this.passed = 0;
    this.items = pieces.map(({ kind, mesh: { positions, normals } }): Item => {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      geometry.setAttribute('facing', new BufferAttribute(normals, 4, true));
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox as { min: Vector3; max: Vector3 };
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(
        (i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z),
      );
      const [mesh, shadow] = [new Mesh(geometry, solid), new Mesh(geometry, depth)];
      for (const m of [mesh, shadow]) {
        m.frustumCulled = false;
        m.matrixAutoUpdate = false;
      }
      this.group.add(mesh);
      this.shadows.add(shadow);
      const [from, to, now] = [place(), place(), place()];
      const fork = kind === 'flipper' ? this.nearest(corners) : -1;
      return { kind, mesh, shadow, corners, from, to, now, wait: 0, fork };
    });
    this.put();
  }

  /** The switch that a flipper with these corners sits on. */
  private nearest(corners: Vector3[]): number {
    const middle = corners[0].clone().add(corners[7]).multiplyScalar(0.5);
    const far = this.forks.map(({ x, y, z }) => middle.distanceTo(OTHER_PLACE.set(x, y, z)));
    return far.indexOf(Math.min(...far));
  }

  wear(solid: ShaderMaterial, depth: ShaderMaterial): void {
    for (const { mesh, shadow } of this.items) {
      mesh.material = solid;
      shadow.material = depth;
    }
  }

  /** Everything in its place in the run. */
  home(): Arrangement {
    const floor = Math.min(0, ...this.items.map(({ corners }) => corners[0].z));
    const [poses, shown] = [this.items.map(() => STILL), this.items.map(() => true)];
    return { poses, shown, beds: [], bed: 0, floor };
  }

  /** The points around everything that is shown, once it is where it goes. */
  outline({ poses, shown }: Arrangement): Vector3[] {
    return this.items.flatMap(({ corners }, i) => {
      if (!shown[i]) return [];
      const { position, turn } = place(poses[i]);
      return corners.map((c) => c.clone().applyQuaternion(turn).add(position));
    });
  }

  /**
   * Sends all bodies to their new places, one after the other within a share of the time. With
   * `soft` they follow a hand and are on their way at once.
   */
  arrange({ poses, shown }: Arrangement, seconds: number, soft = false, delay = 0.3): void {
    this.seconds = seconds;
    this.passed = 0;
    this.soft = soft;
    this.arc = 0;
    const last = Math.max(1, this.items.length - 1);
    this.items.forEach((item, i) => {
      const to = place(poses[i]);
      const { now, mesh } = item;
      item.wait = soft ? 0 : (i / last) * delay * seconds;
      if (shown[i] && !mesh.visible) {
        now.position.copy(to.position);
        now.position.z += DROP;
        now.turn.copy(to.turn);
        now.scale = 0.001;
      }
      if (!shown[i]) {
        to.position.z += DROP;
        to.scale = 0;
      }
      if (now.turn.angleTo(to.turn) > 0.5) this.arc = 60;
      item.from = { position: now.position.clone(), turn: now.turn.clone(), scale: now.scale };
      item.to = to;
    });
    if (seconds === 0) this.put();
  }

  /** Shows an arrangement for a single picture and gives back a way to undo it. */
  pose({ poses, shown }: Arrangement): () => void {
    const before = this.items.map(({ now }) => ({
      position: now.position.clone(),
      turn: now.turn.clone(),
      scale: now.scale,
    }));
    const { rests, spins } = this;
    const show = (places: Place[]) =>
      this.items.forEach((item, i) => {
        item.now = places[i];
        this.settle(item);
      });
    this.rests = true;
    this.spins = [];
    show(poses.map((p, i) => ({ ...place(p), scale: shown[i] ? 1 : 0 })));
    return () => {
      this.rests = rests;
      this.spins = spins;
      show(before);
    };
  }

  /** Moves everything on; tells whether something is still on its way. */
  tick(dt: number): boolean {
    if (!this.moving) return false;
    this.passed = Math.min(this.seconds, this.passed + dt);
    if (this.soft === false) this.spins = this.spins.map((spin) => spin * Math.exp(-dt * 6));
    this.put();
    return true;
  }

  private put(): void {
    for (const item of this.items) {
      const { from, to, now, wait } = item;
      const t = this.moving
        ? Math.min(1, Math.max(0, (this.passed - wait) / (this.seconds * (this.soft ? 1 : 0.7))))
        : 1;
      const k = this.soft ? settle(t) : glide(t);
      now.position.lerpVectors(from.position, to.position, k);
      now.position.z += this.arc * 4 * k * (1 - k);
      now.turn.slerpQuaternions(from.turn, to.turn, k);
      // It is there in no time and leaves at the very end.
      const grown = to.scale > 0 ? Math.min(1, t * 5) : Math.min(1, (1 - t) * 5);
      now.scale = from.scale === to.scale ? to.scale : grown;
      this.settle(item);
    }
  }

  /** Turns the flippers, wherever they are. */
  turn(): void {
    for (const item of this.items) if (item.kind === 'flipper') this.settle(item);
  }

  private settle({ kind, mesh, shadow, now, corners, fork }: Item): void {
    mesh.visible = now.scale > 0.001;
    // The flipper turns all the time, too often to draw the shadows anew.
    shadow.visible = mesh.visible && (kind !== 'flipper' || this.moving || this.rests);
    const { position, turn, scale } = now;
    const m = mesh.matrix;
    m.compose(position, turn, SCALE.setScalar(Math.max(scale, 0.001)));
    if (scale < 1) {
      // Around its own middle.
      MIDDLE.addVectors(corners[0], corners[7]).multiplyScalar(0.5);
      m.multiply(OTHER.makeTranslation(MIDDLE.multiplyScalar(1 / Math.max(scale, 0.001) - 1)));
    }
    const spin = this.spins[fork] ?? 0;
    if (spin !== 0) {
      const { x, y } = this.forks[fork];
      m.multiply(OTHER.makeTranslation(x, y, 0));
      m.multiply(OTHER.makeRotationZ(spin));
      m.multiply(OTHER.makeTranslation(-x, -y, 0));
    }
    shadow.matrix.copy(m);
    mesh.matrixWorldNeedsUpdate = shadow.matrixWorldNeedsUpdate = true;
  }

  /** True while the run is not a run: then the flipper lies still and has a shadow like the rest. */
  rests = false;

  hit(raycaster: Raycaster): Intersection | undefined {
    const seen = this.items.flatMap(({ mesh }) => (mesh.visible ? [mesh] : []));
    return raycaster.intersectObjects(seen, false)[0];
  }
}
