// What the kid is going through, on the screen (2026-11-28): the body's state drawn over the scene so the
// player sees it without opening the notebook. Insects swarm when they're really out and biting; sickness
// greens the edges of the view, fever heats them, a wound throbs red, cold creeps in as frost, exhaustion
// (and the drowsiness of deep hypothermia) darkens and blinks, failing health drains the colour; on the kid, wet clothes drip, fever sweats, cold
// shivers, a sprain limps. Render only: it reads the state and never feeds back.

import { SCREEN_H, SCREEN_W } from '../content/balance.ts';
import { insectsKeptOff, insectsOut } from '../sim/hazards.ts';
import type { GameState } from '../sim/state.ts';
import type { World } from '../sim/world.ts';
import { rh } from './tiles.ts';

type G = CanvasRenderingContext2D;

const SICK = ['nausea', 'food-poisoning', 'deadly-poisoning', 'waterborne'];

/** How bad a condition is now, 0–1 (0 when the survivor hasn't got it). */
function severity(s: GameState, ids: string[]): number {
  let worst = 0;
  for (const c of s.conditions) if (ids.includes(c.id) && c.since <= s.tick) worst = Math.max(worst, c.sev);
  return Math.min(1, worst / 100);
}

/** How strongly each feeling shows, 0–1. */
export function feelings(s: GameState): { sick: number; fever: number; wound: number; cold: number; tired: number; faint: number } {
  const v = s.vitals;
  // Worn out, or so cold the body wants to sleep (severe hypothermia, sim/cold.ts).
  const hypo = severity(s, ['hypothermia']);
  const tiredness = Math.max(severity(s, ['exhaustion']) * 0.8, v.rest < 15 ? (15 - v.rest) / 15 : 0, hypo >= 0.7 ? 0.45 + (hypo - 0.7) * 1.5 : 0);
  return {
    sick: severity(s, SICK) > 0 ? 0.35 + severity(s, SICK) * 0.65 : 0,
    fever: severity(s, ['infection']) > 0 ? 0.35 + severity(s, ['infection']) * 0.65 : 0,
    wound: severity(s, ['wound']) > 0 ? 0.3 + severity(s, ['wound']) * 0.7 : 0,
    cold: v.warmth < 35 ? (35 - v.warmth) / 35 : 0,
    tired: tiredness,
    faint: v.health < 40 ? (40 - v.health) / 40 : 0,
  };
}

/** Where the kid stands drawn, shaking with cold or hobbling on a sprain: a small offset, in screen pixels. */
export function survivorShake(s: GameState, moving: boolean, frame: number, timeMs: number): [number, number] {
  let dx = 0;
  let dy = 0;
  // Shivering, until hypothermia is so deep the shivering stops: that stillness is the danger sign.
  if (s.vitals.warmth < 25 && severity(s, ['hypothermia']) < 0.7 && !(s.sleep && !s.sleep.awake)) dx = Math.floor(timeMs / 70) % 2 ? 0.5 : -0.5;
  if (moving && frame === 1 && severity(s, ['sprain']) > 0) dy = 1;
  return [dx, dy];
}

/**
 * A soft edge of colour round the view, fading to nothing toward the middle: an ellipse fitted to the
 * screen, so it comes in from every side, not just the corners. `inner` is where it starts, as a part of
 * the way from the middle to a side.
 */
function edge(g: G, rgb: string, alpha: number, inner = 0.5): void {
  if (alpha <= 0.005) return;
  const rx = SCREEN_W / 2;
  g.save();
  g.translate(SCREEN_W / 2, SCREEN_H / 2);
  g.scale(1, SCREEN_H / SCREEN_W);
  const grad = g.createRadialGradient(0, 0, rx * inner, 0, 0, rx * 1.15);
  grad.addColorStop(0, `rgba(${rgb},0)`);
  grad.addColorStop(1, `rgba(${rgb},${Math.min(0.9, alpha)})`);
  g.fillStyle = grad;
  g.fillRect(-rx, -rx, rx * 2, rx * 2);
  g.restore();
}

/**
 * Draw the kid's state over the finished scene. `sx`, `sy` are the survivor's sprite's top-left on the
 * screen. With `reduce` (fewer flashes), nothing pulses or blinks.
 */
export function drawFeel(g: G, s: GameState, w: World, sx: number, sy: number, timeMs: number, reduce: boolean): void {
  const f = feelings(s);
  const t = timeMs / 1000;
  const pulse = (hz: number, depth: number) => (reduce ? 1 : 1 - depth + depth * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * hz)));
  const asleep = !!s.sleep && !s.sleep.awake;

  // On the kid: drips off wet clothes, sweat with a fever.
  if (s.player.wet > 40 && !asleep) {
    const n = s.player.wet > 75 ? 4 : 2;
    for (let k = 0; k < n; k++) {
      const p = (t * 1.4 + k / n + rh(k, 1, 600) * 0.3) % 1;
      g.fillStyle = `rgba(150,195,230,${0.9 * (1 - p)})`;
      g.fillRect(Math.round(sx + 4 + rh(k, 2, 600) * 8), Math.round(sy + 8 + p * 9), 1, 2);
    }
  }
  if (f.fever > 0 && !asleep) {
    for (let k = 0; k < 2; k++) {
      const p = (t * 0.7 + k * 0.5) % 1;
      g.fillStyle = `rgba(225,240,250,${0.85 * (1 - p)})`;
      g.fillRect(Math.round(sx + (k ? 11 : 4)), Math.round(sy + 3 + p * 4), 1, 1);
    }
  }

  // Insects: a cloud round the kid when they're biting; a few hanging off at a distance when something
  // keeps them away.
  if (insectsOut(s, w)) {
    const kept = insectsKeptOff(s, w);
    const n = kept ? 8 : 34;
    const cx = sx + 8;
    const cy = sy + 7;
    for (let k = 0; k < n; k++) {
      const speed = 1.5 + rh(k, 3, 600) * 2.5;
      const a = t * speed * (k % 2 ? 1 : -1) + rh(k, 4, 600) * 6.28;
      const r = (kept ? 16 : 4) + rh(k, 5, 600) * (kept ? 10 : 11) + Math.sin(t * 3 + k) * 2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a * 1.3) * r * 0.7);
      // A dark body, and wings catching the light, flickering.
      g.fillStyle = 'rgba(20,18,16,0.95)';
      g.fillRect(x, y, 1, 1);
      g.fillStyle = (Math.floor(t * 20) + k) % 2 ? 'rgba(235,232,220,0.75)' : 'rgba(235,232,220,0.3)';
      g.fillRect(x + (k % 2 ? 1 : -1), y - 1, 1, 1);
    }
  }

  // The view: faint, then cold, sick, fevered, bleeding, worn out.
  if (f.faint > 0) {
    g.globalCompositeOperation = 'saturation';
    g.globalAlpha = f.faint * 0.8;
    g.fillStyle = '#808080';
    g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
  if (f.cold > 0) {
    edge(g, '225,238,248', f.cold * 0.8, 0.75 - f.cold * 0.3);
    // Frost on the glass: specks along the edges, creeping in as it gets worse.
    g.fillStyle = `rgba(240,248,255,${0.35 + f.cold * 0.4})`;
    const reach = 10 + f.cold * 40;
    for (let k = 0; k < 160 * f.cold; k++) {
      const side = k % 4;
      const along = rh(k, 7, 600);
      const into = rh(k, 8, 600) ** 2 * reach;
      const x = side === 0 ? into : side === 1 ? SCREEN_W - into : along * SCREEN_W;
      const y = side === 2 ? into : side === 3 ? SCREEN_H - into : along * SCREEN_H;
      g.fillRect(Math.round(x), Math.round(y), 1 + (k % 3 === 0 ? 1 : 0), 1);
    }
  }
  if (f.sick > 0) edge(g, '140,165,40', f.sick * 0.8 * pulse(0.25, 0.35), 0.45);
  if (f.fever > 0) edge(g, '230,105,35', f.fever * 0.75 * pulse(0.4, 0.3), 0.45);
  if (f.wound > 0) {
    // A heartbeat: two quick throbs, then a rest.
    const beat = reduce ? 0.6 : Math.max(0, Math.sin(((t * 1.1) % 1) * Math.PI * 4)) * ((t * 1.1) % 1 < 0.5 ? 1 : 0);
    edge(g, '160,15,15', f.wound * (0.45 + 0.4 * beat), 0.5);
  }
  if (f.tired > 0) {
    edge(g, '0,0,0', f.tired * 0.75, 0.4);
    // Now and then the eyes close for a moment.
    if (!reduce && f.tired > 0.3 && !asleep) {
      const cycle = 7 - f.tired * 3;
      const p = (t % cycle) / 0.6;
      if (p < 1) {
        const shut = Math.sin(p * Math.PI) * (0.25 + f.tired * 0.3);
        g.fillStyle = 'rgba(8,8,10,0.92)';
        g.fillRect(0, 0, SCREEN_W, (SCREEN_H / 2) * shut);
        g.fillRect(0, SCREEN_H - (SCREEN_H / 2) * shut, SCREEN_W, (SCREEN_H / 2) * shut);
      }
    }
  }
}
