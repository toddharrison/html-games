// The battle music out to a composer's DAW and back (docs/features/13-sound-desk-and-daw.md, "Out to a DAW and back").
//
//   npm run music:export [-- <out dir>]     each piece as a MIDI file to edit, with its parts listed,
//                                           the composer's guide, and the demo renders if there are any
//   npm run music:import -- <file.mid> [--piece advance]
//                                           what a file that came back changed, as notation for scores.ts
//   npm run band:parts                      band/Parts.inc, the plugin's Part menu, from the scores
//   npm run music:kit [-- [--plugin <Bandstand.vst3>] [<out.zip>]]
//                                           everything a composer needs to start, zipped to send: the
//                                           export, its renders as MP3s (ffmpeg, if there is one), the
//                                           pieces' recordings, the guide as a page, and the plugin for Windows: the newest
//                                           Bandstand release's, fetched from GitHub (needs `gh`), unless
//                                           a build is named. Says so if that release is behind the source
//
// Writes to renders/composer (git-ignored) unless told otherwise. Needs no browser: the scores and the
// sound package's exchange are plain data and arithmetic.

import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bandParts, layout, partsTable, pieceMidi, readPieceMidi, titleOf, trackName } from '@html-games/sound/music';
import { RECORDING_FILES } from '../src/audio/music/recordings.ts';
import { SCORES } from '../src/audio/music/scores.ts';

const root = resolve(import.meta.dirname, '..');
const [command, ...args] = process.argv.slice(2);
const flag = (name) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? undefined : args[at + 1];
};
const plain = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const pieces = SCORES;

/** What a piece's sheet says beside its table of parts. */
function sheet({ piece, where }) {
  const { sections, bars } = layout(piece);
  const unit = piece.beatUnit ?? 4;
  const lines = [
    `${titleOf(piece)} (${where})`,
    `${piece.beatsPerBar}/${unit} at ${piece.tempo} ${unit === 8 ? 'eighths' : 'quarters'} a minute. ${bars} bars in the file: ${sections.map((s) => `${s.name} ${s.bars > 1 ? `${s.bar + 1}-${s.bar + s.bars}` : s.bar + 1}`).join(', ')}.`,
    '',
    partsTable(piece),
    '',
    'Levels (the layers playing at each, as the fight heats up):',
    ...piece.levels.map((ids, level) => `  ${level}: ${ids.join(', ')}`),
    '',
    'While something with a theme is present:',
    ...Object.entries(piece.themes).map(([id, t]) => `  ${id}: adds ${t.layers.join(', ')}; takes out ${t.replaces.join(', ')}; holds the level at ${t.floor}${t.floor < piece.levels.length - 1 ? ' or above' : ''}`),
    '',
    'A stinger silences these layers while it plays:',
    ...Object.entries(piece.stingers).map(([id, s]) => `  ${id}: ${s.mutes.length ? s.mutes.join(', ') : 'none'}`),
  ];
  return `${lines.join('\n')}\n`;
}

/** Each piece's file and sheet into `out`, with its demo render if the music has been rendered. The renders' names. */
function writePieces(out) {
  mkdirSync(out, { recursive: true });
  const renders = [];
  for (const entry of pieces) {
    const { piece } = entry;
    writeFileSync(join(out, `${piece.id}.mid`), pieceMidi(piece));
    writeFileSync(join(out, `${piece.id}.txt`), sheet(entry));
    // What the game makes of it, to hear the layers stack: the demo run.
    const demo = join(root, 'renders/music', `${piece.id}-demo.wav`);
    if (existsSync(demo)) {
      copyFileSync(demo, join(out, `${piece.id}-as-the-game-plays-it.wav`));
      renders.push(join(out, `${piece.id}-as-the-game-plays-it.wav`));
    }
    console.log(`${join(out, piece.id)}.{mid,txt}${existsSync(demo) ? ' and the demo render' : ''}`);
  }
  if (!renders.length) console.log('No demo renders to send with them: `npm run render:music -- --demos` first, then again.');
  return renders;
}

/** The guide as a page a browser opens: it is headings, paragraphs, lists, bold, and `code`, and nothing else. */
function guidePage(markdown) {
  const inline = (s) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const body = [];
  let list = '';
  const close = () => {
    if (list) body.push(`</${list}>`);
    list = '';
  };
  for (const line of markdown.split('\n')) {
    const heading = /^(#+) (.*)$/.exec(line);
    const item = /^(-|\d+\.) (.*)$/.exec(line);
    if (item) {
      const kind = item[1] === '-' ? 'ul' : 'ol';
      if (list !== kind) {
        close();
        body.push(`<${kind}>`);
        list = kind;
      }
      body.push(`<li>${inline(item[2])}</li>`);
      continue;
    }
    close();
    if (heading) body.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
    else if (line.trim()) body.push(`<p>${inline(line)}</p>`);
  }
  close();
  const title = /^# (.*)$/m.exec(markdown)?.[1] ?? 'The music';
  const style = 'body{font:16px/1.55 Georgia,serif;max-width:46em;margin:2em auto;padding:0 1.2em;color:#222}h1,h2{font-family:Helvetica,Arial,sans-serif;line-height:1.2}h2{margin-top:2em;border-bottom:1px solid #ccc;padding-bottom:.2em}code{font:14px Consolas,Menlo,monospace;background:#f0f0f0;padding:1px 4px;border-radius:3px}li{margin:.4em 0}';
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${inline(title)}</title><style>${style}</style></head>\n<body>\n${body.join('\n')}\n</body></html>\n`;
}

if (command === 'export') {
  const out = resolve(root, plain[0] ?? 'renders/composer');
  writePieces(out);
  copyFileSync(join(root, 'docs/composer.md'), join(out, 'README.md'));
  console.log(join(out, 'README.md'));
} else if (command === 'kit') {
  // The plugin a composer is sent is a released one, so he and his DAW can tell which he has; a build named here is for trying one first.
  const { behindLines, fetchWindowsPlugin, newestRelease } = await import('@html-games/sound/tools');
  let plugin = flag('plugin');
  let release;
  if (plugin) {
    if (!existsSync(resolve(plugin))) throw new Error(`no plugin at ${resolve(plugin)}`);
    release = newestRelease({ local: true });
    console.log(`The plugin: the build at ${resolve(plugin)}, not a release's.`);
  } else {
    try {
      ({ tag: release, path: plugin } = fetchWindowsPlugin(join(root, 'renders/plugin')));
    } catch (e) {
      throw new Error(`couldn't fetch the newest Bandstand release (${String(e.stderr || e.message).trim()}). Sign in with \`gh auth login\`, or name a build: npm run music:kit -- --plugin <path to the Windows Bandstand.vst3>`);
    }
    console.log(`The plugin: ${release}, from its release.`);
  }
  const behind = release ? behindLines(release) : [];
  const zip = resolve(root, plain[0] ?? 'renders/behemoth-music-kit.zip');
  const name = basename(zip, '.zip');
  const stage = join(root, 'renders/kit', name);
  rmSync(join(root, 'renders/kit'), { recursive: true, force: true });
  // The renders as MP3s, so the kit can go by mail: they are for hearing how the layers stack, not for the mix.
  for (const wav of writePieces(stage)) {
    try {
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', wav, '-b:a', '192k', wav.replace(/\.wav$/, '.mp3')]);
      rmSync(wav);
    } catch {
      console.log(`${basename(wav)} stays a WAV: no ffmpeg to make an MP3 of it`);
    }
  }
  writeFileSync(join(stage, 'Read me first.html'), guidePage(readFileSync(join(root, 'docs/composer.md'), 'utf8')));
  // The recordings the pieces play, under the names the scores and the desk know them by.
  mkdirSync(join(stage, 'recordings'));
  for (const [file, url] of Object.entries(RECORDING_FILES)) copyFileSync(fileURLToPath(url), join(stage, 'recordings', file));
  cpSync(resolve(plugin), join(stage, 'plugin', basename(resolve(plugin))), { recursive: true });
  rmSync(zip, { force: true });
  mkdirSync(dirname(zip), { recursive: true });
  execFileSync('zip', ['-r', '-q', '-X', zip, name], { cwd: dirname(stage) });
  console.log(zip);
  // Last, where it is read.
  for (const line of behind) console.log(`\nNOTE: ${line}`);
} else if (command === 'import') {
  const file = plain[0];
  if (!file) throw new Error('which file? npm run music:import -- <file.mid> [--piece advance]');
  const wanted = flag('piece') ?? pieces.map((p) => p.piece.id).find((id) => basename(file).toLowerCase().includes(id));
  const entry = pieces.find((p) => p.piece.id === wanted);
  if (!entry) throw new Error(`which piece is ${basename(file)}? Say --piece, one of: ${pieces.map((p) => p.piece.id).join(', ')}`);
  const { piece } = entry;
  const read = readPieceMidi(new Uint8Array(readFileSync(resolve(file))), piece);

  console.log(`${titleOf(piece)}, from ${basename(file)}`);
  if (read.tempo !== undefined) console.log(`\nTempo: ${read.tempo}, where the score has ${piece.tempo}.`);
  const changed = read.parts.filter((p) => p.changed && p.was);
  const fresh = read.parts.filter((p) => !p.was);
  const revoiced = read.parts.filter((p) => p.revoiced);
  const same = read.parts.filter((p) => !p.changed && !p.revoiced);
  console.log(`\n${same.length} part${same.length === 1 ? '' : 's'} as the score has ${same.length === 1 ? 'it' : 'them'}, ${changed.length} changed, ${fresh.length} new, ${revoiced.length} moved to another voice, ${read.missing.length} not in the file.`);
  for (const p of revoiced) console.log(`\n${p.name}: now ${p.voice}, was ${p.was.voice}.`);
  const show = (p) => {
    console.log(`\n${trackName(p)}${p.was ? `, gain ${p.was.gain}` : ', new: its gain and when it plays are still to be said'}: ${p.bars.length} bar${p.bars.length === 1 ? '' : 's'}`);
    if (p.notation === undefined) console.log('  (not written: see the problems below)');
    else for (const bar of p.notation.split(' | ')) console.log(`  ${JSON.stringify(bar)},`);
  };
  changed.forEach(show);
  fresh.forEach(show);
  if (read.missing.length) console.log(`\nNot in the file, so left as they are: ${read.missing.join(', ')}.`);
  if (read.tidied.length) console.log(`\nPut right on the way in:\n${read.tidied.map((t) => `  ${t}`).join('\n')}`);
  if (read.problems.length) {
    console.log(`\nProblems, each needing a person:\n${read.problems.map((t) => `  ${t}`).join('\n')}`);
    process.exitCode = 1;
  }
} else if (command === 'parts') {
  const file = join(root, 'band/Parts.inc');
  writeFileSync(file, bandParts(SCORES.map((s) => s.piece), '`npm run band:parts` (games/behemoth-protocol)'));
  console.log(file);
} else {
  console.log('npm run music:export | music:import -- <file.mid> | band:parts | music:kit [-- --plugin <Bandstand.vst3>]');
  process.exitCode = 1;
}
