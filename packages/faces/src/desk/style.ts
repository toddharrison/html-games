// The face desk's look: a working tool, plain and dense. Two columns of controls at the left, the face large at the
// right on the ground the game's faces are seen on.

export const STYLE = `
.fd {
  --plate: #16161a; --panel: #1d1d22; --well: #0f0f12; --rule: #33333b; --bone: #e4e2da; --dim: #9a978d;
  --on: #e8b04a; --no: #e0694f; --fault: #8fa2ff;
  position: fixed; inset: 0; display: grid; grid-template-columns: 330px 350px 1fr; grid-template-rows: auto 1fr;
  background: var(--plate); color: var(--bone); font: 12px/1.35 "Helvetica Neue", Arial, sans-serif; font-variant-numeric: tabular-nums;
}
.fd *, .fd *::before { box-sizing: border-box; }
.fd button, .fd select, .fd input, .fd textarea { font: inherit; color: inherit; }
.fd button { background: var(--panel); border: 1px solid var(--rule); border-radius: 3px; padding: 1px 6px; cursor: pointer; }
.fd button:hover { border-color: var(--on); }
.fd button.on { background: var(--on); border-color: var(--on); color: #18160f; }
.fd button.refused { border-color: var(--no); border-style: dashed; color: var(--no); }
.fd button.refused.on { background: var(--no); color: #18160f; border-style: solid; }
.fd select, .fd input[type=text], .fd textarea { background: var(--well); border: 1px solid var(--rule); border-radius: 3px; padding: 1px 4px; }
.fd textarea { width: 100%; resize: none; font: 11px/1.3 ui-monospace, Menlo, monospace; }
.fd input[type=range] { accent-color: var(--on); margin: 0; min-width: 0; }
.fd h1 { font-size: 15px; margin: 0; font-weight: 600; }
.fd h2 { font-size: 11px; margin: 8px 0 3px; color: var(--dim); font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
.fd .top { grid-column: 1 / -1; display: flex; gap: 14px; align-items: baseline; padding: 6px 12px; border-bottom: 1px solid var(--rule); background: var(--panel); }
.fd .top .who { color: var(--on); }
.fd .top .cost { margin-left: auto; color: var(--dim); }
.fd .col { min-height: 0; overflow-y: auto; padding: 2px 10px 10px; border-right: 1px solid var(--rule); }
.fd .row { display: flex; gap: 3px; align-items: center; flex-wrap: wrap; margin: 2px 0; }
.fd .row > .name.wide { width: auto; margin-right: 4px; }
.fd .row > .name { width: 62px; color: var(--dim); flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fd .slider { display: grid; grid-template-columns: 96px 1fr 62px; gap: 6px; align-items: center; margin: 2px 0; }
.fd .slider.measure { grid-template-columns: 170px 1fr 30px; }
.fd .slider .name { color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fd .slider output { text-align: right; }
.fd .states { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 6px; }
.fd .states label { display: grid; grid-template-columns: 50px 1fr; gap: 4px; align-items: center; color: var(--dim); }
.fd .states select { min-width: 0; width: 100%; color: var(--bone); }
.fd .dozen { display: grid; grid-template-columns: repeat(6, 1fr); gap: 3px; margin-top: 3px; }
.fd .dozen button { padding: 2px 0 0; display: flex; flex-direction: column; align-items: center; background: var(--ground); font-size: 10px; color: var(--dim); }
.fd button.picked { border-color: var(--on); outline: 2px solid var(--on); color: var(--on); }
.fd canvas { image-rendering: pixelated; display: block; }
.fd .swatches { display: flex; gap: 2px; flex-wrap: wrap; }
.fd .swatches label { display: flex; flex-direction: column; align-items: center; font: 10px/1 ui-monospace, Menlo, monospace; color: var(--dim); }
.fd .swatches label.changed { color: var(--on); }
.fd .swatches input { width: 20px; height: 18px; padding: 0; border: 1px solid var(--rule); background: none; cursor: pointer; }
.fd .said { font-size: 11px; color: var(--no); }
.fd .said:empty { display: none; }
.fd .face { min-height: 0; display: grid; grid-template-rows: auto auto 1fr; gap: 8px; padding: 10px 12px; background: var(--plate); }
.fd .pictures { display: flex; gap: 14px; align-items: flex-start; }
.fd .frame { background: var(--ground); padding: 6px; }
.fd .verdict p { margin: 0 0 2px; }
.fd .verdict .ok { color: #7ccf8a; }
.fd .verdict .no { color: var(--no); }
.fd .verdict .fault { color: var(--fault); }
.fd .note { color: var(--dim); font-size: 11px; }
`;
