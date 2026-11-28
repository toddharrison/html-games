// The words for what's heard (docs/spec/12-sound.md): Listen's line in the log, and the captions. What a
// sound is like, never what made it, unless anyone would know by ear (water, wind, rain, thunder, birds).

import type { Who } from './messages.ts';
import type { Beds, Heard, SourceKind } from '../sim/hearing.ts';

/** The compass points, for "to the ..." (0 north, clockwise). */
export const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
/** Arrows for the captions, the same order. */
export const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'] as const;

/** What each sound is like: in a sentence (Listen) and in a few words (captions). */
export const SOUND_WORDS: Record<SourceKind, { line: (h: Heard) => string; caption: string }> = {
  falls: { line: (h) => (h.dist < 8 ? 'The roar of falling water' : 'Water falling, a lot of it'), caption: 'falling water' },
  stream: { line: (h) => (h.rough > 0.55 ? 'Water rushing over stones' : h.rough > 0.25 ? 'A stream running' : 'Water sliding by, quietly'), caption: 'running water' },
  lake: { line: () => 'Little waves slapping on a shore', caption: 'waves on a shore' },
  swarm: { line: () => 'A thin whine of insects over the water', caption: 'insects over water' },
  fire: { line: () => 'The fire crackling', caption: 'fire crackling' },
  jay: { line: () => 'A bird scolding, harsh and loud', caption: 'a bird scolding' },
  whistle: { line: () => 'A sharp whistle from the rocks', caption: 'a sharp whistle' },
  bear: { line: (h) => (h.level > 0.25 ? 'Something big, breaking branches' : 'Something heavy moving in the brush'), caption: 'branches breaking' },
  bugle: { line: () => 'A wild call, high and sliding, like a scream', caption: 'a wild call' },
  gnaw: { line: () => 'Gnawing. Something gnawing on wood', caption: 'gnawing' },
  scurry: { line: () => 'Something small scurrying', caption: 'scurrying' },
  rockfall: { line: () => 'Stones clattering down rock', caption: 'stones falling' },
  rise: { line: () => 'Little plops on the water', caption: 'plops on the water' },
  splash: { line: () => 'Splashing in the stream', caption: 'splashing' },
  flies: { line: () => 'Flies buzzing, a lot of them', caption: 'flies buzzing' },
};

/** How far, in the kid's words. */
export function farWords(dist: number): string {
  return dist < 4 ? 'close by' : dist < 12 ? 'not far' : dist < 28 ? 'a way off' : 'a long way off';
}

/** Which way, in the kid's words. */
export function wayWords(h: Heard): string {
  return h.dir < 0 ? 'right here' : `to the ${WAYS[h.dir]}`;
}

/** What's all round, loudest first, as short sentences. */
export function bedLines(b: Beds): string[] {
  const out: [number, string][] = [];
  if (b.thunder > 0) out.push([b.thunderNear ? 0.9 : b.thunder, b.thunderNear ? 'Thunder, close' : b.thunder > 0.35 ? 'Thunder, coming nearer' : 'Thunder, far off']);
  if (b.rain > 0) {
    const on = b.surface === 'shelter' ? 'drumming on the roof over me' : b.surface === 'canopy' ? 'pattering on the leaves' : b.surface === 'lake' ? 'hissing on the water' : 'falling all round';
    out.push([b.rain, `Rain ${on}`]);
  }
  if (b.snowing) out.push([0.3, 'Snow falling. Everything gone soft and quiet']);
  else if (b.softened > 0.3) out.push([0.12, 'Snow on everything, and every sound muffled']);
  const wind = b.wind * (0.4 + 0.6 * b.exposed + 0.3 * (1 - b.open));
  if (wind > 0.12) {
    const what =
      b.exposed > 0.5 && b.wind > 0.5
        ? 'Wind roaring over the rocks'
        : b.conifer > 0.3 && b.conifer >= b.aspen
          ? 'Wind sighing through the evergreens'
          : b.aspen > 0.25
            ? b.bare > 0.7
              ? 'Wind knocking the bare branches'
              : 'Leaves rattling in the wind'
            : b.wind > 0.6
              ? 'Wind gusting hard'
              : 'A breeze';
    out.push([wind, what]);
  }
  if (b.whine > 0) out.push([b.whine, 'Mosquitoes whining at my ears']);
  if (b.crickets > 0.1) out.push([b.crickets * 0.6, b.temp > 9 ? 'Crickets, fast' : 'Crickets, slow']);
  if (b.birds > 0.15) out.push([b.birds, b.birds > 0.5 ? 'Birds singing everywhere' : 'Birds singing']);
  if (b.hushed) out.push([0.95, 'The birds had gone quiet. All of them']);
  return out.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

export const LISTEN_TEXT = {
  /** The log's line: up to three things that stand out, then what's all round. */
  listened: (w: Who, things: string[]) => `${w.name} stood still and listened. ${things.length ? things.map((t) => `${t}.`).join(' ') : 'Nothing at all. It was very still.'}`,
  /** One thing heard from somewhere. */
  heard: (h: Heard) => `${SOUND_WORDS[h.kind].line(h)}, ${wayWords(h)}${h.dir < 0 ? '' : `, ${farWords(h.dist)}`}`,
};
