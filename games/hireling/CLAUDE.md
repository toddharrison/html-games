# The Hireling

**The Hireling** *(working title)*: a roguelike RPG about the porter and torchbearer a party of adventurers hires for half a share. Follow them into the Deep, hold the light (which is also what their magic is drawn from), carry, map, obey or not, and come up to be paid, or alone, or not at all. What one hireling learns reaches the next only through the margins of a guidebook, the Companion, the house copy chained to the hirelings' table, rumour, chalk marks, and the bodies of those who went before. Turn-based, with running time a key away; about 30 minutes a run.

This game is in the html-games monorepo. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths in this file and in this game's docs are relative to `games/hireling/`.**

**It is not yet a workspace:** docs only, no `package.json`, so the repo's scripts and the site skip it. M0 makes it one (SPEC 14).

## Starting a session (read little, in this order)
1. **[docs/TODO.md](docs/TODO.md)**: the hand-off notes, then the open checklist.
2. **Only the spec sections the task names.** [docs/SPEC.md](docs/SPEC.md) is a one-screen index; don't read the whole spec.
3. Then the code, once there is some.

## Status
Spec draft 2, 2026-12-17. Nothing is built. The user said to go ahead with every provisional call: they are working calls, still open, each with a question in SPEC 16. M0's checklist is in docs/TODO.md.

## Source of truth
- **The spec** is the design. A decision made in conversation goes into the section file it changes and a dated row in `docs/spec/15-decisions.md`; open questions are in `docs/spec/16-questions.md` (the next is Q31).

## Rules that are easy to break
- **Originality (SPEC 3).** The guidebook homage is its voice only: no title pattern, lines, jokes, or numbers from the work it honours. No names or terms from the works SPEC 3.1 lists.
- **You are the help (SPEC 2.1).** No experience from kills; the hireling never becomes the party's best fighter.
- **Light is the key idea (SPEC 2.2, 9, 12.1, 13.7).** Nothing is drawn or known outside a light; what looks lit is lit, by the sim's light; the light on screen gets real care (shadows, glow round corners, reflections). Casters draw from the hireling's flame where it is, never take it.
- **Word needs a hand to carry it (SPEC 2.4, 11).** Nothing learned passes to a later hireling except by the house copy, the table, a mark, or the dead.
- **Machinery goes in packages (SPEC 13.8; the user's call).** What isn't this game's content (the light field and its WebGL layer, the turn clock, and the candidates SPEC 13.8 lists) is built general in `packages/`, with this game as its first user; the game keeps its numbers and rules.
- When code exists: Results May Vary's layers, determinism, and command rules (SPEC 13); storage keys start `hireling/`.

## Workflow
Follow the root [CLAUDE.md](../../CLAUDE.md): leave changes uncommitted and commit only when asked.
