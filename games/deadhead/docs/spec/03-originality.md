# 3. Originality

Deadhead is an original game in the space-western, tramp-freighter genre. The repo rule applies: homages are fine; recreating a specific existing work's name, characters, art, or terminology isn't. The works the game is closest to, and so must stay clear of, are the television series *Firefly* and the film *Serenity*; *Star Wars*; the tabletop game *Traveller*; and the video games *FTL: Faster Than Light* and *Elite*.

## 3.1 What the game may take
Genre furniture that belongs to nobody: a mortgaged freighter, a small crew, smuggling, customs inspections, pirates, a frontier with thin law, worn technology, a dry sense of humour.

## 3.2 What it may not take
- **Names and people.** No character, ship, world, faction, company, or species name from any of those works, and no character who is one of theirs with the name changed.
- **Coined terms and slang.** None of their invented words, oaths, or catchphrases. The sector's slang is the game's own and sparing.
- **Signature devices.** No mixing of English with Chinese phrases as the setting's voice. No feral raiders who mutilate and eat people: pirates here are people with reasons. No fixed backstory of a lost war of independence with the captain as its bitter veteran: wars come from the generated history (SPEC 5.2), and a captain's part in one comes from the chronicle.
- **Looks.** No ship that reads as a specific ship from those works (silhouette, engine arrangement, cockpit). The look takes a mood (worn, patched, lived-in), not designs.
- **Rules and screens.** No copying another game's specific systems vocabulary or screen layouts. Fighting a ship from its interior is a genre; a particular game's power bars, room icons, and terms are not ours to use.

## 3.3 Generated names
Sector generation names governments, worlds, people, and ships from the game's own syllable tables and templates (SPEC 5.6). The generator carries a deny list so it can't produce a banned name by chance, and government names never use the bare words in the test's list of faction terms.

## 3.4 The test
`tests/originality.test.ts` fails the build when a banned term appears as a whole word (case-insensitive) in `src/content/`, the text table, `package.json`, `index.html`, or the names generated for a sample of seeds. It starts with the list below; add any term found later.

- From *Firefly* and *Serenity*: firefly, serenity, browncoat, reaver, the alliance (as a government's name), independents (as a faction's name), 'verse, the black (for space), gorram, blue sun, companion (as a profession), Reynolds, Washburne, Kaylee, Jayne, Cobb, Inara, Serra, Tam, Shepherd Book, Badger, Niska, Miranda, Persephone, Whitefall, Ariel, Sihnon, Londinium.
- From *Star Wars*: jedi, sith, the force, wookiee, hutt, tatooine, corellia, millennium falcon, kessel, hyperdrive, lightsaber, blaster, droid, the empire and the rebellion (as governments' names).
- From *Traveller*, *FTL*, and *Elite*: free trader, beowulf, imperium, jump drive, zhodani, vargr, kestrel, mantis, zoltan, cobra mk, thargoid.

The README and the credits may name the inspirations as inspirations, nothing more. `package.json`'s `title` and `description` name none of them.

## 3.5 The title
"Deadhead" is hauler slang, used here for its plain meaning; the full title is "Don't Be a Deadhead". Before the first public release, check that no existing game holds either in a way that would confuse (Q1).
