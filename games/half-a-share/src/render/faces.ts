// The party's faces (SPEC 12.7): Aldith, Bram, and Ivaine looking out at the hireling, each plainly the person their
// figure in the Deep is (her dark hair and red coat; his steel cap and green coat; her fair hair, its braid, and her
// blue-grey coat: the figures' own colours, taken from bodies.ts). Each is a painted head, tight in its square from
// hairline or cap to chin: written out below a pixel a character, its form in six steps of skin (the sockets, the
// planes of the nose, the lip's shadow, the hollow of a cheek, the jaw turning under), with a dark line only round its
// outside. Its brows, eyes, and mouth are written out the same way and set into it, so the face lives: it glances
// left and right, blinks, flinches when struck, sets itself for a fight, speaks its order, and bleeds by its worst
// wound. Nothing is a shape call, and nothing is scaled.
//
// A face is painted as under a soft, even light from the front. The light on it is the light library's
// (`lightSprite`), from `faceRelief`: how far each pixel stands toward the viewer, how wet or polished it is, and the
// pixels of each open eye that catch a light in the dark. What a face shows is a `Face`, worked out from the state by
// ui/strips.ts.

import type { Grade } from '../content/body.ts';
import { FIGHT_LOOK, STRIP_LOOK } from '../content/light.ts';
import type { Tone, Who } from '../content/party.ts';
import type { Seeing } from '../sim/light.ts';
import { type Marks, show } from './bearer.ts';
import { EDGE, LOOKS, SKIN } from './bodies.ts';
import { rollAt } from './noise.ts';

/** A face's size in art pixels: the canvas `drawFace` is given is exactly this. */
export const FACE_ART = { w: 32, h: 32 } as const;

/** What a face shows. */
export interface Face {
  /** The body's id: its own time for blinking and glancing. */
  id: number;
  who: Who;
  /** Gone up out of the Deep: nothing is drawn. */
  up: boolean;
  /** What they think of the hireling. */
  mood: Tone;
  /** How well they see now: the light on the face is the library's, by where they stand; this is for whoever wires it. */
  seeing: Seeing;
  /** Their wounds and bindings as the hireling last saw them, and the worst of them (0: none). */
  marks: Marks;
  pain: Grade | 0;
  /** In a fight, as the hireling sees it now: jaw set, brows down, eyes ahead, over the mood. */
  fight: boolean;
  /** How many times the hireling has seen them take a wound: when it goes up, the face flinches for a moment. */
  struck: number;
  down: boolean;
  cold: boolean;
  dead: boolean;
  /** Theirs is the order standing: looking straight out, speaking. */
  speaks: boolean;
}

type RGB = readonly number[];
const shade = (c: RGB, k: number): RGB => c.map((v) => Math.min(255, v * k));
const mix = (a: RGB, b: RGB, k: number): RGB => a.map((v, i) => v + (b[i]! - v) * k);

/** Rows of characters set in with their top left at `at` (x, y); `.` leaves what is there. */
interface Patch {
  at: readonly [number, number];
  rows: readonly string[];
}

/**
 * One of the three, written out: the head a pixel a character, 32 rows of 32, with no brows, eyes, or mouth; and
 * those, each a few rows set in for what the face shows.
 *
 * The characters. `.` nothing; `k` the dark line round the outside. Skin from `1` its highlight through `2` `3` `4`
 * `5` to `6` deep shade, `7` a crease or a nostril. Hair `h`, dark `H`, light `j`, grey `g`; a brow `b` `B`. An eye's
 * white `W`, in the lid's shade `w`, the white that catches a light `G`, its iris `i`, the lash line `p`; a bruised lid `e` `E`. Lips `L` upper and `l`
 * lower, the mouth's inside `m`, teeth `t` `T`. A scar or a burn `z` `Z`; a wart `V` `M`; stubble `u` `U`. A linen
 * band `f` `F`. The steel cap `c`, lit `v`, its shine `S`, shaded `s`, its rim's underside `C`. The coat `o`, shaded or
 * stitched `O`, its edge `q`; mail `a` `A`. Blood `r` `R`; a binding `n` `N`, stained `x`. A swell's steps: `1` to `9`
 * raise a pixel by half an art pixel each, `a` to `f` sink it by as much.
 */
interface Sitter {
  face: readonly string[];
  /** Three rows over both eyes. */
  brows: { at: readonly [number, number] } & Record<Tone | 'fight' | 'flinch', readonly string[]>;
  /**
   * Both eyes: the lash line, the rows of the eye, the lower lid. `balls` are the eye's own rows, looking each way,
   * set in a row under `at`; `lids` lie over them from `at` for each mood, shut (a blink, sleep), and screwed up (a
   * flinch).
   */
  eyes: { at: readonly [number, number]; balls: Record<'ahead' | 'left' | 'right', readonly string[]>; lids: Record<Tone | 'fight' | 'shut' | 'screwed', readonly string[]> };
  /** The eye on the side a hurt shows, swelling (a wound) and swollen shut (a grave one). */
  sore: { at: readonly [number, number]; puffed: readonly string[]; sealed: readonly string[] };
  /** Four rows. `speak` and `half` are the speaker's, turn about. */
  mouth: { at: readonly [number, number] } & Record<Tone | 'fight' | 'flinch' | 'speak' | 'half' | 'slack', readonly string[]>;
  /** Blood by the worst open wound: a graze's cut and trickle; a wound's more, down one side; a grave one's, all of it. */
  blood: readonly (readonly Patch[])[];
  /** The linen over it when a wound is bound, and its stain by the worst bound: each grade's more. */
  band: Patch;
  stain: readonly Patch[];
  /** The swells and hollows raised on the head for the light. */
  swells: Patch;
  /** Which way a blow knocks the head: 1 to the picture's right. */
  knock: 1 | -1;
}

const BLANK = (n: number) => '.'.repeat(n);

// Aldith Corrow, the blade who leads. Pushed: a long lean lantern face on a great jutting jaw wider than her skull;
// hollow cheeks under hard cheekbones; a thin wide mouth. A seam of a scar from the hairline over her left brow (the
// picture's right) through the brow and down the cheek; a nose broken once and set crooked. Bareheaded as in the
// Deep, her dark hair scraped back, a grey streak in it, a thin braid each side; the high quilted collar of the faded
// red coat at the picture's corners. A hurt shows on her right (the picture's left).
const ALDITH: Sitter = {
  face: [
    '...........kkkkkkkkkk...........',
    '.........kkHhgjjhhhhHkk.........',
    '........kHhhgjjjhhhhhhHk........',
    '.......kHhhhggjjhhhhhhhHk.......',
    '.......kHhhHHggHHHHHHhhHk.......',
    '.......kHhH44333333Z4HhHk.......',
    '......kHh4332211122Z334hHk......',
    '......kHh4332211122zZ34hHk......',
    '....kjhHh43222111222Z34hHhjk....',
    '....khHHH43332222233Z34HHHhk....',
    '....kHHHH45555422455Z54HHHHk....',
    '....kjh454666642146666454hjk....',
    '....khH354555542145555453Hhk....',
    '....kHH354455432134554453HHk....',
    '....kjh4642123321332Z2464hjk....',
    '....khH56432333112332Z465Hhk....',
    '....kHHkk545433321345Z5kkHHk....',
    '....kjhkk555433321345Z5kkhjk....',
    '....khHkk545433211245z5kkHhk....',
    '....kHHkk54443574753445kkHHk....',
    '....kjhkk54433455543445kkhjk....',
    '....kHHk5443332222333445kHHk....',
    '.....kkk5433333333333345kkk.....',
    '......k543344455554443345k......',
    '......k543332221122233345k......',
    '......k543322211112223345k......',
    '..kkkkk544332221122233445kkkkk..',
    '.kqoooOk5544333423334455kOoooqk.',
    'kqooOooOk65544444444556kOooOooqk',
    'koooOoooOkk6655555566kkOoooOoook',
    'kooOoooOooOkkkkkkkkkkOooOoooOook',
    'koOoooOoooOOOOOOOOOOOOoooOoooOok',
  ],
  brows: {
    at: [9, 8],
    plain: [BLANK(14), '.bbbb....bb.b.', BLANK(14)],
    well: ['..bbb....bb...', '.b..........b.', BLANK(14)],
    sour: ['.bb.........b.', '...bb.55.bb...', '.....b66b.....'],
    fight: [BLANK(14), '.bbbb.55.bb.b.', '..bbbb66bb.b..'],
    flinch: ['....bb..bb....', '..bb..55..b.b.', '.b..........b.'],
  },
  eyes: {
    at: [10, 10],
    balls: {
      ahead: ['WiiW....WiiW', 'Giiw....Giiw'],
      left: ['iiWW....iiWW', 'iiGw....iiGw'],
      right: ['WWii....WWii', 'Gwii....Gwii'],
    },
    lids: {
      plain: ['pppp....pppp', BLANK(12), BLANK(12), BLANK(12)],
      well: ['pppp....pppp', BLANK(12), BLANK(12), '3223....3223'],
      sour: [BLANK(12), 'pppp....pppp', BLANK(12), BLANK(12)],
      fight: [BLANK(12), 'pppp....pppp', BLANK(12), '5555....5555'],
      shut: [BLANK(12), '3443....3443', 'pppp....pppp', BLANK(12)],
      screwed: [BLANK(12), '5555....5555', 'pppp....pppp', '6666....6666'],
    },
  },
  sore: { at: [10, 10], puffed: ['eeee', 'pppp', '....', 'EeeE'], sealed: ['eeee', 'eEEe', 'pppp', 'EeeE'] },
  mouth: {
    at: [10, 20],
    plain: [BLANK(12), '.7LLLLLLLL7.', '..llllllll..', BLANK(12)],
    well: ['.........LL7', '.7LLLLLLLll.', '..lllllll...', BLANK(12)],
    sour: [BLANK(12), '..LLLLLLLL..', '.7llllllll7.', '6..........6'],
    fight: [BLANK(12), '7LLLLLLLLLL7', '.5LllllllL5.', BLANK(12)],
    flinch: ['.LLLLLLLLLL.', '.mttTttTttm.', '.mTttTttTtm.', '..llllllll..'],
    speak: ['..LLLLLLLL..', '..mttttttm..', '..mmmmmmmm..', '...llllll...'],
    half: [BLANK(12), '..LLLLLLLL..', '..mmmmmmmm..', '...llllll...'],
    slack: [BLANK(12), '...LLLLLL...', '....mmmm....', '....llll....'],
  },
  blood: [
    [{ at: [9, 6], rows: ['..Rr.', '..rR.', '.r...', '.R...', 'r....', 'r....', 'R....'] }],
    [
      { at: [9, 5], rows: ['..rr.', '.r..r', '.R...', '..R..', '.....', '.....', '.....', '.....', 'r....', 'R....', '.r...', 'r....', 'r....', 'R....', 'r....', 'R....'] },
      { at: [7, 21], rows: ['.r', '.R', 'r.'] },
    ],
    [
      { at: [11, 20], rows: ['....r', '....R', '.....', 'r....', 'R....', 'r....'] },
      { at: [18, 15], rows: ['r.', '.R', '.r'] },
      { at: [12, 8], rows: ['r.', 'Rr', '.R'] },
    ],
  ],
  band: { at: [7, 5], rows: ['.NnnnnnnnnnnnnnnN.', 'NnnnnnnnnnnnnnnnnN', 'NNnnnnNnnnnnnnnnNN'] },
  stain: [
    { at: [10, 5], rows: ['....', '.x..'] },
    { at: [10, 5], rows: ['.xx.', 'x...'] },
    { at: [10, 5], rows: ['...x', '..r.', '.xx.'] },
  ],
  swells: {
    at: [9, 8],
    rows: [
      '.333322223333.',
      '.444433334444.',
      '.bbbb1451bbbb.',
      '.cccc2562cccc.',
      '.cccc2672cccc.',
      '.bbbb2672bbbb.',
      '.232.2782.232.',
      '.232.2795.232.',
      '.bcb..3883bcb.',
      '.bcb..3893bcb.',
      '.bcb.25995bcb.',
      '.bb..13553.bb.',
      BLANK(14),
      '..1222222221..',
      '..1222222221..',
      BLANK(14),
      '..1234554321..',
      '..2345665432..',
      '..1234554321..',
      '...12344321...',
    ],
  },
  knock: 1,
};

// Bram Oake, the shield. Pushed: a slab of a face as wide as the picture; a shelf of brow under the cap's rim over
// small deep-set eyes; jug ears, his right one (the picture's left) bitten; a spade of a jaw, blue with stubble; a
// heavy lower lip. A nose flattened and twice broken; a wart on his left cheek. The steel cap of the Deep, low on the
// brow; mail and the green coat at the picture's corners. A hurt shows on his right (the picture's left); bound, the
// linen goes down that cheek from under the cap.
const BRAM: Sitter = {
  face: [
    '.........kkkkkkkkkkkkkk.........',
    '.......kkvvvvvcccccccsskk.......',
    '.....kkcvvSSSvvcccccccssskk.....',
    '....kcvvSSSSvvccccccccccsssk....',
    '...kccvvSSSvvvcccccccccccsssk...',
    '...kccvvvvvvvcccccccccccssssk...',
    '...kcccvvvvcccccccccccccssssk...',
    '..ksccvvvvvvcccccccccccccssssk..',
    '..kCCCcCCCCCcCCCCCcCCCCCcCCCCk..',
    '.kkk554444444444444444444455kkk.',
    'k334544333333322223333333445433k',
    '.k35543345666543345666543345532k',
    '.k45543345555543345555543345542k',
    'k256533345555432234555543335652k',
    'k356532234454432134454432235653k',
    'k345532122343221122343221235543k',
    'k4455322233421242122433VM235544k',
    '.kkk5432234537544573543M6345kkk.',
    '...k5443334uUUUUUUUUu4333445k...',
    '...k544333uuuuuuuuuuuu333445k...',
    '...k5443uuuuuuuuuuuuuuuu3445k...',
    '...k544uuuuuuuuuuuuuuuuuu445k...',
    '...k54uuuuuuuuuuuuuuuuuuuu45k...',
    '...k54uUuuuuuuuuuuuuuuuuUu45k...',
    '...k55UUuuuuuuuuuuuuuuuuUU55k...',
    '...k55UUUuuuuuuuuuuuuuuUUU55k...',
    'kkkk65UUUUuuuuuuuuuuuuUUUU56kkkk',
    'aAaAk6UUUUUuuuuuuuuuuUUUUU6kAaAa',
    'AaAaAk66UUUUUUUUUUUUUUUU66kAaAaA',
    'aAaAaAkk6666UUUUUUUU6666kkAaAaAa',
    'AaAaAaAakkkkkkkkkkkkkkkkaAaAaAaA',
    'ooOoooOoAaAaAaAaAaAaAaAaoOoooOoo',
  ],
  brows: {
    at: [6, 9],
    plain: ['.bbbbbbb....bbbbbbb.', '..bBBBBb....bBBBBb..', BLANK(20)],
    well: ['..bbbbbb....bbbbbb..', '.b222222....222222b.', BLANK(20)],
    sour: ['.bbbb..........bbbb.', '..BBbbbb5..5bbbbBB..', '......BBB66BBB......'],
    fight: [BLANK(20), '.bbbbbbbb66bbbbbbbb.', '.BBBBBBBB66BBBBBBBB.'],
    flinch: ['......bbb..bbb......', '...bbb...55...bbb...', '.bb..............bb.'],
  },
  eyes: {
    at: [10, 11],
    balls: {
      ahead: ['WiW......WiW', 'Giw......Giw'],
      left: ['iWW......iWW', 'iGw......iGw'],
      right: ['WWi......WWi', 'Gwi......Gwi'],
    },
    lids: {
      plain: ['ppp......ppp', BLANK(12), BLANK(12), BLANK(12)],
      well: ['ppp......ppp', BLANK(12), BLANK(12), '323......323'],
      sour: [BLANK(12), 'ppp......ppp', BLANK(12), BLANK(12)],
      fight: [BLANK(12), 'ppp......ppp', BLANK(12), BLANK(12)],
      shut: [BLANK(12), '444......444', 'ppp......ppp', BLANK(12)],
      screwed: [BLANK(12), '666......666', 'ppp......ppp', '666......666'],
    },
  },
  sore: { at: [10, 11], puffed: ['eee', 'ppp', '...', 'EeE'], sealed: ['eee', 'eEe', 'ppp', 'EeE'] },
  mouth: {
    at: [9, 20],
    plain: [BLANK(14), '.7LLLLLLLLLL7.', '..llllllllll..', '...llllllll...'],
    well: ['7L..........L7', '.LttttmmttttL.', '..llllllllll..', '....llllll....'],
    sour: [BLANK(14), '...LLLLLLLL...', '.7LllllllllL7.', '7.llllllllll.7'],
    fight: [BLANK(14), '7LLLLLLLLLLLL7', '.5llllllllll5.', BLANK(14)],
    flinch: ['.LLLLLLLLLLLL.', '.mttTttmTttTm.', '.mTttTttTttTm.', '..llllllllll..'],
    speak: ['..LLLLLLLLLL..', '..mtttmttttm..', '..mmmmmmmmmm..', '...llllllll...'],
    half: [BLANK(14), '..LLLLLLLLLL..', '..mmmmmmmmmm..', '...llllllll...'],
    slack: [BLANK(14), '....LLLLLL....', '.....mmmm.....', '....llllll....'],
  },
  blood: [
    [{ at: [6, 9], rows: ['.Rr', '.r.', 'r..', 'r..', 'R..'] }],
    [{ at: [5, 9], rows: ['.r...', '...r.', '..R..', '..r..', '.....', '.r...', '.R...', 'r....', 'r....', 'R....', 'r....', '.R...'] }],
    [
      { at: [13, 18], rows: ['r', 'R', 'r'] },
      { at: [8, 22], rows: ['r.', 'R.', '.r', '.R'] },
      { at: [22, 10], rows: ['r.', '.R', '.r'] },
    ],
  ],
  band: {
    at: [5, 9],
    rows: ['nnN', 'nnN', 'nnN', 'NnN', 'nnN', 'nnN', 'nnN', 'nNN', 'nnN', 'nnN', 'nnN', 'NnN', 'nnN', 'nnN', 'nnN', 'nNN', 'nnN', 'nnN'],
  },
  stain: [
    { at: [5, 12], rows: ['.x.'] },
    { at: [5, 11], rows: ['xx.', 'x..'] },
    { at: [5, 10], rows: ['.x.', '..x', '.rx', 'xx.'] },
  ],
  swells: {
    at: [4, 9],
    rows: [
      '..55555555555555555555..',
      '..66666666666666666666..',
      '.....ddddd2222ddddd.....',
      '.....ddddd2332ddddd.....',
      '.....ccccc3443ccccc.....',
      '.12221..23444432..12221.',
      '.23332..34555543..23332.',
      '.23332..34535543..25532.',
      '.12221..23455432..15521.',
      BLANK(24),
      BLANK(24),
      '.....11111111111111.....',
      '.....12222222222221.....',
      '......233444444332......',
      '.......2334444332.......',
      '....1122222222222211....',
      '....1122333333332211....',
      '.....11222222222211.....',
    ],
  },
  knock: 1,
};

// Ivaine Sarn, the wick. Pushed: a great bulging forehead narrowing to a point of a chin; huge hollow eyes with rings
// under them; a long thin beak of a nose hooking over a small pinched mouth. A shiny burn down her right cheek (the
// picture's left), where a flame answered once; a mole by the left corner of her mouth. Her fair hair parted under a
// linen band, its braid over her left shoulder as in the Deep; the blue-grey coat at the picture's corners. A hurt
// shows on her left (the picture's right).
const IVAINE: Sitter = {
  face: [
    '.........kkkkkkkkkkkkkk.........',
    '......kkkhhjjjhHHhjjjhhkkk......',
    '....kkHhhjjjjjhHHhjjjjjhhHkk....',
    '...kHhhhjjjjjhhHHhhjjjjjhhhHk...',
    '..kFffffffffffffffffffffffffFk..',
    '..kFFffffffFfffffffffFfffffFFk..',
    '..kHhh43322221111122223344hhHk..',
    '..kHhh43322211111111222334hhHk..',
    '..kHhj43222211111111222234jhHk..',
    '..kHhj43222221111112222234jhHk..',
    '..kHhh43322222222222222334hhHk..',
    '..kHhh44333322222222333344hhHk..',
    '..kHhh45666666422466666654hhHk..',
    '..kHhh45555555421455555554hhHk..',
    '..kHhh45555555421455555554hhHk..',
    '..kHhh45566665421455666654hhHk..',
    '...kHhh456666542145666654hhHk...',
    '...kHhh4zzZ33342143223345hhHk...',
    '...kHhh4zZzz3342143223345hhHk...',
    '....kHhhZzzZ334214323345hhHk....',
    '.....kHhhzZz43421433345jhHk.....',
    '......kHhhzZ4452154345khjHk.....',
    '.......kHh4z4473274345kHhjk.....',
    '........kkk5433443345kkjhHk.....',
    '..........k54333333M5kkhjHk.....',
    '...........k54433445k.kHhjk.....',
    '...........k54322345k.kjhHk.....',
    '.kkkkkkkk...k532235k..khjHk.....',
    'kqooooOoook.k543345k..kHhjkkkkkk',
    'koooOoooOoookk5445k...kjhHkooOoq',
    'kooOoooOoooOkkkkkkkkkkkhjHkoOooo',
    'koOoooOoooOoooOoooOoookHhjkOoooO',
  ],
  brows: {
    at: [7, 9],
    plain: [BLANK(18), '.bbbbbb....bbbbbb.', BLANK(18)],
    well: ['..bbbb......bbbb..', '.b....b....b....b.', BLANK(18)],
    sour: ['............bbbb..', '...........b....b.', '.bbbbbb...........'],
    fight: [BLANK(18), '.bbbb........bbbb.', '.....bb5..5bb.....'],
    flinch: ['.....bb....bb.....', '...bb........bb...', '.bb............bb.'],
  },
  eyes: {
    at: [8, 12],
    balls: {
      ahead: ['wWiiWw....wWiiWw', 'WGiiWW....WGiiWW', '5wWWw5....5wWWw5'],
      left: ['wiiWWw....wiiWWw', 'GiiWWW....GiiWWW', '5wWWw5....5wWWw5'],
      right: ['wWWiiw....wWWiiw', 'WGWiiW....WGWiiW', '5wWWw5....5wWWw5'],
    },
    lids: {
      plain: ['pppppp....pppppp', BLANK(16), BLANK(16), BLANK(16), BLANK(16)],
      well: ['pppppp....pppppp', BLANK(16), BLANK(16), '344443....344443', BLANK(16)],
      sour: ['444444....444444', 'pppppp....pppppp', BLANK(16), BLANK(16), BLANK(16)],
      fight: ['555555....555555', 'pppppp....pppppp', BLANK(16), '566665....566665', BLANK(16)],
      shut: ['555555....555555', '444444....444444', '444444....444444', 'pppppp....pppppp', BLANK(16)],
      screwed: [BLANK(16), '555555....555555', 'pppppp....pppppp', '666666....666666', BLANK(16)],
    },
  },
  sore: { at: [18, 12], puffed: ['eeeeee', 'pppppp', '......', 'EeeeeE', '.EEEE.'], sealed: ['eeeeee', 'eEEEEe', 'eeeeee', 'pppppp', 'EeeeeE'] },
  mouth: {
    at: [12, 23],
    plain: [BLANK(8), '..LLLL..', '...ll...', BLANK(8)],
    well: [BLANK(8), '.7....7.', '..LLLL..', '...ll...'],
    sour: [BLANK(8), '...LL...', '..7ll7..', BLANK(8)],
    fight: [BLANK(8), '.7LLLL7.', '..5ll5..', BLANK(8)],
    flinch: ['..LLLL..', '.mttttm.', '.mTttTm.', '..llll..'],
    speak: ['..LLLL..', '..mttm..', '..mmmm..', '...ll...'],
    half: [BLANK(8), '..LLLL..', '..mmmm..', '...ll...'],
    slack: [BLANK(8), '...LL...', '...mm...', '...ll...'],
  },
  blood: [
    [{ at: [21, 6], rows: ['..Rr.', '...rR', '....r', '....R', '....r', '....r', '....R'] }],
    [{ at: [21, 6], rows: ['.rr..', '..r..', '...R.', '.....', '.....', '.....', '.....', '....r', '....R', '....r', '...r.', '...R.', '...r.', '..r..'] }],
    [
      { at: [17, 23], rows: ['r', 'R', 'r'] },
      { at: [15, 27], rows: ['r', 'R'] },
      { at: [18, 7], rows: ['r.', '.R', '.r'] },
    ],
  ],
  band: { at: [3, 6], rows: ['NnnnnnnnnnnnnnnnnnnnnnnnnN', 'NnnnnnnnnNnnnnnnnnnnnnnnnN', 'NNnnnnnnnnnnnnnnnnnNnnnnNN'] },
  stain: [
    { at: [20, 6], rows: ['....', '..x.'] },
    { at: [20, 6], rows: ['.xx.', '...x'] },
    { at: [20, 6], rows: ['x...', '.r..', '.xx.'] },
  ],
  swells: {
    at: [6, 6],
    rows: [
      '...11222222222211...',
      '..1122333333332211..',
      '..1223334444333221..',
      '..1223334444333221..',
      '..1122333333332211..',
      '...11222233222211...',
      '..cddddc1341cddddc..',
      '..cddddc1451cddddc..',
      '..cddddc1561cddddc..',
      '..bccccb1671bccccb..',
      '...bbbb.2672.bbbb...',
      '........2782........',
      '........2782........',
      '........2892........',
      '........2892........',
      '........3993........',
      '........2772........',
      BLANK(20),
      '........1221........',
      '........1221........',
      '........2332........',
      '........2332........',
      '........1221........',
    ],
  },
  knock: -1,
};

const SITTERS: Record<Who, Sitter> = { aldith: ALDITH, bram: BRAM, ivaine: IVAINE };

/** The figure's own colour at a point of its head (bodies.ts: tiles, x ahead). */
const headOf = (who: Who, x: number, y = 0): RGB => LOOKS[who].head(x, y)!;

/** Skin in its seven steps, from the figures' own (bodies.ts `SKIN`): lighter toward yellow, darker toward a warm red-brown. */
const TONES: readonly RGB[] = [
  [1.13, 0],
  [1.05, 0],
  [0.97, 0.03],
  [0.86, 0.08],
  [0.74, 0.14],
  [0.6, 0.2],
  [0.42, 0.28],
].map(([k, warm]) => mix(shade(SKIN, k!), [104, 44, 48], warm!));

/** Each character's colour, for each of them: the figures' own colours (bodies.ts) and their shades. */
const INKS: Record<Who, Record<string, RGB>> = (() => {
  const all = (who: Who, own: Record<string, RGB>): Record<string, RGB> => ({
    k: EDGE,
    ...Object.fromEntries(TONES.map((c, i) => [String(i + 1), c])),
    W: [236, 230, 214],
    G: [236, 230, 214],
    w: [186, 178, 166],
    p: [40, 28, 30],
    e: [156, 100, 108],
    E: [112, 68, 86],
    L: mix(SKIN, [118, 50, 52], 0.72),
    l: mix(SKIN, [172, 84, 80], 0.6),
    m: [66, 24, 28],
    t: [232, 224, 204],
    T: [186, 176, 158],
    z: mix(SKIN, [240, 196, 186], 0.65),
    Z: mix(SKIN, [172, 92, 84], 0.65),
    V: [150, 98, 72],
    M: [92, 54, 40],
    u: mix(TONES[3]!, [92, 92, 104], 0.3),
    U: mix(TONES[4]!, [84, 84, 98], 0.42),
    o: LOOKS[who].coat,
    O: shade(LOOKS[who].coat, 0.75),
    q: shade(LOOKS[who].coat, 1.2),
    a: [128, 130, 136],
    A: [78, 80, 88],
    f: [214, 206, 184],
    F: [170, 162, 142],
    r: FIGHT_LOOK.wound,
    R: shade(FIGHT_LOOK.wound, 0.66),
    n: FIGHT_LOOK.bound,
    N: shade(FIGHT_LOOK.bound, 0.8),
    x: mix(FIGHT_LOOK.bound, FIGHT_LOOK.wound, 0.6),
    ...own,
  });
  const hair = (who: Who, dark: number) => {
    const h = headOf(who, 0.04);
    return { h, H: headOf(who, dark), j: shade(h, 1.2) };
  };
  const cap = headOf('bram', -0.03);
  const shine = headOf('bram', 0.04);
  return {
    aldith: all('aldith', { ...hair('aldith', -0.07), g: [152, 146, 138], b: [44, 30, 24], i: [70, 86, 98] }),
    bram: all('bram', { c: cap, v: mix(cap, shine, 0.5), S: shine, s: shade(cap, 0.82), C: headOf('bram', -0.11), b: [78, 56, 42], B: [52, 38, 32], i: [84, 56, 38] }),
    ivaine: all('ivaine', { ...hair('ivaine', -0.06), b: [146, 116, 72], i: [104, 132, 116] }),
  };
})();

/** A face as its pixels stand: what shows at each (`top`), and the head under anything set in or on it (`made`). */
interface Written {
  top: string[][];
  made: string[][];
  /** Rows it sits lower by. */
  sunk: number;
}

/** What moves on a face from frame to frame: a blink, a glance (-1 to the picture's left, 1 to its right), a flinch, the speaker's mouth open. */
interface Moment {
  blink: boolean;
  glance: -1 | 0 | 1;
  flinch: boolean;
  saying: boolean;
}

/** The face at rest: what `faceRelief` is the shape of. */
const REST: Moment = { blink: false, glance: 0, flinch: false, saying: true };

const worst = (marks: Marks, of: 'open' | 'bound'): Grade | 0 => Math.max(0, ...Object.values(marks).map((m) => m[of])) as Grade | 0;

/**
 * A face written out for what it shows: sunk lower when down. The eyes, looking where they look, under the lids of
 * the mood; the brows and the mouth of the mood. A fight is over the mood (brows down, eyes narrowed, the jaw set);
 * speaking is over both at the mouth; a flinch is over all three (eyes screwed up, teeth bared). Out cold or dead:
 * brows at rest, eyes shut, the mouth slack. By the worst wound as last seen: an eye swelling at a wound, swollen
 * shut at a grave one; blood by the worst still open; the linen over it, stained by the worst bound.
 */
function write(f: Face, now: Moment): Written {
  const who = SITTERS[f.who];
  const sunk = f.down || f.dead ? STRIP_LOOK.sunk : 0;
  const blank = BLANK(FACE_ART.w);
  const made = who.face.map((_, y) => [...(y < sunk ? blank : who.face[y - sunk]!)]);
  const top = made.map((r) => [...r]);
  const set = (rows: readonly string[], [x, y]: readonly [number, number]) => {
    rows.forEach((row, j) => {
      const at = y + j + sunk;
      if (at >= FACE_ART.h) return;
      for (let k = 0; k < row.length; k++) if (row[k] !== '.' && made[at]![x + k] !== '.' && made[at]![x + k] !== 'k') top[at]![x + k] = row[k]!;
    });
  };
  const out = f.cold || f.dead;
  const flinch = now.flinch && !out;
  const look = flinch ? 'flinch' : f.fight && !out ? 'fight' : f.mood;

  const [ex, ey] = who.eyes.at;
  set(who.eyes.balls[now.glance < 0 ? 'left' : now.glance > 0 ? 'right' : 'ahead'], [ex, ey + 1]);
  set(who.eyes.lids[out || now.blink ? 'shut' : look === 'flinch' ? 'screwed' : look], who.eyes.at);
  if (f.pain >= 2) set(f.pain === 3 ? who.sore.sealed : who.sore.puffed, who.sore.at);
  set(who.brows[out ? 'plain' : look], who.brows.at);
  set(who.mouth[out ? 'slack' : flinch ? 'flinch' : f.speaks ? (now.saying ? 'speak' : 'half') : look], who.mouth.at);

  for (let g = 0; g < worst(f.marks, 'open'); g++) for (const p of who.blood[g]!) set(p.rows, p.at);
  const bound = worst(f.marks, 'bound');
  if (bound) set(who.band.rows, who.band.at);
  for (let g = 0; g < bound; g++) set(who.stain[g]!.rows, who.stain[g]!.at);
  return { top, made, sunk };
}

/** When each face last flinched: the count of wounds seen it had then (`Face.struck`), and the frame time it went up. */
const flinches: Record<number, { struck: number; at: number }> = {};

/** True for `STRIP_LOOK.flinch` ms from the first frame a face is drawn with `struck` gone up; a count gone down is a new run. */
function flinching(f: Face, t: number): boolean {
  const was = flinches[f.id];
  if (!was || f.struck < was.struck) flinches[f.id] = { struck: f.struck, at: Number.NEGATIVE_INFINITY };
  else if (f.struck > was.struck) flinches[f.id] = { struck: f.struck, at: t };
  return t - flinches[f.id]!.at < STRIP_LOOK.flinch;
}

/**
 * A face's pixels as under a soft, even light from the front: RGBA, `FACE_ART` in size, row by row from the top left.
 * Every pixel of the head and what they wear is opaque, every other clear; all clear for someone gone up. `t` is the
 * page's frame time (ms): each blinks and glances aside in their own time, the speaker's mouth works, and a face
 * whose `struck` has gone up since it was last drawn flinches for a moment, the head knocked a pixel aside. `calm`
 * stills all of it (the speaker's mouth open): the same picture every frame. With a grave wound, pale; dead, grey and
 * still.
 */
export function facePixels(f: Face, t: number, calm: boolean): Uint8ClampedArray {
  const { w, h } = FACE_ART;
  const rgba = new Uint8ClampedArray(w * h * 4);
  if (f.up) return rgba;
  const flinch = flinching(f, t) && !calm && !f.cold && !f.dead;
  const own = (k: number) => rollAt(f.id, 0, k);
  const every = STRIP_LOOK.blink.every * (0.7 + 0.6 * own(60));
  const blink = !calm && (t + every * own(61)) % every < STRIP_LOOK.blink.lasts;
  // A glance aside now and then, each in their own time; never when speaking, in a fight, or calm.
  const each = STRIP_LOOK.glance.every * (0.7 + 0.6 * own(62));
  const turn = Math.floor((t + each * own(63)) / each);
  const aside = rollAt(f.id, turn, 64);
  const glancing = !calm && !f.speaks && !f.fight && (t + each * own(63)) % each < STRIP_LOOK.glance.lasts;
  const glance = !glancing || aside >= 0.6 ? 0 : aside < 0.3 ? -1 : 1;
  const saying = calm || Math.floor(t / STRIP_LOOK.speak + f.id) % 2 === 0;
  const { top } = write(f, { blink, glance, flinch, saying });
  const inks = INKS[f.who];
  const knock = flinch ? SITTERS[f.who].knock : 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = top[y]![x - knock] ?? '.';
      if (ch === '.') continue;
      let c = inks[ch]!;
      if (f.dead) {
        const grey = c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
        c = c.map((v) => (v + (grey - v) * STRIP_LOOK.dead.grey) * STRIP_LOOK.dead.dark);
      } else if (f.pain === 3 && ch >= '1' && ch <= '6') c = mix(c, STRIP_LOOK.ashen, STRIP_LOOK.wan);
      rgba.set([c[0]!, c[1]!, c[2]!, 255], (y * w + x) * 4);
    }
  }
  return rgba;
}

/**
 * Draw one face into a canvas exactly `FACE_ART` in size, in place of whatever was there (`facePixels`); nothing for
 * someone gone up.
 */
export function drawFace(g: CanvasRenderingContext2D, f: Face, t: number, calm: boolean): void {
  show(g, { ...FACE_ART, rgba: facePixels(f, t, calm) });
}

/** What a pixel is part of, for its shape: the head (skin, hair, cap, band), what they wear, the dark line. */
function partOf(c: string): 'head' | 'worn' | 'line' {
  return c === 'k' ? 'line' : 'oOqaA'.includes(c) ? 'worn' : 'head';
}

/** How far each pixel of `part` is, in pixels, from the nearest pixel that isn't (1 at its edge): by chamfer, 3 a step and 4 a diagonal. */
function depths(made: readonly string[][], part: string): Float32Array {
  const { w, h } = FACE_ART;
  const d = new Float32Array(w * h);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]!);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = made[y]![x] !== '.' && partOf(made[y]![x]!) === part ? 1e6 : 0;
  for (const way of [1, -1]) {
    for (let k = 0; k < w * h; k++) {
      const i = way === 1 ? k : w * h - 1 - k;
      const [x, y] = [i % w, Math.floor(i / w)];
      d[i] = Math.min(d[i]!, at(x - way, y) + 3, at(x, y - way) + 3, at(x - way, y - way) + 4, at(x + way, y - way) + 4);
    }
  }
  return d.map((v) => v / 3);
}

/** How far up a round edge a pixel `d` in from it has come, 0 to 1 at `full` pixels in: steep at the edge, level at the top. */
const rise = (d: number, full: number) => Math.sqrt(1 - (1 - Math.min(1, (d - 0.5) / full)) ** 2);

/** A step of a swell: `1` to `9` up by half an art pixel each, `a` to `f` down by as much. */
const stepOf = (c: string) => (c === '.' ? 0 : c >= 'a' ? -0.5 * (c.charCodeAt(0) - 96) : 0.5 * Number(c));

/** How wet or polished each character is, 0 to 1 (anything else is dry): eyes, steel, mail, a burn's shine, blood, lips, skin a little. */
const GLOSS: Record<string, number> = { W: 0.9, G: 0.9, w: 0.9, i: 0.9, c: 0.8, v: 0.8, S: 0.85, s: 0.7, C: 0.6, a: 0.5, A: 0.3, z: 0.5, Z: 0.4, r: 0.35, R: 0.35, L: 0.25, l: 0.3, t: 0.3, T: 0.3, m: 0.3, u: 0.08, U: 0.08, '1': 0.18, '2': 0.15, '3': 0.15, '4': 0.15, '5': 0.15, '6': 0.15, '7': 0.15 };

/**
 * A face's shape for the light (the light library's `lightSprite`), each `FACE_ART` in size, row by row from the top
 * left, pixel for pixel with `drawFace`. `height`: how far each pixel stands toward the viewer, in art pixels; 0 where
 * there is no face. The head is one round form that follows its own outline (so a light's edge follows the head, not
 * a line down its middle): steep at its edge, level across its middle, the hair and the cap standing proud of the
 * skin; on it, each sitter's own swells and hollows, written out a step a pixel (the brow's shelf, the sockets sunk
 * under it, the nose standing well off the face, cheekbones and hollow cheeks, lips, the chin), then eased once so
 * they turn the light over a pixel or two; what they wear is a lower round of its own, the dark line lowest. `gloss`,
 * 0 dry to 1: the eyes wet, steel and mail bright, a burn's shine, a little on skin, none on cloth, hair, or linen.
 * `glint`: 1 on one white pixel of each open eye, the only pixels to show in the dark; none when the eyes are shut (out
 * cold, a grave hurt's swollen eye) or dead. It is the face at rest, looking ahead: a blink, a glance, and a flinch
 * aren't in it.
 */
export function faceRelief(f: Face): { height: Float32Array; gloss: Float32Array; glint: Uint8Array } {
  const { w, h } = FACE_ART;
  const out = { height: new Float32Array(w * h), gloss: new Float32Array(w * h), glint: new Uint8Array(w * h) };
  if (f.up) return out;
  const who = SITTERS[f.who];
  const { top, made, sunk } = write(f, REST);
  const deep = { head: depths(made, 'head'), worn: depths(made, 'worn') };
  const head = new Float32Array(w * h);
  const [sx, sy] = who.swells.at;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const m = made[y]![x]!;
      if (m === '.' || partOf(m) !== 'head') continue;
      // Hair and a linen band lie over the skin, a steel cap stands off it, its rim proud of the brow.
      const over = 'hHjg'.includes(m) ? 0.9 + (m === 'j' ? 0.2 : m === 'H' ? -0.2 : 0) : 'cvSs'.includes(m) ? 1.8 : m === 'C' ? 2.6 : m === 'f' || m === 'F' ? 1.3 : 0;
      head[y * w + x] = 1.5 + over + 6.5 * rise(deep.head[y * w + x]!, 8) + stepOf(who.swells.rows[y - sunk - sy]?.[x - sx] ?? '.');
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const m = made[y]![x]!;
      if (m === '.') continue;
      const i = y * w + x;
      const c = top[y]![x]!;
      const part = partOf(m);
      let z = 0.8;
      if (part === 'worn') z = 1 + 2.5 * rise(deep.worn[i]!, 3) + (m === 'q' || m === 'a' ? 0.3 : m === 'O' || m === 'A' ? -0.3 : 0);
      else if (part === 'head') {
        // Eased: each pixel with its neighbours on the head, itself counting four times, its sides twice.
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const [nx, ny] = [x + dx, y + dy];
            if (nx < 0 || ny < 0 || nx >= w || ny >= h || head[ny * w + nx] === 0) continue;
            const k = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
            sum += head[ny * w + nx]! * k;
            n += k;
          }
        }
        z = sum / n + (c === 'n' || c === 'N' || c === 'x' ? 0.6 : c === 'e' || c === 'E' ? 0.7 : 0);
      }
      out.height[i] = Math.max(0.5, z);
      out.gloss[i] = GLOSS[c] ?? 0;
      out.glint[i] = c === 'G' && !f.dead ? 1 : 0;
    }
  }
  return out;
}
