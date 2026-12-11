# 6. The papers

The things the player handles, as paper over the cutaway (SPEC 19.5): the grant application, the workbench's sheet, the console's clipboard, and the lab notebook. They issue commands and show only what `known` and the hook's state hold (never the laws, `hook.effects`, or `hook.pending`).

## The grant application
`early look E7` · `uncommitted` · `playtest: pending` · SPEC 4.4, 3.4, 15.3

The title screen: the academy's form on a green desk blotter, typewritten, under the strip (the in-development notice stays). Two fields only: **1. Applicant** (typed; left blank, the registry's generated name is used) and **5. Reference number** (the seed, a fresh six digits each page load, typeable; emptied, it keeps the last one). The corner carries *Form RF-12. This printing: v0.1.0 abc1234*. **Submit** (or Enter) writes the signature on the line (the name in a hand, or a seeded scrawl if blank) and the form comes back **stamped REJECTED** in red at an angle, dated *Day 0* (the day before day 1), the applicant's name typed in, with the **reviewers' comments** on a second sheet: Reviewer 1 on the methods (3 lines), Reviewer 2 a rival in Zoology with one of SPEC 4.4's seven method comments, Reviewer 3 one line (4). Each signed *Professor/Dr {name}, {field}*. **Proceed regardless** starts the run (`onProceed({ seed, applicant })`, the applicant as typed); **Revise and resubmit** returns the form as it was.
- `ui/form.ts` `showForm`; `ui/papers/form.css`. `sim/grant.ts` `reviewsFor(seed)` → three `Review`s (`n`, `title`, `name`, `field`, `comment` key, `method` for Reviewer 2), all on the `grant` stream. `content/grant.ts`: `TITLES`, `FIELDS`, `APPLICANT_FIELD` (placeholder: Zoology, until the Discipline field), `REVIEWER1`, `METHODS` (SPEC 15.2's seven), `REVIEWER3`.
- `sim/names.ts` `personName(r)` (an initial and a two-syllable surname from `content/names.ts`, rerolled if `deny.ts` names it) and `applicantName(seed)` (on the `names` stream). The same reference number always gives the same reviewers and the same generated name.
- DOM hooks: `data-paper="form"` / `"rejected"`, `data-field="applicant" | "reference"`, `data-act="submit" | "proceed" | "revise"`.

## The papers over the cutaway
`early look E8` · `uncommitted` · `playtest: pending` · SPEC 19.2, 19.5, 18.5, 18.6

`ui/papers/index.ts`: `openPaper(kind, ctx, page?)`, `closePaper()`, `openPaperKind()`. One paper out at a time (opening another puts the first down). Put down with **Esc** or **a click outside** (a press and release that doesn't move, watched on the window in the capture phase, so the canvas plays no part); **dragged** by any part that isn't a control, and left where dragged for the page's life (the station sheets first lie at the right, the notebook in the middle). A paper looks at the state every 150 ms and redraws only when what it shows changes; work-left lines update in place. Every command button is disabled while paused (and while the scientist isn't at the station), with a line saying so; reading, turning pages, and pencilling go on. Buttons never take the keyboard's focus (Space is the pause), and no paper uses the digit keys (the speed's).

## The workbench's sheet
`early look E8` · `uncommitted` · `playtest: pending` · SPEC 10.1, 10.2

The cabinet's stock, each kind with a drawn swatch in its look's colour, by look, hum, and smell, its role and how many held. **Set as the core** (one) and **Add** / **Take out** modifiers (two at most, two of a kind only if two held); the form is the ray. **What the notebook predicts**: each part inked (in ink, its name) or "not established" (with the player's pencilled guess in pencil); only when every part is inked, the principle, its effect, steps at dose 1, 2, 3 before the subject takes any off, lasting or passing, delays, kin (`predict`). **Start the build** (`build`; the plan clears; devices lying on the bench don't stop it). The fever's work left and a bar, "Broken off" when the scientist is away. **On the bench**: every finished device lying there, each with its charges and its own **Take it up** (`pickup`, `data-device`; greyed with a line while the hands are full). The device in hand: **Recharge** (`recharge`) and its work left, and **Set it down on the bench** (`putdown`). A swap is: take the mounted device down at the console, set it down here, take the other up, mount it. `ui/papers/workbench.ts`.

## The console's clipboard
`early look E8` · `uncommitted` · `playtest: pending` · SPEC 11.1–11.3

The mount (**Mount Device N** from the hand, **Take it down**, fitting's work left), the subject (in the chamber and what the scale reads; **load** buttons by name, the rack's rats and the pen's animal), the **dose dial** 1, 2, 3 (the set one dark, raised, and marked *set*), While the mount is full and the hands hold another device, a line says it must be set down at the workbench first (the swap's first step). **Run the trial** (**Try again** once one has run; refused short of charges, with a line), its work left with the door sealed, **Release**, when it goes back by itself, and **the record**: the latest trial's lines with their time (`Day 1, 08:44. Trial 1. Rat 1. Device 1, dose 2. Mass 300 g → 600 g; larger.`). `ui/papers/console.ts`.

## The notebook
`early look E8` · `uncommitted` · `playtest: pending` · SPEC 11.4, 11.5, 19.1

A bound book open at one spread, its pages on tabs down the fore-edge (`data-page` on the tab and on the spread) and turned at the corners. N opens it (at the page last open), `window.rmv.paper('notebook', page)` at a page: `method`, `kind:<look id>`, `device:<n>`. `ui/papers/notebook.ts`, what it shows from `ui/papers/pages.ts` (pure, tested).
- **Method**, inked from the start: the ray, the dose, steps (SPEC 10.7's rules), the rule for ink; the theory: all 25 principles by group and all 10 modifiers, a box each, ticked and underlined when inked here.
- **A kind's page**: swatch, look, hum, smell, role, held, when first handled; **Seen**: each sign with its kinds of subject and pencil strokes in gates of five (never a number); the **margin** on the right page: *pencil a guess* opens the role's list (principles for a core, modifiers for a modifier), a pick is pencilled (*Shrink?*), a click on it rubs it out; once inked, *Established*, the name in large ink and its per-step effect, a wrong guess struck through and left (and no longer changeable).
- **A device's page**: built from (by look), the **blueprint** a line a part, each a seeded scribble in the fever's hand until its kind is inked, then "a violet crystal, at the core: Growth."; the first time a line is seen legible its scrawl fades as the letters come through (not with `?still=1`, the tour's held frame: there it is legible at once); when every line is legible, what it will do; its trials' lines with their time; flaws seen in tallies.
- **Guesses** are `pages.ts`'s, by reference number and kind, in memory for the page's life: never in `GameState`, never read by `sim/`.

## Tuning
None of the sim's. The papers' look: `LOOK_MS` 150 (`index.ts`), `SIGNING_MS` 1100 (`form.ts`), the CSS.

## Placeholders
- Only fields 1 and 5 of the form; no *Submit as printed*, no setup code; Reviewer 2's field is Zoology (`APPLICANT_FIELD`); Reviewer 1's comment comes from a short table, not the discipline and the plot. The last form is not remembered (a fresh reference each load, as SPEC 4.4 has it; saves are out of scope).
- One paper out at a time; the notebook has no free-words guess (SPEC 11.4 allows one), only Method's lists.

- **Gotcha:** an uninked blueprint line holds no text in the DOM: `deviceView` gives only its seed, and `scribble(seed)` draws from the seed alone (its width too). Don't add a `title`, `aria-label`, or hidden span with the line's words.
- **Gotcha:** the scribble's look comes from `makeRng(seed, 'scribble')`, UI randomness outside the sim's streams; the seed is `lineSeed(run, device, line)`.
- **Gotcha:** a paper redraws when its sheet's `sig` changes; anything a sheet shows must be in its `sig` (or updated by its `live`), or the paper goes stale.
- **Gotcha:** the papers take sim functions only from `sim/hook/notebook.ts` (`who`, `sayLine`, `sayPhrase`, `pageOf`, `inkedAs`) and `sim/hook/effect.ts` (`principleFor`, `rawSteps`), which import no laws; never from `chamber.ts`, `bench.ts`, or `index.ts`, which do.
- **Gotcha:** a station is looked up afresh each time by `scientist.at` (`fixtures.find` by id), never kept: a test gone wrong removes the fixture in the breached wall and renumbers those after it.
- **Gotcha:** the held frame reaches the notebook only through the address (`?still=1`): `window.rmv.still(true)` alone doesn't, as `PaperContext` carries no still.
