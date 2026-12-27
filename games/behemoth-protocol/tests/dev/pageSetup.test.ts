import { afterEach, describe, expect, it, vi } from 'vitest';
import { PIECES } from '../../src/audio/music/scores';
import { bakeVoices } from '../../src/audio/music/bake';
import { apcFrom, botFrom, devSwitchesFrom, firstScreenFrom, isPractice, loadoutFrom, monolithFrom, pageParams, pageSetup, PERF_SCENE, PERF_SEED, qualityFrom, recipeFrom, trialFrom, type PageSetup } from '../../src/config';
import { paramValues } from '../../src/params';
import { hashValue } from '@html-games/core';
import type { EnemyId } from '../../src/content/enemies';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { devApc, devSappers, devSpawn } from '../../src/sim/dev';
import { applyWear, practiceRun } from '../../src/sim/practice';
import { enterMapNode } from '../../src/sim/run';
import { reachable } from '../../src/sim/sectorMap';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { SAMPLES } from '../../src/render/light/rate';
import audioSource from '../../src/audio/battleAudio.ts?raw';
import battleSource from '../../src/scenes/TopDownBattleScene.ts?raw';
import mainSource from '../../src/main.ts?raw';

/**
 * The page's setup (cleanup step 3b): the address read once into one typed object (`pageSetup`,
 * config.ts), built from the table's record, and handed down (`scenes/page.ts`). What each row reads
 * is pinned in `paramRows.test.ts`; this is what is made of the record, and where it goes.
 */

const q = (s: string) => new URLSearchParams(s);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Addresses of every kind the setup puts rows together for. */
const ADDRESSES = [
  '',
  'seed=5&god',
  'dev&bot=cautious&speed=0.5&freeze&nospawns&debug',
  'bot=aggressive',
  'perf',
  'perf&seed=5&mode=pursuit&condition=night&quality=off&bot=cautious',
  'terrain&seed=3&biome=desert&approach=urban&look=redSand&col=4&zoom=2',
  'biome=arctic&approach=none&trial=railgun&trialcount=2&depot=3',
  'approach=pass&trial=railgun',
  'quality=low&lightrate=half&lightratecheck=slow&lightcheck=software',
  'chassis=carrier&addons=all&trailer=missilePod,-&deck=hunterBay,-,missilePod&weapons=turret:heavyLaser&shells=turret:ap&bindings=prow:auto&grades=reactor:3&mods=turret.traverse:2',
  'mode=pursuit&lead=12&monolith=1.5&battery=0&bays=6&rocket=8',
  'lead=0',
  'apc=drop&apcload=sappers,infantry/jumpTroops',
  'apc=run',
  'apcload=sappers',
  'summary=endless&commend=skirtChaser',
  'event',
  'map=2',
  'objective=3&directive=decapitation',
  'endless=4&survivor=2&survivors=3',
  'exit=100&train=engine,gun',
  'record=all&commend=skirtChaser,-deepStrike&locks=open',
  'lamps=traffic:on,hull:off&sun=noon&fire=ahead,plasma',
  'music=arctic&heat=0.6&desk&bake=legno,timpani&latency=interactive&rate=32000&contexts=one',
  'immobilize=5&cookoff=10',
];

describe("the page's setup (config.ts pageSetup)", () => {
  it('is built from params of its own: no window, no address read', () => {
    expect(typeof window).toBe('undefined');
    const setup = pageSetup(q('seed=5&god'));
    expect(setup.values).toStrictEqual(paramValues(q('seed=5&god')));
    expect(setup.values.seed).toBe(5);
    expect(setup.switches.god).toBe(true);
  });

  it("holds the table's record of the params as the game reads them (through pageParams), every key of it", () => {
    for (const s of ADDRESSES) {
      const setup = pageSetup(q(s));
      expect(setup.values, s).toStrictEqual(paramValues(pageParams(q(s))));
      expect(Object.keys(setup.values), s).toEqual(Object.keys(paramValues(q(''))));
    }
    // The params handed in are left as they were.
    const p = q('perf&quality=off');
    pageSetup(p);
    expect(p.toString()).toBe('perf=&quality=off');
  });

  it('a practice run is a practice param in the address, whatever its value: not read off the record', () => {
    const cases: [string, boolean][] = [
      ['', false],
      ['seed=3', true],
      ['seed', true],
      ['seed=', true],
      // The record reads as the empty address's; it is a practice run all the same.
      ['sun=kazoo', true],
      ['look=kazoo', false],
      ['exit=100', false],
      ['dev&bot=standard&god&freeze&debug&speed=2', false],
      ['record=all&commend=skirtChaser&locks=open&survivors=3', false],
      ['quality=low&lightrate=half&music=off&res=480&attract=lance', false],
      ['terrain', false],
      ['dev', false],
      ['perf', true],
      ['record=fresh&mode=chase', true],
    ];
    for (const [s, practice] of cases) {
      expect(pageSetup(q(s)).practice, s).toBe(practice);
      expect(isPractice(q(s)), s).toBe(practice);
    }
    expect(paramValues(q('sun=kazoo'))).toStrictEqual(paramValues(q('')));
  });

  it('the dev console is on in the dev server, and elsewhere only with ?dev', () => {
    // The tests run as the dev server does.
    for (const s of ['', 'dev', 'seed=3']) expect(pageSetup(q(s)).dev, s).toBe(true);
    vi.stubEnv('DEV', false);
    for (const [s, dev] of [['', false], ['dev', true], ['dev=', true], ['dev=0', true], ['devx', false], ['seed=3&god', false], ['seed=3&dev', true], ['perf', false], ['terrain', false]] as const) expect(pageSetup(q(s)).dev, s).toBe(dev);
  });

  it('the bot is read only with the dev console on, or on the performance report\'s page', () => {
    vi.stubEnv('DEV', false);
    for (const [s, bot] of [['', null], ['bot=cautious', null], ['dev&bot=cautious', 'cautious'], ['dev&bot=kazoo', null], ['dev', null], ['perf', 'standard'], ['perf&bot=aggressive', 'aggressive']] as const) expect(pageSetup(q(s)).bot, s).toBe(bot);
    vi.unstubAllEnvs();
    expect(pageSetup(q('bot=cautious')).bot).toBe('cautious');
  });

  it('?terrain is the terrain preview: read off the record, and the first screen', () => {
    for (const s of ['terrain', 'terrain=1', 'terrain&seed=3&biome=desert']) {
      const setup = pageSetup(q(s));
      expect(setup.values.terrain, s).toBe(true);
      expect(setup.firstScreen, s).toBe('screen');
    }
    expect(pageSetup(q('seed=3')).values.terrain).toBe(false);
  });

  it('?perf alone is the standard scene, made as the page makes its own: the bot driving, god on, a practice run', () => {
    const setup = pageSetup(q('perf'));
    expect(setup.values).toMatchObject({ perf: true, seed: PERF_SEED, mode: 'assault', threat: 12, biome: 'temperate', bot: 'standard', god: true, discoveries: 'fresh', record: 'fresh', quality: null });
    expect(setup.perfScene).toBe(PERF_SCENE);
    expect(PERF_SCENE).toBe('seed=3&mode=assault&threat=12&biome=temperate&bot=standard&god&discoveries=fresh&record=fresh');
    expect(setup).toMatchObject({ practice: true, firstScreen: 'battle', quality: 'full', bot: 'standard', recipe: { biome: 'temperate' } });
    expect(setup.switches).toStrictEqual({ god: true, freeze: false, nospawns: false, debug: false, speed: 1 });
  });

  it('?perf keeps what the link gives beside it and drops a quality; without it the scene is the address as given', () => {
    const setup = pageSetup(q('perf&seed=5&mode=pursuit&condition=night&quality=off'));
    expect(setup.values).toMatchObject({ seed: 5, mode: 'pursuit', condition: 'night', threat: 12, biome: 'temperate', quality: null });
    expect(setup.quality).toBe('full');
    expect(setup.perfScene).toBe('seed=5&mode=pursuit&condition=night&threat=12&biome=temperate&bot=standard&god&discoveries=fresh&record=fresh');
    const plain = pageSetup(q('seed=5&god&quality=off'));
    expect(plain.perfScene).toBe('seed=5&god&quality=off');
    expect(plain.values).toMatchObject({ perf: false, seed: 5, quality: 'off', threat: undefined, bot: null });
    expect(plain.quality).toBe('off');
  });

  it('each compound field is its function of the record, worked out once', () => {
    for (const env of [true, false]) {
      vi.stubEnv('DEV', env);
      for (const s of ADDRESSES) {
        const setup = pageSetup(q(s));
        const v = paramValues(pageParams(q(s)));
        const practice = isPractice(pageParams(q(s)));
        const dev = env || v.dev;
        expect(setup.practice, s).toBe(practice);
        expect(setup.dev, s).toBe(dev);
        expect(setup.firstScreen, s).toBe(firstScreenFrom(v, practice));
        expect(setup.quality, s).toBe(qualityFrom(v));
        expect(setup.recipe, s).toStrictEqual(recipeFrom(v));
        expect(setup.trial, s).toStrictEqual(trialFrom(v));
        expect(setup.bot, s).toBe(botFrom(v, dev || v.perf));
        expect(setup.loadout, s).toStrictEqual(loadoutFrom(v));
        expect(setup.monolith, s).toStrictEqual(monolithFrom(v));
        expect(setup.apc, s).toStrictEqual(apcFrom(v));
        expect(setup.switches, s).toStrictEqual(devSwitchesFrom(v));
      }
    }
  });

  it('the functions of the record read params of the caller\'s own, as written: only what is given, nothing filled in', () => {
    const of = (s: string) => paramValues(q(s));
    expect(recipeFrom(of(''))).toStrictEqual({});
    expect(recipeFrom(of('biome=arctic&approach=none'))).toStrictEqual({ biome: 'arctic', approach: null });
    expect(recipeFrom(of('approach=pass&biome=kazoo'))).toStrictEqual({ approach: 'pass' });
    expect(trialFrom(of('trialcount=2'))).toBeUndefined();
    expect(trialFrom(of('trial=railgun'))).toStrictEqual({ weapon: 'railgun', have: null });
    expect(trialFrom(of('trial=railgun&trialcount=2.9'))).toStrictEqual({ weapon: 'railgun', have: 2 });
    expect(qualityFrom(of(''))).toBe('full');
    expect(qualityFrom(of('quality=off'))).toBe('off');
    expect(monolithFrom(of('mode=pursuit'))).toBeUndefined();
    expect(monolithFrom(of('lead=60&battery=0'))).toStrictEqual({ lead: 120, battery: 0 });
    expect(monolithFrom(of('monolith=1.5&bays=6&rocket=8'))).toStrictEqual({ pace: 1.5, bays: 6, rocket: 8 });
    expect(apcFrom(of('apcload=sappers'))).toBeNull();
    expect(apcFrom(of('apc=run'))).toStrictEqual({ how: 'run', load: null });
    expect(apcFrom(of('apc=drop&apcload=sappers,infantry/jumpTroops'))).toStrictEqual({ how: 'drop', load: { inside: ['sappers', 'infantry'], riders: 'jumpTroops' } });
    expect(devSwitchesFrom(of('god&speed=0.5'))).toStrictEqual({ god: true, freeze: false, nospawns: false, debug: false, speed: 0.5 });
    expect(loadoutFrom(of('chassis=lance&trailer=missilePod,-&weapons=turret:heavyLaser'))).toStrictEqual({ chassis: 'lance', addons: [], bays: ['missilePod', null], deck: null, weapons: { turret: 'heavyLaser' }, shells: {}, bindings: {}, grades: {}, mods: {}, gens: {} });
    // The bot's dev flag is the caller's to say; a `?perf` of the caller's own fills in nothing here.
    expect(botFrom(of('bot=cautious'), false)).toBeNull();
    expect(botFrom(of('bot=cautious'), true)).toBe('cautious');
    expect(botFrom(of('perf'), true)).toBeNull();
    // The first screen, in the order the boot scene goes by.
    const first = (s: string) => firstScreenFrom(of(s), isPractice(q(s)));
    for (const [s, screen] of [['', 'title'], ['look=autumn&god', 'title'], ['seed=3', 'battle'], ['terrain', 'screen'], ['terrain&seed=3', 'screen'], ['summary=won', 'screen'], ['summary&endless', 'screen'], ['endless&depot=2', 'battle'], ['survivor=1&map', 'battle'], ['objective&event', 'battle'], ['event', 'screen'], ['map=2', 'screen'], ['depot=2', 'screen'], ['perf', 'battle']] as const) expect(first(s), s).toBe(screen);
  });

  it("the bake's voices are worked out where the music's tier is known, from the row's text as handed down", () => {
    expect(pageSetup(q('')).values.bake).toBeNull();
    expect(pageSetup(q('bake=legno,timpani')).values.bake).toBe('legno,timpani');
    expect(bakeVoices(pageSetup(q('bake=timpani,legno')).values.bake, false)).toEqual(bakeVoices('timpani,legno'));
    expect(bakeVoices(pageSetup(q('bake=none')).values.bake, true)).toEqual([]);
    expect(bakeVoices(pageSetup(q('')).values.bake, true).length).toBeGreaterThan(bakeVoices(pageSetup(q('')).values.bake, false).length);
  });

  it("is frozen all the way down, so nothing it is handed to can change the page's, the music's id with the rest", () => {
    const setup = pageSetup(q('lamps=hull:off&mix=lightTank:2&train=engine,gun&commend=skirtChaser&weapons=turret:heavyLaser&apc=run&apcload=sappers&lead=3&music=arctic&fire=ahead&wear=treads:50&spawn=lightTank:1'));
    const v = setup.values;
    expect(Object.isFrozen(setup)).toBe(true);
    for (const part of [v, v.lamps, v.mix, v.train, v.commend, v.commend.grant, v.weapons, v.apcload, v.apcload?.inside, v.fire, v.wear, v.spawn, setup.loadout, setup.loadout.weapons, setup.monolith, setup.apc, setup.recipe, setup.switches]) expect(Object.isFrozen(part)).toBe(true);
    expect(() => ((v.lamps as Record<string, string>).hull = 'on')).toThrow(TypeError);
    expect(() => (v.train as string[]).push('gun')).toThrow(TypeError);
    expect(v.lamps).toEqual({ hull: 'off' });
    expect(v.music).toBe('whiteout');
    expect(() => ((v as { music: unknown }).music = 'ashes')).toThrow(TypeError);
    // The pieces themselves, audio/'s own, are never handed to the setup to be frozen.
    expect(Object.isFrozen(PIECES.arctic)).toBe(false);
  });
});

describe('a run and its battles made from the frozen setup, as the scenes make them', () => {
  /** The battle a practice link opens, built the way BootScene and the battle scene build it, then fought for `seconds` with the hull idle. */
  function fought(setup: PageSetup, seconds: number): World {
    const { values: v, loadout, recipe, monolith, apc } = setup;
    let run = practiceRun(v.seed ?? 1, loadout, { directive: v.directive, difficulty: v.difficulty, sectors: v.sectors, rivers: v.maprivers });
    applyWear(run.behemoth, v.wear);
    run = enterMapNode(run, reachable(run.map, null)[0]!);
    const w = createWorld(battleWorldOptions(run, 324, 21, { recipe, mix: v.mix, threat: v.threat, doctrine: v.doctrine, battleLength: v.exit ?? undefined, alertPace: v.pace, mode: v.mode, strength: v.strength, train: v.train, monolith, post: v.post, cityGun: v.citygun, river: v.river, condition: v.condition }));
    for (const [id, n] of Object.entries(v.spawn)) for (let i = 0; i < n; i++) devSpawn(w, id as EnemyId, 'near');
    if (v.sappers) devSappers(w, v.sappers.state, v.sappers.component);
    if (apc) devApc(w, apc.how, apc.load);
    for (let i = 0; i < seconds * 60; i++) stepWorld(w, IDLE_COMMAND);
    return w;
  }
  const told = (w: World) => hashValue({ time: w.time, hull: [w.behemoth.x, w.behemoth.y], enemies: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp]) });

  const LINKS = [
    'seed=3&mix=lightTank:2,apc:1,infantry:1&spawn=lightTank:2,siegeTank:1&apc=drop&apcload=sappers,infantry/jumpTroops&sappers=aboard:turret&wear=treads:60,armor:50&chassis=carrier&deck=hunterBay,-,missilePod&addons=all&weapons=turret:heavyLaser&shells=turret:ap&bindings=prow:auto&grades=reactor:3&mods=turret.traverse:2&trailer=missilePod,-',
    'seed=3&mode=pursuit&lead=12&monolith=1.5&battery=1&bays=2&rocket=3&biome=arctic&approach=pass',
    'seed=3&mode=intercept&train=engine,railgun,gun,ammo,box,engine&exit=400&condition=storm',
  ];

  // One page fights many battles from one setup. A battle that changed what it was handed would throw
  // (the setup is frozen), or show in the next one.
  it('a link fights the same battle twice over from one setup, and leaves the setup as it was', () => {
    for (const link of LINKS) {
      const setup = pageSetup(q(link));
      const before = structuredClone(setup);
      const first = fought(setup, 8);
      expect(first.time, link).toBeGreaterThan(7.9);
      expect(first.enemies.length, link).toBeGreaterThan(0);
      expect(told(fought(setup, 8)), link).toBe(told(first));
      expect(structuredClone(setup), link).toStrictEqual(before);
    }
  }, 30_000);

  // `?river` (SPEC §W3): the link's river is on the battle's ground, on the side asked for, and only an Assault's.
  it('a river link opens an Assault on the river, on the side of the screen asked for; a mode that ignores it has none', () => {
    const river = (link: string) => fought(pageSetup(q(link)), 0).terrain.waterway();
    for (let seed = 1; seed <= 4; seed++) {
      expect(river(`seed=${seed}&mode=assault&river`), `seed ${seed}`).not.toBeNull();
      expect(river(`seed=${seed}&mode=assault&river=on`)?.side, `seed ${seed}`).toBe(river(`seed=${seed}&mode=assault&river`)!.side);
      // Screen x is the sim's row: the left of the screen is the low rows.
      expect(river(`seed=${seed}&mode=assault&river=left`)?.side, `seed ${seed}`).toBe(-1);
      expect(river(`seed=${seed}&mode=assault&river=right`)?.side, `seed ${seed}`).toBe(1);
      expect(river(`seed=${seed}&mode=assault`), `seed ${seed}`).toBeNull();
      expect(river(`seed=${seed}&mode=assault&river=kazoo`), `seed ${seed}`).toBeNull();
    }
    for (const mode of ['breach', 'chase', 'intercept', 'gauntlet', 'pursuit']) {
      for (const side of ['', '=left', '=right']) expect(river(`seed=3&mode=${mode}&river${side}`), `${mode} river${side}`).toBeNull();
    }
  }, 30_000);
});

describe("a map rivers link (?maprivers), as BootScene makes the run", () => {
  const runOf = (link: string) => {
    const { values: v, loadout } = pageSetup(q(link));
    return practiceRun(v.seed ?? 1, loadout, { directive: v.directive, difficulty: v.difficulty, sectors: v.sectors, rivers: v.maprivers });
  };
  const riverNodes = (run: ReturnType<typeof runOf>) =>
    run.map.sectors.flatMap((sector, s) => sector.nodes.filter((n) => n.battle?.river).map((n) => ({ sector: s, node: n.id })));

  it('all: a river on every Assault that may have one, fought on the river; none: no river; absent: as drawn', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const all = runOf(`seed=${seed}&map=1&maprivers=all&sectors=5`);
      const drawn = runOf(`seed=${seed}&map=1&sectors=5`);
      expect(riverNodes(all).length, `seed ${seed}`).toBeGreaterThan(riverNodes(drawn).length);
      expect(riverNodes(runOf(`seed=${seed}&map=1&maprivers=none&sectors=5`)), `seed ${seed}`).toEqual([]);
      expect(drawn.map).toEqual(runOf(`seed=${seed}&map=1&maprivers=kazoo&sectors=5`).map);
      // The battle at a river node is on the river; the practice ?river is not needed for it.
      const at = riverNodes(all)[0]!;
      const opts = battleWorldOptions({ ...all, at, path: [at], next: 'battle', battle: 1 }, 324, 21);
      expect(createWorld(opts).terrain.waterway(), `seed ${seed}`).not.toBeNull();
    }
  }, 30_000);

  it('straight into the opening battle, which never has one', () => {
    const run = enterMapNode(runOf('seed=3&maprivers=all'), { sector: 0, node: 0 });
    expect('river' in battleWorldOptions(run, 324, 21)).toBe(false);
  });
});

describe('the setup handed down (scenes/page.ts)', () => {
  /** The page's modules afresh, as a page just loaded. */
  const fresh = async () => {
    vi.resetModules();
    return { ...(await import('../../src/scenes/page')), bot: await import('../../src/input/botSwitch'), light: await import('../../src/render/light/lightSwitch') };
  };

  it('before a page is opened, it is the setup of an address with nothing in it', async () => {
    const { page, bot, light } = await fresh();
    expect(page()).toStrictEqual(pageSetup(q('')));
    expect(page()).toBe(page());
    expect(bot.botDriving()).toBeNull();
    expect(light.rateSource()).toEqual({ by: 'timing', rate: 'every', timed: 0 });
  });

  it('opened, the scenes find that very setup', async () => {
    const { page, openPage } = await fresh();
    const setup = pageSetup(q('seed=5&immobilize=4&record=fresh'));
    openPage(setup);
    expect(page()).toBe(setup);
    expect(page().values.immobilize).toBe(4);
  });

  it('the bot switch is handed its driver and the page\'s speed', async () => {
    const { openPage, bot } = await fresh();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    openPage(pageSetup(q('dev&bot=cautious&speed=4')));
    expect(bot.botDriving()).toBe('cautious');
    expect(info).not.toHaveBeenCalled();
    info.mockRestore();
    // The screens between battles pace the bot by the page's speed: a quarter of the pause at ×4.
    const pace = new bot.BotPace();
    let frames = 1;
    while (!pace.due(1 / 60)) frames++;
    expect(frames / 60).toBeCloseTo(0.375, 1);
  });

  it("the light's switch is handed the rate asked for, and what its timing is pretended to find", async () => {
    const asked = await fresh();
    asked.openPage(pageSetup(q('lightrate=half&lightratecheck=slow')));
    expect(asked.light.lightRate()).toBe('half');
    expect(asked.light.rateSource()).toEqual({ by: 'address', rate: 'half' });
    // With none asked, the pretended check stands in for what the timing reads.
    const pretended = await fresh();
    pretended.openPage(pageSetup(q('lightratecheck=slow')));
    for (let i = 0; i < SAMPLES; i++) pretended.light.noteHandOver(0.01, true);
    expect(pretended.light.rateSource()).toMatchObject({ by: 'chosen', rate: 'late', pretend: 'slow' });
    const plain = await fresh();
    plain.openPage(pageSetup(q('')));
    for (let i = 0; i < SAMPLES; i++) plain.light.noteHandOver(0.01, true);
    expect(plain.light.rateSource()).toMatchObject({ by: 'chosen', rate: 'every' });
    expect(plain.light.rateSource()).not.toHaveProperty('pretend');
  });
});

describe('where the scenes hand it on (their source: Phaser is not run here)', () => {
  it("main.ts reads the page's address once, and opens the page with its setup before anything else", () => {
    expect(mainSource.match(/window\.location/g)).toHaveLength(1);
    expect(mainSource).toMatch(/const setup = pageSetup\(new URLSearchParams\(window\.location\.search\)\);\s*const asked = setup\.values;\s*openPage\(setup\);/);
    expect(mainSource.indexOf('openPage(setup)')).toBeLessThan(mainSource.indexOf('startUp('));
    expect(mainSource.indexOf('openPage(setup)')).toBeLessThan(mainSource.indexOf('new DevConsole(setup)'));
    expect(mainSource.indexOf('new DevConsole(setup)')).toBeLessThan(mainSource.indexOf('new Phaser.Game('));
  });

  it("the battle scene hands the battle's sound its music, heat, desk, bake text, and latency, and the light its lamps and sun", () => {
    expect(battleSource).toContain('BattleAudio.create(this, { music: v.music, heat: v.heat, desk: v.desk, bake: v.bake, latency: v.latency })');
    expect(battleSource).toContain('pilot?.battle(this, this.layout, this.world, { lamps: v.lamps, sun: v.sun })');
    expect(battleSource).toMatch(/const \{ values: v, recipe, monolith \} = page\(\);/);
    // The sound acts on what it was handed, and works the bake's voices out itself.
    for (const read of ['this.asked.music', 'this.asked.heat', 'this.asked.desk', 'bakeVoices(this.asked.bake, lightTier(this.place.ctx))', 'this.asked.latency']) expect(audioSource, read).toContain(read);
  });

  it('the immobilize and cook-off times are read once a battle, as it is made, not each frame', () => {
    const create = battleSource.indexOf('  create(): void {');
    const update = battleSource.indexOf('  override update(');
    expect(create).toBeGreaterThan(0);
    expect(update).toBeGreaterThan(create);
    for (const key of ['immobilize', 'cookoff']) {
      const reads = [...battleSource.matchAll(new RegExp(`\\.${key}\\b`, 'g'))].map((m) => m.index);
      expect(reads, key).toHaveLength(1);
      expect(reads[0]!, key).toBeGreaterThan(create);
      expect(reads[0]!, key).toBeLessThan(update);
    }
    // A frame reads the two the battle kept, and no setup.
    const frame = battleSource.slice(update, battleSource.indexOf('\n  }\n', update));
    expect(frame).toContain('const { wreckAt, cookAt } = this;');
    expect(frame).not.toContain('page()');
  });
});
