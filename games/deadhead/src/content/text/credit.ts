// New debt's text (SPEC 7.3, 18.4, 18.6): the application for an advance, the creditors and their terms, their
// letters, the log, and the papers' lines. Second person, present tense, exact about money.

export const CREDIT_TEXT: Record<string, string> = {
  // The application (SPEC 18.6): a form she fills in and signs, in the lender's application's style (SPEC 4.5).
  'loan.title': 'Application for an Advance',
  'loan.to.counter': 'Handed across the counter at {place}, to whoever in reach will lend.',
  'loan.to.comms': 'Read out over comms and taken down in pencil: to whoever in reach of {place} will lend.',
  'loan.to.desk': 'From the desk at {place}, to the lenders of the district.',
  'loan.for': 'Required for: {what}. You are {short} marks short.',
  'loan.forDesk': 'Required for: working capital. Sum asked: {sum} marks.',
  'loan.partA': 'Part A. The applicant',
  'loan.applicant': '{captain}, master of the {ship}. Owing on her to {lender}: {principal} marks.',
  'loan.others': 'Owing elsewhere: {owed} marks.',
  'loan.othersNone': 'Owing elsewhere: nothing.',
  'loan.name': 'Name with lenders: {word}.',
  'loan.partB': 'Part B. Who will lend {sum} marks',
  'loan.offer': '{creditor}, {kind}',
  'loan.terms': '{sum} marks at {rate}% a month over {months} months: {installment} a month on the 1st, the rest with the last.',
  'loan.pledge': 'Put up: {pledge}.',
  'loan.favour': 'Also: {favour}.',
  'loan.character': '{character}',
  'loan.sign': 'Sign with them',
  'loan.refusedHead': 'Declined:',
  'loan.refusedRow': '{creditor}: {why}',
  'loan.nobody': 'Nobody in reach will lend to you.',
  'loan.putAway': 'Put it away unsigned',
  'loan.foot': 'Only the ship\'s mortgage gives the lender a right to the ship. Everybody else has other ways.',

  'creditName.good': 'good',
  'creditName.fair': 'fair',
  'creditName.poor': 'poor',
  'creditName.bad': 'bad',

  'creditor.lender': 'a lender',
  'creditor.company': 'a company',
  'creditor.house': 'a ruling house',
  'creditor.congregation': 'a congregation',
  'creditor.shark': 'a private lender',
  'creditor.band': 'a band with money',

  'pledge.none': 'nothing but your word',
  'pledge.share': 'a share of every job\'s pay until it is paid',
  'pledge.cargo': 'your own cargo, taken against what you fall behind',
  'pledge.ship': 'a second claim on the ship, after the mortgage',

  'favour.none': 'nothing more',
  'favour.haul': 'a haul of their goods now and then, its pay against the loan',
  'favour.courier': 'a packet carried now and then, its pay against the loan',
  'favour.fare': 'one of theirs carried now and then, its fare against the loan',
  'favour.backroom': 'now and then a load nobody declares, its pay against the loan',

  'character.greedy': 'Their head is greedy: the rate shows it.',
  'character.generous': 'Their head is generous: the rate is kind.',
  'character.shrewd': 'Their head is shrewd: they lend less.',
  'character.cautious': 'Their head is cautious: they lend little.',
  'character.reckless': 'Their head is reckless: they lend more than they should.',
  'character.cruel': 'Their head is cruel: falling behind will cost you.',
  'character.pious': 'Their head is pious: the rate is a little kinder.',
  'character.honest': 'Their head is honest: falling behind costs less.',

  'credit.why.burned': 'you owe them still, from before',
  'credit.why.open': 'you have their money already',
  'credit.why.name': 'your name with lenders',
  'credit.why.missed': 'a payment of yours is behind',
  'credit.why.lien': 'there is a lien on your ship',
  'credit.why.wanted': 'you are wanted here',
  'credit.why.mostOwed': 'you owe too much already',
  'credit.why.most': 'not that much',
  'credit.why.off': 'No further credit on your terms.',
  'credit.why.noDesk': 'Only at a lender\'s desk.',
  'credit.why.formOut': 'An application is out already.',

  // The log.
  'log.credit.form': 'You are {short} marks short for {what}. The clerk slides an application for an advance across.',
  'log.credit.formComms': 'You are {short} marks short for {what}. Over comms, someone reads you an application for an advance.',
  'log.credit.desk': 'You ask at the desk about an advance of {sum}.',
  'log.credit.signed': 'You sign for {sum} marks from {creditor}.',
  'log.credit.declined': 'You put the application away unsigned.',
  'log.credit.bill': '{creditor} wants {due} by the 1st.',
  'log.credit.missed': 'A payment to {creditor} is missed: {missed} behind.',
  'log.credit.paid': 'You pay {creditor} {amount}. Still owed: {owed}.',
  'log.credit.paidOff': 'The loan from {creditor} is paid off.',
  'log.credit.share': '{creditor} takes their share of the pay: {amount}.',
  'log.credit.jobPaid': 'The job for {creditor} goes against the loan: {amount}.',
  'log.credit.jobFailed': 'The job for {creditor} has gone wrong: {penalty} is added to the loan.',
  'log.credit.demand': 'At the berth, {creditor}\'s agent signs you up to carry a {job} to {place}. It isn\'t a request.',
  'log.credit.favour': '{creditor} has a slip on the board for you, to {place}.',
  'log.credit.cargo': 'The harbour office holds {tons} t of your own goods for {creditor}: {value} marks against what you owe.',
  'log.credit.refused': 'You leave {creditor}\'s job on the board. They will hear of it.',
  'log.postHere': 'A letter is brought to you at the berth.',

  // Their letters (SPEC 18.6): the tone follows the record.
  'letter.credit.terms': '{creditor}. Received with thanks your signature for {sum} marks, at {rate}% a month over {months} months: {installment} a month on the 1st. Security: {pledge}. Further: {favour}.',
  'letter.credit.bill': '{creditor}. Dear Customer, {due} marks falls due by the 1st. Outstanding: {owed}.',
  'letter.credit.late': '{creditor}. Your payment is late. A fee has been added and your rate is now {rate}% a month. Now due: {due}. We would prefer not to write again.',
  'letter.credit.demand': '{creditor}. Two payments behind. Our agent will meet you at your next berth with work for you; it will go against what you owe. Now due: {due}, at {rate}% a month.',
  'letter.credit.default': '{creditor}. FINAL NOTICE. You are {missed} payments behind on {owed} marks. Your name has been passed round. Others will be in touch.',
  'letter.credit.paid': '{creditor}. Paid in full, with thanks. Do come to us again.',
  'letter.credit.refused': '{creditor}. We note you left our work on the board. Our rate is now {rate}% a month.',

  // A creditor's fare (SPEC 7.4): asked no questions.
  'fare.noQuestions': 'a passenger who gives no name, and you don\'t ask',

  // The shoebox (SPEC 18.6).
  'receipt.loan': 'Advances',
  'receipt.credit': 'Repaid to creditors',

  // The port's papers: the lender's page.
  'lender.creditors': 'Other creditors',
  'lender.noLoans': 'You owe nobody else. Yet.',
  'lender.loanRow': '{creditor}: owed {owed}, due {due} by the 1st, {rate}% a month; {missed} behind.',
  'lender.loanPledge': 'Put up: {pledge}.',
  'lender.loanPayDue': 'Pay what is due ({due})',
  'lender.loanPayAll': 'Pay it off ({owed})',
  'lender.loanPay': 'Pay {amount}',
  'lender.loanDefault': 'In default: others will be in touch.',
  'lender.name': 'Your name with lenders: {word}.',
  'lender.ask': 'Ask for an advance',
  'lender.askNote': 'The desk will put an application round the district\'s lenders.',
  'lender.askSum': '{sum} marks',
  'lender.paidOff': '{creditor}: paid off.',

  // The supplies panel.
  'supply.owedElsewhere': 'Owed elsewhere: {n}',

  // The dock office and the yard, short.
  'dock.fillCredit': 'Fill it on an advance',
  'yard.onCredit': '{label}, on an advance',

  // The application form (SPEC 4.5): Part D, the terms (as far as new debt needs them).
  'form.partTerms': 'Part D. Terms',
  'form.credit': 'Further credit',
  'form.creditOn': 'Allowed',
  'form.creditOn.note': 'Short for a tow, fuel, rations, or the yard, an application for an advance comes: the district\'s lenders, and worse.',
  'form.creditOff': 'None',
  'form.creditOff.note': 'Nobody else lends to you. What you can\'t pay for, you go without.',
  'form.rates': 'Other creditors\' rates',
  'option.rates.usual': 'As they come',
  'option.rates.usual.note': '',
  'option.rates.kind': 'Kind',
  'option.rates.kind.note': 'Three quarters of what they ask.',
  'option.rates.hard': 'Hard',
  'option.rates.hard.note': 'Half as much again.',

  // The file, closed (SPEC 14.4).
  'end.credit': 'Borrowed besides: {borrowed} marks in {loans} loans; repaid {repaid}; still owing {owing}.',
};
