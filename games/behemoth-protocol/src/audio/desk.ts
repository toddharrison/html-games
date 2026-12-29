import type { DeskContent, DeskControl, DeskTable, Family } from '@html-games/sound/desk';
import { barSeconds, titleOf } from '@html-games/sound/music';
import { CHASSIS } from '../content/chassis';
import { ENEMIES } from '../content/enemies';
import { PURSUIT } from '../content/tuning';
import { BLAST_UNIT, MONOLITH_SOUND, place, type EngineState, type MonolithSound, type Placement, type SoundId } from './cues';
import { duckFor } from './music/duck';
import { HEAT, leadHeat } from './music/heat';
import { BAND } from './music/orchestra';
import { PaceGauge } from './music/pace';
import { shippedRecording } from './music/recordings';
import { AUDITION, AUDITION_TEMPO, battle, CRUISE_FRAC, DEMO, heard, REACTOR, regimentFire, SKIRMISH } from './music/render';
import type { VoiceId } from './music/score';
import { LAST_STAND, MONOLITH_DOWN, SCORES } from './music/scores';
import { DESK_GAME, SOUND_TABLES, type SoundTableId } from './music/tables';
import { random } from './random';
import { Synth } from './synth';

/**
 * The game's part of the sound desk (`sound.html`; FEATURES §13 "The sound desk"; the desk itself is
 * the sound package's, `@html-games/sound/desk`): the pieces, the orchestra, the tables its sound
 * is made from, and what happens in a battle that the music answers. For working on the music with it
 * playing: the composer brings a MIDI file in, hears it as a battle would play it, and changes
 * whatever makes the sound.
 *
 * What is done here plays through the game's own code: the pieces through `BAND` and the package's
 * director, the sound effects through `Synth`, the ducking through `duckFor`, the tempo through
 * `PaceGauge`. Only the fight is the desk's.
 */

const ON_BOARD: Placement = { gain: 1, pan: 0, distance: 0 };
/** A sound out on the field, ahead and a little to one side. */
const AFIELD: Placement = { gain: 0.5, pan: 0.3, distance: 240 };

const RATED = CHASSIS.class2.speed;
/** Seconds of silence after the detonation before the finale, and the fade after an extraction: as `battleAudio.ts` has them. */
const FINALE_DELAY = 3;
const MUSIC_OUTRO = 3;

/** What the desk has running of the game's own sound, once there is sound. */
let synth: Synth | null = null;
let machine = false;
let speed = RATED.cruise;
let pace = new PaceGauge();
/** A Pursuit's Monolith behind the machine: whether it is there, whether it has destroyed itself, and its lead in seconds (0: it has the hull). */
let monolith = false;
let fallen = false;
let lead: number = PURSUIT.ceiling;

type Desk = Parameters<NonNullable<DeskContent<VoiceId>['start']>>[0];

/** A sound effect as the battle would play it, the music ducking under it if it is one that ducks it. */
function sfx(desk: Desk, sound: SoundId, size: number, at: Placement = ON_BOARD): void {
  synth?.play(sound, size, at);
  const duck = duckFor(sound, size, at);
  if (duck) desk.duck(duck);
}

const press = (label: string, hint: string, fn: (desk: Desk) => void): DeskControl<VoiceId> => ({ kind: 'button', label, hint, press: fn });
const sound = (label: string, id: SoundId, size: number, at?: Placement, hint = ''): DeskControl<VoiceId> => press(label, hint, (desk) => sfx(desk, id, size, at));
/** A burst: `count` shots, `every` seconds apart. */
const burst = (label: string, id: SoundId, size: number, count: number, every: number, hint: string): DeskControl<VoiceId> =>
  press(label, hint, (desk) => {
    for (let i = 0; i < count; i++) setTimeout(() => sfx(desk, id, size), i * every * 1000);
  });

/** A sound of the Monolith's, heard from the machine with the lead as it is: never quieter than `carry`, as in a battle. */
const behind = (carry: number): Placement => ({ ...place({ x: 0, y: 0 }, { x: -lead * PURSUIT.pace * RATED.cruise, y: 0, carry }), pan: 0 });
/** Its heavy rocket's mark, where a Class II at cruise will be, and the seconds the rocket takes to it: what that hull is given (`MonolithState.rocketWarning`). */
const ROCKET_MARK = place({ x: 0, y: 0 }, { x: 125, y: 0 });
const ROCKET_FLIGHT = 3.4;
/** A heavy laser tower's warning and its beam's rake, in seconds (the sizes a battle plays its two sounds at), and where its beam strikes: 60 off, as the offline render takes it. */
const LASER = ENEMIES.laserTower;
const LASER_STRIKE = place({ x: 0, y: 0 }, { x: 60, y: 18 });
/** Its loop as a battle would hold it (`monolithSound`): louder as the lead goes, grinding once it has the hull. */
const monolithLoop = (): MonolithSound | null => (monolith && !fallen ? { x: 0, y: 0, at: behind(MONOLITH_SOUND.carry), grind: lead <= 0, near: lead <= PURSUIT.lead, bays: false } : null);
/** The Monolith is there (again), and the heat is what it alone would make of this lead. */
function pursue(desk: Desk, on: boolean): void {
  monolith = on;
  fallen = false;
  desk.setHeat(on ? leadHeat(lead, PURSUIT.ceiling, lead <= 0) : 0);
}

const engine = (): EngineState => ({ speed: speed / RATED.top, load: speed > RATED.cruise ? 0.9 : 0.5, treadWear: 0.1, running: true });

const FAMILY: Record<VoiceId, Family> = {
  legno: 'strings',
  strings: 'strings',
  tremolo: 'strings',
  basses: 'strings',
  brass: 'brass',
  lowBrass: 'brass',
  horn: 'brass',
  timpani: 'percussion',
  snare: 'percussion',
  tamtam: 'percussion',
  cymbal: 'percussion',
  swell: 'percussion',
  anvil: 'percussion',
  bells: 'colour',
  choir: 'colour',
  reed: 'colour',
};

/** What the desk says of each table, and how a change to it is heard (`SOUND_TABLES` has the tables themselves). */
const TABLES: Record<SoundTableId, Omit<DeskTable, 'id' | 'root'>> = {
  bus: {
    label: 'Mix',
    hint: 'The whole orchestra as one: its level under the sound effects, how much hall, the low cut that leaves the bottom octaves to the engine, the compressor that holds a loud tutti together, and how fast the music dips under a big sound and comes back.',
    takes: 'retune',
    ranges: { level: [0, 1], hallWet: [0, 1.5], lowCut: [20, 300, 1], touch: [0, 0.3], threshold: [-48, 0, 0.5], knee: [0, 40, 0.5], ratio: [1, 20, 0.1], 'glue.attack': [0, 0.1, 0.001], 'glue.release': [0.02, 1, 0.01], 'duck.attack': [0.002, 0.2, 0.001], 'duck.release': [0.05, 2, 0.01] },
  },
  seats: {
    label: 'Seats',
    hint: 'Where each instrument sits: its level, its place from left (-1) to right (1), how much of it goes to the hall (how far back it sits), and how ragged its entries are, in seconds.',
    takes: 'retune',
    ranges: { level: [0, 1], pan: [-1, 1], wet: [0, 1], loose: [0, 0.05, 0.001] },
  },
  body: {
    label: 'Bodies',
    hint: "What never changes from note to note: each instrument's resonances (f in Hz, gain in dB, q for how narrow), how far its two sides lean together (1 is mono), and how much of the string machine's ensemble. A change is heard from the next bar.",
    takes: 'rebuild',
    ranges: { lean: [0, 1], ensemble: [0, 1.5], gain: [-18, 18, 0.5], q: [0.1, 12, 0.1] },
  },
  hall: {
    label: 'Hall',
    hint: 'The room: seconds of reverb in its low, middle, and high bands, where the bands divide (Hz), and its early echoes. A longer impulse (seconds) is also a louder hall. A change is heard from the next bar.',
    takes: 'rebuild',
    ranges: { low: [0.2, 8, 0.1], mid: [0.2, 8, 0.1], high: [0.1, 6, 0.1], seconds: [0.5, 6, 0.1], pre: [0, 0.1, 0.001], echoes: [0, 40, 1] },
  },
  patch: {
    label: 'Instruments',
    hint: 'What each note is built from, instrument by instrument: attacks and releases in seconds, filters in Hz or in multiples of the pitch, detunes and vibrato in cents. A change is heard on the next note. "Hear it" plays the instrument alone.',
    ranges: { side: [0, 1, 1], duty: [0.05, 0.5, 0.01] },
  },
  pace: {
    label: 'Tempo',
    hint: "How the tempo follows the machine's speed: its share of the written tempo at a crawl and flat out, how slowly it follows, and the last stand's own.",
    ranges: { slow: [0.7, 1, 0.01], fast: [1, 1.3, 0.01], lastStand: [1, 1.4, 0.01], step: [0, 0.1, 0.005], lastStandStep: [0, 0.15, 0.005], smooth: [0.1, 10, 0.1] },
  },
  heat: {
    label: 'Heat',
    hint: 'How a battle makes heat: the threat on screen that counts as a full fight and its share, and what each event adds on top. Here, the buttons under "Things that happen" add these and "decay" is how fast they settle; the rest is only heard in the game.',
  },
  duck: {
    label: 'Ducking',
    hint: 'How far the music dips under each big sound (depth: the share of its level taken away) and for how long (hold, in seconds) before it comes back.',
    ranges: { depth: [0, 1], hold: [0, 5, 0.05] },
  },
};

export const DESK: DeskContent<VoiceId> = {
  slug: DESK_GAME,
  title: 'Behemoth Protocol',
  pieces: SCORES.map(({ piece, where }) => ({ id: piece.id, label: titleOf(piece), note: where, piece })),
  band: BAND,
  // A MIDI track the score doesn't know, with no instrument in its name, starts on the strings.
  newVoice: 'strings',
  tables: (Object.keys(SOUND_TABLES) as SoundTableId[]).map((id) => ({ id, root: SOUND_TABLES[id], ...TABLES[id] })),
  family: (voice) => FAMILY[voice],
  audition: { phrases: AUDITION, tempo: AUDITION_TEMPO },
  bumps: () => ({ decay: HEAT.decay, most: HEAT.bumpMax }),
  // As the battle does it: the speed smoothed, the tempo a step a bar toward what it asks for.
  pace: (desk) => pace.read(RATED, desk.present.has(LAST_STAND)),
  // The wind loops the scores play, as a battle fetches them; a file the desk keeps of the same name wins.
  recordingFile: shippedRecording,
  sections: [
    {
      title: 'The machine',
      hint: "The music's tempo follows the Behemoth's speed: written at cruise, a little quicker flat out, slower at a crawl, and quicker still in the last stand. It moves a step a bar.",
      controls: [
        {
          kind: 'slider',
          label: 'Speed',
          hint: `From its slowest (${RATED.min}) through cruise (${RATED.cruise}) to flat out (${RATED.top})`,
          min: RATED.min,
          max: RATED.top,
          step: 1,
          value: RATED.cruise,
          show: (v) => (v <= RATED.min ? 'crawl' : v >= RATED.top ? 'flat out' : v === RATED.cruise ? 'cruise' : String(v)),
          set: (_desk, v) => (speed = v),
        },
        {
          kind: 'toggle',
          label: 'engine and reactor running',
          hint: "The machine's own noise under the music, as in a battle",
          value: false,
          set: (_desk, on) => {
            machine = on;
            if (on) synth?.startMachine();
            else synth?.stopMachine();
          },
        },
      ],
    },
    {
      title: 'Things that happen',
      hint: 'Each makes its sound and bumps the heat by what a battle would add, which then settles back.',
      controls: [
        press('Enemy fires', `+${HEAT.incoming} heat`, (desk) => (sfx(desk, 'cannon', 0.45, AFIELD), desk.addHeat(HEAT.incoming))),
        press('Hull hit', 'A 20-point hit', (desk) => (sfx(desk, 'hullHit', 0.6), desk.addHeat(Math.min(HEAT.hitMax, 20 * HEAT.hit)))),
        press('Component lost', `+${HEAT.componentLost} heat, and the alarm`, (desk) => (sfx(desk, 'componentBlown', 1), sfx(desk, 'alarm', 1), desk.addHeat(HEAT.componentLost))),
        press('Alert wave', `+${HEAT.alertWave} heat, and the horn`, (desk) => (sfx(desk, 'horn', 1), desk.addHeat(HEAT.alertWave))),
        press('Immobilized', 'The treads go: the last stand begins', (desk) => (sfx(desk, 'immobilized', 1), desk.setTheme(LAST_STAND, true))),
      ],
    },
    {
      title: 'The Monolith',
      hint: `A Pursuit, as Juggernaut is heard: its loop under the music, nearer and louder as the lead goes, and the heat it makes by itself (nothing at ${PURSUIT.ceiling} s, ${HEAT.monolith} at the heels, all of it once it has the hull). Add the fight's own with the heat above.`,
      controls: [
        { kind: 'toggle', label: 'the Monolith behind', hint: 'Its rumble, treads, and drone, held under the music; sets the heat from the lead', value: false, set: pursue },
        {
          kind: 'slider',
          label: 'Lead',
          hint: `Seconds it is behind, from caught (its teeth grind on the hull) to the most a hull can open (${PURSUIT.ceiling} s). Its entrance at a battle's opening ends at ${PURSUIT.lead} s.`,
          min: 0,
          max: PURSUIT.ceiling,
          step: 0.5,
          value: PURSUIT.ceiling,
          show: (v) => (v <= 0 ? 'caught' : `${v} s`),
          set: (desk, v) => {
            lead = v;
            if (monolith) pursue(desk, true);
          },
        },
        press('Its horn', 'Its prow comes into the frame, the opening of a Pursuit included', (desk) => sfx(desk, 'monolithHorn', 1, behind(MONOLITH_SOUND.horn))),
        press('Bays open', 'The klaxon as a bay\'s doors open: it never ducks the music', (desk) => sfx(desk, 'klaxon', 1, behind(MONOLITH_SOUND.klaxon))),
        press('Its heavy rocket', `Leaving its deck behind, the lock tone in the cab, its howl coming down on its mark ahead for the ${ROCKET_FLIGHT} s a Class II is given, and its burst`, (desk) => {
          sfx(desk, 'heavyRocket', 1, behind(MONOLITH_SOUND.rocket));
          sfx(desk, 'missileWarning', 1);
          sfx(desk, 'heavyInbound', ROCKET_FLIGHT, ROCKET_MARK);
          setTimeout(() => sfx(desk, 'explosion', PURSUIT.rocket.radius / BLAST_UNIT, ROCKET_MARK), ROCKET_FLIGHT * 1000);
        }),
        press('It destroys itself', "The command post is gone: its fall, the score's bright chord on the next bar, its loop fades, and its heat is gone (move the lead to bring it back)", (desk) => {
          sfx(desk, 'monolithFall', 1, behind(MONOLITH_SOUND.fall));
          desk.stinger(MONOLITH_DOWN);
          fallen = true;
          if (monolith) desk.setHeat(0);
        }),
      ],
    },
    {
      title: 'Endings',
      controls: [
        press('Detonation', `The reactor goes: the music cuts, and after ${FINALE_DELAY} s of silence the finale lands`, (desk) => (sfx(desk, 'detonation', 1), desk.finale('finale', FINALE_DELAY))),
        press('Extraction', `The battle is won: the music fades over ${MUSIC_OUTRO} s`, (desk) => desk.fadeOut(MUSIC_OUTRO)),
      ],
    },
    {
      title: 'Sound effects',
      hint: 'The game\'s own, over the music. The big ones duck it (the "Ducking" settings); the rapid small ones never do.',
      controls: [
        sound('Main gun', 'cannon', 0.8),
        sound('Howitzer', 'howitzer', 0.95, AFIELD),
        sound('Explosion', 'explosion', 0.8, AFIELD),
        sound('Vehicle kill', 'vehicleKill', 0.7, AFIELD),
        sound('Missile', 'missile', 0.6),
        sound('Radio call', 'radio', 1),
        sound('Missile warning', 'missileWarning', 1),
        sound('Targeting laser', 'laserLock', LASER.aimTime, ON_BOARD, `A heavy laser tower lays its lane on the hull: the cab's whine for its ${LASER.aimTime} s warning`),
        sound("Laser tower's beam", 'laserBeam', LASER.laser!.beam, LASER_STRIKE, `Its beam strikes 60 off and rakes down the lane for ${LASER.laser!.beam} s`),
        burst('AP burst', 'machineGun', 0.3, 6, 0.08, 'Six shots: these never duck the music'),
        burst('Autocannon', 'autocannon', 0.6, 3, 0.25, 'Three shots: these never duck the music'),
        press('Rifle line', 'Four seconds of a full infantry regiment firing at the machine, its rounds striking the hull, as a battle thins them: these never duck the music', (desk) => {
          for (const e of heard(regimentFire(4, false, Math.floor(random() * 2 ** 31)))) setTimeout(() => sfx(desk, e.sound, e.size, place({ x: 0, y: 0 }, e)), e.t * 1000);
        }),
      ],
    },
  ],
  scripts: [
    { id: 'demo', label: 'Calm to full and back', hint: `${DEMO.length} bars, the music alone: each level in turn, a siege tank arrives and is destroyed, and the fight cools`, inputs: DEMO },
    {
      id: 'skirmish',
      label: 'A skirmish, with its sounds',
      hint: `${SKIRMISH.length} bars with a battle's sound effects over them: the fight builds to a siege tank, and dies down`,
      inputs: SKIRMISH,
      start: (desk) => {
        const sounds = battle(barSeconds(desk.live));
        let next = 0;
        return (seconds) => {
          for (; next < sounds.length && sounds[next]!.t <= seconds; next++) {
            const e = sounds[next]!;
            // On board, or out ahead: quieter and duller with the distance, as `place` has it for the battle's own.
            const far = e.x === undefined ? 0 : Math.hypot(e.x, e.y ?? 0);
            sfx(desk, e.sound, e.size, far ? { gain: Math.max(0.25, 1 - far / 500), pan: Math.max(-1, Math.min(1, (e.y ?? 0) / 200)), distance: far } : ON_BOARD);
          }
        };
      },
    },
  ],
  links: [
    { label: 'Play a battle with it', hint: 'The game, straight into a battle that plays this piece with everything this desk has saved in this browser', href: (piece) => `./?desk&seed=3&music=${piece}` },
    { label: 'Watch a battle with it', hint: 'The same, with a bot at the controls', href: (piece) => `./?dev&desk&debug&seed=3&bot=standard&music=${piece}` },
  ],
  start: (desk) => {
    synth = new Synth(desk.ctx!, desk.out!);
    pace = new PaceGauge();
    if (machine) synth.startMachine();
  },
  frame: (desk) => {
    if (!desk.ctx) return;
    pace.observe(speed, desk.ctx.currentTime);
    // Every frame, as the battle scene does: it also lets finished one-shots go.
    synth?.update(engine(), false, CRUISE_FRAC, REACTOR);
    synth?.setMonolith(monolithLoop());
  },
};
