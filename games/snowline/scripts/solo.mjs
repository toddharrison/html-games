// Each sound on its own (docs/spec/12-sound.md): hearings made up by hand, one thing at a time with nothing
// behind it, for the user to go through by ear before the sounds are heard together. `npm run listen --
// --solo` renders them into renders/listen/solo/ with a page to play them from (index.html). Each says
// whether it's a recording or synthesized, and whether it's new or changed since the user last heard it.

export const BEDS = { wind: 0, conifer: 0, aspen: 0, bare: 0, open: 1, exposed: 0, rain: 0, surface: 'open', snowing: false, drip: 0, whine: 0, crickets: 0, temp: 15, birds: 0, hushed: false, thunder: 0, thunderNear: false, softened: 0 };
const beds = (o) => ({ sources: [], beds: { ...BEDS, ...o } });
/** One source: right here unless given a way (0 north, clockwise) and a distance in tiles. */
const one = (kind, level, o = {}) => ({ sources: [{ kind, dir: -1, x: 0, y: 0, dist: 1, level, muffle: 0, dull: 0, rough: 0, clear: true, ...o }], beds: { ...BEDS } });
const forest = { conifer: 0.7, open: 0.3 };
const aspens = { aspen: 0.6, conifer: 0.1, open: 0.3 };

export const SOLO = [
  // Water.
  { group: 'Water', name: 'stream-slow', about: 'Recording (approved). A slow stream at your feet.', h: one('stream', 0.45, { rough: 0.1 }) },
  { name: 'stream-steep', about: 'Recording (approved). A steep stream at your feet.', h: one('stream', 0.5, { rough: 0.9 }) },
  { name: 'stream-not-far', about: 'Recording. A stream eight tiles off to the east: meant to be only just there.', h: one('stream', 0.25, { rough: 0.5, dir: 2, dist: 8 }) },
  { name: 'falls-near', about: 'Approved. A waterfall four tiles off.', h: one('falls', 0.5, { dist: 4, dir: 0 }) },
  { name: 'falls-far', about: 'Approved. The same waterfall 25 tiles off to the north.', h: one('falls', 0.2, { dist: 25, dir: 0 }) },
  { name: 'lake-calm', about: 'NEW recording (water over rocks on a shore), in place of the chirps. The lakeshore on a still day.', h: one('lake', 0.2, { dist: 2 }), seconds: 24 },
  { name: 'lake-windy', about: 'NEW recording, the same, louder. The lakeshore with a wind on it (the water only).', h: one('lake', 0.38, { dist: 2 }), seconds: 24 },
  // Wind (all synthesized and approved; only the open breeze changed).
  { group: 'Wind (synthesized; CHANGED: light winds quieter, "too strong sounding")', name: 'breeze-open', about: 'CHANGED: quieter. A light breeze in the open.', h: beds({ wind: 0.25 }), seconds: 30 },
  { name: 'breeze-conifers', about: 'CHANGED: quieter. A light breeze in evergreens.', h: beds({ wind: 0.25, ...forest }), seconds: 30 },
  { name: 'breeze-aspens', about: 'CHANGED: quieter. A light breeze in aspens in leaf.', h: beds({ wind: 0.25, ...aspens }), seconds: 30 },
  { name: 'wind-conifers', about: 'CHANGED: a little quieter. A fresh wind in evergreens.', h: beds({ wind: 0.6, ...forest }), seconds: 30 },
  { name: 'wind-aspens', about: 'CHANGED: a little quieter. A fresh wind in aspens in leaf.', h: beds({ wind: 0.6, ...aspens }), seconds: 30 },
  { name: 'gale-conifers', about: 'A gale in evergreens.', h: beds({ wind: 1.05, ...forest }), seconds: 30 },
  { name: 'gale-ridge', about: 'A gale on an open ridge.', h: beds({ wind: 1.3, exposed: 0.8 }), seconds: 30 },
  { name: 'gale-bare-aspens', about: 'A gale in bare aspens: branches knocking, a trunk creaking.', h: beds({ wind: 1.05, ...aspens, bare: 1 }), seconds: 30 },
  // Rain (no wind with it): all recordings now.
  { group: 'Rain (NEW: all recordings)', name: 'drizzle-open', about: 'NEW recording (a light rain). Drizzle in the open.', h: beds({ rain: 0.35 }), seconds: 24 },
  { name: 'rain-open', about: 'NEW recording (steady rain). Rain in the open.', h: beds({ rain: 0.7 }), seconds: 24 },
  { name: 'rain-heavy', about: 'CHANGED ("missing top pitches, sounds like we\u2019re inside"): the steady rain recording with some of the downpour under it and a bright hiss over both. A downpour in the open.', h: beds({ rain: 1 }), seconds: 24 },
  { name: 'rain-heavy-roof', about: 'The old downpour recording, kept for under a roof or the overhang, where sounding inside is right.', h: beds({ rain: 1, surface: 'shelter' }), seconds: 24 },
  { name: 'drips-rain', about: 'NEW, synthesized: steady rain in the forest with drops falling off the needles and leaves all round.', h: beds({ rain: 0.7, surface: 'canopy', drip: 1, ...forest }), seconds: 24 },
  { name: 'drips-after', about: 'NEW, synthesized: the rain has stopped, and the trees are still dripping (for about two hours after).', h: beds({ drip: 0.5, ...forest }), seconds: 24 },
  { name: 'rain-forest', about: 'NEW recordings: steady rain, duller, with drops landing close (the nearest thing found to drops on leaves).', h: beds({ rain: 0.7, surface: 'canopy', ...forest }), seconds: 24 },
  { name: 'rain-roof', about: 'NEW recording (rain on a veranda roof). Rain on a roof or an overhang over you.', h: beds({ rain: 0.7, surface: 'shelter' }), seconds: 24 },
  { name: 'rain-lake', about: 'NEW: the steady rain recording as it is (no recording of rain on water found; the chirping drops are gone).', h: beds({ rain: 0.7, surface: 'lake' }), seconds: 24 },
  // Thunder.
  { group: 'Thunder (recordings, approved)', name: 'thunder-far', about: 'A storm still hours off.', h: beds({ thunder: 0.7 }), seconds: 40 },
  { name: 'thunder-close', about: 'Lightning close by, twice.', h: beds({}), events: [{ at: 1, e: { type: 'lightning' } }, { at: 16, e: { type: 'lightning' } }], seconds: 36 },
  // Insects.
  { group: 'Insects', name: 'mosquitoes', about: 'NEW: the flies recording played higher (your idea), each coming right up and gone again. (The other recording had people talking.)', h: beds({ whine: 1 }), seconds: 24 },
  { name: 'swarm', about: 'CHANGED ("sounds like one insect not a bunch"): a cloud, seven copies at different pitches over a hum of a dozen thin whines, a few tiles off.', h: one('swarm', 0.3, { dist: 3 }) },
  { name: 'swarm-far', about: 'NEW: the warning, insects over a creek five tiles off, before you walk into them.', h: one('swarm', 0.15, { dist: 5, dir: 2 }) },
  { name: 'flies', about: 'Recording (approved), CHANGED: quieter.', h: one('flies', 0.35, { dist: 3 }), seconds: 24 },
  { name: 'crickets-warm', about: 'Synthesized (approved). Crickets on a warm night.', h: beds({ crickets: 1, temp: 18 }), seconds: 30 },
  { name: 'crickets-cold', about: 'Synthesized (approved). Crickets on a cold night.', h: beds({ crickets: 0.45, temp: 6 }), seconds: 30 },
  // Birds.
  { group: 'Birds (recordings, approved)', name: 'birds-day', about: 'Single songs, one now and then.', h: beds({ birds: 0.2 }), seconds: 40 },
  { name: 'birds-dawn', about: 'CHANGED: the dawn chorus with only a few single songs over it.', h: beds({ birds: 1 }), seconds: 30 },
  // Animals.
  { group: 'Animals', name: 'jay', about: 'Recording (approved).', h: one('jay', 0.4, { dist: 5, dir: 2 }) },
  { name: 'marmot', about: 'Synthesized (approved).', h: one('whistle', 0.4, { dist: 6, dir: 6 }) },
  { name: 'bear', about: 'NEW recordings: heavy steps on a forest track and twigs snapping, and now and then a grizzly huffing. (The elk is gone from it.)', h: one('bear', 0.4, { dist: 7, dir: 1 }), seconds: 30 },
  { name: 'elk', about: 'Recording (approved).', h: one('bugle', 0.35, { dist: 25, dir: 6 }), seconds: 40 },
  { name: 'gnawing', about: 'Synthesized (approved).', h: one('gnaw', 0.35) },
  { name: 'scurry', about: 'Synthesized (approved).', h: one('scurry', 0.35) },
  { name: 'rockfall', about: 'NEW recording (gravel and stones shifting), in place of the one you turned down.', h: one('rockfall', 0.35, { dist: 15, dir: 0 }), seconds: 30 },
  { name: 'fish-rising', about: 'Synthesized (approved).', h: one('rise', 0.35, { dist: 2 }) },
  { name: 'fish-splashing', about: 'NEW recording (water splashes). Big fish thrashing up the shallows.', h: one('splash', 0.35, { dist: 2 }) },
  // Fire, and the search aircraft.
  { group: 'Fire and the aircraft', name: 'fire', about: 'NEW recordings: a fire in an open fireplace, with the crackle of burning pine over it. A campfire beside you.', h: one('fire', 0.3), seconds: 24 },
  { name: 'aircraft-far', about: 'NEW recording (a propeller plane), dulled. The search aircraft a long way off.', h: beds({}), tune: { plane: 0.3 }, seconds: 12 },
  { name: 'aircraft-overhead', about: 'NEW recording. The search aircraft passing over.', h: beds({}), tune: { plane: 1 }, seconds: 12 },
];

/** The page to play them from. */
export function soloPage(rows) {
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const body = rows
    .map((r) => `${r.group ? `<h2>${esc(r.group)}</h2>` : ''}<div class="row"><div><b>${r.n}. ${esc(r.name)}</b><p>${esc(r.about)}</p></div><audio controls loop preload="none" src="${r.file}"></audio></div>`)
    .join('\n');
  return `<!doctype html><meta charset="utf-8"><title>Snowline: each sound on its own</title>
<style>
  body { font: 15px/1.4 system-ui, sans-serif; background: #14181c; color: #d8d4c8; max-width: 52em; margin: 2em auto; padding: 0 1em; }
  h1 { font-size: 1.3em; } h2 { font-size: 1em; margin: 1.6em 0 0.3em; color: #e0a868; }
  .row { display: flex; gap: 1em; align-items: center; justify-content: space-between; border-top: 1px solid #2a3036; padding: 0.4em 0; }
  .row p { margin: 0.1em 0 0; opacity: 0.75; } audio { flex: none; width: 20em; height: 2.2em; }
</style>
<h1>Snowline: each sound on its own</h1>
<p>One thing at a time, nothing behind it. Each loops. Starting one stops the others. Set your volume once on a loud one (gale-ridge) and leave it, so quiet ones stay quiet.</p>
${body}
<script>
  const all = [...document.querySelectorAll('audio')];
  for (const a of all) a.addEventListener('play', () => all.forEach((b) => b !== a && b.pause()));
</script>
`;
}
