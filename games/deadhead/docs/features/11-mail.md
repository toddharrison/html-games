# Features: The mail (M5+)

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/mail.ts`; the design is [SPEC 7.6](../spec/07-work.md); the decisions are SPEC 20's mail block; open questions Q56-Q58.

## 87. State and tables
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 17.3, 17.5`
- Save schema 14 (older refused). `GameState.mail` (`Pigeonhole`: from, to, n sacks, t the oldest postmark), `mailContracts` (`MailContract`: id, post, from, to, retainer, since, out, back, missed), `postNames` (`{ post, n }`, sorted by post). `ship.mail` (`MailBag`: job, from, to, n, t, heard, hidden?). `Job.kind` `mail`, `Job.sacks`, `Job.mailContract`; tally `earned.mail`. Stream `mail`.
- `sim/mail.ts`: `postOf` (`g` + the owner's id, or `p` + a free port's), `postOfficeAt` (size 2+), `postName`, `moveName` (held to −100..100). `course.ts` `cargoTons` counts sacks by `mailTons` (a part-ton takes the ton).
- Numbers in `content/mail.ts` (`MAIL`), text in `content/text/mail.ts`. Tests: `tests/mail.test.ts`.
- Goldens `5c478e80` / `e2fee39c` (were `19d6bf63` / `d58e2269`: only the new fields and the `mail` stream differ).
