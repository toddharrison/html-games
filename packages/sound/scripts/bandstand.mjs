// Bandstand's releases (the DAW plugin, ../plugin): what a release is called and says, which one is the
// newest, its Windows build fetched for a game's composer kit, and whether the plugin has changed since.
// Plain JavaScript with nothing imported but Node, so the plugin's workflow runs it on any runner.
//
//   node packages/sound/scripts/bandstand.mjs check bandstand-v0.2.1   is this tag ready to release?
//   node packages/sound/scripts/bandstand.mjs title 0.2.1              the release's title
//   node packages/sound/scripts/bandstand.mjs notes 0.2.1              the release's notes
//   node packages/sound/scripts/bandstand.mjs status                   the newest release, and what has changed since
//
// A release is made by the workflow (.github/workflows/plugin.yml) when a tag `bandstand-vX.Y.Z` is
// pushed: see "Releasing" in ../plugin/README.md.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const repo = resolve(import.meta.dirname, '../../..');
const plugin = join(repo, 'packages/sound/plugin');
const TAG = /^bandstand-v(\d+\.\d+\.\d+)$/;
/** What a build is made from: the workflow's own paths. A change to any of them is a different plugin. */
const SOURCES = ['packages/sound/plugin', 'games/*/band/*', ':(exclude)*.md'];

const run = (cmd, args, o = {}) => execFileSync(cmd, args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o }).trim();

/** The version the plugin is built as: `project(Bandstand VERSION x.y.z` in its CMakeLists. */
export function builtVersion() {
  const found = /project\(\s*Bandstand\s+VERSION\s+(\d+\.\d+\.\d+)/.exec(readFileSync(join(plugin, 'CMakeLists.txt'), 'utf8'));
  if (!found) throw new Error('no `project(Bandstand VERSION x.y.z` in packages/sound/plugin/CMakeLists.txt');
  return found[1];
}

/**
 * What RELEASES.md says of a version: its headline (after the colon in `## 0.2.1: ...`, if it has one)
 * and its lines, with what stands above the first version as the words every release opens with.
 */
export function written(version, text = readFileSync(join(plugin, 'RELEASES.md'), 'utf8')) {
  const parts = text.split(/^## /m);
  const about = parts[0].replace(/^# .*$/m, '').replace(/<!--[\s\S]*?-->/g, '').trim();
  for (const part of parts.slice(1)) {
    const [head, ...lines] = part.split('\n');
    const [, v, headline] = /^(\d+\.\d+\.\d+)(?::\s*(.*))?$/.exec(head.trim()) ?? [];
    if (v === version) return { about, headline: headline?.trim() ?? '', changes: lines.join('\n').trim() };
  }
  return null;
}

export function releaseTitle(version) {
  const { headline } = written(version) ?? {};
  return `Bandstand ${version}${headline ? `: ${headline}` : ''}`;
}

/** A release's notes: what Bandstand is, what is new in this one, and how to install the two files attached. */
export function releaseNotes(version) {
  const said = written(version);
  if (!said?.changes) throw new Error(`packages/sound/plugin/RELEASES.md has nothing under "## ${version}"`);
  return [
    said.about,
    `## New in ${version}`,
    said.changes,
    '## Installing',
    [
      `- **Windows:** unzip \`Bandstand-${version}-Windows-VST3.zip\`, copy the \`Bandstand.vst3\` folder into \`C:\\Program Files\\Common Files\\VST3\`, and have the DAW rescan its plugins.`,
      `- **macOS:** unzip \`Bandstand-${version}-macOS.zip\`, and copy \`Bandstand.vst3\` into \`~/Library/Audio/Plug-Ins/VST3\` and \`Bandstand.component\` into \`~/Library/Audio/Plug-Ins/Components\`. The build isn't signed, so clear its quarantine once in Terminal: \`xattr -dr com.apple.quarantine ~/Library/Audio/Plug-Ins/VST3/Bandstand.vst3 ~/Library/Audio/Plug-Ins/Components/Bandstand.component\`. Then restart the DAW.`,
    ].join('\n'),
    // A link where the workflow says which repository this is; the path alone anywhere else.
    process.env.GITHUB_REPOSITORY
      ? `How to use it is in the [plugin's README](${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY}/blob/main/packages/sound/plugin/README.md).`
      : "How to use it is in the plugin's README (`packages/sound/plugin/README.md`).",
  ].join('\n\n');
}

/** Why a tag can't be released as it stands (nothing: it can). */
export function unready(tag) {
  const version = TAG.exec(tag)?.[1];
  if (!version) return [`"${tag}" is not a release tag: bandstand-vX.Y.Z`];
  const why = [];
  const built = builtVersion();
  if (built !== version) why.push(`the plugin is built as ${built} (packages/sound/plugin/CMakeLists.txt), not ${version}`);
  if (!written(version)?.changes) why.push(`packages/sound/plugin/RELEASES.md has nothing under "## ${version}"`);
  return why;
}

const newestFirst = (a, b) => {
  const [x, y] = [a, b].map((t) => TAG.exec(t)[1].split('.').map(Number));
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2];
};

/** The newest release's tag, as GitHub has it (drafts left out); with `local`, as this clone's tags have it. */
export function newestRelease({ local = false } = {}) {
  const tags = local
    ? run('git', ['tag', '-l', 'bandstand-v*']).split('\n')
    : JSON.parse(run('gh', ['release', 'list', '--limit', '200', '--json', 'tagName,isDraft']))
        .filter((r) => !r.isDraft)
        .map((r) => r.tagName);
  return tags.filter((t) => TAG.test(t)).sort(newestFirst)[0] ?? null;
}

/**
 * The newest release's Windows plugin, downloaded into `into/<tag>` (once: a tag already there is used
 * as it is). Needs `gh`, signed in. Gives the tag and the path of its `Bandstand.vst3`.
 */
export function fetchWindowsPlugin(into) {
  const tag = newestRelease();
  if (!tag) throw new Error('no Bandstand release on GitHub');
  const dir = join(into, tag);
  const path = join(dir, 'Bandstand.vst3');
  if (!existsSync(path)) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const zip = `Bandstand-${TAG.exec(tag)[1]}-Windows-VST3.zip`;
    run('gh', ['release', 'download', tag, '--pattern', zip, '--dir', dir]);
    run('unzip', ['-q', join(dir, zip), '-d', dir]);
    rmSync(join(dir, zip));
    if (!existsSync(path)) throw new Error(`${zip} of ${tag} has no Bandstand.vst3 in it`);
  }
  return { tag, path };
}

/**
 * The files a build is made from that differ from a release's, in this folder as it stands (uncommitted
 * changes too). Empty: the release is what would be built now. Null: this clone doesn't have the tag.
 */
export function changedSince(tag) {
  try {
    run('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`]);
  } catch {
    return null;
  }
  const changed = run('git', ['diff', '--name-only', tag, '--', ...SOURCES]);
  return changed ? changed.split('\n') : [];
}

/** A line or two for whoever is about to hand a build to someone: whether the release is behind the source. */
export function behindLines(tag) {
  const changed = changedSince(tag);
  if (changed === null) return [`Can't tell whether Bandstand has changed since ${tag}: this clone doesn't have the tag (git fetch --tags).`];
  if (!changed.length) return [];
  const shown = changed.slice(0, 6).join(', ');
  return [
    `Bandstand has changed since ${tag}: ${shown}${changed.length > 6 ? `, and ${changed.length - 6} more` : ''}.`,
    'The released plugin is behind the games: a release is owed (packages/sound/plugin/README.md, "Releasing").',
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [command, arg] = process.argv.slice(2);
  if (command === 'check') {
    const why = unready(arg ?? '');
    for (const line of why) console.error(line);
    if (why.length) process.exit(1);
    console.log(`${arg}: ready (${releaseTitle(TAG.exec(arg)[1])})`);
  } else if (command === 'title') {
    console.log(releaseTitle(arg));
  } else if (command === 'notes') {
    console.log(releaseNotes(arg));
  } else if (command === 'status') {
    const tag = newestRelease({ local: true });
    console.log(`The plugin is built as ${builtVersion()}; the newest release tagged here is ${tag ?? 'none'}.`);
    const behind = tag ? behindLines(tag) : [];
    for (const line of behind) console.log(line);
    if (tag && !behind.length) console.log('Nothing a build is made from has changed since.');
  } else {
    console.log('node packages/sound/scripts/bandstand.mjs check <tag> | title <version> | notes <version> | status');
    process.exit(1);
  }
}
