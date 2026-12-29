import { afterEach, describe, expect, it, vi } from 'vitest';
import { Settings, sessionKey, type DeskSession } from '@html-games/sound/desk';
import { parse } from '@html-games/sound/music';
import { DESK } from '../../src/audio/desk';
import { BAND, BODY, BUS, PATCH, SEATS } from '../../src/audio/music/orchestra';
import type { VoiceId } from '../../src/audio/music/score';
import { HEAT } from '../../src/audio/music/heat';
import { MONOLITH_DOWN, SCORES } from '../../src/audio/music/scores';
import { PURSUIT } from '../../src/content/tuning';
import { DESK_GAME, SOUND_TABLES } from '../../src/audio/music/tables';
import { place } from '../../src/audio/cues';
import { ENEMIES } from '../../src/content/enemies';

/** What the desk's sound effects play, in place of the game's `Synth` (which needs an audio context): each sound, its size, and where. */
const played = vi.hoisted(() => [] as { sound: string; size: number; at: { gain: number; pan: number; distance: number } }[]);
vi.mock('../../src/audio/synth', async (original) => ({
  ...(await original<object>()),
  Synth: class {
    play(sound: string, size: number, at: (typeof played)[number]['at']) {
      played.push({ sound, size, at });
    }
    startMachine() {}
  },
}));

const VOICES = Object.keys(BAND.instruments) as VoiceId[];

describe('the orchestra as tables', () => {
  it('has a seat, a body, and a patch for every voice', () => {
    for (const voice of VOICES) {
      expect(SEATS[voice], voice).toBeDefined();
      expect(BODY[voice], voice).toBeDefined();
      expect(PATCH[voice], voice).toBeDefined();
    }
  });

  it('gives a voice an insert only if its body has something in it', () => {
    for (const voice of VOICES) expect(typeof SEATS[voice].insert === 'function', voice).toBe(Object.keys(BODY[voice]).length > 0);
  });

  it("the band says of the bus what the table says now, so a change is the next engine's", () => {
    const was = { ...BUS };
    try {
      BUS.level = 0.5;
      BUS.hallWet = 0.2;
      BUS.lowCut = 120;
      BUS.touch = 0;
      expect([BAND.level, BAND.hall!.wet, BAND.lowCut, BAND.touch]).toEqual([0.5, 0.2, 120, 0]);
      expect(BAND.glue).toBe(BUS.glue);
      expect(BAND.duck).toBe(BUS.duck);
    } finally {
      Object.assign(BUS, was);
    }
  });

  it('the strings, the tremolo, and the basses each have their own desks to change', () => {
    expect(PATCH.strings.desks).not.toBe(PATCH.tremolo.desks);
    expect(PATCH.strings.desks[0]).not.toBe(PATCH.choir.desks[0]);
    expect(PATCH.basses.desks).toHaveLength(2);
  });
});

describe("the game's sound desk (audio/desk.ts)", () => {
  it('puts every table on the desk under the name a session keeps it by', () => {
    expect(DESK.tables.map((t) => t.id)).toEqual(Object.keys(SOUND_TABLES));
    for (const t of DESK.tables) {
      expect(t.root, t.id).toBe(SOUND_TABLES[t.id as keyof typeof SOUND_TABLES]);
      expect(t.label && t.hint, t.id).toBeTruthy();
    }
  });

  it('every table has settings, and each can be changed and put back', () => {
    const settings = new Settings(SOUND_TABLES);
    for (const id of Object.keys(SOUND_TABLES)) {
      const list = settings.list(id);
      expect(list.length, id).toBeGreaterThan(2);
      for (const { path, value } of list) {
        expect(settings.set(id, path, typeof value === 'number' ? value + 1 : !value), `${id}: ${path}`).toBe(true);
      }
      expect(settings.changed(id)).toHaveLength(list.length);
    }
    settings.reset();
    expect(settings.count()).toBe(0);
    expect(BUS.level).toBe(0.34);
    expect(PATCH.brass.attack).toBe(0.035);
  });

  it('a range named for a table is for a setting the table has', () => {
    const settings = new Settings(SOUND_TABLES);
    for (const t of DESK.tables) {
      const paths = settings.list(t.id).map((l) => l.path);
      for (const key of Object.keys(t.ranges ?? {})) {
        expect(paths.some((p) => p === key || p.endsWith(`.${key}`) || p.split('.').at(-1) === key), `${t.id}: ${key}`).toBe(true);
      }
    }
  });

  it('has the six pieces, by their own ids', () => {
    expect(DESK.pieces.map((p) => p.piece)).toEqual(SCORES.map((s) => s.piece));
    expect(DESK.pieces.map((p) => p.id)).toEqual(['advance', 'whiteout', 'foundry', 'mirage', 'ashes', 'juggernaut']);
    expect(DESK.slug).toBe(DESK_GAME);
  });

  it('has a phrase to audition every voice with, in 4/4', () => {
    for (const voice of VOICES) expect(() => parse(DESK.audition!.phrases[voice]!, 4), voice).not.toThrow();
  });

  it("its scripted runs name only themes the pieces have, and its links open the game with the desk's session", () => {
    for (const script of DESK.scripts!) {
      for (const input of script.inputs) for (const theme of input.themes) for (const { piece } of SCORES) expect(piece.themes[theme], `${script.id}: ${theme}`).toBeDefined();
    }
    for (const link of DESK.links!) expect(new URLSearchParams(link.href('ashes').split('?')[1]).has('desk')).toBe(true);
    expect(new URLSearchParams(DESK.links![0]!.href('ashes').split('?')[1]).get('music')).toBe('ashes');
  });

  it("keeps every control it had, and auditions the heavy laser tower's two sounds as a battle plays them", () => {
    const labels = DESK.sections!.flatMap((s) => s.controls.map((c) => c.label));
    for (const label of [
      'Speed', 'engine and reactor running',
      'Enemy fires', 'Hull hit', 'Component lost', 'Alert wave', 'Immobilized',
      'the Monolith behind', 'Lead', 'Its horn', 'Bays open', 'Its heavy rocket', 'It destroys itself',
      'Detonation', 'Extraction',
      'Main gun', 'Howitzer', 'Explosion', 'Vehicle kill', 'Missile', 'Radio call', 'Missile warning', 'AP burst', 'Autocannon', 'Rifle line',
    ])
      expect(labels, label).toContain(label);
    const effects = DESK.sections!.find((s) => s.title === 'Sound effects')!;
    const desk = { duck: () => {} } as never;
    DESK.start!(desk);
    const press = (label: string) => {
      const c = effects.controls.find((x) => x.label === label);
      if (c?.kind !== 'button') throw new Error(`no button ${label}`);
      played.length = 0;
      c.press(desk);
      return [...played];
    };
    // The targeting laser's whine in the cab for the tower's warning; its beam where it strikes, 60 off as the offline render takes it, for its rake.
    expect(press('Targeting laser')).toEqual([{ sound: 'laserLock', size: ENEMIES.laserTower.aimTime, at: { gain: 1, pan: 0, distance: 0 } }]);
    expect(press("Laser tower's beam")).toEqual([{ sound: 'laserBeam', size: ENEMIES.laserTower.laser!.beam, at: place({ x: 0, y: 0 }, { x: 60, y: 18 }) }]);
  });

  it('puts a Monolith behind the machine: its lead makes the heat a Pursuit would, and its fall cues the chord', () => {
    const section = DESK.sections!.find((s) => s.title === 'The Monolith')!;
    const heat: number[] = [];
    const stingers: string[] = [];
    let ducks = 0;
    const desk = { setHeat: (h: number) => heat.push(h), stinger: (id: string) => stingers.push(id), duck: () => ducks++ } as never;
    const control = (label: string) => section.controls.find((c) => c.label === label)!;
    const there = control('the Monolith behind');
    const lead = control('Lead');
    const press = (label: string) => {
      const c = control(label);
      if (c.kind === 'button') c.press(desk);
    };
    if (there.kind !== 'toggle' || lead.kind !== 'slider') throw new Error('the Monolith is a switch and a lead');
    // Nothing until it is there.
    lead.set(desk, 0);
    expect(heat).toEqual([]);
    there.set(desk, true);
    expect(heat.at(-1)).toBe(1);
    lead.set(desk, PURSUIT.ceiling / 2);
    expect(heat.at(-1)).toBeCloseTo(HEAT.monolith / 2);
    lead.set(desk, PURSUIT.ceiling);
    expect(heat.at(-1)).toBe(0);
    // The horn ducks the music; the klaxon never does.
    press('Its horn');
    expect(ducks).toBe(1);
    press('Bays open');
    expect(ducks).toBe(1);
    // Its heavy rocket: the lock tone and the howl duck it at once (the launch, far behind, doesn't), and its burst as it lands.
    vi.useFakeTimers();
    press('Its heavy rocket');
    expect(ducks).toBe(3);
    vi.advanceTimersByTime(4000);
    expect(ducks).toBe(4);
    vi.useRealTimers();
    lead.set(desk, PURSUIT.lead);
    press('It destroys itself');
    expect(stingers).toEqual([MONOLITH_DOWN]);
    expect(heat.at(-1)).toBe(0);
    there.set(desk, false);
  });

  it('names each of its own controls once', () => {
    const labels = DESK.sections!.flatMap((s) => s.controls.map((c) => c.label));
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('a battle with the desk\'s session (?desk, audio/deskSession.ts)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  /** The game's modules afresh, with this session in the browser's storage (or none). */
  async function game(session: DeskSession | null) {
    vi.resetModules();
    const store = new Map(session ? [[sessionKey(DESK_GAME), JSON.stringify(session)]] : []);
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => store.get(k) ?? null } });
    return { desk: await import('../../src/audio/deskSession'), orchestra: await import('../../src/audio/music/orchestra'), scores: await import('../../src/audio/music/scores') };
  }

  it('puts the saved settings on the tables, once, and plays each piece with its changed parts', async () => {
    const { desk, orchestra, scores } = await game({
      version: 1,
      game: DESK_GAME,
      settings: { bus: { level: 0.5 }, patch: { 'brass.attack': 0.06 }, seats: { 'gone.level': 1 } },
      pieces: { ashes: { tempo: 80, parts: { toll: { gain: 0.5, voice: 'kazoo' } } } },
      notes: '',
    });
    const session = desk.deskSession()!;
    expect(desk.deskSession()).toBe(session);
    expect(orchestra.BUS.level).toBe(0.5);
    expect(orchestra.BAND.level).toBe(0.5);
    expect(orchestra.PATCH.brass.attack).toBe(0.06);
    const ashes = desk.deskPiece(scores.ASHES, session);
    expect(ashes.tempo).toBe(80);
    expect(ashes.layers.toll!.gain).toBe(0.5);
    expect(ashes.layers.toll!.voice).toBe(scores.ASHES.layers.toll!.voice);
    expect(scores.ASHES.tempo).toBe(88);
    // A piece the session doesn't touch is the score's.
    expect(desk.deskPiece(scores.ADVANCE, session)).toEqual(scores.ADVANCE);
    // The setting the game doesn't have and the voice the band doesn't have are said, not fatal.
    // And said once, however many battles play the piece.
    desk.deskPiece(scores.ASHES, session);
    expect(desk.deskProblems()).toHaveLength(2);
    expect(desk.deskStatus()).toBe('DESK (2 NOT USED)');
  });

  it('with nothing saved, changes nothing', async () => {
    const { desk, orchestra } = await game(null);
    expect(desk.deskSession()).toBeNull();
    expect(orchestra.BUS.level).toBe(0.34);
    expect(desk.deskStatus()).toBe('DESK: NO SESSION SAVED');
  });
});
