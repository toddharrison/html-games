// The desk's look. A score page at night: instrument names down the margin in an engraver's italic,
// bar numbers across the top, each family of the orchestra in its own ink, and the bar being played
// under a lit column. Everything else is kept quiet around that.

export const STYLE = `
.desk {
  --plate: #12150f; --panel: #191d15; --well: #0d100b; --rule: #30362a; --rule-soft: #242a1f;
  --bone: #e3e6d6; --dim: #959b86; --faint: #636a57;
  --brass: #e8b04a; --strings: #72bfa9; --percussion: #d8cfb4; --colour: #b3a2e0; --alarm: #e0694f;
  --serif: "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif;
  --sans: "Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif;
  position: fixed; inset: 0; display: grid; grid-template-rows: auto 1fr; background: var(--plate); color: var(--bone);
  font: 13px/1.4 var(--sans); font-variant-numeric: tabular-nums;
}
.desk *, .desk *::before { box-sizing: border-box; }
.desk, .desk * { scrollbar-color: var(--rule) transparent; scrollbar-width: thin; }
.desk button, .desk select, .desk input, .desk textarea { font: inherit; color: inherit; }
.desk button { background: var(--panel); border: 1px solid var(--rule); border-radius: 3px; padding: 3px 9px; cursor: pointer; }
.desk button:hover { border-color: var(--brass); }
.desk button:disabled { opacity: .4; cursor: default; border-color: var(--rule); }
.desk button.on { background: var(--brass); border-color: var(--brass); color: #17190f; }
.desk :focus-visible { outline: 2px solid var(--brass); outline-offset: 1px; }
.desk select, .desk input[type=number], .desk input[type=search], .desk textarea { background: var(--well); border: 1px solid var(--rule); border-radius: 3px; padding: 2px 5px; }
.desk input[type=range] { accent-color: var(--brass); height: 16px; margin: 0; min-width: 0; }
.desk input[type=checkbox] { accent-color: var(--brass); }
.desk h1, .desk h2, .desk h3, .desk p { margin: 0; }
.desk h2 { font: italic 17px/1.2 var(--serif); font-weight: normal; color: var(--bone); margin-bottom: 8px; }
.desk h3 { font: 600 12px/1.3 var(--sans); color: var(--dim); margin: 14px 0 5px; }
.desk .hint { color: var(--dim); font-size: 12px; }

.desk-top { display: flex; align-items: center; gap: 18px; padding: 9px 16px; border-bottom: 1px solid var(--rule); background: var(--panel); flex-wrap: wrap; }
.desk-top h1 { font: italic 21px/1 var(--serif); font-weight: normal; }
.desk-top h1 span { color: var(--dim); font-size: 15px; margin-left: 8px; }
.desk-pieces { display: flex; gap: 2px; }
.desk-pieces button { border-radius: 0; border-color: transparent; border-bottom: 2px solid transparent; background: none; padding: 4px 10px; font: italic 15px/1.2 var(--serif); color: var(--dim); }
.desk-pieces button:hover { color: var(--bone); border-color: transparent; border-bottom-color: var(--rule); }
.desk-pieces button.on { background: none; color: var(--brass); border-color: transparent; border-bottom-color: var(--brass); }
.desk-pieces button.edited::after { content: "•"; margin-left: 4px; color: var(--brass); }
.desk-transport { display: flex; align-items: center; gap: 8px; }
.desk-transport .play { min-width: 74px; font-weight: 600; }
.desk-meter { width: 90px; height: 8px; background: var(--well); border: 1px solid var(--rule); position: relative; }
.desk-meter i { position: absolute; left: 0; top: 0; bottom: 0; background: var(--strings); }
.desk-meter b { position: absolute; top: -2px; bottom: -2px; width: 2px; background: var(--bone); }
.desk-file { margin-left: auto; display: flex; gap: 8px; align-items: center; }

.desk-main { display: grid; grid-template-columns: 272px minmax(520px, 1fr) 348px; min-height: 0; }
.desk-main > section { min-height: 0; overflow-y: auto; padding: 14px 16px 40px; }
.desk-fight { border-right: 1px solid var(--rule); }
.desk-sound { border-left: 1px solid var(--rule); }
@media (max-width: 1180px) {
  .desk { position: static; min-height: 100vh; }
  .desk-main { grid-template-columns: 1fr; }
  .desk-main > section { overflow: visible; border: 0; border-top: 1px solid var(--rule); }
}

.desk-row { display: flex; align-items: center; gap: 6px; margin: 4px 0; flex-wrap: wrap; }
.desk-row > label { color: var(--dim); }
.desk-slider { display: grid; grid-template-columns: 1fr 46px; gap: 6px; align-items: center; margin: 2px 0 4px; }
.desk-slider output { text-align: right; color: var(--bone); }
.desk-heat { position: relative; height: 22px; margin: 2px 0 0; }
.desk-heat .bar { position: absolute; left: 0; right: 0; top: 8px; height: 6px; background: var(--well); border: 1px solid var(--rule); }
.desk-heat .now { position: absolute; left: 0; top: 9px; height: 4px; background: var(--alarm); opacity: .85; }
.desk-heat .mark { position: absolute; top: 3px; bottom: 3px; width: 1px; background: var(--dim); }
.desk-heat .mark span { position: absolute; top: -9px; left: -3px; font-size: 10px; color: var(--dim); }
.desk-levels { display: flex; gap: 4px; align-items: center; }
.desk-levels button { min-width: 26px; padding: 2px 0; }
.desk-theme { display: grid; grid-template-columns: 1fr auto auto; gap: 6px; align-items: center; margin: 4px 0; }
.desk-theme .name { font: italic 14px/1.2 var(--serif); }
.desk-buttons { display: flex; flex-wrap: wrap; gap: 4px; }

.desk-score { display: flex; flex-direction: column; }
.desk-why { min-height: 36px; color: var(--bone); margin-bottom: 6px; }
.desk-why small { display: block; color: var(--dim); font-size: 12px; }
.desk-time { width: 100%; height: 118px; display: block; margin-bottom: 14px; }
.desk-grid { display: grid; grid-template-columns: 404px 1fr; position: relative; }
.desk-parts > div { height: 26px; display: flex; align-items: center; gap: 5px; padding-right: 8px; white-space: nowrap; }
.desk-parts > .head { height: 22px; }
.desk-parts > .group { height: 30px; align-items: flex-end; padding-bottom: 4px; color: var(--dim); font-size: 12px; border-bottom: 1px solid var(--rule-soft); }
.desk-parts > .group b { font: italic 14px/1.1 var(--serif); font-weight: normal; color: var(--bone); margin-right: 4px; }
.desk-parts > .group span { overflow: hidden; text-overflow: ellipsis; }
.desk-parts > .group button { margin-left: auto; padding: 0 8px; font-size: 12px; }
.desk-parts > .group button + button { margin-left: 0; }
.desk-part .name { font: italic 14px/1 var(--serif); flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; color: var(--dim); }
.desk-part.lit .name { color: var(--bone); }
.desk-part.off .name { text-decoration: line-through; color: var(--faint); }
.desk-part.out .name { color: var(--faint); text-decoration: underline dotted var(--dim); text-underline-offset: 3px; }
.desk-part.edited .name::after { content: " •"; color: var(--brass); font-style: normal; }
.desk-part .ms { width: 18px; padding: 0; height: 18px; line-height: 16px; font-size: 10px; text-align: center; color: var(--dim); }
.desk-part .ms.on { color: #17190f; }
.desk-part select { width: 74px; padding: 1px 2px; font-size: 12px; color: var(--dim); }
.desk-part input[type=range] { width: 58px; }
.desk-part output { width: 28px; text-align: right; font-size: 12px; color: var(--dim); }
.desk-part .lv { display: flex; gap: 1px; min-width: 50px; }
.desk-part .lv button { width: 12px; height: 16px; padding: 0; font-size: 9px; line-height: 14px; border-radius: 2px; color: var(--faint); }
.desk-part .lv button.th { width: 17px; margin-left: 1px; font-size: 8px; letter-spacing: -.3px; }
.desk-part.new .name::before { content: "new "; color: var(--brass); font: 10px/1 var(--sans, sans-serif); font-style: normal; text-transform: uppercase; letter-spacing: .5px; }
.desk-part .file { width: 74px; font-size: 11px; color: var(--faint); overflow: hidden; text-overflow: ellipsis; }
.desk-part .file.bad { color: var(--alarm); }
.desk-part.recording .undo { color: var(--dim); }
.desk-part .lv button.on { color: #17190f; }
.desk-part .undo { width: 18px; padding: 0; border: 0; background: none; color: var(--brass); }
.desk-part .undo[hidden] { display: block; visibility: hidden; }
.desk-roll { width: 100%; display: block; }

.desk-tabs { display: flex; flex-wrap: wrap; gap: 2px 10px; margin-bottom: 8px; border-bottom: 1px solid var(--rule); }
.desk-tabs button { background: none; border: 0; border-bottom: 2px solid transparent; border-radius: 0; padding: 3px 0 5px; color: var(--dim); }
.desk-tabs button.on { background: none; color: var(--brass); border-bottom-color: var(--brass); }
.desk-tabs button.edited::after { content: "•"; margin-left: 3px; color: var(--brass); }
.desk-find { display: flex; gap: 6px; margin: 8px 0; }
.desk-find input { flex: 1; min-width: 0; }
.desk-set details { border-bottom: 1px solid var(--rule-soft); }
.desk-set summary { cursor: pointer; padding: 5px 0; display: flex; align-items: center; gap: 6px; list-style: none; }
.desk-set summary::-webkit-details-marker { display: none; }
.desk-set summary::before { content: "+"; color: var(--faint); width: 10px; }
.desk-set details[open] > summary::before { content: "–"; }
.desk-set summary b { font: italic 14px/1.2 var(--serif); font-weight: normal; }
.desk-set summary i { font-style: normal; color: var(--brass); font-size: 12px; }
.desk-set summary button { margin-left: auto; padding: 0 8px; font-size: 12px; }
.desk-setting { display: grid; grid-template-columns: minmax(0, 1fr) 96px 62px 16px; gap: 6px; align-items: center; padding: 1px 0 1px 16px; }
.desk-setting span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dim); font-size: 12px; }
.desk-setting.changed span { color: var(--brass); }
.desk-setting input[type=number] { width: 100%; padding: 1px 3px; font-size: 12px; }
.desk-setting button { border: 0; background: none; padding: 0; color: var(--brass); visibility: hidden; }
.desk-setting.changed button { visibility: visible; }

.desk dialog { background: var(--panel); color: var(--bone); border: 1px solid var(--rule); border-radius: 4px; padding: 18px 20px; width: min(760px, 92vw); max-height: 88vh; }
.desk dialog::backdrop { background: rgba(5, 7, 4, .7); }
.desk dialog pre { background: var(--well); border: 1px solid var(--rule); padding: 10px 12px; max-height: 38vh; overflow: auto; font: 12px/1.45 ui-monospace, Menlo, Consolas, monospace; white-space: pre-wrap; margin: 8px 0 12px; }
.desk dialog textarea { width: 100%; min-height: 70px; resize: vertical; margin: 4px 0 12px; }
.desk dialog .desk-buttons { gap: 8px; }
.desk dialog .desk-buttons .end { margin-left: auto; }
.desk dialog ul { margin: 4px 0 10px; padding-left: 18px; }
.desk dialog li { margin: 2px 0; }
.desk dialog .bad { color: var(--alarm); }
.desk-silences-all { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 4px 18px; max-height: 56vh; overflow: auto; margin-bottom: 12px; }
.desk-silences h3 { display: flex; align-items: baseline; gap: 8px; margin: 8px 0 2px; }
.desk-silences h3 button { padding: 0 6px; font-size: 11px; }
.desk-silences label { display: block; font-size: 13px; }
.desk.dropping::after { content: "Drop a MIDI file or a recording to hear it, or a saved session to open it"; position: fixed; inset: 12px; border: 2px dashed var(--brass); background: rgba(18, 21, 15, .88); display: grid; place-items: center; font: italic 24px var(--serif); color: var(--brass); z-index: 5; pointer-events: none; }
`;
