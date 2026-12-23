import { Director, type BarPlan, type MusicInput, type Note } from '@html-games/sound/music';
import { revise, type DeskSession } from '@html-games/sound/desk';
import { describe, expect, it } from 'vitest';
import type { Layer, Piece } from '../../src/audio/music/score';
import { LAST_STAND, SCORES } from '../../src/audio/music/scores';
// The file as text: the tests are typed for the page, not for Node.
import sessionText from './fixtures/composer-session.json?raw';
import { SCORES_BEFORE } from './fixtures/scores-before';

// The composer's first revisions (docs/features/13-composer-revisions.md, "The composer's first revisions"): the
// session he saved on the sound desk, applied to the scores as they were, is the scores as shipped, but
// for his notes (the end of the session), which are rules of the music the desk had no setting for.

const SESSION = JSON.parse(sessionText) as DeskSession;
const before = (id: string): Piece => SCORES_BEFORE.find((s) => s.piece.id === id)!.piece;

/** The siege tank's own layers, by each piece's own names: what its arrival and the last stand's call silence. */
const siegeOwn = (p: Piece) => ['siegeTank.march', 'siegeTank.treads', 'siegeTank.alarm', 'siegeTank.Alarm'].filter((id) => p.layers[id]);

/** The composer's notes, piece by piece. */
const NOTES: Record<string, { harmonyHigh: boolean; standOut: string[]; bothOut: string[] }> = {
  advance: { harmonyHigh: true, standOut: ['brass'], bothOut: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low', 'lastStand.strings'] },
  whiteout: { harmonyHigh: true, standOut: [], bothOut: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low'] },
  foundry: {
    harmonyHigh: false,
    standOut: ['brass'],
    bothOut: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low', 'lastStand.answer', 'lastStand.fanfare.harmony'],
  },
  mirage: { harmonyHigh: false, standOut: [], bothOut: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low'] },
  ashes: { harmonyHigh: false, standOut: ['brass'], bothOut: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low'] },
  juggernaut: { harmonyHigh: false, standOut: ['low'], bothOut: ['lastStand.drums', 'lastStand.fanfare', 'lastStand.fanfare.low', 'lastStand.answer'] },
};

const round = (x: number) => Math.round(x * 1e6) / 1e6;
const notes = (bars: readonly (readonly Note[])[]) => bars.map((bar) => bar.map((n) => [n.pitch, round(n.beat), round(n.dur), round(n.vel)]));
const part = (l: Layer) => ({ voice: l.voice, gain: l.gain, bars: notes(l.bars) });
const sorted = (a: readonly string[]) => [...a].sort();
const map = <T, U>(o: Record<string, T>, f: (v: T) => U) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));

/**
 * The wind loops' gain is the composer's later word, not the session's (the user, Dec 18, 2026: "the composer
 * recommended these changes"): 1.25 in all three pieces, where the session has 1, 1, and 0.5. So a recording
 * is compared without its gain, and the gain has a test of its own.
 */
const WIND_GAIN = 1.25;

/** A piece as it is heard: every note, voice, and gain; which layers play where (their order means nothing); its recordings, but for their gain. */
function heard(p: Piece) {
  return {
    id: p.id,
    tempo: p.tempo,
    beatsPerBar: p.beatsPerBar,
    beatUnit: p.beatUnit,
    thresholds: p.thresholds,
    layers: map(p.layers, part),
    levels: p.levels.map(sorted),
    stingers: map(p.stingers, (s) => ({ mutes: sorted(s.mutes), parts: s.parts.map(part) })),
    themes: map(p.themes, (t) => ({ ...t, layers: sorted(t.layers), replaces: sorted(t.replaces) })),
    rises: p.rises,
    recordings: map(p.recordings ?? {}, ({ gain: _, ...rest }) => rest),
  };
}

/** Adds `names` to a list, each of which must be new to it: a rule that changes nothing is no exception. */
function add(list: string[], names: readonly string[], why: string): void {
  for (const n of names) {
    expect(list, `${why}: ${n} is already there`).not.toContain(n);
    list.push(n);
  }
}

/** The session on the old score, with the composer's notes made: what the shipped score must be. */
function expected(id: string): Piece {
  const problems: string[] = [];
  const p = revise(before(id), SESSION.pieces[id], { problems });
  expect(problems).toEqual([]);
  const note = NOTES[id]!;
  const own = siegeOwn(p);
  expect(own.length, 'the siege tank has layers of its own').toBeGreaterThan(0);
  // 3a: the siege tank's own layers wait for its arrival stinger to end.
  add(p.stingers.siegeTank!.mutes, own, '3a');
  // 3b: the last stand's stinger silences them while it plays.
  add(p.stingers[LAST_STAND]!.mutes, own, '3b');
  // 3c: `harmony high` is out wherever `high` is.
  if (note.harmonyHigh) {
    let named = 0;
    for (const s of Object.values(p.stingers)) if (s.mutes.includes('high')) add(s.mutes, ['harmony high'], '3c'), named++;
    for (const t of Object.values(p.themes)) if (t.replaces.includes('high')) add(t.replaces, ['harmony high'], '3c'), named++;
    expect(named).toBeGreaterThan(0);
  }
  // 3d: a named level layer is out for the whole of the last stand.
  add(p.themes[LAST_STAND]!.replaces, note.standOut, '3d');
  // 3e: with the siege tank present, its theme takes the named last-stand layers out, and its fall's stinger keeps them out.
  add(p.themes.siegeTank!.replaces, note.bothOut, '3e');
  add(p.stingers.siegeTankDown!.mutes, note.bothOut, '3e');
  return p;
}

const calm: MusicInput = { heat: 0, themes: [] };
const at = (heat: number, themes: string[] = [], ended: string[] = []): MusicInput => ({ heat, themes, ended });
const playing = (plan: BarPlan, id: string) => plan.stingers.some((s) => s.id === id);

describe("the composer's session, transcribed", () => {
  it('names every piece, and the scores before it are the same six', () => {
    expect(Object.keys(SESSION.pieces).sort()).toEqual(SCORES.map((s) => s.piece.id).sort());
    expect(SCORES_BEFORE.map((s) => s.piece.id)).toEqual(SCORES.map((s) => s.piece.id));
  });

  for (const { piece } of SCORES) {
    describe(piece.id, () => {
      it('the session on the scores before it is the score as shipped, event by event, but for the rules of the notes', () => {
        expect(heard(piece)).toEqual(heard(expected(piece.id)));
      });

      it('the session on the shipped score changes nothing', () => {
        const problems: string[] = [];
        expect(heard(revise(piece, SESSION.pieces[piece.id], { problems }))).toEqual(heard(piece));
        expect(problems).toEqual([]);
      });

      it("its wind loop, if it has one, plays at the composer's later gain", () => {
        const session = SESSION.pieces[piece.id]!.recordings ?? {};
        expect(Object.keys(piece.recordings ?? {})).toEqual(Object.keys(session));
        for (const r of Object.values(piece.recordings ?? {})) expect(r.gain).toBe(WIND_GAIN);
      });

      it('parts before and after', () => {
        const count = (p: Piece) => Object.keys(p.layers).length;
        const added = SESSION.pieces[piece.id]!.parts ?? {};
        const fresh = Object.keys(added).filter((n) => !before(piece.id).layers[n]);
        expect(count(piece)).toBe(count(before(piece.id)) + fresh.length);
      });
    });
  }
});

describe("the composer's notes, in bars", () => {
  for (const { piece } of SCORES) {
    const own = siegeOwn(piece);
    const note = NOTES[piece.id]!;

    describe(piece.id, () => {
      it("3a: the siege tank's own layers are silent through its arrival stinger and in on the bar after", () => {
        const d = new Director(piece);
        d.next(at(0.9));
        let plan = d.next(at(0.9, ['siegeTank']));
        expect(playing(plan, 'siegeTank')).toBe(true);
        while (playing(plan, 'siegeTank')) {
          for (const id of own) expect(plan.layers, id).not.toContain(id);
          plan = d.next(at(0.9, ['siegeTank']));
        }
        expect(plan.layers).toEqual(expect.arrayContaining(own));
      });

      it("3b: the last stand's stinger over a present siege tank silences its layers, and they return after it", () => {
        const d = new Director(piece);
        d.next(at(0.9, ['siegeTank']));
        expect(d.next(at(0.9, ['siegeTank'])).layers).toEqual(expect.arrayContaining(own));
        const both = at(1, ['siegeTank', LAST_STAND]);
        let plan = d.next(both);
        expect(playing(plan, LAST_STAND)).toBe(true);
        while (playing(plan, LAST_STAND)) {
          for (const id of own) expect(plan.layers, id).not.toContain(id);
          plan = d.next(both);
        }
        expect(plan.layers).toEqual(expect.arrayContaining(own));
      });

      it('3d: the named level layers are out for every bar of the last stand', () => {
        const d = new Director(piece);
        const top = d.next(at(0.9));
        for (const id of note.standOut) expect(top.layers).toContain(id);
        for (let bar = 0; bar < 20; bar++) {
          const plan = d.next(at(1, [LAST_STAND]));
          for (const id of note.standOut) expect(plan.layers, `bar ${bar}`).not.toContain(id);
        }
      });

      for (const order of [['siegeTank', LAST_STAND], [LAST_STAND, 'siegeTank']]) {
        it(`3e: with both present (${order.join(' then ')}), the named last-stand layers are out, through siegeTankDown, and back after it`, () => {
          const d = new Director(piece);
          d.next(at(1, [LAST_STAND]));
          const stand = d.next(at(1, [LAST_STAND]));
          expect(stand.layers).toEqual(expect.arrayContaining(note.bothOut));
          let plan = d.next(at(1, order));
          for (let bar = 0; bar < 4; bar++, plan = d.next(at(1, order))) {
            for (const id of note.bothOut) expect(plan.layers, `bar ${bar}`).not.toContain(id);
            expect(plan.layers).toContain('lastStand.gallop');
          }
          // The siege tank is destroyed: its stinger plays, and the named layers wait for it to end.
          plan = d.next(at(1, [LAST_STAND], ['siegeTank']));
          expect(playing(plan, 'siegeTankDown')).toBe(true);
          while (playing(plan, 'siegeTankDown')) {
            for (const id of note.bothOut) expect(plan.layers, id).not.toContain(id);
            plan = d.next(at(1, [LAST_STAND]));
          }
          expect(plan.layers).toEqual(expect.arrayContaining(note.bothOut));
        });
      }

      it('3e: a siege tank that leaves undestroyed plays no stinger, so the named layers are back at once', () => {
        const d = new Director(piece);
        d.next(at(1, ['siegeTank', LAST_STAND]));
        d.next(at(1, ['siegeTank', LAST_STAND]));
        const gone = d.next(at(1, [LAST_STAND]));
        expect(gone.stingers).toEqual([]);
        expect(gone.layers).toEqual(expect.arrayContaining(note.bothOut));
      });

      if (note.harmonyHigh) {
        it('3c: `harmony high` is out in every bar `high` is out', () => {
          const d = new Director(piece);
          const script: MusicInput[] = [
            ...Array.from({ length: 4 }, () => at(0.9)),
            ...Array.from({ length: 3 }, () => at(0.9, ['siegeTank'])),
            ...Array.from({ length: 3 }, () => at(1, ['siegeTank', LAST_STAND])),
            at(1, [LAST_STAND], ['siegeTank']),
            ...Array.from({ length: 3 }, () => at(1, [LAST_STAND])),
            ...Array.from({ length: 12 }, () => calm),
          ];
          const plans = script.map((input) => d.next(input));
          for (const plan of plans) if (!plan.layers.includes('high')) expect(plan.layers, `bar ${plan.bar}`).not.toContain('harmony high');
          // Both are heard at the top level, and both are out at times: the check is not empty.
          expect(plans.some((p) => p.layers.includes('high') && p.layers.includes('harmony high'))).toBe(true);
          expect(plans.filter((p) => p.level === 3 && !p.layers.includes('high')).length).toBeGreaterThan(0);
        });
      }
    });
  }
});
