// The recorded sounds (docs/spec/12-sound.md, Q35): cut from public-domain field recordings, levelled, and
// written to assets/sound/ with a credit for each in assets/sound/CREDITS.md. Run by hand when the list
// changes; what it writes is checked in, so the build needs neither the network nor ffmpeg.
//
//   node scripts/sounds.mjs [--only key,key]   (needs ffmpeg; downloads the sources once to renders/sound-src/)
//
// Every source here is in the public domain: the U.S. National Park Service's sound libraries ("in the
// public domain and may be downloaded and used without limitation; please credit the National Park
// Service"), or Wikimedia Commons files marked public domain or CC0 by their authors (most of those came to
// Commons from pdsounds.org, a public-domain sound collection). Claude chose the cuts
// from spectrograms, without hearing them: each one stays a candidate until the user has approved it by ear.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeWav, mono } from '@html-games/sound';

const root = resolve(import.meta.dirname, '..');
const cache = resolve(root, 'renders/sound-src');
const out = resolve(root, 'assets/sound');
mkdirSync(cache, { recursive: true });
mkdirSync(out, { recursive: true });
const only = (process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : '').split(',').filter(Boolean);

const IMR = 'https://www.nps.gov/nps-audiovideo/legacy/mp3/imr/avElement/';
const NRI = 'https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/';
const ROMO = 'https://www.nps.gov/romo/learn/photosmultimedia/';
const YELL = 'https://www.nps.gov/yell/learn/photosmultimedia/';
const NPS = 'Public domain (U.S. National Park Service)';
const job = 'NPS / J. Job';
/** A Wikimedia Commons file its author released into the public domain. */
const commons = (path, what, by) => ({ url: `https://upload.wikimedia.org/wikipedia/commons/${path}`, what, by, licence: 'Public domain (released by its author)', page: `https://commons.wikimedia.org/wiki/File:${path.split('/').pop()}` });
const bird = (file, what) => ({ url: `${IMR}romo-${file}.mp3`, what: `${what}, Rocky Mountain National Park`, by: job, licence: NPS, page: `${ROMO}soundlibrary.htm` });

/** Where each recording comes from. */
const SOURCES = {
  stream: { url: `${IMR}romo-StreamAmbientROMO52516BlackCanyonTrailFinal1.mp3`, what: 'Stream soundscape from the Black Canyon Trail, Rocky Mountain National Park', by: job, licence: NPS, page: `${ROMO}sounds-ambient-soundscapes.htm` },
  dawn: { url: `${IMR}yell-YELLDawnChorus.mp3`, what: 'Dawn chorus near Mammoth Hot Springs, Yellowstone National Park', by: 'NPS / Jennifer Jerrett', licence: NPS, page: `${YELL}sounds-dawnchorus.htm` },
  thrush: bird('HETHROMO672017BierstadtLake', 'Hermit thrush song'),
  chickadee: bird('MOCHROMO6102015FernLakeTrail', 'Mountain chickadee call'),
  kinglet: bird('RCKI2ROMO672017MillCreekBasin', 'Ruby-crowned kinglet song'),
  junco: bird('GHJUROMO6222015GemLakeTrail1', 'Dark-eyed junco song'),
  swainson: bird('SWTHROMO6102015FernLakeTrail', "Swainson's thrush call and song"),
  siskin: bird('PISIROMO6222015BridalVeilFallsTrail', 'Pine siskin song'),
  tanager: bird('WETA2ROMO6222015BridalVeilFallsTrail', 'Western tanager song'),
  sparrow: bird('WCSPROMO5302017MorainePark', 'White-crowned sparrow song'),
  warbler: bird('AUWAROMO6232015GreenMountainTrail', "Audubon's warbler song"),
  vireo: bird('WAVIROMO5302017CubLakeTrail', 'Warbling vireo song'),
  jay: bird('STJA2ROMO662017HollowellPark', "Steller's jay call"),
  elk1: { url: `${IMR}yell-ElkBugle1.mp3`, what: 'Elk bugle, Yellowstone National Park', by: 'NPS', licence: NPS, page: `${YELL}sounds-elk.htm` },
  elk2: { url: `${IMR}yell-ElkBugle2.mp3`, what: 'Elk bugle, Yellowstone National Park', by: 'NPS', licence: NPS, page: `${YELL}sounds-elk.htm` },
  grizzly: { url: `${IMR}yell-YELLGrizzlyBearVocalizations20160520Android1.mp3`, what: 'Grizzly bear vocalizations (huffing, jaw popping), Yellowstone National Park', by: 'NPS / Dan Bergum', licence: NPS, page: `${YELL}grizzlysounds.htm` },
  thunder: { url: `${NRI}nri-Thunder.mp3`, what: 'Thunder', by: 'NPS Natural Sounds and Night Skies Division', licence: NPS, page: 'https://www.nps.gov/subjects/sound/sounds-thunder.htm' },
  storm1: { url: `${IMR}romo-ThunderstormAmbientROMO6716SunriseSiteFinalwav.mp3`, what: 'Thunderstorm at the Sunrise campsite, Rocky Mountain National Park', by: job, licence: NPS, page: `${ROMO}sounds-ambient-soundscapes.htm` },
  storm2: { url: `${IMR}romo-ThunderstormAmbientROMO6716SunriseSite2Final.mp3`, what: 'Thunderstorm at the Sunrise campsite (second recording), Rocky Mountain National Park', by: job, licence: NPS, page: `${ROMO}sounds-ambient-soundscapes.htm` },
  kindling: { url: `${IMR}yell-YELLMapleFire20160814T04ms3.mp3`, what: 'The Maple Fire, about 15 feet from burning lodgepole pines, Yellowstone National Park (its crackle, for a campfire)', by: 'NPS / Jennifer Jerrett', licence: NPS, page: `${YELL}sounds-fire.htm` },
  propeller: { url: `${NRI}nri-PropellerGOGA.mp3`, what: 'Propeller plane, Golden Gate National Recreation Area', by: 'NPS', licence: NPS, page: 'https://www.nps.gov/subjects/sound/sounds-propeller.htm' },
  grassfire: commons('d/d8/Dry_grass_burning_in_open_fireplace.ogg', '"Dry grass burning in open fireplace"', 'ezwa'),
  lightrain: { ...commons('b/b6/Light_Rain_Distant_Thunder_July_5th_2016.wav', '"Light Rain Distant Thunder July 5th 2016" (a light rain in the Midwest, USA)', 'kvgarlic'), licence: 'CC0 1.0' },
  rain: commons('0/0e/Rain_%281%29.ogg', '"Rain"', 'ezwa'),
  heavyrain: commons('3/3d/Rain.ogg', '"Rain" ("Recording the sound of the rain")', 'ジダネ'),
  veranda: commons('7/7c/Rain_on_a_veranda_and_t.ogg', '"Rain on a veranda and thunder"', 'ezwa'),
  tide: commons('6/60/Water_over_rocks_as_tide_recedes.ogg', '"Water over rocks as tide recedes" (used for the lake shore)', 'earthcalling'),
  splashes: commons('8/83/Bathtub_water_splashes.ogg', '"Bathtub water splashes" (used for fish thrashing in the shallows)', 'gradha'),
  gravel: commons('a/a3/Assorted_gravel_rock_and_stones.ogg', '"Assorted Gravel Rock and Stones"', 'stephan'),
  twig: commons('1/1f/Snapping_twig.ogg', '"Snapping twig"', 'stephan'),
  track: commons('0/00/Forest_track_3.ogg', '"Forest Track 3" (footsteps on a forest track; used for something big moving in the brush)', 'tball74'),
  bumblebee: commons('c/ca/Bombus_buzz.ogg', '"Bombus buzz" (a bumblebee; used for flies)', 'Mysid'),
};

const HP = 'highpass=f=1400';
/** A phrase of birdsong: a little room before and after it. */
const song = (src, at, len) => ({ key: 'bird', src, from: at - 0.12, dur: len + 0.4, af: HP, fade: [0.08, 0.25] });

/**
 * The cuts. `key` is what the game plays it as (platform/samples.ts); several with one key are variants.
 * `loop` ones are held sounds (levelled by loudness, no fades: the game folds the ends together); the rest
 * play once (levelled by peak, faded in and out).
 */
const CLIPS = [
  // Water.
  { key: 'stream', src: 'stream', from: 64, dur: 13, af: 'highpass=f=110', loop: true },
  // Birds: a dawn chorus to hold under the rest, and single phrases.
  { key: 'chorus', src: 'dawn', from: 2, dur: 20, af: 'highpass=f=1200', loop: true },
  song('thrush', 21.4, 0.78), song('thrush', 5.9, 0.76), song('thrush', 13.52, 1.08),
  song('chickadee', 2.5, 1.4), song('chickadee', 16.62, 0.74),
  song('kinglet', 85.68, 4.82), song('kinglet', 23.96, 0.98),
  song('junco', 27.02, 1.72), song('junco', 22.86, 1.56),
  song('swainson', 53.7, 1.1),
  song('siskin', 27.8, 1.5), song('siskin', 55.66, 2.7),
  song('tanager', 99.26, 1.72), song('tanager', 35.12, 0.78),
  song('sparrow', 22.74, 1.94), song('sparrow', 32.8, 1.78),
  song('warbler', 48.56, 1.6), song('warbler', 39.0, 1.42),
  song('vireo', 80.78, 1.6), song('vireo', 133.34, 2.84),
  // Animals.
  { key: 'jay', src: 'jay', from: 17.2, dur: 0.85, af: 'highpass=f=900', fade: [0.05, 0.15] },
  { key: 'jay', src: 'jay', from: 12.38, dur: 0.8, af: 'highpass=f=900', fade: [0.05, 0.15] },
  { key: 'jay', src: 'jay', from: 24.02, dur: 0.8, af: 'highpass=f=900', fade: [0.05, 0.15] },
  { key: 'bugle', src: 'elk2', from: 1.8, dur: 4.0, af: 'highpass=f=250', fade: [0.15, 0.5] },
  { key: 'bugle', src: 'elk2', from: 12.3, dur: 4.8, af: 'highpass=f=250', fade: [0.15, 0.5] },
  { key: 'bugle', src: 'elk1', from: 2.1, dur: 7.6, af: 'highpass=f=250', fade: [0.15, 0.6] },
  // Something big in the brush: heavy steps and twigs snapping; and now and then the bear itself.
  { key: 'bear', src: 'track', from: 0.2, dur: 2.2, af: 'highpass=f=150', fade: [0.05, 0.25] },
  { key: 'bear', src: 'track', from: 2.5, dur: 2.3, af: 'highpass=f=150', fade: [0.05, 0.25] },
  { key: 'bear', src: 'twig', from: 0.27, dur: 0.45, af: 'highpass=f=200', fade: [0.005, 0.2] },
  { key: 'bear', src: 'twig', from: 1.81, dur: 0.45, af: 'highpass=f=200', fade: [0.005, 0.2] },
  { key: 'bear', src: 'twig', from: 3.33, dur: 0.5, af: 'highpass=f=200', fade: [0.005, 0.2] },
  { key: 'growl', src: 'grizzly', from: 41.3, dur: 5.5, af: 'highpass=f=70', fade: [0.1, 0.5] },
  { key: 'growl', src: 'grizzly', from: 32.9, dur: 3.4, af: 'highpass=f=70', fade: [0.1, 0.4] },
  { key: 'growl', src: 'grizzly', from: 16.25, dur: 3.8, af: 'highpass=f=70', fade: [0.1, 0.4] },
  { key: 'rockfall', src: 'gravel', from: 40.7, dur: 2.9, af: 'highpass=f=200', fade: [0.05, 0.5] },
  { key: 'rockfall', src: 'gravel', from: 16.3, dur: 2.4, af: 'highpass=f=200', fade: [0.05, 0.5] },
  { key: 'rockfall', src: 'gravel', from: 25.3, dur: 2.7, af: 'highpass=f=200', fade: [0.05, 0.5] },
  { key: 'splash', src: 'splashes', from: 24.9, dur: 1.4, af: 'highpass=f=200', fade: [0.03, 0.35] },
  { key: 'splash', src: 'splashes', from: 20.75, dur: 1.2, af: 'highpass=f=200', fade: [0.03, 0.35] },
  { key: 'splash', src: 'splashes', from: 6.6, dur: 1.4, af: 'highpass=f=200', fade: [0.03, 0.35] },
  // Thunder: close (a clap and its roll), and far off (darker).
  { key: 'thunder', src: 'thunder', from: 2.2, dur: 22, af: 'highpass=f=30', fade: [0.02, 7], low: true },
  { key: 'thunder', src: 'storm1', from: 1384.2, dur: 22, af: 'highpass=f=30', fade: [0.05, 7], low: true },
  { key: 'rumble', src: 'storm2', from: 507.2, dur: 18, af: 'highpass=f=30,lowpass=f=1500', fade: [0.2, 6], low: true },
  { key: 'rumble', src: 'storm2', from: 654.5, dur: 18, af: 'highpass=f=30,lowpass=f=1500', fade: [0.2, 6], low: true },
  { key: 'rumble', src: 'storm2', from: 354.3, dur: 20, af: 'highpass=f=30,lowpass=f=1500', fade: [0.2, 6], low: true },
  // A fire: its flames, and its crackle.
  { key: 'fire', src: 'grassfire', from: 1.5, dur: 20, af: 'highpass=f=120', loop: true },
  { key: 'crackle', src: 'kindling', from: 40, dur: 15, af: 'highpass=f=800', loop: true },
  // Rain: light, steady, and heavy; on a roof; and with drops landing close (under trees).
  { key: 'drizzle', src: 'lightrain', from: 46, dur: 14, af: 'highpass=f=250', loop: true },
  { key: 'rain', src: 'rain', from: 16, dur: 14, af: 'highpass=f=300', loop: true },
  { key: 'downpour', src: 'heavyrain', from: 0.8, dur: 9.2, af: 'highpass=f=150', loop: true },
  { key: 'rain-roof', src: 'veranda', from: 0.8, dur: 11.6, af: 'highpass=f=150', loop: true },
  { key: 'rain-leaves', src: 'lightrain', from: 76, dur: 14, af: 'highpass=f=400', loop: true },
  // The lake's shore.
  { key: 'lake', src: 'tide', from: 3.2, dur: 16, af: 'highpass=f=120', loop: true },
  // Flies (a bumblebee stands in), and the search aircraft.
  { key: 'flies', src: 'bumblebee', from: 4.15, dur: 5.1, af: 'highpass=f=140', loop: true },
  { key: 'plane', src: 'propeller', from: 0.5, dur: 7.3, af: 'highpass=f=60', loop: true },
];

const ff = (...a) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a]);
const fetched = (id) => {
  const s = SOURCES[id];
  const file = resolve(cache, `${id}.${s.url.split('.').pop()}`);
  if (!existsSync(file) || statSync(file).size < 1000) {
    console.log(`fetching ${s.url}`);
    execFileSync('curl', ['-s', '-L', '-m', '300', '-A', 'sound-library-fetch/1.0', '-o', file, s.url]);
  }
  return file;
};

// Clear what this script wrote last time (the files CREDITS.md lists), so a clip dropped from the list
// doesn't linger. A recording someone put there by hand is left alone.
const credits = resolve(out, 'CREDITS.md');
const before = existsSync(credits) ? [...readFileSync(credits, 'utf8').matchAll(/^\| `([^`]+)` \|/gm)].map((m) => m[1]) : [];
if (!only.length) for (const f of readdirSync(out)) if (before.includes(f)) rmSync(resolve(out, f));

const count = {};
const rows = [];
let bytes = 0;
for (const c of CLIPS) {
  const n = (count[c.key] = (count[c.key] ?? 0) + 1);
  const name = `${c.key}-${n}.mp3`;
  const s = SOURCES[c.src];
  rows.push(`| \`${name}\` | ${s.what} | ${s.by} | ${s.licence} | [source](${s.page}) | ${c.from.toFixed(2)} s, ${c.dur.toFixed(2)} s long${c.loop ? ', looped' : ''}; ${c.af} |`);
  if (only.length && !only.includes(c.key)) continue;
  const src = fetched(c.src);
  const tmp = resolve(cache, '_cut.wav');
  const fades = c.loop ? '' : `,afade=t=in:d=${c.fade[0]},afade=t=out:st=${(c.dur - c.fade[1]).toFixed(3)}:d=${c.fade[1]}`;
  ff('-ss', String(c.from), '-t', String(c.dur), '-i', src, '-ac', '1', '-ar', '44100', '-af', `${c.af}${fades}`, tmp);
  const x = mono(decodeWav(readFileSync(tmp)));
  let peak = 0;
  let sum = 0;
  for (const v of x) {
    peak = Math.max(peak, Math.abs(v));
    sum += v * v;
  }
  const rms = Math.sqrt(sum / x.length);
  // Held sounds to the same loudness (-24 dB RMS), with the rare loud moment (one big drop, one pop) held
  // to 18 dB over that so it doesn't come round like a clock; the rest to the same peak (-3 dB).
  const gain = c.loop ? 0.063 / rms : 0.7 / peak;
  const file = resolve(out, name);
  ff('-i', tmp, '-af', `volume=${gain.toFixed(4)}${c.loop ? ',alimiter=limit=0.5:attack=2:release=40:level=false' : ''}`, '-ar', c.low ? '22050' : '44100', '-c:a', 'libmp3lame', '-q:a', c.low ? '7' : '6', file);
  bytes += statSync(file).size;
  console.log(`${name.padEnd(18)} ${(statSync(file).size / 1024).toFixed(0).padStart(4)} KB${c.loop ? '  looped' : ''}`);
}
rmSync(resolve(cache, '_cut.wav'), { force: true });
console.log(`${(bytes / 1024).toFixed(0)} KB written`);

writeFileSync(
  credits,
  `# Recorded sounds: sources and licences

Every recording here is in the public domain. Most are from the U.S. National Park Service's sound
libraries ([Rocky Mountain](${ROMO}soundlibrary.htm), [Yellowstone](${YELL}soundlibrary.htm), and the
[Natural Sounds gallery](https://www.nps.gov/subjects/sound/gallery.htm)), which say: "in the public domain
and may be downloaded and used without limitation; however, please credit the National Park Service where
appropriate." The rest are Wikimedia Commons files their authors released into the public domain or under CC0.

This file is written by \`scripts/sounds.mjs\`, which holds the list and makes the cuts: change it there.
A file named \`<key>-<n>.mp3\` plays as \`<key>\` in the game (\`src/platform/samples.ts\`); several are
variants picked at random. Each is mono, cut and levelled from its source as the last column says, and
otherwise unchanged. The game's birds and animals aren't named for species: these are stand-ins by sound.

| File | What it is | Recorded by | Licence | Source | The cut |
|---|---|---|---|---|---|
${rows.join('\n')}
`,
);
