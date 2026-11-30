// The law's words (SPEC 13, 18.4, 18.6): the harbour office's sheet, the back room, the customs paper, and
// the long sentence's closed file. Second person, present tense, dry. SPEC 3 applies.

export const LAW_TEXT: Record<string, string> = {
  // The log.
  'log.customsClean': 'Customs come aboard for {gov}, look in the hold, and go away again.',
  'log.arrested': 'Customs for {gov} find what they were looking for. Charges on the sheet: {sum}.',
  'log.sentenced': 'The court for {gov} gives you a long sentence. The ship goes to auction.',
  'log.released': 'After {days} days they let you out. The ship is where they left her.',
  'log.finesPaid': 'You pay {fine} marks in fines to {gov}. The sheet is clear.',
  'log.informer': 'The man in the back room had a friend at the harbour office. {gov} has your name: {charge}.',
  'log.backRoom': 'You follow the note in the margin, through a chandler\'s and up a flight of stairs.',
  'log.fenceBought': 'In the back room you buy {tons} t of {good} for {sum} marks, cash.',
  'log.fenceSold': 'In the back room you sell {tons} t of {good} for {sum} marks, cash.',
  'log.lapsed': 'An old charge lapses on the sheet of {gov}: {charge}.',

  // Why not.
  'why.held': 'Held in port: the fine must be paid first.',
  'supply.held': 'Held at the berth: fines owing',
  'why.noBackRoom': 'Nobody here will talk about a back room.',
  'why.found': 'You know the way already.',
  'why.noFines': 'Nothing owing here.',

  // Offences (SPEC 13.3).
  'charge.duty': 'a licensed good without the duty',
  'charge.banned': 'banned goods',
  'charge.bannedLoad': 'a load of banned goods',

  // Standing (SPEC 13.3).
  'standing.clean': 'clean',
  'standing.flagged': 'flagged',
  'standing.wanted': 'wanted',
  'standing.hunted': 'hunted',

  // The sheet, as the harbour office keeps it: a slip in the dock office.
  'sheet.head': 'The harbour office\'s sheet',
  'sheet.whose': 'Kept for {gov}. Standing: {standing}.',
  'sheet.empty': 'Nothing on it. They stamp your papers without looking up.',
  'sheet.row': '{date}, {place}: {charge} (severity {severity})',
  'sheet.paid': 'paid',
  'sheet.lapsed': 'lapsed',
  'sheet.fine': 'Fines owing: {fine} marks.',
  'sheet.held': 'The ship is held at the berth until the fines are paid.',
  'sheet.pay': 'Pay the fines ({fine})',
  'sheet.none': 'No harbour office of a government here: nobody keeps a sheet.',
  'sheet.elsewhere': 'Elsewhere: {lines}.',
  'sheet.elsewhereRow': '{gov}, {standing}',

  // The back room (SPEC 6, 13; 18.6).
  'port.tab.back': 'Back room',
  'market.margin': 'Someone has pencilled in the margin of the board: "For what isn\'t chalked up, ask at the chandler\'s."',
  'market.marginFollow': 'Follow the note',
  'market.marginKnown': 'The note in the margin: you know the way to the back room.',
  'back.head': 'A room over a chandler\'s. No board, no chalk; prices are said, not written. Cash only.',
  'back.risk': 'Stories go round about who drinks with the harbour office. Every deal here is a chance someone tells.',
  'back.good': 'Goods',
  'back.law': 'Here',
  'back.buy': 'Buy a ton',
  'back.sell': 'Sell a ton',
  'back.banned': 'banned',
  'back.licensed': 'no duty',
  'back.buy1': 'Buy 1',
  'back.buy5': 'Buy 5',
  'back.sell1': 'Sell 1',
  'back.sellAll': 'Sell all',
  'back.nothing': 'Nothing they deal in today.',

  // The customs paper (SPEC 13.6).
  'notice.title': 'Notice of seizure',
  'notice.place': 'At {place}, for {gov}.',
  'notice.found': 'Found in the hold and seized: {lines}.',
  'notice.foundRow': '{tons} t of {good}',
  'notice.nothing': 'Nothing found in the hold. You were wanted, and that was enough.',
  'notice.charges': 'Open charges on the sheet, severity: {sum}.',
  'notice.fine': 'Fines: {fine} marks. The ship is held at the berth until they are paid, at the dock office.',
  'notice.cell': 'And {days} days in the cells. The calendar runs on without you: payday, the dock fee, the post.',
  'notice.ok': 'Noted',
  'notice.serve': 'Serve the {days} days',

  // The end (SPEC 4.6).
  'end.sentenced': 'SENTENCED',
  'end.sentenced.text': 'On {date} the court for {gov} gave you a long sentence. {lender} had her back from the auction.',
  'receipt.fines': 'Fines',
};
