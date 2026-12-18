// The party's faces (SPEC 12.7): Aldith, Bram, and Ivaine looking out at the hireling, each plainly the person their
// figure in the Deep is (her dark hair and red coat; his steel cap and green coat; her fair hair, its braid, and her
// blue-grey coat: the figures' own colours, taken from bodies.ts). Each is a painted head, tight in its square from
// hairline or cap to chin: written out below a pixel a character, its form in six steps of skin (the sockets, the
// planes of the nose, the lip's shadow, the hollow of a cheek, the jaw turning under), with a dark line only round its
// outside. Each is drawn near to life, not a caricature: a head in a person's proportions (the skull its widest
// part, the jaw narrower than the face at the eyes, an eye about a fifth of the face across and an eye's width or a
// little more from the other), the three told apart by build (lean, heavy, fine-boned), age and weather, hair and
// headgear, and their marks. Its brows, eyes, and mouth are written out the same way and set into it, so the face
// lives: it glances left and right, blinks, flinches when struck, sets itself for a fight, speaks its order, and
// bleeds by its worst wound. Mood is in the brows, the lids, and the line of the mouth, as a face shows it. Nothing is
// a shape call, and nothing is scaled.
//
// A face is painted as under a soft, even light from the front. The light on it is the light library's
// (`lightSprite`), from `faceRelief`: how far each pixel stands toward the viewer, how wet or polished it is, and the
// pixels of each open eye that catch a light in the dark, and what is steel (it takes a light's brightness and little
// of its tint); `catchlights` says where each open eye catches the strongest light. What a face shows is a `Face`,
// worked out from the state by ui/strips.ts.

import type { Grade } from '../content/body.ts';
import { FACE_LIGHT, FIGHT_LOOK, STRIP_LOOK } from '../content/light.ts';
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
  /** Their wounds and bindings now, and the worst of them (0: none). */
  marks: Marks;
  pain: Grade | 0;
  /** In a fight, as the hireling sees it now: jaw set, brows down, eyes ahead, over the mood. */
  fight: boolean;
  /** How many times they have taken a wound: when it goes up, the face flinches for a moment. */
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
 * `5` to `6` deep shade, `7` a crease or a nostril; the neck under the chin `y` `Y`. Hair `h`, dark `H`, light `j`,
 * grey `g`, in the jaw's shadow behind it `D`; a brow `b` `B`. An eye's white `W`, in the lid's shade `w`, the white
 * that catches a light `G`, its iris `i`, the lash line `p`; a bruised lid `e` `E`. Lips `L` upper and `l` lower, the
 * mouth's inside `m`, teeth `t` `T`. A scar or a burn `z` `Z`; a wart `V` `M`; stubble `u` `U`. A linen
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

/**
 * A pair of eyes of life's size, each four pixels wide and two high with its lash line a pixel longer at its outer
 * corner, `gap` pixels of nose between them: the lash line's left end at `at`. The three have the same eyes, set as
 * wide apart as their own head sets them, in their own iris colour, under their own brows and in their own sockets.
 */
function eyesOf(at: readonly [number, number], gap: number): Sitter['eyes'] {
  const both = (eye: string) => `.${eye}${BLANK(gap)}${eye}.`;
  const lash = (c: string) => c.repeat(5) + BLANK(gap) + c.repeat(5);
  const B = BLANK(10 + gap);
  return {
    at,
    balls: {
      ahead: [both('wiiw'), both('GiiW')],
      left: [both('iiww'), both('iiGW')],
      right: [both('wwii'), both('GWii')],
    },
    lids: {
      plain: [lash('p'), B, B, B],
      // The cheek lifted under the eye.
      well: [lash('p'), B, B, both('3333')],
      // The lid half down.
      sour: [lash('4'), lash('p'), B, B],
      fight: [lash('5'), lash('p'), B, both('6666')],
      shut: [lash('4'), both('4444'), lash('p'), B],
      screwed: [lash('5'), lash('p'), both('6666'), B],
    },
  };
}

/** An eye swelling (the lid bruised and half down) and swollen shut: five wide, over an eye and its lash line. */
const SORE = { puffed: ['eeeee', 'ppppp', '.....', 'EeeeE'], sealed: ['eeeee', 'eEEEe', 'ppppp', 'EeeeE'] } as const;

// Aldith Corrow, the blade who leads. Lean, and a little longer and squarer in the jaw than life: a long face, the
// skull its widest part, hard cheekbones over cheeks a little hollow, a long nose, a firm square jaw and chin, a thin
// level mouth. Past forty and weathered. A thin pale seam of a scar from the hairline over her left brow (the
// picture's right), parting the brow, and on down the cheek; a nose broken once, its ridge set a pixel aside half way
// down. Bareheaded as in the Deep, her dark hair scraped tight back with a grey streak in it, a thin braid each side
// hanging clear of the jaw; the quilted collar of the faded red coat standing round her neck. A hurt shows on her
// right (the picture's left).
const ALDITH: Sitter = {
  face: [
    '...........kkkkkkkkkk...........',
    '.........kkHhgjjhhhhHkk.........',
    '.......kkHhhhggjjhhhhhHkk.......',
    '......kHhhhhhggjhhhhhhhhHk......',
    '.....kHhhhhHHHggHHHHHhhhhHk.....',
    '....kHhhH44433333333z44HhhHk....',
    '....kHh4433322222222z3344hHk....',
    '....kH443322221111222z3344Hk....',
    '....kH443322211111122z3344Hk....',
    '....kH443322222112222z3344Hk....',
    '....kH443333333223333z3344Hk....',
    '....kH443444554224554z4344Hk....',
    '....kH44455555522555555444Hk....',
    '....kH44455555521555555444Hk....',
    '....kH44455555521555555444Hk....',
    '....kH433444443213444z4334Hk....',
    '....kH432223334124333z2234Hk....',
    '....kH5432333341243333z345Hk....',
    '...kjhk554433341243334z55khjk...',
    '...khHk555433341243334z55kHhk...',
    '...kHhk555433432124334z55khHk...',
    '...kjhk555434574375434455khjk...',
    '...khHk655443334433344556kHhk...',
    '...kHhkk5544333333334455kkhHk...',
    '...kjhkk6544333333334456kkhjk...',
    '...khHk.k65443455543456k.kHhk...',
    '...kHhk.k65433222233456k.khHk...',
    '...kjhk..k654332233456k..khjk...',
    '.kkkHhkqqqk6554444556kqqqkhHkkk.',
    'kqoojhOooOoqYYYYYYYYqoOooOhjooqk',
    'kooOoooOoooOoqYyyYqoOoooOoooOook',
    'koOoooOoooOoooqkkqoooOoooOoooOok',
  ],
  brows: {
    at: [8, 9],
    plain: [BLANK(16), 'bbbbbb....bbb.bb', BLANK(16)],
    well: ['.bbbbb....bbb.b.', 'b..............b', BLANK(16)],
    sour: [BLANK(16), 'bbbb...55...b.bb', '....bbb66bbb....'],
    fight: [BLANK(16), 'bbbbbb.55.bbb.bb', '..bbbbb66bbbb...'],
    flinch: ['....bbb..bbb....', '.bbb........b.b.', 'b..............b'],
  },
  eyes: eyesOf([9, 12], 4),
  sore: { at: [9, 12], ...SORE },
  mouth: {
    at: [9, 22],
    plain: [BLANK(14), '...LLLLLLLL...', '....llllll....', BLANK(14)],
    well: ['32L........L23', '...LLLLLLLL...', '...llllllll...', BLANK(14)],
    sour: [BLANK(14), '...LLLLLLLL...', '..7llllllll7..', '.7..........7.'],
    fight: [BLANK(14), '.7LLLLLLLLLL7.', '6..55555555..6', BLANK(14)],
    flinch: ['..LLLLLLLLLL..', '..mttTttTttm..', '..mTttTttTtm..', '...llllllll...'],
    speak: ['...LLLLLLLL...', '...mttttttm...', '...mmmmmmmm...', '....llllll....'],
    half: [BLANK(14), '...LLLLLLLL...', '...mmmmmmmm...', '....llllll....'],
    slack: [BLANK(14), '....LLLLLL....', '.....mmmm.....', '.....llll.....'],
  },
  blood: [
    [{ at: [7, 7], rows: ['..Rr.', '..rR.', '.r...', '.R...', 'r....', 'r....', 'R....'] }],
    [
      { at: [7, 6], rows: ['..rr.', '.r..r', '.R...', '..R..', '.....', '.....', '.....', '.....', 'r....', 'R....', '.r...', 'r....', 'r....', 'R....', 'r....', 'R....'] },
      { at: [8, 23], rows: ['.r', '.R', '.r'] },
    ],
    [
      { at: [12, 22], rows: ['..r', '..R', '...', 'r..', 'R..', 'r..'] },
      { at: [19, 17], rows: ['r.', '.R', '.r'] },
      { at: [11, 7], rows: ['r.', 'Rr', '.R'] },
    ],
  ],
  band: { at: [4, 6], rows: ['NnnnnnnnnnnnnnnnnnnnnnnN', 'nnnnnnnNnnnnnnnnnnnnnnnn', 'NNnnnnnnnnnnnnnnnnNnnnNN'] },
  stain: [
    { at: [7, 6], rows: ['....', '.x..'] },
    { at: [7, 6], rows: ['.xx.', 'x...'] },
    { at: [7, 6], rows: ['...x', '..r.', '.xx.'] },
  ],
  swells: {
    at: [6, 10],
    rows: [
      '.222222222222222222.',
      '.333333332233333333.',
      '..cccccc1341cccccc..',
      '..cccccc1451cccccc..',
      '..bccccb1561bccccb..',
      '..1bbbb.1561.bbbb1..',
      '.122221.1761.122221.',
      '.122221.2871.122221.',
      '...11...2872...11...',
      '..aa....3983....aa..',
      '..aa....4994....aa..',
      '..aba..259952..aba..',
      '..aba...1331...aba..',
      '..aa..12222221..aa..',
      '...a..12333321..a...',
      '......1.aaaa.1......',
      '.....1234554321.....',
      '.....2345665432.....',
      '......12344321......',
    ],
  },
  knock: 1,
};

// Bram Oake, the shield. Heavy: a broad face, full in the cheek and as wide at the mouth as at the eyes, on a wide
// round jaw blue with stubble; a thick brow under the cap's rim, eyes set wide, a full lower lip, a tooth gone. A nose
// broken flat; a wart on his left cheek (the picture's right); his right ear (the picture's left) bitten short at the
// top. The steel cap of the Deep, low on the brow: plain, dark, and cold beside his skin, its shine one small hard
// highlight; mail to the chin and the green coat at the picture's corners. A hurt shows on his right (the picture's
// left); bound, the linen goes down that cheek from under the cap.
const BRAM: Sitter = {
  face: [
    '.........kkkkkkkkkkkkkk.........',
    '.......kkssccvvvvccccsskk.......',
    '.....kkssccvSSvvvcccccssskk.....',
    '....kssccccvSvvvvcccccccsssk....',
    '...ksscccccvvvvvvccccccccsssk...',
    '...kssccccccvvvvccccccccssssk...',
    '...ksscccccccccccccccccsssssk...',
    '...kssssccccccccccccccssssssk...',
    '...kssccvvvvvvvvvvvvvvccssssk...',
    '...kCCCCCCCCCCCCCCCCCCCCCCCCk...',
    '....k5544444444444444444455k....',
    '....k5443333333223333333445k....',
    '....k5445555554334555555445k....',
    '....k444555555422455555544443k..',
    '..k34444555555422455555544443k..',
    '...k5444555555422455555544453k..',
    '..k35433444444322344444433453k..',
    '..k45433222334322343322233454k..',
    '...k5433223334322343332V3345k...',
    '....k443333343222234333M344k....',
    '....k5443334574334754333445k....',
    '....k5Uuu44uuuuuuuuuu44uuU5k....',
    '....k5UuuuuuuuuuuuuuuuuuuU5k....',
    '....k5UUuuuuuuuuuuuuuuuuUU5k....',
    '.....kUUUuuuuuuuuuuuuuuUUUk.....',
    '.....kUUUuuuUUUUUUUUuuuUUUk.....',
    '.kkkkkkUUUuuuu4334uuuuUUUkkkkkk.',
    'kaAaAaAkUUUUuuuuuuuuUUUUkaAaAaAk',
    'kAaAaAaAak66UUUUUUUU66kAaAaAaAak',
    'AaAaAaAaAakkkkkkkkkkkkAaAaAaAaAa',
    'aAaAaAaAaAaAaAaAaAaAaAaAaAaAaAaA',
    'ooOoooOoAaAaAaAaAaAaAaAaoOoooOoo',
  ],
  brows: {
    at: [7, 10],
    plain: [BLANK(18), '.bbbbbb....bbbbbb.', BLANK(18)],
    well: ['..bbbb......bbbb..', '.b....b....b....b.', BLANK(18)],
    sour: [BLANK(18), '.bbb....55....bbb.', '....bbbb66bbbb....'],
    fight: [BLANK(18), '.bbbbbbb55bbbbbbb.', '...BBBBB66BBBBB...'],
    flinch: ['.....bbb..bbb.....', '..bbb........bbb..', '.b..............b.'],
  },
  eyes: eyesOf([8, 13], 6),
  sore: { at: [8, 13], ...SORE },
  mouth: {
    at: [9, 22],
    plain: [BLANK(14), '.7LLLLLLLLLL7.', '...llllllll...', BLANK(14)],
    well: ['7L..........L7', '.LtttttmttttL.', '..llllllllll..', BLANK(14)],
    sour: [BLANK(14), '...LLLLLLLL...', '.7llllllllll7.', '7............7'],
    fight: [BLANK(14), '7LLLLLLLLLLLL7', '..5555555555..', BLANK(14)],
    flinch: ['.LLLLLLLLLLLL.', '.mttTttmTttTm.', '.mTttTttTttTm.', '..llllllllll..'],
    speak: ['..LLLLLLLLLL..', '..mtttmttttm..', '..mmmmmmmmmm..', '...llllllll...'],
    half: [BLANK(14), '..LLLLLLLLLL..', '..mmmmmmmmmm..', '...llllllll...'],
    slack: [BLANK(14), '....LLLLLL....', '.....mmmm.....', '....llllll....'],
  },
  blood: [
    [{ at: [6, 10], rows: ['.Rr', '.r.', 'r..', 'r..', 'R..'] }],
    [{ at: [5, 10], rows: ['.r...', '...r.', '..R..', '..r..', '.....', '.r...', '.R...', 'r....', 'r....', 'R....', 'r....', '.R...'] }],
    [
      { at: [13, 21], rows: ['r', 'R', 'r'] },
      { at: [8, 24], rows: ['r.', 'R.', '.r'] },
      { at: [22, 11], rows: ['r.', '.R', '.r'] },
    ],
  ],
  band: {
    at: [5, 10],
    rows: ['nnN', 'nnN', 'nnN', 'NnN', 'nnN', 'nnN', 'nnN', 'nNN', 'nnN', 'nnN', 'nnN', 'NnN', 'nnN', 'nnN', 'nnN', 'nNN', 'nnN'],
  },
  stain: [
    { at: [5, 13], rows: ['.x.'] },
    { at: [5, 12], rows: ['xx.', 'x..'] },
    { at: [5, 11], rows: ['.x.', '..x', '.rx', 'xx.'] },
  ],
  swells: {
    at: [5, 10],
    rows: [
      '.33333333333333333333.',
      '.55555555544555555555.',
      '.44444444433444444444.',
      '..cddddc.3553.cddddc..',
      '..cddddc.3663.cddddc..',
      '..bccccb.3663.bccccb..',
      '...bbbb..4774..bbbb...',
      '.12332..357753..23321.',
      '.12332..357753..23421.',
      '.1222..24688642..2421.',
      '......1357997531......',
      '.......12333321.......',
      '......1222222221......',
      '.....123333333321.....',
      '......1234444321......',
      '.......1.aaaa.1.......',
      '.....123455554321.....',
      '......1234554321......',
      '.......12333321.......',
    ],
  },
  knock: 1,
};

// Ivaine Sarn, the wick. Fine-boned, and a little narrower than life: a narrow oval face drawing in to a small chin,
// on a long slim neck; a high clear forehead, a thin straight nose, a small mouth; the youngest of them, and tired
// under the eyes. A shiny burn on her right cheek (the picture's left), where a flame answered once; a mole by the
// left corner of her mouth. Her fair hair parted under a linen band, thick and loose on her right, its braid over
// her left shoulder as in the Deep; the blue-grey coat open at the throat. A hurt shows on her left (the picture's
// right).
const IVAINE: Sitter = {
  face: [
    '.........kkkkkkkkkkkkkk.........',
    '.......kkhhjjjhHHhjjjhhkk.......',
    '.....kkHhhjjjjhHHhjjjjhhHkk.....',
    '....kHhhhjjjjjhHHhjjjjjhhhHk....',
    '...kFffffffffffffffffffffffFk...',
    '...kFFffffffFffffffFffffffFFk...',
    '...kHhjh5433322222233345hjhHk...',
    '...kHhjh4332221111222334hjhHk...',
    '...kHhjh4332211111122334hjhHk...',
    '...kHhjh4332222112222334hjhHk...',
    '...kHhjh4333333223333334hjhHk...',
    '...kHhjh4344454224544434hjhHk...',
    '...kHhjh4555555225555554hjhHk...',
    '...kHhjh4555554214555554hjhHk...',
    '...kHhjh4555554214555554hjhHk...',
    '...kHhjh3455543213455543hjhHk...',
    '...kHhjh3223333213333223hjhHk...',
    '...kHhjh4zZz333213333334hjhHk...',
    '...kHhjh4ZzzZ33213333344hjhHk...',
    '...kHhjhD5zZ34321343345DDjhHk...',
    '...kHhjhD5Z434743743345DDhHjk...',
    '...kHhjhD54333344333345DDHjhk...',
    '...kHhjhDD543333333345DDDjhHk...',
    '...kHhjhDD5433333333M5DDDhHjk...',
    '...kHhjhDDD5434444345DDDDHjhk...',
    '...kHhjhDDDD54322345DDDDDjhHk...',
    '...kHhjhDDDYy654456yYDDDDhHjk...',
    '.kkkHhjhDDDDYYyyyyYYDDDDDHjhkkk.',
    'kqoohjhoOoqqYyyyyyyYqqoOojhHooqk',
    'koooOoooOooqqYyyyyYqqOooohHjoOok',
    'kooOoooOoooOoqYyyYqoOoooOHjhoook',
    'koOoooOoooOoooqYYqoooOooojhHOook',
  ],
  brows: {
    at: [8, 9],
    plain: [BLANK(16), '.bbbbb....bbbbb.', BLANK(16)],
    well: ['..bbbb....bbbb..', '.b............b.', BLANK(16)],
    sour: [BLANK(16), '.bbb...55...bbb.', '....bbb66bbb....'],
    fight: [BLANK(16), '.bbbbb.55.bbbbb.', '...bbbb66bbbb...'],
    flinch: ['....bbb..bbb....', '..bb........bb..', '.b............b.'],
  },
  eyes: eyesOf([9, 12], 4),
  sore: { at: [18, 12], ...SORE },
  mouth: {
    at: [10, 21],
    plain: [BLANK(12), '...LLLLLL...', '....llll....', BLANK(12)],
    well: ['.2L......L2.', '...LLLLLL...', '...llllll...', BLANK(12)],
    sour: [BLANK(12), '...LLLLLL...', '..7llllll7..', '.7........7.'],
    fight: [BLANK(12), '.7LLLLLLLL7.', '...555555...', BLANK(12)],
    flinch: ['..LLLLLLLL..', '..mttTTttm..', '..mTttttTm..', '...llllll...'],
    speak: ['...LLLLLL...', '...mttttm...', '...mmmmmm...', '....llll....'],
    half: [BLANK(12), '...LLLLLL...', '...mmmmmm...', '....llll....'],
    slack: [BLANK(12), '....LLLL....', '.....mm.....', '....llll....'],
  },
  blood: [
    [{ at: [19, 7], rows: ['..Rr.', '...rR', '....r', '....R', '....r', '....r', '....R'] }],
    [{ at: [19, 7], rows: ['.rr..', '..r..', '...R.', '.....', '.....', '.....', '.....', '....r', '....R', '....r', '...r.', '...R.', '...r.', '..r..'] }],
    [
      { at: [17, 21], rows: ['r', 'R', 'r'] },
      { at: [15, 25], rows: ['r', 'R'] },
      { at: [18, 7], rows: ['r.', '.R', '.r'] },
    ],
  ],
  band: { at: [4, 6], rows: ['NnnnnnnnnnnnnnnnnnnnnnnN', 'nnnnnnnnnNnnnnnnnnnnnnnn', 'NNnnnnnnnnnnnnnnnnNnnnNN'] },
  stain: [
    { at: [20, 6], rows: ['....', '..x.'] },
    { at: [20, 6], rows: ['.xx.', '...x'] },
    { at: [20, 6], rows: ['x...', '.r..', '.xx.'] },
  ],
  swells: {
    at: [8, 10],
    rows: [
      '.22222222222222.',
      '.33333322333333.',
      '.ccccc1441ccccc.',
      '.ccccc2552ccccc.',
      '.bcccb2662bcccb.',
      '.1bbb.2662.bbb1.',
      '.2221.2662.1222.',
      '.1221.2662.1221.',
      '..11..2772..11..',
      '..aa..3773..aa..',
      '..a..236632..a..',
      '..a...1221...a..',
      '.....122221.....',
      '.....123321.....',
      '......1aa1......',
      '.....123321.....',
      '......1221......',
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
    y: TONES[5]!,
    Y: TONES[6]!,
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
    return { h, H: headOf(who, dark), j: shade(h, 1.2), D: shade(headOf(who, dark), 0.55) };
  };
  // Bram's cap: the figure's steel turned toward a cold blue and darker, so it stays cool beside skin under a warm
  // flame; the figure's own shine for its highlight.
  const steel = mix(headOf('bram', -0.03), [40, 62, 104], 0.4);
  const shine = headOf('bram', 0.04);
  return {
    aldith: all('aldith', { ...hair('aldith', -0.07), g: [152, 146, 138], b: [44, 30, 24], i: [70, 86, 98] }),
    bram: all('bram', { c: steel, v: mix(steel, shine, 0.3), S: shine, s: shade(steel, 0.75), C: shade(steel, 0.5), b: [78, 56, 42], B: [52, 38, 32], i: [84, 56, 38] }),
    ivaine: all('ivaine', { ...hair('ivaine', -0.06), b: [112, 86, 56], i: [104, 132, 116] }),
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
 * brows at rest, eyes shut, the mouth slack. By the worst wound: an eye swelling at a wound, swollen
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

/** When each face last flinched: the count of wounds it had then (`Face.struck`), and the frame time it went up. */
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
  const { top, knock } = writtenAt(f, t, calm);
  const inks = INKS[f.who];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = top[y]![x - knock] ?? '.';
      if (ch === '.') continue;
      let c = inks[ch]!;
      if (f.dead) {
        const grey = c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
        c = c.map((v) => (v + (grey - v) * STRIP_LOOK.dead.grey) * STRIP_LOOK.dead.dark);
      } else if (f.pain === 3 && '123456yY'.includes(ch)) c = mix(c, STRIP_LOOK.ashen, STRIP_LOOK.wan);
      rgba.set([c[0]!, c[1]!, c[2]!, 255], (y * w + x) * 4);
    }
  }
  return rgba;
}

/**
 * Where each open eye catches the light at `t`, as `facePixels` draws it then: one pixel of its iris (index row by row
 * from the top left), on its highest row that shows, at its left (`side` -1, the picture's left), its right (1), or
 * its middle (0: of a two-pixel iris, the one nearer the nose). None for an eye shut, screwed up, or swollen shut, out
 * cold, or dead; none for someone gone up. The light itself is the caller's.
 */
export function catchlights(f: Face, t: number, calm: boolean, side: -1 | 0 | 1): number[] {
  if (f.up || f.cold || f.dead) return [];
  const { top, sunk, knock } = writtenAt(f, t, calm);
  const { at, balls } = SITTERS[f.who].eyes;
  const width = balls.ahead[0]!.length;
  const out: number[] = [];
  for (const [x0, inner] of [[at[0] + 1, 1], [at[0] + width - 5, -1]] as const) {
    for (let y = at[1] + 1 + sunk; y <= at[1] + 2 + sunk; y++) {
      const iris = [0, 1, 2, 3].map((k) => x0 + k).filter((x) => top[y]?.[x] === 'i');
      if (!iris.length) continue;
      const x = side < 0 ? iris[0]! : side > 0 ? iris[iris.length - 1]! : inner > 0 ? iris[iris.length - 1]! : iris[0]!;
      out.push(y * FACE_ART.w + x + knock);
      break;
    }
  }
  return out;
}

/** The face written out for frame time `t` (`facePixels`), and how far a flinch knocks it aside. */
function writtenAt(f: Face, t: number, calm: boolean): Written & { knock: number } {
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
  return { ...write(f, { blink, glance, flinch, saying }), knock: flinch ? SITTERS[f.who].knock : 0 };
}

/**
 * Draw one face into a canvas exactly `FACE_ART` in size, in place of whatever was there (`facePixels`); nothing for
 * someone gone up.
 */
export function drawFace(g: CanvasRenderingContext2D, f: Face, t: number, calm: boolean): void {
  show(g, { ...FACE_ART, rgba: facePixels(f, t, calm) });
}

/** What a pixel is part of, for its shape: the head (skin, hair, cap, band), what lies back behind the jaw (the neck, hair in its shadow), what they wear, the dark line. */
function partOf(c: string): 'head' | 'back' | 'worn' | 'line' {
  return c === 'k' ? 'line' : 'oOqaA'.includes(c) ? 'worn' : 'yYD'.includes(c) ? 'back' : 'head';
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
const GLOSS: Record<string, number> = { W: 0.9, G: 0.9, w: 0.9, i: 0.9, c: 0.85, v: 0.88, S: 0.9, s: 0.8, C: 0.6, a: 0.5, A: 0.3, z: 0.5, Z: 0.4, r: 0.35, R: 0.35, L: 0.25, l: 0.3, t: 0.3, T: 0.3, m: 0.3, u: 0.08, U: 0.08, '1': 0.18, '2': 0.15, '3': 0.15, '4': 0.15, '5': 0.15, '6': 0.15, '7': 0.15, y: 0.15, Y: 0.15 };

/**
 * A face's shape for the light (the light library's `lightSprite`), each `FACE_ART` in size, row by row from the top
 * left, pixel for pixel with `drawFace`. `height`: how far each pixel stands toward the viewer, in art pixels; 0 where
 * there is no face. The head is one round form that follows its own outline (so a light's edge follows the head, not
 * a line down its middle): steep at its edge, level across its middle, the hair and the cap standing proud of the
 * skin; on it, each sitter's own swells and hollows, written out a step a pixel (the brow's shelf, the sockets sunk
 * under it, the nose standing well off the face, cheekbones and hollow cheeks, lips, the chin), then eased once so
 * they turn the light over a pixel or two (a scar and a burn lie level with the skin: paler, and shinier); the neck and the hair
 * behind the jaw lie flat and low, so the jaw and chin round off over them; what they wear is a lower round of its
 * own, the dark line lowest. `gloss`,
 * 0 dry to 1: the eyes wet, steel and mail bright, a burn's shine, a little on skin, none on cloth, hair, or linen.
 * `glint`: 1 on one white pixel of each open eye, the only pixels to show in the dark; none when the eyes are shut (out
 * cold, a grave hurt's swollen eye) or dead. `metal`: the light library's marking, `FACE_LIGHT.steel` on the steel
 * cap and mail (they take a light's brightness and little of its tint), 0 elsewhere. It is the face at rest, looking
 * ahead: a blink, a glance, and a flinch aren't in it.
 */
export function faceRelief(f: Face): { height: Float32Array; gloss: Float32Array; glint: Uint8Array; metal: Float32Array } {
  const { w, h } = FACE_ART;
  const out = { height: new Float32Array(w * h), gloss: new Float32Array(w * h), glint: new Uint8Array(w * h), metal: new Float32Array(w * h) };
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
      let z = part === 'back' ? 2 : 0.8;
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
        // What lies on the skin or swells out of it: linen, a swollen lid.
        z = sum / n + (c === 'n' || c === 'N' || c === 'x' ? 0.6 : c === 'e' || c === 'E' ? 0.7 : 0);
      }
      out.height[i] = Math.max(0.5, z);
      out.gloss[i] = GLOSS[c] ?? 0;
      out.glint[i] = c === 'G' && !f.dead ? 1 : 0;
      out.metal[i] = 'cvSsCaA'.includes(c) ? FACE_LIGHT.steel : 0;
    }
  }
  return out;
}
