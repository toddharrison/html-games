# 6. The papers

The things the player handles, as paper over the cutaway (SPEC 19.5): the grant application, the workbench's sheet, the console's clipboard, the lab notebook, the hand's tag, the cage tags, and the ending's file copy. They issue commands and show only what `known` and the hook's state hold (never the laws, `hook.effects`, or `hook.pending`).

## The grant application
`early look E7` · `2b25200` · `playtest: pending` · SPEC 4.4, 3.4, 15.3

The title screen: the academy's form on a green desk blotter, typewritten, under the strip (the in-development notice stays). Two fields only: **1. Applicant** (typed; left blank, the registry's generated name is used) and **5. Reference number** (the seed, a fresh six digits each page load, typeable; emptied, it keeps the last one). The corner carries *Form RF-12. This printing: v0.1.0 abc1234*. **Submit** (or Enter) writes the signature on the line (the name in a hand, or a seeded scrawl if blank; written a stroke at a time, below) and the form comes back **stamped REJECTED** in red at an angle, dated *Day 0* (the day before day 1), the applicant's name typed in, with the **reviewers' comments** on a second sheet: Reviewer 1 on the methods (3 lines), Reviewer 2 a rival in Zoology with one of SPEC 4.4's seven method comments, Reviewer 3 one line (4). Each signed *Professor/Dr {name}, {field}*. **Proceed regardless** starts the run (`onProceed({ seed, applicant })`, the applicant as typed); **Revise and resubmit** returns the form as it was.
- `ui/form.ts` `showForm`; `ui/papers/form.css`. `sim/grant.ts` `reviewsFor(seed)` → three `Review`s (`n`, `title`, `name`, `field`, `comment` key, `method` for Reviewer 2), all on the `grant` stream. `content/grant.ts`: `TITLES`, `FIELDS`, `APPLICANT_FIELD` (placeholder: Zoology, until the Discipline field), `REVIEWER1`, `METHODS` (SPEC 15.2's seven), `REVIEWER3`.
- `sim/names.ts` `personName(r)` (an initial and a two-syllable surname from `content/names.ts`, rerolled if `deny.ts` names it) and `applicantName(seed)` (on the `names` stream). The same reference number always gives the same reviewers and the same generated name.
- DOM hooks: `data-paper="form"` / `"rejected"`, `data-field="applicant" | "reference"`, `data-act="submit" | "proceed" | "revise"`.

## The signature
`M0` · `uncommitted` · `playtest: pending` · SPEC 4.4 (The signature, first playtest)

Written a stroke at a time, in order, as a pen would, when the form is submitted: a typed name letter by letter (each wiped on the way the pen goes, the pen lifted a little longer between words), a blank name's scrawl path by path (each drawn along its length at the pen's pace, a lift between). The pen's pace sets each stroke's time, the whole held to 1.8 s; the form goes in a quarter second after the last stroke. **Once written it stays written:** on the stamped copy, on the form returned for revision (on its line, the Submit button under it; resubmitted unchanged it isn't written again), and on the ending's file copy. Changing the name or the reference blanks the line, and the next Submit writes the new one. With `?still=1` (or reduced motion) it is complete at once.
- `ui/papers/draw.ts` `nameSignature(name)`, `scrawlSignature(seed)`: each stroke carries `--at` and `--for` (ms) and the signature `data-ms`; drawn written, playing the pen only with the class `writing` (`ui/papers/form.css`, `rf-write`, `rf-sign`). `PEN_SPEED` 0.55 px/ms, `PEN_LIFT` 90 ms, `LETTER_MS` 80, `SIGN_MAX_MS` 1800 *(tuning)*. `ui/form.ts` `signature(setup)` (written; the file copy's too), `FormOptions.still`; `SIGNED_MS` 250, `QUICK_MS` 150.
- **Gotcha:** a typed name's letters are inline blocks, so a script face loses its kerning between letters (the joins hold).

## The blotter: filed copies and the registry's note
`M0` · `uncommitted` · `playtest: pending` · SPEC 18.7, 4.7

On the blotter beside the form: a manila **folder of filed copies** (*Continue from a filed copy of earlier work*, `data-act="import"`); a click picks a file (`data-field="import"`, hidden). A run in it starts paused where it was filed, its guesses pencilled back, and is saved into the slot at once. A file refused, or a saved run the page could not take up at the start (another schema, another game, not a save, a store that couldn't be read), is said plainly on the **registry's note**, a typed slip clipped to the blotter's top corner (`save.*`'s lines). `showForm`'s `note` and `onFile(file)` (main.ts reads the file; `null` back means started).
- `ui/form.ts` (the sheets now in `.sheets`, the note and folder beside them; `head` and `signature` exported for the file copy); `ui/papers/form.css`. Text: `papers.blotter.*`.

## The ending's file copy
`M0` · `uncommitted` · `playtest: pending` · SPEC 4.6 (until the paper and the abstract, provisional, Q65)

When the run ends the clock stops at the tick it ended on (the page takes no tick after it: the strip's time is the file's), every paper and tag is put away, the save is deleted, and the camera holds on the scientist (their own body if it is the one that died, else the body they drive), centred, at 24 px a cell at least, for 3 real seconds (`HOLD_MS`, `HOLD_PPC` in `platform/app.ts` *(tuning)*). Then the application's **file copy** drops onto the screen: the form's head, the applicant and reference typed in, the signature, *File closed: Day 3, 14:20.*, *Last entry in the applicant's notebook:* and that line in the hand (or *The notebook was empty.*), and REJECTED struck through with **TERMINATED** (killed) or **WITHDRAWN** (fled) stamped over it, dated. **New application** opens a fresh form (the page reloads at its bare address). No summary, no confirmation.
- `ui/ending.ts` `endingView(s)` (pure: `stamp`, `applicant`, `reference`, `closed`, `last`), `showEnding(root, view, setup, version, onNew)`; `ui/papers/form.css` (`.file-copy`, `.stamps`). `data-paper="ending"`, `data-act="new"`. Text: `papers.ending.*`.
- **Withdrawn** (SPEC 4.6, provisional, Q65): `{ c: 'withdraw' }` (`sim/commands.ts`) sets `ending` `{ kind: 'fled', tick }` and lets go of the keys, the walk, and the station; refused once the run has ended, recorded and replayed like any other. Reached from the notebook's inside cover (below).
- **Gotcha:** `step` itself would go on after `ending` is set; the page's `tick()` refuses to (the loop and `rmv.advance` alike, and the frame's remaining ticks stop at it), and commands are dropped.
- Tests: `tests/ending.test.ts` (the view's lines from the state, withdrawing and its refusal and replay, the notebook below wits 4, the guesses through the save).

## The papers over the cutaway
`early look E8` · `2b25200` · `playtest: pending` · SPEC 19.2, 19.5, 18.5, 18.6

`ui/papers/index.ts`: `openPaper(kind, ctx, page?)`, `closePaper()`, `openPaperKind()`. One paper out at a time (opening another puts the first down). Put down with **Esc** or **a click outside** (a press and release that doesn't move, watched on the window in the capture phase, so the canvas plays no part); **dragged** by any part that isn't a control, and left where dragged for the page's life (the station sheets first lie at the right, the notebook in the middle). A paper looks at the state every 150 ms and redraws only when what it shows changes; work-left lines update in place. Every command button is disabled while paused (and while the scientist isn't at the station), with a line saying so; reading, turning pages, and pencilling go on. Buttons never take the keyboard's focus (Space is the pause), and no paper uses the digit keys (the speed's).

## The workbench's sheet
`early look E8` · `2b25200` · `playtest: pending` · SPEC 10.1, 10.2

The cabinet's stock, each kind with a drawn swatch in its look's colour, by look, hum, and smell, its role and how many held. **Set as the core** (one) and **Add** / **Take out** modifiers (two at most, two of a kind only if two held); the form is the ray. **What the notebook predicts**: each part inked (in ink, its name) or "not established" (with the player's pencilled guess in pencil); only when every part is inked, the principle, its effect, steps at dose 1, 2, 3 before the subject takes any off, lasting or passing, delays, kin (`predict`). **Start the build** (`build`; the plan clears; devices lying on the bench don't stop it). The fever's work left and a bar, "Broken off" when the scientist is away. **On the bench**: every finished device lying there, each with its charges and its own **Take it up** (`pickup`, `data-device`; greyed with a line while the hands are full). The device in hand: **Recharge** (`recharge`) and its work left, and **Set it down on the bench** (`putdown`). A swap is: take the mounted device down at the console, set it down here, take the other up, mount it. `ui/papers/workbench.ts`.

## The console's clipboard
`early look E8` · `2b25200` · `playtest: pending` · SPEC 11.1–11.3

The mount (**Mount Device N** from the hand, **Take it down**, fitting's work left), the subject (in the chamber and what the scale reads; **load** buttons by name, the rack's rats and the pen's animal), the **dose dial** 1, 2, 3 (the set one dark, raised, and marked *set*), While the mount is full and the hands hold another device, a line says it must be set down at the workbench first (the swap's first step). **Run the trial** (**Try again** once one has run; refused short of charges, with a line), its work left with the door sealed, **Release**, when it goes back by itself, and **the record**: the latest trial's lines with their time (`Day 1, 08:44. Trial 1. Rat 1. Device 1, dose 2. Mass 300 g → 600 g; larger.`). `ui/papers/console.ts`.

## The notebook
`early look E8` · `2b25200` · `playtest: pending` · SPEC 11.4, 11.5, 19.1

A bound book open at one spread, its pages on tabs down the fore-edge (`data-page` on the tab and on the spread) and turned at the corners. N opens it (at the page last open), `window.rmv.paper('notebook', page)` at a page: `cover`, `method`, `kind:<look id>`, `device:<n>`. `ui/papers/notebook.ts`, what it shows from `ui/papers/pages.ts` (pure, tested).
- **The inside cover** (`M0` · `uncommitted` · `playtest: pending` · SPEC 18.7, 4.6), the first tab: on the endpaper a bookplate (*Laboratory notebook of* the applicant, the reference), then two pasted-in lines in the hand: *A fair copy of the work to date, to be filed away.* (`data-act="file"`: the save offered as a file, `results-may-vary-<seed>-day-<n>.json`, through `PaperContext.fileCopy`; then *A fair copy was filed. Day 1, 06:16.*) and *Withdraw the application.* (`data-act="withdraw"`), which asks once, *Withdraw the application, and end the work here?*, with **Withdraw** (`withdraw-yes`: the `withdraw` command) and **Carry on** (`withdraw-no`). **Paused**, the paused line shows and Withdraw is disabled (a command); filing a copy works paused. The facing leaf: the contents, each page a line that turns to it. Text: `papers.cover.*`.
- **Swapped below wits 4** (SPEC 7.7): N doesn't open it (a slip says *The notebook was opened. Its pages meant nothing.*), and an open one is put away (`canRead`, `READS_AT` 4, in `pages.ts`). Reads the driven body's wits, so the scientist's mind in a rat (wits 8) reads it.
- **Method**, inked from the start: the ray, the dose, steps (SPEC 10.7's rules), the rule for ink; the theory: all 25 principles by group and all 10 modifiers, a box each, ticked and underlined when inked here.
- **A kind's page**: swatch, look, hum, smell, role, held, when first handled; **Seen**: each sign with its kinds of subject and pencil strokes in gates of five (never a number); the **margin** on the right page: *pencil a guess* opens the role's list (principles for a core, modifiers for a modifier), a pick is pencilled (*Shrink?*), a click on it rubs it out; once inked, *Established*, the name in large ink and its per-step effect, a wrong guess struck through and left (and no longer changeable).
- **A device's page**: built from (by look), the **blueprint** a line a part, each a seeded scribble in the fever's hand until its kind is inked, then "a violet crystal, at the core: Growth."; the first time a line is seen legible its scrawl fades as the letters come through (not with `?still=1`, the tour's held frame: there it is legible at once); when every line is legible, what it will do; its trials' lines with their time; flaws seen in tallies.
- **Guesses** are `pages.ts`'s, by reference number and kind: never in `GameState`, never read by `sim/`. They ride in the save (`guessesOf(run)` into it, `setGuesses(run, g)` from it, M0).

## The hand's tag
`M0` · `uncommitted` · `playtest: pending` · SPEC 19.3, 7.4 (provisional, Q65)

A manila tag tied on with string at the foot of the screen, in the papers' look, shown while something is in hand (or a take is under way). A device: **DEVICE 2** typed, its core's swatch and look in the hand (*a pink geode*), **CHARGES** as six pips (filled for each charge), **DIAL 1 2 3** (the set one dark; a click sends `dial`), and **Set down** (`drop`). A body: its name (*RAT 2*) and Set down. While the hands work, what they do (*Turning the dial.*, *Taking aim.*) and a bar. Buttons are disabled while paused or while the hands work, and never take the keys' focus. **It is the driven body's hand:** swapped into a body with no hands (not the upright plan) the tag is put away, though the sim still keeps what was held in `scientist.hand` (`where: 'hand'`, on no body, not dropped; no command can use it, `canAct`), and it shows again once back in a body with hands. **Nothing on it says what the device does**: not its principle or modifiers, inked or not (tested).
- `ui/handTag.ts` `handTag(s)` (pure: `device` with `n`, `core`, `look`, `pips`, `dial`, `job`; `body` with `name`; `empty` with `job`; or null), `makeHandTag(root, send)`; styles in `ui/page.css`. `data-tag="hand"`, `data-act="dial"` (`data-dial`), `data-act="drop"`. Text: `papers.hand.*`.

## Cage tags
`M0` · `uncommitted` · `playtest: pending` · SPEC 8.1, 8.5, 19.4, 19.5 row 5

A manila tag of the same family hung beside its cage, its string to the cage's side (left of the cage if there is no room on the right): the **rat rack** (an entry for each rat in it), the **pen** (its animal), and the **test chamber's subject**. Shown while the pointer is over the cage (the rack, a body in the pen or the pen itself, the subject; the hover name gives way to it), and pinned by a click there that does nothing else (put away by Esc or the next click on the cutaway). Each entry: the printed part typed in capitals, *RAT 1. BASE: LAB RAT. IN: DAY 1.*; then in the hand its temper and nerve in the tender's words (*Placid. Bolts.*), its harm in words (*Unhurt.* … *Dead.*), *Weighed 450 g.* once a trial weighed it, and the last three of what was seen of it (*Day 1, 08:39. Trial 1: Mass 300 g → 450 g; larger.*). A dead body's printed line is struck through and its harm reads *Dead.*
- **What has been seen** *(provisional)*: the notebook's lines on trials it was the subject of, only the phrases about the subject itself (`hook.obs.*` but kin, `hook.eye.*`); never a flaw's line or others of its kind. **The mass**: on the chamber's scale now with a trial run on it, what the scale reads; else the last mass a chamber trial's line wrote of it; else none (a trial with no change writes no mass, so a rat tried with nothing seen shows none once released). Never a number nobody measured (tested: a growth by eye leaves no figure).
- **Temper and nerve in words** *(provisional)*: SPEC 8.5 gives the words; the bands 0–3, 4–6, 7–10 are those `sim/minds.ts` acts on. They read the body's numbers now, as a keeper sees it behave: a temper changed by a device unwatched shows on the tag as the animal's manner.
- **The day it came** *(provisional)*: every body in M0 came with the base, so *day 1*.
- `ui/cageTag.ts` `tagEntry(s, b)`, `cageTag(s, cage)` (pure), `makeCageTag(root)` (`pin`, `update`); the cages in `render/overlay.ts` (`Cage`, `cageOf`, `cageAt`, `caged`, `cageRect`). `window.rmv.tag(body)` pins the tag of that body's cage (null puts it away), for scenes and the tour. `data-tag="cage"`, `data-cage`, an entry's `data-body`. Text: `papers.tag.*`.
- Tests: `tests/tags.test.ts` (the hand's tag, the cage tags, and what a click does with the hand).

## Slips
`M0` · `uncommitted` · `playtest: pending` · SPEC 18.7

`ui/slip.ts` `makeSlip(root)`: a typed slip dropped at the top of the cutaway for 8 s (a click puts it away), never on the strip: a save the browser refused (`save.failed`), a finished run that couldn't be cleared (`save.notCleared`), the notebook unreadable.

## Tuning
None of the sim's. The papers' look: `LOOK_MS` 150 (`index.ts`), the signature's pen (above), `SEEN_LINES` 3 (`cageTag.ts`), `SLIP_MS` 8000 (`slip.ts`), the ending's hold `HOLD_MS` 3000 and `HOLD_PPC` 24 (`platform/app.ts`), the CSS.

## Placeholders
- Only fields 1 and 5 of the form; no *Submit as printed*, no setup code; Reviewer 2's field is Zoology (`APPLICANT_FIELD`); Reviewer 1's comment comes from a short table, not the discipline and the plot. The last form is not remembered (a fresh reference each load, as SPEC 4.4 has it).
- The ending's file copy stands in for the final front page and the abstract (M4, M5); no record of programmes is written (SPEC 17.7). Withdrawing stands in for the escape craft.
- One paper out at a time; the notebook has no free-words guess (SPEC 11.4 allows one), only Method's lists.

- **Gotcha:** an uninked blueprint line holds no text in the DOM: `deviceView` gives only its seed, and `scribble(seed)` draws from the seed alone (its width too). Don't add a `title`, `aria-label`, or hidden span with the line's words.
- **Gotcha:** the scribble's look comes from `makeRng(seed, 'scribble')`, UI randomness outside the sim's streams; the seed is `lineSeed(run, device, line)`.
- **Gotcha:** a paper redraws when its sheet's `sig` changes; anything a sheet shows must be in its `sig` (or updated by its `live`), or the paper goes stale.
- **Gotcha:** the papers take sim functions only from `sim/hook/notebook.ts` (`who`, `sayLine`, `sayPhrase`, `pageOf`, `inkedAs`) and `sim/hook/effect.ts` (`principleFor`, `rawSteps`), which import no laws; never from `chamber.ts`, `bench.ts`, or `index.ts`, which do.
- **Gotcha:** a station is looked up afresh each time by `scientist.at` (`fixtureBy`), never kept: a test gone wrong removes the fixture in the breached wall, and its id then finds nothing.
- **Gotcha:** the held frame reaches the notebook only through the address (`?still=1`): `window.rmv.still(true)` alone doesn't, as `PaperContext` carries no still.
