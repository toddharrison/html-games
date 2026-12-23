import { describe, expect, it, vi } from 'vitest';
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
import { JUGGERNAUT, PIECES } from '../../src/audio/music/scores';
import { LOOKS } from '../../src/render/looks';
import { BOT_STYLE_IDS, BOT_STYLES } from '../../src/content/botStyles';
import { apcFromUrl, attractFromUrl, botFromUrl, contextsFromUrl, firstScreenFromUrl, lightCheckFromUrl, slowStartFromUrl, pageParams, perfScene, PERF_SCENE, qualityAskedFromUrl, qualityFromUrl, seedFromUrl, commendFromUrl, endlessFromUrl, jumpTroopsFromUrl, laserFromUrl, modeFromUrl, radarFromUrl, monolithFromUrl, musicFromUrl, postFromUrl, recordFromUrl, sappersFromUrl, spawnFromUrl, wearFromUrl, weaponsFromUrl, devSwitchesFromUrl, threatFromUrl, summaryFromUrl, squallFromUrl, survivorFromUrl, survivorsFromUrl, trialFromUrl } from '../../src/config';
import { TRIAL_IDS } from '../../src/content/trials';
import { LIGHT_CAUSES, PARAM_DEFS, PRACTICE_KEYS, paramDef, QUALITIES } from '../../src/params';
import { ALL_UNITS, BOLT_ONS, loadoutOf, MIX_UNITS, MODULE_IDS, partRows, slotRows, toQuery, TRAILERS, trailerOf, wearPartsFor, writeLoadout } from '../../src/dev/scenario';
import { applyWear, practiceBehemoth, practiceRun } from '../../src/sim/practice';
import configSource from '../../src/config.ts?raw';

const options = (key: string) => {
  const input = paramDef(key)!.input;
  if (input.kind !== 'select') throw new Error(`?${key} isn't a select`);
  return input.options().map(([v]) => v);
};

describe('the URL params (params.ts)', () => {
  it('declares each key once', () => {
    const keys = PARAM_DEFS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('every declared param is read by config.ts', () => {
    // A param in the table that nothing parses would be a control in the builder that does nothing.
    for (const { key } of PARAM_DEFS) expect(configSource, `?${key} isn't parsed in config.ts`).toMatch(new RegExp(`(get|has|FromUrl)\\('${key}'`));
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
    expect(trialFromUrl(new URLSearchParams('trial=railgun'))).toEqual({ weapon: 'railgun', have: null });
    expect(trialFromUrl(new URLSearchParams('trial=railgun&trialcount=2'))).toEqual({ weapon: 'railgun', have: 2 });
    expect(trialFromUrl(new URLSearchParams('trial=heavyCannon'))).toBeUndefined();
    expect(trialFromUrl(new URLSearchParams('trialcount=2'))).toBeUndefined();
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
    expect(options('music')).toEqual(expect.arrayContaining([...Object.keys(PIECES), JUGGERNAUT.id]));
    expect(options('look')).toEqual(expect.arrayContaining(BIOME_IDS.flatMap((b) => LOOKS[b].map((l) => l.id))));
    expect(options('attract')).toEqual(Object.keys(CHASSIS));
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
    expect(weaponsFromUrl(p)).toEqual({ turret: other, prow: '-' });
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
    const p = new URLSearchParams({ addons: 'dorsalRing,ramPlow', grades: 'reactor:3', mods: 'turret.traverse:2', shells: 'turret:ap' });
    expect(practiceRun(9, loadoutOf(p)).behemoth).toEqual(practiceBehemoth(loadoutOf(p)));
  });
});

describe('the new params', () => {
  it('wear: percent left, clamped; unknown parts dropped', () => {
    const p = new URLSearchParams({ wear: 'treads:60,armor:150,ammo:-5,hull:3' });
    expect(wearFromUrl(p)).toEqual({ treads: 60, armor: 100, ammo: 0 });
    const b = practiceBehemoth(loadoutOf(new URLSearchParams()));
    const full = b.treads;
    applyWear(b, { treads: 50, ammo: 0 });
    expect(b.treads).toBe(full / 2);
    expect(b.hardpoints.every((h) => h.ammo === null || h.ammo === 0)).toBe(true);
  });

  it('wear reaches the weapons, the add-ons, the trailer, and its modules', () => {
    const p = new URLSearchParams({ wear: 'weapons:10,addons:0,trailer:50,modules:40' });
    expect(wearFromUrl(p)).toEqual({ weapons: 10, addons: 0, trailer: 50, modules: 40 });
    const b = practiceBehemoth(loadoutOf(new URLSearchParams({ addons: 'ramPlow,ecmSuite,outerTreads,sponsonL', trailer: 'missilePod,hunterBay' })));
    const before = structuredClone(b);
    applyWear(b, wearFromUrl(p));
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
    expect(wearFromUrl(p)).toEqual({ treads: 40, treadsAL: 80, treadsAR: 80, legFR: 0 });
    // A Dreadnought with its fore and aft treads worn apart.
    const d = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'dreadnought' })));
    const full = d.treads;
    applyWear(d, wearFromUrl(p));
    expect([d.treads, ...d.drive!]).toEqual([full * 0.4, full * 0.4, full * 0.8, full * 0.8]);
    // A Strider with one leg wrecked and the rest whole.
    const s = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'strider' })));
    const leg = s.treads;
    applyWear(s, wearFromUrl(new URLSearchParams({ wear: 'legFR:0' })));
    expect([s.treads, ...s.drive!]).toEqual([leg, 0, leg, leg]);
    // The builder offers the chosen hull's sets after the treads.
    expect(wearPartsFor(new URLSearchParams({ chassis: 'strider' })).slice(0, 4)).toEqual(['treads', 'legFR', 'legAL', 'legAR']);
    expect(wearPartsFor(new URLSearchParams())).not.toContain('legFR');
  });

  it("wear's stores spend the bays' loads, drones, and hunter magazines, whole ones", () => {
    const p = new URLSearchParams({ wear: 'stores:0' });
    expect(wearFromUrl(p)).toEqual({ stores: 0 });
    const b = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'carrier', trailer: 'ammoBunker,droneBay' })));
    applyWear(b, wearFromUrl(p));
    expect(b.trailer!.bays.map((bay) => bay!.loads)).toEqual([0, 0]);
    expect(b.deck!.map((bay) => bay!.loads)).toEqual([0, 0, 0]);
    expect(b.deck![2]!.magazines).toBe(0);
    const half = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'carrier' })));
    applyWear(half, { stores: 50 });
    expect(half.deck!.map((bay) => bay!.loads)).toEqual([1, 1, 1]);
    // Ammo is still the weapons' rounds alone.
    const ammo = practiceBehemoth(loadoutOf(new URLSearchParams({ chassis: 'carrier' })));
    applyWear(ammo, { ammo: 0 });
    expect(ammo.deck!.map((bay) => bay!.loads)).toEqual([3, 3, 3]);
  });

  it('spawn: known units with whole counts', () => {
    expect(spawnFromUrl(new URLSearchParams({ spawn: 'lightTank:2,nobody:3,heavyTank:0' }))).toEqual({ lightTank: 2 });
  });

  it('sappers: a team in one state, on a component if one is named; a practice param in the Enemy section', () => {
    const read = (s: string) => sappersFromUrl(new URLSearchParams({ sappers: s }));
    expect(read('climb')).toEqual({ state: 'climb' });
    expect(read('aboard')).toEqual({ state: 'aboard' });
    expect(read('aboard:turret')).toEqual({ state: 'aboard', component: 'turret' });
    expect(read('set:reactor')).toEqual({ state: 'set', component: 'reactor' });
    expect(read('laid')).toEqual({ state: 'laid' });
    expect(read('picnic')).toBeNull();
    expect(read('')).toBeNull();
    expect(sappersFromUrl(new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('sappers');
    expect(paramDef('sappers')).toMatchObject({ group: 'enemy', input: { kind: 'text' } });
  });

  it('jumptroops: a pair leaping, one held in the air, or both held on the ground; a practice param in the Enemy section', () => {
    const read = (s: string) => jumpTroopsFromUrl(new URLSearchParams({ jumptroops: s }));
    expect(read('leap')).toBe('leap');
    expect(read('air')).toBe('air');
    expect(read('ground')).toBe('ground');
    expect(read('moon')).toBeNull();
    expect(jumpTroopsFromUrl(new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('jumptroops');
    expect(paramDef('jumptroops')).toMatchObject({ group: 'enemy', input: { kind: 'select' } });
    expect(options('jumptroops')).toEqual(['leap', 'air', 'ground']);
  });

  it('radar: a mobile radar beside a field battery, beside a missile launcher, or alone; a practice param in the Enemy section', () => {
    const read = (s: string) => radarFromUrl(new URLSearchParams({ radar: s }));
    expect(read('battery')).toBe('battery');
    expect(read('launcher')).toBe('launcher');
    expect(read('none')).toBe('none');
    expect(read('dish')).toBeNull();
    expect(radarFromUrl(new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('radar');
    expect(paramDef('radar')).toMatchObject({ group: 'enemy', input: { kind: 'select' } });
    expect(options('radar')).toEqual(['battery', 'launcher', 'none']);
  });

  it('laser: a heavy laser tower in view ahead, far ahead past the frame, or on every Breach wall; a practice param in the Enemy section', () => {
    const read = (s: string) => laserFromUrl(new URLSearchParams({ laser: s }));
    expect(read('near')).toBe('near');
    expect(read('far')).toBe('far');
    expect(read('wall')).toBe('wall');
    expect(read('beam')).toBeNull();
    expect(laserFromUrl(new URLSearchParams())).toBeNull();
    expect(PRACTICE_KEYS).toContain('laser');
    expect(paramDef('laser')).toMatchObject({ group: 'enemy', input: { kind: 'select' } });
    expect(options('laser')).toEqual(['near', 'far', 'wall']);
  });

  it('post: a Decapitation objective battle’s command post forced mobile or static; a practice param in the Battle section', () => {
    const read = (s: string) => postFromUrl(new URLSearchParams({ post: s }));
    expect(read('mobile')).toBe('mobile');
    expect(read('static')).toBe('static');
    expect(read('tracked')).toBeUndefined();
    expect(postFromUrl(new URLSearchParams())).toBeUndefined();
    expect(PRACTICE_KEYS).toContain('post');
    expect(paramDef('post')).toMatchObject({ group: 'battle', input: { kind: 'select' } });
    expect(options('post')).toEqual(['mobile', 'static']);
  });

  it('apc: an APC on its run or unloading, with the load written (teams inside / what rides) or one drawn; practice params in the Enemy section', () => {
    const read = (q: Record<string, string>) => apcFromUrl(new URLSearchParams(q));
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
    expect(musicFromUrl(new URLSearchParams({ music: 'arctic' }))).toBe(PIECES.arctic);
    expect(musicFromUrl(new URLSearchParams({ music: PIECES.desert.id }))).toBe(PIECES.desert);
    expect(musicFromUrl(new URLSearchParams({ music: 'juggernaut' }))).toBe(JUGGERNAUT);
    expect(musicFromUrl(new URLSearchParams({ music: 'off' }))).toBe('off');
    expect(musicFromUrl(new URLSearchParams({ music: 'kazoo' }))).toBeUndefined();
  });

  it("attract: a hull the title's preview holds on, without making a practice run", () => {
    expect(attractFromUrl(new URLSearchParams({ attract: 'strider' }))).toBe('strider');
    expect(attractFromUrl(new URLSearchParams({ attract: 'kazoo' }))).toBeUndefined();
    expect(attractFromUrl(new URLSearchParams())).toBeUndefined();
  });

  it('bot: a play style at the controls, read only with the dev console on, without making a practice run', () => {
    const def = paramDef('bot')!;
    expect(def.group).toBe('dev');
    expect(def.practice).toBe(false);
    // The builder's control: exactly the styles, named (its blank default is off).
    expect(options('bot')).toEqual([...BOT_STYLE_IDS]);
    if (def.input.kind !== 'select') throw new Error('?bot is a select');
    expect(def.input.options().map(([, label]) => label)).toEqual(BOT_STYLE_IDS.map((id) => BOT_STYLES[id].name));
    for (const id of BOT_STYLE_IDS) expect(botFromUrl(new URLSearchParams({ bot: id }), true)).toBe(id);
    expect(botFromUrl(new URLSearchParams({ bot: 'kazoo' }), true)).toBeNull();
    expect(botFromUrl(new URLSearchParams(), true)).toBeNull();
    // Without the dev console (a public build with no ?dev), the param does nothing.
    expect(botFromUrl(new URLSearchParams({ bot: 'standard' }), false)).toBeNull();
  });

  it("record and commend: the service record's dev switches, without making a practice run or needing the dev console", () => {
    for (const k of ['record', 'commend']) {
      expect(paramDef(k)!.group).toBe('dev');
      expect(paramDef(k)!.practice).toBe(false);
    }
    expect(options('record')).toEqual(['fresh', 'all']);
    expect(recordFromUrl(new URLSearchParams('record=all'))).toBe('all');
    expect(recordFromUrl(new URLSearchParams('record=fresh'))).toBe('fresh');
    expect(recordFromUrl(new URLSearchParams('record=kazoo'))).toBeUndefined();
    expect(recordFromUrl(new URLSearchParams())).toBeUndefined();
    // Granted by id, taken back with a -; unknown ids are ignored.
    expect(paramDef('commend')!.input.kind).toBe('text');
    expect(commendFromUrl(new URLSearchParams('commend=skirtChaser,-deepStrike, hardLine ,kazoo,-kazoo,-toString,'))).toEqual({ grant: ['skirtChaser', 'hardLine'], revoke: ['deepStrike'] });
    expect(commendFromUrl(new URLSearchParams('commend='))).toEqual({ grant: [], revoke: [] });
    expect(commendFromUrl(new URLSearchParams())).toEqual({ grant: [], revoke: [] });
    expect(commendFromUrl(new URLSearchParams({ commend: COMMENDATION_IDS.join(',') })).grant).toEqual(COMMENDATION_IDS);
    // The builder's hint names every id there is to type.
    for (const id of COMMENDATION_IDS) expect(paramDef('commend')!.help).toContain(id);
  });

  it('threat and the dev switches', () => {
    expect(threatFromUrl(new URLSearchParams({ threat: '12.5' }))).toBe(12.5);
    expect(threatFromUrl(new URLSearchParams({ threat: '' }))).toBeUndefined();
    expect(devSwitchesFromUrl(new URLSearchParams('god&speed=0.5'))).toEqual({ god: true, freeze: false, nospawns: false, debug: false, speed: 0.5 });
  });

  it("a Pursuit and its Monolith: the mode, the starting lead in the HUD's meters, the pace share", () => {
    expect(modeFromUrl(new URLSearchParams('mode=pursuit'))).toBe('pursuit');
    expect(options('mode')).toContain('pursuit');
    expect(monolithFromUrl(new URLSearchParams('mode=pursuit'))).toBeUndefined();
    expect(monolithFromUrl(new URLSearchParams('lead=12&monolith=1.5'))).toEqual({ lead: 120, pace: 1.5 });
    // 0 is a lead too: caught at once.
    expect(monolithFromUrl(new URLSearchParams('lead=0'))).toEqual({ lead: 0 });
    expect(monolithFromUrl(new URLSearchParams('monolith=1.1'))).toEqual({ pace: 1.1 });
    expect(monolithFromUrl(new URLSearchParams('rocket=8&battery=0'))).toEqual({ battery: 0, rocket: 8 });
    // Its batteries and bays: the seconds between volleys and releases, 0 for none.
    expect(monolithFromUrl(new URLSearchParams('battery=5&bays=0'))).toEqual({ battery: 5, bays: 0 });
    expect(monolithFromUrl(new URLSearchParams('lead=8&monolith=1&battery=0'))).toEqual({ lead: 80, pace: 1, battery: 0 });
    expect(monolithFromUrl(new URLSearchParams('lead=&monolith=fast'))).toBeUndefined();
    // Plain values, so the builder draws them itself; alone they do nothing, so they don't make a practice run.
    for (const k of ['lead', 'monolith']) {
      expect(paramDef(k)?.input.kind).toBe('number');
      expect(PRACTICE_KEYS).not.toContain(k);
    }
  });

  it('endless: No extraction from the start or from supply line N, a practice start; and its summary preview', () => {
    expect(endlessFromUrl(new URLSearchParams())).toBeNull();
    expect(endlessFromUrl(new URLSearchParams('endless'))).toBe(0);
    expect(endlessFromUrl(new URLSearchParams('endless='))).toBe(0);
    expect(endlessFromUrl(new URLSearchParams('endless=8'))).toBe(8);
    expect(endlessFromUrl(new URLSearchParams('endless=20.7'))).toBe(20);
    expect(endlessFromUrl(new URLSearchParams('endless=-3'))).toBe(0);
    expect(endlessFromUrl(new URLSearchParams('endless=far'))).toBe(0);
    // A start of its own: the builder's start options offer it, and it skips the title.
    expect(paramDef('endless')).toMatchObject({ group: 'start', practice: true, input: { kind: 'widget', widget: 'start' } });
    expect(PRACTICE_KEYS).toContain('endless');
    expect(summaryFromUrl(new URLSearchParams('summary=endless'))).toBe('endless');
    expect(summaryFromUrl(new URLSearchParams('summary=destroyed'))).toBe('destroyed');
    expect(summaryFromUrl(new URLSearchParams('summary'))).toBe('won');
    expect(paramDef('summary')!.help).toContain('endless');
  });
});

describe('?squall=', () => {
  it('now opens a storm battle in a squall; anything else is nothing; a practice param', () => {
    expect(squallFromUrl(new URLSearchParams('squall=now'))).toBe(true);
    expect(squallFromUrl(new URLSearchParams('squall=1'))).toBe(false);
    expect(squallFromUrl(new URLSearchParams(''))).toBe(false);
    expect(options('squall')).toEqual(['now']);
    expect(PRACTICE_KEYS).toContain('squall');
  });
});

describe('?contexts=', () => {
  it("puts the music on a context of its own by default, both on one with `one`, in the builder's Music section, not a practice run", () => {
    expect(contextsFromUrl(new URLSearchParams(''))).toBe('two');
    expect(contextsFromUrl(new URLSearchParams('contexts=one'))).toBe('one');
    expect(contextsFromUrl(new URLSearchParams('contexts=two'))).toBe('two');
    expect(contextsFromUrl(new URLSearchParams('contexts=3'))).toBe('two');
    expect(options('contexts')).toEqual(['two', 'one']);
    expect(paramDef('contexts')!.group).toBe('audio');
    expect(PRACTICE_KEYS).not.toContain('contexts');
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
    expect(seedFromUrl(p)).toBe(3);
    expect(modeFromUrl(p)).toBe('assault');
    expect(threatFromUrl(p)).toBe(12);
    expect(botFromUrl(p, true)).toBe('standard');
    expect(devSwitchesFromUrl(p).god).toBe(true);
    expect(recordFromUrl(p)).toBe('fresh');
  });

  it('read off the page at load: a practice run, the scene\'s params in every parser', async () => {
    vi.stubGlobal('window', { location: { search: '?perf' } });
    vi.resetModules();
    try {
      const config = await import('../../src/config');
      expect(config.PERF).toBe(true);
      expect(config.PRACTICE).toBe(true);
      expect(config.perfScene()).toBe(PERF_SCENE);
      expect(config.seedFromUrl()).toBe(3);
      expect(config.devSwitchesFromUrl().god).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });

  it("keeps what the link gives beside it, and drops a quality (the tour sets each itself)", () => {
    const p = pageParams(new URLSearchParams('perf&seed=5&mode=pursuit&condition=night&quality=off'));
    expect(seedFromUrl(p)).toBe(5);
    expect(modeFromUrl(p)).toBe('pursuit');
    expect(qualityFromUrl(p)).toBe('full');
    // Asked for nothing: the start's light check is worked out (and reported, not acted on).
    expect(qualityAskedFromUrl(p)).toBeNull();
    expect(perfScene(p)).toBe('seed=5&mode=pursuit&condition=night&threat=12&biome=temperate&bot=standard&god&discoveries=fresh&record=fresh');
  });
});

describe('?quality asked for, and ?lightcheck', () => {
  it('tells a quality asked for from none: none lets the start choose', () => {
    expect(qualityAskedFromUrl(new URLSearchParams(''))).toBeNull();
    expect(qualityAskedFromUrl(new URLSearchParams('quality=high'))).toBeNull();
    for (const q of QUALITIES) expect(qualityAskedFromUrl(new URLSearchParams(`quality=${q}`))).toBe(q);
  });

  it('is declared as a select of the causes, beside the quality, not a practice run (the title must show), and parsed', () => {
    expect(paramDef('lightcheck')).toMatchObject({ group: 'ground', practice: false, input: { kind: 'select' } });
    expect(PRACTICE_KEYS).not.toContain('lightcheck');
    expect(options('lightcheck')).toEqual([...LIGHT_CAUSES]);
    expect(LIGHT_CAUSES).toEqual(['software', 'slow', 'nowebgl2']);
    for (const c of LIGHT_CAUSES) expect(lightCheckFromUrl(new URLSearchParams(`lightcheck=${c}&quality=full`))).toBe(c);
    for (const q of ['', 'lightcheck', 'lightcheck=fast', 'lightcheck=SLOW']) expect(lightCheckFromUrl(new URLSearchParams(q))).toBeNull();
  });
});

describe('?slowstart, and where the start ends', () => {
  it('is declared as a plain number in the dev switches, not a practice run (the title must show), and parsed: 1 to 20, 1 without it', () => {
    expect(paramDef('slowstart')).toMatchObject({ group: 'dev', practice: false, input: { kind: 'number', min: 1, max: 20 } });
    expect(PRACTICE_KEYS).not.toContain('slowstart');
    expect(slowStartFromUrl(new URLSearchParams(''))).toBe(1);
    for (const [q, n] of [['slowstart=6', 6], ['slowstart=2.5', 2.5], ['slowstart=99', 20], ['slowstart=0', 1], ['slowstart=-3', 1], ['slowstart=slow', 1], ['slowstart', 1]] as const) {
      expect(slowStartFromUrl(new URLSearchParams(q)), q).toBe(n);
    }
  });

  it("leaves the page's params as they were: a plain visit is still the title, and no practice run", () => {
    expect(firstScreenFromUrl(new URLSearchParams(''))).toBe('title');
    expect(firstScreenFromUrl(new URLSearchParams('slowstart=8&dev'))).toBe('title');
    expect(firstScreenFromUrl(new URLSearchParams('slowstart=8&seed=3'))).toBe('battle');
  });

  it("ends a practice link where BootScene takes it: a battle, or another first screen", () => {
    const at = (q: string) => firstScreenFromUrl(new URLSearchParams(q));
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
      expect(survivorsFromUrl(new URLSearchParams(q)), q).toBe(n);
    }
    expect(firstScreenFromUrl(new URLSearchParams('survivors=3&commend=scrapMerchant'))).toBe('title');
  });

  it('?survivor is a number in Start that makes a practice run straight into its battle, and parsed: the K-th, from 1; null without it', () => {
    expect(paramDef('survivor')).toMatchObject({ group: 'start', practice: true, input: { kind: 'number', min: 1, max: 8 } });
    expect(PRACTICE_KEYS).toContain('survivor');
    for (const [q, k] of [['survivor=2', 2], ['survivor=1', 1], ['survivor=3.7', 3], ['', null], ['survivor', null], ['survivor=0', null], ['survivor=-1', null], ['survivor=x', null], ['survivors=3', null]] as const) {
      expect(survivorFromUrl(new URLSearchParams(q)), q).toBe(k);
    }
    for (const q of ['survivor=2', 'survivors=3&survivor=2', 'survivor=1&endless=4&biome=arctic', 'survivor=2&depot=3']) expect(firstScreenFromUrl(new URLSearchParams(q)), q).toBe('battle');
    // Alone, ?endless is as it was.
    expect(endlessFromUrl(new URLSearchParams('survivor=2'))).toBeNull();
    expect(endlessFromUrl(new URLSearchParams('survivor=2&endless=4'))).toBe(4);
  });
});
