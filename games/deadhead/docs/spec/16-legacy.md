# 16. Legacy (New Game Plus, M5)

When a run ends, by any ending, it leaves a **legacy record**. The next run can build on it.

## 16.1 The record
Stored under `deadhead/legacy` (SPEC 17.5), one entry per finished run, newest first, capped at 10:
- the seed, mode, ending, and end date;
- the captain: name, background, and the run's log (SPEC 14.4);
- the ship: name, class, and its fate (flying, wrecked and where, repossessed, impounded);
- each crew member who served, with their state at the end;
- the sector's end state, compact enough to roll forward from (the latest run's only).

## 16.2 What carries over
| Carries | Never carries |
|---|---|
| **Unlocks:** ship classes to start in, captain backgrounds, sector options (a larger sector, harsher governments) | Money |
| **Stories** about past captains (SPEC 14.3) | Crew, as crew |
| **Rumours** grounded in what past captains did and left | Gear, cargo, standing |

Unlocks appear as new options on the setup form (SPEC 4.5). They are earned by what a run did, on a form no gentler than a preset, each with a stated condition: paying off a ship unlocks starting in the class above it; surviving a year, a new background; a run that ended in a cell, the lawyer's background. Phase 1 needs at least 6 unlocks; the list is content.

## 16.3 Two ways to start again
The player chooses when starting a run after the first:

**The same sector, years later.** The history simulation (SPEC 5.2) is run forward 10–30 years from the last run's end state, with that run's log added to the chronicle. The new captain starts in a sector that remembers:
- the old ship is where its fate left it: a wreck to salvage, a hull in someone else's hands, or rusting in an impound yard, with the last run written into her history (SPEC 8.11). The new captain may even start in her;
- old crew are older and still around, as hires, contacts, rivals, or the owner of a bar;
- old contacts remember the name, for better or worse; debts left unpaid have been sold on;
- governments, borders, and laws have moved on.

**A fresh sector.** A new seed. Only stories travel: bars in the new sector tell tales of the old captains, well inflated.

## 16.4 Rules
- The legacy never makes a new run easier in money or strength. It makes it wider (more ways to start) and richer (more that the sector knows).
- Rolling a sector forward is deterministic: the same legacy record and the same new seed give the same later sector.
- Clearing the legacy is offered in settings, with a confirmation.

## 16.5 As built at M5b (provisional, SPEC 20 2026-11-30 "made while building M5")
Numbers *(tuning)* in `src/content/legacy.ts`.
- **The register of captains** (`deadhead/legacy`, kept by the platform; the screen is the harbour office's ledger, from the form's *The register of captains*): at most 10 runs, newest first, each the captain, ship and class, mode, background, year and days in command, trips and jobs, the ship's fate (flying, back with the lender, held by the court, left drifting), the hands who served, the file's first line, the unlocks it earned; a run that flies on after a win and ends later replaces its own line. The latest run's sector and what rolling it on needs are kept beside it (without them if the store is too full). Cleared with a second click.
- **Unlocks (6):** the drifter's background (a command kept a year), the lawyer's (arrested or put away; a quiet word 20 points of trust sooner), the salvor's (three wrecks stripped; a quarter more from each), starting in a Bullock (a ship paid off), a crushing mortgage (paid off within 540 days: half as much again on paper and in the minimum), many pirates (a fight won: twice as often). Earned on a form no gentler than a preset (kind rates are gentler). Until earned they are not on the form. The Whippet stays open as built at M3.
- **The same sector, years later** (the form's Part F): the history's own yearly step (SPEC 5.2.3) run 10-30 years (the new seed's roll) on the last run's end state, after writing the run in (`captain.<ending>`, fame 2), the dead dead (`died.aboard`), her ship back with the lender, held by the court, or a derelict where she drifted, and unpaid loans sold on (`debtSold`); then the present made anew. Contacts of 50+ trust and those burned are remembered: flying the old ship, they meet the new captain 10 warmer or 10 colder. The same record and seed give the same sector.
- **A fresh sector:** the register's last five captains go on the form as tales; a quarter of the bar's stories are of them, grown all the way (step 3). In the same sector their chronicle entries are told like any other.
- A run in the same sector years later can't be replayed from its form alone (its sector came from the register); its save resumes as any other.
