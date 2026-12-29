/**
 * One shader for the printed plastic, one for glass marbles, one for the shadow on the ground.
 * All light is either baked (sky), rendered once per run (sun) or a tiny volume that the marbles
 * write into, so a frame costs the same with one marble or with a hundred.
 */

import { FLIPPER, MAX_COLOURS, SLOTS } from '../core/paint.ts';

const LIGHT = /* glsl */ `
uniform sampler3D sky;
uniform vec3 skyMin;
uniform vec3 skySize;
uniform sampler3D balls;
uniform vec3 ballsMin;
uniform vec3 ballsSize;
uniform sampler2DShadow sunMap;
uniform mat4 sunMatrix;
uniform vec3 sunDir;
uniform float sunTexel;
uniform vec3 groundColor;

float skyAt(vec3 p) {
  vec3 q = (p - skyMin) / skySize;
  vec2 e = min(q.xy, 1.0 - q.xy);
  float inside = smoothstep(0.0, 0.12, min(e.x, e.y)) * smoothstep(1.0, 0.97, q.z);
  return mix(1.0, texture(sky, q).r, inside);
}

float ballsAt(vec3 p) {
  vec3 q = (p - ballsMin) / ballsSize;
  vec3 e = min(q, 1.0 - q);
  return texture(balls, q).r * step(0.0, min(e.x, min(e.y, e.z)));
}

float sunAt(vec3 p) {
  vec3 q = (sunMatrix * vec4(p, 1.0)).xyz;
  if (q.z >= 1.0 || any(lessThan(q.xy, vec2(0.0))) || any(greaterThan(q.xy, vec2(1.0)))) return 1.0;
  float a = 0.0;
  a += texture(sunMap, vec3(q.xy + vec2(-0.6, -0.9) * sunTexel, q.z));
  a += texture(sunMap, vec3(q.xy + vec2(0.9, -0.6) * sunTexel, q.z));
  a += texture(sunMap, vec3(q.xy + vec2(0.6, 0.9) * sunTexel, q.z));
  a += texture(sunMap, vec3(q.xy + vec2(-0.9, 0.6) * sunTexel, q.z));
  return a * 0.25;
}
`;

export const runVertex = /* glsl */ `
uniform vec3 tints[${SLOTS}];
in vec4 facing;
out vec3 vWorld;
out vec3 vNormal;
/** The same in the run when it is put together: that is where the light was baked. */
out vec3 vHome;
out vec3 vHomeNormal;
/** One bit for every slot that stands out, in two halves, 0 for none. */
uniform ivec2 lit;
flat out vec3 vTint;
/** 2 stands out, 0 steps back, 1 is as always. */
flat out float vLit;
/** Whether stripes go through it. */
flat out float vStriped;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vNormal = mat3(modelMatrix) * facing.xyz;
  vHome = position;
  vHomeNormal = facing.xyz;
  // Normalized bytes: 127 is 1.
  int slot = int(facing.w * 127.0 + 0.5);
  vTint = tints[slot];
  int bits = slot < 32 ? lit.x : lit.y;
  vLit = lit == ivec2(0) ? 1.0 : ((bits >> (slot & 31)) & 1) == 1 ? 2.0 : 0.0;
  // The flipper is printed lying down and never gets higher than the first stripe.
  vStriped = slot == ${FLIPPER} ? 0.0 : 1.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

export const runFragment = /* glsl */ `
${LIGHT}
uniform float layerHeight;
/** 0 for a run that stands there in one piece, 1 for parts that lie around. */
uniform float apart;
/** Colours that change with the height: how many changes, where, and to what. */
uniform int stripes;
uniform float stripeFrom[${MAX_COLOURS}];
uniform vec3 stripeTint[${MAX_COLOURS}];
#ifdef GROW
uniform float growTo;
#endif
in vec3 vWorld;
in vec3 vNormal;
in vec3 vHome;
in vec3 vHomeNormal;
flat in vec3 vTint;
flat in float vLit;
flat in float vStriped;
out vec4 outColor;

void main() {
  #ifdef GROW
  if (vWorld.z > growTo) discard;
  #endif
  vec3 tint = vTint;
  if (stripes > 0 && vStriped > 0.5) {
    float soft = fwidth(vHome.z) * 0.5 + 0.001;
    for (int i = 0; i < stripes; i++)
      tint = mix(tint, stripeTint[i], smoothstep(-soft, soft, vHome.z - stripeFrom[i]));
  }
  vec3 baseColor = mix(mix(tint, groundColor, 0.62), tint, min(vLit, 1.0));
  vec3 toEye = normalize(cameraPosition - vWorld);
  vec3 n = normalize(vNormal);

  // Printed layers: rounded ridges on walls, contour steps on shallow slopes. Faded out where they
  // get finer than the pixels, so nothing flickers in the distance.
  float phase = vHome.z / layerHeight;
  float fine = 1.0 - smoothstep(0.22, 0.55, fwidth(phase));
  float ridge = fract(phase) - 0.5;
  float steep = sqrt(max(0.0, 1.0 - n.z * n.z));
  vec3 bumped = normalize(n + vec3(0.0, 0.0, 1.0) * ridge * 0.75 * steep * fine);
  float groove = 1.0 - fine * steep * 0.22 * smoothstep(0.3, 0.5, abs(ridge));

  // Away from its place, a part keeps the shade of its own corners and loses that of the others.
  float open = mix(skyAt(vHome + normalize(vHomeNormal) * 2.2), 1.0, apart * 0.6);
  open = open * open * (1.6 - 0.6 * open);
  float ball = 1.0 - 0.85 * ballsAt(vWorld + n * 1.5);
  float facing = dot(bumped, sunDir);
  float sun = facing > 0.0 ? sunAt(vWorld + n * 0.5) : 0.0;
  sun *= smoothstep(0.0, 0.35, facing) * ball;

  // The page colour bounces back from the ground, the sky stays neutral.
  vec3 skyLight = mix(groundColor * 0.62 + 0.12, vec3(0.80, 0.83, 0.90), bumped.z * 0.5 + 0.5);
  vec3 light = skyLight * (0.12 + 0.58 * open) * mix(1.0, ball, 0.7);
  light += vec3(0.76, 0.72, 0.66) * sun * (0.5 + 0.5 * facing);
  vec3 color = baseColor * light * groove;
  // Light that gets through thin plastic keeps the shadows saturated.
  color += baseColor * baseColor * 0.10 * (1.0 - open);

  vec3 h = normalize(sunDir + toEye);
  float gloss = pow(max(dot(bumped, h), 0.0), 38.0) * sun;
  float rim = pow(1.0 - max(dot(bumped, toEye), 0.0), 4.0) * open;
  color += vec3(0.22) * gloss + skyLight * rim * 0.10;

  #ifdef GROW
  if (!gl_FrontFacing) color = baseColor * 0.9;
  float edge = 1.0 - smoothstep(0.0, 3.0, growTo - vWorld.z);
  color = mix(color, mix(baseColor, vec3(1.0), 0.75), edge);
  #endif
  outColor = vec4(color, 1.0);
  #include <colorspace_out>
}
`;

export const marbleVertex = /* glsl */ `
in vec4 place;
in vec4 turn;
in vec3 glass;
in vec3 ribbon;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
flat out vec3 vCenter;
flat out float vRadius;
flat out vec3 vGlass;
flat out vec3 vRibbon;

vec3 rotate(vec3 v, vec4 q) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
  vLocal = position;
  vNormal = rotate(position, turn);
  vCenter = place.xyz;
  vRadius = place.w;
  vGlass = glass;
  vRibbon = ribbon;
  vWorld = place.xyz + vNormal * place.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

export const marbleFragment = /* glsl */ `
${LIGHT}
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
flat in vec3 vCenter;
flat in float vRadius;
flat in vec3 vGlass;
flat in vec3 vRibbon;
out vec4 outColor;

void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(cameraPosition - vWorld);
  vec3 p = normalize(vLocal);

  // A twisted ribbon in the glass; it makes the rolling visible.
  float a = atan(p.y, p.x) * 3.0 + p.z * 5.0;
  float w = fwidth(p.z) * 5.0 + 0.04;
  float band = smoothstep(0.25 - w, 0.25 + w, sin(a)) * (1.0 - smoothstep(0.82, 0.95, abs(p.z)));
  vec3 base = mix(vGlass, vRibbon, band);

  float open = skyAt(vCenter + n * (vRadius + 1.5));
  float facing = dot(n, sunDir);
  float sun = sunAt(vCenter + sunDir * (vRadius + 1.0)) * smoothstep(-0.15, 0.6, facing);
  vec3 skyLight = mix(groundColor * 0.7 + 0.1, vec3(0.92, 0.95, 1.0), n.z * 0.5 + 0.5);
  vec3 color = base * (skyLight * (0.25 + 0.6 * open) + vec3(0.7, 0.67, 0.6) * sun);
  // Light collects on the far side of a glass ball.
  float through = pow(max(dot(-sunDir, n), 0.0), 2.0) * 0.35;
  color += base * through;

  vec3 r = reflect(-toEye, n);
  float fresnel = 0.05 + 0.95 * pow(1.0 - max(dot(n, toEye), 0.0), 5.0);
  vec3 mirrored = mix(groundColor * 0.5, vec3(1.0), smoothstep(-0.2, 0.7, r.z));
  color = mix(color, mirrored, fresnel * (0.35 + 0.65 * open) * 0.8);
  // One soft lamp, seen in every marble.
  float lamp = smoothstep(0.955, 0.985, dot(r, sunDir)) + 0.25 * smoothstep(0.72, 0.98, dot(r, sunDir));
  color += vec3(0.85) * lamp * (0.25 + 0.75 * open);
  outColor = vec4(color, 1.0);
  #include <colorspace_out>
}
`;

export const groundVertex = /* glsl */ `
out vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

export const groundFragment = /* glsl */ `
${LIGHT}
uniform float strength;
uniform float apart;
in vec3 vWorld;
out vec4 outColor;

void main() {
  vec3 p = vWorld + vec3(0.0, 0.0, 1.5);
  float open = mix(skyAt(p), 1.0, apart);
  float sun = sunAt(p) * (1.0 - 0.85 * ballsAt(p));
  float light = 0.45 * (0.25 + 0.75 * open) + 0.55 * sun;
  float dark = clamp(1.0 - light, 0.0, 1.0) * 0.62 * strength;
  outColor = vec4(groundColor * 0.10, dark);
  #include <colorspace_out>
}
`;

export const depthFragment = /* glsl */ `
#ifdef GROW
uniform float growTo;
#endif
in vec3 vWorld;
out vec4 outColor;
void main() {
  #ifdef GROW
  if (vWorld.z > growTo) discard;
  #endif
  outColor = vec4(1.0);
}
`;

/** three's own chunk writes to gl_FragColor; these shaders have a named output. */
const COLORSPACE = 'outColor = linearToOutputTexel(outColor);';

export const withColorSpace = (shader: string): string =>
  shader.replace('#include <colorspace_out>', COLORSPACE);
