// The draw's lines (SPEC 9.7): the wicks' own words for their work, and the log's lines for a cast. Keys start
// `draw.`. {name} is the caster (only one of the party casts, so a line may begin with it); {target} a spill's mark,
// named as the log names a body; {spell} a `draw.spell.*` line. Whose flame was drawn on: `.yours` the hireling's (in
// hand or on the hook), `.set` one set down. What became of it beyond shrinking (out) is the flame's own `out` line.

export const DRAW_TEXT: Record<string, string> = {
  'draw.spell.spill': 'a spill',
  'draw.spell.pale': 'a pale',

  'draw.drawing.yours': '{name} draws on your light. It leans to her staff and shrinks.',
  'draw.drawing.set': '{name} draws on the flame set down. It leans to her staff and shrinks.',
  'draw.cast.spill': '{name} throws {spell} at {target}: a streak of cold light.',
  'draw.cast.pale': '{name} sets {spell} about her: a thin ring of pale light on the floor.',
  'draw.nothing': '{name} reaches for a light that is not on her. Nothing comes.',
};
