// The open layer's shader (GLSL ES 3.00, WebGL2): one pass, every light summed at each pixel of the light picture.
// Positions are in world texels (pixels of the height picture, counted from the world's origin, not the picture's
// corner), so a pixel's light depends only on the world there. The stepped and soft looks follow `lightHeights`
// (open.ts) step for step; keep the two together.

import { CORNER, EDGE, LIGHT_MAX, LONGEST_SHADOW, MAX_LIGHTS, MAX_LINES, SLOPE_MOST, SOFT_SIDE, SOFT_SPREAD } from './open.ts';

export const OPEN = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uHeights;   // 0 to 1 of uTop: red the top, green the underside of what is on top, blue the top of what is under it
uniform float uFiner;         // 1/256 where alpha is the top's finer part (256ths of a level, added to red); else 0
uniform sampler2D uHeightsSmooth; // the same, filtered between texels' centres
uniform ivec2 uPicSize;       // the height picture's size (soft, it lies in the corner of a bigger texture)
uniform vec2 uSoftSize;       // soft, the size of that texture: a power of two each way, so a world point's place in a texel is exact
uniform sampler2D uColors;
uniform int uHasColors;
uniform int uSmooth;          // 0 stepped, 1 soft or smooth
uniform float uFine;          // pixels of the light picture a texel (1 soft, more smooth)
uniform ivec2 uOrigin;        // the world texel at the picture's corner
uniform int uMargin;          // texels round the picture left out of the light picture
uniform float uOutH;          // the light picture's height, in pixels
uniform float uTop;           // a full height, in texels
uniform vec3 uToSun;          // the way to the sun, a unit vector (x east, y south, z up)
uniform vec2 uSunFlat;        // the same over the ground, a unit vector
uniform float uSunRise;       // how much higher the way to it is each texel along
uniform int uSunUp;
uniform vec3 uSunColor;       // colour × strength
uniform vec3 uSky;
uniform vec4 uLights[${MAX_LIGHTS}];     // x, y, z, reach (texels)
uniform vec4 uLightColor[${MAX_LIGHTS}]; // colour × strength, and how deep its shadow is (open.ts \`packLights\`: 1 a whole shadow, 0 none)
uniform vec4 uLightAdd[${MAX_LIGHTS}];   // colour, and add × strength: what it lays over the surface
uniform vec4 uLightSpot[${MAX_LIGHTS}];  // a spotlight: its way over the ground, the cosines off it where its light ends and is full; z -2, all round
uniform int uLightCount;
uniform vec4 uLineEnds[${MAX_LINES}];    // x0, y0, x1, y1 (texels)
uniform vec4 uLineMore[${MAX_LINES}];    // z, reach (texels), how deep its shadow is
uniform vec3 uLineColor[${MAX_LINES}];
uniform vec4 uLineAdd[${MAX_LINES}];
uniform int uLineCount;
uniform float uLeast;
uniform float uSteps;
uniform float uShadow;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outAdded; // the added light, for the second picture (light alone only)

const int LONGEST = ${LONGEST_SHADOW};
const float LIGHT_MAX = ${LIGHT_MAX.toFixed(1)};
const float SLOPE_MOST = ${SLOPE_MOST.toFixed(1)};
const float EDGE = ${EDGE.toFixed(1)};
const float CORNER = ${CORNER};
const float SOFT_SIDE = ${SOFT_SIDE};
const float SOFT_SPREAD = ${SOFT_SPREAD};

ivec2 picSize;

/**
 * A world texel's heights, in texels: its top, the underside of what is on top, and the top of what stands under
 * that (open air between the last two where the underside is the higher); nothing (0) off the picture.
 */
vec3 cellAt(ivec2 w) {
  ivec2 i = w - uOrigin;
  if (any(lessThan(i, ivec2(0))) || any(greaterThanEqual(i, picSize))) return vec3(0.0);
  vec4 t = texelFetch(uHeights, i, 0);
  return vec3(t.r + t.a * uFiner, t.g, t.b) * uTop;
}
float hAt(ivec2 w) { return cellAt(w).x; }
/**
 * Between texels' centres, filtered by the GPU (the edge's heights held past the picture). Soft, the picture lies in a
 * texture a power of two each way, so a point's place within its texel comes out the same wherever the picture's
 * corner is (nothing past the picture but the margin, read as the ground).
 */
vec3 cellSmooth(vec2 p) {
  vec2 local = p - vec2(uOrigin);
  // The finer part is filtered as the top is, by the same weights, so the two still sum to the height between.
  vec4 t = texture(uHeightsSmooth, uFine > 1.0 ? local / vec2(picSize) : local / uSoftSize);
  return vec3(t.r + t.a * uFiner, t.g, t.b) * uTop;
}
float hSmooth(vec2 p) { return cellSmooth(p).x; }
/** Whether a texel's heights stop a way at height \`ray\`: what stands more than \`level\` over it, open air under a thing passing it (open.ts \`blocks\`). */
bool blocks(vec3 c, float ray, float level) {
  if (c.y > c.z) return c.z > ray + level || (ray >= c.y && c.x > ray + level);
  return c.x > ray + level;
}
/** How much of a way at height \`ray\` they stop, softly over \`w\`: the soft and smooth looks' blocks. */
float blockOf(vec3 c, float ray, float w) {
  if (c.y > c.z) return max(smoothstep(0.0, w, c.z - ray), smoothstep(0.0, w, c.x - ray) * smoothstep(-w, 0.0, ray - c.y));
  return smoothstep(0.0, w, c.x - ray);
}
/** A height, in the look's way: a texel's own, stepped; between texels, soft or smooth. */
float hAny(vec2 p) { return uSmooth == 0 ? hAt(ivec2(floor(p))) : hSmooth(p); }
/** The slope across p along the axis e (open.ts \`slopeAcross\`): over four steps where none is an edge; else the mean of the two beside it, at an edge the smaller, at a peak level. */
float slopeAcross(vec2 p, float c, vec2 e) {
  float a2 = hAny(p - 2.0 * e);
  float a1 = hAny(p - e);
  float b1 = hAny(p + e);
  float b2 = hAny(p + 2.0 * e);
  float a = c - a1;
  float b = b1 - c;
  if (max(max(a1 - a2, a), max(b, b2 - b1)) - min(min(a1 - a2, a), min(b, b2 - b1)) <= EDGE) return (b2 - a2) * 0.25;
  if (abs(a - b) <= EDGE) return (a + b) * 0.5;
  return a * b <= 0.0 ? 0.0 : (abs(a) < abs(b) ? a : b);
}

/**
 * How much of a light along d (a unit vector over the ground), rising \`rise\` a texel, reaches p at height z0,
 * looking no further than \`far\` texels. Stepped, all or nothing: a walk through every texel the way crosses, each
 * tested at the lowest the way is over it (open.ts \`reaches\`). Smooth, sampled a texel apart, softer the further
 * off what stands in the way.
 */
float clearTo(vec2 p, float z0, vec2 d, float rise, float far) {
  if (uSmooth == 0) {
    const float NONE = 1e30;
    ivec2 cell = ivec2(floor(p));
    ivec2 s = ivec2(d.x > 0.0 ? 1 : -1, d.y > 0.0 ? 1 : -1);
    vec2 a = abs(d);
    vec2 step = vec2(a.x > 0.0 ? 1.0 / a.x : NONE, a.y > 0.0 ? 1.0 / a.y : NONE);
    vec2 next = vec2(
      a.x > 0.0 ? (d.x > 0.0 ? float(cell.x) + 1.0 - p.x : p.x - float(cell.x)) / a.x : NONE,
      a.y > 0.0 ? (d.y > 0.0 ? float(cell.y) + 1.0 - p.y : p.y - float(cell.y)) / a.y : NONE);
    float level = uTop / 255.0;
    for (int k = 0; k < 2 * LONGEST; k++) {
      float t = min(next.x, next.y);
      if (t >= far || t > float(LONGEST)) break;
      float ray = z0 + rise * t;
      if (abs(next.x - next.y) < CORNER) {
        if (blocks(cellAt(cell + ivec2(s.x, 0)), ray, level) || blocks(cellAt(cell + ivec2(0, s.y)), ray, level)) return 0.0;
        cell += s;
        next += step;
      } else if (next.x < next.y) {
        cell.x += s.x;
        next.x += step.x;
      } else {
        cell.y += s.y;
        next.y += step.y;
      }
      if (rise < 0.0) ray = z0 + rise * min(min(next.x, next.y), far);
      if (rise > 0.0 && ray > uTop) break;
      if (blocks(cellAt(cell), ray, level)) return 0.0;
    }
    return 1.0;
  }
  float vis = 1.0;
  for (int i = 1; i <= LONGEST; i++) {
    float t = float(i);
    if (t >= far) break;
    float ray = z0 + rise * t;
    if (rise > 0.0 && ray > uTop) break;
    vec2 q = p + d * t;
    float w = 0.4 + 0.12 * t;
    float block = blockOf(cellSmooth(q), ray, w);
    if (uFine == 1.0) {
      // The soft look: across the way too, wider further off, so a shadow's sides are as soft as its end.
      vec2 side = vec2(-d.y, d.x) * (SOFT_SIDE + SOFT_SPREAD * t);
      block = (block + blockOf(cellSmooth(q + side), ray, w) + blockOf(cellSmooth(q - side), ray, w)) / 3.0;
    }
    vis = min(vis, 1.0 - block);
    if (vis <= 0.0) return 0.0;
  }
  return vis;
}

/** A light's share by the slope it falls on: 1 on level ground, more on a face turned to it, none on one turned away. */
float slopeOf(vec3 n, vec3 l) { return clamp(dot(n, l) / max(l.z, 0.25), 0.0, SLOPE_MOST); }

/** A light's share at p (its colour × strength times this is its light there): the fall, the slope, the shadow, \`shade\` deep. */
float shareOf(vec2 p, float z0, vec3 n, vec3 at, float reach, float shade) {
  vec2 v = at.xy - p;
  float d = length(v);
  if (d >= reach) return 0.0;
  float f = 1.0 - d * d / (reach * reach);
  float vz = at.z - z0;
  float vl = length(vec3(v, vz));
  vec3 l = vl > 0.0 ? vec3(v, vz) / vl : vec3(0.0);
  float lit = shade > 0.0 && d >= 1.0 ? clearTo(p, z0, v / d, vz / d, d) : 1.0;
  return f * f * slopeOf(n, l) * (1.0 - uShadow * shade * (1.0 - lit));
}
/** What a light lays over the surface (open.ts \`addedOf\`): its colour, toward white where k is over 1. */
vec3 addedOf(vec3 c, float k) { return c * k + max(k - 1.0, 0.0) * (1.0 - c); }
/** The brightest channel to the nearest step, the colour scaled with it. */
vec3 stepped(vec3 v) {
  float most = max(max(v.r, v.g), v.b);
  return most > 0.0 ? v * (floor(most * uSteps + 0.5) / uSteps / most) : vec3(0.0);
}

void main() {
  picSize = uPicSize;
  // From the light picture's top-left corner, in its pixels.
  vec2 frag = vec2(gl_FragCoord.x, uOutH - gl_FragCoord.y);
  vec2 p = uSmooth == 0 ? vec2(ivec2(floor(frag)) + ivec2(uMargin) + uOrigin) + 0.5 : vec2(uOrigin) + float(uMargin) + frag / uFine;
  float z0 = hAny(p);
  vec2 g = vec2(slopeAcross(p, z0, vec2(1.0, 0.0)), slopeAcross(p, z0, vec2(0.0, 1.0)));
  vec3 n = normalize(vec3(-g, 1.0));

  vec3 sum = uSky;
  if (uSunUp == 1) {
    float lit = clearTo(p, z0, uSunFlat, uSunRise, 1e9);
    sum += uSunColor * (slopeOf(n, uToSun) * (1.0 - uShadow * (1.0 - lit)));
  }
  vec3 added = vec3(0.0);
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= uLightCount) break;
    vec4 spot = uLightSpot[i];
    float aim = 1.0;
    if (spot.z > -1.5) {
      // A spotlight: how far off its way, seen from above, the way from it here is; none past its edge.
      vec2 v = p - uLights[i].xy;
      float d = length(v);
      aim = smoothstep(spot.z, spot.w, d > 0.0 ? dot(v, spot.xy) / d : 1.0);
      if (aim <= 0.0 || d >= uLights[i].w) continue;
    }
    float k = shareOf(p, z0, n, uLights[i].xyz, uLights[i].w, uLightColor[i].a);
    if (spot.z > -1.5) k *= aim;
    sum += uLightColor[i].rgb * k;
    if (uLightAdd[i].a > 0.0) added += addedOf(uLightAdd[i].rgb, uLightAdd[i].a * k);
  }
  for (int i = 0; i < ${MAX_LINES}; i++) {
    if (i >= uLineCount) break;
    vec2 a = uLineEnds[i].xy;
    vec2 e = uLineEnds[i].zw - a;
    float ee = dot(e, e);
    float t = ee > 0.0 ? clamp(dot(p - a, e) / ee, 0.0, 1.0) : 0.0;
    float k = shareOf(p, z0, n, vec3(a + e * t, uLineMore[i].x), uLineMore[i].y, uLineMore[i].z);
    sum += uLineColor[i] * k;
    if (uLineAdd[i].a > 0.0) added += addedOf(uLineAdd[i].rgb, uLineAdd[i].a * k);
  }

  vec3 light = uSmooth == 0 ? stepped(sum) : sum;
  light = clamp(light, vec3(uLeast), vec3(LIGHT_MAX));
  added = min(uSmooth == 0 ? stepped(added) : added, vec3(1.0));
  if (uHasColors == 1) {
    vec4 c = texture(uColors, (p - vec2(uOrigin)) / vec2(picSize));
    outColor = vec4(min(c.rgb * light + added, vec3(1.0)), c.a);
  } else outColor = vec4(light / LIGHT_MAX, 1.0);
  outAdded = vec4(added, 1.0);
}`;
