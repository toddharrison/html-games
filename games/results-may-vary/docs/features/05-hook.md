# 5. The hook

In the sim only: the state the workbench and console sheets, the notebook's pages, and the drawn bodies show (those are [06-papers.md](06-papers.md) and [07-bodies-drawn.md](07-bodies-drawn.md)).

## Components and the deal
`early look E6` · `uncommitted` · `playtest: pending` · SPEC 10.2, 10.3, 18.6

A component is named only by look, hum, and smell ("a violet crystal; hums low; smells of pennies"). Cores hum, modifiers are silent, so the role is always known. Each seed deals, on the `laws` stream only: 8 of the 16 core looks, each with a principle, a hum (no two cores in a run share one), and a smell from its principle's group; 6 of the 12 modifier looks, each with a modifier and a smell from the modifiers' own 8 (which say nothing).
- `content/looks.ts`: `CORE_LOOKS` (16) and `MOD_LOOKS` (12), each `{ id, colour }` (the drawn colour; a device and its beam are its core's), `HUMS` (10), `CORE_SMELLS` by group, `MOD_SMELLS` (8), `isCoreLook`, `isModLook`. A component's **kind** is its look's id.
- `content/principles.ts`: all 25 (`PRINCIPLES`: group, opposite, lasting, `stepTicks`, `built`), `DEAL_COUNTS`, `PLOT_PRINCIPLES`. `content/modifiers.ts`: all 10 (`always`, `built`), `MODIFIERS_DEALT`.
- `sim/laws.ts`: `Laws` (`cores`: `{ look, principle, hum, smell }` ×8, body/matter/mind in that order; `mods`: `{ look, modifier, smell }` ×6, amplify and invert first; `flaws`: one per device, below), `dealLaws(seed, rng)`, `coreOf`, `modOf`.
- **The deck built** (everything else stays in content, flagged `built: false`, and Method still lists all 25 and 10):
  - body: growth, shrink, lighten, weigh, haste, slow (3 dealt);
  - matter: heat, freeze, set, drain, hide (3 dealt);
  - mind: enrage, pacify (both dealt every seed: **no spare**, so the mind group can be read by elimination until the puzzle box and the bell bring sharpen, dull, devotion, spite);
  - modifiers: amplify and invert always, and 4 of damp, delay, kin, fix, fade (widen, living only, matter only need the test wall and tank).
- **The fair deal's growth stand-in (a placeholder):** until plots exist, `PLOT_PRINCIPLES = ['growth']` stands in for the principles "the plot may be built on". If growth isn't drawn among the 3 body principles, it takes the place of a drawn one (rolled on `laws`), not added beside. Replaced by the plot's own principles at M5.
- **Heat and freeze do no harm yet** (harm waits for M0's harm item): they move body heat ±10 °C a step, freeze also speed −1 a step, nothing more.

## The stock
`early look E6` · `uncommitted` · `playtest: pending` · SPEC 4.5, 10.2

`startHook` (`sim/hook/index.ts`), after the deal, on `laws`: the cabinet gets 2 each of 3 core kinds (the growth core always, and 2 drawn from the other 7) and 3 modifier kinds (drawn from the 6): 12 components, and 40 parts. A device takes its components for good; trials don't use them up, so one bare core inks itself, and each modifier needs one more build. Every kind stocked is met: its page is open from tick 0. No way to get more in this build.

## The fever and devices
`early look E6` · `uncommitted` · `playtest: pending` · SPEC 10.1, 10.6, 10.8, 7.3, 7.4

- `sim/hook/bench.ts`. `build` (at the workbench; nothing under way there; one core kind and up to 2 modifier kinds, each held, two of one kind only if two are held; 4 parts): takes the components and parts at once and starts `hook.bench = { job: 'fever', core, mods, done, need: 600 }`. Work goes on only on ticks `scientist.at` is the workbench: walking away breaks it off, coming back resumes it with the work kept.
- Done: **Device N** (`n` = devices made + 1, never reused; also its id, as in `ScientistState.hand`) lies on the bench, 6 charges, `where: 'bench'`. Its flaw is dealt on `rng.fever` into `laws.flaws` (`{ device, flaw, odds }`): one of misfire, bang, echo, burnout, showing on 1 use in 4, 6, or 10. Its page opens in `known.devices`.
- **The bench holds any number of finished devices** (SPEC 7.4), and a build doesn't need it cleared. At the workbench: `{ c: 'pickup', device: n }` takes Device n lying there into the empty hand (`where: 'hand'`); `{ c: 'putdown' }` sets the device in hand down on it (`where: 'bench'`), refused while that device is being recharged there. Taking the mounted device down (`unmount`) still needs an empty hand, so a swap is: `unmount` at the console, walk to the bench, `putdown`, `pickup` the other, walk back, `mount`. `recharge` (at the bench, the device in hand, short of charges, the bench idle): `bench = { job: 'recharge', device, ... }`, 1 hour, then full.
- **Flaws** (a flaw only adds or stops): misfire (nothing lands, the charges spent; "The device did not fire."), bang (a line, no sound), echo (every landing again, the same, an hour after it landed; a flaw line, never a sign), burnout (after this use: `where: 'broken'`, its first modifier else its core ruined, the rest back in the cabinet). Each shown flaw seen is tallied on the device's page.

## The commands
Every one refused (changing nothing) away from its station. Workbench: `{ c: 'build', core: kind, mods: kind[] }`, `{ c: 'pickup', device: n }`, `{ c: 'putdown' }`, `{ c: 'recharge' }`. Console: `{ c: 'mount' }`, `{ c: 'unmount' }`, `{ c: 'load', body: id }`, `{ c: 'dose', n: 1 | 2 | 3 }`, `{ c: 'trial' }`, `{ c: 'release' }`.

## A trial
`early look E6` · `uncommitted` · `playtest: pending` · SPEC 10.7, 10.9, 11.1–11.3

- `sim/hook/chamber.ts`, all at the console (`scientist.at`), each refused away from it. `mount` (device in hand, the mount empty, no console job): in the mount at once, then 5 minutes fitting. `unmount` (the mount full, an empty hand, no job). `load` (a body in the `rack` or the `pen` whose box fits the chamber; no subject in, no job): 5 minutes, then it is **placed** in the chamber, centred on its floor (`place: 'chamber'`), where it came from kept in `chamber.home`. `dose` (1–3, a change, not during a trial). `trial` (mounted, a subject in, charges ≥ dose, no job): 20 minutes, the door sealed (`chamber.job.job === 'trial'`, from `job.start`), then it **fires at the end**: `hook.trials` gets Trial N (`firedAt` is the beam's tick) and the line is written. `release` (a subject in, no job): back where it came from at once. Console work, the trial included, goes on only while the scientist is at the console.
- **The effect** (`sim/hook/effect.ts`, SPEC 10.7 in order, whole numbers, rounding down): `principleFor` (odd inverts → opposite), `rawSteps` (dose + 2 a amplify − 2 a damp), `targetLoses` (body principle: 1 over 100 kg, 2 over 1,000 kg; mind: 1 on wits ≤ 2), `rollSpread` (on `trials`, one roll a use: −1 on 1 in 6, +1 on 1 in 6), `stepsOn` (clamped 0–6; kin a step less), then the flaw rolled on `trials`, then `land`: growth `mass × (2+k) ÷ 2`, shrink `× 2 ÷ (2+k)` (lasting; **they stack**); lighten/weigh `scaleMass` ÷/× (1+k), size unchanged; haste/slow speed ±k (0–10); heat/freeze heat ±100 tenths a step, freeze speed −k; set `heldFast` and drain `asleep` 20 minutes a step; hide `unseen`; enrage/pacify temper ±2k (0–10). Passing: 2 hours a step unless said. Fix makes passing lasting, fade lasting passing (2 h a step); they cancel. Delay: an hour each. Kin: every other body of the subject's species within 10 cells (the rack's rats). A principle not built (an inverted set, drain, or hide gives phase, spark, or beacon) lands nothing.
- Passing effects are kept in `hook.effects` (`Undo`: what each changed, to undo exactly; `scaleMass` and the three flags are worked out from all in force); delayed and echo landings in `hook.pending`. The body never carries a principle.
- **The line** (`known.lines`, `{ tick, trial, phrases }`; a phrase is `{ key, slots }`, a slot a number, a string, or a phrase; said by `sayLine`): "Trial 3. Rat 7. Device 2, dose 2. Mass 300 g → 600 g; larger." The scale reads `scaleMass` (grams under 10 kg, whole kilograms above), so growth and shrink read "larger"/"smaller", lighten and weigh "the same size". Eye-only signs in words ("It moved faster.", "Frost formed on it."), by `content/signs.ts`'s thresholds. **Steps** ("2 steps.") only where the scale reads and the core is inked. A sign neither reads: "No effect seen." Others of its kind, by eye: "5 others of its kind nearby changed too: larger."
- **Kept in and watched:** after a trial the subject may stay in up to 4 hours (`chamber.keptUntil`), then goes back by itself (a line says so). What happens later (a delayed landing, an echo, a passing effect wearing off, one staying past its time) is **seen only while the scientist is at the console** and the subject still in; the rack's rats by eye. "Seen again" (a change noticed on loading a subject later) is not built.

## The notebook's rule
`early look E6` · `uncommitted` · `playtest: pending` · SPEC 11.3–11.5, 18.6

- `sim/hook/notebook.ts` **imports nothing that reads the laws** (keep it so: the screens import it): `pageOf`, `inkedAs`, `tally(s, kind, sign | null, species)` (and ink if the rule is met), `inkingSign`, `inkedAs`, `loneUninked`, `signOwner`, `flawSeen`, `writeLine`, `who` (a body as a line names it), `sayPhrase`, `sayLine`, `INK_SIGHTINGS` 3, `INK_KINDS` 2. `meet` (a page opened: kind, role, hum, smell, tick met; it reads the deal) is in `sim/hook/index.ts`. `sim/hook/chamber.ts` still re-exports `who` for old imports; the screens should take it from `notebook.ts`.
- **Which trials count:** at firing, `trial.lone` is the device's one kind not yet inked (two of one kind are one unknown); null (none, or two or more) counts for no page. `trial.expect` is what the inked parts predict, from `known` alone.
- **A core's sign** is the principle's sign seen on the subject, turned back through inked inverts. **A modifier's sign** is what the inked parts don't predict: the opposite sign (invert); 2+ steps stronger/weaker where the scale reads (amplify, damp; one step is spread's); landed later than the inked delays say (delay); others of its kind changed with no inked kin (kin); a lasting effect seen to wear off (fade); a passing one seen still in force past the longest the inked parts allow, (steps + 1 for spread, or the scale's exact steps) × its step time (fix). One sign a trial; "no effect seen" tallied (as `sign: null`) only at the trial itself, and counts for nothing.
- **Ink:** one sign seen 3 times on at least 2 kinds of subject → `page.ink = { as, sign, tick }`, never undone. A device page's line is legible when its kind's page is inked (derived, not stored).

## A test gone wrong
`early look E6` · `uncommitted` · `playtest: pending` · SPEC 11.8 (first row only)

Checked whenever a landing or an ending changes a chamber subject's mass (a trial, a delayed landing, an echo, a faded growth or a shrink wearing off): if its `boxOf` no longer fits the `chamber` room's interior, it breaks out through the **weaker side wall**: the one with fewer solid cells between the chamber and open space, counted straight out at each of its rows (the thickest row counts); the wall holding the door is never the weaker (the door is sealed); west on a tie. That wall's cells at the chamber's rows open (`setCell`, so `rev` moves), the bottom one left as **rubble**. A fixture standing in one of those cells (the viewing window) **goes with the wall**: it leaves `s.fixtures`, and the fixtures after it are renumbered (id = place in the list), with `scientist.at` and the walk's `use` following; a station (a fixture with a use cell, the console) stays. The subject is placed outside on the first standable cell past the breach, facing away, `place: 'loose'`; the chamber is emptied and any console job cancelled; `clock.speed` 1, `clock.alarmAt` and `incidentAt` now; the notebook gets the incident's line ("Subject 1 (boar) exhibited sudden enlargement (est. 350%) and left through the west wall of the test chamber. The wall had been built to a lighter standard. Subject 1 (boar) is at large in the base. ..."). The ceiling isn't considered: every species built outgrows the chamber's width before its height.
- One amplified dose-3 growth on the 100 kg boar: 350 kg, 4 by 2, out (unless spread rolls a step weaker: 300 kg is 3 by 2, in). One plain dose-3 growth: 250 kg, 3 by 2, in; a second (over 100 kg now, 2 steps): 500 kg, out.

## What the screens may read
For the papers and the drawing (never `laws`; `tests/known-guard.test.ts`):
- `hook.stock` (kinds and counts: "how many held"), `hook.parts`; `hook.devices` (`n`, `core`, `mods` by kind, `charges`, `where`: bench, hand, mount, broken); `hook.bench` (the fever's `core`, `mods`, `done` of `need`; or a recharge); `hook.chamber` (`device`, `subject`, `home`, `dose`, `job` with `start`, `done`, `need`, `body`; `trial`; `keptUntil`); `hook.trials` (`n`, `device`, `subject`, `species`, `dose`, `firedAt`, `lone`, `expect`, `signed`).
- `known.kinds` (pages: `kind`, `role`, `hum`, `smell`, `met`, `tallies` `{ sign, species, n }`, `ink`), `known.devices` (`n`, `parts`, `trials`, `flaws` `{ flaw, n }`), `known.lines` (say with `sayLine`).
- Content: `CORE_LOOKS`/`MOD_LOOKS` (colours), `HUMS`, smells, `PRINCIPLES`/`MODIFIERS` (Method lists all 25 and 10), `PRINCIPLE_SIGNS`/`MODIFIER_SIGNS`/`eyeSees` (draw a body changed exactly where the eye would see it), `HOOK`. Text: `hook.look.*`, `hook.hum.*`, `hook.smell.*`, `hook.describe.core|modifier`, `hook.role.*`, `hook.principle.<p>[.effect]`, `hook.modifier.<m>[.effect]`, `hook.sign.<sign>` (tally labels; `hook.sign.none.core|modifier` for `sign: null`), `hook.kind.<species>`, `hook.flaw.<flaw>`, `hook.device`.
- **Not** `hook.effects` or `hook.pending`: they name the principle that landed and when it ends.
- Functions: from `sim/hook/notebook.ts` (`sayLine`, `sayPhrase`, `who`, `pageOf`, `inkedAs`) and `sim/hook/effect.ts` (`principleFor`, `rawSteps`), neither of which imports the laws; not from `chamber.ts`, `bench.ts`, or `index.ts`, which do.

## Tuning
`content/hook.ts` `HOOK` (all *(tuning)*): fever 600 ticks (2 h), recharge 300, mount and load 25 each, trial 100, kept in 1,200 (4 h), delay and echo 300, fade 600 a step, 6 charges, 4 parts a ray, 2 modifiers, 40 parts and 12 components at the start, 100 kg and 1,000 kg, wits 2, spread 1 in 6, 6 steps, kin 10 cells, 10 °C, temper 2. `content/principles.ts` `stepTicks` (600; set and drain 100). `content/flaws.ts` `FLAW_ODDS` 4, 6, 10.

## Placeholders
- **The deck** (25 → 13 built, 10 → 7) and **the fair deal's growth** (`PLOT_PRINCIPLES`), above.
- **One form**, the ray, mounted in the chamber; no device used from the hand.
- **The flaws:** one a device, from misfire, bang, echo, burnout; none extra for a broken-off fever (`content/flaws.ts`, `sim/hook/bench.ts`).
- **The first row of SPEC 11.8** only, and walls only (no ceiling), with no spans (SPEC 6.1).

- **Gotcha:** an inverted set, drain, or hide gives phase, spark, or beacon, which aren't built: such a device lands nothing ("No effect seen."). It never inks anything wrongly (no effect counts for nothing), but invert can't be found on those cores.
- **Gotcha:** kin can be tallied but never inked in this build: only rats have others of their kind near, and ink needs two kinds of subject.
- **Gotcha:** once the boar is loose it can't be loaded again (only `rack` or `pen` bodies load), so the second kind of subject is gone and no further kind can ink in that run.
- **Gotcha:** a rat grown in the rack by kin stays in the rack whatever its size; only a chamber subject breaks out.
- **Gotcha:** the trial fires on its last tick, inside that tick's step: `firedAt`, `incidentAt`, and `clock.alarmAt` are the tick before the one the state shows after stepping.
- **Gotcha:** an effect ends on the tick its time is up (`until <= tick`), before the stayed check and the four-hour return in the same tick.
- **Gotcha:** a breakout renumbers the fixtures after one it removes. A fixture id held across ticks outside `scientist.at` and the walk (a UI's or a scene's) must be looked up again by kind after an incident.
- **Gotcha:** watching needs `scientist.at` to be the console, which the scientist clears on any move: a delayed landing an hour on is seen only by standing there the hour.
