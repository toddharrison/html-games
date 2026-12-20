// The creatures' lines (SPEC 8.5, 10.5): the hirelings' names for them, as the log names a body; the hireling's first
// sight of each (`sighted`: `.still` while it sleeps on its roost or in its tube), a tapper heard and not seen
// (`tapping`, no direction, one of three), a moth settling on a flame (`feeding`: the hireling's, one set down, or
// someone else's; {flame} the item as the hands readout words it), and a tapper frightened home (`fled`). Keys start
// `creatures.`. No line begins with a slot a creature's name could fill. The Companion's voice: plain, dry, no gore.

export const CREATURES_TEXT: Record<string, string> = {
  'creatures.name.tapper': 'a tapper',
  'creatures.name.moth': 'a snuff-moth',

  'creatures.sighted.tapper': 'Feelers first, then the rest of it, pale and flat at the edge of the light: a tapper.',
  'creatures.sighted.tapper.still': 'Flat to the rock at the end of the tube, pale, and quite still: a tapper.',
  'creatures.sighted.moth': 'Grey wings, coming out of the dark for the flame: a snuff-moth.',
  'creatures.sighted.moth.still': 'Up on the roof by the glow-worms, wings folded, something grey: a snuff-moth.',

  'creatures.tapping.0': 'Tapping, out in the dark. It stops when you listen for it.',
  'creatures.tapping.1': 'Something taps on the rock, patiently, somewhere you cannot see.',
  'creatures.tapping.2': 'A light, quick tapping, like someone feeling their way. Nearer than you would like.',

  'creatures.feeding.you': 'Wings beat at your {flame}. It shrinks under them: {name} is feeding.',
  'creatures.feeding.set': 'The {flame} on the floor has a visitor: {name}, and it shrinks under it.',
  'creatures.feeding.them': 'Wings beat at a {flame}, and it shrinks under them: {name} is feeding.',

  'creatures.fled': 'Off into the dark goes {name}, quick and low, back the way it came.',
};
