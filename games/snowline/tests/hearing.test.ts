// Hearing (docs/spec/12-sound.md): what the kid can hear, which way, how far, through what; and Listen,
// which writes it down. Hand-built flat valleys, so each test measures one thing.

import { describe, expect, it } from 'vitest';
import { DAY, HOUR, MIN, START_MINUTE } from '../src/content/balance.ts';
import { F, T, WATER } from '../src/content/terrain.ts';
import { availableActions } from '../src/sim/actions.ts';
import { compass, hear, loudness, type Heard, type SourceKind } from '../src/sim/hearing.ts';
import { listenLines } from '../src/sim/listen.ts';
import { newGame } from '../src/sim/newGame.ts';
import { candidate } from '../src/sim/protagonist.ts';
import { dealRules } from '../src/sim/rules.ts';
import type { Animal, GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { ALL } from '../src/sim/weather.ts';
import { idx, type World } from '../src/sim/world.ts';
import { runTo } from '../src/tools/runner.ts';
import { calm, flatWorld } from './sample.ts';

const P = { x: 128, y: 128 };

function setup(edit?: (w: World) => void): { s: GameState; w: World } {
  const w = flatWorld();
  edit?.(w);
  const rules = dealRules('flat');
  const s = newGame('flat', { ...candidate('flat', 0), background: 'city', trait: 'restless', tool: 'hatchet', pockets: [] }, w, rules);
  calm(s);
  s.weather.f = s.weather.f.map(() => ALL.indexOf('clear'));
  return { s, w };
}

/** A run of stream along a column, `drop` elevation units a tile (steep water is loud). */
function stream(w: World, x: number, y0: number, y1: number, drop = 0): void {
  for (let y = y0; y <= y1; y++) {
    w.terrain[idx(x, y)] = T.stream;
    w.water[idx(x, y)] = WATER.streamA;
    w.elev[idx(x, y)] = 100 + (y1 - y) * drop;
  }
}

function waterfall(w: World, x: number, y: number): void {
  for (let k = 0; k < 3; k++) w.terrain[idx(x + k, y)] = T.waterfall;
}

const of = (s: GameState, w: World, kind: SourceKind): Heard[] => hear(s, w).sources.filter((h) => h.kind === kind);
const at = (s: GameState, day: number, hh: number) => (s.tick = (day - 1) * DAY + (hh * 60 - START_MINUTE) * MIN);

describe('hearing: loudness and the way', () => {
  it('loudness is the fourth root of the power arriving, up to 1', () => {
    expect(loudness(0)).toBe(0);
    expect(loudness(1 / 16)).toBeCloseTo(0.5);
    expect(loudness(4)).toBe(1);
  });

  it('names the eight compass points (north is up the map)', () => {
    const ways: [number, number, number][] = [[0, -5, 0], [4, -4, 1], [5, 0, 2], [4, 4, 3], [0, 5, 4], [-4, 4, 5], [-5, 0, 6], [-4, -4, 7], [5, -1, 2], [1, -5, 0]];
    for (const [dx, dy, dir] of ways) expect(compass(dx, dy)).toBe(dir);
  });
});

describe('hearing: water', () => {
  it('a waterfall is heard far off, from its way, and louder nearer', () => {
    const { s, w } = setup((w) => waterfall(w, P.x + 25, P.y));
    const far = of(s, w, 'falls')[0]!;
    expect(far.dir).toBe(2);
    expect(far.dist).toBeGreaterThan(24);
    expect(far.clear).toBe(true);
    s.player.x = P.x + 18;
    const near = of(s, w, 'falls')[0]!;
    expect(near.level).toBeGreaterThan(far.level);
    // Out of range altogether.
    s.player.x = P.x - 40;
    expect(of(s, w, 'falls')).toEqual([]);
  });

  it('steep water carries farther than a slow stream', () => {
    const slow = setup((w) => stream(w, P.x + 7, P.y - 6, P.y + 6, 0));
    const steep = setup((w) => stream(w, P.x + 7, P.y - 6, P.y + 6, 4));
    const a = of(slow.s, slow.w, 'stream');
    const b = of(steep.s, steep.w, 'stream');
    expect(Math.max(0, ...b.map((h) => h.level))).toBeGreaterThan(Math.max(0, ...a.map((h) => h.level)));
    expect(b[0]!.rough).toBeGreaterThan(0.6);
  });

  it('a ridge between muffles what is behind it', () => {
    const open = setup((w) => waterfall(w, P.x + 20, P.y));
    const ridged = setup((w) => {
      waterfall(w, P.x + 20, P.y);
      for (let y = 0; y < 256; y++) for (let x = P.x + 8; x <= P.x + 10; x++) w.elev[idx(x, y)] = 60;
    });
    const a = of(open.s, open.w, 'falls')[0]!;
    const b = of(ridged.s, ridged.w, 'falls')[0]!;
    expect(b.muffle).toBeGreaterThan(0.5);
    expect(b.level).toBeLessThan(a.level);
  });

  it('two streams either side are two things heard', () => {
    const { s, w } = setup((w) => {
      stream(w, P.x + 4, P.y - 3, P.y + 3, 3);
      stream(w, P.x - 4, P.y - 3, P.y + 3, 3);
    });
    const dirs = of(s, w, 'stream').map((h) => h.dir);
    expect(dirs).toContain(2);
    expect(dirs).toContain(6);
  });

  it('the snow-fed streams go quieter as the rivers drop', () => {
    const { s, w } = setup((w) => stream(w, P.x + 5, P.y - 4, P.y + 4, 3));
    at(s, 5, 13);
    const summer = Math.max(...of(s, w, 'stream').map((h) => h.level));
    at(s, 50, 13);
    const autumn = Math.max(0, ...of(s, w, 'stream').map((h) => h.level));
    expect(autumn).toBeLessThan(summer);
  });

  it('waves on a shore need wind', () => {
    const lake = (w: World) => {
      for (let y = P.y - 10; y < P.y - 1; y++) for (let x = P.x - 6; x <= P.x + 6; x++) {
        w.terrain[idx(x, y)] = y < P.y - 3 ? T.deep : T.shallows;
        w.water[idx(x, y)] = WATER.lake;
      }
    };
    const calmDay = setup(lake);
    const windy = setup(lake);
    windy.s.weather.f = windy.s.weather.f.map(() => ALL.indexOf('wind'));
    const a = Math.max(0, ...of(calmDay.s, calmDay.w, 'lake').map((h) => h.level));
    const b = Math.max(0, ...of(windy.s, windy.w, 'lake').map((h) => h.level));
    expect(b).toBeGreaterThan(a);
    expect([7, 0, 1]).toContain(of(windy.s, windy.w, 'lake')[0]!.dir);
  });
});

describe('hearing: what is all round', () => {
  it('wind through the trees: which trees, and the aspens bare in autumn', () => {
    const { s, w } = setup((w) => {
      for (let y = P.y - 4; y <= P.y + 4; y++) for (let x = P.x - 4; x <= P.x + 4; x++) w.feature[idx(x, y)] = (x + y) % 2 ? F.aspen : F.none;
    });
    at(s, 5, 13);
    const summer = hear(s, w).beds;
    expect(summer.aspen).toBeGreaterThan(0.3);
    expect(summer.conifer).toBe(0);
    expect(summer.bare).toBe(0);
    at(s, 50, 13);
    expect(hear(s, w).beds.bare).toBe(1);
  });

  it('high ground above its surroundings is exposed', () => {
    const { s, w } = setup((w) => {
      for (let y = P.y - 1; y <= P.y + 1; y++) for (let x = P.x - 1; x <= P.x + 1; x++) w.elev[idx(x, y)] = 30;
    });
    expect(hear(s, w).beds.exposed).toBeGreaterThan(0.6);
  });

  it('rain sounds by what it falls on', () => {
    const { s, w } = setup();
    s.weather.f = s.weather.f.map(() => ALL.indexOf('rain'));
    expect(hear(s, w).beds.rain).toBeGreaterThan(0.5);
    expect(hear(s, w).beds.surface).toBe('open');
    s.builds.push({ kind: 'lean-to', x: P.x, y: P.y });
    expect(hear(s, w).beds.surface).toBe('shelter');
  });

  it('thunder is heard before a storm, nearer as it comes, and close in it', () => {
    const { s, w } = setup();
    at(s, 5, 9);
    const now = Math.floor((START_MINUTE * MIN + s.tick) / (3 * HOUR));
    s.weather.f[now + 3] = ALL.indexOf('thunderstorm');
    const early = hear(s, w).beds;
    s.tick += 3 * HOUR;
    const later = hear(s, w).beds;
    expect(early.thunder).toBeGreaterThan(0);
    expect(later.thunder).toBeGreaterThan(early.thunder);
    expect(later.thunderNear).toBe(false);
    s.tick += 6 * HOUR;
    expect(hear(s, w).beds.thunderNear).toBe(true);
  });

  it('birds sing at dawn, not at night, and go quiet when the cougar is near', () => {
    const { s, w } = setup((w) => {
      for (let y = P.y - 4; y <= P.y + 4; y++) for (let x = P.x - 4; x <= P.x + 4; x++) w.feature[idx(x, y)] = F.conifer;
    });
    at(s, 3, 6);
    expect(hear(s, w).beds.birds).toBeGreaterThan(0.3);
    at(s, 3, 1);
    expect(hear(s, w).beds.birds).toBe(0);
    at(s, 3, 6);
    s.animals = [{ id: 1, kind: 'cougar', x: P.x + 9, y: P.y, hx: P.x, hy: P.y, mode: 'stalk', t: 0, timer: 0, tx: -1, ty: -1, mark: 0, bull: false, gone: 0 } satisfies Animal];
    const b = hear(s, w).beds;
    expect(b.birds).toBe(0);
    expect(b.hushed).toBe(true);
    expect(listenLines(s, w)[0]).toMatch(/gone quiet/);
  });
});

describe('hearing: animals', () => {
  const animal = (kind: Animal['kind'], dx: number, dy: number, more: Partial<Animal> = {}): Animal => ({ id: 1, kind, x: P.x + dx, y: P.y + dy, hx: P.x, hy: P.y, mode: 'wander', t: 0, timer: 0, tx: -1, ty: -1, mark: 0, bull: false, gone: 0, ...more });

  it('a marmot whistles only when it runs', () => {
    const { s, w } = setup();
    at(s, 5, 11);
    s.animals = [animal('marmot', -10, 0)];
    expect(of(s, w, 'whistle')).toEqual([]);
    s.animals[0]!.mode = 'flee';
    expect(of(s, w, 'whistle')[0]!.dir).toBe(6);
  });

  it('a bull elk bugles at dusk in the rut, from a long way', () => {
    const { s, w } = setup();
    s.animals = [animal('elk', 0, -30, { bull: true })];
    at(s, 26, 19);
    expect(of(s, w, 'bugle')[0]!.dir).toBe(0);
    at(s, 10, 19);
    expect(of(s, w, 'bugle')).toEqual([]);
  });

  it('flies over the carcass on a warm day', () => {
    const { s, w } = setup((w) => w.landmarks.push({ kind: 'carcass', x: P.x, y: P.y + 4 }));
    at(s, 3, 13);
    expect(of(s, w, 'flies')[0]!.dir).toBe(4);
  });
});

describe('Listen', () => {
  it('is offered where the kid stands, takes two minutes, and writes what stands out, with the way', () => {
    const { s, w } = setup((w) => waterfall(w, P.x + 22, P.y));
    const here = idx(P.x, P.y);
    expect(availableActions(s, w).some((a) => a.action === 'listen' && a.tile === here)).toBe(true);
    step(s, w, [{ t: s.tick, c: 'act', action: 'listen', tile: here }]);
    expect(s.task).not.toBeNull();
    runTo(s, w, [], s.tick + 3 * MIN);
    const line = s.log.at(-1)!.text;
    expect(line).toMatch(/stood still and listened/);
    expect(line).toMatch(/Water falling.*to the east, a way off/);
  });

  it('says so when there is nothing to hear', () => {
    const { s, w } = setup();
    at(s, 3, 14);
    expect(listenLines(s, w)).toEqual([]);
  });

  it('hearing is the same for the same state (it feeds the log)', () => {
    const { s, w } = setup((w) => stream(w, P.x + 3, P.y - 5, P.y + 5, 2));
    expect(JSON.stringify(hear(s, w))).toBe(JSON.stringify(hear(structuredClone(s), w)));
  });
});
