/** Everything that is drawn: the run, the marbles, the ground and the camera. */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Data3DTexture,
  DepthTexture,
  DoubleSide,
  DynamicDrawUsage,
  FrontSide,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type IUniform,
  LessEqualCompare,
  LinearFilter,
  MathUtils,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  UnsignedByteType,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { RenderMesh, SkyVolume } from './bake.ts';
import type { Palette } from './palettes.ts';
import { type PhysicsFrame, type RunSummary, STRIDE } from './protocol.ts';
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

const SUN = new Vector3(-0.5, -0.46, 0.8).normalize();
const SUN_MAP = 2048;
const MAX_MARBLES = 160;
const MAX_DOTS = 700;
const BALL_CELL = 5;
const GROW_SECONDS = 1.7;
const ORBIT_FOV = 26;
const RIDE_FOV = 74;
/** How far the camera follows behind the marble, and the stretch of its trail that is averaged, in mm. */
const RIDE_BEHIND = 31;
const RIDE_BLUR = 10;
/** Height of the camera above the marble's trail: under arches and in the open. */
const RIDE_LOW = 8.5;
const RIDE_HIGH = 20;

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
  onFrame: ((stats: FrameStats) => void) | null = null;
  calm = false;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly sunScene = new Scene();
  private readonly camera = new PerspectiveCamera(ORBIT_FOV, 1, 2, 6000);
  private readonly view = new PerspectiveCamera(ORBIT_FOV, 1, 2, 6000);
  private readonly controls: OrbitControls;
  private readonly sunCamera = new OrthographicCamera(-1, 1, 1, -1, 1, 2);
  private readonly sunTarget: WebGLRenderTarget;
  private readonly shared: Record<string, IUniform>;

  private readonly run: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly sunRun: Mesh<BufferGeometry, ShaderMaterial>;
  /** The flipper of the switch; the only printed part that moves. */
  private readonly flipper: Mesh<BufferGeometry, ShaderMaterial>;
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

  private bounds = { center: new Vector3(0, 0, 60), radius: 150, height: 120 };
  /** Distance from the axis and height of everything the run passes while it turns. */
  private hull: [number, number][] = [
    [120, 0],
    [120, 120],
  ];
  /** Distance of the camera that shows the whole run. */
  private whole = 400;
  /** Shift of the picture, in halves of the window's height. */
  private lift = 0;
  private near = false;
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
  private readonly glass = new Float32Array(9);
  private readonly ribbon = new Float32Array(9);

  private riding = false;
  private rideBlend = 0;
  private rideId = -1;
  private trail: number[] = [];
  private readonly ridePosition = new Vector3();
  private readonly rideTarget = new Vector3();
  private rideFresh = true;
  private rideLift = RIDE_LOW;

  private lastTime = 0;
  private maxPixelRatio = 2;
  private width = 1;
  private height = 1;
  private insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private readonly timer: GpuTimer;
  private slowFrames = 0;
  private calmFrames = 0;
  private readonly recent: number[] = [];
  private touched = 0;
  /** On the way back to the front, where the word on the desk can be read. */
  private homing = false;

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
      runColor: { value: new Color() },
      signColor: { value: new Color() },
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

    this.run = new Mesh(new BufferGeometry(), this.runSolid);
    this.run.visible = false;
    this.run.frustumCulled = false;
    this.sunRun = new Mesh(this.run.geometry, this.depthSolid);
    this.sunRun.frustumCulled = false;
    this.sunScene.add(this.sunRun);
    this.flipper = new Mesh(new BufferGeometry(), this.runSolid);
    this.flipper.visible = false;
    this.flipper.frustumCulled = false;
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
    this.scene.add(this.run, this.flipper, this.marbles.mesh, this.dots.mesh, this.ground);

    this.camera.up.set(0, 0, 1);
    this.view.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.minPolarAngle = 0.08;
    this.controls.autoRotateSpeed = 0.9;
    this.controls.addEventListener('start', () => {
      this.homing = false;
      this.touched = performance.now();
      this.controls.autoRotate = false;
    });
    this.controls.addEventListener('end', () => {
      this.touched = performance.now();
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
    if (!this.run.visible || this.growing === 'down') return;
    this.paintRun();
  }

  private paintRun(): void {
    if (!this.palette) return;
    (this.shared.runColor.value as Color).set(this.palette.run);
    (this.shared.signColor.value as Color).set(this.palette.sign);
  }

  resize(width: number, height: number, insets = this.insets): void {
    this.width = width;
    this.height = height;
    this.insets = insets;
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.stats.pixelRatio = Math.min(this.stats.pixelRatio || 1, this.maxPixelRatio);
    this.applyPixelRatio(this.maxPixelRatio);
    this.frame(false);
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
    this.homing = this.summary !== null && this.touched !== Number.POSITIVE_INFINITY;
    if (this.run.visible) {
      this.growing = 'down';
      this.useGrowing(true);
    }
    this.pending = null;
  }

  showRun(next: Scenery): void {
    this.pending = next;
  }

  private install({ mesh, flipper, sky, run }: Scenery): void {
    this.pending = null;
    this.summary = run;
    this.run.geometry.dispose();
    this.run.geometry = geometryOf(mesh);
    this.sunRun.geometry = this.run.geometry;
    this.flipper.geometry.dispose();
    this.flipper.geometry = flipper ? geometryOf(flipper) : new BufferGeometry();
    this.flipper.visible = flipper !== null;
    const [fork] = run.forks;
    if (fork) {
      this.flipper.position.set(fork.x, fork.y, fork.z);
      this.flipper.rotation.z = fork.h;
    }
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
    this.bounds.center.set((run.min[0] + run.max[0]) / 2, (run.min[1] + run.max[1]) / 2, h / 2);
    this.bounds.radius = Math.hypot(w, d, h) / 2;
    this.bounds.height = h;
    const slabs = Array.from({ length: 9 }, () => 0);
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const slab = Math.max(0, Math.min(8, Math.round((mesh.positions[i + 2] / h) * 8)));
      const x = mesh.positions[i] - this.bounds.center.x;
      const y = mesh.positions[i + 1] - this.bounds.center.y;
      slabs[slab] = Math.max(slabs[slab], Math.hypot(x, y));
    }
    this.hull = slabs.map((r, i) => [r, (h * i) / 8]);
    this.fitSun();
    const reach = this.bounds.radius * 2 + h * 2;
    this.ground.scale.set(1, 1, 1);
    this.ground.geometry.dispose();
    this.ground.geometry = new PlaneGeometry(reach * 2, reach * 2).translate(
      this.bounds.center.x,
      this.bounds.center.y,
      0,
    );
    this.ground.visible = true;
    this.run.visible = true;
    this.grown = 0;
    this.growing = 'up';
    this.useGrowing(true);
    if (this.calm) this.grown = 1;
    this.frame(false);
  }

  private useGrowing(on: boolean): void {
    this.run.material = on ? this.runGrowing : this.runSolid;
    this.flipper.material = this.run.material;
    this.sunRun.material = on ? this.depthGrowing : this.depthSolid;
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
  private distanceFor(direction: Vector3, height: number, width: number): number {
    let lo = 50;
    let hi = 4000;
    for (let i = 0; i < 30; i++) {
      const d = (lo + hi) / 2;
      const { low, high, side } = this.outline(direction, d);
      if (high - low < 2 * height && side < width) hi = d;
      else lo = d;
    }
    return hi;
  }

  /** Puts the whole run into the free part of the window. */
  private frame(first: boolean): void {
    const { top, right, bottom, left } = this.insets;
    const w = Math.max(80, this.width - left - right);
    const h = Math.max(80, this.height - top - bottom);
    const direction = new Vector3().subVectors(this.camera.position, this.controls.target);
    if (first || direction.lengthSq() < 1) direction.copy(FIRST_VIEW);
    direction.normalize();
    this.whole = this.distanceFor(direction, h / this.height, w / this.height);
    const { low, high } = this.outline(direction, this.whole);
    this.lift = (low + high) / 2;
    direction.setLength(this.whole);
    this.controls.target.copy(this.bounds.center);
    this.camera.position.copy(this.bounds.center).add(direction);
    this.controls.minDistance = this.bounds.radius * 0.5;
    this.controls.maxDistance = this.whole * 2;
    for (const c of [this.camera, this.view]) {
      c.aspect = this.width / this.height;
      c.updateProjectionMatrix();
    }
  }

  /** Extent of the turning run in the picture, in halves of the window's height. */
  private outline(direction: Vector3, distance: number) {
    const half = Math.tan((ORBIT_FOV * Math.PI) / 360);
    const sin = direction.z;
    const cos = Math.hypot(direction.x, direction.y);
    let low = Number.POSITIVE_INFINITY;
    let high = Number.NEGATIVE_INFINITY;
    let side = 0;
    for (const [r, z] of this.hull) {
      const up = z - this.bounds.center.z;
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
    return { low, high, side };
  }

  private offsetView(blend: number): void {
    const { top, right, bottom, left } = this.insets;
    const k = 1 - blend;
    const dx = ((right - left) / 2) * k;
    const dy = ((bottom - top) / 2 - (this.lift * this.height) / 2) * k;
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
  }

  ride(): void {
    this.riding = true;
    this.rideId = -1;
    this.trail = [];
    this.rideFresh = true;
  }

  endRide(): void {
    if (!this.riding) return;
    this.riding = false;
    this.onRideEnd?.();
  }

  get isRiding(): boolean {
    return this.riding;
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
    this.updatePath(dt);
    this.updateMarbles(performance.timeOrigin + time);
    this.updateCamera(dt);

    this.timer.begin();
    if (this.sunDirty && this.run.visible) {
      this.sunDirty = false;
      this.renderer.setRenderTarget(this.sunTarget);
      this.renderer.clear();
      this.renderer.render(this.sunScene, this.sunCamera);
      this.renderer.setRenderTarget(null);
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

  private updateGrowth(dt: number): void {
    if (this.pending && (!this.run.visible || this.growing !== 'down')) this.install(this.pending);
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
        this.run.visible = false;
        this.flipper.visible = false;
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
    const color = new Color(this.palette.run);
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

  private updateMarbles(now: number): void {
    const frames = this.frames;
    while (frames.length > 2 && frames[1].at <= now) frames.shift();
    if (frames.length === 0) {
      if (this.ballDirty) this.splat(0);
      return;
    }
    const a = frames[0];
    const b = frames[1] ?? a;
    const span = b.at - a.at;
    const k = span > 0 ? Math.min(1.5, Math.max(0, (now - a.at) / span)) : 0;
    if (a.turns.length) {
      const d = b.turns[0] - a.turns[0];
      this.flipper.rotation.z = a.turns[0] + Math.atan2(Math.sin(d), Math.cos(d)) * k;
    }
    const { offset, turn, glass, ribbon } = this.marbles;
    const A = a.data;
    const B = b.data;
    let i = 0;
    let count = 0;
    let next = -1;
    let nextId = -1;
    let rider = -1;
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
        const eye = this.ridePosition;
        const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
        shown *= Math.min(1, Math.max(0.001, (d - 14) / 18));
      }
      offset.setXYZW(count, x, y, z, shown);
      turn.setXYZW(count, qx / len, qy / len, qz / len, qw / len);
      const c = (id % 3) * 3;
      glass.setXYZ(count, this.glass[c], this.glass[c + 1], this.glass[c + 2]);
      ribbon.setXYZ(count, this.ribbon[c], this.ribbon[c + 1], this.ribbon[c + 2]);
      if (id === this.rideId) rider = count;
      // The oldest marble that is still in the hopper goes next.
      if (this.summary && z > this.summary.start.z - 6 && r > 5) next = count;
      if (this.riding && next === count) nextId = id;
      count++;
    }
    if (this.riding && this.rideId < 0 && next >= 0) {
      this.rideId = nextId;
      rider = next;
    }
    this.marbles.commit(count, true);
    this.stats.marbles = count;
    this.splat(count);
    this.followRider(rider);
  }

  /** The camera flies where the marble has been, so it can never end up inside a wall. */
  private followRider(rider: number): void {
    if (!this.riding || this.rideId < 0) return;
    if (rider < 0) {
      this.rideId = -1;
      this.endRide();
      return;
    }
    const { offset } = this.marbles;
    const x = offset.getX(rider);
    const y = offset.getY(rider);
    const z = offset.getZ(rider);
    const t = this.trail;
    const n = t.length;
    if (n === 0 || Math.hypot(x - t[n - 3], y - t[n - 2], z - t[n - 1]) > 0.6) t.push(x, y, z);
    if (t.length > 900) t.splice(0, 300);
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
    if (this.calm) this.controls.autoRotate = false;
    else if (!this.controls.autoRotate && performance.now() - this.touched > 6000)
      this.controls.autoRotate = this.touched !== Number.POSITIVE_INFINITY;
    this.controls.enabled = !this.riding;
    if (this.homing) this.turnHome(dt);
    this.controls.update(dt);

    const tracking = this.riding && this.trail.length >= 6;
    const goal = tracking ? 1 : 0;
    const speed = this.calm ? 100 : 1.6;
    this.rideBlend += Math.max(-dt * speed, Math.min(dt * speed, goal - this.rideBlend));
    if (tracking) this.rideAlong(dt);
    const k = this.rideBlend * this.rideBlend * (3 - 2 * this.rideBlend);
    this.view.position.copy(this.camera.position).lerp(this.ridePosition, k);
    const look = LOOK.copy(this.controls.target).lerp(this.rideTarget, k);
    this.view.fov = ORBIT_FOV + (RIDE_FOV - ORBIT_FOV) * k;
    this.view.near = k > 0.5 ? 1.5 : 10;
    this.view.lookAt(look);
    this.offsetView(k);
  }

  /** A new run is seen from the front, wherever the camera was before. */
  private turnHome(dt: number): void {
    const view = LOOK.subVectors(this.camera.position, this.controls.target);
    const d = view.length();
    const low = Math.asin(view.z / d);
    const turn = Math.atan2(view.y, view.x);
    const home = Math.atan2(FIRST_VIEW.y, FIRST_VIEW.x);
    const around = Math.atan2(Math.sin(home - turn), Math.cos(home - turn));
    const up = Math.asin(FIRST_VIEW.z / FIRST_VIEW.length()) - low;
    const k = this.calm ? 1 : 1 - Math.exp(-dt * 3.4);
    const [a, e] = [turn + around * k, low + up * k];
    view.set(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)).multiplyScalar(d);
    this.camera.position.copy(this.controls.target).add(view);
    // Let people read the word before the run begins to turn again.
    this.controls.autoRotate = false;
    this.touched = performance.now();
    if (Math.abs(around) + Math.abs(up) < 0.01) this.homing = false;
  }

  /**
   * Sits a little behind the marble, exactly where it has been. In the open the camera rises to look
   * over the walls, and it comes down in time before the track dives under an arch.
   */
  private rideAlong(dt: number): void {
    const t = this.trail;
    const n = t.length;
    let x = 0;
    let y = 0;
    let z = 0;
    let weight = 0;
    let gone = 0;
    let roof = 1;
    for (let i = n - 3; i >= 0 && gone < RIDE_BEHIND + RIDE_BLUR; i -= 3) {
      if (i < n - 3) gone += Math.hypot(t[i] - t[i + 3], t[i + 1] - t[i + 4], t[i + 2] - t[i + 5]);
      roof = Math.min(roof, this.skyAt(t[i], t[i + 1], t[i + 2] + 15));
      const w = Math.max(1e-6, 1 - Math.abs(gone - RIDE_BEHIND) / RIDE_BLUR);
      x += t[i] * w;
      y += t[i + 1] * w;
      z += t[i + 2] * w;
      weight += w;
    }
    const lift = RIDE_LOW + (RIDE_HIGH - RIDE_LOW) * MathUtils.smoothstep(roof, 0.3, 0.6);
    // Ducking has to be quicker than getting up again.
    const rate = lift < this.rideLift ? 14 : 3;
    this.rideLift = this.rideFresh
      ? lift
      : this.rideLift + (lift - this.rideLift) * (1 - Math.exp(-dt * rate));
    this.ridePosition.set(x / weight, y / weight, z / weight + this.rideLift);
    const ease = this.rideFresh ? 1 : 1 - Math.exp(-dt * 24);
    LOOK.set(t[n - 3], t[n - 2], t[n - 1]);
    this.rideTarget.lerp(LOOK, ease);
    this.rideFresh = false;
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

  /** Keeps the frame rate: fewer pixels as soon as the GPU or the display cannot keep up. */
  private adapt(delta: number): void {
    const r = this.recent;
    r.push(delta);
    if (r.length < 90) return;
    const sorted = [...r].sort((a, b) => a - b);
    r.length = 0;
    this.stats.interval = Math.max(1000 / 144, sorted[Math.floor(sorted.length * 0.2)]);
    const missed = sorted.filter((d) => d > this.stats.interval * 1.5).length;
    const gpu = this.stats.gpu;
    const budget = Math.min(this.stats.interval, 1000 / 60) * 0.62;
    if (gpu > budget || (gpu < 0 && missed > 12)) this.slowFrames++;
    else this.slowFrames = 0;
    if (gpu >= 0 && gpu < budget * 0.45) this.calmFrames++;
    else this.calmFrames = 0;
    const ratio = this.stats.pixelRatio;
    if (this.slowFrames >= 2 && ratio > 0.8) {
      this.applyPixelRatio(Math.max(0.8, ratio * 0.84));
      this.slowFrames = 0;
    } else if (this.calmFrames >= 4 && ratio < this.maxPixelRatio) {
      this.applyPixelRatio(Math.min(this.maxPixelRatio, ratio * 1.12));
      this.calmFrames = 0;
    }
  }

  /** A small picture for the file. */
  async snapshot(size = 512): Promise<Uint8Array> {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = this.palette?.ground ?? '#ffffff';
    context.fillRect(0, 0, size, size);
    context.drawImage(this.still(size * 2, size * 2, 0.88), 0, 0, size, size);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array();
  }

  /** The whole run from the front, without a background, filling a share of a picture. */
  still(width: number, height: number, share: number): HTMLCanvasElement {
    const direction = FIRST_VIEW.clone().normalize();
    const distance = this.distanceFor(direction, share, (share * width) / height);
    const { low, high } = this.outline(direction, distance);
    const camera = this.camera.clone();
    camera.position.copy(this.bounds.center).addScaledVector(direction, distance);
    camera.lookAt(this.bounds.center);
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

/** What the generator hands over to be shown. */
export interface Scenery {
  mesh: RenderMesh;
  flipper: RenderMesh | null;
  sky: SkyVolume;
  run: RunSummary;
}

function geometryOf(mesh: RenderMesh): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('facing', new BufferAttribute(mesh.normals, 4, true));
  return geometry;
}

const LOOK = new Vector3();
/** Where the camera stands when a new run appears, seen from its middle. */
const FIRST_VIEW = new Vector3(-0.42, -1, 0.66);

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
