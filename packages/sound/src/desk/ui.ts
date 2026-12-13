// The sound desk's page (`openDesk`): the fight on the left (how hot it is, what is on the field, the
// game's own events), the score in the middle (every part of the piece as a row, the bar being played
// under a lit column, the parts the director has chosen inked in and the rest pencilled, and above it
// the last bars' heat and level), and every setting of the sound on the right.
//
// The page is drawn by hand on the DOM and two canvases; it reads the desk every frame for what moves
// with the music and redraws a panel only when the desk says that panel's content changed.

import { layout, LOOP, type Part } from '../music/exchange.ts';
import type { PlannedBar } from '../music/player.ts';
import type { Note } from '../music/score.ts';
import type { DeskContent, DeskControl, Family } from './content.ts';
import { Desk, type Change, type Imported } from './desk.ts';
import { isEmpty } from './session.ts';
import { STYLE } from './style.ts';
import { explain, partWords, preview, rangeFor, shown, words } from './view.ts';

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

type Row<Voice extends string> = { y: number; height: number } & ({ kind: 'head' } | { kind: 'group'; title: string; note: string; stinger?: string } | { kind: 'part'; part: Part<Voice> });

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
    const midi = h('input', { type: 'file', accept: '.mid,.midi,audio/midi', hidden: true, onchange: () => void this.takeFiles(midi.files).then(() => (midi.value = '')) });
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
        h('div', { class: 'desk-file' }, midi, button('Bring in a MIDI file', () => midi.click(), 'A piece exported from your DAW: it is read against the score and played here. You can also drop the file on the page.'), this.changesButton),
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
      h('h3', { title: 'How hot the fight is, from 0 to 1. The music climbs a level as soon as the heat reaches its mark, and comes down one level at a time after two cooler bars.' }, 'Heat'),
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
    this.rows = rows;

    this.partEls.clear();
    this.parts.replaceChildren(
      ...rows.map((row) => {
        if (row.kind === 'head') return h('div', { class: 'head' });
        if (row.kind === 'group') {
          const play = row.stinger !== undefined ? button('Play', () => desk.stinger(row.stinger!), 'On the next bar line while the piece plays, as the game would; alone when it is stopped') : null;
          return h('div', { class: 'group', title: row.note }, h('b', {}, row.title), h('span', {}, row.note), play);
        }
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
        const levels = h('span', { class: 'lv' });
        if (part.kind === 'layer') {
          piece.levels.forEach((ids, level) => {
            const b = h('button', { type: 'button', title: `Plays at level ${level}`, onclick: () => desk.editPart(name, { levels: piece.levels.flatMap((l, i) => (l.includes(name) !== (i === level) ? [i] : [])) }) }, String(level));
            if (ids.includes(name)) b.classList.add('on');
            levels.append(b);
          });
        }
        const undo = h('button', { type: 'button', class: 'undo', title: 'Back as the score has it', onclick: () => desk.resetPiece(name) }, '↺');
        const el = h('div', { class: 'desk-part' }, mute, solo, h('span', { class: 'name', title: `${name}: ${part.when}` }, partWords(name, this.groupOf(part).id)), voice, gain, gainOut, levels, undo);
        this.partEls.set(name, el);
        return el;
      }),
    );
    this.markParts();
    this.paintRoll();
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
      const e = desk.edit.parts?.[name];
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
      tab('piece', 'This piece', desk.edit.tempo !== undefined || desk.edit.thresholds !== undefined, 'Its tempo, and the heat at which each level begins'),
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
      h('p', { class: 'hint' }, `${desk.shipped.label}${desk.shipped.note ? `: ${desk.shipped.note}` : ''}. ${piece.beatsPerBar}/${piece.beatUnit ?? 4}, a loop of ${this.loop} bars. Each part's instrument, gain, and levels are on its row in the score.`),
      set,
      h(
        'div',
        { class: 'desk-buttons', style: 'margin-top: 12px' },
        button('Save it as a MIDI file', () => download(`${desk.pieceId}.mid`, desk.midi() as Uint8Array<ArrayBuffer>, 'audio/midi'), 'The piece as it stands here, laid out for a DAW: the loop, then each stinger'),
        button('Put this piece back', () => desk.resetPiece(), 'Its notes, voices, gains, levels, tempo, and thresholds as the game has them'),
      ),
      ...(desk.problems.length ? [h('h3', {}, 'Not played as asked'), h('ul', { class: 'hint' }, ...desk.problems.map((p) => h('li', {}, p)))] : []),
    ];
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
        if (/\.json$/i.test(file.name)) {
          const dropped = this.desk.load(await file.text());
          this.say(`${file.name} is open`, dropped.length ? [h('p', {}, 'These settings in it are no longer the game\'s, and were left out:'), h('ul', {}, ...dropped.map((d) => h('li', {}, d)))] : [h('p', {}, 'Everything it changed is on the desk.')]);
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
            return `${name}${!p.was ? ` (new, on ${p.voice}: give it a gain and its levels on its row)` : p.revoiced ? ` (now on ${p.voice})` : ''}`;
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
    const open = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: () => void this.takeFiles(open.files) });
    const notes = h('textarea', { placeholder: 'What a part should do that the files can\'t say: when a new part should play, what you were going for, what to listen for.', oninput: () => (desk.setNotes(notes.value), this.drawTop()) });
    notes.value = desk.session.notes;
    this.dialog.replaceChildren(
      h('h2', {}, 'What I changed'),
      h('p', { class: 'hint' }, 'Everything below is kept in this browser as you work. To send it, save it to a file: it holds the notes you brought in, the parts you changed, and every setting you moved.'),
      h('pre', {}, desk.report()),
      h('label', { class: 'hint' }, 'A note to go with it'),
      notes,
      h(
        'div',
        { class: 'desk-buttons' },
        button('Save to a file to send', () => download(`${desk.content.slug}-sound-desk.json`, desk.file(), 'application/json')),
        open,
        button('Open a saved file', () => open.click(), 'In place of what is here'),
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

    const key = [...lit].join(' ');
    if (key !== this.litKey) {
      this.litKey = key;
      for (const [name, el] of this.partEls) el.classList.toggle('lit', lit.has(name));
    }
    this.drawRoll(lit, live && sounding ? sounding : null);
    this.drawTime(sounding);

    if (live && sounding) {
      const { bar } = sounding;
      this.why.replaceChildren(
        explain(desk.live, bar.input, bar.plan),
        h('small', {}, `Bar ${bar.plan.bar + 1}, bar ${(bar.plan.bar % this.loop) + 1} of ${this.loop} in the loop, at ${Math.round(bar.pace * 100)}% of the written tempo${desk.script ? `. Scripted: ${desk.script.def.label}` : ''}`),
      );
    } else {
      this.why.replaceChildren(`Stopped. At this heat the music would start at level ${plan.level}.`, h('small', {}, 'The parts inked in are the ones it would play. Press Play, or the space bar.'));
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
      if (row.kind === 'part' && lit.has(row.part.name)) g.drawImage(this.ink, 0, row.y * scale, W, row.height * scale, 0, row.y * scale, W, row.height * scale);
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

      const tall = 5 + (top ? (plan.level / top) * 15 : 15);
      g.fillStyle = `rgba(232, 176, 74, ${0.3 + (top ? (plan.level / top) * 0.6 : 0.6)})`;
      g.fillRect(x + 1, height - tall, cw - 2, tall);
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
