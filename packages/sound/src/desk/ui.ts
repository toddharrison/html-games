// The sound desk's page (`openDesk`): the fight on the left (how hot it is, what is on the field, the
// game's own events), the score in the middle (every part of the piece as a row, the bar being played
// under a lit column, the parts the director has chosen inked in and the rest pencilled, and above it
// the last bars' heat and level), and every setting of the sound on the right.
//
// The page is drawn by hand on the DOM and two canvases; it reads the desk every frame for what moves
// with the music and redraws a panel only when the desk says that panel's content changed.

import { layout, LOOP, type Part } from '../music/exchange.ts';
import type { PlannedBar } from '../music/player.ts';
import { barSeconds, RECORDING_FADE, type Note, type Recording } from '../music/score.ts';
import type { DeskContent, DeskControl, Family } from './content.ts';
import { Desk, SOUND_FILE, type Change, type Imported } from './desk.ts';
import { filesOf, isEmpty, placeOf, sizeText } from './session.ts';
import { STYLE } from './style.ts';
import { explain, outOf, partWords, peakOf, peakWords, preview, rangeFor, shown, waveScale, words } from './view.ts';

type Attrs = Record<string, string | number | boolean | ((e: Event) => void)>;

/** A DOM element: attributes (`on*` are listeners, booleans are properties), then children. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (typeof v === 'boolean') (el as unknown as Record<string, boolean>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid !== null) el.append(kid);
  return el;
}

const button = (label: string, onclick: () => void, title = '') => h('button', { type: 'button', onclick, ...(title ? { title } : {}) }, label);

function download(name: string, data: string | Uint8Array<ArrayBuffer>, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const INK: Record<Family, string> = { strings: '#72bfa9', brass: '#e8b04a', percussion: '#d8cfb4', colour: '#b3a2e0' };
const PENCIL = '#4a5140';
const RULE = '#30362a';
const RULE_SOFT = '#242a1f';
const BONE = '#e3e6d6';
const DIM = '#959b86';
const BRASS = '#e8b04a';
const ALARM = '#e0694f';
const COLOUR = '#b3a2e0';

const HEAD = 22;
const GROUP = 30;
const PART = 26;
/** Bars of the past the timeline shows. */
const SEEN = 36;

type Row<Voice extends string> = { y: number; height: number } & (
  | { kind: 'head' }
  | { kind: 'group'; title: string; note: string; stinger?: string }
  | { kind: 'part'; part: Part<Voice> }
  | { kind: 'recording'; name: string; recording: Recording }
);

/** A theme's name as two or three letters, for a switch on a part's row: `siegeTank` is ST. */
const initials = (id: string) =>
  words(id)
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase())
    .join('')
    .slice(0, 3);

/** Opens the desk for a game's content in `root` (the page's body, say). */
export function openDesk<Voice extends string>(root: HTMLElement, content: DeskContent<Voice>): Desk<Voice> {
  const desk = new Desk(content);
  new Page(root, desk);
  return desk;
}

class Page<Voice extends string> {
  private readonly desk: Desk<Voice>;
  private readonly el: HTMLDivElement;
  private readonly pieces = h('nav', { class: 'desk-pieces' });
  private readonly playButton = button('Play', () => (this.desk.playing ? this.desk.stop() : this.desk.play()), 'Space');
  private readonly pauseButton = button('Pause', () => this.desk.pause(!this.desk.paused), "As the game's pause: the music fades, and its bars go on underneath");
  private readonly meterFill = h('i');
  private readonly meterPeak = h('b');
  private readonly changesButton = button('What I changed', () => this.openChanges());
  private readonly fight = h('section', { class: 'desk-fight' });
  private readonly why = h('p', { class: 'desk-why' });
  /** Each decoded recording's peak, so its waveform is drawn to it. */
  private readonly peaks = new WeakMap<AudioBuffer, number>();
  private readonly time = h('canvas', { class: 'desk-time' });
  private readonly parts = h('div', { class: 'desk-parts' });
  private readonly roll = h('canvas', { class: 'desk-roll' });
  private readonly sound = h('section', { class: 'desk-sound' });
  private readonly dialog = h('dialog');
  private readonly ink = document.createElement('canvas');
  private readonly pencil = document.createElement('canvas');

  private rows: Row<Voice>[] = [];
  private loop = 1;
  private columns = 1;
  private readonly partEls = new Map<string, HTMLElement>();
  private litKey = '';
  /** A change the page itself is making with a control that must stay as it is (a slider being dragged). */
  private own = false;
  private tab = 'piece';
  private find = '';
  private heatSlider: HTMLInputElement | null = null;
  private heatOut: HTMLOutputElement | null = null;
  private heatNow: HTMLElement | null = null;
  private themeEls = new Map<string, { on: HTMLInputElement; end: HTMLButtonElement | null }>();
  private settingEls = new Map<string, { row: HTMLElement; range: HTMLInputElement | null; box: HTMLInputElement }>();

  constructor(root: HTMLElement, desk: Desk<Voice>) {
    this.desk = desk;
    const { content } = desk;
    document.head.append(h('style', {}, STYLE));
    document.title = `${content.title}: sound desk`;

    const volume = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 1, title: 'Listening volume (not part of what is saved)', style: 'width: 80px', oninput: () => desk.setVolume(Number(volume.value)) });
    const midi = h('input', { type: 'file', accept: '.mid,.midi,audio/midi,audio/*,.wav,.mp3,.ogg,.flac,.m4a,.json,.zip', multiple: true, hidden: true, onchange: () => void this.takeFiles(midi.files).then(() => (midi.value = '')) });
    this.playButton.classList.add('play');
    this.el = h(
      'div',
      { class: 'desk' },
      h(
        'header',
        { class: 'desk-top' },
        h('h1', {}, content.title, h('span', {}, 'sound desk')),
        this.pieces,
        h('div', { class: 'desk-transport' }, this.playButton, this.pauseButton, h('div', { class: 'desk-meter', title: 'Output level: the bar is the average, the tick the peak (full scale at the right)' }, this.meterFill, this.meterPeak), volume),
        h('div', { class: 'desk-file' }, midi, button('Bring in a file', () => midi.click(), 'A MIDI file exported from your DAW (read against the score and played here), a recording to play along with the piece (WAV, MP3), or what a desk saved (a session, or the archive of everything). You can also drop files on the page.'), this.changesButton),
      ),
      h(
        'main',
        { class: 'desk-main' },
        this.fight,
        h('section', { class: 'desk-score' }, this.why, this.time, h('div', { class: 'desk-grid' }, this.parts, h('div', {}, this.roll))),
        this.sound,
      ),
      this.dialog,
    );
    root.append(this.el);

    this.drawTop();
    this.drawFight();
    this.drawParts();
    this.drawSound();
    desk.on((what) => this.changed(what));
    new ResizeObserver(() => this.paintRoll()).observe(this.roll.parentElement!);

    window.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (e.code !== 'Space' || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(t.tagName) || this.dialog.open) return;
      e.preventDefault();
      if (desk.playing) desk.stop();
      else desk.play();
    });
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
      this.el.classList.add('dropping');
    });
    window.addEventListener('dragleave', (e) => {
      if (!e.relatedTarget) this.el.classList.remove('dropping');
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      this.el.classList.remove('dropping');
      void this.takeFiles(e.dataTransfer?.files ?? null);
    });

    const frame = () => {
      this.frame();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  private changed(what: Change): void {
    if (what === 'bar') return;
    if (what === 'play') return this.drawTop();
    if (what === 'fight') return this.syncFight();
    if (what === 'settings') {
      this.drawTop();
      return this.syncSound();
    }
    if (what === 'parts' && this.own) {
      this.drawTop();
      return this.markParts();
    }
    this.drawTop();
    if (what !== 'parts') this.drawFight();
    this.drawParts();
    this.drawSound();
  }

  // The top bar.

  private drawTop(): void {
    const { desk } = this;
    this.pieces.replaceChildren(
      ...desk.content.pieces.map((p) => {
        const b = button(p.label, () => desk.select(p.id), p.note ?? '');
        if (p.id === desk.pieceId) b.classList.add('on');
        const e = desk.session.pieces[p.id];
        if (e && Object.keys(e).length) b.classList.add('edited');
        return b;
      }),
    );
    this.playButton.textContent = desk.playing ? 'Stop' : 'Play';
    this.playButton.classList.toggle('on', desk.playing);
    this.pauseButton.disabled = !desk.playing;
    this.pauseButton.classList.toggle('on', desk.playing && desk.paused);
    this.changesButton.textContent = isEmpty(desk.session) ? 'Nothing changed yet' : 'What I changed';
    this.changesButton.classList.toggle('on', !isEmpty(desk.session));
  }

  // The fight.

  private drawFight(): void {
    const { desk } = this;
    const { content } = desk;
    const piece = desk.live;
    const kids: (Node | string)[] = [h('h2', {}, 'The fight')];

    const heat = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: desk.heat, oninput: () => desk.setHeat(Number(heat.value)) });
    const out = h('output', {}, desk.heat.toFixed(2));
    const now = h('div', { class: 'now' });
    this.heatSlider = heat;
    this.heatOut = out;
    this.heatNow = now;
    const marks = piece.thresholds.map((t, i) => h('div', { class: 'mark', style: `left: ${t * 100}%`, title: `Level ${i + 1} begins at a heat of ${t}` }, h('span', {}, String(i + 1))));
    kids.push(
      h('h3', { title: 'How hot the fight is, from 0 to 1. The music climbs a level as soon as the heat reaches its mark. It comes down one level at a time: after a cooler bar, the parts that are going fade out over the second half of the next, and the level falls on the bar after.' }, 'Heat'),
      h('div', { class: 'desk-slider' }, heat, out),
      h('div', { class: 'desk-heat', title: 'The heat the music is told: what is held above, and what events add while they last. The marks are where each level begins.' }, h('div', { class: 'bar' }), now, ...marks),
      h(
        'div',
        { class: 'desk-row desk-levels' },
        h('label', {}, 'Hold it at level'),
        ...piece.levels.map((_, level) => button(String(level), () => desk.setHeat(level === 0 ? 0 : Math.min(1, piece.thresholds[level - 1]! + 0.02)), `Sets the heat just past where level ${level} begins`)),
      ),
    );

    const themes = Object.entries(piece.themes);
    this.themeEls = new Map();
    if (themes.length) {
      kids.push(h('h3', { title: 'What is in the fight that has music of its own: a stinger as it arrives, its own layers while it stays, a resolution when it is destroyed.' }, 'On the field'));
      for (const [id, theme] of themes) {
        const on = h('input', { type: 'checkbox', checked: desk.present.has(id), onchange: () => desk.setTheme(id, on.checked) });
        const end = theme.resolve ? button('Destroyed', () => desk.endTheme(id), `It comes to its end: the "${theme.resolve}" stinger plays on the next bar. Unticking instead leaves it behind, with no resolution.`) : null;
        this.themeEls.set(id, { on, end });
        kids.push(h('div', { class: 'desk-theme' }, h('span', { class: 'name' }, words(id)), h('label', {}, on, ' present'), end));
      }
    }

    if (!content.pace) {
      const tempo = h('input', { type: 'range', min: 0.8, max: 1.25, step: 0.01, value: desk.tempo, oninput: () => (desk.setTempo(Number(tempo.value)), (tempoOut.textContent = `${Math.round(desk.tempo * 100)}%`)) });
      const tempoOut = h('output', {}, `${Math.round(desk.tempo * 100)}%`);
      kids.push(h('h3', { title: 'Against the written tempo. It changes on a bar line.' }, 'Tempo'), h('div', { class: 'desk-slider' }, tempo, tempoOut));
    }

    for (const section of content.sections ?? []) {
      kids.push(h('h3', section.hint ? { title: section.hint } : {}, section.title));
      const buttons = h('div', { class: 'desk-buttons' });
      for (const c of section.controls) {
        if (c.kind === 'button') buttons.append(this.control(c));
        else kids.push(this.control(c));
      }
      if (buttons.childElementCount) kids.push(buttons);
    }

    if (content.scripts?.length) {
      kids.push(
        h('h3', { title: 'The piece from the top with the fight scripted, bar by bar. The controls above follow it, and are yours again when it ends.' }, 'Scripted runs'),
        h('div', { class: 'desk-buttons' }, ...content.scripts.map((s) => button(s.label, () => desk.play(s.id), s.hint ?? ''))),
      );
    }
    if (content.links?.length) {
      kids.push(h('h3', { title: 'The game itself, playing what this desk has saved in this browser.' }, 'In the game'));
      for (const l of content.links) {
        const a = h('a', { href: l.href(desk.pieceId), target: '_blank', rel: 'noopener', style: `color: ${BRASS}`, ...(l.hint ? { title: l.hint } : {}) }, l.label);
        kids.push(h('div', { class: 'desk-row' }, a));
      }
    }
    this.fight.replaceChildren(...kids);
    this.syncFight();
  }

  private control(c: DeskControl<Voice>): HTMLElement {
    const { desk } = this;
    const hint: Attrs = c.hint ? { title: c.hint } : {};
    if (c.kind === 'button') {
      return h('button', { type: 'button', ...hint, onclick: () => (desk.wake(), c.press(desk)) }, c.label);
    }
    if (c.kind === 'toggle') {
      const box = h('input', { type: 'checkbox', checked: c.value, onchange: () => (desk.wake(), c.set(desk, box.checked)) });
      return h('div', { class: 'desk-row' }, h('label', hint, box, ` ${c.label}`));
    }
    const say = (v: number) => c.show?.(v) ?? String(v);
    const out = h('output', {}, say(c.value));
    const range = h('input', { type: 'range', min: c.min, max: c.max, step: c.step, value: c.value, oninput: () => (c.set(desk, Number(range.value)), (out.textContent = say(Number(range.value)))) });
    return h('div', hint, h('div', { class: 'desk-row' }, h('label', {}, c.label)), h('div', { class: 'desk-slider', style: 'grid-template-columns: 1fr 76px' }, range, out));
  }

  /** The fight's controls as the desk has them (a scripted run moves them). */
  private syncFight(): void {
    const { desk } = this;
    if (this.heatSlider && document.activeElement !== this.heatSlider) this.heatSlider.value = String(desk.heat);
    if (this.heatOut) this.heatOut.textContent = desk.heat.toFixed(2);
    for (const [id, { on, end }] of this.themeEls) {
      on.checked = desk.present.has(id);
      if (end) end.disabled = !desk.present.has(id);
    }
  }

  // The score.

  private drawParts(): void {
    const { desk } = this;
    const piece = desk.live;
    const { sections, parts } = layout(piece);
    this.loop = sections.find((s) => s.name === LOOP)!.bars;
    this.columns = Math.max(this.loop, ...sections.map((s) => s.bars));
    const voices = Object.keys(desk.content.band.seats) as Voice[];

    const rows: Row<Voice>[] = [];
    let y = 0;
    const add = (row: Row<Voice>) => {
      rows.push(row);
      y += row.height;
    };
    add({ kind: 'head', y, height: HEAD });
    let group = '';
    for (const part of parts) {
      const key = part.kind === 'stinger' ? `stinger ${part.section}` : part.when;
      if (key !== group) {
        group = key;
        add({ kind: 'group', y, height: GROUP, ...this.groupOf(part) });
      }
      add({ kind: 'part', y, height: PART, part });
    }
    const recordings = Object.entries(piece.recordings ?? {});
    if (recordings.length) {
      add({ kind: 'group', y, height: GROUP, title: 'Recordings', note: 'sound files that play along, in step with the bars; each comes in and goes out with a fade' });
      for (const [name, recording] of recordings) add({ kind: 'recording', y, height: PART, name, recording });
    }
    this.rows = rows;
    const shippedParts = new Set(layout(desk.shipped.piece).parts.map((p) => p.name));
    const themes = Object.keys(piece.themes);
    /** The switches for where a layer or a recording plays: each level, then each theme. */
    const places = (name: string, set: (change: { levels?: number[]; themes?: string[] }) => void) => {
      const el = h('span', { class: 'lv' });
      const at = placeOf(piece, name);
      const flip = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
      piece.levels.forEach((_, level) => {
        const b = h('button', { type: 'button', title: `Plays at level ${level}`, onclick: () => set({ levels: flip(at.levels, level) }) }, String(level));
        if (at.levels.includes(level)) b.classList.add('on');
        el.append(b);
      });
      for (const id of themes) {
        const b = h('button', { type: 'button', class: 'th', title: `Plays while ${words(id).toLowerCase()} is present, whatever the level`, onclick: () => set({ themes: flip(at.themes, id) }) }, initials(id));
        if (at.themes.includes(id)) b.classList.add('on');
        el.append(b);
      }
      return el;
    };

    this.partEls.clear();
    this.parts.replaceChildren(
      ...rows.map((row) => {
        if (row.kind === 'head') return h('div', { class: 'head' });
        if (row.kind === 'group') {
          const play = row.stinger !== undefined ? button('Play', () => desk.stinger(row.stinger!), 'On the next bar line while the piece plays, as the game would; alone when it is stopped') : null;
          const silences = row.stinger !== undefined ? button('Silences', () => this.openSilences(row.stinger!), 'Choose the parts that are silent while this stinger plays') : null;
          return h('div', { class: 'group', title: row.note }, h('b', {}, row.title), h('span', {}, row.note), silences, play);
        }
        if (row.kind === 'recording') return this.recordingRow(row.name, row.recording, places);
        const { part } = row;
        const name = part.name;
        const mute = h('button', { type: 'button', class: 'ms', title: 'Mute (listening only)', onclick: () => desk.toggle('muted', name) }, 'M');
        const solo = h('button', { type: 'button', class: 'ms', title: 'Solo (listening only)', onclick: () => desk.toggle('solo', name) }, 'S');
        const voice = h('select', { title: 'The instrument that plays it', onchange: () => desk.editPart(name, { voice: voice.value }) }, ...voices.map((v) => h('option', { value: v }, v)));
        voice.value = part.voice;
        const gainOut = h('output', {}, part.gain.toFixed(2));
        const gain = h('input', {
          type: 'range',
          min: 0,
          max: 1,
          step: 0.01,
          value: part.gain,
          title: "The part's gain: its level in the mix",
          oninput: () => {
            this.own = true;
            desk.editPart(name, { gain: Number(gain.value) });
            this.own = false;
            gainOut.textContent = Number(gain.value).toFixed(2);
          },
        });
        const levels = part.kind === 'layer' ? places(name, (change) => desk.editPart(name, change)) : h('span', { class: 'lv' });
        const fresh = !shippedParts.has(name);
        const undo = h('button', { type: 'button', class: 'undo', title: fresh ? 'Take this new part out again' : 'Back as the score has it', onclick: () => desk.resetPiece(name) }, fresh ? '✕' : '↺');
        const el = h('div', { class: `desk-part${fresh ? ' new' : ''}` }, mute, solo, h('span', { class: 'name', title: `${name}: ${part.when}${fresh ? ' (new: not in the score)' : ''}` }, partWords(name, this.groupOf(part).id)), voice, gain, gainOut, levels, undo);
        this.partEls.set(name, el);
        return el;
      }),
    );
    this.markParts();
    this.paintRoll();
  }

  /** A recording's row: as a part's, with what the file is where the instrument would be. */
  private recordingRow(name: string, r: Recording, places: (name: string, set: (change: { levels?: number[]; themes?: string[] }) => void) => HTMLElement): HTMLElement {
    const { desk } = this;
    const mute = h('button', { type: 'button', class: 'ms', title: 'Mute (listening only)', onclick: () => desk.toggle('muted', name) }, 'M');
    const solo = h('button', { type: 'button', class: 'ms', title: 'Solo (listening only)', onclick: () => desk.toggle('solo', name) }, 'S');
    const gainOut = h('output', {}, r.gain.toFixed(2));
    const gain = h('input', {
      type: 'range',
      min: 0,
      max: 1.5,
      step: 0.01,
      value: r.gain,
      title: "The recording's gain: its level in the mix",
      oninput: () => {
        this.own = true;
        desk.editRecording(name, { gain: Number(gain.value) });
        this.own = false;
        gainOut.textContent = Number(gain.value).toFixed(2);
      },
    });
    const why = this.fileTrouble(r.file);
    const sound = desk.recording(r.file);
    const level = sound ? `; ${peakWords(this.peak(sound))} (its waveform is drawn to its own peak)` : '';
    const file = h('span', { class: `file${why ? ' bad' : ''}`, title: why ?? `${r.file}${level}. Its tempo, bars, and fades are under "This piece"` }, why ? 'no file' : 'recording');
    // One the score has is put back as the score has it; one the session brought is taken out.
    const shipped = !!desk.shipped.piece.recordings?.[name];
    const undo = h('button', { type: 'button', class: 'undo', title: shipped ? 'Back as the score has it' : 'Take this recording out of the piece', onclick: () => (shipped ? desk.resetPiece(name) : desk.removeRecording(name)) }, shipped ? '↺' : '✕');
    const el = h('div', { class: 'desk-part recording' }, mute, solo, h('span', { class: 'name', title: `${name}: ${r.file}${shipped ? '' : ' (new: not in the score)'}` }, words(name)), file, gain, gainOut, places(name, (change) => desk.editRecording(name, change)), undo);
    this.partEls.set(name, el);
    return el;
  }

  /** A decoded file's peak, worked out once. */
  private peak(sound: AudioBuffer): number {
    let peak = this.peaks.get(sound);
    if (peak === undefined) this.peaks.set(sound, (peak = peakOf(sound)));
    return peak;
  }

  /** What is wrong with a recording's sound file, in a sentence; undefined if nothing is (it may still be loading). */
  private fileTrouble(file: string): string | undefined {
    if (this.desk.missing.has(file)) return `${file} is not in this browser: drop it on the page`;
    const why = this.desk.lost.get(file);
    return why === undefined ? undefined : `${file} could not be loaded (${why}): the piece plays without it`;
  }

  /** What a stinger silences while it plays: every layer and recording, by the group it is in. */
  private openSilences(id: string): void {
    const { desk } = this;
    const draw = () => {
      const piece = desk.live;
      const mutes = new Set(piece.stingers[id]?.mutes ?? []);
      const groups = new Map<string, string[]>();
      for (const part of layout(piece).parts) {
        if (part.kind !== 'layer') continue;
        const title = this.groupOf(part).title;
        groups.set(title, [...(groups.get(title) ?? []), part.name]);
      }
      const recordings = Object.keys(piece.recordings ?? {});
      if (recordings.length) groups.set('Recordings', recordings);
      const set = (names: readonly string[], silent: boolean) => {
        const next = new Set(mutes);
        for (const n of names) if (silent) next.add(n);
        else next.delete(n);
        desk.editStinger(id, [...next]);
        draw();
      };
      const body = [...groups].map(([title, names]) => {
        const all = names.every((n) => mutes.has(n));
        return h(
          'div',
          { class: 'desk-silences' },
          h('h3', {}, title, button(all ? 'none' : 'all', () => set(names, !all), all ? 'Let all of these play through it' : 'Silence all of these while it plays')),
          ...names.map((n) => {
            const box = h('input', { type: 'checkbox', checked: mutes.has(n), onchange: () => set([n], box.checked) });
            return h('label', {}, box, ` ${partWords(n, title === words(n.split('.')[0]!) ? n.split('.')[0]! : undefined)}`);
          }),
        );
      });
      const changed = desk.edit.stingers?.[id] !== undefined;
      this.dialog.replaceChildren(
        h('h2', {}, `${words(id)}: what it silences`),
        h('p', { class: 'hint' }, 'The parts ticked here are silent for the bars this stinger plays, and come back on the bar after it. A part the level or the field doesn\'t have playing is silent anyway.'),
        h('div', { class: 'desk-silences-all' }, ...body),
        h('div', { class: 'desk-buttons' }, changed ? button('As the score has it', () => (desk.editStinger(id, undefined), draw())) : null, h('span', { class: 'end' }), button('Close', () => this.dialog.close())),
      );
    };
    draw();
    if (!this.dialog.open) this.dialog.showModal();
  }

  private groupOf(part: Part<Voice>): { title: string; note: string; id?: string; stinger?: string } {
    const piece = this.desk.live;
    if (part.kind === 'stinger') {
      const mutes = piece.stingers[part.section]!.mutes;
      return { title: words(part.section), note: `a stinger, ${part.when}${mutes.length ? `; while it plays, silent: ${mutes.join(', ')}` : ''}`, id: part.section, stinger: part.section };
    }
    const level = /^from level (\d+)$/.exec(part.when);
    if (part.when === 'always') return { title: 'Level 0', note: 'always playing' };
    if (level) return { title: `Level ${level[1]}`, note: `joins when the heat reaches ${piece.thresholds[Number(level[1]) - 1]}` };
    const theme = /^while (.*) is present$/.exec(part.when);
    if (theme) {
      const t = piece.themes[theme[1]!]!;
      return { title: words(theme[1]!), note: `while it is on the field${t.replaces.length ? `, in place of ${t.replaces.join(', ')}` : ''}`, id: theme[1]! };
    }
    return { title: 'Not played', note: 'in no level and no theme' };
  }

  /** Each part's row as the session and the mutes have it, without redrawing the rows. */
  private markParts(): void {
    const { desk } = this;
    for (const [name, el] of this.partEls) {
      const e = desk.edit.parts?.[name] ?? desk.edit.recordings?.[name];
      el.classList.toggle('edited', !!e);
      el.classList.toggle('off', !desk.sounds(name));
      el.querySelector<HTMLElement>('.undo')!.hidden = !e;
      const [mute, solo] = el.querySelectorAll<HTMLElement>('.ms');
      mute!.classList.toggle('on', desk.muted.has(name));
      solo!.classList.toggle('on', desk.solo.has(name));
    }
  }

  private family(voice: Voice): Family {
    return this.desk.content.family?.(voice) ?? 'colour';
  }

  /** The roll's two layers, drawn once: every part's notes pencilled over the bar lines, and the same notes in ink. */
  private paintRoll(): void {
    const width = this.roll.parentElement!.clientWidth;
    const last = this.rows.at(-1);
    const height = last ? last.y + last.height : 0;
    if (!width || !height) return;
    const scale = window.devicePixelRatio || 1;
    for (const c of [this.roll, this.ink, this.pencil]) {
      c.width = Math.round(width * scale);
      c.height = Math.round(height * scale);
    }
    this.roll.style.height = `${height}px`;
    const B = this.desk.live.beatsPerBar;
    const cw = width / this.columns;

    const pencil = this.pencil.getContext('2d')!;
    const ink = this.ink.getContext('2d')!;
    pencil.setTransform(scale, 0, 0, scale, 0, 0);
    ink.setTransform(scale, 0, 0, scale, 0, 0);
    pencil.font = '11px "Avenir Next", "Segoe UI", sans-serif';
    pencil.textBaseline = 'middle';

    for (const row of this.rows) {
      if (row.kind === 'head') {
        pencil.fillStyle = DIM;
        for (let c = 0; c < this.columns; c++) pencil.fillText(String(c + 1), c * cw + 4, row.y + row.height / 2);
        continue;
      }
      if (row.kind === 'group') {
        pencil.fillStyle = RULE_SOFT;
        pencil.fillRect(0, row.y + row.height - 1, width, 1);
        continue;
      }
      if (row.kind === 'recording') {
        this.paintRecording(pencil, ink, row, cw);
        continue;
      }
      const { part } = row;
      // A layer comes round as often as the loop has room for; a stinger plays its own bars once.
      const span = part.kind === 'layer' ? this.loop : part.bars.length;
      pencil.fillStyle = RULE_SOFT;
      for (let c = 0; c <= span; c++) pencil.fillRect(Math.round(c * cw), row.y + 3, 1, row.height - 6);
      const pitches = part.bars.flat().map((n) => n.pitch);
      const low = Math.min(...pitches);
      const range = Math.max(1, Math.max(...pitches) - low);
      const top = row.y + 5;
      const room = row.height - 13;
      const draw = (g: CanvasRenderingContext2D, colour: string) => {
        g.fillStyle = colour;
        for (let c = 0; c < span; c++) {
          for (const n of part.bars[c % part.bars.length] as Note[]) {
            const x = (c + n.beat / B) * cw;
            // Not past the end of the part's own bars (a note tied over the last bar line).
            const w = Math.min(Math.max(1.5, (n.dur / B) * cw - 1), span * cw - x);
            g.globalAlpha = n.vel >= 1 ? 1 : n.vel <= 0.45 ? 0.5 : 0.8;
            g.fillRect(x + 1, top + room - ((n.pitch - low) / range) * room, w, 3);
          }
        }
        g.globalAlpha = 1;
      };
      draw(pencil, PENCIL);
      draw(ink, INK[this.family(part.voice)]);
    }
    this.litKey = '';
  }

  /** A recording's row of the roll: its sound bar by bar as the piece's bars will hear it, so a wrong tempo or lead shows against the bar lines. */
  private paintRecording(pencil: CanvasRenderingContext2D, ink: CanvasRenderingContext2D, row: Row<Voice> & { kind: 'recording' }, cw: number): void {
    const { desk } = this;
    const r = row.recording;
    pencil.fillStyle = RULE_SOFT;
    for (let c = 0; c <= this.loop; c++) pencil.fillRect(Math.round(c * cw), row.y + 3, 1, row.height - 6);
    const buffer = desk.recording(r.file);
    if (!buffer) {
      const why = this.fileTrouble(r.file);
      pencil.fillStyle = why ? ALARM : DIM;
      pencil.fillText(why ?? `${r.file}: loading`, 6, row.y + row.height / 2);
      return;
    }
    const own = (desk.live.beatsPerBar * 60) / (r.tempo ?? desk.live.tempo);
    const bars = Math.max(1, Math.round(r.bars));
    const data = buffer.getChannelData(0);
    // Drawn to the file's own peak, so a quiet file's shape still shows (its level is said in words).
    const scale = waveScale(this.peak(buffer));
    const mid = row.y + row.height / 2;
    const half = (row.height - 8) / 2;
    const draw = (g: CanvasRenderingContext2D, colour: string) => {
      g.fillStyle = colour;
      for (let c = 0; c < this.loop; c++) {
        const from = ((r.lead ?? 0) + (c % bars) * own) * buffer.sampleRate;
        const perPixel = (own * buffer.sampleRate) / cw;
        for (let x = 0; x < cw - 1; x++) {
          const a = Math.floor(from + x * perPixel);
          if (a >= data.length) break;
          // A few dozen samples of each pixel's stretch are enough for its peak.
          const step = Math.max(1, Math.floor(perPixel / 32));
          let peak = 0;
          for (let i = Math.max(0, a); i < Math.min(data.length, a + perPixel); i += step) peak = Math.max(peak, Math.abs(data[i]!));
          const tall = Math.max(0.5, Math.min(1, peak * scale) * half);
          g.fillRect(c * cw + x + 1, mid - tall, 1, tall * 2);
        }
      }
    };
    draw(pencil, PENCIL);
    draw(ink, COLOUR);
  }

  // The settings.

  private drawSound(): void {
    const { desk } = this;
    const { content } = desk;
    if (this.tab !== 'piece' && !desk.table(this.tab)) this.tab = 'piece';
    const tab = (id: string, label: string, edited: boolean, hint = '') => {
      const b = button(label, () => ((this.tab = id), this.drawSound()), hint);
      if (id === this.tab) b.classList.add('on');
      if (edited) b.classList.add('edited');
      return b;
    };
    const tabs = h(
      'div',
      { class: 'desk-tabs' },
      tab('piece', 'This piece', desk.edit.tempo !== undefined || desk.edit.thresholds !== undefined || !!desk.edit.recordings, 'Its tempo, the heat at which each level begins, and its recordings'),
      ...content.tables.map((t) => tab(t.id, t.label, desk.settings.changed(t.id).length > 0, t.hint ?? '')),
    );
    this.settingEls = new Map();
    const body = this.tab === 'piece' ? this.pieceSettings() : this.tableSettings(this.tab);
    this.sound.replaceChildren(h('h2', {}, 'The sound'), tabs, ...body);
  }

  private pieceSettings(): Node[] {
    const { desk } = this;
    const shipped = desk.shipped.piece;
    const piece = desk.live;
    const set = h('div', { class: 'desk-set' });
    const row = (label: string, value: number, def: number, min: number, max: number, step: number, change: (v: number | undefined) => void) => {
      const el = h('div', { class: `desk-setting${value !== def ? ' changed' : ''}`, style: 'padding-left: 0' });
      const take = (v: number) => {
        if (!Number.isFinite(v)) return;
        this.own = true;
        change(v);
        this.own = false;
        range.value = box.value = String(v);
        el.classList.toggle('changed', v !== def);
      };
      const range = h('input', { type: 'range', min, max, step, value, oninput: () => take(Number(range.value)) });
      const box = h('input', { type: 'number', step, value, onchange: () => take(Number(box.value)) });
      el.append(h('span', { title: label }, label), range, box, button('↺', () => (change(undefined), this.drawSound()), `Back to ${def}`));
      return el;
    };
    set.append(
      row(`Tempo, ${piece.beatUnit === 8 ? 'eighths' : 'quarters'} a minute`, piece.tempo, shipped.tempo, Math.round(shipped.tempo * 0.6), Math.round(shipped.tempo * 1.5), 1, (v) => desk.editPiece({ tempo: v })),
      ...piece.thresholds.map((t, i) =>
        row(`Level ${i + 1}, from a heat of`, t, shipped.thresholds[i]!, 0, 1, 0.01, (v) =>
          desk.editPiece({ thresholds: v === undefined && desk.edit.thresholds ? desk.edit.thresholds.map((x, k) => (k === i ? shipped.thresholds[i]! : x)) : piece.thresholds.map((x, k) => (k === i ? (v ?? x) : x)) }),
        ),
      ),
    );
    return [
      h('p', { class: 'hint' }, `${desk.shipped.label}${desk.shipped.note ? `: ${desk.shipped.note}` : ''}. ${piece.beatsPerBar}/${piece.beatUnit ?? 4}, a loop of ${this.loop} bars. Each part's instrument, gain, levels, and themes are on its row in the score.`),
      set,
      ...this.recordingSettings(),
      h(
        'div',
        { class: 'desk-buttons', style: 'margin-top: 12px' },
        button('Save it as a MIDI file', () => download(`${desk.pieceId}.mid`, desk.midi() as Uint8Array<ArrayBuffer>, 'audio/midi'), 'The piece as it stands here, laid out for a DAW: the loop, then each stinger'),
        button('Put this piece back', () => desk.resetPiece(), 'Its notes, voices, gains, levels, tempo, and thresholds as the game has them'),
      ),
      ...(desk.problems.length ? [h('h3', {}, 'Not played as asked'), h('ul', { class: 'hint' }, ...desk.problems.map((p) => h('li', {}, p)))] : []),
    ];
  }

  /** Each recording's own numbers: what places it against the bars, and how it comes and goes. */
  private recordingSettings(): Node[] {
    const { desk } = this;
    const piece = desk.live;
    const out: Node[] = [h('h3', { title: 'Sound files that play along with the piece, in step with its bars. Drop a WAV or MP3 on the page to add one.' }, 'Recordings')];
    const all = Object.entries(piece.recordings ?? {});
    if (!all.length) return [...out, h('p', { class: 'hint' }, 'None yet. Drop a WAV or MP3 on the page (or use "Bring in a file") and it plays along with this piece as a background track: switched by level and theme on its row in the score, faded in and out, and kept in step with the bars whatever the tempo does.')];
    for (const [name, r] of all) {
      const facts = desk.edit.recordings?.[name]?.facts;
      const sound = desk.recording(r.file);
      const own = (piece.beatsPerBar * 60) / (r.tempo ?? piece.tempo);
      const field = (label: string, hint: string, value: number, min: number, max: number, step: number, change: (v: number) => void) => {
        const box = h('input', { type: 'number', min, max, step, value: +value.toFixed(4), onchange: () => Number.isFinite(Number(box.value)) && box.value !== '' && change(Math.min(max, Math.max(min, Number(box.value)))) });
        return h('div', { class: 'desk-setting', title: hint }, h('span', {}, label), h('span', {}), box, h('span', {}));
      };
      const keeps = h(
        'select',
        { onchange: () => desk.editRecording(name, { keeps: keeps.value as 'time' | 'pitch' }) },
        h('option', { value: 'time' }, 'keeps time: its speed follows, and its pitch with it'),
        h('option', { value: 'pitch' }, 'keeps its pitch: each bar starts on the downbeat'),
      );
      keeps.value = r.keeps ?? 'time';
      const fits = facts ? facts.seconds - (r.lead ?? 0) - own * r.bars : 0;
      out.push(
        h(
          'details',
          { open: true },
          h('summary', {}, h('b', {}, words(name)), h('i', {}, desk.missing.has(r.file) ? 'no file in this browser' : desk.lost.has(r.file) ? 'its file could not be loaded' : '')),
          h('p', { class: 'hint', style: 'margin: 0 0 4px 16px' }, `${r.file}${facts ? `: ${sizeText(facts.bytes)}, ${facts.seconds.toFixed(2)} s, ${facts.channels === 1 ? 'mono' : 'stereo'}` : ''}${sound ? `; ${peakWords(this.peak(sound))}` : ''}. A bar of it is ${own.toFixed(3)} s, so ${r.bars} bar${r.bars > 1 ? 's' : ''} take ${(own * r.bars).toFixed(2)} s${facts && Math.abs(fits) > 0.05 ? `: ${fits > 0 ? `${fits.toFixed(2)} s of the file are never played` : `the file runs out ${(-fits).toFixed(2)} s before the last bar ends`}` : ''}.`),
          field('Recorded at, beats a minute', 'The tempo the file was made at. It is played faster or slower by how far the music is from this.', r.tempo ?? piece.tempo, 20, 400, 0.01, (v) => desk.editRecording(name, { tempo: v })),
          field('Bars it holds', 'It comes round after this many bars.', r.bars, 1, 256, 1, (v) => desk.editRecording(name, { bars: Math.round(v) })),
          field('First downbeat at, s', 'Seconds into the file where its first bar begins (silence or a pickup before it is skipped).', r.lead ?? 0, 0, 600, 0.001, (v) => desk.editRecording(name, { lead: v })),
          field('Comes in over, s', 'When a level or a theme brings it in, and when a stinger that silenced it has ended.', r.fadeIn ?? RECORDING_FADE, 0, 30, 0.1, (v) => desk.editRecording(name, { fadeIn: v })),
          field('Goes out over, s', 'When the level or the theme that had it goes, and when a stinger silences it. A falling level fades it with the other parts, over the end of their last bar.', r.fadeOut ?? RECORDING_FADE, 0, 30, 0.1, (v) => desk.editRecording(name, { fadeOut: v })),
          h('div', { class: 'desk-setting', style: 'grid-template-columns: minmax(0, 1fr) 2fr', title: 'The game moves the tempo with the machine\'s speed. Keeping time, the recording is played that much faster or slower, so its pitch moves too (about a semitone at the far ends). Keeping its pitch, it plays at its own speed and each bar starts on the downbeat: a quicker bar loses its end and a slower one repeats a little, which suits a wash and not a rhythm.' }, h('span', {}, 'When the tempo moves'), keeps),
        ),
      );
    }
    return [...out, h('p', { class: 'hint' }, `At the written tempo a bar of this piece is ${barSeconds(piece).toFixed(3)} s.`)];
  }

  private tableSettings(id: string): Node[] {
    const { desk } = this;
    const table = desk.table(id)!;
    const all = desk.settings.list(id);
    const find = h('input', { type: 'search', placeholder: `Find among ${all.length} settings`, value: this.find, oninput: () => ((this.find = find.value), filter()) });
    const set = h('div', { class: 'desk-set' });
    const voices = new Set(Object.keys(desk.content.band.seats));

    const groups = new Map<string, HTMLElement>();
    const rows: { path: string; el: HTMLElement; group: HTMLElement }[] = [];
    for (const leaf of all) {
      const dot = leaf.path.indexOf('.');
      const group = dot < 0 ? '' : leaf.path.slice(0, dot);
      const label = (dot < 0 ? leaf.path : leaf.path.slice(dot + 1)).split('.').map((s) => (/^\d+$/.test(s) ? String(Number(s) + 1) : words(s).toLowerCase())).join(', ');
      let holder = groups.get(group);
      if (!holder) {
        if (group === '') holder = h('div', {});
        else {
          const count = h('i');
          const hear = voices.has(group) && desk.content.audition?.phrases[group as Voice] ? button('Hear it', () => void desk.audition(group as Voice), 'This instrument alone, playing a short phrase') : null;
          if (hear) hear.addEventListener('click', (e) => e.preventDefault());
          holder = h('details', {}, h('summary', {}, h('b', {}, words(group)), count, hear));
        }
        groups.set(group, holder);
        set.append(holder);
      }
      const el = this.settingRow(id, leaf.path, label);
      holder.append(el);
      rows.push({ path: leaf.path, el, group: holder });
    }
    const filter = () => {
      const q = this.find.trim().toLowerCase();
      for (const r of rows) r.el.hidden = !!q && !r.path.toLowerCase().includes(q) && !(r.el.textContent ?? '').toLowerCase().includes(q);
      for (const g of groups.values()) {
        const shown = rows.some((r) => r.group === g && !r.el.hidden);
        g.hidden = !shown;
        if (q && g instanceof HTMLDetailsElement) g.open = shown;
      }
    };
    filter();
    this.syncSound();
    return [
      ...(table.hint ? [h('p', { class: 'hint' }, table.hint)] : []),
      h('div', { class: 'desk-find' }, find, button('Put these back', () => (desk.resetSettings(id), this.drawSound()), `Every setting under "${table.label}" as the game has it`)),
      set,
    ];
  }

  private settingRow(table: string, path: string, label: string): HTMLElement {
    const { desk } = this;
    const def = desk.settings.defaultOf(table, path)!;
    const value = desk.settings.get(table, path)!;
    const el = h('div', { class: 'desk-setting', title: `${path} (the game's: ${def})` });
    const undo = button('↺', () => desk.resetSettings(table, path), `Back to ${def}`);
    if (typeof def === 'boolean') {
      const box = h('input', { type: 'checkbox', checked: value as boolean, onchange: () => desk.setting(table, path, box.checked) });
      el.append(h('span', {}, label), h('span', {}), box, undo);
      this.settingEls.set(path, { row: el, range: null, box });
      return el;
    }
    const [min, max, step] = rangeFor(desk.table(table)!, path, def);
    const range = h('input', { type: 'range', min: Math.min(min, value as number), max: Math.max(max, value as number), step, value: value as number, oninput: () => desk.setting(table, path, Number(range.value)) });
    const box = h('input', { type: 'number', step, value: shown(value as number, step / 10), onchange: () => Number.isFinite(Number(box.value)) && box.value !== '' && desk.setting(table, path, Number(box.value)) });
    el.append(h('span', { title: label }, label), range, box, undo);
    this.settingEls.set(path, { row: el, range, box });
    return el;
  }

  /** The shown table's rows as the settings stand (after a change, a reset, a loaded session). */
  private syncSound(): void {
    const { desk } = this;
    if (this.tab === 'piece') return;
    const changed = new Set(desk.settings.changed(this.tab));
    for (const [path, { row, range, box }] of this.settingEls) {
      const value = desk.settings.get(this.tab, path)!;
      row.classList.toggle('changed', changed.has(path));
      if (typeof value === 'boolean') box.checked = value;
      else {
        if (range && document.activeElement !== range) {
          if (value < Number(range.min)) range.min = String(value);
          if (value > Number(range.max)) range.max = String(value);
          range.value = String(value);
        }
        if (document.activeElement !== box) box.value = shown(value, Number(range?.step ?? 0.01) / 10);
      }
    }
    for (const g of this.sound.querySelectorAll('details')) {
      const n = g.querySelectorAll('.desk-setting.changed').length;
      g.querySelector('summary i')!.textContent = n ? `${n} changed` : '';
    }
    const tabs = [...this.sound.querySelectorAll<HTMLElement>('.desk-tabs button')];
    desk.content.tables.forEach((t, i) => tabs[i + 1]?.classList.toggle('edited', desk.settings.changed(t.id).length > 0));
  }

  // Files, and what was changed.

  private async takeFiles(files: FileList | null): Promise<void> {
    for (const file of files ?? []) {
      try {
        if (/\.(json|zip)$/i.test(file.name)) {
          const dropped = /\.zip$/i.test(file.name) ? await this.desk.openBundle(new Uint8Array(await file.arrayBuffer())) : this.desk.load(await file.text());
          const lost = [...this.desk.missing];
          this.say(`${file.name} is open`, [
            ...(dropped.length ? [h('p', {}, 'These settings in it are no longer the game\'s, and were left out:'), h('ul', {}, ...dropped.map((d) => h('li', {}, d)))] : [h('p', {}, 'Everything it changed is on the desk.')]),
            ...(lost.length ? [h('p', { class: 'bad' }, 'Its recordings play these sound files, which are not in this browser. Drop them on the page:'), h('ul', { class: 'bad' }, ...lost.map((f) => h('li', {}, f)))] : []),
          ]);
        } else if (SOUND_FILE.test(file.name)) {
          const had = Object.values(this.desk.live.recordings ?? {}).some((r) => r.file === file.name);
          const name = await this.desk.takeRecording(file.name, new Uint8Array(await file.arrayBuffer()));
          const r = this.desk.live.recordings?.[name];
          this.tab = 'piece';
          this.drawSound();
          this.say(`${file.name}, a recording for ${this.desk.shipped.label}`, [
            h('p', {}, had ? 'It takes the place of the sound that recording had; its settings are kept.' : `It is on the stands as "${words(name)}", at the bottom of the score. Press Play to hear it with the piece.`),
            ...(r && !had
              ? [
                  h(
                    'ul',
                    {},
                    h('li', {}, `Read as ${r.bars} bar${r.bars > 1 ? 's' : ''} recorded at this piece's tempo (${+(r.tempo ?? this.desk.live.tempo).toFixed(2)}). If it was made at another tempo, or starts with silence, say so under "This piece", on the right: its row in the score shows its sound against the bar lines.`),
                    h('li', {}, 'It plays at every level until you choose on its row: the numbered switches are the levels, the lettered ones the themes (the siege tank, the last stand).'),
                    h('li', {}, 'It comes in and goes out with a fade, and a stinger can silence it ("Silences", on the stinger\'s heading).'),
                  ),
                ]
              : []),
          ]);
        } else {
          this.imported(file.name, this.desk.importMidi(new Uint8Array(await file.arrayBuffer()), file.name));
        }
      } catch (e) {
        this.say(`${file.name} couldn't be read`, [h('p', { class: 'bad' }, (e as Error).message)]);
      }
    }
  }

  private imported(file: string, { piece, read, taken, problems }: Imported<Voice>): void {
    const label = this.desk.content.pieces.find((p) => p.id === piece)!.label;
    const list = (title: string, items: readonly string[], bad = false) => (items.length ? [h('h3', {}, title), h('ul', bad ? { class: 'bad' } : {}, ...items.map((i) => h('li', {}, i)))] : []);
    const body: Node[] = [];
    if (!taken) {
      body.push(h('p', {}, 'Nothing was taken from the file, and the piece is as it was.'));
    } else if (!taken.taken.length && !taken.restored.length && read.tempo === undefined) {
      body.push(h('p', {}, 'The file has the same notes as the score: nothing changed.'));
    } else {
      body.push(h('p', {}, 'It is on the stands now. Press Play to hear it as the game plays it.'));
      if (read.tempo !== undefined) body.push(h('p', {}, `The file's tempo, ${read.tempo}, is the piece's now.`));
      body.push(
        ...list(
          'Now playing from the file',
          taken.taken.map((name) => {
            const p = read.parts.find((x) => x.name === name)!;
            if (p.was) return `${name}${p.revoiced ? ` (now on ${p.voice})` : ''}`;
            const from = p.track ? `, from the track "${p.track}"` : '';
            return p.kind === 'stinger' ? `${name} (new${from}: a part of that stinger, on ${p.voice}; its instrument and gain are on its row)` : `${name} (new, on ${p.voice}: its instrument, its gain, and the levels and themes it plays in are on its row)`;
          }),
        ),
        ...list('Back as the score has them', taken.restored),
      );
    }
    body.push(...list('Needs a person', [...read.problems, ...problems], true), ...list('Put right on the way in', read.tidied));
    if (read.missing.length) body.push(h('p', { class: 'hint' }, `${read.missing.length} of the score's parts have no track in the file, and are played as the score has them.`));
    this.say(`${file}, read as ${label}`, body);
  }

  private say(title: string, body: Node[]): void {
    this.dialog.replaceChildren(h('h2', {}, title), ...body, h('div', { class: 'desk-buttons' }, h('span', { class: 'end' }), button('Close', () => this.dialog.close())));
    if (!this.dialog.open) this.dialog.showModal();
  }

  private openChanges(): void {
    const { desk } = this;
    const open = h('input', { type: 'file', accept: '.json,application/json,.zip,application/zip', hidden: true, onchange: () => void this.takeFiles(open.files) });
    const notes = h('textarea', { placeholder: 'What a part should do that the files can\'t say: when a new part should play, what you were going for, what to listen for.', oninput: () => (desk.setNotes(notes.value), this.drawTop()) });
    notes.value = desk.session.notes;
    this.dialog.replaceChildren(
      h('h2', {}, 'What I changed'),
      h('p', { class: 'hint' }, 'Everything below is kept in this browser as you work. To send it, save everything: one archive with this list, the notes you brought in, the parts you changed, every setting you moved, and the recordings\' sound files.'),
      h('pre', {}, desk.report()),
      ...(desk.missing.size ? [h('p', { class: 'bad' }, `Not in this browser, so not in what is saved: ${[...desk.missing].join(', ')}. Drop ${desk.missing.size > 1 ? 'them' : 'it'} on the page first.`)] : []),
      h('label', { class: 'hint' }, 'A note to go with it'),
      notes,
      h(
        'div',
        { class: 'desk-buttons' },
        button(
          'Save everything to send',
          () => void desk.bundle().then((zip) => download(`${desk.content.slug}-sound-desk.zip`, zip as Uint8Array<ArrayBuffer>, 'application/zip')),
          `One archive: the session, this list as text, each changed piece as a MIDI file${filesOf(desk.session).length ? ', and the recordings\' sound files' : ''}. It opens on any desk, and holds all that is needed to put the changes into the game.`,
        ),
        button('Save the session alone', () => download(`${desk.content.slug}-sound-desk.json`, desk.file(), 'application/json'), 'The session as a small file, without the sound files its recordings play'),
        open,
        button('Open a saved file', () => open.click(), 'A session or an archive, in place of what is here'),
        button('Put everything back', () => {
          if (confirm('Every piece and every setting goes back to the game\'s own. Save a file first if you want to keep this.')) {
            desk.resetAll();
            this.dialog.close();
          }
        }),
        h('span', { class: 'end' }),
        button('Close', () => this.dialog.close()),
      ),
    );
    this.dialog.showModal();
  }

  // Every frame.

  private frame(): void {
    const { desk } = this;
    desk.frame();

    const level = desk.level();
    const share = (db: number) => `${Math.min(100, Math.max(0, ((db + 60) / 60) * 100))}%`;
    this.meterFill.style.width = level ? share(level.rms) : '0';
    this.meterPeak.style.left = level ? share(level.peak) : '0';
    this.meterFill.style.background = level && level.peak > -1 ? ALARM : '';
    if (this.heatNow) this.heatNow.style.width = `${desk.heatNow * 100}%`;

    const sounding = desk.sounding();
    const live = desk.playing || (sounding !== null && sounding.through < 1);
    const plan = live && sounding ? sounding.bar.plan : preview(desk.live, desk.heatNow, [...desk.present]);
    const lit = new Set(plan.layers.filter((l) => desk.sounds(l)));
    const stingers = live && sounding ? sounding.bar.plan.stingers : [];
    for (const s of stingers) desk.live.stingers[s.id]?.parts.forEach((_, i) => desk.sounds(`${s.id}.${i}`) && lit.add(`${s.id}.${i}`));

    // What the level or a theme would have playing that a theme or a stinger takes out, and why.
    const input = live && sounding ? sounding.bar.input : { heat: desk.heatNow, themes: [...desk.present] };
    const outs = new Map(outOf(desk.live, input, plan).map((o) => [o.part, o.why]));
    const key = `${[...lit].join(' ')}|${[...outs].join(' ')}`;
    if (key !== this.litKey) {
      this.litKey = key;
      for (const [name, el] of this.partEls) {
        el.classList.toggle('lit', lit.has(name));
        el.classList.toggle('out', outs.has(name));
        const label = el.querySelector<HTMLElement>('.name')!;
        label.dataset.title ??= label.title;
        label.title = `${label.dataset.title}${outs.has(name) ? `\nOut this bar: ${outs.get(name)}` : ''}`;
      }
    }
    const outText = outs.size ? ` Out: ${[...outs].map(([part, why]) => `${partWords(part).toLowerCase()}, ${why}`).join('; ')}.` : '';
    this.drawRoll(lit, live && sounding ? sounding : null);
    this.drawTime(sounding);

    if (live && sounding) {
      const { bar } = sounding;
      this.why.replaceChildren(
        explain(desk.live, bar.input, bar.plan),
        h('small', {}, `Bar ${bar.plan.bar + 1}, bar ${(bar.plan.bar % this.loop) + 1} of ${this.loop} in the loop, at ${Math.round(bar.pace * 100)}% of the written tempo${desk.script ? `. Scripted: ${desk.script.def.label}` : ''}.${outText}`),
      );
    } else {
      this.why.replaceChildren(`Stopped. At this heat the music would start at level ${plan.level}.`, h('small', {}, `The parts inked in are the ones it would play. Press Play, or the space bar.${outText}`));
    }
  }

  private drawRoll(lit: Set<string>, sounding: { bar: PlannedBar; through: number } | null): void {
    const g = this.roll.getContext('2d')!;
    const scale = window.devicePixelRatio || 1;
    const W = this.roll.width;
    const H = this.roll.height;
    if (!W || !H) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.drawImage(this.pencil, 0, 0);
    // What would play, pencilled a little darker when nothing is sounding; inked when it is.
    g.globalAlpha = sounding ? 1 : 0.55;
    for (const row of this.rows) {
      const name = row.kind === 'part' ? row.part.name : row.kind === 'recording' ? row.name : null;
      if (name !== null && lit.has(name)) g.drawImage(this.ink, 0, row.y * scale, W, row.height * scale, 0, row.y * scale, W, row.height * scale);
    }
    g.globalAlpha = 1;
    if (!sounding) return;

    g.setTransform(scale, 0, 0, scale, 0, 0);
    const cw = W / scale / this.columns;
    const column = (col: number, through: number, from: number, to: number) => {
      g.fillStyle = 'rgba(232, 176, 74, 0.09)';
      g.fillRect(col * cw, from, cw, to - from);
      g.fillStyle = BRASS;
      g.fillRect((col + through) * cw, from, 1.5, to - from);
    };
    const loopRows = this.rows.filter((r) => r.kind === 'part' && r.part.kind === 'layer');
    const lastLoop = loopRows.at(-1);
    if (lastLoop) column(sounding.bar.plan.bar % this.loop, sounding.through, 0, lastLoop.y + lastLoop.height);
    const taped = this.rows.filter((r) => r.kind === 'recording');
    if (taped.length) column(sounding.bar.plan.bar % this.loop, sounding.through, taped[0]!.y, taped.at(-1)!.y + taped.at(-1)!.height);
    for (const s of sounding.bar.plan.stingers) {
      const mine = this.rows.filter((r) => r.kind === 'part' && r.part.kind === 'stinger' && r.part.section === s.id);
      if (mine.length) column(s.bar, sounding.through, mine[0]!.y, mine.at(-1)!.y + mine.at(-1)!.height);
    }
  }

  /** The last bars: what was on the field, the heat against the levels' marks, and the level the director chose. */
  private drawTime(sounding: { bar: PlannedBar; through: number } | null): void {
    const { desk } = this;
    const piece = desk.live;
    const scale = window.devicePixelRatio || 1;
    const width = this.time.clientWidth;
    const height = this.time.clientHeight;
    if (!width) return;
    if (this.time.width !== Math.round(width * scale)) {
      this.time.width = Math.round(width * scale);
      this.time.height = Math.round(height * scale);
    }
    const g = this.time.getContext('2d')!;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    g.clearRect(0, 0, width, height);
    g.font = '11px "Avenir Next", "Segoe UI", sans-serif';
    g.textBaseline = 'middle';

    const left = 22;
    const cw = (width - left) / SEEN;
    const plotTop = 30;
    const plotBottom = 84;
    const y = (heat: number) => plotBottom - heat * (plotBottom - plotTop);
    const top = piece.levels.length - 1;

    g.fillStyle = '#0d100b';
    g.fillRect(left, plotTop, width - left, plotBottom - plotTop);
    piece.thresholds.forEach((t, i) => {
      g.fillStyle = RULE;
      for (let x = left; x < width; x += 6) g.fillRect(x, y(t), 3, 1);
      g.fillStyle = DIM;
      g.fillText(String(i + 1), 6, y(t));
    });
    g.fillStyle = DIM;
    g.fillText('heat', left + 4, plotTop - 8);
    g.fillText('level', left + 4, plotBottom + 9);

    const bars = desk.history.slice(-SEEN);
    const x0 = width - bars.length * cw;
    let themed = '';
    bars.forEach((bar, i) => {
      const x = x0 + i * cw;
      const { input, plan } = bar;
      // The loop comes round.
      if (plan.bar % this.loop === 0) {
        g.fillStyle = RULE;
        g.fillRect(Math.round(x), plotTop, 1, plotBottom - plotTop);
      }
      g.fillStyle = 'rgba(224, 105, 79, 0.28)';
      g.fillRect(x, y(input.heat), cw, plotBottom - y(input.heat));
      g.fillStyle = ALARM;
      g.fillRect(x, y(input.heat) - 1, cw, 2);

      const tallOf = (level: number) => 5 + (top ? (level / top) * 15 : 15);
      const tall = tallOf(plan.level);
      g.fillStyle = `rgba(232, 176, 74, ${0.3 + (top ? (plan.level / top) * 0.6 : 0.6)})`;
      if (plan.leaving.length) {
        // The level's last bar: its parts fade over the second half, down to the level below.
        g.beginPath();
        g.moveTo(x + 1, height);
        g.lineTo(x + 1, height - tall);
        g.lineTo(x + cw / 2, height - tall);
        g.lineTo(x + cw - 1, height - tallOf(plan.level - 1));
        g.lineTo(x + cw - 1, height);
        g.fill();
      } else {
        g.fillRect(x + 1, height - tall, cw - 2, tall);
      }
      if (cw >= 13) {
        g.fillStyle = '#17190f';
        g.textAlign = 'center';
        g.fillText(String(plan.level), x + cw / 2, height - tall / 2 + 0.5);
        g.textAlign = 'left';
      }

      const present = input.themes.filter((id) => piece.themes[id]).join(' + ');
      if (present) {
        g.fillStyle = COLOUR;
        g.fillRect(x, plotTop - 3, cw, 2);
        if (present !== themed) g.fillText(present.split(' + ').map(words).join(' + '), x + 2, plotTop + 9);
      }
      themed = present;
      for (const s of plan.stingers) {
        if (s.bar !== 0) continue;
        g.fillStyle = BONE;
        g.beginPath();
        g.moveTo(x, 4);
        g.lineTo(x + 7, 8);
        g.lineTo(x, 12);
        g.fill();
        g.fillText(words(s.id), x + 10, 8);
      }
    });

    // The heat as it is this moment, at the right edge, and where the music is.
    g.fillStyle = BONE;
    g.fillRect(width - 3, y(desk.heatNow) - 3, 3, 6);
    if (sounding) {
      const at = bars.indexOf(sounding.bar);
      if (at >= 0) {
        g.fillStyle = BRASS;
        g.fillRect(x0 + (at + sounding.through) * cw, plotTop - 6, 1.5, height - plotTop + 6);
      }
    }
  }
}
