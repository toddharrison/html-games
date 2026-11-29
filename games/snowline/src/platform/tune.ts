// Knobs only an ear can settle (docs/spec/12-sound.md), kept apart so `npm run listen -- --solo` can render
// a sound more than one way for the user to choose between.

export const TUNE = {
  /** Play the recordings in assets/sound/ (off: everything synthesized, to compare). */
  real: true,
  /** Rest a held sound while it can't be heard: its source stopped until it's wanted (off: every loop runs always, to compare). */
  rest: true,
  /** Synthesized streams: how much is separate bubbles (the rest a soft, moving hush). 0–1. */
  streamBubbles: 0.3,
  /** For `npm run listen -- --solo`: the search aircraft overhead, 0–1 (in play, the flights set it). */
  plane: 0,
  /** Synthesized rain: how much is separate drops (the rest a matted wash). 0–1. Heavy rain adds more. */
  rainDrops: 0.4,
  /** Recorded rain: how loud the bright hiss over heavy rain in the open is (the downpour recording has no top). */
  rainTop: 0.8,
  /** Drips off the trees: how loud one is. */
  drips: 0.18,
};
