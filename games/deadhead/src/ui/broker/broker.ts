// The ship trade's papers (SPEC 8.10, 18.6): a hull's survey sheet and the bill of sale, one at a time over the
// port's papers, taken up from the broker's list on the yard's work sheet (board.ts). Signing is the command
// `buyShip`, or `sellUp` asked twice; putting a paper back changes nothing.

import { HOUR } from '../../content/tuning.ts';
import { ashore } from '../../sim/commands.ts';
import { cargoTons } from '../../sim/course.ts';
import { surveyOf } from '../../sim/lots.ts';
import { billFor, sellUpBill, sellUpRefused, tradeRefused } from '../../sim/shipTrade.ts';
import type { Command, GameState } from '../../sim/state.ts';
import { drawBill, moreCap } from './bill.ts';
import { drawSurvey } from './survey.ts';

/** A paper of the broker's: a hull's survey, the bill for her (`more`: whole marks down beyond the required), or the bill selling up. */
export type BrokerPaper = { k: 'survey'; ship: number } | { k: 'bill'; ship: number; more?: number } | { k: 'sellUp' };

export interface Broker {
  root: HTMLElement;
  open(s: GameState, paper: BrokerPaper): void;
  /** Each frame: put the paper away when she is no longer ashore or the run has ended; redraw when what it shows has changed. */
  update(s: GameState): void;
  close(): void;
  isOpen(): boolean;
}

export function createBroker(host: HTMLElement, command: (cmd: Command) => void): Broker {
  const root = document.createElement('div');
  root.className = 'overlay broker-overlay';
  root.hidden = true;
  host.appendChild(root);
  const paper = document.createElement('div');
  root.appendChild(paper);
  let shown: BrokerPaper | null = null;
  /** Selling up: the clerk has asked once more (the screen's, until signed or put back). */
  let asked = false;
  let key = '';

  const close = () => {
    root.hidden = true;
    shown = null;
    asked = false;
    key = '';
  };

  /** What the paper shows depends on: the money, her hull and plan, the debt, the hold and the people, the hour, the sector's record, and what waits on her. */
  const keyOf = (s: GameState) =>
    `${JSON.stringify(shown)}|${asked}|${s.money}|${s.ship.note}|${s.ship.decksKey}|${s.debt.principal}|${s.debt.missed}|${s.debt.lien}|${cargoTons(s)}|${s.people.length}|${Math.floor(s.time / HOUR)}|${s.sector.chronicle.length}|${s.alerts.length}|${s.event !== null}|${s.yardUntil}|${s.ship.fuel}|${s.ship.rations}|${s.ship.medical}|${JSON.stringify(s.ship.spares)}|${s.credit.loans.length}`;

  const draw = (s: GameState) => {
    const p = shown!;
    paper.replaceChildren();
    if (p.k === 'survey') {
      const v = surveyOf(s, p.ship);
      if (!v) return close();
      paper.className = 'sheet broker-paper survey-sheet';
      drawSurvey(paper, s, v, { bill: () => show(s, { k: 'bill', ship: p.ship }), away: close });
      return;
    }
    paper.className = 'sheet application broker-paper bill-of-sale';
    if (p.k === 'bill') {
      const v = surveyOf(s, p.ship);
      if (!v) return close();
      const more = p.more ?? 0;
      drawBill(paper, s, billFor(s, p.ship, more), {
        lender: v.lender,
        cap: moreCap(billFor(s, p.ship, 0)),
        refused: tradeRefused(s, p.ship, more),
        asked: false,
        setMore: (n) => show(s, { k: 'bill', ship: p.ship, more: n }),
        sign: () => {
          command({ c: 'buyShip', ship: p.ship, more });
          close();
        },
        confirm: () => {},
        unask: () => {},
        away: () => show(s, { k: 'survey', ship: p.ship }),
      });
      return;
    }
    drawBill(paper, s, sellUpBill(s), {
      lender: -1,
      cap: 0,
      refused: sellUpRefused(s),
      asked,
      setMore: () => {},
      sign: () => {
        asked = true;
        show(s, p);
      },
      confirm: () => {
        command({ c: 'sellUp' });
        close();
      },
      unask: () => {
        asked = false;
        show(s, p);
      },
      away: close,
    });
  };

  const show = (s: GameState, p: BrokerPaper) => {
    if (p.k !== 'sellUp') asked = false;
    // Another paper is read from its head; the same one redrawn (more put down, asked again) keeps its place.
    const fresh = shown?.k !== p.k;
    shown = p;
    root.hidden = false;
    key = keyOf(s);
    draw(s);
    if (fresh) paper.scrollTop = 0;
  };

  return {
    root,
    open: show,
    update(s) {
      if (root.hidden) return;
      if (!ashore(s) || s.ending) return close();
      const k = keyOf(s);
      if (k === key) return;
      key = k;
      draw(s);
    },
    close,
    isOpen: () => !root.hidden,
  };
}
