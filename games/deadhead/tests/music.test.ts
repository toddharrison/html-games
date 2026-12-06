// The band (SPEC 18.5): the tunes as data, when the sim says it plays, and who decides when a tune starts and
// is put down. What it sounds like is measured by `npm run music` (a render needs a browser).

import { describe, expect, it } from 'vitest';
import { seeded } from '@html-games/sound';
import { MUSIC, TUNES, type Mood, type MusicVoice } from '../src/content/music.ts';
import { TEXT } from '../src/content/text/text.ts';
import { hear } from '../src/sim/hearing.ts';
import { newGame } from '../src/sim/newGame.ts';
import { getPlan } from '../src/sim/plans.ts';
import { GM, musicBox, pieceOf, tuneMidi, tuneSeconds, type PlayingTune } from '../src/platform/music.ts';

/** What each player can reach (MIDI notes): a guitar's strings, a bass, a whistler, a mouth organ. */
const REACH: Record<MusicVoice, [number, number]> = { guitar: [40, 76], bass: [28, 55], whistle: [72, 88], harp: [55, 88] };

describe('the tunes (SPEC 18.5)', () => {
  it('every tune parses: each part fills its bars and its phrase, and the form names only its parts', () => {
    expect(TUNES.length).toBeGreaterThanOrEqual(3);
    expect(new Set(TUNES.map((t) => t.id)).size).toBe(TUNES.length);
    for (const t of TUNES) {
      const { piece, bars } = pieceOf(t);
      for (const [name, l] of Object.entries(piece.layers)) expect(l.bars.length, `${t.id}.${name}`).toBe(bars);
      expect(t.moods.length, t.id).toBeGreaterThan(0);
    }
  });

  it('a tune is short: a minute or two, then it is over', () => {
    for (const t of TUNES) {
      expect(tuneSeconds(t), t.id).toBeGreaterThan(60);
      expect(tuneSeconds(t), t.id).toBeLessThan(180);
    }
  });

  it('nobody is asked for a note they can\'t reach, and nothing is louder than written', () => {
    for (const t of TUNES) {
      for (const [name, l] of Object.entries(pieceOf(t).piece.layers)) {
        const [lo, hi] = REACH[l.voice];
        for (const n of l.bars.flat()) {
          expect(n.pitch, `${t.id}.${name}`).toBeGreaterThanOrEqual(lo);
          expect(n.pitch, `${t.id}.${name}`).toBeLessThanOrEqual(hi);
        }
        expect(l.gain, `${t.id}.${name}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it('it starts and ends on the guitar, with the air somewhere in the middle', () => {
    for (const t of TUNES) {
      const lead = Object.entries(t.parts).filter(([, p]) => p.voice === 'whistle' || p.voice === 'harp').map(([name]) => name);
      expect(t.form[0]!.play, t.id).toEqual(['guitar']);
      expect(t.form.at(-1)!.play.some((p) => lead.includes(p)), t.id).toBe(false);
      expect(t.form.some((sec) => sec.play.some((p) => lead.includes(p))), t.id).toBe(true);
    }
  });

  it('there is a choice of tune alongside and out on a lane', () => {
    for (const mood of ['berth', 'lane'] as Mood[]) expect(TUNES.filter((t) => t.moods.includes(mood)).length, mood).toBeGreaterThanOrEqual(2);
  });

  it('each writes out as a MIDI file, every voice with a stand-in', () => {
    for (const t of TUNES) {
      const bytes = tuneMidi(t);
      expect(String.fromCharCode(...bytes.slice(0, 4)), t.id).toBe('MThd');
      expect(bytes.length, t.id).toBeGreaterThan(500);
    }
    expect(Object.keys(GM).sort()).toEqual(Object.keys(REACH).sort());
  });

  it('the switch has its words', () => {
    for (const k of ['button.musicOn', 'button.musicOff']) expect(TEXT[k], k).toBeTruthy();
  });
});

describe('when the band plays (SPEC 18.5)', { timeout: 60_000 }, () => {
  it('the sim says: a berth tune alongside, a lane tune under way, and hush while there is something to listen for', () => {
    const s = newGame('music-1');
    const plan = getPlan(s.ship.plan);
    expect(hear(s, plan).music).toEqual({ mood: 'berth', hush: false });
    s.alerts.push({ id: s.nextId++, kind: 'fault', component: 'drive', room: -1 });
    expect(hear(s, plan).music.hush).toBe(true);
    s.alerts = [];
    s.ship.docked = null;
    expect(hear(s, plan).music).toEqual({ mood: 'lane', hush: false });
  });

  /** A band that plays nothing: what was started, and what became of it. */
  function standIn(seed = 7) {
    const started: { id: string; at: number; faded: number | null; stopped: boolean }[] = [];
    const start = ((_ctx, _out, t, _random, at) => {
      const mine = { id: t.id, at, faded: null as number | null, stopped: false };
      started.push(mine);
      const playing: PlayingTune = { tick: () => {}, fadeOut: (s) => (mine.faded = s), stop: () => (mine.stopped = true), over: at + tuneSeconds(t) };
      return playing;
    }) as Parameters<typeof musicBox>[3];
    const box = musicBox(null as unknown as BaseAudioContext, null as unknown as AudioNode, seeded(seed), start);
    return { started, box };
  }
  const calm = (mood: Mood) => ({ mood, hush: false });
  /** Run the clock from `from` to `to` in half seconds. */
  const run = (box: ReturnType<typeof standIn>['box'], m: { mood: Mood; hush: boolean }, from: number, to: number) => {
    for (let t = from; t < to; t += 0.5) box.update(m, t);
  };

  it('a tune comes a little after the first touch, plays once, is put down, and the next waits minutes', () => {
    const { started, box } = standIn();
    run(box, calm('berth'), 0, MUSIC.first[0] - 1);
    expect(started.length).toBe(0);
    run(box, calm('berth'), MUSIC.first[0] - 1, MUSIC.first[1] + 1);
    expect(started.length).toBe(1);
    expect(box.playing).toBe(started[0]!.id);
    const first = TUNES.find((t) => t.id === started[0]!.id)!;
    expect(first.moods).toContain('berth');
    const over = started[0]!.at + tuneSeconds(first);
    run(box, calm('berth'), MUSIC.first[1] + 1, over + MUSIC.tail + 1);
    expect(started[0]).toMatchObject({ faded: null, stopped: true });
    expect(box.playing).toBeNull();
    // Quiet for the gap, then another, and not the same one.
    run(box, calm('berth'), over + MUSIC.tail + 1, over + MUSIC.tail + MUSIC.gap[0] - 1);
    expect(started.length).toBe(1);
    run(box, calm('berth'), over + MUSIC.tail + MUSIC.gap[0] - 1, over + MUSIC.tail + MUSIC.gap[1] + 1);
    expect(started.length).toBe(2);
    expect(started[1]!.id).not.toBe(started[0]!.id);
  });

  it('trouble hushes it at once, and nothing starts until it has been calm a while', () => {
    const { started, box } = standIn();
    run(box, calm('lane'), 0, 20);
    expect(started.length).toBe(1);
    box.update({ mood: 'lane', hush: true }, 20);
    expect(started[0]!.faded).toBe(MUSIC.hushFade);
    expect(box.playing).toBeNull();
    run(box, { mood: 'lane', hush: true }, 20.5, 1000);
    expect(started[0]!.stopped).toBe(true);
    expect(started.length).toBe(1);
    run(box, calm('lane'), 1000, 1000 + MUSIC.moved[0] - 1);
    expect(started.length).toBe(1);
    run(box, calm('lane'), 1000 + MUSIC.moved[0] - 1, 1000 + MUSIC.moved[0] + 1);
    expect(started.length).toBe(2);
  });

  it('casting off under a tune for the berth lets it fall away; one that suits both plays on', () => {
    const seen: string[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const { started, box } = standIn(seed);
      run(box, calm('berth'), 0, 20);
      const tune = TUNES.find((t) => t.id === started[0]!.id)!;
      box.update(calm('lane'), 20);
      if (tune.moods.includes('lane')) expect(started[0]!.faded, tune.id).toBeNull();
      else expect(started[0]!.faded, tune.id).toBe(MUSIC.moveFade);
      if (!seen.includes(tune.id)) seen.push(tune.id);
    }
    // Both kinds came up over the seeds.
    expect(seen.length).toBeGreaterThanOrEqual(2);
  });

  it('switched off it falls away and none starts; switched on, one comes soon', () => {
    const { started, box } = standIn();
    run(box, calm('berth'), 0, 20);
    box.setOn(false);
    box.update(calm('berth'), 20);
    expect(started[0]!.faded).toBe(MUSIC.hushFade);
    run(box, calm('berth'), 20.5, 2000);
    expect(started.length).toBe(1);
    box.setOn(true);
    run(box, calm('berth'), 2000, 2000 + MUSIC.first[1] + 1);
    expect(started.length).toBe(2);
  });
});
