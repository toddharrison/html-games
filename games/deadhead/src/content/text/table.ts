// The words of the yard's drawing table (SPEC 8.12, 18.6): her plan on the sheet, the pencils, and the yard's
// estimate. The estimate's lines (`refit.line.*`), the red pencil (`check.*`), and why the yard won't take a
// refit in hand (`why.*`) are in ship.ts.

export const TABLE_TEXT: Record<string, string> = {
  // On the yard's work sheet.
  'table.offer': 'Her drawings are out on the table in the loft. Pencil on them what you want changed and the yard prices it.',
  'table.open': 'Go up to the drawing table',

  // The table and its pencils.
  'table.title': 'The drawing table',
  'table.sub': '{ship}, as she lies at {place}',
  'table.tool.walls': 'Bulkheads',
  'table.tool.fittings': 'Fittings',
  'table.tool.rooms': 'Rooms',
  'table.help.walls': 'Draw along the deck. Her skin, her ladders, and her hatches stay as her class drew them.',
  'table.help.fittings': 'Drag a fitting to shift it. The yard moves her systems; it does not take them out.',
  'table.help.rooms': 'Drag a box to draw a room. Click a room to change it.',
  'table.wall.wall': 'Put up',
  'table.wall.floor': 'Cut out',
  'table.wall.door': 'Hang a door',
  'table.turn': 'Turn',
  'table.out': 'Take out',
  'table.new': 'The yard fits new',
  'table.price': '{price}, {hours} h',
  'table.kinds': 'Drawn as',
  'table.strike': 'Strike out',
  'table.undo': 'Undo',
  'table.redo': 'Redo',
  'table.clear': 'Rub it all out',
  'table.away': 'Put the pencil down',

  // The yard's estimate.
  'table.est.title': 'Estimate',
  'table.est.none': 'Nothing pencilled yet. The survey is {survey} the moment something is.',
  'table.est.marks': 'Marks',
  'table.est.hours': 'Hours',
  'table.est.total': 'In all',
  'table.est.out': '{hours|n:hour:hours} in the yard. She comes out {when}.',
  'table.est.cash': 'Cash in hand: {cash}.',
  'table.n.title': 'Her numbers',
  'table.n.is': 'As she is',
  'table.n.drawn': 'As drawn',
  'table.n.hold': 'Hold, t',
  'table.n.berths': 'Berths',
  'table.n.stores': 'Stores, rations',
  'table.n.tank': 'Tank',
  'table.red': 'In red pencil',
  'table.sign': 'Sign for it',

  // The plan checks as the yard writes them in red (the builder's own lines are `check.*` in ship.ts).
  'table.red.fixtureOnWall': 'Not on open deck: {fixture|low}.',
  'table.red.overlap': 'Two things in one place: {a|low} and {b|low}.',
  'table.red.useBlocked': 'Nowhere to stand at it: {fixture|low}.',
  'table.red.useUnreached': 'No way to walk to it: {fixture|low}.',
  'table.red.unreachable': 'Deck nobody can walk to.',

  // The pencil's own refusal (sim/drawing.ts); the yard's are in ship.ts.
  'check.refit.most': 'The sheet won\'t take another mark. Sign for this much, or rub something out.',
};
