// No two real shots or hits are alike, and a stream of them must not stack into mush: the small pure
// pieces that vary a sound from play to play and keep its repeats apart.

/**
 * A pitch factor for one play of a sound, from a roll in 0 to 1: up to `semitones` either way, even in
 * semitones, so up and down are equally likely to the ear.
 */
export const pitchSpread = (roll: number, semitones: number): number => 2 ** (((roll * 2 - 1) * semitones) / 12);

/** A level factor for one play, from a roll in 0 to 1: up to `fraction` either way (0.18 is about ±1.5 dB). */
export const levelSpread = (roll: number, fraction: number): number => 1 + (roll * 2 - 1) * fraction;

/**
 * Keeps two starts of the same sound at least its gap apart (seconds), so a rapid-fire gun or a chain of
 * blasts doesn't pile up. `allow` says whether one may start now, and counts it if so.
 */
export class Spacing<Id extends string> {
  private readonly gaps: Record<Id, number>;
  private readonly last = new Map<Id, number>();

  constructor(gaps: Record<Id, number>) {
    this.gaps = gaps;
  }

  allow(id: Id, now: number): boolean {
    const prev = this.last.get(id);
    if (prev !== undefined && now - prev < this.gaps[id]) return false;
    this.last.set(id, now);
    return true;
  }
}
