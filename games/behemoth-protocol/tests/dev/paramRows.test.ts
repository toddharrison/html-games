import { describe, expect, expectTypeOf, it } from 'vitest';
import { ADDONS } from '../../src/content/addons';
import { bakeVoices } from '../../src/audio/music/bake';
import { apcFrom, botFrom, firstScreenFrom, isPractice, monolithFrom, pageSetup, qualityFrom, recipeFrom, trialFrom } from '../../src/config';
import { PARAM_DEFS, paramValue, paramValues, type ParamKey, type ParamValues } from '../../src/params';
import { flag, list, number, oneOf, pairs, readUrlParam, readUrlParams, someOf, type UrlParam } from '../../src/urlParams';

/**
 * The URL params' rows parse themselves (cleanup step 3a): the machinery in `urlParams.ts` on a table
 * made here, then the game's table in `params.ts`. The pins below are what the old hand-written
 * parsers in `config.ts` gave, taken from the side-by-side run of the old code beside the table
 * (FEATURES §1 "The architecture review's cleanup", Step 3a) and written as literals.
 */

const q = (s: string) => new URLSearchParams(s);

describe('the machinery (urlParams.ts), on a table made here', () => {
  it('a flag: present with any value or none', () => {
    for (const [s, v] of [['', false], ['f', true], ['f=', true], ['f=0', true], ['f=x&f=y', true], ['g', false]] as const) expect(readUrlParam({ key: 'f', parse: flag }, q(s)), s).toBe(v);
  });

  it('one of a list: exactly one of its values, else the fallback; a repeated key reads the first', () => {
    const row = { key: 'k', parse: oneOf(['on', 'off']) };
    const withNull = { key: 'k', parse: oneOf(['on', 'off'], null) };
    for (const [s, v] of [['', undefined], ['k', undefined], ['k=', undefined], ['k=on', 'on'], ['k=off', 'off'], ['k=ON', undefined], ['k=%20on', undefined], ['k=x', undefined], ['k=on&k=off', 'on'], ['k=x&k=on', undefined]] as const) {
      expect(readUrlParam(row, q(s)), s).toBe(v);
      expect(readUrlParam(withNull, q(s)), s).toBe(v ?? null);
    }
  });

  it('some of a list: the ones named by commas, in the list\'s order, each once', () => {
    const row = { key: 'k', parse: someOf(['a', 'b', 'c']) };
    for (const [s, v] of [['', []], ['k', []], ['k=c,a', ['a', 'c']], ['k=%20b%20,x,b', ['b']], ['k=a,,', ['a']], ['k=A', []], ['k=b&k=a', ['b']]] as const) expect(readUrlParam(row, q(s)), s).toEqual(v);
  });

  it('a list: by commas, each trimmed; nothing is none', () => {
    for (const [s, v] of [['', []], ['k', []], ['k=a,%20b%20,', ['a', 'b', '']], ['k=-', ['-']], ['k=a&k=b', ['a']]] as const) expect(readUrlParam({ key: 'k', parse: list }, q(s)), s).toEqual(v);
  });

  it('pairs: key:value by commas, each side trimmed, half pairs dropped, the last of a key kept', () => {
    for (const [s, v] of [['', {}], ['k', {}], ['k=a:1,b:2', { a: '1', b: '2' }], ['k=%20a%20:%201%20', { a: '1' }], ['k=a:,:b,c', {}], ['k=a:1:2', { a: '1' }], ['k=a:1,a:2', { a: '2' }], ['k=a:1&k=b:2', { a: '1' }]] as const) expect(readUrlParam({ key: 'k', parse: pairs }, q(s)), s).toEqual(v);
  });

  it('a number: absent, blank, bad, rounded, and held to its range as its rule says', () => {
    // Blank text (empty, or only spaces) is the key not given, unless the rule says it is bad or 0.
    const plain = number({ absent: null });
    const sized = number({ blank: 'bad', min: 0 });
    const count = number({ absent: null, bad: 1, blank: 'zero', whole: true, min: 1, below: 'clamp', max: 8 });
    const over = number({ absent: 7, over: 0 });
    const cases: [string | null, number | null, number | undefined, number | null, number][] = [
      // text, plain, sized, count, over
      [null, null, undefined, null, 7],
      ['', null, undefined, 1, 7],
      [' ', null, undefined, 1, 7],
      ['3', 3, 3, 3, 3],
      [' 3 ', 3, 3, 3, 3],
      ['2.7', 2.7, 2.7, 2, 2.7],
      ['0', 0, 0, 1, 7],
      ['-1', -1, undefined, 1, 7],
      ['8', 8, 8, 8, 8],
      ['9', 9, 9, 8, 9],
      ['1e3', 1000, 1000, 8, 1000],
      ['0x10', 16, 16, 8, 16],
      ['Infinity', null, undefined, 1, 7],
      ['x', null, undefined, 1, 7],
      ['3x', null, undefined, 1, 7],
    ];
    for (const [text, a, b, c, d] of cases) {
      expect(plain(text), `${text}`).toBe(a);
      expect(sized(text), `${text}`).toBe(b);
      expect(count(text), `${text}`).toBe(c);
      expect(over(text), `${text}`).toBe(d);
    }
    // A repeated key reads the first.
    expect(readUrlParam({ key: 'n', parse: plain }, q('n=4&n=5'))).toBe(4);
  });

  it('reads a table whole into one record, each value of its row\'s type', () => {
    const table = [
      { key: 'on', parse: flag },
      { key: 'pick', parse: oneOf(['a', 'b'], null) },
      { key: 'n', parse: number({ absent: 1, min: 1 }) },
      { key: 'ids', parse: list },
    ] as const satisfies readonly UrlParam[];
    const all = readUrlParams(table, q('on&pick=b&n=x&ids=a,b&other=1'));
    expect(all).toStrictEqual({ on: true, pick: 'b', n: 1, ids: ['a', 'b'] });
    expect(readUrlParams(table, q(''))).toStrictEqual({ on: false, pick: null, n: 1, ids: [] });
    // The value's type is carried by the row: the typecheck is the proof (these lines fail it if a type is lost).
    expectTypeOf(all).toEqualTypeOf<{ on: boolean; pick: 'a' | 'b' | null; n: number; ids: string[] }>();
    expectTypeOf(oneOf(['x', 'y'], 'z')).returns.toEqualTypeOf<'x' | 'y' | 'z'>();
    expectTypeOf(number({ absent: null, bad: 0 })).returns.toEqualTypeOf<number | null>();
  });
});

describe("the game's table (params.ts)", () => {
  it('every row has its parse, and the table reads to one value a key: declared but not parsed cannot be written', () => {
    // Since `ParamDef` carries `parse`, a row without one fails the typecheck; this is the same promise at run time.
    for (const def of PARAM_DEFS) expect(typeof def.parse, `?${def.key}`).toBe('function');
    expect(Object.keys(paramValues(q('')))).toEqual(PARAM_DEFS.map((d) => d.key));
    // A key not in the table fails the typecheck where a param is read.
    expectTypeOf(paramValue<'seed'>).parameter(0).toEqualTypeOf<'seed'>();
    expectTypeOf<'kazoo'>().not.toExtend<ParamKey>();
    expectTypeOf<ParamValues['seed']>().toEqualTypeOf<number | null>();
  });

  it("an empty address reads every row's default, as the old parsers did", () => {
    const defaults = paramValues(q(''));
    expect(defaults).toStrictEqual({
      objective: null, map: null, depot: null, event: null, summary: null, endless: null, survivor: null,
      seed: null, difficulty: undefined, sectors: undefined, sector: null, directive: undefined, maprivers: undefined, salvage: undefined,
      mode: undefined, strength: undefined, threat: undefined, guard: undefined, post: undefined, pace: undefined, exit: null, lead: undefined, monolith: undefined, battery: undefined, bays: undefined, rocket: undefined, train: undefined,
      biome: undefined, citygun: undefined, cutting: undefined, overpass: undefined, river: undefined, approach: undefined, look: undefined, condition: undefined, sun: null, fire: [], squall: false, lamps: {}, quality: null, lightcheck: null, lightrate: null, lightratecheck: null,
      doctrine: undefined, enemygen: undefined, mix: undefined, farbank: undefined, boats: undefined, sappers: null, jumptroops: null, radar: null, scrambler: undefined, laser: null, apc: null, apcload: null, regiment: null, trench: undefined, dig: undefined, jeep: null, chaser: null, spawn: {},
      chassis: undefined, drift: undefined, addons: [], trailer: null, deck: null, weapons: {}, gens: {}, trial: undefined, trialcount: null, shells: {}, bindings: {}, grades: {}, armor: undefined, mods: {},
      wear: {}, immobilize: null, cookoff: null,
      music: undefined, latency: 'playback', rate: 'auto', contexts: 'two', bake: null, heat: undefined, desk: false,
      discoveries: undefined, record: undefined, commend: { grant: [], revoke: [] }, locks: undefined, survivors: null, god: false, freeze: false, nospawns: false, debug: false, speed: 1, attract: undefined, bot: null, perf: false, slowstart: 1, res: { width: 576, height: 324 },
      dev: false, terrain: false,
    });
  });

  it("read whole, the record agrees with each row read alone and with the page's setup", () => {
    const links = ['', 'seed=3&mode=assault&god&freeze', 'seed=3&depot=0&salvage=1000.9', 'seed=37&biome=temperate&look=spring&fire=ahead,plasma,kazoo&condition=night', 'seed=3&weapons=turret:heavyLaser,prow:plasmaThrower&wear=treads:40,armor:150', 'mode=pursuit&seed=3&lead=12&monolith=1.5&battery=0', 'seed=3&apc=drop&apcload=sappers,infantry/jumpTroops', 'survivors=12&commend=scrapMerchant&lamps=traffic:on&music=off&bake=legno'];
    for (const link of links) {
      const p = q(link);
      const all = paramValues(p);
      const setup = pageSetup(p);
      expect(paramValue('seed', p), link).toBe(all.seed);
      expect(paramValue('mode', p), link).toBe(all.mode);
      expect(paramValue('depot', p), link).toBe(all.depot);
      expect(paramValue('salvage', p), link).toBe(all.salvage);
      expect(setup.recipe.biome, link).toBe(all.biome);
      expect(paramValue('look', p), link).toBe(all.look);
      expect(paramValue('fire', p), link).toEqual(all.fire);
      expect(paramValue('condition', p), link).toBe(all.condition);
      expect(setup.loadout.weapons, link).toEqual(all.weapons);
      expect(paramValue('wear', p), link).toEqual(all.wear);
      expect(setup.monolith?.lead, link).toBe(all.lead);
      expect(setup.monolith?.pace, link).toBe(all.monolith);
      expect(setup.apc?.load ?? null, link).toEqual(all.apc === null ? null : all.apcload);
      expect(paramValue('survivors', p), link).toBe(all.survivors);
      expect(paramValue('commend', p), link).toEqual(all.commend);
      expect(paramValue('lamps', p), link).toEqual(all.lamps);
      expect(paramValue('music', p), link).toBe(all.music);
      expect(setup.switches, link).toEqual({ god: all.god, freeze: all.freeze, nospawns: all.nospawns, debug: all.debug, speed: all.speed });
    }
  });
});

describe('what the old parsers gave, pinned (each row)', () => {
  /** An address, the row read, and what it reads to. */
  const PINS: [query: string, key: ParamKey, value: unknown][] = [
    ['objective', 'objective', 1],
    ['objective=3', 'objective', 3],
    ['objective=2.7', 'objective', 2],
    ['objective=0', 'objective', 1],
    ['objective=-2', 'objective', 1],
    ['objective=x', 'objective', 1],
    ['map', 'map', 1],
    ['map=2', 'map', 2],
    ['map=0', 'map', 1],
    ['map=x', 'map', 1],
    ['depot', 'depot', 1],
    ['depot=9', 'depot', 9],
    ['depot=0', 'depot', 1],
    ['depot=x', 'depot', 1],
    ['event', 'event', 'random'],
    ['event=convoy', 'event', 'convoy'],
    ['event=kazoo', 'event', 'random'],
    ['event=constructor', 'event', 'random'],
    ['summary', 'summary', 'won'],
    ['summary=failed', 'summary', 'failed'],
    ['summary=destroyed', 'summary', 'destroyed'],
    ['summary=endless', 'summary', 'endless'],
    ['summary=won', 'summary', 'won'],
    ['summary=kazoo', 'summary', 'won'],
    ['endless', 'endless', 0],
    ['endless=4', 'endless', 4],
    ['endless=2.5', 'endless', 2],
    ['endless=-3', 'endless', 0],
    ['endless=x', 'endless', 0],
    ['endless=1000', 'endless', 1000],
    ['endless=1001', 'endless', 1000],
    ['endless=1e15', 'endless', 1000],
    ['endless=Infinity', 'endless', 0],
    ['survivor', 'survivor', null],
    ['survivor=2', 'survivor', 2],
    ['survivor=2.9', 'survivor', 2],
    ['survivor=0', 'survivor', null],
    ['survivor=x', 'survivor', null],
    ['seed', 'seed', null],
    ['seed=', 'seed', null],
    ['seed=%20', 'seed', null],
    ['seed=0', 'seed', 0],
    ['seed=3', 'seed', 3],
    ['seed=-1', 'seed', 4294967295],
    ['seed=1.5', 'seed', 1],
    ['seed=x', 'seed', null],
    ['seed=1e3', 'seed', 1000],
    ['difficulty', 'difficulty', undefined],
    ['difficulty=hard', 'difficulty', 'hard'],
    ['difficulty=Hard', 'difficulty', undefined],
    ['difficulty=constructor', 'difficulty', undefined],
    ['sectors', 'sectors', undefined],
    ['sectors=', 'sectors', undefined],
    ['sectors=0', 'sectors', 1],
    ['sectors=3', 'sectors', 3],
    ['sectors=99', 'sectors', 5],
    ['sectors=2.5', 'sectors', 2],
    ['sectors=x', 'sectors', undefined],
    ['directive=decapitation', 'directive', 'decapitation'],
    ['directive=x', 'directive', undefined],
    ['salvage', 'salvage', undefined],
    ['salvage=%20', 'salvage', undefined],
    ['salvage=1000.9', 'salvage', 1000],
    ['salvage=-5', 'salvage', undefined],
    ['salvage=x', 'salvage', undefined],
    ['salvage=0x10', 'salvage', 16],
    ['mode=pursuit', 'mode', 'pursuit'],
    ['mode=Pursuit', 'mode', undefined],
    ['mode=toString', 'mode', undefined],
    ['strength=strong', 'strength', 'strong'],
    ['strength=objective', 'strength', 'objective'],
    ['strength=x', 'strength', undefined],
    ['threat', 'threat', undefined],
    ['threat=%20', 'threat', undefined],
    ['threat=12', 'threat', 12],
    ['threat=2.5', 'threat', 2.5],
    ['threat=0', 'threat', 0],
    ['threat=-1', 'threat', undefined],
    ['guard=on', 'guard', 'on'],
    ['guard=off', 'guard', 'off'],
    ['guard=x', 'guard', undefined],
    ['post=mobile', 'post', 'mobile'],
    ['post=static', 'post', 'static'],
    ['post=x', 'post', undefined],
    ['pace', 'pace', undefined],
    ['pace=2', 'pace', 2],
    ['pace=0.05', 'pace', 0.05],
    ['pace=0', 'pace', undefined],
    ['pace=-1', 'pace', undefined],
    ['exit', 'exit', null],
    // In the HUD's metres, two world units a metre since Dec 26, 2026: the address five times what it was for the same line.
    ['exit=300', 'exit', 600],
    ['exit=7.5', 'exit', 15],
    ['exit=0', 'exit', null],
    ['exit=-1', 'exit', null],
    ['lead', 'lead', undefined],
    ['lead=60', 'lead', 120],
    ['lead=0', 'lead', 0],
    ['lead=-1', 'lead', undefined],
    ['monolith=1.5', 'monolith', 1.5],
    ['monolith=x', 'monolith', undefined],
    ['battery=0', 'battery', 0],
    ['battery', 'battery', undefined],
    ['bays=6', 'bays', 6],
    ['rocket=8', 'rocket', 8],
    ['rocket=x', 'rocket', undefined],
    ['train', 'train', undefined],
    ['train=engine,railgun,gun,ammo,box,engine', 'train', ['engine', 'railwayGun', 'gunCar', 'ammoCar', 'boxcar', 'engine']],
    ['train=kazoo', 'train', undefined],
    ['biome=arctic', 'biome', 'arctic'],
    ['biome=kazoo', 'biome', undefined],
    ['biome=constructor', 'biome', undefined],
    ['citygun=on', 'citygun', 'on'],
    ['citygun=off', 'citygun', 'off'],
    ['citygun=x', 'citygun', undefined],
    ['cutting=on', 'cutting', 'on'],
    ['cutting=off', 'cutting', 'off'],
    ['cutting=x', 'cutting', undefined],
    ['overpass=on', 'overpass', 'on'],
    ['overpass=off', 'overpass', 'off'],
    ['overpass=x', 'overpass', undefined],
    ['river', 'river', 'on'],
    ['river=', 'river', 'on'],
    ['river=on', 'river', 'on'],
    ['river=left', 'river', 'left'],
    ['river=right', 'river', 'right'],
    ['river=off', 'river', undefined],
    ['river=kazoo', 'river', undefined],
    ['maprivers=all', 'maprivers', 'all'],
    ['maprivers=none', 'maprivers', 'none'],
    ['maprivers', 'maprivers', undefined],
    ['maprivers=on', 'maprivers', undefined],
    ['farbank=0', 'farbank', 0],
    ['farbank=3', 'farbank', 3],
    ['farbank=2.7', 'farbank', 2],
    ['farbank=12', 'farbank', 8],
    ['farbank=-2', 'farbank', 0],
    ['farbank=x', 'farbank', undefined],
    ['farbank', 'farbank', 0],
    ['farbank=', 'farbank', 0],
    ['boats=none', 'boats', 'none'],
    ['boats', 'boats', undefined],
    ['boats=', 'boats', undefined],
    ['boats=None', 'boats', undefined],
    ['boats=all', 'boats', undefined],
    ['drift=0.8', 'drift', 0.8],
    ['drift=0', 'drift', 0],
    ['drift=3', 'drift', 2],
    ['drift=-1', 'drift', 0],
    ['drift', 'drift', undefined],
    ['drift=x', 'drift', undefined],
    ['trench', 'trench', 0],
    ['trench=', 'trench', 0],
    ['trench=%20', 'trench', 0],
    ['trench=0', 'trench', 0],
    ['trench=3', 'trench', 3],
    ['trench=2.7', 'trench', 2],
    ['trench=40', 'trench', 8],
    ['trench=-1', 'trench', 0],
    ['trench=x', 'trench', undefined],
    ['dig=every', 'dig', 'every'],
    ['dig=none', 'dig', 'none'],
    ['dig=x', 'dig', undefined],
    ['dig', 'dig', undefined],
    ['approach=none', 'approach', null],
    ['approach=pass', 'approach', 'pass'],
    ['approach=kazoo', 'approach', undefined],
    ['look', 'look', ''],
    ['look=spring', 'look', 'spring'],
    ['condition=none', 'condition', null],
    ['condition=night', 'condition', 'night'],
    ['condition=kazoo', 'condition', undefined],
    ['sun=morning', 'sun', 'morning'],
    ['sun=night', 'sun', 'night'],
    ['sun=constructor', 'sun', null],
    ['sun', 'sun', null],
    ['fire', 'fire', []],
    ['fire=ahead,plasma,kazoo', 'fire', ['ahead', 'plasma']],
    ['fire=%20wreck%20,%20ahead%20', 'fire', ['ahead', 'wreck']],
    ['squall', 'squall', false],
    ['squall=now', 'squall', true],
    ['squall=later', 'squall', false],
    ['lamps=traffic:on,hull:off', 'lamps', { traffic: 'on', hull: 'off' }],
    ['lamps=hull:on,hull:off', 'lamps', { hull: 'off' }],
    ['lamps=hull%20:%20on', 'lamps', { hull: 'on' }],
    ['lamps=%20traffic:on%20,%20street%20:%20off', 'lamps', { traffic: 'on', street: 'off' }],
    ['lamps=hull:on,hull:maybe', 'lamps', { hull: 'on' }],
    ['lamps=street:maybe', 'lamps', {}],
    ['lamps=search:on:x', 'lamps', { search: 'on' }],
    ['quality', 'quality', null],
    ['quality=low', 'quality', 'low'],
    ['quality=high', 'quality', null],
    ['lightcheck=slow', 'lightcheck', 'slow'],
    ['lightcheck=SLOW', 'lightcheck', null],
    ['lightrate=late', 'lightrate', 'late'],
    ['lightrate=x', 'lightrate', null],
    ['lightratecheck=fast', 'lightratecheck', 'fast'],
    ['lightratecheck=x', 'lightratecheck', null],
    ['doctrine=longGuns', 'doctrine', 'longGuns'],
    ['doctrine=x', 'doctrine', undefined],
    ['mix=siegeTank:1,lightTank:2', 'mix', { siegeTank: 1, lightTank: 2 }],
    ['mix=siegeTank:0,lightTank:1.5', 'mix', { lightTank: 1.5 }],
    ['mix=kazoo:1', 'mix', undefined],
    ['mix=constructor:2', 'mix', undefined],
    ['mix=constructor:2,lightTank:1', 'mix', { lightTank: 1 }],
    ['mix=siegeTank:Infinity', 'mix', undefined],
    ['mix=siegeTank:Infinity,lightTank:1', 'mix', { lightTank: 1 }],
    ['mix=siegeTank:-Infinity,lightTank:1', 'mix', { lightTank: 1 }],
    ['mix=siegeTank:NaN,lightTank:1', 'mix', { lightTank: 1 }],
    ['mix=siegeTank:1e3', 'mix', { siegeTank: 1000 }],
    ['mix=commandPost:1', 'mix', undefined],
    ['sappers=climb', 'sappers', { state: 'climb' }],
    ['sappers=aboard:turret', 'sappers', { state: 'aboard', component: 'turret' }],
    ['sappers=set', 'sappers', { state: 'set' }],
    ['sappers=aboard:', 'sappers', { state: 'aboard' }],
    ['sappers=jump', 'sappers', null],
    ['jumptroops=air', 'jumptroops', 'air'],
    ['jumptroops=x', 'jumptroops', null],
    ['radar=none', 'radar', 'none'],
    ['radar=x', 'radar', null],
    ['scrambler=2', 'scrambler', 2],
    ['scrambler=2.7', 'scrambler', 2],
    ['scrambler=7', 'scrambler', 4],
    ['scrambler=-1', 'scrambler', 1],
    ['scrambler=x', 'scrambler', undefined],
    ['scrambler', 'scrambler', 1],
    ['scrambler=', 'scrambler', 1],
    ['laser=far', 'laser', 'far'],
    ['laser=x', 'laser', null],
    ['apc=drop', 'apc', 'drop'],
    ['apc=x', 'apc', null],
    ['apcload', 'apcload', null],
    ['apcload=sappers,infantry/jumpTroops', 'apcload', { inside: ['sappers', 'infantry'], riders: 'jumpTroops' }],
    ['apcload=infantryRegiment', 'apcload', { inside: ['infantryRegiment'], riders: null }],
    ['apcload=infantryRegiment,infantry', 'apcload', null],
    ['regiment=post', 'regiment', 'post'],
    ['regiment=x', 'regiment', null],
    ['jeep=alone', 'jeep', 'alone'],
    ['jeep=x', 'jeep', null],
    ['chaser=short', 'chaser', 'short'],
    ['chaser=x', 'chaser', null],
    ['spawn=siegeTank:2,lightTank:1', 'spawn', { siegeTank: 2, lightTank: 1 }],
    ['spawn=lightTank:60', 'spawn', { lightTank: 50 }],
    ['spawn=lightTank:2.7', 'spawn', { lightTank: 2 }],
    ['spawn=lightTank:0', 'spawn', {}],
    ['spawn=kazoo:1', 'spawn', {}],
    ['spawn=constructor:2,lightTank:1', 'spawn', { lightTank: 1 }],
    ['spawn=lightTank:Infinity', 'spawn', { lightTank: 50 }],
    ['chassis=lance', 'chassis', 'lance'],
    ['chassis=kazoo', 'chassis', undefined],
    ['addons', 'addons', []],
    ['addons=ramPlow,%20outerTreads', 'addons', ['ramPlow', 'outerTreads']],
    ['trailer', 'trailer', [null]],
    ['trailer=missilePod,-,', 'trailer', ['missilePod', null, null]],
    ['deck=hunterBay,-,missilePod', 'deck', ['hunterBay', null, 'missilePod']],
    ['weapons', 'weapons', {}],
    ['weapons=turret:heavyLaser,%20prow%20:%20plasmaThrower', 'weapons', { turret: 'heavyLaser', prow: 'plasmaThrower' }],
    ['weapons=a:', 'weapons', {}],
    ['weapons=a:b:c', 'weapons', { a: 'b' }],
    ['weapons=a:1,a:2', 'weapons', { a: '2' }],
    ['shells=turret:ap', 'shells', { turret: 'ap' }],
    ['bindings=prow:auto,turret:rmb', 'bindings', { prow: 'auto', turret: 'rmb' }],
    ['grades=reactor:3,fireControl:2', 'grades', { reactor: '3', fireControl: '2' }],
    ['armor=reactive', 'armor', 'reactive'],
    ['armor=faceHardened', 'armor', 'faceHardened'],
    ['armor=ablative', 'armor', 'ablative'],
    ['armor=composite', 'armor', undefined],
    ['armor=face-hardened', 'armor', undefined],
    ['armor=Reactive', 'armor', undefined],
    ['armor', 'armor', undefined],
    ['mods=turret.traverse:3,armor.front.plate:2', 'mods', { 'turret.traverse': '3', 'armor.front.plate': '2' }],
    ['trial=railgun', 'trial', 'railgun'],
    ['trial=heavyCannon', 'trial', undefined],
    ['trialcount', 'trialcount', null],
    ['trialcount=%20', 'trialcount', 0],
    ['trialcount=2', 'trialcount', 2],
    ['trialcount=-1', 'trialcount', 0],
    ['trialcount=2.7', 'trialcount', 2],
    ['trialcount=x', 'trialcount', null],
    ['wear=treads:40,armor:150', 'wear', { treads: 40, armor: 100 }],
    ['wear=legFR:0', 'wear', { legFR: 0 }],
    ['wear=kazoo:50', 'wear', {}],
    ['wear=treads:-5,ammo:x', 'wear', { treads: 0 }],
    ['immobilize', 'immobilize', null],
    ['immobilize=', 'immobilize', null],
    ['immobilize=%20', 'immobilize', null],
    ['immobilize=0', 'immobilize', 0],
    ['immobilize=30', 'immobilize', 30],
    ['immobilize=-1', 'immobilize', null],
    ['immobilize=x', 'immobilize', null],
    ['cookoff', 'cookoff', null],
    ['cookoff=', 'cookoff', null],
    ['cookoff=0', 'cookoff', 0],
    ['cookoff=12.5', 'cookoff', 12.5],
    ['latency', 'latency', 'playback'],
    ['latency=interactive', 'latency', 'interactive'],
    ['latency=x', 'latency', 'playback'],
    ['rate=32000', 'rate', '32000'],
    ['rate=x', 'rate', 'auto'],
    ['contexts=one', 'contexts', 'one'],
    ['contexts=x', 'contexts', 'two'],
    ['bake', 'bake', ''],
    ['bake=legno,timpani', 'bake', 'legno,timpani'],
    ['heat', 'heat', undefined],
    ['heat=0.6', 'heat', 0.6],
    ['heat=2', 'heat', 1],
    ['heat=-1', 'heat', undefined],
    ['desk', 'desk', true],
    ['desk=0', 'desk', true],
    ['discoveries=fresh', 'discoveries', 'fresh'],
    ['discoveries=x', 'discoveries', undefined],
    ['record=all', 'record', 'all'],
    ['record=x', 'record', undefined],
    ['commend', 'commend', { grant: [], revoke: [] }],
    ['commend=skirtChaser,-deepStrike,kazoo', 'commend', { grant: ['skirtChaser'], revoke: ['deepStrike'] }],
    ['locks=open', 'locks', true],
    ['locks=earned', 'locks', false],
    ['locks=x', 'locks', undefined],
    ['survivors', 'survivors', null],
    ['survivors=3', 'survivors', 3],
    ['survivors=12', 'survivors', 8],
    ['survivors=0', 'survivors', null],
    ['god', 'god', true],
    ['god=0', 'god', true],
    ['freeze', 'freeze', true],
    ['nospawns', 'nospawns', true],
    ['debug', 'debug', true],
    ['speed', 'speed', 1],
    ['speed=%20', 'speed', 1],
    ['speed=0.5', 'speed', 0.5],
    ['speed=0', 'speed', 1],
    ['speed=-1', 'speed', 1],
    ['speed=4', 'speed', 4],
    ['attract=strider', 'attract', 'strider'],
    ['attract=x', 'attract', undefined],
    ['bot=standard', 'bot', 'standard'],
    ['bot=x', 'bot', null],
    ['perf', 'perf', true],
    ['slowstart', 'slowstart', 1],
    ['slowstart=6', 'slowstart', 6],
    ['slowstart=2.5', 'slowstart', 2.5],
    ['slowstart=99', 'slowstart', 20],
    ['slowstart=0', 'slowstart', 1],
    ['res=480', 'res', { width: 480, height: 270 }],
    ['res=640', 'res', { width: 640, height: 360 }],
    ['res=999', 'res', { width: 576, height: 324 }],
    ['res', 'res', { width: 576, height: 324 }],
    ['res=constructor', 'res', { width: 576, height: 324 }],
    ['train=constructor', 'train', undefined],
    ['objective=', 'objective', 1],
    ['map=', 'map', 1],
    ['depot=', 'depot', 1],
    ['endless=', 'endless', 0],
    ['trialcount=', 'trialcount', null],
    ['seed=3&seed=5', 'seed', 3],
    ['mode=kazoo&mode=pursuit', 'mode', undefined],
    ['lamps=hull:on&lamps=hull:off', 'lamps', { hull: 'on' }],
  ];

  it('every row, on the addresses the side-by-side ran', () => {
    for (const [query, key, value] of PINS) expect(paramValue(key, q(query)), `?${query}`).toStrictEqual(value);
  });

  it('?addons=all is every add-on; ?music by a biome, by a piece, or off', () => {
    expect(paramValue('addons', q('addons=all'))).toEqual(Object.keys(ADDONS));
    expect(paramValue('music', q('music=arctic'))).toBe('whiteout');
    expect(paramValue('music', q('music=juggernaut'))).toBe('juggernaut');
    expect(paramValue('music', q('music=off'))).toBe('off');
    expect(paramValue('music', q('music=kazoo'))).toBeUndefined();
    expect(paramValue('music', q('music'))).toBeUndefined();
  });

  it("?music reads to a piece's id: each biome by name and each piece by its id; anything else, none, an inherited name too", () => {
    const pins: [query: string, value: string | undefined][] = [
      ['music=off', 'off'],
      ['music=temperate', 'advance'],
      ['music=arctic', 'whiteout'],
      ['music=industrial', 'foundry'],
      ['music=desert', 'mirage'],
      ['music=wasteland', 'ashes'],
      ['music=advance', 'advance'],
      ['music=whiteout', 'whiteout'],
      ['music=foundry', 'foundry'],
      ['music=mirage', 'mirage'],
      ['music=ashes', 'ashes'],
      ['music=juggernaut', 'juggernaut'],
      ['music=kazoo', undefined],
      ['music=ARCTIC', undefined],
      ['music=OFF', undefined],
      ['music=', undefined],
      ['music', undefined],
      ['', undefined],
      ['music=constructor', undefined],
      ['music=__proto__', undefined],
      ['music=toString', undefined],
      ['music=hasOwnProperty', undefined],
      ['music=valueOf', undefined],
      ['music=kazoo&music=arctic', undefined],
      ['music=arctic&music=kazoo', 'whiteout'],
    ];
    for (const [query, value] of pins) expect(paramValue('music', q(query)), `?${query}`).toBe(value);
  });

  it('a name every object inherits reads as any unknown name does, in every row, alone and in a pair', () => {
    // The rows that hand their text on as written (a look, the bake's voices, the loadout's ids and slots) are read
    // where it is used: the practice loadout's, tests/dev/params.test.ts.
    const carried = new Set<ParamKey>(['look', 'bake', 'addons', 'trailer', 'deck', 'weapons', 'gens', 'shells', 'bindings', 'grades', 'mods']);
    for (const def of PARAM_DEFS) {
      if (carried.has(def.key)) continue;
      for (const name of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf', 'isPrototypeOf']) {
        for (const form of ['%s', '%s:2', '%s:on']) {
          const asked = `${def.key}=${form.replace('%s', name)}`;
          expect(paramValue(def.key, q(asked)), `?${asked}`).toStrictEqual(paramValue(def.key, q(`${def.key}=${form.replace('%s', 'kazoo')}`)));
        }
      }
    }
  });

  it("what several rows give together (the functions of the record, and the bake's voices)", () => {
    expect(monolithFrom(paramValues(q('lead=60&monolith=1.5&battery=0')))).toStrictEqual({ lead: 120, pace: 1.5, battery: 0 });
    expect(monolithFrom(paramValues(q('lead=x&bays=-1')))).toBeUndefined();
    expect(trialFrom(paramValues(q('trial=railgun&trialcount=%20')))).toStrictEqual({ weapon: 'railgun', have: 0 });
    expect(apcFrom(paramValues(q('apc=run&apcload=lightTank')))).toStrictEqual({ how: 'run', load: null });
    expect(recipeFrom(paramValues(q('biome=kazoo&approach=none')))).toStrictEqual({ approach: null });
    expect(qualityFrom(paramValues(q('quality=high')))).toBe('full');
    expect(botFrom(paramValues(q('bot=standard')), false)).toBeNull();
    expect(botFrom(paramValues(q('bot=standard')), true)).toBe('standard');
    expect(bakeVoices(paramValue('bake', q('')), false)).toEqual(['legno']);
    expect(firstScreenFrom(paramValues(q('seed=3&map=2')), isPractice(q('seed=3&map=2')))).toBe('screen');
    expect(firstScreenFrom(paramValues(q('map=2&endless')), isPractice(q('map=2&endless')))).toBe('battle');
    expect(firstScreenFrom(paramValues(q('look=spring')), isPractice(q('look=spring')))).toBe('title');
  });
});
