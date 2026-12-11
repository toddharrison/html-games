// The name generator's tables (SPEC 3.4): people, as an initial and a surname built from two syllables,
// mid-century and of no real country. sim/names.ts rolls them and rejects anything content/deny.ts names.

/** Initials a name may carry. */
export const INITIALS: readonly string[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'W'];

/** A surname's first syllable. */
export const SURNAME_HEADS: readonly string[] = [
  'Ash', 'Bram', 'Cal', 'Dorn', 'Fen', 'Gar', 'Hal', 'Ket', 'Lund', 'Mar', 'Nor', 'Pell', 'Quil', 'Rav', 'Sel', 'Thorn',
  'Ver', 'Wick', 'Yar', 'Brack', 'Corr', 'Dun', 'Ell', 'Fal', 'Hask', 'Loft', 'Merr', 'Ost', 'Pask', 'Tull', 'Ambry',
  'Bless', 'Crom', 'Drey', 'Esk', 'Gall', 'Holm', 'Ivers', 'Kell', 'Lark', 'Mund', 'Orr', 'Prid', 'Rook', 'Stan', 'Tav',
];

/** A surname's last syllable. */
export const SURNAME_TAILS: readonly string[] = [
  'by', 'wick', 'holt', 'mere', 'ton', 'ley', 'well', 'field', 'son', 'worth', 'ridge', 'stead', 'combe', 'den', 'ham',
  'ner', 'ard', 'ing', 'ow', 'ell', 'more', 'gate', 'brook', 'stone', 'hurst', 'lowe', 'ett', 'ock', 'and', 'ery',
];
