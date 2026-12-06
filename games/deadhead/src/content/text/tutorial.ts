// The first job's words (SPEC 4.5, 18.6): the log, the shipper's slip, its steps and their hints, the pocket,
// and the form's line. Second person, present tense, dry; the shipper's clerk writes the slip. SPEC 3 applies.

export const TUTORIAL_TEXT: Record<string, string> = {
  // The log.
  'log.firstJob': 'Signed with the papers: {tons} t of {good} for {place}, {pay} marks when it is signed for there.',
  'log.firstPacket': 'Signed with the papers: a sealed packet for {place}, {pay} marks when it is signed for there.',
  'log.slipTick': 'On the shipper\'s slip, ticked: {step}',
  'log.slipDone': 'Every line on the shipper\'s slip is ticked. You know her well enough now.',
  'log.firstGone': 'There is nothing left to sign over: the first consignment never made it.',

  // The slip (SPEC 18.6): the shipper's instructions, lying on the desk under the roster; picked up, it is a loose
  // paper over the screen.
  'slip.head': 'Consignment note',
  'slip.from': 'From {giver}, to the master of the {ship}. You\'re new to her, so here is the way of it:',
  'slip.cargo': '{tons} t of {good} for {place}.',
  'slip.packet': 'One sealed packet for {place}.',
  'slip.terms': '{pay} marks when it is signed for there, by {deadline}.',
  'slip.contract': 'The pay and the day it is due are on the contract, in the clip on your desk with every job you hold.',
  'slip.contractLink': 'Contracts held',
  'slip.chart': '{place} on the chart',
  'slip.sign': 'Signed for the shipper, in a hurry.',
  'slip.done': 'That\'s all of it. Keep this for your accounts.',
  'slip.read': 'Pick up the note and read it',
  'slip.progress': '{done} of {all} done.',
  'slip.handed': 'Signed for.',

  // The steps, as the slip lists them, and the hint under the one to do next.
  'slip.step.helm': 'Walk up to the helm.',
  'slip.step.plot': 'Plot the course for {place} on the chart.',
  'slip.step.castOff': 'Cast off from the helm.',
  'slip.step.bill': 'Chalk up the watch bill.',
  'slip.step.fault': 'Deal with whatever breaks.',
  'slip.step.dock': 'Lapse the rest of the way and dock.',
  'slip.step.customs': 'Sign the customs declaration, and see them through.',
  'slip.step.handOver': 'Go ashore and hand the cargo over.',
  'slip.step.board': 'Read the job board while you are there.',
  'slip.step.hire': 'Sign on a hand at the hiring hall.',
  'slip.hint.helm': 'The bridge is at the top of the upper deck. Click the helm (ringed in pencil) and Take the helm.',
  'slip.hint.plot': 'At the helm, Plot a course opens the chart; or use the line under the address. Then Plot this course.',
  'slip.hint.castOff': 'Click the helm again: Cast off on the plotted course. The harbour takes its fee as you go.',
  'slip.hint.bill': 'The galley chalkboard comes up as she leaves. Fill it for me will do; then Go to lapse.',
  'slip.hint.fault': 'She is old and something will give. The alert says where: walk to it, click it, Repair. Then lapse again.',
  'slip.hint.dock': 'Lapse (L) runs the quiet hours. She docks by herself at the far end.',
  'slip.hint.customs': 'As she docks, customs hand over a declaration. Tick what is aboard and sign; what you leave off is what you smuggle. On a new master\'s first cargo they come aboard to look.',
  'slip.hint.handOver': 'Click the airlock on the lower deck and Go ashore. They sign for it at the dock office.',
  'slip.hint.board': 'Ashore, the Job board tab. Every slip pinned there is work that goes somewhere.',
  'slip.hint.hire': 'Ashore, the Hiring hall tab. Read the books, then Sign for a wage or a share. Wages fall due on the 1st.',

  // The postmaster's note (SPEC 18.6, 7.6): a second note with the first job, teaching the mail on the same trip,
  // in the postmaster's hand.
  'log.postTick': 'On the postmaster\'s note, ticked: {step}',
  'log.postDone': 'Every line on the postmaster\'s note is ticked. Any post office will give you more.',
  'postNote.head': 'From the post office',
  'postNote.what': 'Mail for {place}, if you want it.',
  'postNote.from': 'From {post}, to the master of the {ship}. You\'re going that way. There are sacks in the pigeonhole for {place}; take them or leave them, it\'s your hold. If you take them:',
  'postNote.terms': 'Paid by the sack when it gets there; late pays less, and lost pays nothing. Left behind, they wait for the next ship.',
  'postNote.sign': 'For the postmaster.',
  'postNote.done': 'That\'s the mail. Any post office will give you more.',
  'postNote.step.counter': 'Go ashore to the post office and read the pigeonholes.',
  'postNote.step.take': 'Take the sacks for {place} before you cast off.',
  'postNote.step.deliver': 'Dock at {place}: the sacks go ashore with the cargo.',
  'postNote.hint.counter': 'Click the airlock on the lower deck and Go ashore, then the Post office tab.',
  'postNote.hint.take': 'Each pigeonhole is tagged for where it goes. Take them on the row for {place}: sacks take little room in the hold.',
  'postNote.hint.deliver': 'Nothing to do but fly. They are handed over as she docks, a line on the delivery receipt you sign.',

  // The captain's desk.
  'menu.slip': 'Take out the shipper\'s slip',

  // The application form (SPEC 4.5): Part E, help.
  'form.partC': 'Part E. Help',
  'form.slip': 'The shipper\'s instructions with the first job',
  'form.slipOn': 'Keep them',
  'form.slipOn.note': 'A slip of steps for the first trip, ticked as you go, with pencil marks on what each needs.',
  'form.slipOff': 'Skip them',
  'form.slipOff.note': 'For a captain who has flown her before. The first job is still signed with the papers.',
};
