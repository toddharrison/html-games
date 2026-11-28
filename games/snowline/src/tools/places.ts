// The interesting places in a valley (set pieces, landforms, forest history, dens, trails, and the places
// worth standing to listen: a steep stream, the lakeshore, the aspens, open meadow), each moved to the
// nearest tile the survivor can stand on. For the scripts that screenshot and record them
// (scripts/places.ts) and the debug panel's "jump to" list.

import { F, FLAG, T } from '../content/terrain.ts';
import { passableAt, type World } from '../sim/world.ts';

export interface Place {
  name: string;
  x: number;
  y: number;
}

export function interestingPlaces(w: World): Place[] {
  const S = w.size;
  const at = (x: number, y: number) => y * S + x;

  const standable = (x: number, y: number): { x: number; y: number } | null => {
    for (let r = 0; r < 12; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const px = x + dx;
          const py = y + dy;
          if (px < 2 || py < 2 || px >= S - 2 || py >= S - 2) continue;
          if (passableAt(w, at(px, py))) return { x: px, y: py };
        }
    return null;
  };

  /** The tile whose 9×9 neighbourhood scores highest on `score`, among tiles where `ok` holds. */
  const best = (score: (i: number) => number, ok: (i: number) => boolean = () => true): { x: number; y: number } | null => {
    let top = -Infinity;
    let pick: { x: number; y: number } | null = null;
    for (let y = 6; y < S - 6; y += 2)
      for (let x = 6; x < S - 6; x += 2) {
        if (!ok(at(x, y))) continue;
        let s = 0;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) s += score(at(x + dx, y + dy));
        if (s > top) [top, pick] = [s, { x, y }];
      }
    return pick;
  };

  const places: Place[] = [];
  const add = (name: string, p: { x: number; y: number } | null | undefined) => {
    const s = p && standable(p.x, p.y);
    if (s) places.push({ name, ...s });
  };

  add('crash', w.crash);
  add('overhang', w.overhang.shelter);
  const berries = w.patches.find((p) => p.role === 'safe');
  if (berries) add('berries', { x: berries.center.x, y: berries.center.y + 2 });
  add('spark-outcrop', w.sparkOutcrop);
  add('stream-mouth', w.mouth);
  add('wreck-tail', { x: w.wreck.x, y: w.wreck.y + 3 });
  add('knoll', w.knoll);
  // A glacier's toe: snow beside ground, lowest.
  add('glacier-toe', best((i) => (w.terrain[i] === T.snow ? 1 : 0) - w.elev[i]! / 200, (i) => w.terrain[i] !== T.snow && w.terrain[i - 2] === T.snow));
  // An island: the land tile with the most lake water round it.
  add('island', best((i) => (w.water[i] === 1 ? 1 : 0), (i) => w.water[i] === 0 && passableAt(w, i)));
  add('glacier', best((i) => (w.flags[i]! & FLAG.glacier ? 1 : 0)));
  add('burn', best((i) => (w.age[i]! > 0 && w.age[i]! < 25 ? 1 : 0), (i) => w.age[i]! > 0 && w.age[i]! < 25));
  add('thicket-edge', best((i) => (w.feature[i] === F.thicket ? 1 : 0), (i) => passableAt(w, i)));
  add('old-growth', best((i) => (w.age[i] === 255 && w.feature[i] === F.conifer ? 1 : 0)));
  add('treeline', best((i) => (w.terrain[i] === T.scrub ? 1 : 0) + (w.feature[i] === F.stunted ? 1 : 0) + (w.terrain[i] === T.forest ? 0.6 : 0)));
  add('talus', best((i) => (w.terrain[i] === T.talus || w.terrain[i] === T.scree ? 1 : 0) + (w.terrain[i] === T.cliff ? 0.5 : 0)));
  add('marsh', best((i) => (w.terrain[i] === T.marsh ? 1 : 0)));
  add('avalanche', best((i) => (w.flags[i]! & FLAG.avalanche ? 1 : 0)));
  add('game-trail', best((i) => (w.trails[i] ? 1 : 0), (i) => w.trails[i] !== 0));
  // Places to stand and listen.
  add('aspens', best((i) => (w.feature[i] === F.aspen ? 1 : 0), (i) => passableAt(w, i)));
  add('lake-shore', best((i) => (w.terrain[i] === T.shallows && w.water[i] === 1 ? 1 : 0), (i) => passableAt(w, i) && w.terrain[i] !== T.shallows && w.terrain[i] !== T.stream));
  add('open-meadow', best((i) => (w.terrain[i] === T.meadow && w.feature[i] === F.none ? 1 : 0) - (w.terrain[i] === T.stream || w.terrain[i] === T.shallows ? 3 : 0), (i) => w.terrain[i] === T.meadow));
  // Beside the steepest run of stream: the most drop between stream tiles close by.
  let steep: { x: number; y: number } | null = null;
  let most = -1;
  for (let y = 3; y < S - 3; y++)
    for (let x = 3; x < S - 3; x++) {
      if (w.terrain[at(x, y)] !== T.stream) continue;
      let lo = 255;
      let hi = 0;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const j = at(x + dx, y + dy);
          if (w.terrain[j] !== T.stream) continue;
          lo = Math.min(lo, w.elev[j]!);
          hi = Math.max(hi, w.elev[j]!);
        }
      if (hi - lo > most) [most, steep] = [hi - lo, { x, y }];
    }
  add('steep-stream', steep);
  const dens = new Map<number, { x: number; y: number }>();
  for (let i = 0; i < S * S; i++) if (w.feature[i] === F.den && !dens.has(w.data[i]!)) dens.set(w.data[i]!, { x: i % S, y: Math.floor(i / S) });
  // The survivor stands a little below a den or landmark, so it isn't hidden behind them.
  for (const [kind, p] of [...dens].sort((a, b) => a[0] - b[0])) add(`den-${kind}`, { x: p.x, y: p.y + 2 });
  const seen = new Set<string>();
  for (const l of w.landmarks) if (!seen.has(l.kind)) (seen.add(l.kind), add(`landmark-${l.kind}`, { x: l.x, y: l.y + 2 }));
  return places;
}
