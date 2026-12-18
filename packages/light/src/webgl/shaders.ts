// The layer's shaders (GLSL ES 3.00, WebGL2). Positions are in tiles: a tile (x, y) covers [x, x + 1) × [y, y + 1)
// and its centre is (x + 0.5, y + 0.5). `uView` is the tile at the canvas's top-left corner (x, y) and pixels a
// tile (z). Light is summed in linear colour and turned to the screen's only at the end.

export const VERTEX = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

/** What every pass that looks at the world shares: where a fragment is, the rock, the relief, water, and the air. */
const WORLD = `
uniform vec3 uView;
uniform float uCanvasH;
uniform vec2 uGrid;
uniform float uTime;
uniform sampler2D uRock;     // signed distance to the rock, in tiles
uniform float uRockStep;     // one sample of it, in tiles
uniform sampler2D uRelief;   // slope xy, standing height (or water's depth), gloss
uniform int uHasRelief;
uniform sampler2D uAir;      // what the air scatters (premultiplied), and how thick
uniform int uHasAir;
uniform vec4 uPicture;       // the scene's corner (x, y) and size (z, w), in tiles
uniform sampler2D uHigh;     // what hangs overhead, over the picture's area (premultiplied), and how solid
uniform int uHasHigh;
uniform float uHighZ;        // how high it hangs, in tiles

vec2 worldAt(vec2 frag) {
  return uView.xy + vec2(frag.x, uCanvasH - frag.y) / uView.z;
}
float rockAt(vec2 p) { return texture(uRock, p / uGrid).r; }
vec2 wayOut(vec2 p) {
  float e = uRockStep;
  vec2 g = vec2(rockAt(p + vec2(e, 0.0)) - rockAt(p - vec2(e, 0.0)), rockAt(p + vec2(0.0, e)) - rockAt(p - vec2(0.0, e)));
  float n = length(g);
  return n < 1e-5 ? vec2(0.0) : g / n;
}
const float TALL = 1.5;
vec4 reliefAt(vec2 p) {
  return uHasRelief == 1 ? texture(uRelief, p / uGrid) : vec4(0.5, 0.5, 0.0, 0.0);
}
vec3 facing(vec4 r) {
  vec2 s = (r.xy * 255.0 - 127.5) / 127.0;
  return vec3(s, sqrt(max(0.02, 1.0 - dot(s, s))));
}
float waterOf(vec4 r) { return smoothstep(0.86, 0.96, r.a); }

float hash(vec2 s) {
  uvec2 q = uvec2(ivec2(floor(s))) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15;
  return float((n * 2246822519u) >> 8) / 16777216.0;
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** The slope of still water's faint ripples. */
vec2 ripple(vec2 p) {
  float t = uTime * 0.001;
  vec2 q = p + 0.22 * vec2(noise(p * 1.7 + t * 0.21), noise(p * 1.7 + 9.0 - t * 0.17));
  vec2 s = vec2(0.0);
  s += vec2(0.80, 0.60) * cos(dot(q, vec2(0.80, 0.60)) * 8.0 + t * 1.3);
  s += vec2(-0.55, 0.83) * cos(dot(q, vec2(-0.55, 0.83)) * 11.0 - t * 1.6);
  s += vec2(0.17, -0.98) * cos(dot(q, vec2(0.17, -0.98)) * 17.0 + t * 2.1) * 0.7;
  return s * 0.5;
}
// Rings on the water round a body standing in it: one as it steps in, then a faint one now and then while it stands.
const float RING_SPEED = 0.5;  // tiles a second
const float RING_REACH = 1.05; // tiles: gone by here
const float RING_EVERY = 1.3;  // seconds between the faint ones
const float RING_WIDE = 0.06;  // tiles
uniform vec3 uWakes[8];        // where each body stands (x, y), and milliseconds since it stepped in
uniform int uWakeCount;
/** One ring's slope at distance d from where it started: a crest spreading out and flattening as it goes. */
float ringSlope(float d, float age, float tilt) {
  float r = age * RING_SPEED;
  if (age < 0.0 || r >= RING_REACH) return 0.0;
  float u = (d - r) / RING_WIDE;
  return abs(u) > 4.0 ? 0.0 : -tilt * sqrt(1.0 - r / RING_REACH) * u * exp(0.5 - 0.5 * u * u);
}
/** The slope the wakes give the water at p. */
vec2 wake(vec2 p) {
  vec2 s = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    if (i >= uWakeCount) break;
    vec2 v = p - uWakes[i].xy;
    float d = length(v);
    if (d >= RING_REACH || d < 1e-3) continue;
    float t = uWakes[i].z * 0.001;
    float g = ringSlope(d, t, 1.3);
    float last = floor(t / RING_EVERY);
    for (int k = 0; k < 2; k++) {
      float n = last - float(k);
      if (n >= 1.0) g += ringSlope(d, t - n * RING_EVERY, 0.55);
    }
    s += v / d * g;
  }
  return s;
}
/** Light gathered into bright threads by rippled water: 0 to about 1.6, about 0.4 on the whole. */
float caustic(vec2 p) {
  float t = uTime * 0.00045;
  vec2 q = p * 2.1;
  q += 0.55 * vec2(noise(q * 0.9 + t * 1.9), noise(q * 0.9 + 17.0 - t * 1.6));
  float a = abs(noise(q + vec2(t, -t) * 1.3) - 0.5);
  float b = abs(noise(q * 1.7 + 31.0 - vec2(t, t) * 1.7) - 0.5);
  return pow(1.0 - min(1.0, a * 5.0), 3.0) + 0.6 * pow(1.0 - min(1.0, b * 5.0), 3.0);
}
/** The air at p: what it scatters and how thick it is, torn into wisps that drift. */
vec4 airAt(vec2 p) {
  if (uHasAir == 0) return vec4(0.0);
  vec4 a = texture(uAir, (p - uPicture.xy) / uPicture.zw);
  if (a.a < 0.004) return vec4(0.0);
  float t = uTime * 0.00012;
  vec2 w = vec2(noise(p * 0.7 + t * 2.0), noise(p * 0.7 + 23.0 - t * 1.7)) * 1.6;
  float n = noise(p * 1.1 + w + vec2(t * 3.0, t)) * 0.6 + noise(p * 2.9 + w * 1.4 - vec2(t, t * 3.0)) * 0.28 + noise(p * 7.0 + w) * 0.12;
  // Thick air has no holes in it; thin air is all wisps.
  return a * mix(smoothstep(0.2, 0.8, n) * 1.5, 1.0, a.a * a.a);
}
/** How much of a flame of this size at 'to' shows from 'from', past the rock: 0 to 1, soft at the edges. */
float past(vec2 from, vec2 to, float size) {
  vec2 v = to - from;
  float dist = length(v);
  if (dist < 1e-3) return 1.0;
  vec2 dir = v / dist;
  float w = size / dist;
  float res = 1.0;
  float t = 0.03;
  for (int i = 0; i < 56; i++) {
    if (t >= dist) break;
    float h = rockAt(from + dir * t);
    res = min(res, h / (w * t));
    if (res < -1.0) return 0.0;
    t += clamp(h * 0.9, 0.035, 0.8);
  }
  res = clamp(res, -1.0, 1.0);
  return 0.25 * (1.0 + res) * (1.0 + res) * (2.0 - res);
}
/** A point in the rock is lit by the face nearest it: that face's point, just clear of it, and how deep p lies. */
vec3 onFace(vec2 p) {
  float s = rockAt(p);
  if (s >= 0.03) return vec3(p, 0.0);
  return vec3(p + wayOut(p) * (0.03 - s), max(-s, 0.0));
}
/** The sim's falloff made to look like a flame's: it reaches nothing where the sim's does, hot near the flame. */
float fallAt(float d, float radius) {
  // To nothing half a tile inside the sim's radius: the sim counts tiles by their centres, so its lit tiles reach no
  // further than that, and the mask's edge never cuts off light still showing.
  float rd = max(radius - 0.5, 0.5);
  float f = max(0.0, 1.0 - (d * d) / (rd * rd));
  return f * f * (0.55 + 1.1 / (1.0 + d * d * 0.4));
}
`;

/**
 * One light. Into the first target, the light on the ground: its fall, the rock's soft shadow, what stands on the
 * floor and the bodies shading it, and the ground's own slope. Into the second, what doesn't take the ground's
 * colour: shine, the flame mirrored in water, dust and cloud in its light, and the glow round the flame itself. Into
 * the third, the light on what hangs overhead.
 */
export const LIGHT = `#version 300 es
precision highp float;
uniform vec3 uLight;      // x, y, height
uniform float uSize;
uniform float uRadius;
uniform vec3 uColor;
uniform float uPower;     // the light's strength (uColor is its colour alone)
uniform vec4 uBeam;       // dx, dy, tan² of the half angle, on (1) or off (0)
uniform float uBeamEdge;  // where, out toward its rim (0 to 1 of tan²), a beam starts to fade
uniform vec4 uBodies[16]; // x, y, radius in tiles, how much of the light it stops
uniform int uBodyCount;
uniform float uDust;
uniform float uHalo;       // the glow round this flame
uniform float uScale;     // 1 for a float target; less to fit an 8-bit one
layout(location = 0) out vec4 outLit;
layout(location = 1) out vec4 outOver;
layout(location = 2) out vec4 outHigh;
${WORLD}
/**
 * The light on what hangs overhead at p, seen from above: from a flame below it only its lower edges catch the light,
 * those that turn to the flame, so it shows as a dark shape rimmed with light; from a light above it, its top too.
 */
float highLight(vec2 p, vec2 v) {
  vec2 uv = (p - uPicture.xy) / uPicture.zw;
  if (texture(uHigh, uv).a < 0.004) return 0.0;
  vec2 px = 1.0 / vec2(textureSize(uHigh, 0));
  // Its shape is wherever it is there at all; how solid it is is the composite's.
  float l = step(texture(uHigh, uv - vec2(px.x, 0.0)).a, 0.004);
  float r = step(texture(uHigh, uv + vec2(px.x, 0.0)).a, 0.004);
  float u = step(texture(uHigh, uv - vec2(0.0, px.y)).a, 0.004);
  float d = step(texture(uHigh, uv + vec2(0.0, px.y)).a, 0.004);
  vec2 away = vec2(r - l, d - u);
  float rim = max(max(l, r), max(u, d));
  // A lower edge faces out and down; a speck all by itself, straight down.
  vec3 n = length(away) > 0.5 ? normalize(vec3(normalize(away) * 0.8, -0.6)) : vec3(0.0, 0.0, -1.0);
  vec3 L = normalize(vec3(v, uLight.z - uHighZ));
  return rim * max(dot(n, L), 0.0) + max(L.z, 0.0);
}
/** Motes: one to a cell, drifting, each catching the light by turns as it tumbles. */
float motes(vec2 p) {
  float sum = 0.0;
  float t = uTime * 0.001;
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float per = 1.5 + fk * 0.9;
    vec2 q = p * per + vec2(t * (0.05 + 0.03 * fk), -t * 0.035) + fk * 37.0;
    vec2 c = floor(q);
    float r = hash(c + 3.0);
    if (r > uDust) continue;
    float s = hash(c + 91.0);
    vec2 at = 0.5 + 0.32 * vec2(sin(t * (0.23 + s) + s * 40.0), cos(t * (0.19 + 0.7 * s) + s * 71.0));
    float d = length(q - c - at) / per;
    float px = max(0.022, 0.6 / uView.z);
    sum += (1.0 - smoothstep(px * 0.5, px * 1.5, d)) * (0.2 + 0.8 * pow(0.5 + 0.5 * sin(t * (0.9 + 2.0 * s) + s * 90.0), 3.0));
  }
  return sum;
}
void main() {
  vec2 p = worldAt(gl_FragCoord.xy);
  vec2 v = uLight.xy - p;
  float dist = length(v);
  if (dist >= uRadius) discard;
  float edge = 1.0;
  if (uBeam.w > 0.5 && dist > 0.0) {
    float dt = -dot(v, uBeam.xy);
    float cr = v.x * uBeam.y - v.y * uBeam.x;
    if (dt <= 0.0 || cr * cr > dt * dt * uBeam.z) discard;
    // A lens's beam is soft at its rim; a shutter's slit is cut hard.
    edge = 1.0 - smoothstep(uBeamEdge, 1.0, (cr * cr) / (dt * dt * uBeam.z));
  }
  vec3 f = onFace(p);
  float open = past(f.xy, uLight.xy, uSize);
  float fall = fallAt(dist, uRadius) * edge * open;
  if (fall <= 0.0002) discard;

  vec4 r = reliefAt(p);
  // A body stands over the ground it is drawn on, and is round.
  vec2 bulge = vec2(0.0);
  float onBody = 0.0;
  for (int b = 0; b < 16; b++) {
    if (b >= uBodyCount) break;
    vec2 off = (p - uBodies[b].xy) / (uBodies[b].z * 1.3);
    float k = 1.0 - smoothstep(0.7, 1.0, length(off));
    if (k > onBody) {
      onBody = k;
      bulge = off;
    }
  }
  r = mix(r, vec4(0.5, 0.5, 0.45, 0.1), onBody);
  float water = waterOf(r);
  float z0 = water > 0.0 || f.z > 0.0 ? 0.0 : min(r.b * TALL, uLight.z * 0.9);
  // What stands on the floor between here and the flame, and the cloud on the way.
  float low = 1.0;
  float through = 0.0;
  if (uHasRelief == 1 || uHasAir == 1) {
    float stepLen = min(dist, 3.6) / 20.0;
    float jitter = hash(p * 16.0 + 7.0);
    for (int i = 0; i < 20; i++) {
      float t = (float(i) + jitter) * stepLen;
      vec2 q = f.xy + v / max(dist, 1e-3) * t;
      if (uHasRelief == 1) {
        vec4 o = texture(uRelief, q / uGrid);
        float ray = z0 + 0.02 + (uLight.z - z0) * t / dist;
        float over = (o.b * TALL - ray) * step(o.a, 0.86);
        low = min(low, 1.0 - smoothstep(0.0, 0.05 + 0.1 * t, over));
      }
      if (uHasAir == 1) through += texture(uAir, (q - uPicture.xy) / uPicture.zw).a * stepLen;
    }
  }
  low = mix(1.0, low, 0.85);
  float bodies = 1.0;
  for (int b = 0; b < 16; b++) {
    if (b >= uBodyCount) break;
    vec4 body = uBodies[b];
    float toBody = length(body.xy - uLight.xy);
    if (toBody < body.z * 0.8 || dist < toBody) continue;
    float h = clamp(dot(body.xy - p, v) / max(dist * dist, 1e-5), 0.0, 1.0);
    float e = length(body.xy - (p + v * h));
    // Wider and fainter the further it falls, and no longer than the flame's height lets it be.
    float behind = dist * h;
    float longest = 0.7 * toBody / max(uLight.z - 0.7, 0.05);
    float soft = 0.25 + 0.35 * h;
    bodies *= 1.0 - body.w * (1.0 - smoothstep(body.z * (1.0 - soft), body.z * (1.0 + soft), e)) * (1.0 - smoothstep(longest * 0.5, longest, behind)) * smoothstep(0.02, 0.06, h);
  }
  float clear = exp(-through * 0.5);
  // Further out, the light that is left is redder.
  vec3 color = pow(uColor, vec3(1.0 + 0.55 * dist / uRadius)) * uPower * clear;
  vec3 N = normalize(facing(r) + vec3(bulge * 1.1 * onBody, 0.0));
  // No lower than a third of the way off level, or the far ground would be all slopes.
  vec3 L = normalize(vec3(v, max(uLight.z - z0, 0.36 * dist)));
  float slope = clamp(dot(N, L) / L.z, 0.0, 2.6);
  // The rock's face: lit as it turns to the flame, less and less back into the rock.
  float inRock = smoothstep(0.04, -0.04, rockAt(p));
  if (inRock > 0.0) {
    float face = max(dot(N, normalize(vec3(v, uLight.z * 0.8))), 0.0) * 2.5;
    slope = mix(slope, mix(slope, face, 0.8) * exp(-f.z * 1.9), inRock);
  }
  float bed = 1.0;
  if (water > 0.0) {
    vec2 rings = wake(p);
    N = normalize(vec3(-ripple(p) * 0.42 - rings, 1.0));
    // A ring's crest is lit on the side it turns to the flame.
    slope = mix(slope, clamp(1.0 - 2.5 * dot(rings, L.xy) / L.z, 0.15, 2.6), water);
    // On the bed, the light lies in moving threads.
    bed = mix(1.0, 0.5 + 1.35 * caustic(p + N.xy * 0.2), water * smoothstep(0.02, 0.3, r.b * TALL));
  }
  outLit = vec4(color * fall * low * bodies * slope * bed * uScale, 1.0);

  // Shine: dry stone none, wet stone a broad gleam, water small hard glints.
  vec3 H = normalize(normalize(vec3(v, uLight.z)) + vec3(0.0, 0.0, 1.0));
  float g = r.a;
  float shine = g * g * pow(max(dot(N, H), 0.0), mix(6.0, 70.0, g)) * mix(0.6, 0.8, water) * exp(-f.z * 4.0);
  // The flame seen again in the water, just under where it is held, broken by the ripples.
  vec2 mirror = (p + N.xy * 0.9 - (uLight.xy + vec2(0.0, uLight.z * 0.75))) * vec2(1.0, 0.45);
  shine += water * 0.7 * exp(-dot(mirror, mirror) * 16.0);
  vec3 over = color * fall * low * shine;
  // The air in its light: cloud, and dust.
  vec4 air = airAt(p);
  float clearOfRock = exp(-f.z * 7.0);
  over += color * fall * bodies * (air.rgb * 0.6 * smoothstep(-0.4, 1.6, dist) + vec3(motes(p) * 0.42 * (1.0 + 2.0 * air.a))) * clearOfRock;
  // The glow the flame has round it, wider in thick air.
  over += color * edge * open * uHalo * (0.1 * exp(-dist * dist * 7.0) + (0.02 + 0.22 * air.a) * exp(-dist * 1.5)) * clearOfRock;
  outOver = vec4(over * uScale, 1.0);
  // Overhead: none of the floor's shadows or the bodies' reach it, nor its own slope.
  outHigh = vec4(uHasHigh == 1 ? color * fall * highLight(p, v) * uScale : vec3(0.0), 1.0);
}`;

/**
 * One light through one crystal: rays thrown back out of it in a fan, each split into its colours at the edges. They
 * turn as the flame moves, twice as fast as it does, the way a glint swings round a room.
 */
export const PRISM = `#version 300 es
precision highp float;
uniform vec4 uPrism;  // x, y, how far its rays reach, its own number
uniform vec2 uFrom;   // the way from it to the light
uniform vec3 uColor;  // the light that reaches it, times the crystal's own colour
uniform float uScale;
layout(location = 0) out vec4 outLit;
layout(location = 1) out vec4 outOver;
layout(location = 2) out vec4 outHigh;
${WORLD}
float ray(float a, float turn) {
  float x = a * 5.2 + turn * 10.4;
  float i = floor(x);
  float w = 0.1 + 0.22 * hash(vec2(i + 511.0, uPrism.w));
  float c = 0.3 + 0.4 * hash(vec2(i + 911.0, uPrism.w + 5.0));
  return (1.0 - smoothstep(w * 0.35, w, abs(x - i - c))) * step(0.35, hash(vec2(i + 211.0, uPrism.w + 2.0)));
}
void main() {
  vec2 p = worldAt(gl_FragCoord.xy);
  vec2 v = p - uPrism.xy;
  float d = length(v);
  if (d >= uPrism.z) discard;
  vec3 f = onFace(p);
  float open = past(f.xy, uPrism.xy, 0.06);
  if (open <= 0.0) discard;
  float a = atan(v.y, v.x) + 3.15;
  float turn = atan(uFrom.y, uFrom.x) + 3.15;
  float k = 1.0 - d / uPrism.z;
  // Split wider the further it has gone.
  float split = 0.016 * (0.5 + d);
  vec3 c = vec3(ray(a - split, turn), ray(a, turn), ray(a + split, turn));
  vec3 lit = uColor * c * open * k * k * 0.75 / (0.5 + 0.45 * d) * smoothstep(0.1, 0.8, d) * exp(-f.z * 4.0);
  outLit = vec4(lit * uScale, 1.0);
  outOver = vec4(lit * (0.05 + airAt(p).rgb * 0.8) * uScale, 1.0);
  outHigh = vec4(0.0, 0.0, 0.0, 1.0);
}`;

/** The glow round what glows of itself: the emissive picture, blurred wide and thin, one way at a time. */
export const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uFromTex;
uniform vec2 uStep;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec3 sum = texture(uFromTex, vUv).rgb * 0.16;
  float w[6] = float[6](0.142, 0.11, 0.075, 0.048, 0.029, 0.016);
  for (int i = 0; i < 6; i++) {
    vec2 o = uStep * (float(i) + 1.0);
    sum += (texture(uFromTex, vUv + o).rgb + texture(uFromTex, vUv - o).rgb) * w[i];
  }
  outColor = vec4(sum, 1.0);
}`;

/**
 * The composite: the scene times the light (the traced lights, and the tiles' own: bounce and soft glows), held to
 * the sim's lit and seen tiles (what it calls dark is black; what it calls lit has a least light), with water bent
 * and tinted by its depth, the air between, what glows of itself on top, what hangs overhead over all of it, and the
 * turn to the screen's colour.
 */
export const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uLit;
uniform sampler2D uOver;
uniform sampler2D uHighLit; // the traced lights on what hangs overhead
uniform sampler2D uTileA;  // untraced light, lit
uniform sampler2D uTileB;  // least light, in sight
uniform sampler2D uWet;    // how near water a tile is
uniform sampler2D uGlow;
uniform sampler2D uBloom;
uniform int uHasGlow;
uniform float uBloomK;
uniform vec3 uEye;         // where the viewer stands (x, y), and whether there is one (z)
uniform float uUnscale;
in vec2 vUv;
out vec4 outColor;
${WORLD}
/** A cubic blend over tiles, from four linear samples. */
vec4 smoothTiles(sampler2D s, vec2 p) {
  vec2 u = p - 0.5;
  vec2 i = floor(u);
  vec2 f = u - i;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1;
  vec2 g1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / g0) / uGrid;
  vec2 b = (i + 1.5 + w3 / g1) / uGrid;
  return (texture(s, a) * g0.x + texture(s, vec2(b.x, a.y)) * g1.x) * g0.y +
         (texture(s, vec2(a.x, b.y)) * g0.x + texture(s, b) * g1.x) * g1.y;
}
vec3 filmic(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = worldAt(frag);
  // The grid's own edge fades a little, so a way out of it isn't cut off with a knife.
  vec2 inside = smoothstep(vec2(0.0), vec2(0.4), p) * smoothstep(vec2(0.0), vec2(0.4), uGrid - p);
  float onGrid = inside.x * inside.y;
  vec4 r = reliefAt(p);
  float water = waterOf(r);
  vec2 bend = water > 0.0 ? -ripple(p) * 0.42 - wake(p) : vec2(0.0);
  float depth = r.b * TALL * water;

  // The scene, its bed shifted where the water's surface bends the way down to it.
  vec2 at = (p + bend * depth * 0.38 - uPicture.xy) / uPicture.zw;
  vec3 scene = pow(texture(uScene, at).rgb, vec3(2.2));
  // Water takes the red first, on the way down and back.
  scene *= exp(-depth * vec3(2.2, 0.72, 0.4) * 1.5);

  vec2 tuv = p / uGrid;
  vec4 softA = smoothTiles(uTileA, p);
  vec4 softB = smoothTiles(uTileB, p);
  // Lit or not, by tile, drawn as a smooth line and not a staircase: half the tile's own say, half its neighbours'.
  // At a dark tile's centre that is at most 5/18, at a lit one's at least 13/18, so each stays on its own side.
  float lit = smoothstep(0.3, 0.72, 0.5 * (texture(uTileA, tuv).a + softA.a)) * onGrid;
  // A glow may show past the grid's edge (the day at a way out), as far as the edge tile is in sight.
  float seen = smoothstep(0.3, 0.72, 0.5 * (texture(uTileB, tuv).a + softB.a));
  vec3 tile = softA.rgb;
  vec3 least = softB.rgb;
  float s = rockAt(p);
  float up = facing(r).z;
  // Light with no one direction lies thin in corners and on steep faces.
  float nook = mix(0.25, 1.0, smoothstep(-0.2, 0.55, s)) * mix(0.45, 1.0, up);
  vec3 traced = texture(uLit, vUv).rgb * uUnscale;
  vec3 over = texture(uOver, vUv).rgb * uUnscale;
  // Light off the water, playing on the rock and the floor by it.
  float wet = smoothTiles(uWet, p).r * (1.0 - water);
  if (wet > 0.01) traced *= 1.0 + wet * (2.4 * caustic(p * 0.8 + 40.0) - 0.35);
  vec3 high = uHasHigh == 1 ? texture(uHighLit, vUv).rgb * uUnscale : vec3(0.0);
  if (uEye.z > 0.5 && dot(traced + over + high, vec3(1.0)) > 0.001) {
    float eye = past(onFace(p).xy, uEye.xy, 0.12);
    traced *= eye;
    over *= eye;
    high *= eye;
  }
  vec3 L = max(traced + tile * nook, least * mix(0.4, 1.0, nook));
  vec4 air = airAt(p) * (s < 0.0 ? exp(s * 7.0) : 1.0);
  float gone = exp(-air.a * 1.5);
  vec3 col = scene * L * gone + over + air.rgb * (tile + least) * 0.8;
  col = pow(filmic(col * 0.92) * lit, vec3(1.0 / 2.2));

  if (uHasGlow == 1) {
    // A glow over water is seen in it, swaying.
    vec2 guv = (p + bend * 0.35 - uPicture.xy) / uPicture.zw;
    vec3 glow = texture(uGlow, guv).rgb * mix(1.0, 0.75, water) + texture(uBloom, guv).rgb * uBloomK;
    glow *= seen * mix(0.5, 1.0, gone);
    col = 1.0 - (1.0 - col) * (1.0 - clamp(glow, 0.0, 1.0));
  }
  // What hangs overhead, over all of it, where the sim says lit: the traced light on it, half the light with no one
  // direction, and never less than the least light of the tile.
  if (uHasHigh == 1) {
    vec4 hi = texture(uHigh, (p - uPicture.xy) / uPicture.zw);
    if (hi.a > 0.004) {
      vec3 c = pow(hi.rgb / hi.a, vec3(2.2)) * max(high + tile * 0.5, least);
      col = mix(col, pow(filmic(c * 0.92), vec3(1.0 / 2.2)), hi.a * lit);
    }
  }
  // A dither against banding, but never in the true dark.
  float bright = max(col.r, max(col.g, col.b));
  col += (hash(frag) - 0.5) / 255.0 * step(0.004, bright);
  outColor = vec4(col, 1.0);
}`;
