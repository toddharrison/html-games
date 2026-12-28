import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import { LightPilot } from '../../src/render/light/pilot';
import { EXEMPT, MADE_ELSEWHERE } from '../../src/render/lit/exempt';
import { FAMILIES, STAGE_OPEN } from '../../src/render/lit/families';
import { BASE_FRAME, matches } from '../../src/render/lit/family';
import { LIT_POSTS, litOverlays, litPicture, litSheet, makeLitSet } from '../../src/render/lit';
import { setOnce, sheetOnce } from '../../src/render/lit/once';
import { FACES, POST_LOOKS } from '../../src/render/lit/terrain/posts';
import { fallOf, postFrame, type Post } from '../../src/render/light/streetLamps';
import { LOOKS, lookPalette } from '../../src/render/looks';
import { bootTextures, paintedTextures } from './boot';

/**
 * The proof that a battle draws only lit pictures and what is left alone on purpose (SPEC §11.5):
 * every picture a battle can draw is listed from what the code makes (every texture the boot makes,
 * frame by frame, as tests/render/boot.ts makes them, and every frame of both terrain sheets in every
 * biome and look, as `lookSheets` makes them), and each must be one of three things:
 *
 * - **lit**: a family holds a lit picture for it, and the pilot has it lit once too (what off draws);
 * - **exempt**: left as it is on purpose, with the reason said (a family's `exempt`, or `EXEMPT` in
 *   render/lit/exempt.ts for what belongs to no family). Among them are the two kinds of old
 *   picture kept on purpose (`KEPT`): the sector map's icons and the boats;
 * - **pending**: a family's `pending` names it, which passes only while `STAGE_OPEN`
 *   (render/lit/families.ts). Stage 2 closed it: no picture may wait, and any `pending` fails.
 *
 * It fails on a picture none of these, on a pattern that names nothing, on a reason left empty, and
 * on a file that makes a texture and is named neither here (`BOOT_FILES`) nor in `MADE_ELSEWHERE`.
 * It prints the count by family, the exemptions with their reasons, and the kept old pictures by
 * name. Under a coding agent Vitest hides a passing test's output:
 * `npx vitest run tests/render/litProof.test.ts --reporter=default` shows it.
 */

// The boot's painters and the pilot are Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** Who holds what no family does. */
const NOBODY = '(no family)';

/** The old pictures kept on purpose, painted by hand at boot and exempt: the sector map's icons, and the patrol boat's and the gunboat's. */
const KEPT = { 'the sector map’s icons': 'mapicons_*', 'the patrol boat': 'boat_*', 'the gunboat': 'gunboat_*' } as const;

/** The files whose textures are the boot's (tests/render/boot.ts makes them) or the terrain sheets (`lookSheets`), and so in the census. */
const BOOT_FILES = ['render/painter.ts', 'render/oldPictures/placeholder.ts', 'render/oldPictures/tileArt.ts', 'render/hulls/lance.ts', 'render/hulls/strider.ts'];

/** A pattern someone wrote, and how many pictures it named: all of them, and those with no lit picture. */
interface Claim {
  owner: string;
  kind: 'pending' | 'exempt';
  pattern: string;
  named: number;
  unlit: number;
}

const LOOKED = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => [biome, look] as const));

function census() {
  const claims: Claim[] = [
    ...FAMILIES.flatMap((f) => [
      ...f.pending.map((pattern): Claim => ({ owner: f.id, kind: 'pending', pattern, named: 0, unlit: 0 })),
      ...Object.keys(f.exempt).map((pattern): Claim => ({ owner: f.id, kind: 'exempt', pattern, named: 0, unlit: 0 })),
    ]),
    ...Object.keys(EXEMPT).map((pattern): Claim => ({ owner: NOBODY, kind: 'exempt', pattern, named: 0, unlit: 0 })),
  ];
  const counts = new Map([...FAMILIES.map((f) => f.id), NOBODY].map((id) => [id, { lit: 0, once: 0, pending: 0, exempt: 0 }]));
  /** What is wrong, each with where (a biome and look) if it is a sheet's frame: the same fault in fifteen looks is said once. */
  const faults = new Map<string, string[]>();
  const fault = (what: string, where?: string) => faults.set(what, [...(faults.get(what) ?? []), ...(where ? [where] : [])]);

  /** One picture: who has lit it (a family's id), if anyone, and whether it is lit once. */
  const judge = (key: string, frame: string | undefined, litBy: string | undefined, once: boolean, where?: string) => {
    const name = frame === undefined ? key : `${key}#${frame}`;
    const named = claims.filter((c) => matches(c.pattern, key, frame));
    for (const c of named) {
      c.named++;
      if (!litBy) c.unlit++;
    }
    if (litBy) {
      counts.get(litBy)!.lit++;
      if (once) counts.get(litBy)!.once++;
      else fault(`${name}: ${litBy} has lit it, and it has no picture lit once for quality off`, where);
      for (const c of named) {
        if (c.kind === 'exempt') fault(`${name}: ${litBy} has lit it, and ${c.owner} exempts it ('${c.pattern}'): one or the other`, where);
        else if (c.owner !== litBy) fault(`${name}: ${litBy} has lit it, and ${c.owner}'s pending names it ('${c.pattern}'): whose is it?`, where);
      }
      return;
    }
    const owners = [...new Set(named.map((c) => `${c.owner} ${c.kind}`))];
    if (owners.length === 0) fault(`${name}: no lit picture, no exemption, and no family's pending names it. Give it to a family (its \`pending\`, then a picture) or exempt it with a reason (the family's \`exempt\`, or render/lit/exempt.ts)`, where);
    else if (owners.length > 1) fault(`${name}: named more than once (${named.map((c) => `${c.owner}'s ${c.kind} '${c.pattern}'`).join(', ')}): one owner, one fate`, where);
    else counts.get(named[0]!.owner)![named[0]!.kind]++;
  };

  // Every texture the boot makes, frame by frame (its copies for the screens outside the battle aside), and both terrain sheets of every biome and look.
  const { made } = bootTextures(new LightPilot({} as HTMLCanvasElement, null), LOOKED);
  const once = setOnce(makeLitSet(), litOverlays());
  const boot = new Map<string, string>();
  for (const family of FAMILIES) for (const [key] of family.pictures?.() ?? []) boot.set(key, family.id);
  let pictures = 0;
  for (const [key, tex] of made) {
    if (key.endsWith('~outside') || /^(tiles|clumps)_/.test(key)) continue;
    const names = tex.getFrameNames();
    for (const frame of names.length ? names : [undefined]) {
      const f = frame ?? BASE_FRAME;
      judge(key, frame, litPicture(key, f) ? boot.get(key) : undefined, !!once.get(key)?.get(f));
      pictures++;
    }
  }
  let frames = 0;
  for (const [biome, look] of LOOKED) {
    const pal = lookPalette(biome, look);
    const lit = { tiles: new Map<string, string>(), clumps: new Map<string, string>() };
    for (const family of FAMILIES) {
      const given = family.sheets?.(biome, look, pal);
      for (const part of ['tiles', 'clumps'] as const) for (const name of given?.[part]?.keys() ?? []) lit[part].set(name, family.id);
    }
    const shown = sheetOnce(litSheet(biome, look));
    for (const part of ['tiles', 'clumps'] as const) {
      for (const name of made.get(`${part}_${biome}_${look.id}`)!.getFrameNames()) {
        judge(part, name, lit[part].get(name), shown[part].has(name), `${biome} ${look.id}`);
        frames++;
      }
    }
  }

  for (const c of claims) {
    if (c.named === 0) fault(`${c.owner}'s ${c.kind} pattern '${c.pattern}' names no picture the code makes: take it out, or put it right`);
    else if (c.kind === 'pending' && c.unlit === 0) fault(`${c.owner}'s pending pattern '${c.pattern}': every picture it names is lit. Take it out`);
  }
  if (!STAGE_OPEN) for (const f of FAMILIES) if (f.pending.length) fault(`${f.id} still has pending patterns, and the stage is closed (STAGE_OPEN): ${f.pending.join(', ')}`);
  return { counts, made, faults: [...faults].map(([what, where]) => (where.length ? `${what} [in ${where.length} of the looks: ${where.slice(0, 3).join(', ')}${where.length > 3 ? ', …' : ''}]` : what)), pictures, frames };
}

describe('the proof that a battle draws only lit pictures and what is left alone on purpose', { timeout: 60_000 }, () => {
  const result = census();
  const painted = paintedTextures();

  it('finds every picture a battle can draw lit (and lit once), exempt with its reason, or (while the stage is open) pending with a family', () => {
    const { counts, faults, pictures, frames } = result;
    const total = { lit: 0, once: 0, pending: 0, exempt: 0 };
    const rows = [...counts].map(([id, n]) => {
      for (const k of ['lit', 'once', 'pending', 'exempt'] as const) total[k] += n[k];
      return `  ${id.padEnd(18)}${String(n.lit).padStart(7)}${String(n.once).padStart(10)}${String(n.pending).padStart(9)}${String(n.exempt).padStart(8)}`;
    });
    const kept = Object.entries(KEPT).map(([what, pattern]) => `  ${what} (${pattern}): ${[...painted.keys()].filter((key) => matches(pattern, key)).length} textures`);
    console.log(
      [
        `Lit pictures, by family (${pictures} boot pictures; ${frames} terrain frames over every biome and look; the stage is ${STAGE_OPEN ? 'open' : 'closed'}):`,
        `  ${'family'.padEnd(18)}${'lit'.padStart(7)}${'lit once'.padStart(10)}${'pending'.padStart(9)}${'exempt'.padStart(8)}`,
        ...rows,
        `  ${'all'.padEnd(18)}${String(total.lit).padStart(7)}${String(total.once).padStart(10)}${String(total.pending).padStart(9)}${String(total.exempt).padStart(8)}`,
        'Exempt, and why:',
        ...FAMILIES.flatMap((f) => Object.entries(f.exempt).map(([pattern, why]) => `  ${pattern} (${f.id}): ${why}`)),
        ...Object.entries(EXEMPT).map(([pattern, why]) => `  ${pattern}: ${why}`),
        'Old pictures kept on purpose (painted by hand at boot, exempt):',
        ...kept,
      ].join('\n'),
    );
    // The first forty, if there are more: one missing owner can be many pictures.
    expect(faults.length, `\n${faults.slice(0, 40).join('\n')}${faults.length > 40 ? `\n… and ${faults.length - 40} more` : ''}\n`).toBe(0);
    expect(total.lit + total.pending + total.exempt).toBe(pictures + frames);
    expect(total.once).toBe(total.lit);
  });

  it('holds the stage closed: no picture may wait, and no family holds a pending pattern', () => {
    expect(STAGE_OPEN).toBe(false);
    expect(FAMILIES.filter((f) => f.pending.length).map((f) => `${f.id}: ${f.pending.join(', ')}`)).toEqual([]);
    expect([...result.counts.values()].reduce((n, c) => n + c.pending, 0)).toBe(0);
  });

  it('keeps two kinds of old picture, the sector map’s icons and the boats, painted by hand and exempt, and paints by hand nothing that is lit', () => {
    for (const [what, pattern] of Object.entries(KEPT)) {
      const keys = [...painted.keys()].filter((key) => matches(pattern, key));
      expect(keys.length, what).toBeGreaterThan(0);
      for (const key of keys) expect(litPicture(key), key).toBeUndefined();
    }
    expect([...painted.keys()].filter((key) => litPicture(key) || [...painted.get(key)!.getFrameNames()].some((f) => litPicture(key, f)))).toEqual([]);
  });

  it('counts the street lamps, a sheet the pilot makes of its own (upright, worn, and felled), and finds every frame the posts view can draw among them', () => {
    // Every post a battle can hold: each look, each way it faces, standing, and felled by a push from every side.
    const drawn = new Set<string>();
    for (const look of POST_LOOKS) {
      for (const face of FACES) {
        const post: Post = { key: 'street:0:0:e', x: 0.5, y: 0.5, z: 1, alight: 'steady', standing: true, chunk: 0, fx: 0.5, fy: 0.5, face, look, fell: null, arm: null };
        drawn.add(postFrame(post));
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [1, 2], [-2, 1], [-1, -2]] as const) drawn.add(postFrame({ ...post, standing: false, ...fallOf(face, dx, dy) }));
      }
    }
    const missing = [...drawn].filter((frame) => !litPicture(LIT_POSTS, frame));
    expect(missing, `the posts view draws frames the family does not hold: ${missing.join(', ')}`).toEqual([]);
    const frames = [...(FAMILIES.find((f) => f.id === 'posts')!.pictures!()[0]![1] as ReadonlyMap<string, unknown>).keys()];
    const count = { upright: frames.filter((f) => f.startsWith('whole.') && !f.includes('.down.')).length, worn: frames.filter((f) => !f.startsWith('whole.') && !f.includes('.down.')).length, fallen: frames.filter((f) => f.includes('.down.')).length };
    console.log(`Street lamps (${LIT_POSTS}, a sheet of the pilot's own): ${count.upright} upright, ${count.worn} worn, ${count.fallen} felled; the view can draw ${drawn.size} of them`);
    expect(count.upright).toBe(4);
    expect(count.worn).toBeGreaterThan(0);
    expect(count.fallen).toBeGreaterThan(0);
    expect(result.made.has(LIT_POSTS)).toBe(false);
  });

  it('gives a reason with every exemption', () => {
    for (const [pattern, why] of [...FAMILIES.flatMap((f) => Object.entries(f.exempt)), ...Object.entries(EXEMPT)]) expect(why.trim().length, pattern).toBeGreaterThan(10);
  });

  it('holds no key of the terrain sheets’ two names among the boot’s textures (a pattern’s `tiles#` and `clumps#` are the sheets’)', () => {
    expect(result.made.has('tiles') || result.made.has('clumps')).toBe(false);
  });

  it('names by hand every other file that makes a texture, with who handles it', () => {
    const sources = import.meta.glob<string>('../../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
    const makes = /\.createCanvas\(|\bcanvasTexture\(|\.renderTexture\(|\btextures\.create\(|\.generateTexture\(|\.addDynamicTexture\(/;
    const makers = Object.entries(sources)
      .map(([path, text]) => [path.slice(path.indexOf('/src/') + '/src/'.length), text] as const)
      .filter(([, text]) => makes.test(text))
      .map(([file]) => file);
    // The boot's own: everything these make is in the census above. Each of them makes one.
    for (const file of BOOT_FILES) expect(makers, file).toContain(file);
    expect(makers.filter((file) => !BOOT_FILES.includes(file)).sort()).toEqual(Object.keys(MADE_ELSEWHERE).sort());
    for (const [file, { makes: what, why }] of Object.entries(MADE_ELSEWHERE)) expect(what.length > 10 && why.length > 5, file).toBe(true);
  });
});
