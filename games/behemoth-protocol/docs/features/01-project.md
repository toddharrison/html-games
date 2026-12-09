# 1. Project and dev tools: the project, the deploy, URL params, the dev console, the mission builder

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Spec, README, CLAUDE.md
`pre-M0` · `initial` · `playtest: n/a` · SPEC (all)
Design spec draft v0, the public README, and the project instructions (2026-11-21).

## Scaffold
`M0` · `initial` · `playtest: n/a` · SPEC §2
Vite 8, TypeScript 7 (strict), Phaser 4.2, Vitest 5. npm scripts: `dev`, `build`, `test`, `typecheck`.

## Monorepo and GitHub Pages deploy
`M3` · `initial` · `playtest: approved` · SPEC §2, §15 "Hosting"
The game is the `behemoth-protocol` npm workspace in the html-games monorepo, at `games/behemoth-protocol/`. Every push to `main` runs typecheck, tests, and build, then deploys to https://toddharrison.github.io/html-games/behemoth-protocol/.
- Repo-level files: `package.json` (workspaces, one root lockfile), `scripts/build-site.mjs` (copies each `games/*/dist` to `dist/<slug>/` and fills the landing page `site/index.html` from each game's `title` and `description` in its package.json), `.github/workflows/deploy.yml`.
- **Gotcha:** the site is served from a subpath, so `vite.config.ts` must keep `base: './'`. Every game shares the github.io origin, so `localStorage` keys must stay prefixed with `behemoth-protocol`.
- **Gotcha:** `node_modules` is hoisted to the repo root. Run `npm install` there, not in this folder.

## Version stamp
`M3` · `8f2917a` · `playtest: approved` · SPEC §10
User request (Nov 23, 2026): the title screen shows the build's version, dim, bottom right (the attract caption has the bottom left), e.g. `v0.3.0 1f7853a`, plus `dev` on the dev server (the code may be ahead of that commit).
- The version is `package.json`'s `version`. **It's semantic** (user, Nov 24, 2026: "treat the version number semantically, increment based on the changes we made"; the rule is in the root CLAUDE.md): patch for fixes and tuning, minor for new features and content, major for what breaks saves; bumped with each set of changes, then `npm install` at the root so the lockfile follows. It was `0.<milestone>.<patch>` before (`0.3.0` for M3); `0.4.0` is the armored train's second pass and the attack trains. The commit is `git rev-parse --short HEAD` at build time (`unknown` without git); the deploy builds the pushed commit.
- `vite.config.ts` `define` (`__APP_VERSION__`, `__APP_COMMIT__`) → `src/version.ts` `VERSION` → `TitleScene.create`.
- **Gotcha:** `vite.config.ts` uses Node APIs, so it's typechecked on its own by `tsconfig.node.json` (`@types/node`); the main `tsconfig.json` leaves it out so Node globals don't leak into browser code. `typecheck` runs both.

## Sim core
`M0` · `initial` · `playtest: n/a` · SPEC §12
Fixed 60 Hz stepper, a world/entity store, and the seeded RNG (`sim/rng.ts`), all with tests.

## Tuning constants in one file
`M2` · `initial` · `playtest: n/a` · CLAUDE.md "Content is data-driven"
`src/content/tuning.ts` holds every game-wide tuning knob. Per-unit tables stay in their own content files, and render/audio feel constants stay in their modules. No change in behavior; 317 tests.
- Moved here from content files: `MASS`, `WADING`, `DEFLECT`, `RIPPLE_GAP`, `FIRE_CONTROL`, `POOL`, `SPAWNER`, `CONCEALMENT`, `LAST_STAND`, `COVER`, `TERRAIN_GEN` (+ `riverMargin`, formerly `RIVER_MARGIN` in sim/terrain.ts), `TRAILER_MINE`, `RUN` (content/run.ts deleted), `DEPOT` (the stock tables stay in content/depot.ts).
- Renamed: `MAX_RAM` → `RAM.max`, `SELF_DESTRUCT_HOLD` → `DETONATION.selfDestructHold`, `DEFAULT_FRAME` (sim/frame.ts) → `CAMERA`.
- Newly named (they were inline numbers): `MOVEMENT` (accelFloor, edgeMargin), `RAM.speedDipCut`/`crushRadius`, `DEGRADE` (tread exponent; power/sensor/traverse floors via `degraded()` in behemoth.ts; reload penalty), `DETONATION.fringe`, `ENEMY` (first cooldown, reload jitter, aim tolerance, min terrain speed).
- Left inline on purpose: collision/tracing internals (`FACE_DEPTH`, `SUBSTEP`, beam step), `START_X`, `DESPAWN_BEHIND`.

## Practice URL parameters
`M0`–`M2` · various · `playtest: n/a`
Declared once in `src/params.ts` (`PARAM_DEFS`: key, builder group, label, help, whether it makes a practice run, and its control), parsed in `src/config.ts` (each `…FromUrl(p = the page's params)`), and every one is in the dev console's mission builder (§1 "Mission builder"). A practice run (any param with `practice: true`; `PRACTICE_KEYS`) skips the title screen and never saves. The practice Behemoth is built by `sim/practice.ts` (`practiceRun`), for the game and the builder alike.

| Param | Effect |
|---|---|
| `?seed=N` | Practice run on seed N, straight into its opening battle (which uses the run seed); winning goes to the map |
| `?immobilize=N` | Treads destroyed N s into the battle (fires once, so a drone revive sticks) |
| `?difficulty=easy\|normal\|hard` | The run's difficulty (§9 "Difficulty"); a practice run without it is Normal |
| `?sectors=N` | The run's length in sectors, 1 to 5 (§9 "Run length and the run setup"); `?map=5&sectors=5` opens the last sector's map |
| `?exit=N` | Extraction line N meters out; keeps the title and the save (for a quick trip to the depot) |
| `?addons=all` or `?addons=a,b` | Start with add-ons (sponsons get an autocannon and a rotary gun; `dorsalRing` and `twinTurret` a heavy cannon; `coax` a flak cannon). `all` lists all three trailers; the Behemoth tows the first (the two-bay one) |
| `?trailer=missilePod,ammoBunker` | Start with a trailer; `-` = empty bay. It's the smallest trailer with a bay for everything listed: three modules tow the heavy trailer, four the super-heavy one (`?addons=heavyTrailer` alone tows one empty) |
| `?deck=sentinelBay,-,missilePod` | What the hull's deck bays hold, first first (§11 "Deck bays"); `-` or a bay not named is empty; without it, the hull's own (the Carrier's repair, sentinel, and hunter bays). Ignored on a hull with none |
| `?weapons=turret:heavyLaser,prow:plasmaThrower` | Weapon per slot id (`slot:weapon` pairs) |
| `?shells=turret:ap,dorsalRing:canister` | Main-gun shell per slot id (`he`, `ap`, `canister`) |
| `?cookoff=N` | Magazine destroyed N s into the battle (it cooks off) |
| `?grades=reactor:3,sensors:2` | Core component grades (`component:gen`, gen 2 or 3) |
| `?mods=turret.traverse:3,armor.front.plate:2` | Mod levels (`part.track:level`; the track follows the last dot; `armor.front` is both front halves, `treads.load` the Load mod, `outerTreads.load` the outboard set's, `fireControl.channel:1` the Auto link) |
| `?depot=N` | Opens the depot after N battles won, with 1000 salvage. Its stock is drawn for sector ⌈N/2⌉ (§10 "A weapon of every size, and generations by sector"): Gen 3 parts show from N = 3, and `?depot=9` is sector 5's stock |
| `?biome=arctic` | Every battle in that biome, whatever the sector (`temperate`, `arctic`, `industrial`, `desert`, `wasteland`) |
| `?approach=pass` | Every battle on that approach (`plain`, `forest`, `urban`, `river`, `pass`; `none` = the biome's own mix) |
| `?discoveries=fresh` | The first-sighting popups (§7 "Discoveries"): `fresh` as if no unit had ever been met (what it meets is still saved), `all` none shown. Doesn't make a practice run |
| `?look=autumn` | Every battle's look (§3 "Ground looks"; `spring`, `summer`, `autumn`, `deepSnow`, `windswept`, `thaw`, `cinders`, `rust`, `chemical`, `paleSand`, `redSand`, `hamada`, `ash`, `rustDust`, `toxic`); one its biome lacks is ignored. Cosmetic: doesn't make a practice run |
| `?mode=breach` | Every battle in that mode (`assault`, `breach`, `chase`); the node's strength still sets the target count. With `?exit=60` the fortress is close (Breach) |
| `?mode=intercept&train=engine,railgun,gun,ammo,box,engine` | An Intercept's train, front to back (`TRAIN_CARS` ids or short names: `engine railgun gun twin auto howitzer rockets missile troop ambush mines shield caboose ammo box`; unknown names are skipped). **`&train=all` is one of every car** (`sampleTrain`), for looking them over. Without `train`, it's built from the node's strength, threat, and doctrine (`&doctrine=` changes it) |
| `?map` or `?map=N` | Opens the sector map at the start of sector N (default 1) instead of a battle; with `?biome`, that sector is drawn in that biome (for looking at the map art) |
| `?condition=night` | Every battle in that condition (`night`, `storm`; `none` = clear) |
| `?doctrine=longGuns` | Every battle's defenders fight that doctrine (`combined`, `armoredFist`, `entrenched`, `raiders`, `longGuns`; `longGuns` for field batteries) |
| `?mix=siegeTank:1,lightTank:2` | Every battle's enemy mix (`unit:weight` pairs, replacing the doctrine's; objective-only units are dropped; biome units aren't filtered by biome). For trying a new unit: `?seed=3&mix=siegeTank:1` |
| `?event=convoy` | Opens that event (`convoy`, `orders`, `hulk`, `dump`, `drop`, `scavengers`, `workshop`, `relay`, `deserters`, `vault`; `?event` alone, one drawn from the seed) on the first layer of sector 1, with a worn Behemoth (treads 60%, armor 50%, sensors 80%, munitions half) and 120 salvage |
| `?chassis=lance` | The hull built; six ids: `class2` (default), `lance`, `strider`, `skimmer`, `dreadnought`, `carrier` (FEATURES §14, a file each) |
| `?strength=normal\|strong\|objective` | Every battle's strength: the objective's target count and a fortress's size (not the Directive's length or pace) |
| `?threat=N` | Every battle's threat after the difficulty (posts, waves, the wave cap, a train's guns); the dev status line shows it |
| `?pace=K` | Every battle's alert clock pace (×) |
| `?salvage=N` | Salvage the run starts with (`?depot` and `?event` default to 1000 and 120 without it) |
| `?wear=treads:60,armor:50,ammo:25` | Integrity left at the start, in percent (`treads sensors fireControl magazine reactor armor ammo outerTreads weapons addons trailer modules stores`; `treads` every one of the hull's own drive sets (legs, skirt sections), and any of its sets after the first by its own id in place of `treads` for that set (`legFR:0` wrecks one leg; `treads:40,treadsAL:75,treadsAR:75` wears a Dreadnought's fore and aft treads apart; the builder lists the chosen hull's); `armor` is every arc; `outerTreads` the outboard pods, if fitted (the builder lists it only for a hull that takes them); `treads:0` or `outerTreads:0` shows a set wrecked; `weapons` every weapon on the hull, `addons` every other add-on with integrity of its own (plow, panels, ECM suite), `trailer` its frame and armor, `modules` every trailer module, `stores` what the bays hold: a bunker's loads, a drone bay's drones, a hunter bay's magazines, whole ones; `ammo` is still only the weapons' rounds). With `?event`, replaces the event's own wear |
| `?spawn=siegeTank:2,lightTank:1` | Units put on screen ahead when the battle starts (`devSpawn` `near`), objective units too |
| `?weapons=prow:-` | `-` empties a slot |
| `?music=arctic\|whiteout\|off` | The battle's piece: a biome's (by biome or piece id), or none. Cosmetic |
| `?latency=interactive\|balanced\|playback` | The sound's output buffer (`audio/context.ts`; default `playback`). Larger rides out the music's busy moments on a slow machine; smaller is heard sooner. The debug overlay's `AUDIO` line shows what the browser gave |
| `?heat=0.6` | Holds the music's heat (0–1) to hear a level; the last stand is still full heat. Cosmetic |
| `?god`, `?freeze`, `?nospawns`, `?debug`, `?speed=0.5` | The dev console's switches from the start of every battle (only with the console on: the dev server or `?dev`); the console's boxes start from them |
| `?res=480\|576\|640` | Internal resolution (default 576×324) |
| `?terrain` | Dev tool: the terrain preview instead of the game (§1 "Terrain preview"; takes `seed`, `biome`, `approach`, `look`, `col`, `zoom=2`) |

## Dev console
`M3` · 96a22ba · `playtest: approved` · SPEC n/a (dev tool)
An HTML panel down the right of the page for playtesting and tuning. It's on in the dev server, and in any build with `?dev` in the URL (`?dev` doesn't make a practice run). Open it with `\` or the DEV tab at top right; close it with Esc, `\`, or ×. While it's open the game shifts left to make room. The status lines show the active scenes, fps, sim time and speed, seed/biome/approach/mode/condition, distance, speed, enemies, threat, the alert clock, kills, and salvage.
- **Time:** pause, step one sim tick (1/60 s), speed ×0.1–×4, the debug readout, restart the battle.
- **Behemoth:** god mode (sticky across battles; `?god` turns it on from the start, as `?freeze` and `?nospawns` do theirs), repair all (also puts out a burning reactor and ends Immobilized and the last stand), rearm (ammo and capacitor), immobilize, reactor critical, extract now, damage one component by N, a shot of N on an armor arc (goes through armor to the internals like enemy fire), add salvage. *Sentinels* and *Hunters*: Launch turns the bay's key on (2 or 3) and puts every docked drone out now (hunters only with a loaded gun and something in reach); Recall turns the key off, so they fly home and stay (`devDrones`). *BFR … Fire ahead*: reloads the BFR cradle and lights it at N past the nose, straight ahead (220 by default; at cruise about 190 and up lands clear of the hull); the hint says `lit`, or `no cradle` (`devBfr`). Rearm reloads it too.
- **Enemies:** spawn N of any unit (objective units included) `near` (on screen, ahead), `auto` (the way the alert clock sends it), or from `ahead`/`behind`/`left`/`right`. Also kill all (counts as kills, pays salvage), alert wave now, freeze enemies (they hold still and hold fire), no spawns (`encounter.off`), and live threat and alert pace. *Missiles … Fire at hull*: N of the missile launcher's missiles from 170 off `ahead`/`behind`/`left`/`right` of the hull, homing on it as every enemy missile does (`devMissileSalvo`; for point defense, sentinels, and ECM).
- **Weather (live):** clear, night, or storm, swapped mid-battle (veil and weather included; a new storm squalls 2 s later).
- **Mission:** opens the mission builder (§1 "Mission builder"; also `Shift+\`), Relaunch (the same URL), and Title (clear all, keeps `?dev`). It replaced the old *New battle* form.
- **Tweaks:** every number and boolean in every object in `tuning.ts` and the content tables (CHASSIS, WEAPONS, ENEMIES, ADDONS, TRAILER_MODULES, MATERIALS, OBSTACLE_CLASSES, CONDITIONS, MODES, DOCTRINES, BIOMES, APPROACHES, DIRECTIVES, MAP_EVENTS, GRADES, TRACKS, depot stock), with a path filter and a changed-only view. Edits apply live (the sim reads the tables in place). They're saved in `localStorage` (`behemoth-protocol/dev-tweaks`) and put back before the game starts on every load with the console on. Changed values show amber, the DEV tab counts them, and you can reset one table or all. A "this battle: chassis" table edits the live Behemoth's fitted chassis for this battle only.
- Files: `src/dev/console.ts` (DOM panel, `DevConsole`, `devEnabled`), `src/dev/tweaks.ts` (`TweakStore`, `leaves`), `src/sim/dev.ts` (`devSpawn`, `devRepair`, `devRearm`, `setInvulnerable`, `devKillAll`, `devWave`, `devExtract`, `devCondition`, `devMissileSalvo`, `devDrones`, `devBfr`), `BattleDev`/`devHooks()` in `scenes/TopDownBattleScene.ts`, and wiring in `main.ts`. Sim hooks: `BehemothState.invulnerable` (checked in `damageArmor`, `wearPlow`, `damageComponent`, `hitTrailer`; never saved), `World.dev.frozen` (skips `stepEnemies`), `createCondition`'s `firstSquall`, `arrival` exported from `sim/encounter.ts`, `WeatherView.destroy`. Tests: `tests/sim/dev.test.ts`, `tests/dev/tweaks.test.ts`.
- **Gotcha:** the panel stops key events from bubbling, so typing in it never steers or fires (Phaser listens on `window`). A new global key binding in the game won't fire while focus is in the panel.
- **Gotcha:** saved tweaks are applied in `main.ts` before the Phaser game is created, but after every module has loaded. A constant derived from a table at module load (e.g. `const X = TABLE.a * 2` at top level) always keeps the shipped value; edit the source for those. Primitive exports (`RIPPLE_GAP`) can't be edited at all.
- **Gotcha:** console damage buttons (Immobilize, Hit, Fire) lift god mode for that one call, so they always land.
- **Gotcha:** switching the condition live doesn't update the HUD's condition label (set when the battle starts).

## Mission builder
`M3` · d4f733c · `playtest: approved` · SPEC n/a (dev tool)
A full-screen form over every URL param, for setting up a test: where the run opens (opening battle, objective battle, map, depot, event, summary), the run (seed, difficulty, sectors, Directive, salvage), the battle (mode, strength, threat, alert pace, exit, an Intercept's train by car), the ground (biome, approach, look, weather), the enemy (doctrine, a mix weight and a start spawn count for every unit), the Behemoth (chassis; add-ons; trailer and each bay's module; a weapon and shell for every slot, stock marked, from what fits; grades; every mod track of every part; the load, cruise, and Auto channels it comes to), its condition at the start (wear by part, immobilize and cook-off times), the music (piece and held heat), and the dev switches (god, freeze, no spawns, debug, sim speed, resolution). The URL it makes is shown as you go; **Launch** reloads with it, **New tab** opens it beside, **Copy URL**, **From page** (back to the running page's), **Clear**, and named **presets** (`localStorage` `behemoth-protocol/dev-scenarios`). Opened from the dev console's Mission section or `Shift+\`; Esc closes. It starts from the page's URL, so it shows what's running, and keeps `?dev`.
- Files: `src/params.ts` (the table), `src/dev/builder.ts` (`MissionBuilder`, the DOM; `WIDGETS` draws the compound params), `src/dev/scenario.ts` (pure model: `toQuery`, `slotRows`, `partRows`, `trailerOf`, `writeLoadout`, `loadReadout`), `src/dev/dom.ts` (helpers shared with the console), `src/sim/practice.ts` (`practiceRun`, `practiceBehemoth`, `applyWear`, `practiceUpgrades`, `PRACTICE_MOUNT_GUNS`). New params' effects: `BootScene` (chassis, salvage, wear), `TopDownBattleScene.applyUrlSetup` and `createWorld`'s options (threat, pace, strength, spawn, dev switches), `BattleAudio.startMusic` (music, heat). Tests: `tests/dev/params.test.ts`.
- **Adding a feature (the rule, CLAUDE.md):** give anything a test would want to set up a param in `PARAM_DEFS`. A plain value (`select`, `number`, `text`, `flag`) gets its control for free; a compound one names a `WidgetId`, and the typecheck fails until `WIDGETS` draws it. Option lists come from the content tables, so a new unit, weapon, add-on, module, mode, biome, approach, look, condition, doctrine, Directive, event, train car, or piece is in the builder with nothing else to do. The tests fail when a declared param isn't parsed in `config.ts`, when a table's ids aren't all offered, or when a player weapon can't be fitted to any slot of a fully fitted Behemoth. Something to do mid-battle (not at the start) goes in the dev console's live sections instead.
- **Gotcha:** the builder writes only weapons and shells that differ from what the slot would carry anyway (the chassis' loadout, or a practice mount's gun), so the URL stays short; `?addons=all` comes back as the add-ons and the trailer's bays.
- **Gotcha:** the dev switches act only with the console on, and only turn things on: a readout or speed set from the console carries on into the next battle as before.
- **Limits:** no control for a mid-battle event at a given time beyond immobilize and cook-off; presets are per browser.

## Headless screenshots
`M1` · n/a · `playtest: n/a`
- The dev console makes most staging unnecessary: open it over CDP (`\` key) and click its buttons with `Runtime.evaluate` (spawn units `near`, switch the weather, pause and step).
- Clicking: no Playwright module is installed, but Node's built-in `WebSocket` can drive the headless shell over CDP (`--remote-debugging-port`, then `Input.dispatchMouseEvent` and `Page.captureScreenshot`). The canvas fills 1152×648 at 2× the 576×324 internal resolution. Combined with `?depot=N` this reaches every depot panel.
- Playwright's chromium headless shell is cached at `~/Library/Caches/ms-playwright/chromium_headless_shell-1247/`. Run `npx vite --port 5199`, then use `--screenshot --virtual-time-budget`.
- Add `--use-angle=swiftshader --enable-unsafe-swiftshader --enable-webgl --ignore-gpu-blocklist`, or Phaser falls back to Canvas and every text tint shows white. Add `--mute-audio` too, or the game's sound plays out of the user's speakers.
- The game loop barely advances in virtual time, so to see units, spawn them temporarily in the scene's `create()`, then revert.
- Staging a live battle without touching the source (how the fire pass was checked, Nov 23): over CDP as `scripts/playtest.mjs` does, `Runtime.evaluate` an async snippet that imports `/src/input/controls.ts` and wraps `Controls.prototype.command` (it sees `this.scene.world` every frame and can return its own command: hold a trigger, sweep the aim) and imports sim modules by path (`/src/sim/fire.ts`, `/src/sim/dev.ts`) to call them on the live world (`igniteTile`, `setInvulnerable`, set a hardpoint's `binding`). They're the same module instances the game uses. Then `Page.captureScreenshot` on a timer in real time; ffmpeg `crop=…,scale=…:flags=neighbor` to look closer.
- To look at terrain alone, use the terrain preview (§1 "Terrain preview"). To see terrain past the clear start in a battle, temporarily turn `START_X` in sim/world.ts into a function that reads a global set from a `?startCol=` param in main.ts (it must be read lazily: module constants are evaluated before main.ts runs), then revert. A scratch vitest that prints the first column of each material for a seed and recipe finds where to look; the battle's terrain seed is `hashSeed(seed, 0x7e44)`.
