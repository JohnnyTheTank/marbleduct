/** Development helper: renders a run from several sides with headless Chrome, floating spots in red. */
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { buildRun, describe } from '../src/core/geometry.ts';
import { loadKernel } from '../src/core/kernel.ts';
import { type FixedSize, SIZES, trackSpec } from '../src/core/params.ts';
import { planRun } from '../src/core/planner.ts';
import { checkPrint } from '../src/core/printcheck.ts';

const [seed, size, out, ...views] = process.argv.slice(2);
const k = await loadKernel();
const plan = planRun(seed, SIZES[size as FixedSize], trackSpec());
if (!plan) throw new Error('no plan');
const solid = buildRun(k, plan);
const d = describe(solid);
const c = checkPrint(d.mesh);
console.log(
  plan.pieces.map((p) => p.kind).join(' '),
  'bodies',
  d.bodies,
  'floating',
  c.floating.map((p) => [...p.at, p.height].map((x) => +x.toFixed(1))),
);
writeFileSync(
  `${out}.json`,
  JSON.stringify({
    p: [...d.mesh.positions].map((x) => +x.toFixed(3)),
    i: [...d.mesh.indices],
    f: c.floating.map((p) => p.at),
  }),
);
writeFileSync(
  `${out}.html`,
  `<body style="margin:0;background:#cfd8dc"><script type="module">
import * as T from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const m = await (await fetch('/${out}.json')).json();
let g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(m.p),3)); g.setIndex(m.i);
g = toCreasedNormals(g, 0.6);
const r = new T.WebGLRenderer({antialias:true, preserveDrawingBuffer:true}); r.setSize(1100,900); r.shadowMap.enabled=true; document.body.append(r.domElement);
const s = new T.Scene(); s.background = new T.Color('#cfd8dc');
const mesh = new T.Mesh(g, new T.MeshStandardMaterial({color:'#f2b632', roughness:.6, side:T.DoubleSide})); mesh.castShadow = mesh.receiveShadow = true; s.add(mesh);
for (const f of m.f) { const b = new T.Mesh(new T.SphereGeometry(1.6), new T.MeshBasicMaterial({color:'red', depthTest:false, transparent:true, opacity:.8})); b.position.set(...f); b.renderOrder=9; s.add(b); }
s.add(new T.HemisphereLight('#fff','#8a7', 1.6)); const l = new T.DirectionalLight('#fff', 2.4); l.position.set(-150,-220,380); l.castShadow = true; l.shadow.mapSize.set(2048,2048); Object.assign(l.shadow.camera,{left:-200,right:200,top:200,bottom:-200,far:900}); s.add(l);
window.view = (az, el, dist, tx=0, ty=0, tz=60) => { const c = new T.PerspectiveCamera(30, 1100/900, 1, 3000); c.up.set(0,0,1); const a=az*Math.PI/180,e=el*Math.PI/180; c.position.set(tx+dist*Math.cos(e)*Math.sin(a), ty-dist*Math.cos(e)*Math.cos(a), tz+dist*Math.sin(e)); c.lookAt(tx,ty,tz); r.render(s,c); };
window.ready = true;
</script>`,
);
const server = await createServer({ server: { port: 0 }, logLevel: 'error', configFile: false });
await server.listen();
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-angle=metal', '--enable-gpu'],
});
const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
page.on('pageerror', (e) => console.log('page error', e.message));
await page.goto(`${server.resolvedUrls?.local[0]}${out}.html`);
await page.waitForFunction('window.ready', undefined, { timeout: 20000 });
for (const [i, v] of (views.length ? views : ['25,28,520', '205,28,520', '0,75,560']).entries()) {
  await page.evaluate(`view(${v})`);
  await page.screenshot({ path: `${out}-${i}.png` });
}
await browser.close();
await server.close();
