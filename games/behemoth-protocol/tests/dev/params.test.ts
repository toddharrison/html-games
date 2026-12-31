import { describe, expect, it } from 'vitest';
import { ADDONS } from '../../src/content/addons';
import { APPROACHES } from '../../src/content/approaches';
import { BIOME_IDS } from '../../src/content/biomes';
import { CHASSIS } from '../../src/content/chassis';
import { COMMENDATION_IDS } from '../../src/content/commendations';
import { CONDITIONS } from '../../src/content/conditions';
import { DIFFICULTY_IDS } from '../../src/content/difficulties';
import { DIRECTIVES } from '../../src/content/directives';
import { DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES } from '../../src/content/enemies';
import { MAP_EVENT_IDS } from '../../src/content/mapEvents';
import { MODE_IDS } from '../../src/content/modes';
import { TRAILER_MODULES } from '../../src/content/trailer';
import { parseTrain, TRAIN_CAR_IDS, TRAIN_CARS } from '../../src/content/trainCars';
import { WEAPONS, type WeaponId } from '../../src/content/weapons';
import { BIOME_PIECES, MONOLITH_PIECE } from '../../src/content/sound';
import { LOOKS } from '../../src/render/looks';
import { BOT_STYLE_IDS, BOT_STYLES } from '../../src/content/botStyles';
import { apcFrom, botFrom, devSwitchesFrom, firstScreenFrom, isPractice, monolithFrom, pageParams, pageSetup, perfScene, PERF_SCENE, qualityFrom, trialFrom } from '../../src/config';
import { TRIAL_IDS } from '../../src/content/trials';
import { LIGHT_CAUSES, PARAM_DEFS, PASSTHROUGH_KEYS, PRACTICE_KEYS, paramDef, paramValue, paramValues, QUALITIES } from '../../src/params';
import builderSource from '../../src/dev/builder.ts?raw';
import { ALL_UNITS, BOLT_ONS, loadoutOf, MIX_UNITS, MODULE_IDS, partRows, selectOptions, slotRows, toQuery, TRAILERS, trailerOf, wearPartsFor, writeLoadout } from '../../src/dev/scenario';
import { applyWear, practiceBehemoth, practiceRun } from '../../src/sim/practice';

/** Where a page at these params starts (the page's setup's `firstScreen`, made the same way). */
const firstScreen = (p: URLSearchParams) => firstScreenFrom(paramValues(p), isPractice(p));

/** A select's options as the builder draws it (`selectOptions`), its default entry first. */
const drawn = (key: string) => {
  const input = paramDef(key)!.input;
  if (input.kind !== 'select' && input.kind !== 'selectFrom') throw new Error(`?${key} isn't a select`);
  return selectOptions(input);
};
const options = (key: string) => drawn(key).slice(1).map(([v]) => v);

describe('the URL params (params.ts)', () => {
  it('declares each key once', () => {
    const keys = PARAM_DEFS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('every declared param is parsed by its row', () => {
    // A param in the table that nothing parses would be a control in the builder that does nothing. A row
    // carries its own parse (a row without one fails the typecheck), and the table reads to a value for every key.
    for (const def of PARAM_DEFS) expect(typeof def.parse, `?${def.key} isn't parsed`).toBe('function');
    expect(Object.keys(paramValues(new URLSearchParams('')))).toEqual(PARAM_DEFS.map((d) => d.key));
  });

  it('keeps every older practice param a practice run', () => {
    const before = ['seed', 'immobilize', 'addons', 'trailer', 'weapons', 'shells', 'cookoff', 'grades', 'mods', 'depot', 'biome', 'approach', 'map', 'mode', 'directive', 'difficulty', 'sectors', 'objective', 'summary', 'condition', 'event', 'doctrine', 'mix'];
    for (const k of before) expect(PRACTICE_KEYS).toContain(k);
    // Cosmetic and dev-only params never start a practice run by themselves.
    for (const k of ['look', 'exit', 'music', 'heat', 'god', 'freeze', 'nospawns', 'debug', 'speed', 'res', 'attract', 'bot', 'record', 'commend']) expect(PRACTICE_KEYS).not.toContain(k);
  });

  it('ignores the retired ?depotLook= (the depot has one profile now): the builder drops it from a link', () => {
    expect(paramDef('depotLook')).toBeUndefined();
    expect(toQuery(new URLSearchParams('seed=5&depot=2&depotLook=e'))).toBe('?depot=2&seed=5');
  });
});

describe('?trial=', () => {
  it('names a weapon with a field trial, and how much of it is counted', () => {
    expect(trialFrom(paramValues(new URLSearchParams('trial=railgun')))).toEqual({ weapon: 'railgun', have: null });
    expect(trialFrom(paramValues(new URLSearchParams('trial=railgun&trialcount=2')))).toEqual({ weapon: 'railgun', have: 2 });
    expect(trialFrom(paramValues(new URLSearchParams('trial=heavyCannon')))).toBeUndefined();
    expect(trialFrom(paramValues(new URLSearchParams('trialcount=2')))).toBeUndefined();
    expect(options('trial')).toEqual(TRIAL_IDS);
    for (const k of ['trial', 'trialcount']) expect(PRACTICE_KEYS).toContain(k);
  });
});

describe('the mission builder offers everything in the content tables', () => {
  it('pickers list every mode, biome, approach, condition, doctrine, directive, difficulty, chassis, piece, and look', () => {
    expect(options('mode')).toEqual(expect.arrayContaining([...MODE_IDS]));
    expect(options('biome')).toEqual(expect.arrayContaining(BIOME_IDS));
    expect(options('approach')).toEqual(expect.arrayContaining(Object.keys(APPROACHES)));
    expect(options('condition')).toEqual(expect.arrayContaining(Object.keys(CONDITIONS)));
    expect(options('doctrine')).toEqual(expect.arrayContaining(Object.keys(DOCTRINES)));
    expect(options('directive')).toEqual(expect.arrayContaining(Object.keys(DIRECTIVES)));
    expect(options('difficulty')).toEqual(expect.arrayContaining([...DIFFICULTY_IDS]));
    expect(options('chassis')).toEqual(expect.arrayContaining(Object.keys(CHASSIS)));
    expect(options('music')).toEqual(expect.arrayContaining([...Object.keys(BIOME_PIECES), MONOLITH_PIECE]));
    expect(options('look')).toEqual(expect.arrayContaining(BIOME_IDS.flatMap((b) => LOOKS[b].map((l) => l.id))));
    expect(options('attract')).toEqual(Object.keys(CHASSIS));
  });

  it("the music's, the latency's, the rate's, the bake's, and the look's controls offer what they offered, in order, as the builder draws them", () => {
    // Pinned as they were drawn before the table stopped importing audio/ and render/ (the music, the latency, the rate from
    // content/sound.ts; the looks and the baked voices from the builder's own lists, dev/scenario.ts `OPTION_LISTS`).
    expect(drawn('music')).toEqual([['', '— default'], ['off', 'off'], ['temperate', 'advance (temperate)'], ['arctic', 'whiteout (arctic)'], ['industrial', 'foundry (industrial)'], ['desert', 'mirage (desert)'], ['wasteland', 'ashes (wasteland)'], ['juggernaut', 'juggernaut (a Pursuit)']]);
    expect(drawn('latency')).toEqual([['', '— default'], ['interactive', 'interactive'], ['balanced', 'balanced'], ['playback', 'playback']]);
    expect(drawn('rate')).toEqual([['', '— default'], ['device', "full: the device's own, at most 48 kHz"], ['32000', 'lighter: 32 kHz']]);
    expect(drawn('bake')).toEqual([['', '— default'], ['none', 'none: every note live'], ['legno', 'col legno'], ['timpani', 'timpani'], ['snare', 'snare'], ['anvil', 'anvil'], ['all', 'all of them']]);
    expect(drawn('look')).toEqual([
      ['', '— default'],
      ['spring', 'Spring (temperate)'], ['summer', 'Summer (temperate)'], ['autumn', 'Autumn (temperate)'],
      ['deepSnow', 'Deep snow (arctic)'], ['windswept', 'Windswept (arctic)'], ['thaw', 'Thaw (arctic)'],
      ['cinders', 'Cinders (industrial)'], ['rust', 'Rust (industrial)'], ['chemical', 'Chemical (industrial)'],
      ['paleSand', 'Pale sand (desert)'], ['redSand', 'Red sand (desert)'], ['hamada', 'Stony plain (desert)'],
      ['ash', 'Ash (wasteland)'], ['rustDust', 'Rust dust (wasteland)'], ['toxic', 'Toxic (wasteland)'],
    ]);
    // Their defaults on an empty address (the default entry, no param).
    const none = paramValues(new URLSearchParams(''));
    expect([none.music, none.latency, none.rate, none.bake, none.look]).toEqual([undefined, 'playback', 'auto', null, undefined]);
  });

  it('every add-on, trailer, module, unit, train car, and event can be picked', () => {
    expect([...BOLT_ONS, ...TRAILERS.map((t) => t.id)].sort()).toEqual(Object.keys(ADDONS).sort());
    expect(MODULE_IDS.sort()).toEqual(Object.keys(TRAILER_MODULES).sort());
    expect([...ALL_UNITS].sort()).toEqual(Object.keys(ENEMIES).sort());
    expect(MIX_UNITS.every((id) => ENEMIES[id].spawn !== 'objective')).toBe(true);
    for (const id of TRAIN_CAR_IDS) expect(parseTrain(TRAIN_CARS[id].short)).toEqual([id]);
    expect(paramDef('event')).toBeDefined();
    expect(MAP_EVENT_IDS.length).toBeGreaterThan(0);
  });

  it('every player weapon fits some slot of a fully fitted Behemoth', () => {
    const p = new URLSearchParams({ addons: BOLT_ONS.join(','), trailer: '-,-,-,-' });
    const offered = new Set(slotRows(p).flatMap((r) => r.options));
    const player = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].size && !Object.values(TRAILER_MODULES).some((m) => m.kind === 'pod' && m.weapon === id));
    for (const id of player) expect(offered, `${id} can't be fitted anywhere`).toContain(id);
  });

  it('every part that takes a mod is listed, the plow and outboard treads too', () => {
    const p = new URLSearchParams({ addons: BOLT_ONS.join(',') });
    const parts = partRows(p).map((r) => r.id);
    expect(parts).toEqual(expect.arrayContaining(['reactor', 'treads', 'fireControl', 'turret', 'ramPlow', 'outerTreads']));
    expect(partRows(p).find((r) => r.id === 'ramPlow')!.tracks.map((t) => t.id)).toEqual(expect.arrayContaining(['harden', 'breaker']));
  });
});

describe('the builder model (scenario.ts)', () => {
  it('writes flags bare, in the table order, keeping dev', () => {
    const p = new URLSearchParams('dev&god=&mode=chase&seed=5&weapons=turret:railgun,prow:-');
    expect(toQuery(p)).toBe('?seed=5&mode=chase&weapons=turret:railgun,prow:-&god&dev');
  });

  it('writes only the weapons that differ from the stock ones, and reads them back', () => {
    const p = new URLSearchParams();
    const rows = slotRows(p);
    const turret = rows.find((r) => r.id === 'turret')!;
    const other = turret.options.find((id) => id !== turret.stock)!;
    writeLoadout(p, { addons: ['sponsonL'], trailer: null, weapons: { turret: other, prow: '-', flankL: rows.find((r) => r.id === 'flankL')!.stock! }, shells: {} });
    expect(p.get('addons')).toBe('sponsonL');
    expect(paramValue('weapons', p)).toEqual({ turret: other, prow: '-' });
    const b = practiceBehemoth(loadoutOf(p));
    expect(b.hardpoints.find((h) => h.slot === 'turret')!.weapon).toBe(other);
    expect(b.hardpoints.find((h) => h.slot === 'prow')!.weapon).toBeNull();
    // The sponson comes with its practice gun.
    expect(b.hardpoints.find((h) => h.slot === 'sponsonL')!.weapon).toBe('autocannon');
  });

  it('picks the trailer by its bays and keeps the modules', () => {
    const p = new URLSearchParams();
    writeLoadout(p, { addons: [], trailer: { id: 'heavyTrailer', bays: ['missilePod', null, 'droneBay'] }, weapons: {}, shells: {} });
    expect(p.get('trailer')).toBe('missilePod,-,droneBay');
    expect(trailerOf(p)).toEqual({ id: 'heavyTrailer', bays: ['missilePod', null, 'droneBay'] });
    expect(slotRows(p).some((r) => r.pod)).toBe(true);
  });

  it('the practice run and the builder build the same Behemoth', () => {
    const p = new URLSearchParams({ addons: 'dorsalRing,ramPlow', grades: 'reactor:3', mods: 'turret.traverse:2', shells: 'turret:ap', armor: 'reactive' });
    expect(practiceRun(9, loadoutOf(p)).behemoth).toEqual(practiceBehemoth(loadoutOf(p)));
    expect(practiceBehemoth(loadoutOf(p)).armorFit).toEqual({ gen: 1, kind: 'reactive' });
  });

  it("a name every object inherits is dropped from the loadout and the train as an unknown id is (an add-on, a module, a weapon, a shell, a grade's part, a mod's track, a car)", () => {
    const link = (id: string) => new URLSearchParams(`chassis=carrier&addons=sponsonL,${id}&trailer=missilePod,${id}&deck=${id},hunterBay&weapons=turret:${id},prow:-&shells=turret:${id}&grades=${id}:2,reactor:3&mods=turret.${id}:2,turret.traverse:1`);
    const unknown = link('kazoo');
    for (const id of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
      expect(practiceBehemoth(loadoutOf(link(id))), id).toEqual(practiceBehemoth(loadoutOf(unknown)));
      expect(practiceRun(9, loadoutOf(link(id))).behemoth, id).toEqual(practiceRun(9, loadoutOf(unknown)).behemoth);
      expect(parseTrain(`engine,${id},box`), id).toEqual(['engine', 'boxcar']);
      // The builder writes back what it reads.
      const p = new URLSearchParams();
      writeLoadout(p, { addons: ['sponsonL', id], trailer: null, weapons: {}, shells: { turret: id } });
      expect(p.toString(), id).toBe('addons=sponsonL');
    }
  });
});

describe('the new params', () => {
  it('wear: percent left, clamped; unknown parts dropped', () => {
    const p = new URLSearchParams({ wear: 'treads:60,armor:150,ammo:-5,hull:3' });
    expect(paramValue('wear', p)).toEqual({ treads: 60, armor: 100, ammo: 0 });
    const b = practiceBehemoth(loadoutOf(new URLSearchParams()));
    const full = b.treads;
    applyWear(b, { treads: 50, ammo: 0 });
    expect(b.treads).toBe(full / 2);
    expect(b.hardpoints.every((h) => h.ammo === null || h.ammo === 0)).toBe(true);
  });

  it('wear reaches the weapons, the add-ons, the trailer, and its modules', () => {
    const p = new URLSearchParams({ wear: 'weapons:10,addons:0,trailer:50,modules:40' });
    expect(paramValue('wear', p)).toEqual({ weapons: 10, addons: 0, trailer: 50, modules: 40 });
    const b = practiceBehemoth(loadoutOf(new URLSearchParams({ addons: 'ramPlow,ecmSuite,outerTreads,sponsonL', trailer: 'missilePod,hunterBay' })));
    const before = structuredClone(b);
    applyWear(b, paramValue('wear', p));
    const hp = (s: typeof b, slot: string) => s.hardpoints.find((h) => h.slot === slot)!.hp;
    expect(hp(b, 'turret')).toBeCloseTo(hp(before, 'turret') * 0.1);
    expect(hp(b, 'sponsonL')).toBeCloseTo(hp(before, 'sponsonL') * 0.1);
    expect(hp(b, 'bay0')).toBeCloseTo(hp(before, 'bay0') * 0.4);
    expect(b.trailer!.bays[1]!.hp).toBeCloseTo(before.trailer!.bays[1]!.hp! * 0.4);
    expect(b.addons.find((a) => a.id === 'ramPlow')!.hp).toBe(0);
    expect(b.addons.find((a) => a.id === 'ecmSuite')!.hp).toBe(0);
    // The outboard treads have a key of their own; the trailer's frame and armor are `trailer`.
    expect(b.addons.find((a) => a.id === 'outerTreads')!.hp).toBe(before.addons.find((a) => a.id === 'outerTreads')!.hp);
    expect(b.addons.find((a) => a.id === 'trailer')!.hp).toBeCloseTo(before.addons.find((a) => a.id === 'trailer')!.hp! / 2);
    expect(b.trailer!.armor).toBeCloseTo(before.trailer!.armor / 2);
  });

  it('wear reaches one drive set by its id, in place of treads for that set', () => {
    const p = new URLSearchParams({ wear: 'treads:40,treadsAL:80,treadsAR:80,legFR:0,legXX:5' });
    expect(paramValue('wear', p)).toEqual({ treads: 40, treadsAL: 80, treadsAR: 80, legFR: 0 });
    // A Dreadnought with its fore and aft treads worn apart.
    const d = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'dreadnought' })));
    const full = d.treads;
    applyWear(d, paramValue('wear', p));
    expect([d.treads, ...d.drive!]).toEqual([full * 0.4, full * 0.4, full * 0.8, full * 0.8]);
    // A Strider with one leg wrecked and the rest whole.
    const s = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'strider' })));
    const leg = s.treads;
    applyWear(s, paramValue('wear', new URLSearchParams({ wear: 'legFR:0' })));
    expect([s.treads, ...s.drive!]).toEqual([leg, 0, leg, leg]);
    // The builder offers the chosen hull's sets after the treads.
    expect(wearPartsFor(new URLSearchParams({ chassis: 'strider' })).slice(0, 4)).toEqual(['treads', 'legFR', 'legAL', 'legAR']);
    expect(wearPartsFor(new URLSearchParams())).not.toContain('legFR');
  });

  it("wear's stores spend the bays' loads and drones, whole ones", () => {
    const p = new URLSearchParams({ wear: 'stores:0' });
    expect(paramValue('wear', p)).toEqual({ stores: 0 });
    const b = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'carrier', trailer: 'ammoBunker,droneBay' })));
    applyWear(b, paramValue('wear', p));
    expect(b.trailer!.bays.map((bay) => bay!.loads)).toEqual([0, 0]);
    expect(b.deck!.map((bay) => bay!.loads)).toEqual([0, 0, 0]);
    expect(b.deck![2]).toEqual({ module: 'hunterBay', hp: 35, loads: 0 });
    const half = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'carrier' })));
    applyWear(half, { stores: 50 });
    expect(half.deck!.map((bay) => bay!.loads)).toEqual([1, 1, 1]);
    // Ammo is still the weapons' rounds alone.
    const ammo = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'carrier' })));
    applyWear(ammo, { ammo: 0 });
    expect(ammo.deck!.map((bay) => bay!.loads)).toEqual([3, 3, 3]);
  });

  it('spawn: known units with whole counts', () => {
    expect(paramValue('spawn', new URLSearchParams({ spawn: 'lightTank:2,nobody:3,heavyTank:0' }))).toEqual({ lightTank: 2 });
  });

  it('sappers: a team in one state, on a component if one is named; a practice param in the Enemy section', () => {
    const read = (s: string) => paramValue('sappers', new URLSearchParams({ sappers: s }));
    expect(read('climb')).toEqual({ state: 'climb' });
    expect(read('aboard')).toEqual({ state: 'aboard' });
    expect(read('aboard:turret')).toEqual({ state: 'aboard', component: 'turret' });
    expect(read('set:reactor')).toEqual({ state: 'set', component: 'reactor' });
    expect(read('laid')).toEqual({ state: 'laid' });
    expect(read('picnic')).toBeNull();
    expect(read('')).toBeNull();
    expect(paramValue('sappers', new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('sappers');
    expect(paramDef('sappers')).toMatchObject({ group: 'enemy', input: { kind: 'text' } });
  });

  it('jumptroops: a pair leaping, one held in the air, or both held on the ground; a practice param in the Enemy section', () => {
    const read = (s: string) => paramValue('jumptroops', new URLSearchParams({ jumptroops: s }));
    expect(read('leap')).toBe('leap');
    expect(read('air')).toBe('air');
    expect(read('ground')).toBe('ground');
    expect(read('moon')).toBeNull();
    expect(paramValue('jumptroops', new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('jumptroops');
    expect(paramDef('jumptroops')).toMatchObject({ group: 'enemy', input: { kind: 'select' } });
    expect(options('jumptroops')).toEqual(['leap', 'air', 'ground']);
  });

  it('radar: a mobile radar beside a field battery, beside a missile launcher, or alone; a practice param in the Enemy section', () => {
    const read = (s: string) => paramValue('radar', new URLSearchParams({ radar: s }));
    expect(read('battery')).toBe('battery');
    expect(read('launcher')).toBe('launcher');
    expect(read('none')).toBe('none');
    expect(read('dish')).toBeNull();
    expect(paramValue('radar', new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('radar');
    expect(paramDef('radar')).toMatchObject({ group: 'enemy', input: { kind: 'select' } });
    expect(options('radar')).toEqual(['battery', 'launcher', 'none']);
  });

  it('scrambler: this many scramblers ahead at the start, 1 to 4, the key alone one; a practice param in the Enemy section', () => {
    const read = (s: string) => paramValue('scrambler', new URLSearchParams({ scrambler: s }));
    expect(read('1')).toBe(1);
    expect(read('3')).toBe(3);
    expect(read('9')).toBe(4);
    expect(read('0')).toBe(1);
    expect(read('')).toBe(1);
    expect(read('two')).toBeUndefined();
    expect(paramValue('scrambler', new URLSearchParams())).toBeUndefined();
    expect(PRACTICE_KEYS).toContain('scrambler');
    expect(paramDef('scrambler')).toMatchObject({ group: 'enemy', input: { kind: 'number', min: 1, max: 4, step: 1 } });
  });

  it('drift: the Skimmer’s drift in seconds for a practice battle, 0 to 2; a practice param in the Behemoth section, its default the Skimmer’s own', () => {
    const read = (s: string) => paramValue('drift', new URLSearchParams({ drift: s }));
    expect(read('0.25')).toBe(0.25);
    expect(read('0')).toBe(0);
    expect(read('5')).toBe(2);
    expect(read('-1')).toBe(0);
    expect(read('')).toBeUndefined();
    expect(read('wide')).toBeUndefined();
    expect(paramValue('drift', new URLSearchParams())).toBeUndefined();
    expect(PRACTICE_KEYS).toContain('drift');
    expect(paramDef('drift')).toMatchObject({ group: 'behemoth', input: { kind: 'number', min: 0, max: 2 } });
    expect(paramDef('drift')!.help).toContain(`Default: its own, ${CHASSIS.skimmer.drift}.`);
    expect(pageSetup(new URLSearchParams('chassis=skimmer&drift=1')).values.drift).toBe(1);
  });

  it('laser: a heavy laser tower in view ahead, far ahead past the frame, or on every Breach wall; a practice param in the Enemy section', () => {
    const read = (s: string) => paramValue('laser', new URLSearchParams({ laser: s }));
    expect(read('near')).toBe('near');
    expect(read('far')).toBe('far');
    expect(read('wall')).toBe('wall');
    expect(read('beam')).toBeNull();
    expect(paramValue('laser', new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('laser');
    expect(paramDef('laser')).toMatchObject({ group: 'enemy', input: { kind: 'select' } });
    expect(options('laser')).toEqual(['near', 'far', 'wall']);
  });

  it('post: a Decapitation objective battle’s command post forced mobile or static; a practice param in the Battle section', () => {
    const read = (s: string) => paramValue('post', new URLSearchParams({ post: s }));
    expect(read('mobile')).toBe('mobile');
    expect(read('static')).toBe('static');
    expect(read('tracked')).toBeUndefined();
    expect(paramValue('post', new URLSearchParams())).toBeUndefined();
    expect(PRACTICE_KEYS).toContain('post');
    expect(paramDef('post')).toMatchObject({ group: 'battle', input: { kind: 'select' } });
    expect(options('post')).toEqual(['mobile', 'static']);
  });

  it('apc: an APC on its run or unloading, with the load written (teams inside / what rides) or one drawn; practice params in the Enemy section', () => {
    const read = (q: Record<string, string>) => apcFrom(paramValues(new URLSearchParams(q)));
    expect(read({ apc: 'run' })).toEqual({ how: 'run', load: null });
    expect(read({ apc: 'drop', apcload: 'sappers,infantry/jumpTroops' })).toEqual({ how: 'drop', load: { inside: ['sappers', 'infantry'], riders: 'jumpTroops' } });
    expect(read({ apc: 'run', apcload: 'weaponsTeam' })).toEqual({ how: 'run', load: { inside: ['weaponsTeam'], riders: null } });
    expect(read({ apc: 'run', apcload: 'infantry/none' })!.load).toEqual({ inside: ['infantry'], riders: null });
    // What it can't carry: a drawn load instead.
    for (const bad of ['lightTank', 'infantry,infantry,infantry', 'jumpTroops', 'infantry/sappers', '/infantry']) expect(read({ apc: 'run', apcload: bad })!.load).toBeNull();
    expect(read({ apc: 'park' })).toBeNull();
    expect(read({})).toBeNull();
    expect(PRACTICE_KEYS).toContain('apc');
    expect(paramDef('apc')).toMatchObject({ group: 'enemy', input: { kind: 'select' } });
    expect(options('apc')).toEqual(['run', 'drop']);
    expect(paramDef('apcload')).toMatchObject({ group: 'enemy', input: { kind: 'text' } });
  });

  it("music: a biome, a piece's id, or off", () => {
    expect(paramValue('music', new URLSearchParams({ music: 'arctic' }))).toBe('whiteout');
    expect(paramValue('music', new URLSearchParams({ music: 'mirage' }))).toBe('mirage');
    expect(paramValue('music', new URLSearchParams({ music: 'juggernaut' }))).toBe('juggernaut');
    expect(paramValue('music', new URLSearchParams({ music: 'off' }))).toBe('off');
    expect(paramValue('music', new URLSearchParams({ music: 'kazoo' }))).toBeUndefined();
  });

  it("attract: a hull the title's preview holds on, without making a practice run", () => {
    expect(paramValue('attract', new URLSearchParams({ attract: 'strider' }))).toBe('strider');
    expect(paramValue('attract', new URLSearchParams({ attract: 'kazoo' }))).toBeUndefined();
    expect(paramValue('attract', new URLSearchParams())).toBeUndefined();
  });

  it('bot: a play style at the controls, read only with the dev console on, without making a practice run', () => {
    const def = paramDef('bot')!;
    expect(def.group).toBe('dev');
    expect(def.practice).toBe(false);
    // The builder's control: exactly the styles, named (its blank default is off).
    expect(options('bot')).toEqual([...BOT_STYLE_IDS]);
    if (def.input.kind !== 'select') throw new Error('?bot is a select');
    expect(def.input.options().map(([, label]) => label)).toEqual(BOT_STYLE_IDS.map((id) => BOT_STYLES[id].name));
    for (const id of BOT_STYLE_IDS) expect(botFrom(paramValues(new URLSearchParams({ bot: id })), true)).toBe(id);
    expect(botFrom(paramValues(new URLSearchParams({ bot: 'kazoo' })), true)).toBeNull();
    expect(botFrom(paramValues(new URLSearchParams()), true)).toBeNull();
    // Without the dev console (a public build with no ?dev), the param does nothing.
    expect(botFrom(paramValues(new URLSearchParams({ bot: 'standard' })), false)).toBeNull();
  });

  it("record and commend: the service record's dev switches, without making a practice run or needing the dev console", () => {
    for (const k of ['record', 'commend']) {
      expect(paramDef(k)!.group).toBe('dev');
      expect(paramDef(k)!.practice).toBe(false);
    }
    expect(options('record')).toEqual(['fresh', 'all']);
    expect(paramValue('record', new URLSearchParams('record=all'))).toBe('all');
    expect(paramValue('record', new URLSearchParams('record=fresh'))).toBe('fresh');
    expect(paramValue('record', new URLSearchParams('record=kazoo'))).toBeUndefined();
    expect(paramValue('record', new URLSearchParams())).toBeUndefined();
    // Granted by id, taken back with a -; unknown ids are ignored.
    expect(paramDef('commend')!.input.kind).toBe('text');
    expect(paramValue('commend', new URLSearchParams('commend=skirtChaser,-deepStrike, hardLine ,kazoo,-kazoo,-toString,'))).toEqual({ grant: ['skirtChaser', 'hardLine'], revoke: ['deepStrike'] });
    expect(paramValue('commend', new URLSearchParams('commend='))).toEqual({ grant: [], revoke: [] });
    expect(paramValue('commend', new URLSearchParams())).toEqual({ grant: [], revoke: [] });
    expect(paramValue('commend', new URLSearchParams({ commend: COMMENDATION_IDS.join(',') })).grant).toEqual(COMMENDATION_IDS);
    // The builder's hint names every id there is to type.
    for (const id of COMMENDATION_IDS) expect(paramDef('commend')!.help).toContain(id);
  });

  it('threat and the dev switches', () => {
    expect(paramValue('threat', new URLSearchParams({ threat: '12.5' }))).toBe(12.5);
    expect(paramValue('threat', new URLSearchParams({ threat: '' }))).toBeUndefined();
    expect(devSwitchesFrom(paramValues(new URLSearchParams('god&speed=0.5')))).toEqual({ god: true, freeze: false, nospawns: false, debug: false, speed: 0.5 });
  });

  it("a Pursuit and its Monolith: the mode, the starting lead in the HUD's meters, the pace share", () => {
    expect(paramValue('mode', new URLSearchParams('mode=pursuit'))).toBe('pursuit');
    expect(options('mode')).toContain('pursuit');
    expect(monolithFrom(paramValues(new URLSearchParams('mode=pursuit')))).toBeUndefined();
    expect(monolithFrom(paramValues(new URLSearchParams('lead=60&monolith=1.5')))).toEqual({ lead: 120, pace: 1.5 });
    // 0 is a lead too: caught at once.
    expect(monolithFrom(paramValues(new URLSearchParams('lead=0')))).toEqual({ lead: 0 });
    expect(monolithFrom(paramValues(new URLSearchParams('monolith=1.1')))).toEqual({ pace: 1.1 });
    expect(monolithFrom(paramValues(new URLSearchParams('rocket=8&battery=0')))).toEqual({ battery: 0, rocket: 8 });
    // Its batteries and bays: the seconds between volleys and releases, 0 for none.
    expect(monolithFrom(paramValues(new URLSearchParams('battery=5&bays=0')))).toEqual({ battery: 5, bays: 0 });
    expect(monolithFrom(paramValues(new URLSearchParams('lead=40&monolith=1&battery=0')))).toEqual({ lead: 80, pace: 1, battery: 0 });
    expect(monolithFrom(paramValues(new URLSearchParams('lead=&monolith=fast')))).toBeUndefined();
    // Plain values, so the builder draws them itself; alone they do nothing, so they don't make a practice run.
    for (const k of ['lead', 'monolith']) {
      expect(paramDef(k)?.input.kind).toBe('number');
      expect(PRACTICE_KEYS).not.toContain(k);
    }
  });

  it('endless: No extraction from the start or from supply line N, a practice start; and its summary preview', () => {
    expect(paramValue('endless', new URLSearchParams())).toBeNull();
    expect(paramValue('endless', new URLSearchParams('endless'))).toBe(0);
    expect(paramValue('endless', new URLSearchParams('endless='))).toBe(0);
    expect(paramValue('endless', new URLSearchParams('endless=8'))).toBe(8);
    expect(paramValue('endless', new URLSearchParams('endless=20.7'))).toBe(20);
    expect(paramValue('endless', new URLSearchParams('endless=-3'))).toBe(0);
    expect(paramValue('endless', new URLSearchParams('endless=far'))).toBe(0);
    // A start of its own: the builder's start options offer it, and it skips the title.
    expect(paramDef('endless')).toMatchObject({ group: 'start', practice: true, input: { kind: 'widget', widget: 'start' } });
    expect(PRACTICE_KEYS).toContain('endless');
    expect(paramValue('summary', new URLSearchParams('summary=endless'))).toBe('endless');
    expect(paramValue('summary', new URLSearchParams('summary=destroyed'))).toBe('destroyed');
    expect(paramValue('summary', new URLSearchParams('summary'))).toBe('won');
    expect(paramDef('summary')!.help).toContain('endless');
  });
});

describe('?squall=', () => {
  it('now opens a storm battle in a squall; anything else is nothing; a practice param', () => {
    expect(paramValue('squall', new URLSearchParams('squall=now'))).toBe(true);
    expect(paramValue('squall', new URLSearchParams('squall=1'))).toBe(false);
    expect(paramValue('squall', new URLSearchParams(''))).toBe(false);
    expect(options('squall')).toEqual(['now']);
    expect(PRACTICE_KEYS).toContain('squall');
  });
});

describe('?contexts=', () => {
  it("puts the music on a context of its own by default, both on one with `one`, in the builder's Music section, not a practice run", () => {
    expect(paramValue('contexts', new URLSearchParams(''))).toBe('two');
    expect(paramValue('contexts', new URLSearchParams('contexts=one'))).toBe('one');
    expect(paramValue('contexts', new URLSearchParams('contexts=two'))).toBe('two');
    expect(paramValue('contexts', new URLSearchParams('contexts=3'))).toBe('two');
    expect(options('contexts')).toEqual(['two', 'one']);
    expect(paramDef('contexts')!.group).toBe('audio');
    expect(PRACTICE_KEYS).not.toContain('contexts');
  });
});

describe("?dev and ?terrain: the page's own, rows with no control (cleanup step 3b)", () => {
  const q = (s: string) => new URLSearchParams(s);

  it('are rows of the table, so its record is whole: flags, present with any value or none', () => {
    for (const key of ['dev', 'terrain'] as const) {
      expect(paramDef(key)).toMatchObject({ group: 'dev', practice: false, input: { kind: 'none' } });
      for (const [s, on] of [['', false], [key, true], [`${key}=`, true], [`${key}=0`, true], [`${key}x`, false], [`seed=3&${key}`, true]] as const) expect(paramValues(q(s))[key], s).toBe(on);
    }
    expect(paramValues(q('dev'))).toMatchObject({ dev: true, terrain: false });
    expect(paramValues(q('terrain&seed=3'))).toMatchObject({ dev: false, terrain: true, seed: 3 });
  });

  it('neither makes a practice run, and the practice params are the ones they were', () => {
    expect(PRACTICE_KEYS).not.toContain('dev');
    expect(PRACTICE_KEYS).not.toContain('terrain');
    expect(PRACTICE_KEYS).toEqual(['objective', 'map', 'depot', 'event', 'summary', 'endless', 'survivor', 'seed', 'difficulty', 'sectors', 'sector', 'directive', 'maprivers', 'salvage', 'mode', 'strength', 'threat', 'guard', 'post', 'pace', 'biome', 'citygun', 'cutting', 'overpass', 'river', 'approach', 'condition', 'sun', 'fire', 'squall', 'lamps', 'doctrine', 'enemygen', 'mix', 'farbank', 'boats', 'sappers', 'jumptroops', 'radar', 'scrambler', 'laser', 'apc', 'apcload', 'regiment', 'trench', 'dig', 'jeep', 'chaser', 'spawn', 'chassis', 'drift', 'addons', 'trailer', 'deck', 'weapons', 'gens', 'trial', 'trialcount', 'shells', 'bindings', 'grades', 'armor', 'mods', 'wear', 'immobilize', 'cookoff', 'perf']);
  });

  it('the builder draws no control for them, and they are the only rows it skips', () => {
    expect(PARAM_DEFS.filter((d) => d.input.kind === 'none').map((d) => d.key)).toEqual(['dev', 'terrain']);
    // The builder (DOM, not run here) passes over a row with no control before it draws one.
    expect(builderSource).toMatch(/for \(const def of PARAM_DEFS\.filter\(\(d\) => d\.group === group\)\) \{\s*(\/\/[^\n]*\s*)*if \(def\.input\.kind === 'none'\) continue;/);
  });

  it("the builder's launch still carries them over from the page with col and zoom, and a scenario's query is written as it was: each key once, the page's own last", () => {
    expect(PASSTHROUGH_KEYS).toEqual(['dev', 'terrain', 'col', 'zoom']);
    expect(builderSource).toContain('for (const k of PASSTHROUGH_KEYS) if (page.has(k) && !p.has(k)) p.set(k, page.get(k)!);');
    // Without them, as ever.
    expect(toQuery(q('seed=5&god'))).toBe('?seed=5&god');
    expect(toQuery(q('res=480&bot=standard&depot=2&music=off'))).toBe('?depot=2&music=off&bot=standard&res=480');
    // With them: after every param with a control, in the passthrough's order, whatever order they came in.
    expect(toQuery(q('dev'))).toBe('?dev');
    expect(toQuery(q('terrain&dev&god&seed=5'))).toBe('?seed=5&god&dev&terrain');
    expect(toQuery(q('zoom=2&terrain&col=3&dev=1&res=640&seed=5&biome=desert'))).toBe('?seed=5&biome=desert&res=640&dev=1&terrain&col=3&zoom=2');
    for (const s of ['dev', 'terrain', 'dev&terrain&seed=1', 'dev&dev&terrain']) {
      const written = toQuery(q(s));
      expect(written.match(/\bdev\b/g)?.length ?? 0, s).toBe(s.includes('dev') ? 1 : 0);
      expect(written.match(/\bterrain\b/g)?.length ?? 0, s).toBe(s.includes('terrain') ? 1 : 0);
    }
  });
});

describe('?perf', () => {
  it('is declared as a flag that makes a practice run, and parsed', () => {
    expect(paramDef('perf')).toMatchObject({ group: 'dev', practice: true, input: { kind: 'flag' } });
    expect(PRACTICE_KEYS).toContain('perf');
  });

  it("without it, the page's params are exactly as they were: the same object, untouched", () => {
    for (const q of ['', 'seed=5&quality=low', 'dev&bot=standard&god', 'perfx=1']) {
      const p = new URLSearchParams(q);
      expect(pageParams(p)).toBe(p);
      expect(p.toString()).toBe(new URLSearchParams(q).toString());
    }
  });

  it('alone, it plays the standard scene: the bot driving, god on, no saves, at full first', () => {
    const p = pageParams(new URLSearchParams('perf'));
    expect(perfScene(p)).toBe(PERF_SCENE);
    expect(PERF_SCENE).toBe('seed=3&mode=assault&threat=12&biome=temperate&bot=standard&god&discoveries=fresh&record=fresh');
    expect(paramValue('seed', p)).toBe(3);
    expect(paramValue('mode', p)).toBe('assault');
    expect(paramValue('threat', p)).toBe(12);
    expect(botFrom(paramValues(p), true)).toBe('standard');
    expect(devSwitchesFrom(paramValues(p)).god).toBe(true);
    expect(paramValue('record', p)).toBe('fresh');
  });

  it("read off the page as it starts: a practice run, the scene's params in the page's setup", () => {
    const setup = pageSetup(new URLSearchParams('?perf'));
    expect(setup.values.perf).toBe(true);
    expect(setup.practice).toBe(true);
    expect(setup.perfScene).toBe(PERF_SCENE);
    expect(setup.values.seed).toBe(3);
    expect(setup.switches.god).toBe(true);
  });

  it("keeps what the link gives beside it, and drops a quality (the tour sets each itself)", () => {
    const p = pageParams(new URLSearchParams('perf&seed=5&mode=pursuit&condition=night&quality=off'));
    expect(paramValue('seed', p)).toBe(5);
    expect(paramValue('mode', p)).toBe('pursuit');
    expect(qualityFrom(paramValues(p))).toBe('full');
    // Asked for nothing: the start's light check is worked out (and reported, not acted on).
    expect(paramValue('quality', p)).toBeNull();
    expect(perfScene(p)).toBe('seed=5&mode=pursuit&condition=night&threat=12&biome=temperate&bot=standard&god&discoveries=fresh&record=fresh');
  });
});

describe('?quality asked for, and ?lightcheck', () => {
  it('tells a quality asked for from none: none lets the start choose', () => {
    expect(paramValue('quality', new URLSearchParams(''))).toBeNull();
    expect(paramValue('quality', new URLSearchParams('quality=high'))).toBeNull();
    for (const q of QUALITIES) expect(paramValue('quality', new URLSearchParams(`quality=${q}`))).toBe(q);
  });

  it('is declared as a select of the causes, beside the quality, not a practice run (the title must show), and parsed', () => {
    expect(paramDef('lightcheck')).toMatchObject({ group: 'ground', practice: false, input: { kind: 'select' } });
    expect(PRACTICE_KEYS).not.toContain('lightcheck');
    expect(options('lightcheck')).toEqual([...LIGHT_CAUSES]);
    expect(LIGHT_CAUSES).toEqual(['software', 'slow', 'nowebgl2']);
    for (const c of LIGHT_CAUSES) expect(paramValue('lightcheck', new URLSearchParams(`lightcheck=${c}&quality=full`))).toBe(c);
    for (const q of ['', 'lightcheck', 'lightcheck=fast', 'lightcheck=SLOW']) expect(paramValue('lightcheck', new URLSearchParams(q))).toBeNull();
  });
});

describe('?slowstart, and where the start ends', () => {
  it('is declared as a plain number in the dev switches, not a practice run (the title must show), and parsed: 1 to 20, 1 without it', () => {
    expect(paramDef('slowstart')).toMatchObject({ group: 'dev', practice: false, input: { kind: 'number', min: 1, max: 20 } });
    expect(PRACTICE_KEYS).not.toContain('slowstart');
    expect(paramValue('slowstart', new URLSearchParams(''))).toBe(1);
    for (const [q, n] of [['slowstart=6', 6], ['slowstart=2.5', 2.5], ['slowstart=99', 20], ['slowstart=0', 1], ['slowstart=-3', 1], ['slowstart=slow', 1], ['slowstart', 1]] as const) {
      expect(paramValue('slowstart', new URLSearchParams(q)), q).toBe(n);
    }
  });

  it("leaves the page's params as they were: a plain visit is still the title, and no practice run", () => {
    expect(firstScreen(new URLSearchParams(''))).toBe('title');
    expect(firstScreen(new URLSearchParams('slowstart=8&dev'))).toBe('title');
    expect(firstScreen(new URLSearchParams('slowstart=8&seed=3'))).toBe('battle');
  });

  it("ends a practice link where BootScene takes it: a battle, or another first screen", () => {
    const at = (q: string) => firstScreen(new URLSearchParams(q));
    expect(at('quality=off')).toBe('title');
    expect(at('lightcheck=slow')).toBe('title');
    for (const q of ['seed=3', 'mode=assault', 'perf', 'endless', 'objective=2', 'objective=2&map=1']) expect(at(q), q).toBe('battle');
    for (const q of ['terrain', 'summary', 'summary=endless', 'event', 'map=2', 'depot=3', 'event&seed=4']) expect(at(q), q).toBe('screen');
  });
});

describe('?survivors and ?survivor (SPEC §3.2 "Survivors")', () => {
  it('?survivors is a plain number in the dev switches, not a practice run (the title must show), and parsed: 1 to 8, null without it', () => {
    expect(paramDef('survivors')).toMatchObject({ group: 'dev', practice: false, input: { kind: 'number', min: 1, max: 8 } });
    expect(PRACTICE_KEYS).not.toContain('survivors');
    for (const [q, n] of [['survivors=3', 3], ['survivors=1', 1], ['survivors=8', 8], ['survivors=20', 8], ['survivors=2.9', 2], ['', null], ['survivors', null], ['survivors=0', null], ['survivors=-2', null], ['survivors=some', null], ['survivor=2', null]] as const) {
      expect(paramValue('survivors', new URLSearchParams(q)), q).toBe(n);
    }
    expect(firstScreen(new URLSearchParams('survivors=3&commend=scrapMerchant'))).toBe('title');
  });

  it('?survivor is a number in Start that makes a practice run straight into its battle, and parsed: the K-th, from 1; null without it', () => {
    expect(paramDef('survivor')).toMatchObject({ group: 'start', practice: true, input: { kind: 'number', min: 1, max: 8 } });
    expect(PRACTICE_KEYS).toContain('survivor');
    for (const [q, k] of [['survivor=2', 2], ['survivor=1', 1], ['survivor=3.7', 3], ['', null], ['survivor', null], ['survivor=0', null], ['survivor=-1', null], ['survivor=x', null], ['survivors=3', null]] as const) {
      expect(paramValue('survivor', new URLSearchParams(q)), q).toBe(k);
    }
    for (const q of ['survivor=2', 'survivors=3&survivor=2', 'survivor=1&endless=4&biome=arctic', 'survivor=2&depot=3']) expect(firstScreen(new URLSearchParams(q)), q).toBe('battle');
    // Alone, ?endless is as it was.
    expect(paramValue('endless', new URLSearchParams('survivor=2'))).toBeNull();
    expect(paramValue('endless', new URLSearchParams('survivor=2&endless=4'))).toBe(4);
  });
});
