// A portrait for a service book (SPEC 12.5, 18.1), drawn in code from a hand's look: build, skin, hair and
// its tone, a mark, and what they wear. A small photograph, sepia-toned and a little worn, pasted to the page.

import type { Look } from '../sim/state.ts';

type Ctx = CanvasRenderingContext2D;

/** Skin, hair, and clothes in the book's faded print: tones, not bright colours. */
const SKIN = ['#e4c6a4', '#dcb08a', '#c8955f', '#a8743f', '#6f4a2b', '#b98a5e'];
const HAIR = ['#2a2420', '#5a4030', '#8a4a2a', '#c8a870', '#9a958c'];
const WEAR = ['#5a6a5a', '#4a5868', '#3e3a34', '#2e3a4e', '#6a5040', '#6c6650'];
/** The same clothes under the deck's lamps, brighter so they read against the plating. */
const DECK_WEAR = ['#86a274', '#7491b4', '#9a8a68', '#6680b0', '#b08458', '#a8a070'];

/** Draw the portrait into a w x h box at (x, y). */
export function drawPortrait(ctx: Ctx, look: Look, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.translate(x, y);
  // The photograph: a pale ground with a vignette.
  const g = ctx.createRadialGradient(w / 2, h * 0.4, w * 0.1, w / 2, h * 0.5, w * 0.8);
  g.addColorStop(0, '#d9cbb0');
  g.addColorStop(1, '#a89878');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const cx = w / 2;
  const broad = [0.86, 0.92, 1.08, 1.18, 0.82][look.build] ?? 1;
  const tall = look.build === 4 ? 0.94 : 1;
  // Shoulders, in what they wear.
  ctx.fillStyle = WEAR[look.wear] ?? WEAR[0]!;
  ctx.beginPath();
  ctx.ellipse(cx, h * 1.02, w * 0.46 * broad, h * 0.34, 0, Math.PI, 0);
  ctx.fill();
  if (look.wear === 4) {
    // A waistcoat over a shirt.
    ctx.fillStyle = '#d8d0c0';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.08, h * 0.72);
    ctx.lineTo(cx + w * 0.08, h * 0.72);
    ctx.lineTo(cx, h);
    ctx.fill();
  }
  if (look.wear === 3) {
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.4, h * (0.8 + i * 0.05));
      ctx.lineTo(cx + w * 0.4, h * (0.8 + i * 0.05));
      ctx.stroke();
    }
  }
  // Neck and head.
  const skin = SKIN[look.skin] ?? SKIN[0]!;
  ctx.fillStyle = skin;
  ctx.fillRect(cx - w * 0.07 * broad, h * 0.58, w * 0.14 * broad, h * 0.16);
  const hw = w * 0.2 * (0.9 + broad * 0.1);
  const hh = h * 0.25 * tall;
  const hy = h * 0.42;
  ctx.beginPath();
  ctx.ellipse(cx, hy, hw, hh, 0, 0, Math.PI * 2);
  ctx.fill();
  // Hair.
  const hair = HAIR[look.hairTone] ?? HAIR[0]!;
  ctx.fillStyle = hair;
  if (look.hair === 0 || look.hair === 5) {
    ctx.beginPath();
    ctx.ellipse(cx, hy - hh * (look.hair === 5 ? 0.55 : 0.45), hw * 1.02, hh * (look.hair === 5 ? 0.45 : 0.6), 0, Math.PI, 0);
    ctx.fill();
  } else if (look.hair === 2 || look.hair === 4) {
    ctx.beginPath();
    ctx.ellipse(cx, hy - hh * 0.3, hw * 1.08, hh * 0.85, 0, Math.PI * 1.02, -0.02);
    ctx.fill();
    ctx.fillRect(cx - hw * 1.05, hy - hh * 0.3, hw * 0.2, hh * 0.9);
    ctx.fillRect(cx + hw * 0.85, hy - hh * 0.3, hw * 0.2, hh * 0.9);
    if (look.hair === 4) {
      ctx.fillRect(cx + hw * 0.7, hy + hh * 0.4, hw * 0.25, hh * 1.1);
    }
  } else if (look.hair === 3) {
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(cx - hw + (i * hw * 2) / 8, hy - hh * 0.6 - ((i % 2) * hh) / 8, hw * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (look.hair === 6) {
    // A cap.
    ctx.fillStyle = '#3a3a3a';
    ctx.beginPath();
    ctx.ellipse(cx, hy - hh * 0.55, hw * 1.08, hh * 0.55, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(cx - hw * 1.2, hy - hh * 0.6, hw * 2.4, hh * 0.14);
  }
  // A face: eyes, brows, a mouth; a mark.
  ctx.fillStyle = '#2a2018';
  const ey = hy - hh * 0.05;
  for (const sx of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + sx * hw * 0.38, ey, Math.max(1, w * 0.018), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx + sx * hw * 0.38 - hw * 0.16, ey - hh * 0.18, hw * 0.32, Math.max(1, h * 0.012));
  }
  ctx.strokeStyle = 'rgba(60,30,20,0.7)';
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.beginPath();
  ctx.moveTo(cx - hw * 0.25, hy + hh * 0.48);
  ctx.lineTo(cx + hw * 0.25, hy + hh * 0.46);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, ey + hh * 0.05);
  ctx.lineTo(cx - hw * 0.08, hy + hh * 0.3);
  ctx.lineTo(cx + hw * 0.05, hy + hh * 0.3);
  ctx.stroke();
  if (look.mark === 1) {
    ctx.strokeStyle = 'rgba(240,220,200,0.9)';
    ctx.beginPath();
    ctx.moveTo(cx + hw * 0.3, ey - hh * 0.3);
    ctx.lineTo(cx + hw * 0.45, ey - hh * 0.05);
    ctx.stroke();
  } else if (look.mark === 3) {
    ctx.strokeStyle = 'rgba(60,30,20,0.9)';
    ctx.beginPath();
    ctx.moveTo(cx - hw * 0.05, ey + hh * 0.05);
    ctx.lineTo(cx + hw * 0.06, hy + hh * 0.18);
    ctx.stroke();
  } else if (look.mark === 4) {
    ctx.strokeStyle = '#2a2018';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + sx * hw * 0.38, ey, hw * 0.2, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (look.mark === 5) {
    ctx.fillStyle = 'rgba(40,60,80,0.6)';
    ctx.fillRect(cx + hw * 0.2, h * 0.62, w * 0.08, h * 0.08);
  } else if (look.mark === 6) {
    ctx.fillStyle = '#2a2018';
    ctx.fillRect(cx - hw * 0.05, hy + hh * 0.44, hw * 0.1, hh * 0.08);
  }
  // Sepia, and the wear of a photograph carried in a pocket.
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = 'rgba(170, 130, 80, 0.35)';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(255,250,235,0.35)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.3);
  ctx.lineTo(w, h * 0.34);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(40,30,20,0.6)';
  ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  ctx.restore();
}

/** A hand's colours on the deck: their coat (what they wear) and their skin. */
export function deckColours(look: Look): { coat: string; skin: string; hair: string } {
  return { coat: DECK_WEAR[look.wear] ?? DECK_WEAR[0]!, skin: SKIN[look.skin] ?? SKIN[0]!, hair: HAIR[look.hairTone] ?? HAIR[0]! };
}
