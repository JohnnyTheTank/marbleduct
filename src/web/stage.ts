/** Everything that is drawn: the run, the marbles, the ground and the camera. */
import {
  Box3,
  type BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  Color,
  Data3DTexture,
  DepthTexture,
  DoubleSide,
  DynamicDrawUsage,
  FrontSide,
  GLSL3,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  RedFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { MAX_COLOURS, SLOTS } from '../core/paint.ts';
import { STILL } from '../core/pose.ts';
import type { SkyVolume } from './bake.ts';
import { Pace } from './pace.ts';
import type { Palette } from './palettes.ts';
import { type Piece, Pieces } from './pieces.ts';
import { type PhysicsFrame, type RunSummary, STRIDE } from './protocol.ts';
import { type Pose, RIDE_LEAD, RIDE_SPEED, Ride } from './ride.ts';
import {
  depthFragment,
  groundFragment,
  groundVertex,
  marbleFragment,
  marbleVertex,
  runFragment,
  runVertex,
  withColorSpace,
} from './shaders.ts';
import type { Arrangement } from './views.ts';

const SUN = new Vector3(-0.5, -0.46, 0.8).normalize();
const SUN_MAP = 2048;
const MAX_MARBLES = 160;
const MAX_DOTS = 700;
const BALL_CELL = 5;
const GROW_SECONDS = 1.7;
const ORBIT_FOV = 26;
/** Seconds that the camera takes to find its distance while the run turns. */
const HUG = 0.35;
/** Heights at which the outline of a run is taken. */
const SLABS = 8;
/** End of the view, in mm. Two dozen print beds side by side are more than six metres wide. */
const FAR = 24000;
/** From this height on, in mm, the track of a run is too tall for the picture of the one before. */
const TALL = 300;
/** From almost above to just over the table, in radians from the top. */
const TILT = { least: 0.08, most: Math.PI * 0.49 };
/** On the ride; narrow windows get more, so that the marble does not slip out sideways. */
const RIDE_FOV = 74;
const RIDE_FOV_MAX = 96;
const RIDE_SIDE = Math.tan((28 * Math.PI) / 180);
/** Seconds the camera takes to a marble and back. */
const FLIGHT = 1.3;
/** The ride ends when its marble has been in the bowl for this many states of the physics. */
const REST = 100;
/** How far the physics runs ahead of the picture, in ms. */
const LEAD = 90;

export interface FrameStats {
  /** Refresh interval of the display in ms, as far as it can be told. */
  interval: number;
  /** Time between the last two frames in ms. */
  delta: number;
  /** Work of the last frame on the CPU in ms. */
  cpu: number;
  /** Work of a recent frame on the GPU in ms, -1 if the browser does not tell. */
  gpu: number;
  pixelRatio: number;
  marbles: number;
}

export class Stage {
  readonly stats: FrameStats = {
    interval: 1000 / 60,
    delta: 0,
    cpu: 0,
    gpu: -1,
    pixelRatio: 1,
    marbles: 0,
  };
  /** Called with the finished run once it has grown to its full height. */
  onGrown: (() => void) | null = null;
  onRideEnd: (() => void) | null = null;
  /** Asks for the physics: the moment that is shown and the one to simulate up to, in ms. */
  onAdvance: ((now: number, until: number) => void) | null = null;
  /** Called with what there is to hear in the picture: hits, and the rolling speeds in m/s. */
  onHear: ((hits: number[], rolling: number) => void) | null = null;
  onFrame: ((stats: FrameStats) => void) | null = null;
  calm = false;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly sunScene = new Scene();
  private readonly camera = new PerspectiveCamera(ORBIT_FOV, 1, 2, FAR);
  private readonly view = new PerspectiveCamera(ORBIT_FOV, 1, 2, FAR);
  private readonly controls: OrbitControls;
  private readonly sunCamera = new OrthographicCamera(-1, 1, 1, -1, 1, 2);
  private readonly sunTarget: WebGLRenderTarget;
  private readonly shared: Record<string, IUniform>;

  private readonly pieces = new Pieces();
  /** The print beds that the pieces lie on. */
  private readonly beds = new Group();
  private readonly runSolid: ShaderMaterial;
  private readonly runGrowing: ShaderMaterial;
  private readonly depthSolid: ShaderMaterial;
  private readonly depthGrowing: ShaderMaterial;
  private readonly ground: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly marbles: Instances;
  private readonly dots: Instances;

  private ballData = new Uint8Array(1);
  private ballDims = [1, 1, 1];
  private ballDirty = false;

  /** Room that is in the picture right now. */
  private bounds: Bounds = { center: new Vector3(0, 0, 60), radius: 150, height: 120 };
  /** What the picture is made for, and the same for the run when it is put together. */
  private scope: Scope = {
    bounds: this.bounds,
    hull: [
      [120, 0],
      [120, 120],
    ],
    points: [],
    flat: false,
  };
  private home: Scope = this.scope;
  /** How the pieces are arranged; null while the run is put together. */
  private arrangement: Arrangement | null = null;
  /** The way of the camera from one arrangement to the next. */
  private shot: { from: Shot; to: Shot; seconds: number; passed: number } | null = null;
  /** Lies flat on the table, so it is looked at from above and does not turn. */
  private flat = false;
  onArranged: (() => void) | null = null;
  /** Distance of the camera that shows the whole run. */
  private whole = 400;
  /** Shift of the picture up and to the side, in halves of the window's height. */
  private lift = 0;
  private aside = 0;
  /** Middle of the free part of the window, in pixels from the middle of the window. */
  private middleX = 0;
  private middleY = 0;
  private near = false;
  private readonly raycaster = new Raycaster();
  /** A click on a part of the run, with the slot of its colour. */
  onPick: ((slot: number) => void) | null = null;
  /** Tells whether the run reaches behind the controls. */
  onNear: ((near: boolean) => void) | null = null;
  private summary: RunSummary | null = null;
  private growing: 'up' | 'down' | null = null;
  private grown = 0;
  private pending: Scenery | null = null;
  private path: Float32Array | null = null;
  private pathAge = 0;
  private pathFade = 1;
  private sunDirty = false;

  private frames: PhysicsFrame[] = [];
  private palette: Palette | null = null;
  private tints: readonly string[] = [];
  private readonly glass = new Float32Array(9);
  private readonly ribbon = new Float32Array(9);

  /** The marbles have a clock of their own, in ms. It can stand still or go slower than ours. */
  private clock = 0;
  private speed = 1;
  private halted = false;

  private riding = false;
  private rideId = -1;
  /** The ride on the marble that was picked, and the moment of it that is shown. */
  private ride: Ride | null = null;
  private rideMoment = 0;
  private rideFrom = 0;
  private rideFed = 0;
  private rideLost = false;
  /** Whom the camera follows; null if it circles around the run. */
  private subject: Ride | null = null;
  /** Where the camera left for its subject, and how much of the way it has made. */
  private readonly origin = { position: new Vector3(), yaw: 0, pitch: 0, blend: 0 };
  private flight = 1;
  private readonly eye = new Vector3();
  /**
   * Directions in radians: of the camera now, to the run and behind the marble. Full turns count, so
   * that it never spins back.
   */
  private readonly look = { yaw: 0, pitch: 0 };
  private readonly middle = { yaw: 0, pitch: 0 };
  private readonly aim = { yaw: 0, pitch: 0 };
  /** 0 around the run, 1 behind a marble. */
  private rideBlend = 0;

  private lastTime = 0;
  private maxPixelRatio = 2;
  private width = 1;
  private height = 1;
  private insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /**
   * Keeps the run as large as it fits while it turns, instead of leaving room for the whole turn. The
   * camera comes closer to the narrow sides and steps back from the wide ones.
   */
  private snug = false;
  private inPage = false;
  private timer: GpuTimer;
  private readonly pace = new Pace();
  private touched = 0;
  /** On the way back to the front, where the word on the desk can be read. */
  private homing = false;
  private goal = FIRST_VIEW;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setClearColor(0x000000, 0);
    this.timer = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
    // Phones take the GPU away from pages in the background. three.js loads everything again but
    // the pictures it had drawn itself.
    canvas.addEventListener('webglcontextrestored', () => {
      this.timer = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
      this.sunDirty = true;
    });

    this.sunTarget = new WebGLRenderTarget(SUN_MAP, SUN_MAP, { depthBuffer: true });
    this.sunTarget.texture.minFilter = NearestFilter;
    this.sunTarget.texture.magFilter = NearestFilter;
    const depth = new DepthTexture(SUN_MAP, SUN_MAP);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = LinearFilter;
    depth.magFilter = LinearFilter;
    this.sunTarget.depthTexture = depth;

    this.shared = {
      sky: { value: volume(new Uint8Array([255]), [1, 1, 1]) },
      skyMin: { value: new Vector3(-1, -1, -1) },
      skySize: { value: new Vector3(1, 1, 1) },
      balls: { value: volume(new Uint8Array([0]), [1, 1, 1]) },
      ballsMin: { value: new Vector3() },
      ballsSize: { value: new Vector3(1, 1, 1) },
      sunMap: { value: depth },
      sunMatrix: { value: new Matrix4() },
      sunDir: { value: SUN },
      sunTexel: { value: 1 / SUN_MAP },
      groundColor: { value: new Color() },
      lit: { value: [0, 0] },
      apart: { value: 0 },
      stripes: { value: 0 },
      stripeFrom: { value: new Float32Array(MAX_COLOURS) },
      stripeTint: { value: Array.from({ length: MAX_COLOURS }, () => new Color()) },
      tints: { value: Array.from({ length: SLOTS }, () => new Color()) },
      layerHeight: { value: 0.32 },
      growTo: { value: 0 },
      strength: { value: 1 },
    };
    const material = (
      vertexShader: string,
      fragmentShader: string,
      extra: Partial<ShaderMaterial> = {},
    ) => {
      const m = new ShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader: withColorSpace(fragmentShader),
        ...extra,
      });
      // The same uniform objects everywhere: one assignment reaches every shader.
      m.uniforms = this.shared;
      return m;
    };
    const grow = { defines: { GROW: 1 }, side: DoubleSide } as Partial<ShaderMaterial>;
    this.runSolid = material(runVertex, runFragment, { side: FrontSide });
    this.runGrowing = material(runVertex, runFragment, grow);
    const biased = { polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 3 };
    this.depthSolid = material(runVertex, depthFragment, { side: DoubleSide, ...biased });
    this.depthGrowing = material(runVertex, depthFragment, { ...grow, ...biased });

    this.pieces.group.visible = false;
    this.sunScene.add(this.pieces.shadows);
    this.ground = new Mesh(
      new PlaneGeometry(1, 1),
      material(groundVertex, groundFragment, { transparent: true, depthWrite: false }),
    );
    this.ground.frustumCulled = false;
    this.ground.visible = false;
    this.ground.renderOrder = 2;

    const glassMaterial = material(marbleVertex, marbleFragment);
    this.marbles = new Instances(new SphereGeometry(1, 56, 36), glassMaterial, MAX_MARBLES);
    this.dots = new Instances(new SphereGeometry(1, 10, 6), glassMaterial, MAX_DOTS);
    this.scene.add(this.pieces.group, this.marbles.mesh, this.dots.mesh, this.beds, this.ground);

    this.camera.up.set(0, 0, 1);
    this.view.up.set(0, 0, 1);
    // In a page that scrolls, the wheel belongs to the page. Two fingers on a trackpad still zoom.
    const wheel = (event: WheelEvent) => {
      if (this.inPage && !event.ctrlKey) event.stopImmediatePropagation();
    };
    canvas.addEventListener('wheel', wheel, { capture: true, passive: true });
    const touch = ({ pointerType }: PointerEvent) =>
      this.level(this.inPage && pointerType === 'touch');
    canvas.addEventListener('pointerdown', touch, { capture: true });
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.level(false);
    this.controls.autoRotateSpeed = 0.9;
    this.controls.addEventListener('start', () => {
      this.homing = false;
      this.touched = performance.now();
      this.controls.autoRotate = false;
    });
    this.controls.addEventListener('end', () => {
      this.touched = performance.now();
    });
    // A click stays where it is, everything else turns the run.
    let pressed: { x: number; y: number; at: number } | null = null;
    canvas.addEventListener('pointerdown', (event) => {
      pressed = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    });
    canvas.addEventListener('pointerup', (event) => {
      if (!pressed || !this.onPick || event.timeStamp - pressed.at > 500) return;
      if (Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) return;
      const slot = this.slotAt(event.clientX, event.clientY);
      if (slot !== null) this.onPick(slot);
    });
    // The shaders read the shadow map from the first frame on, so it has to exist by then.
    this.renderer.setRenderTarget(this.sunTarget);
    this.renderer.clear();
    this.renderer.setRenderTarget(null);
    this.frame(true);
    this.renderer.setAnimationLoop((time) => this.tick(time));
  }

  setPalette(palette: Palette): void {
    this.palette = palette;
    (this.shared.groundColor.value as Color).set(palette.ground);
    const color = new Color();
    palette.marbles.forEach(([glass, ribbon], i) => {
      color.set(glass).toArray(this.glass, i * 3);
      color.set(ribbon).toArray(this.ribbon, i * 3);
    });
  }

  /** The colour of every slot. A run that is `leaving` keeps its old ones until it is gone. */
  setTints(hexes: readonly string[], leaving = false): void {
    this.tints = hexes;
    if (this.visible && !leaving && this.growing !== 'down') this.paintRun();
  }

  /** Stripes of colour from the given heights on; without any, every slot has its own colour. */
  setStripes(changes: readonly { z: number; hex: string }[]): void {
    this.shared.stripes.value = changes.length;
    changes.forEach(({ z, hex }, i) => {
      (this.shared.stripeFrom.value as Float32Array)[i] = z;
      (this.shared.stripeTint.value as Color[])[i].set(hex);
    });
  }

  /** Lets some slots stand out from the others. */
  highlight(slots: readonly number[]): void {
    const lit = [0, 0];
    for (const slot of slots) lit[slot >> 5] |= 1 << (slot & 31);
    this.shared.lit.value = lit;
  }

  private get visible(): boolean {
    return this.pieces.group.visible;
  }

  /** The slot of the part under a point of the window, if there is one. */
  private slotAt(x: number, y: number): number | null {
    if (!this.visible || this.growing) return null;
    const point = new Vector2((x / this.width) * 2 - 1, 1 - (y / this.height) * 2);
    this.raycaster.setFromCamera(point, this.view);
    const hit = this.pieces.hit(this.raycaster);
    if (!hit?.face) return null;
    const facing = (hit.object as Mesh).geometry.getAttribute('facing') as BufferAttribute;
    return facing.array[hit.face.a * 4 + 3];
  }

  private paintRun(): void {
    const colors = this.shared.tints.value as Color[];
    this.tints.forEach((hex, i) => {
      colors[i].set(hex);
    });
  }

  resize(width: number, height: number, insets = this.insets, snug = false): void {
    const sharpest = Math.min(window.devicePixelRatio || 1, 2);
    const old = this.insets;
    this.insets = insets;
    this.snug = snug;
    // A new size clears the picture, so it is only set if it is new.
    if (width !== this.width || height !== this.height || sharpest !== this.maxPixelRatio) {
      this.width = width;
      this.height = height;
      this.maxPixelRatio = sharpest;
      this.applyPixelRatio(sharpest);
      this.frame(false, this.zoom);
    } else if (Object.keys(old).some((k) => old[k as Side] !== insets[k as Side])) {
      this.travel(this.shot ? this.shot.seconds - this.shot.passed : 0.5);
    }
  }

  /**
   * Frames the run anew while the free part of the window changes under a scrolling hand: at once,
   * but as close and from the side it is looked at. On its way somewhere, it only arrives elsewhere.
   */
  reframe(insets: typeof this.insets): void {
    const direction = new Vector3().subVectors(this.camera.position, this.controls.target);
    const before = this.fit(direction);
    this.insets = insets;
    const after = this.fit(direction);
    if (this.shot) {
      Object.assign(this.shot.to, after);
      return;
    }
    const { zoom } = this;
    // What `hug` has not caught up with yet stays as it is.
    this.whole *= after.whole / before.whole;
    this.lift += after.lift - before.lift;
    this.aside += after.aside - before.aside;
    this.middleX = after.middleX;
    this.middleY = after.middleY;
    this.stand(direction.normalize(), zoom);
  }

  /** Comes closer or steps back while the run turns, without a jerk where another part sticks out. */
  private hug(dt: number): void {
    const direction = new Vector3().subVectors(this.camera.position, this.controls.target);
    const wish = this.fit(direction);
    if (this.shot) {
      Object.assign(this.shot.to, wish);
      return;
    }
    const { zoom } = this;
    const k = this.calm ? 1 : 1 - Math.exp(-dt / HUG);
    this.whole += (wish.whole - this.whole) * k;
    this.lift += (wish.lift - this.lift) * k;
    this.aside += (wish.aside - this.aside) * k;
    this.stand(direction.normalize(), zoom);
  }

  /** In a page that scrolls, a finger that moves up or down moves the page and not the run. */
  set scrolls(on: boolean) {
    this.inPage = on;
    if (!on) this.level(false);
    this.renderer.domElement.style.touchAction = on ? 'pan-y' : 'none';
  }

  /**
   * Keeps the height from which the run is seen, or lets go of it. Safari goes on telling about a
   * finger while it already scrolls the page, and the run would tilt along.
   */
  private level(on: boolean): void {
    const { controls } = this;
    const angle = controls.getPolarAngle();
    controls.minPolarAngle = on ? angle : TILT.least;
    controls.maxPolarAngle = on ? angle : TILT.most;
  }

  private applyPixelRatio(ratio: number): void {
    this.stats.pixelRatio = ratio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
  }

  /** Shows the planned centre line as a string of beads, the old run sinks into the ground. */
  showPath(path: Float32Array): void {
    this.path = path;
    this.pathAge = 0;
    this.pathFade = 1;
    this.endRide();
    this.clearMarbles();
    this.goHome();
    const points: Vector3[] = [];
    for (let i = 0; i < path.length; i += 3) points.push(new Vector3().fromArray(path, i));
    const box = new Box3().setFromPoints(points);
    if (box.max.z > TALL) {
      const center = box.getCenter(new Vector3());
      const size = box.getSize(new Vector3());
      const hull = points.map((p): [number, number] => [
        Math.hypot(p.x - center.x, p.y - center.y),
        p.z,
      ]);
      const bounds = { center, radius: size.length() / 2, height: size.z };
      this.scope = { bounds, hull, points, flat: false };
      this.travel(0.8);
    }
    if (this.visible) {
      this.growing = 'down';
      this.useGrowing(true);
    }
    this.pending = null;
  }

  showRun(next: Scenery): void {
    this.pending = next;
  }

  /** Exchanges the pieces for others that look the same when they are put together. */
  swap(pieces: readonly Piece[] | null, floor: number): void {
    if (!pieces) return;
    if (this.pending) this.pending = { ...this.pending, pieces };
    if (this.pending || !this.summary) return;
    const { spins } = this.pieces;
    this.pieces.set(pieces, this.summary.forks, ...this.materials);
    this.pieces.spins = spins;
    this.pieces.turn();
    this.ground.position.z = floor;
    this.sunDirty = true;
  }

  private install({ pieces, sky, run }: Scenery): void {
    this.pending = null;
    this.summary = run;
    this.arrangement = null;
    this.shot = null;
    this.flat = false;
    this.pieces.spins = [];
    this.pieces.set(pieces, run.forks, ...this.materials);
    this.beds.clear();
    this.shared.apart.value = 0;
    this.paintRun();

    (this.shared.sky.value as Data3DTexture).dispose();
    this.shared.sky.value = volume(sky.data, sky.dims);
    (this.shared.skyMin.value as Vector3).fromArray(sky.min);
    (this.shared.skySize.value as Vector3).fromArray(sky.size);

    const size = [0, 1, 2].map((i) => sky.size[i] + (i === 2 ? 60 : 0));
    this.ballDims = size.map((x) => Math.ceil(x / BALL_CELL));
    this.ballData = new Uint8Array(this.ballDims[0] * this.ballDims[1] * this.ballDims[2]);
    (this.shared.balls.value as Data3DTexture).dispose();
    this.shared.balls.value = volume(this.ballData, this.ballDims as [number, number, number]);
    (this.shared.ballsMin.value as Vector3).fromArray(sky.min);
    (this.shared.ballsSize.value as Vector3).fromArray(this.ballDims).multiplyScalar(BALL_CELL);

    const [w, d, h] = run.dimensions;
    const center = new Vector3((run.min[0] + run.max[0]) / 2, (run.min[1] + run.max[1]) / 2, h / 2);
    const points = around(
      pieces.map((p) => p.mesh.positions),
      center,
      h,
    );
    const hull = Array.from(
      { length: SLABS + 1 },
      (_, i) => [0, (h * i) / SLABS] as [number, number],
    );
    for (const { x, y, z } of points) {
      const slab = hull[slabAt(z / h)];
      slab[0] = Math.max(slab[0], Math.hypot(x - center.x, y - center.y));
    }
    this.home = {
      bounds: { center, radius: Math.hypot(w, d, h) / 2, height: h },
      hull,
      points,
      flat: false,
    };
    this.scope = this.home;
    this.bounds = { ...this.home.bounds, center: center.clone() };
    this.cover();
    this.ground.position.z = this.pieces.home().floor;
    this.ground.visible = true;
    this.pieces.group.visible = true;
    this.grown = 0;
    this.growing = 'up';
    this.useGrowing(true);
    if (this.calm) this.grown = 1;
    this.frame(false);
  }

  /** Lets sun and ground reach everything that is in the picture. */
  private cover(): void {
    const { center, radius, height } = this.bounds;
    this.fitSun();
    this.ground.position.setX(center.x).setY(center.y);
    this.ground.scale.setScalar(4 * (radius + height));
  }

  /** Whether the whole run is there, with every piece in its place. */
  get together(): boolean {
    const { summary, pending, growing, arrangement, pieces } = this;
    return summary !== null && !pending && !growing && !arrangement && !pieces.moving;
  }

  /**
   * Moves the pieces somewhere else and the camera to where all of them can be seen. `null` puts the
   * run together again. Without `seconds` it is done at once, with `soft` it follows a hand.
   * `onArranged` tells when everything has arrived.
   */
  arrange(next: Arrangement | null, { seconds = 1.2, soft = false, flat = false } = {}): void {
    if (!this.summary) return;
    if (!next && !this.arrangement) return;
    const before = this.arrangement ?? next;
    const target = next ?? {
      poses: before?.poses.map(() => STILL) ?? [],
      shown: before?.shown.map(() => true) ?? [],
      beds: [],
      bed: 0,
      floor: Math.min(0, before?.floor ?? 0),
    };
    const time = this.calm ? 0 : seconds;
    const away = next?.poses.some((p) => p !== STILL) ?? false;
    this.arrangement = next;
    this.pieces.rests = next !== null;
    this.pieces.arrange(target, time, soft, away ? 0.3 : 0);
    this.endRide();
    this.layBeds(target);
    this.ground.position.z = next ? target.floor : this.pieces.home().floor;
    if (flat !== this.flat) {
      this.flat = flat;
      this.goHome();
    }

    this.scope = away && next ? this.scopeOf(next, flat) : this.home;
    this.travel(time, away ? 1 : 0);
    this.sunDirty = true;
    if (time === 0) this.onArranged?.();
  }

  /** Takes the camera from where it is to where it shows its scope best. */
  private travel(seconds: number, apart = this.shot?.to.apart ?? this.apart): void {
    const direction = this.homing
      ? this.goal
      : new Vector3().subVectors(this.camera.position, this.controls.target);
    const { bounds, whole, lift, aside, middleX, middleY } = this;
    const from: Shot = { ...bounds, whole, lift, aside, middleX, middleY, apart: this.apart };
    const to: Shot = { ...this.scope.bounds, ...this.fit(direction), apart };
    this.shot = { from, to, seconds: this.calm ? 0 : seconds, passed: 0 };
    this.show(0);
  }

  /** What has to be in the picture of an arrangement. */
  private scopeOf(next: Arrangement, flat: boolean): Scope {
    const points = this.pieces.outline(next);
    const half = next.bed / 2;
    for (const [x, y] of next.beds)
      for (const [i, j] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ])
        points.push(new Vector3(x + i * half, y + j * half, 0));
    const box = new Box3().setFromPoints(points);
    const center = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    return {
      bounds: { center, radius: size.length() / 2, height: size.z },
      hull: points.map((p) => [Math.hypot(p.x - center.x, p.y - center.y), p.z]),
      points,
      flat,
    };
  }

  private get apart(): number {
    return this.shared.apart.value as number;
  }

  private get zoom(): number {
    return this.camera.position.distanceTo(this.controls.target) / this.whole;
  }

  /** The camera at some point on its way to the next shot. */
  private show(dt: number): void {
    if (!this.shot) return;
    const { from, to, seconds } = this.shot;
    this.shot.passed += dt;
    const t = seconds > 0 ? Math.min(1, this.shot.passed / seconds) : 1;
    const k = t * t * (3 - 2 * t);
    const mix = (key: Exclude<keyof Shot, 'center'>) => from[key] + (to[key] - from[key]) * k;
    const direction = LOOK.subVectors(this.camera.position, this.controls.target).normalize();
    const { zoom } = this;
    this.bounds = {
      center: new Vector3().lerpVectors(from.center, to.center, k),
      radius: mix('radius'),
      height: mix('height'),
    };
    this.whole = mix('whole');
    this.lift = mix('lift');
    this.aside = mix('aside');
    this.middleX = mix('middleX');
    this.middleY = mix('middleY');
    this.shared.apart.value = mix('apart');
    this.stand(direction, zoom);
    // Sun and ground only care for what is in the picture, not for where it is seen from.
    const still = from.radius === to.radius && from.height === to.height;
    if (!still || from.center.distanceTo(to.center) > 0.1) this.cover();
    if (t >= 1) this.shot = null;
  }

  /** Puts the camera into a direction from the middle of the picture. */
  private stand(direction: Vector3, zoom: number): void {
    const { center, radius } = this.bounds;
    this.controls.target.copy(center);
    this.controls.minDistance = radius * 0.5;
    this.controls.maxDistance = this.whole * 2;
    this.camera.position.copy(center).addScaledVector(direction, this.whole * zoom);
  }

  private layBeds({ beds, bed }: Arrangement): void {
    for (const m of [...this.beds.children] as Mesh<PlaneGeometry, MeshBasicMaterial>[]) {
      m.geometry.dispose();
      m.material.map?.dispose();
      m.material.dispose();
    }
    this.beds.clear();
    const { palette } = this;
    if (!palette) return;
    beds.forEach(([x, y], i) => {
      const material = new MeshBasicMaterial({
        map: bedPicture(palette, bed, String(i + 1)),
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const mesh = new Mesh(new PlaneGeometry(bed, bed), material);
      mesh.position.set(x, y, -0.2);
      mesh.renderOrder = 1;
      this.beds.add(mesh);
    });
  }

  private updateArrangement(dt: number): void {
    for (const m of this.beds.children as Mesh<PlaneGeometry, MeshBasicMaterial>[])
      m.material.opacity = Math.min(1, m.material.opacity + dt * 2.5);
    this.show(dt);
    if (!this.pieces.tick(dt)) return;
    this.sunDirty = true;
    if (!this.pieces.moving) this.onArranged?.();
  }

  private get materials(): [ShaderMaterial, ShaderMaterial] {
    return this.growing ? [this.runGrowing, this.depthGrowing] : [this.runSolid, this.depthSolid];
  }

  private useGrowing(on: boolean): void {
    if (on) this.pieces.wear(this.runGrowing, this.depthGrowing);
    else this.pieces.wear(this.runSolid, this.depthSolid);
    this.sunDirty = true;
  }

  private fitSun(): void {
    const c = this.sunCamera;
    // Wide enough for the long shadow on the ground.
    const r = this.bounds.radius * 1.32;
    c.left = -r;
    c.right = r;
    c.top = r;
    c.bottom = -r;
    c.near = 1;
    c.far = this.bounds.radius * 5;
    c.up.set(0, 0, 1);
    c.position.copy(this.bounds.center).addScaledVector(SUN, this.bounds.radius * 2);
    c.lookAt(this.bounds.center);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    (this.shared.sunMatrix.value as Matrix4)
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    this.sunDirty = true;
  }

  /** The nearest camera that keeps the turning run inside; the closer, the larger the picture. */
  private distanceFor(direction: Vector3, height: number, width: number, snug = false): number {
    let lo = 50;
    let hi = FAR / 2;
    for (let i = 0; i < 30; i++) {
      const d = (lo + hi) / 2;
      const { low, high, left, right } = this.outline(direction, d, snug);
      if (high - low < 2 * height && right - left < 2 * width) hi = d;
      else lo = d;
    }
    return hi;
  }

  /** Width of the free part of the window compared to its height. */
  get wide(): number {
    const { top, right, bottom, left } = this.insets;
    return Math.max(80, this.width - left - right) / Math.max(80, this.height - top - bottom);
  }

  /** How to see the whole scope in the free part of the window. */
  private fit(from: Vector3): Omit<Shot, keyof Bounds | 'apart'> {
    const { top, right, bottom, left } = this.insets;
    const { snug } = this;
    const { flat } = this.scope;
    // Beds have corners, which look cut off when they touch the window. So does a run that fills it.
    const w = Math.max(80, this.width - left - right) * (snug || flat ? 0.94 : 1);
    const h = Math.max(80, this.height - top - bottom) * (flat ? 0.94 : 1);
    const direction = from.clone().normalize();
    const whole = this.distanceFor(direction, h / this.height, w / this.height, snug);
    const seen = this.outline(direction, whole, snug);
    return {
      whole,
      lift: (seen.low + seen.high) / 2,
      aside: (seen.left + seen.right) / 2,
      middleX: (right - left) / 2,
      middleY: (bottom - top) / 2,
    };
  }

  /** Puts the whole run into the picture at once, or as close as it was looked at. */
  private frame(first: boolean, zoom = 1): void {
    const direction = new Vector3().subVectors(this.camera.position, this.controls.target);
    if (first || direction.lengthSq() < 1) direction.copy(FIRST_VIEW);
    direction.normalize();
    if (this.shot) this.shared.apart.value = this.shot.to.apart;
    this.shot = null;
    this.bounds = { ...this.scope.bounds };
    Object.assign(this, this.fit(direction));
    this.stand(direction, zoom);
    this.cover();
    for (const c of [this.camera, this.view]) {
      c.aspect = this.width / this.height;
      c.updateProjectionMatrix();
    }
  }

  /**
   * Extent in the picture, in halves of the window's height: of the whole turn, or `snug` of what can
   * be seen from this direction.
   */
  private outline(direction: Vector3, distance: number, snug = false) {
    const half = Math.tan((ORBIT_FOV * Math.PI) / 360);
    const sin = direction.z;
    const cos = Math.hypot(direction.x, direction.y);
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    let side = 0;
    const { hull, bounds, flat } = this.scope;
    if (snug || flat) return this.standing(direction, distance);
    for (const [r, z] of hull) {
      const up = z - bounds.center.z;
      for (let i = 0; i <= 12; i++) {
        const angle = (i / 12) * Math.PI;
        const towards = r * Math.cos(angle);
        const depth = Math.max(1, distance - towards * cos - up * sin) * half;
        const y = (up * cos - towards * sin) / depth;
        low = Math.min(low, y);
        high = Math.max(high, y);
        side = Math.max(side, (r * Math.sin(angle)) / depth);
      }
    }
    return { low, high, left: -side, right: side };
  }

  /** The same for something that stands still in front of the camera. */
  private standing(direction: Vector3, distance: number) {
    const half = Math.tan((ORBIT_FOV * Math.PI) / 360);
    const { points, bounds } = this.scope;
    const across = new Vector3(-direction.y, direction.x, 0).normalize();
    const up = new Vector3().crossVectors(direction, across);
    let [low, left] = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
    let [high, right] = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    const p = new Vector3();
    for (const point of points) {
      p.subVectors(point, bounds.center);
      const depth = Math.max(1, distance - p.dot(direction)) * half;
      const [x, y] = [p.dot(across) / depth, p.dot(up) / depth];
      low = Math.min(low, y);
      high = Math.max(high, y);
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    return { low, high, left, right };
  }

  private offsetView(blend: number): void {
    const k = 1 - blend;
    const dx = (this.middleX + (this.aside * this.height) / 2) * k;
    const dy = (this.middleY - (this.lift * this.height) / 2) * k;
    this.view.setViewOffset(this.width, this.height, dx, dy, this.width, this.height);
  }

  /** Angle of the camera around the run, in radians; for screenshots and films. */
  setView(azimuth: number, elevation: number, zoom = 1): void {
    const d = this.camera.position.distanceTo(this.controls.target) / zoom;
    this.controls.autoRotate = false;
    this.touched = Number.POSITIVE_INFINITY;
    this.camera.position.set(
      this.controls.target.x + Math.cos(azimuth) * Math.cos(elevation) * d,
      this.controls.target.y + Math.sin(azimuth) * Math.cos(elevation) * d,
      this.controls.target.z + Math.sin(elevation) * d,
    );
  }

  pushFrames(frames: PhysicsFrame[]): void {
    this.frames.push(...frames);
    if (this.frames.length > 120) this.frames.splice(0, this.frames.length - 120);
  }

  clearMarbles(): void {
    this.frames = [];
    this.marbles.count = 0;
    this.stats.marbles = 0;
    this.ballDirty = true;
    this.onHear?.([], 0);
  }

  /** Puts the camera behind the next marble that leaves the hopper. */
  startRide(): void {
    this.riding = true;
    this.ride = null;
    this.rideId = -1;
  }

  endRide(): void {
    if (!this.riding) return;
    this.riding = false;
    this.ride = null;
    this.rideId = -1;
    this.onRideEnd?.();
  }

  get isRiding(): boolean {
    return this.riding;
  }

  /** Holds the marbles where they are. The camera can still be moved. */
  set paused(on: boolean) {
    this.halted = on;
    if (on) this.onHear?.([], 0);
  }

  get paused(): boolean {
    return this.halted;
  }

  private tick(time: number): void {
    const began = performance.now();
    const delta = Math.min(100, time - this.lastTime || 16);
    this.lastTime = time;
    const dt = delta / 1000;
    this.stats.delta = delta;
    // Before drawing: a new resolution clears the picture.
    this.adapt(delta);

    this.updateGrowth(dt);
    this.updateArrangement(dt);
    this.updatePath(dt);
    this.updateClock(dt);
    this.updateMarbles(this.clock);
    this.updateCamera(dt);

    this.timer.begin();
    if (this.sunDirty && this.visible) {
      this.sunDirty = false;
      this.renderSun();
    }
    this.renderer.render(this.scene, this.view);
    this.timer.end();

    this.stats.gpu = this.timer.read();
    this.stats.cpu = performance.now() - began;
    const near =
      this.rideBlend > 0 ||
      this.camera.position.distanceTo(this.controls.target) < this.whole * 0.96 ||
      this.controls.target.distanceTo(this.bounds.center) > 1;
    if (near !== this.near) {
      this.near = near;
      this.onNear?.(near);
    }
    this.onFrame?.(this.stats);
  }

  private renderSun(): void {
    this.renderer.setRenderTarget(this.sunTarget);
    this.renderer.clear();
    this.renderer.render(this.sunScene, this.sunCamera);
    this.renderer.setRenderTarget(null);
  }

  private updateGrowth(dt: number): void {
    if (this.pending && (!this.visible || this.growing !== 'down')) this.install(this.pending);
    if (!this.growing) return;
    const height = this.bounds.height;
    if (this.growing === 'up') {
      this.grown = Math.min(1, this.grown + dt / GROW_SECONDS);
      const k = this.grown;
      this.shared.growTo.value = height * (k * k * (3 - 2 * k)) + 0.5;
      this.shared.strength.value = Math.min(1, k * 3);
      this.pathFade = Math.max(0, 1 - k * 1.6);
      if (this.grown >= 1) {
        this.growing = null;
        this.path = null;
        this.dots.count = 0;
        this.useGrowing(false);
        this.onGrown?.();
        return;
      }
    } else {
      this.grown = this.calm ? 0 : Math.max(0, this.grown - dt / 0.38);
      this.shared.growTo.value = height * this.grown;
      this.shared.strength.value = this.grown;
      if (this.grown <= 0) {
        this.growing = null;
        this.pieces.group.visible = false;
        this.beds.clear();
        this.ground.visible = false;
      }
    }
    this.sunDirty = true;
  }

  private updatePath(dt: number): void {
    if (!this.path || !this.palette) return;
    this.pathAge += dt;
    const n = this.path.length / 3;
    const step = Math.max(1, Math.ceil(n / MAX_DOTS));
    const shown = Math.min(n, this.calm ? n : (this.pathAge / 0.55) * n);
    const { offset, turn, glass, ribbon } = this.dots;
    const color = new Color(this.tints[0]);
    let count = 0;
    for (let i = 0; i < shown && count < MAX_DOTS; i += step) {
      const pop = Math.min(1, (shown - i) / 24);
      offset.setXYZW(
        count,
        this.path[i * 3],
        this.path[i * 3 + 1],
        this.path[i * 3 + 2],
        1.7 * pop * this.pathFade,
      );
      turn.setXYZW(count, 0, 0, 0, 1);
      glass.setXYZ(count, color.r, color.g, color.b);
      ribbon.setXYZ(count, color.r, color.g, color.b);
      count++;
    }
    this.dots.commit(count, true);
  }

  private updateClock(dt: number): void {
    if (this.halted) return;
    const speed = this.ride?.speed(this.rideMoment) ?? (this.riding ? RIDE_SPEED : 1);
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt * 5));
    this.clock += dt * 1000 * this.speed;
    this.onAdvance?.(this.clock, this.clock + (this.riding ? RIDE_LEAD : LEAD));
  }

  private updateMarbles(now: number): void {
    const frames = this.frames;
    const hits: number[] = [];
    let heard = false;
    while (frames.length > 2 && frames[1].at <= now) {
      frames.shift();
      hits.push(...frames[0].hits);
      heard = true;
    }
    if (heard) this.onHear?.(hits, frames[0].rolling * this.speed);
    if (frames.length === 0) {
      if (this.ballDirty) this.splat(0);
      return;
    }
    const a = frames[0];
    const b = frames[1] ?? a;
    const span = b.at - a.at;
    const k = span > 0 ? Math.min(1.5, Math.max(0, (now - a.at) / span)) : 0;
    if (a.turns.length) {
      this.pieces.spins = a.turns.map((turn, i) => {
        const d = b.turns[i] - turn;
        return turn + Math.atan2(Math.sin(d), Math.cos(d)) * k - (this.summary?.forks[i]?.h ?? 0);
      });
      this.pieces.turn();
    }
    const { offset, turn, glass, ribbon } = this.marbles;
    const A = a.data;
    const B = b.data;
    let i = 0;
    let count = 0;
    let next = -1;
    // Both lists are sorted by falling id, so one walk through them pairs the marbles up.
    for (let j = 0; j < b.count && count < MAX_MARBLES; j++) {
      const q = j * STRIDE;
      const id = B[q];
      while (i < a.count && A[i * STRIDE] > id) i++;
      const p = i < a.count && A[i * STRIDE] === id ? i * STRIDE : -1;
      const S = p < 0 ? B : A;
      const o = p < 0 ? q : p;
      const x = S[o + 1] + (B[q + 1] - S[o + 1]) * k;
      const y = S[o + 2] + (B[q + 2] - S[o + 2]) * k;
      const z = S[o + 3] + (B[q + 3] - S[o + 3]) * k;
      const r = S[o + 8] + (B[q + 8] - S[o + 8]) * k;
      let sign = 1;
      if (S[o + 4] * B[q + 4] + S[o + 5] * B[q + 5] + S[o + 6] * B[q + 6] + S[o + 7] * B[q + 7] < 0)
        sign = -1;
      const qx = S[o + 4] + (sign * B[q + 4] - S[o + 4]) * k;
      const qy = S[o + 5] + (sign * B[q + 5] - S[o + 5]) * k;
      const qz = S[o + 6] + (sign * B[q + 6] - S[o + 6]) * k;
      const qw = S[o + 7] + (sign * B[q + 7] - S[o + 7]) * k;
      const len = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1;
      // Marbles that follow would fill the picture of the ride: they shrink in front of the lens.
      let shown = r;
      if (this.rideBlend > 0.3 && id !== this.rideId) {
        const eye = this.view.position;
        const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
        shown *= Math.min(1, Math.max(0.001, (d - 14) / 18));
      }
      offset.setXYZW(count, x, y, z, shown);
      turn.setXYZW(count, qx / len, qy / len, qz / len, qw / len);
      const c = (id % 3) * 3;
      glass.setXYZ(count, this.glass[c], this.glass[c + 1], this.glass[c + 2]);
      ribbon.setXYZ(count, this.ribbon[c], this.ribbon[c + 1], this.ribbon[c + 2]);
      // The oldest marble that is still in the hopper goes next.
      if (this.summary && z > this.summary.start.z - 6 && r > 5) next = id;
      count++;
    }
    this.marbles.commit(count, true);
    this.stats.marbles = count;
    this.splat(count);
    if (this.riding && !this.ride && next >= 0) this.mount(next, a.n);
    if (this.ride) this.follow(this.ride, a.n + Math.min(1, k));
  }

  /** Picks the marble for the ride. */
  private mount(id: number, from: number): void {
    const { finish } = this.summary as RunSummary;
    const view = LOOK.subVectors(this.controls.target, this.camera.position);
    this.rideId = id;
    this.rideFrom = from;
    this.rideFed = from - 1;
    this.rideLost = false;
    this.ride = new Ride({
      sky: (x, y, z) => this.skyAt(x, y, z),
      arrived: (x, y, z) => z < 26 && Math.hypot(x - finish.x, y - finish.y) < finish.r,
      yaw: Math.atan2(view.y, view.x),
    });
  }

  /** Tells the ride everything the physics already knows about its marble. */
  private follow(ride: Ride, shown: number): void {
    for (const { n, count, data } of this.frames) {
      if (n <= this.rideFed || this.rideLost) continue;
      this.rideFed = n;
      let o = 0;
      while (o < count * STRIDE && data[o] !== this.rideId) o += STRIDE;
      if (o < count * STRIDE) ride.push(data[o + 1], data[o + 2], data[o + 3]);
      else if (ride.length === 0) this.rideFrom = n + 1;
      else this.rideLost = true;
    }
    this.rideMoment = Math.max(0, shown - this.rideFrom);
    const rested = ride.arrival >= 0 && this.rideMoment > ride.arrival + REST;
    if (rested || (this.rideLost && this.rideMoment >= ride.length - 1)) this.endRide();
  }

  /** Marks where the marbles are in a coarse volume; the shaders read soft shadows from it. */
  private splat(count: number): void {
    if (count === 0 && !this.ballDirty) return;
    this.ballData.fill(0);
    this.ballDirty = count > 0;
    const min = this.shared.ballsMin.value as Vector3;
    const [nx, ny, nz] = this.ballDims;
    const { offset } = this.marbles;
    for (let m = 0; m < count; m++) {
      const r = offset.getW(m);
      // Two blobs: around the marble and a little further away from the sun.
      for (let blob = 0; blob < 2; blob++) {
        const shift = blob * r * 0.9;
        const cx = (offset.getX(m) - SUN.x * shift - min.x) / BALL_CELL - 0.5;
        const cy = (offset.getY(m) - SUN.y * shift - min.y) / BALL_CELL - 0.5;
        const cz = (offset.getZ(m) - SUN.z * shift - min.z) / BALL_CELL - 0.5;
        const reach = (r * 1.45) / BALL_CELL;
        const x1 = Math.min(nx - 1, Math.floor(cx + reach));
        const y1 = Math.min(ny - 1, Math.floor(cy + reach));
        const z1 = Math.min(nz - 1, Math.floor(cz + reach));
        for (let z = Math.max(0, Math.ceil(cz - reach)); z <= z1; z++) {
          for (let y = Math.max(0, Math.ceil(cy - reach)); y <= y1; y++) {
            for (let x = Math.max(0, Math.ceil(cx - reach)); x <= x1; x++) {
              const d = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / reach;
              if (d >= 1) continue;
              const o = (z * ny + y) * nx + x;
              const value = Math.min(255, 330 * (1 - d));
              if (value > this.ballData[o]) this.ballData[o] = value;
            }
          }
        }
      }
    }
    (this.shared.balls.value as Data3DTexture).needsUpdate = true;
  }

  private updateCamera(dt: number): void {
    if (this.calm || this.flat) this.controls.autoRotate = false;
    else if (!this.controls.autoRotate && performance.now() - this.touched > 6000)
      this.controls.autoRotate = this.touched !== Number.POSITIVE_INFINITY;
    this.controls.enabled = !this.riding;
    if (this.homing) this.turnHome(dt);
    this.controls.update(dt);
    if (this.snug) this.hug(dt);

    // Between two rides, the camera waits where it is until there is a marble to fly to.
    if (this.ride?.length) this.flyTo(this.ride);
    else if (!this.riding) this.flyTo(null);
    const { view, subject, origin, eye } = this;
    this.flight = this.calm ? 1 : Math.min(1, this.flight + dt / FLIGHT);
    const k = ease(this.flight);
    this.rideBlend = origin.blend + ((subject ? 1 : 0) - origin.blend) * k;
    if (!subject) eye.copy(this.camera.position);
    else if (subject === this.ride) {
      const pose = subject.at(this.rideMoment, POSE);
      eye.set(pose.x, pose.y, pose.z);
      this.aim.yaw = nearest(pose.yaw, this.aim.yaw);
      this.aim.pitch = pose.pitch;
    }
    view.position.lerpVectors(origin.position, eye, k);
    // From one ride to the next, the way is around the run and not through it.
    if (subject && origin.blend > 0) {
      LOOK.subVectors(view.position, this.bounds.center).setZ(0).normalize();
      const detour = Math.sin(Math.PI * k) * this.bounds.radius * 1.4 * origin.blend;
      view.position.addScaledVector(LOOK, detour);
    }

    // On the way the camera looks at the run. It turns there first and to the marble at the end.
    const { aim, middle, look } = this;
    LOOK.subVectors(this.controls.target, view.position);
    middle.yaw = nearest(Math.atan2(LOOK.y, LOOK.x), middle.yaw);
    middle.pitch = Math.atan2(LOOK.z, Math.hypot(LOOK.x, LOOK.y));
    const leave = ease(Math.min(1, this.flight / 0.6));
    const reach = ease(Math.max(0, (this.flight - 0.3) / 0.7));
    look.yaw = origin.yaw + (middle.yaw - origin.yaw) * leave;
    look.pitch = origin.pitch + (middle.pitch - origin.pitch) * leave;
    if (subject) {
      if (reach === 0) aim.yaw = nearest(aim.yaw, look.yaw);
      look.yaw += (aim.yaw - look.yaw) * reach;
      look.pitch += (aim.pitch - look.pitch) * reach;
    }
    const flat = Math.cos(look.pitch);
    LOOK.set(Math.cos(look.yaw) * flat, Math.sin(look.yaw) * flat, Math.sin(look.pitch));
    view.lookAt(LOOK.add(view.position));
    const tall = (Math.atan(RIDE_SIDE / view.aspect) * 360) / Math.PI;
    const rideFov = Math.min(RIDE_FOV_MAX, Math.max(RIDE_FOV, tall));
    view.fov = ORBIT_FOV + (rideFov - ORBIT_FOV) * this.rideBlend;
    view.near = this.rideBlend > 0.5 ? 1.5 : 10;
    this.offsetView(this.rideBlend);
  }

  private flyTo(subject: Ride | null): void {
    if (subject === this.subject) return;
    this.subject = subject;
    const { origin, look, middle, aim } = this;
    origin.position.copy(this.view.position);
    origin.yaw = middle.yaw = aim.yaw = look.yaw;
    origin.pitch = look.pitch;
    origin.blend = this.rideBlend;
    this.flight = 0;
  }

  private goHome(): void {
    this.level(false);
    this.goal = this.flat ? BED_VIEW : FIRST_VIEW;
    this.homing = this.summary !== null && this.touched !== Number.POSITIVE_INFINITY;
  }

  /** A new run is seen from the front, wherever the camera was before. */
  private turnHome(dt: number): void {
    const view = LOOK.subVectors(this.camera.position, this.controls.target);
    const d = view.length();
    const low = Math.asin(view.z / d);
    const turn = Math.atan2(view.y, view.x);
    const { goal } = this;
    const home = Math.atan2(goal.y, goal.x);
    const around = Math.atan2(Math.sin(home - turn), Math.cos(home - turn));
    const up = Math.asin(goal.z / goal.length()) - low;
    const k = this.calm ? 1 : 1 - Math.exp(-dt * 3.4);
    const [a, e] = [turn + around * k, low + up * k];
    view.set(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)).multiplyScalar(d);
    this.camera.position.copy(this.controls.target).add(view);
    // Let people read the word before the run begins to turn again.
    this.controls.autoRotate = false;
    this.touched = performance.now();
    if (Math.abs(around) + Math.abs(up) < 0.01) this.homing = false;
  }

  /** Share of the sky that can be seen from a point, 0 to 1. */
  private skyAt(x: number, y: number, z: number): number {
    const { image } = this.shared.sky.value as Data3DTexture;
    const { data, width, height, depth } = image as {
      data: Uint8Array;
      width: number;
      height: number;
      depth: number;
    };
    const min = this.shared.skyMin.value as Vector3;
    const size = this.shared.skySize.value as Vector3;
    const i = Math.floor(((x - min.x) / size.x) * width);
    const j = Math.floor(((y - min.y) / size.y) * height);
    const k = Math.floor(((z - min.z) / size.z) * depth);
    if (i < 0 || j < 0 || k < 0 || i >= width || j >= height || k >= depth) return 1;
    return data[(k * height + j) * width + i] / 255;
  }

  private adapt(delta: number): void {
    const { gpu, pixelRatio } = this.stats;
    const ratio = this.pace.next(delta, gpu, pixelRatio, this.maxPixelRatio);
    this.stats.interval = this.pace.interval;
    if (ratio !== pixelRatio) this.applyPixelRatio(ratio);
  }

  /** A small picture for the file, empty while the browser keeps the GPU to itself. */
  async snapshot(size = 512): Promise<Uint8Array> {
    if (this.renderer.getContext().isContextLost()) return new Uint8Array();
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = this.palette?.ground ?? '#ffffff';
    context.fillRect(0, 0, size, size);
    const whole = this.pieces.home();
    context.drawImage(this.still(size * 2, size * 2, 0.88, whole), 0, 0, size, size);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
  }

  /** Draws something with the pieces arranged in another way, and puts everything back. */
  private posed<T>(next: Arrangement, draw: () => T): T {
    const { bounds, scope, apart, flat } = this;
    const { beds, marbles, dots, ground } = this;
    const [table, lit] = [ground.position.z, this.shared.lit.value];
    const seen = [beds, marbles.mesh, dots.mesh].map((m) => m.visible);
    const undo = this.pieces.pose(next);
    const away = next.poses.some((p) => p !== STILL);
    this.flat = false;
    this.scope = away ? this.scopeOf(next, false) : this.home;
    this.bounds = this.scope.bounds;
    this.shared.apart.value = away ? 1 : 0;
    this.shared.lit.value = [0, 0];
    ground.position.z = next.floor;
    for (const m of [beds, marbles.mesh, dots.mesh]) m.visible = false;
    this.cover();
    this.renderSun();
    try {
      return draw();
    } finally {
      undo();
      Object.assign(this, { bounds, scope, flat });
      this.shared.apart.value = apart;
      this.shared.lit.value = lit;
      ground.position.z = table;
      [beds, marbles.mesh, dots.mesh].forEach((m, i) => {
        m.visible = seen[i];
      });
      this.cover();
      this.renderSun();
      this.renderer.render(this.scene, this.view);
    }
  }

  /** An arrangement as an address with the picture in it, for the instructions. */
  photo(width: number, height: number, next: Arrangement): string {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = this.palette?.ground ?? '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(this.still(width, height, 0.9, next), 0, 0);
    return canvas.toDataURL('image/jpeg', 0.86);
  }

  /**
   * What is on the page from the front, without a background, filling a share of a picture. With an
   * arrangement it is that instead, without the marbles.
   */
  still(width: number, height: number, share: number, next?: Arrangement): HTMLCanvasElement {
    if (this.renderer.getContext().isContextLost()) throw new Error('The GPU is not available.');
    if (next) return this.posed(next, () => this.still(width, height, share));
    const direction = (this.flat ? BED_VIEW : FIRST_VIEW).clone().normalize();
    const distance = this.distanceFor(direction, share, (share * width) / height);
    const { low, high } = this.outline(direction, distance);
    const camera = this.camera.clone();
    const { center } = this.scope.bounds;
    camera.position.copy(center).addScaledVector(direction, distance);
    camera.lookAt(center);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, 0, (-(low + high) / 4) * height, width, height);
    camera.updateMatrixWorld();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, camera);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')?.drawImage(this.renderer.domElement, 0, 0);
    // Back to the page before anybody sees it.
    this.applyPixelRatio(this.stats.pixelRatio);
    this.renderer.render(this.scene, this.view);
    return canvas;
  }
}

interface Scope {
  bounds: Bounds;
  /** Radius and height of what the turning run fills. */
  hull: [number, number][];
  /** Points all around it. */
  points: Vector3[];
  flat: boolean;
}

/** What the generator hands over to be shown. */
export interface Scenery {
  /** The first one is the run itself. */
  pieces: readonly Piece[];
  sky: SkyVolume;
  run: RunSummary;
}

type Side = 'top' | 'right' | 'bottom' | 'left';

interface Bounds {
  center: Vector3;
  radius: number;
  height: number;
}

/** Where the camera is and what it covers. */
interface Shot extends Bounds {
  whole: number;
  lift: number;
  aside: number;
  middleX: number;
  middleY: number;
  apart: number;
}

/** The surface of a print bed with lines every centimetre, and its number. */
function bedPicture(palette: Palette, bed: number, text: string): CanvasTexture {
  const { ink, ground } = palette;
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const mm = size / bed;
  context.strokeStyle = ink;
  context.beginPath();
  context.roundRect(0, 0, size, size, 7 * mm);
  context.clip();
  context.globalAlpha = 0.92;
  context.fillStyle = ground;
  context.fillRect(0, 0, size, size);
  context.globalAlpha = 0.16;
  context.fillStyle = ink;
  context.fillRect(0, 0, size, size);
  context.globalAlpha = 0.1;
  context.lineWidth = 0.35 * mm;
  for (let x = 10; x < bed; x += 10) {
    context.strokeRect(x * mm, -9, size, size + 18);
    context.strokeRect(-9, x * mm, size + 18, size);
  }
  context.globalAlpha = 0.55;
  context.font = `800 ${20 * mm}px "Anybody Variable", sans-serif`;
  context.fillText(text, 7 * mm, size - 7 * mm);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Sets off and arrives without a jerk. */
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

const slabAt = (share: number) => Math.max(0, Math.min(SLABS, Math.round(share * SLABS)));

/** The outermost points of a run, for every height and direction. */
function around(lists: readonly Float32Array[], center: Vector3, height: number): Vector3[] {
  const sectors = 48;
  const far = new Float32Array((SLABS + 1) * sectors).fill(-1);
  const which = Array.from({ length: far.length }, () => new Vector3());
  for (const positions of lists)
    for (let i = 0; i < positions.length; i += 3) {
      const [x, y] = [positions[i] - center.x, positions[i + 1] - center.y];
      const sector = Math.floor((Math.atan2(y, x) / (2 * Math.PI) + 1) * sectors) % sectors;
      const cell = slabAt(positions[i + 2] / height) * sectors + sector;
      const out = x * x + y * y;
      if (out <= far[cell]) continue;
      far[cell] = out;
      which[cell].fromArray(positions, i);
    }
  return which.filter((_, cell) => far[cell] >= 0);
}

/** The same direction, but counted so that it is less than half a turn away from another one. */
function nearest(angle: number, other: number): number {
  return other + Math.atan2(Math.sin(angle - other), Math.cos(angle - other));
}

const LOOK = new Vector3();
const POSE: Pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
/** Where the camera stands when a new run appears, seen from its middle. */
const FIRST_VIEW = new Vector3(-0.42, -1, 0.66);
/** And for print beds: like somebody who stands in front of the printer. */
const BED_VIEW = new Vector3(0, -1, 1.5);

class Instances {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly offset: InstancedBufferAttribute;
  readonly turn: InstancedBufferAttribute;
  readonly glass: InstancedBufferAttribute;
  readonly ribbon: InstancedBufferAttribute;
  private readonly geometry: InstancedBufferGeometry;

  constructor(shape: BufferGeometry, material: ShaderMaterial, max: number) {
    const g = new InstancedBufferGeometry();
    g.setIndex(shape.getIndex());
    g.setAttribute('position', shape.getAttribute('position'));
    const attribute = (name: string, size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(max * size), size);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    };
    this.offset = attribute('place', 4);
    this.turn = attribute('turn', 4);
    this.glass = attribute('glass', 3);
    this.ribbon = attribute('ribbon', 3);
    g.instanceCount = 0;
    this.geometry = g;
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  set count(n: number) {
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
  }

  commit(n: number, colors: boolean): void {
    this.count = n;
    for (const a of colors ? [this.offset, this.turn, this.glass, this.ribbon] : [this.offset]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = n > 0;
    }
  }
}

function volume(data: Uint8Array, dims: readonly [number, number, number]): Data3DTexture {
  const texture = new Data3DTexture(data as Uint8Array<ArrayBuffer>, dims[0], dims[1], dims[2]);
  texture.format = RedFormat;
  texture.type = UnsignedByteType;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** Reads how long the GPU works on a frame, where the browser allows it. */
class GpuTimer {
  private readonly gl: WebGL2RenderingContext;
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private readonly open: WebGLQuery[] = [];
  private active = false;
  private ms = -1;
  private turn = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  }

  begin(): void {
    // Every eighth frame is enough, and the query itself costs a little.
    if (!this.ext || this.open.length > 3 || this.turn++ % 8 !== 0) return;
    const query = this.gl.createQuery();
    if (!query) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.open.push(query);
    this.active = true;
  }

  end(): void {
    if (!this.active || !this.ext) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.active = false;
  }

  read(): number {
    const query = this.open[0];
    if (!query || !this.ext) return this.ms;
    if (this.gl.getQueryParameter(query, this.gl.QUERY_RESULT_AVAILABLE)) {
      if (!this.gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
        const ms = (this.gl.getQueryParameter(query, this.gl.QUERY_RESULT) as number) / 1e6;
        this.ms = this.ms < 0 ? ms : this.ms * 0.8 + ms * 0.2;
      }
      this.gl.deleteQuery(query);
      this.open.shift();
    }
    return this.ms;
  }
}
