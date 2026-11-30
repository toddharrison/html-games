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
