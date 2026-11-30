// Trouble's papers (SPEC 10.7, 15.1, 18.6), over the deck while they wait: the contact report (a strip torn off the
// sensors' printer: what is out there, how far, how fast, and the answers), the demand of whoever is alongside,
// and a text fight (the sides ticked, then round by round, what happened written down). Every button is a command.

import { say } from '../content/text/text.ts';
import { closing, contactRefused, hoursOut, ourSpeed, trouble, whoSlot } from '../sim/contacts.ts';
import { boardRefused } from '../sim/boarding.ts';
import { fightOdds } from '../sim/fights.ts';
import { tell } from '../sim/sector/tell.ts';
import type { Command, Contact, GameState } from '../sim/state.ts';
import { sayIn } from './words.ts';
import { FIGHT } from '../content/trouble.ts';
import { WOUNDS } from '../content/upkeep.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

interface TroublePaper {
  root: HTMLElement;
  update(s: GameState): void;
}

/** How a contact's closing reads (SPEC 10.7): closing, opening, holding. */
export function closingText(s: GameState, c: Contact): string {
  const v = closing(s, c);
  if (c.stage === 'alongside') return say('scope.alongside');
  return v > 0 ? say('scope.closing', { v }) : v < 0 ? say('scope.opening', { v: -v }) : say('scope.holding');
}

/** What the paper shows, as a key that changes when it should be drawn again. */
function keyOf(s: GameState): string {
  const f = s.fight;
  if (f) return `f${f.t}${f.stage}${f.round}${f.side.join(',')}`;
  const b = s.boarding;
  if (b) return `b${b.t}`;
  const c = s.scope.contacts.find((x) => x.id === s.scope.slip);
  return c ? `c${c.id}${c.known ? 1 : 0}${Math.floor(c.range / 5000)}${s.flight?.burn}${s.people.map((p) => p.task?.kind ?? '').join('')}` : '';
}

export function createTroublePaper(host: HTMLElement, command: (cmd: Command) => void): TroublePaper {
  const root = el('div', 'overlay event-overlay trouble-overlay', host);
  root.hidden = true;
  const paper = el('div', 'sheet trouble-paper', root);
  let shown = '';
  const answer = (row: HTMLElement, label: string, cmd: Command, why: string | null, cls = 'small') => {
    const b = el('button', cls, row, label);
    b.disabled = why !== null;
    if (why) b.title = say(why);
    b.addEventListener('click', () => command(cmd));
  };

  /** The contact report (SPEC 10.7): seen hours out, the lapse stopped, planning time. */
  const report = (s: GameState) => {
    const c = s.scope.contacts.find((x) => x.id === s.scope.slip)!;
    el('div', 'stamp-mark big contact', paper, say('report.title'));
    const h = hoursOut(s, c);
    const slots = { km: Math.floor(c.range / 1000), who: whoSlot(c), closing: closingText(s, c), hours: h.toFixed(1) };
    el('p', '', paper, sayIn(s, h >= 0 ? 'report.text' : 'report.textOpening', slots));
    el('p', '', paper, c.known ? say('report.kind', { kind: `@contact.kind.${c.kind}` }) + ' ' + say(`report.wants.${c.kind === 'trader' ? 'patrol' : c.kind}`) : say('report.notYet'));
    el('p', 'note', paper, c.known ? say('report.speeds', { ours: ourSpeed(s), theirs: c.speed }) : say('report.speedOurs', { ours: ourSpeed(s) }));
    el('p', 'note', paper, say('report.prepare'));
    const row = el('div', 'button-row', paper);
    answer(row, say('report.carryOn'), { c: 'contact', answer: 'carryOn' }, contactRefused(s, 'carryOn'), 'sign');
    answer(row, say('report.run'), { c: 'contact', answer: 'run' }, contactRefused(s, 'run'));
    answer(row, sayIn(s, 'report.turnBack', { place: `#l${s.flight!.from}` }), { c: 'contact', answer: 'turnBack' }, contactRefused(s, 'turnBack'));
    answer(row, say('report.heaveTo'), { c: 'contact', answer: 'heaveTo' }, contactRefused(s, 'heaveTo'));
    if (contactRefused(s, 'run') === 'why.notAtHelm') el('p', 'note', paper, say('report.needHelm'));
  };

  /** Whoever is alongside (SPEC 10.7): their demand, who speaks, and why they took to it. */
  const boarding = (s: GameState) => {
    const b = s.boarding!;
    const c = trouble(s);
    el('div', 'stamp-mark big seized', paper, say(`board.title.${b.kind}`));
    el('p', '', paper, sayIn(s, `board.text.${b.kind}`, { who: b.who, n: c?.crew ?? 3, sum: marks(b.sum) }));
    if (b.head >= 0) el('p', '', paper, sayIn(s, 'board.head', { person: `#p${b.head}` }));
    // Pirates are people with reasons (SPEC 3.2): the chronicle's cause behind their band.
    const e = b.reason >= 0 ? s.sector.chronicle[b.reason] : undefined;
    const cause = e?.causes[0] !== undefined ? s.sector.chronicle[e.causes[0]] : undefined;
    if (e) el('p', 'note', paper, say('board.reason', { why: tell(s.sector, cause ?? e) }));
    const row = el('div', 'button-row', paper);
    const kinds: Record<string, ('pay' | 'cargo' | 'bluff' | 'surrender' | 'fight')[]> = {
      pirate: ['pay', 'cargo', 'bluff', 'fight'], collector: ['pay', 'cargo', 'bluff', 'fight'], hunter: ['pay', 'surrender', 'bluff', 'fight'], arrest: ['surrender', 'fight'],
    };
    for (const a of kinds[b.kind]!) {
      const label = a === 'pay' ? say('board.pay', { sum: marks(b.sum) }) : a === 'bluff' ? say('board.bluff', { odds: b.bluffOdds }) : say(`board.${a}`);
      answer(row, label, { c: 'board', answer: a }, boardRefused(s, a), a === kinds[b.kind]![0] ? 'sign' : 'small');
    }
    if (b.kind === 'pirate' || b.kind === 'collector') el('p', 'note', paper, say(`board.cargoNote.${b.kind}`));
    if (b.kind !== 'arrest') el('p', 'note', paper, say('board.bluffNote'));
  };

  /** A text fight (SPEC 15.1): sides, then rounds; what happened written down as it goes. */
  const fight = (s: GameState) => {
    const f = s.fight!;
    el('div', 'stamp-mark big seized', paper, say('fight.title'));
    el('p', '', paper, sayIn(s, 'fight.against', { n: f.foes.length, who: f.who, foe: `@fight.foe.${f.foe}`, q: f.quality, goal: `@fight.goal.${f.goal}` }));
    for (const r of f.refused) {
      const p = s.people.find((q) => q.id === r.who);
      if (p) el('p', 'note', paper, sayIn(s, 'fight.refused', { person: `#p${p.note}`, why: `@${r.why}` }));
    }
    if (f.stage === 'sides') {
      el('p', '', paper, say('fight.sides'));
      const chosen = new Set(f.side);
      const list = el('div', 'declare-list', paper);
      for (const id of f.side) {
        const p = s.people.find((q) => q.id === id)!;
        const row = el('label', 'declare-row', list);
        const box = el('input', '', row);
        box.type = 'checkbox';
        box.checked = true;
        box.disabled = p.role === 'captain';
        box.addEventListener('change', () => (box.checked ? chosen.add(id) : chosen.delete(id)));
        el('span', '', row, ` ${p.role === 'captain' ? say('roster.captain') : sayIn(s, 'roster.crew', { name: `#p${p.note}` })} (${say('skill.fighting')} ${p.skills.fighting})`);
      }
      el('p', 'note', paper, say('fight.sidesNote'));
      const row = el('div', 'button-row', paper);
      const b = el('button', 'sign', row, say('fight.begin'));
      b.addEventListener('click', () => command({ c: 'fight', side: [...chosen] }));
      return;
    }
    const log = el('div', 'fight-lines', paper);
    for (const l of f.lines.slice(-8)) el('p', '', log, sayIn(s, l.key, l.slots ?? {}));
    if (f.stage === 'over') {
      const row = el('div', 'button-row', paper);
      const b = el('button', 'sign', row, say('fight.over'));
      b.addEventListener('click', () => command({ c: 'fightOver' }));
      return;
    }
    const ours = f.side.filter((id) => !f.fled.includes(id) && (s.people.find((p) => p.id === id)?.hurt ?? 100) < WOUNDS.wounded).length;
    const theirs = f.foes.filter((h) => h < FIGHT.downAt).length;
    el('p', '', paper, say('fight.round', { n: f.round + 1, ours, theirs, nerve: Math.max(0, f.nerve) }));
    const o = fightOdds(s, f);
    const row = el('div', 'button-row', paper);
    answer(row, say('fight.press', { hit: o.press[0], hurt: o.press[1] }), { c: 'round', choice: 'press' }, null);
    answer(row, say('fight.hold', { hit: o.hit, hurt: o.hurt }), { c: 'round', choice: 'hold' }, null, 'sign');
    answer(row, say('fight.fallBack', { hit: o.fallBack[0], hurt: o.fallBack[1] }), { c: 'round', choice: 'fallBack' }, null);
    answer(row, say('fight.talk', { odds: o.talk }), { c: 'round', choice: 'talk' }, null);
    answer(row, say('fight.run', { odds: o.run }), { c: 'round', choice: 'run' }, null);
    el('p', 'note', paper, say('fight.oddsNote'));
  };

  return {
    root,
    update(s) {
      const key = keyOf(s);
      if (!key) {
        root.hidden = true;
        shown = '';
        return;
      }
      if (shown === key) return;
      shown = key;
      paper.replaceChildren();
      if (s.fight) fight(s);
      else if (s.boarding) boarding(s);
      else report(s);
      root.hidden = false;
    },
  };
}
