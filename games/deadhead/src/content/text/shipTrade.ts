// The ship trade's words in the sim (SPEC 8.10, 4.6): refusals, log lines, chronicle kinds, letters, and the
// run's ending when she is sold up, in the lender's voice: plain, dry, never warm.

export const SHIP_TRADE_TEXT: Record<string, string> = {
  // Why the bill can't be signed (each a red line on it).
  'why.trade.notHere': 'No hull of that name lies on a lot at this port.',
  'why.trade.missed': 'A payment is behind. {lender} will not move the mortgage until it is made.',
  'why.trade.lien': '{lender} holds a lien on her. Nothing is signed over it.',
  'why.trade.impounded': 'She is impounded. Nothing is signed for her until it is lifted.',
  'why.trade.pledged': 'She is pledged to {creditor}, and that loan is in default.',
  'why.trade.berths': 'She berths {berths}. There are {need} aboard to berth.',
  'why.trade.hold': 'Her hold takes {hold} t. There are {need} t aboard.',
  'why.trade.carries': 'A {cls}\'s tanks take fuel and ice, and nothing else: not {good}.',
  'why.trade.sacks': 'A {cls} takes no mail. The sacks must go ashore first.',
  'why.trade.short': 'The cash down and the papers come to {need} marks. You have {cash}.',

  // The log.
  'log.trade': 'The bill of sale is signed. The {gave} goes to {by} for {fetched} marks; the {ship} is yours at {price}, and {principal} marks stand on her. She is held {hours|n:hour:hours} for the handover.',
  'log.trade.cash': 'The bill of sale is signed. The {gave} goes to {by} for {fetched} marks; the {ship} is yours at {price}, nothing owed on her. She is held {hours|n:hour:hours} for the handover.',
  'log.trade.over': '{units} {what} more than she holds, sold for {marks} marks.',
  'trade.over.fuel': 'units of fuel',
  'trade.over.rations': 'days of rations',
  'trade.over.spares': 'spares',
  'trade.over.medical': 'medical packs',

  // Why she can't be sold up (each a red line on its bill; the trade's own where they apply).
  'why.up.noBoard': 'There is no broker here: no yard, and no hull on a lender\'s lot. She is sold where one is.',
  'why.up.held': 'The port holds her for fines. They are paid at the dock office before she is sold.',
  'why.up.noBuyer': 'Nobody here will take her: no lender within reach has room on its lot, and there is no yard.',
  'why.up.cargo': 'There are {tons} t in her hold. A hull is sold empty: sell it or land it first.',
  'why.up.sacks': 'There are mail sacks aboard. They go ashore before she is sold.',
  'why.up.contracts': '{n|n:contract stands:contracts stand} on her papers. Each is delivered before she is sold.',
  'why.up.short': 'What she fetches and your cash come to {has} marks. What she owes, the hands\' wages, and the papers come to {need}. {lender|cap} will not release her for less.',

  // Selling up: the log, the lender's letter, and the run's end (SPEC 4.6) in the file, the epitaph, the register, the chronicle.
  'log.sellUp': 'The bill of sale is signed. The {ship} goes to {by} for {fetched} marks. What she owed is paid out of it, the hands are paid off, and you go ashore.',
  'letter.sellUp': 'Captain, {owed} marks received out of the sale of the {ship}. The mortgage is discharged and our claim on her released. The account is closed. {lender|cap}.',
  'end.sold': 'SETTLED BY SALE',
  'end.sold.text': 'On {date|low} the {ship} was sold at {place} to {by}, and everything owed on her was settled out of the sale. The master has gone ashore. This office has no further claim.',
  'epitaph.obit.sold': '{captain}, {bg}, who took on the {ship} and a mortgage in the year {from}, kept her flying {days|n:day:days}, then sold her and went ashore with what was left.',
  'epitaph.ship.sold': 'The {ship} was sold to {by}, and is someone else\'s worry now.',
  'register.fate.sold': 'the ship sold to {to}',
  'register.fate.sold.yard': 'the ship sold to the yard at {to}',
  'chron.captain.sold': '{person} sold the {ship} to {org} at {place}, paid what was owed on her, and went ashore.',
  'chron.captain.sold.yard': '{person} sold the {ship} to the yard at {place}, paid what was owed on her, and went ashore.',
  'story.how.sold': 'until they sold her and went ashore',

  // The lender's letter when the mortgage is made over.
  'letter.trade': 'Captain, the mortgage is transferred to the {ship} as of the bill of sale. {principal} marks stand against her on the usual terms. Payments fall due as before. {lender|cap}.',
};
