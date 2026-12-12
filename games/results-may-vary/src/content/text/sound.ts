// Sound's lines: the captions of what is heard (SPEC 19.6), in the scientist's words, a few each, naming nothing
// unknown (a hum is its hum, never what its core does), and the Sound switch on the strip. Keys start `sound.`.

export const SOUND_TEXT: Record<string, string> = {
  // A core's hum, by its kind (content/looks.ts `HUMS`).
  'sound.hum.low': 'a low hum',
  'sound.hum.high': 'a high hum',
  'sound.hum.pulses': 'a hum in pulses',
  'sound.hum.rising': 'a rising hum',
  'sound.hum.falling': 'a falling hum',
  'sound.hum.whine': 'a whine',
  'sound.hum.purr': 'a purr',
  'sound.hum.drone': 'a drone',
  'sound.hum.flutter': 'a fluttering hum',
  'sound.hum.tick': 'a ticking hum',
  /** A hum no page names (not met in this build). */
  'sound.hum.unknown': 'a hum',
  // A device used, by the dose: its hum swelling, then the discharge.
  'sound.fire.1': '{hum}, swelling a little',
  'sound.fire.2': '{hum}, swelling',
  'sound.fire.3': '{hum}, swelling hard',
  'sound.bang': 'a bang',
  'sound.relays': 'relays clicking',
  'sound.breakout': 'masonry giving way',
  'sound.blow': 'a heavy thud',
  // A caption at the screen's edge, toward a sound out of view.
  'sound.edge.left': '‹ {what}',
  'sound.edge.right': '{what} ›',
  'sound.edge.up': '˄ {what}',
  'sound.edge.down': '˅ {what}',
  // The switch plate on the strip.
  'sound.switch': 'Sound',
  'sound.switch.on': 'on',
  'sound.switch.off': 'off',
};
