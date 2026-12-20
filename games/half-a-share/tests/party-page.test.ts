// The party on the page (M0 item 9's page, SPEC 7.9, 5.2, 12.2, 12.6): what is told for each line they speak (the
// speaker named, a voice from the dark without a place, an order dropping running to turns), what is shown over a
// speaker and for how long (an order with nothing to press under it: the player acts it out, SPEC 7.4), F, the one
// party key, and the old foot line of what each thinks of you, now the words under each face (item 12).

import { describe, expect, it } from 'vitest';
import { say } from '../src/content/text/index.ts';
import type { Body } from '../src/sim/body.ts';
import { applyCommand, refusal } from '../src/sim/commands.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { fieldOf, seeingFrom } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { giveOrder } from '../src/sim/orders.ts';
import type { Event, GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { toldOf } from '../src/ui/messages.ts';
import { bubblesOf, faceWordsOf, type Heard, PARTY_KEYS, STAY } from '../src/ui/party.ts';

/** Each face's caption as the old foot line said it: the name, then the words. */
const footOf = (s: GameState) => faceWordsOf(s).map((w) => `${w.name} ${w.words}`);

const all = () => true;
const none = () => false;

/** A game whose party stands where it is and gives no order of its own; orders given by hand still run. */
function held(seed = 'page'): { s: GameState; a: Body; b: Body; v: Body } {
  const s = newGame({ seed });
  s.party.stage = 'start';
  s.party.halt = 100000;
  return { s, a: s.bodies[1]!, b: s.bodies[2]!, v: s.bodies[3]! };
}

/** The order standing settled as the sim settles it: gone, and the speaker's reply said. */
function settle(s: GameState, reply: 'slow' | 'letPass' = 'slow'): Extract<Event, { kind: 'said' }> {
  const said = { kind: 'said', body: s.party.order!.by, why: `party.reply.${reply}.1`, reply } as const;
  s.party.order = null;
  s.events.push(said);
  return said;
}

/** Text of a told line, as the log shows it. */
const text = (l: string | { key: string; slots: Record<string, string> }) => (typeof l === 'string' ? say(l) : say(l.key, l.slots));

describe('what is told when they speak', () => {
  it('a seen speaker by name with the line; one unseen as a voice from the dark, with nothing of where', () => {
    const { s, a } = held();
    giveOrder(s, 'light', a, 'party.stop.order');
    const line = say(s.party.order!.line);
    expect(toldOf(s, s.events, all).lines.map(text)).toEqual([`Aldith Corrow: "${line}"`]);
    const dark = toldOf(s, s.events, none).lines.map(text);
    expect(dark).toEqual([`Aldith Corrow, from the dark: "${line}"`]);
    // Nothing that points at them: no tile, no direction.
    expect(dark[0]).not.toMatch(/\d|north|south|east|west|left|right|ahead|behind/i);
  });

  it('an order newly given drops running to turns; a reply, a plain line, or a Follow done at once does not', () => {
    const { s, a } = held();
    giveOrder(s, 'closer', a, 'party.stop.order');
    expect(toldOf(s, s.events, all).drop).toEqual(['order']);
    s.events = [];
    settle(s, 'letPass');
    const reply = toldOf(s, s.events, all);
    expect(reply.drop).toEqual([]);
    expect(reply.lines.map(text)).toEqual([`Aldith Corrow: "${say('party.reply.letPass.1')}"`]);
    // A Follow given while following is done in the same breath: nothing to answer.
    s.events = [];
    applyCommand(s, { c: 'followParty' });
    giveOrder(s, 'follow', a, 'party.stop.order');
    expect(s.party.order).toBeNull();
    expect(toldOf(s, s.events, all).drop).toEqual([]);
    s.events = [{ kind: 'said', body: a.id, why: 'party.say.crystal' }];
    expect(toldOf(s, s.events, all).drop).toEqual([]);
  });

  it('an order that stops a walk or a follow says why itself, and an answer to a Wait that ends the standing: the stop is not told as well', () => {
    const { s, a } = held();
    applyCommand(s, { c: 'followParty' });
    giveOrder(s, 'closer', a, 'party.stop.order');
    expect(s.events).toContainEqual({ kind: 'stopped', body: 0, why: 'party.stop.order' });
    expect(toldOf(s, s.events, all).lines.map(text)).toEqual([`Aldith Corrow: "${say(s.party.order!.line)}"`]);
    // A halt's Wait the same.
    s.events = [];
    settle(s);
    applyCommand(s, { c: 'followParty' });
    s.events = [];
    giveOrder(s, 'wait', a, 'party.stop.halt');
    expect(toldOf(s, s.events, all).lines).toHaveLength(1);
    // A Wait's answer ends the standing: "Good." says so. A stop with no line beside it is told.
    const done = { kind: 'stopped', body: 0, why: 'party.stop.done' } as const;
    expect(toldOf(s, [{ kind: 'said', body: a.id, why: 'party.reply.slow.1', reply: 'slow' }, done], all).lines).toHaveLength(1);
    expect(toldOf(s, [done], all).lines).toEqual(['party.stop.done']);
  });

  it('turning for home: the line and the Follow are both told, in the order said', () => {
    const { s, a } = held();
    s.events = [];
    s.events.push({ kind: 'said', body: a.id, why: 'party.say.home' });
    giveOrder(s, 'follow', a, 'party.stop.order');
    const lines = toldOf(s, s.events, all).lines.map(text);
    expect(lines).toEqual([`Aldith Corrow: "${say('party.say.home')}"`, `Aldith Corrow: "${say(s.party.order!.line)}"`]);
  });
});

describe('what shows over a speaker', () => {
  const heardOf = (s: GameState, events: readonly Event[], at: number): Heard[] =>
    events.flatMap((e) => (e.kind === 'said' ? [{ body: e.body, why: e.why, turn: s.turn, at }] : []));

  it('an order stands over its speaker, marked as the order, until it is settled; its reply then stays a while', () => {
    const { s, a } = held();
    giveOrder(s, 'follow', a, 'party.stop.order');
    const heard = heardOf(s, s.events, 0);
    expect(bubblesOf(s, heard, 0)).toEqual([{ body: a.id, lines: [s.party.order!.line], order: true }]);
    // Long after, it still stands while the order does.
    for (let i = 0; i < 10 && s.party.order; i++) step(s);
    expect(bubblesOf(s, heard, 60000)[0]!.lines).toEqual([s.party.order!.line]);
    // Settled: the order goes, the reply stays a few turns and a few seconds, then goes.
    s.events = [];
    const reply = settle(s).why;
    heard.push(...heardOf(s, s.events, 60000));
    expect(bubblesOf(s, heard, 60000)).toEqual([{ body: a.id, lines: [reply], order: false }]);
    for (let i = 0; i < STAY.turns; i++) step(s);
    expect(bubblesOf(s, heard, 60000 + STAY.ms - 1)[0]!.lines).toEqual([reply]);
    expect(bubblesOf(s, heard, 60000 + STAY.ms)).toEqual([]);
  });

  it('turning for home: "Up." and the Follow both show over Aldith, the Follow last, as the order', () => {
    const { s, a } = held();
    s.events = [{ kind: 'said', body: a.id, why: 'party.say.home' }];
    giveOrder(s, 'follow', a, 'party.stop.order');
    const shown = bubblesOf(s, heardOf(s, s.events, 0), 0);
    expect(shown).toHaveLength(1);
    expect(shown[0]!.lines).toEqual(['party.say.home', s.party.order!.line]);
    expect(shown[0]!.order).toBe(true);
  });

  it('each speaker has their own; a line spoken over by a new order goes when its time is up', () => {
    const { s, a, v } = held();
    giveOrder(s, 'follow', a, 'party.stop.order');
    const heard = heardOf(s, s.events, 0);
    s.events = [];
    giveOrder(s, 'closer', v, 'party.stop.order');
    heard.push(...heardOf(s, s.events, 0));
    expect(bubblesOf(s, heard, 0).map((x) => [x.body, x.order])).toEqual([[a.id, false], [v.id, true]]);
    s.turn += STAY.turns;
    expect(bubblesOf(s, heard, STAY.ms).map((x) => x.body)).toEqual([v.id]);
  });
});

describe('the keys', () => {
  it('F follows them, and is taken when not following already; no key answers an order', () => {
    expect(PARTY_KEYS).toEqual({ KeyF: { c: 'followParty' } });
    const { s, a } = held();
    giveOrder(s, 'follow', a, 'party.stop.order');
    expect(refusal(s, PARTY_KEYS.KeyF)).toBeNull();
    applyCommand(s, PARTY_KEYS.KeyF);
    expect(refusal(s, PARTY_KEYS.KeyF)).toBe('party.refuse.already');
    expect(say('party.refuse.already')).toBeTruthy();
    // Nothing the page says offers a refusal.
    for (const k of ['party.answer.light', 'party.answer.closer', 'party.answer.follow', 'party.answer.wait', 'party.answer.refuse']) expect(() => say(k)).toThrow();
  });
});

describe('the foot line', () => {
  it('each by name with a few words for what they think of you, by tone; never a number', () => {
    const { s } = held();
    const [a, b, v] = s.party.members;
    a!.opinion = 90;
    b!.opinion = 50;
    v!.opinion = 5;
    const foot = footOf(s);
    expect(foot).toEqual(['Aldith Corrow thinks well of you', 'Bram Tolley has no opinion of you', 'Ivaine Sedge has had enough of you']);
    for (const l of foot) expect(l).not.toMatch(/\d/);
  });

  it("says they can't see only when it is so", () => {
    const { s, a } = held();
    expect(footOf(s).some((l) => l.includes("can't see"))).toBe(false);
    // Taken far into the dark.
    const l = s.level;
    const field = fieldOf(s);
    const far = l.kind.findIndex((_, i) => walkable(l, i) && seeingFrom(s, field, i % l.w, Math.floor(i / l.w), 1, 0) === 'none');
    a.x = a.px = far % l.w;
    a.y = a.py = Math.floor(far / l.w);
    const foot = footOf(s);
    expect(foot[0]).toMatch(/^Aldith Corrow .*, and can't see$/);
    expect(foot.slice(1).some((x) => x.includes("can't see"))).toBe(false);
  });

  it('one of them down: said so, no crash; dead, said so (fight-page.test.ts has the rest of their states)', () => {
    const { s, b } = held();
    b.down = true;
    expect(footOf(s)[1]).toBe('Bram Tolley is down');
    b.dead = true;
    expect(footOf(s)[1]).toBe('Bram Tolley is dead');
  });
});
