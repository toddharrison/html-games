# 13. The bot and pinned seeds

Tools only, in Node: none of it ships. The bot plays as a player's clicks would and reports; its numbers are reported, not acted on (SPEC 18.9).

## Pinned seeds
`M0 · uncommitted · playtest: n/a` · SPEC 18.10

A seed that the bot, a scene, or a test needs for what its deal offers is named by a pin, never written bare.
- `src/tools/pins.ts` `PINS`: name → the seed the last repin found, each with a line saying what it offers. `Pin` is a pin's name.
- `src/tools/pinRules.ts` `PIN_RULES`: each pin's rule, `{ from, holds(seed) }`; `holds` says why a seed fails, or null. A rule reads what a seed offers through the laws and the state a new game makes. `cabinet(s)` gives the cabinet's cores by principle and its modifiers, in stock order (the report uses it too).
- **The bot's pins (the scenes' five are in the same files: [08-playtest-kit.md](08-playtest-kit.md)):** `scaleCores` (all three cores read by the scale), `eyeCore` (haste, slow, heat, or freeze: the eye sees them from 3 steps), `temperCore` (enrage or pacify), `swapCore`, `harmCore` (wither or spark), `mendCore`, `stillCore` (set, drain, or hide), `amplify`, `invert`, `watchedMod` (delay, fix, or fade). Each searches its own prefix (`scale-1`, `scale-2`, ...), so no two share a seed.
- `npm run repin [-- <pin...>] [--check] [--max N]` (`scripts/repin.ts`): asks every rule of its pin; where one fails, tries `<from>-1` upward (500 at most) and rewrites the seed in `pins.ts`. `--check` changes nothing and exits non-zero on a failed rule. One loop, no workers: a rule is a new game, a few milliseconds.
- `tests/pins.test.ts`: every pin has a rule and satisfies it.
- **Gotcha:** a rule that plays (a scene, the bot) belongs in `pinRules.ts` as well; `holds` may throw, and repin reads a throw as a failure.

## The bot
`M0 · uncommitted · playtest: n/a` · SPEC 18.9, 11.5, 11.6, 4.6

`src/tools/bot.ts` `playBot(seed, { mode, policy, days })` → `BotRun`; `drive(p, o)` plays a `player` (`tools/play.ts`) to the end (exported for the laws test). Only commands, recorded by the player: `goto` (with `use` for the workbench, the console, and the bed), the sheets' commands, `dial` and `fire` from the hand. It never writes state, so `replay(setup, recorded, tick)` gives the run's hash.
- **Learning** reads only `known` and what the screens may read ([05-hook.md](05-hook.md) "What the screens may read"); a kind's principle or modifier only once inked. **Told** is handed `laws.cores` and `laws.mods` once at the start (`handed`); it never reads `laws.flaws`, so it meets every flaw. Told uses them to: start each kind of subject at the dose its sign needs (the eye's threshold plus what the body loses, at most 3; damp 3, amplify 1); skip mend and kin (nothing to see in M0); try the applicant only where the eye can see the sign from the hand; test amplify and damp on a core the scale reads; watch only delay, fix, and fade; fire at a body only a device that stops or harms it.
- **The plan, both modes:** every core kind in the cabinet with a bare ray, in stock order; then every modifier kind on a ray of an inked core (learning: one the scale reads if it has one). For a kind: the boar first until it has shown the sign, then the rats (the least tried), then (a riskier trial) the applicant if the boar can't show it; then more sightings until the page inks. A kind of subject that shows nothing twice at a dose (the applicant once) is tried a dose higher, then given up. Learning starts a core at 2 on rats and 1 elsewhere, a modifier at 1. A kind is given up after 10 trials (a modifier 8), 30 steps toward a trial with none run, or when no subject can show it. A modifier trial that showed nothing is watched at the console until it signs, the subject goes back, or bedtime (learning always; told for delay, fix, fade).
- **Devices** go through the bench: anything else in hand is set down, the mount emptied, the wanted device picked up or built (taking apart one on the bench for a kind the cabinet lacks), mounted. Short of charges: an hour's recharge first.
- **Policies** gate the riskier uses: the boar above dose 1, a trial on the applicant, and firing at a body that goes for the applicant. `careful`: every kind of the device inked, and its page shows 5 trials and no flaw. `bold`: each of its kinds inked or has shown a sign. `reckless`: always.
- **The day:** to bed at 22:00 (or badly hurt), up at 06:00; no fever begun after 20:00, nothing begun after 21:00. Down, asleep, or swapped (the player in another body), it waits. A body whose mind goes for the applicant (`foeOf`): fire at it if allowed, else climb to half way up the highest ladder (the boar doesn't climb) and wait there.
- **Endings** (`Ended`): `killed` (`GameState.ending`), `stuck` (no station reached for a game day: grown, shrunk, or walled in), `going` at the day limit. `BOT_DAYS` 10 *(provisional)*.
- `BotRun`: `ended`, `tick`, `hash`, `recorded`, `cabinet`, `inked` (as, role, day, the trials that counted by kind of subject up to the ink), `trials` by kind (a cell's `cell`), `rats` (dead, loose), `wrong` (breakouts and attacks on the applicant from the notebook's lines, kickbacks, swaps counted as the bot played).
- Tests (`tests/bot.test.ts`): two days learning and told inked a principle, the same hash twice, replayed to it; a learning run with every read of `laws` from `src/tools/` counted reads none and plays the same (told reads some); pooled runs equal serial ones on two pins. About a third of a second.

## `npm run bot` and the report
`M0 · uncommitted · playtest: n/a` · SPEC 18.9

`scripts/bot.ts`: every pin in `BOT_PINS` × learning, told × careful, bold, reckless (60 runs), on worker threads (`scripts/botPool.ts` `playBots`, `scripts/botWorker.ts`; the cores, at most 8). `--days D`, `--threads 1` (serial, in-process), `--check` (pooled, then serial; fails unless every run's hash and record and the report are identical). Writes `renders/bot/report.txt` (`src/tools/botReport.ts` `botReport`): per seed, each policy's learning and told runs one above the other (inked, day, trials by subject; rats spent; gone wrong; the ending); in sum, a learning column and a told column per policy and for all; by kind, the runs that inked it of those whose cabinet held it.
- About 0.6 s pooled, 2 s serial, here.
- **First numbers (10 days, reported, not tuned):** learning inked a principle in 30 of 30 runs, told 30 of 30, the first on day 1; principles a run 2.2 learning, 2.1 told; modifiers 1.0, 1.1. Ended killed 8, stuck 9, going 13 learning; 10, 6, 14 told. No rat died or got loose. Damp, fix, kin, mend, swap, haste, and shrink were never inked.
- **Gotcha:** a kickback of growth at the console grows the applicant past a person's size, and nothing at a station can be worked after: on `scaleCores` every run is stuck on day 2.
- **Gotcha:** damp shows its sign only where the inked core predicts 2 steps more than it gave; on the boar grown over 100 kg (a step lost) it can't, and the applicant has no scale, so damp rarely inks.
- **Gotcha:** the bot's own memory (doses, subjects a load refused) lives in `drive`, not the state: it is a function of the run, so a pooled run and a serial one agree.
