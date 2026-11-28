// Listen (docs/spec/12-sound.md): the kid stands still for two minutes and notes what they hear, the
// loudest things that stand out first (one of each kind), then what's all round. The same hearing the
// audio plays and the captions show, so it's the way to hear the valley's clues without sound.

import { who } from '../content/messages.ts';
import { bedLines, LISTEN_TEXT } from '../content/soundText.ts';
import type { ActionDef } from './actionKit.ts';
import { hear, type Heard } from './hearing.ts';
import { say } from './log.ts';
import type { GameState } from './state.ts';
import { idx, type World } from './world.ts';

/** At most this many things heard from somewhere, and this many in all. */
const MOST_SOURCES = 3;
const MOST = 4;

/** What Listen would write now: the things that stand out, in order. */
export function listenLines(s: GameState, w: World): string[] {
  const h = hear(s, w);
  const picked: Heard[] = [];
  for (const x of h.sources) {
    if (!x.clear || picked.some((p) => p.kind === x.kind)) continue;
    picked.push(x);
    if (picked.length === MOST_SOURCES) break;
  }
  const lines = picked.map((x) => LISTEN_TEXT.heard(x));
  for (const b of bedLines(h.beds)) {
    if (lines.length >= MOST) break;
    lines.push(b);
  }
  return lines;
}

export const LISTEN_ACTIONS: ActionDef[] = [
  {
    id: 'listen',
    offer: (s, _w, t) => (t === idx(s.player.x, s.player.y) ? 'Listen' : null),
    minutes: 2,
    done: (s, w, _t, ev) => {
      s.memory.listened = (s.memory.listened ?? 0) + 1;
      say(s, LISTEN_TEXT.listened(who(s.protagonist), listenLines(s, w)), ev);
    },
  },
];
