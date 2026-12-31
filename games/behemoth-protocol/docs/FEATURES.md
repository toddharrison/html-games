# Features

Everything that's been built, by game system: an index. The entries are in [features/](features/), one file per system (the big systems are split in parts), so read only the files for the systems you touch. Section numbers are kept, so `FEATURES §9 "Difficulty"` means the entry "Difficulty" in a `features/09-*.md` file. When a task in [TODO.md](TODO.md) is done, its entry moves into the right file and its title is added to the list below (see CLAUDE.md, "Task tracking"). If a file grows past about 30 KB, split it in two and list both here.

**Every entry starts with one tag line:**

`M1` · `initial` · `playtest: approved` · SPEC §4.5

- **Milestone:** `M0`, `M1`, `M2`, `M3`, `M4`, or `pre-M0`.
- **Commit:** the commit that landed it, `aa113ed`, or `initial` (landed before the history was flattened into the monorepo's first commit).
- **Playtest:** `approved` (the user played it and signed off), `pending` (built, still needs the user's eyes; the queue is in [PLAYTEST.md](PLAYTEST.md)), or `n/a`.
- **SPEC section(s)** where it applies.

Then a short description, key files and symbols, tuning, and gotchas (marked **Gotcha:**) and limits (**Limits:**).

**Searching:** `grep -rn "playtest: pending" docs/features/`, `grep -rln "aa113ed" docs/features/`, or grep for a code symbol (`firingBinding`) or a file (`sim/trailer.ts`).

## [1. Project and dev tools: the project, the scaffold, the deploy, the version stamp, releases, the start-up screen, the sim core, the tuning constants](features/01-project-and-deploy.md)
Spec, README, CLAUDE.md · Scaffold · Monorepo and GitHub Pages deploy · Version stamp · Releases · The start-up screen · Sim core · Tuning constants in one file

## [1. Project and dev tools: the code health pass, the architecture review's cleanup](features/01-code-health.md)
Code health pass (Dec 15): layers, the core package, the train code · The architecture review's cleanup (Dec 22)

## [1. Project and dev tools: practice URL parameters](features/01-url-params.md)
Practice URL parameters

## [1. Project and dev tools: the dev console, the mission builder](features/01-dev-console.md)
Dev console · Mission builder

## [1. Project and dev tools: offline audio rendering, the sound benchmark](features/01-sound-tools.md)
Offline audio rendering · Sound benchmark

## [1. Project and dev tools: the sound check, and where the music's cost is](features/01-sound-check.md)
Sound check, and where the music's cost is

## [1. Project and dev tools: the autopilot bench, the sim bot, the autopilot under a scrambler, the autopilot playtest](features/01-autopilot.md)
Autopilot bench · Sim bot · The autopilot under a scrambler · The autopilot and the fire keys · Autopilot playtest

## [1. Project and dev tools: the page profile, the performance report](features/01-performance.md)
Page profile · The performance report

## [1. Project and dev tools: the terrain preview, the weapon lab, the text audit, the picture desk, headless screenshots](features/01-previews-lab-and-desk.md)
Terrain preview · Weapon lab · Text audit · The picture desk · Headless screenshots

## [2. Movement and camera](features/02-movement.md)
Behemoth movement · Eased steering · Mass and tread capacity · Overload eases to a floor · Camera-follow frame · Vertical scrolling

## [3. Terrain: chunks, rock, rivers, biomes, features, ground looks](features/03-terrain.md)
Terrain chunks · Rock outcrops and ridges · Rock can't box a hull in · Rivers (terrain type 6) · Biome × approach recipes · Common terrain features · Biome terrain · Ground looks (seasons) · Run-over woods leave wreckage · Woods, hedges, crops, and lawns under the light · The ground under the light · Roads, walls, bridges, and cars under the light · Rock at different heights · Trenches · Trenches, drawn · Trenches, who digs

## [3. Terrain: settlements, roads, craters, the way forward, civilian traffic](features/03-settlements-and-roads.md)
Settlements, roads, cars, and footbridges · Round craters, bridge edges, and painted dunes and drifts · The way forward: a wider lane, wider gaps, a ford on the lane, crossings that lead to it · Civilian traffic

## [3. Terrain: the city, its second pass, bridges that fall in a city, rail cuttings in the city, rail cuttings drawn, an overpass across the boulevard, an overpass drawn, its look cleaned up, buildings that let rounds by](features/03-city.md)
The city: one district to a chunk, a boulevard down the lane, new buildings, rail lines · The city, second pass: planting, gravel and cross rails, gun cars on sidings, a boulevard bridge, explosive buildings · Bridges that fall in a city: the boulevard's river bridge, and a span fallen onto dry or frozen ground · Rail cuttings in the city: the boulevard and the streets over a line run below the street, a level crossing kept · The city's look, cleaned up · Low, open, and holed buildings let rounds by

## [3. Terrain: the buildings and the city under the light, street lamps, lit buildings](features/03-settlements-under-the-light.md)
The buildings under the light · The city under the light · Street lamps · Which buildings are lit

## [3. Terrain: the rail line, hazards, mine rings](features/03-rail-and-hazards.md)
Rail line (an armored train's track, station, and bridges) · Terrain hazards · Swept mines pulse a warning ring · The rail line and hazards under the light

## [3. Terrain: the river down the field](features/03-river.md)
The river battle's ground (a river the whole length of the field) · The desert's and the arctic's river, drawn · Boats: units that move on water · The patrol boat · The patrol boat, drawn · The gunboat · A fallen span blocks the channel while it is near the view · The gunboat, drawn · Land units keep to the land side · Guns on the far bank

## [4. Collisions](features/04-collisions.md)
Crush and plow · Trees and hedges cost nothing; rubble is easier on the treads · Trailer crush · The trailer meets rock, trains, bridges, and ice · Deflect off rock · Meeting the armored train · Ground box · Turned hit box

## [5. Weapons and firing: turrets, shells, energy weapons, bindings, the gamepad, the swarm pod, the EMP, the titan, the flamethrower](features/05-weapons.md)
Turret and main gun · Ammo counts shots · Weapon roles and loadout · Projectile kinds · Main-gun shell types · Depot weapons and lobbed shells · Energy weapons · Turret rings as data · Ripple fire · Bindings and fire control · Fire keys 1 to 3 · Gamepad · Swarm missile pod · EMP emitter · EMP kills mines; a longer reach · Titan cannon · Flamethrower · Weapon generations

## [5. Weapons and firing: fire, incendiary shells, rail and coil guns, arc weapons, missiles, rocket artillery, reloads, the balance pass](features/05-fire-and-heavy-weapons.md)
Fire: what burns, spreads, and smokes · Incendiary shells · Railgun and coilgun · The railgun's wake · Arc projector and tesla coil · Ballistic missile launcher and missile erector · BFR cradle · Rocket artillery · Thermobaric launcher · Lasers pinned to their barrels · Bolts and point-defense lines pinned · Reloads land on their tick · Weapon balance pass

## [6. Damage, power, and the reactor](features/06-damage.md)
Component damage model · Split front armor · Power · Reactor detonation and self-destruct · Ammo magazine and cook-off · A better magazine holds more · Kinds of damage and what the armor took · Kinds of armor in a battle · A hit the armor bore flashes duller

## [7. Enemies and AI: the roster, behaviors and navigation, the Chase convoy, the hovercraft, the Hedgehog and the Scorcher](features/07-enemies.md)
Light tank (skirmisher) · Fairness pass · Enemy roster to 4 and the spawner · Behaviors as data and shared navigation · Smarter Chase convoy and escort roles · Chase convoy, harder: hovercraft escorts that dodge, gun trucks, bridges · Hovercraft raider · The enemy's troops and fixed positions as lit pictures (dynamic light, stage 2) · The enemy's vehicles as lit pictures, with headlights by night (dynamic light, stage 2) · The Hedgehog · The Scorcher · The Hedgehog and the Scorcher, drawn

## [7. Enemies and AI: enemy smarts, encounters and the alert clock, fixed defenses, the field battery, the siege tank, the twin siege tank and the barrage tank, the siege tank that catches a braking hull](features/07-encounters.md)
Enemy smarts · Encounters and the alert clock · Fortress guns, convoy, and hovercraft · Field battery (placed artillery) · Howitzer pit (a Breach wall's lobbing gun) · Siege tank (two turrets, survives a ram) · The twin siege tank and the barrage tank · A siege tank catches a braking hull · Enemy generations · Enemy generations, seen

## [7. Enemies and AI: sappers, gun trucks on guard](features/07-sappers-and-guards.md)
Sappers · Gun trucks on guard

## [7. Enemies and AI: jump troops, the mobile radar](features/07-jump-troops-and-radar.md)
Jump troops · Mobile radar

## [7. Enemies and AI: the heavy laser tower, the APC, and the mobile command post](features/07-laser-apc-and-mobile-post.md)
Heavy laser tower · APC · Mobile command post

## [7. Enemies and AI: the infantry regiment](features/07-infantry-regiment.md)
Infantry regiment

## [7. Enemies and AI: the command jeep](features/07-command-jeep.md)
Command jeep

## [7. Enemies and AI: the scrambler](features/07-scrambler.md)
Scrambler (the sim) · Scrambler (seen and heard)

## [7. Enemies and AI: the biome units](features/07-biome-units.md)
Spider walker (the wasteland's biome unit) · Trapdoor team (the desert's biome unit) · Ski troops (arctic's biome unit) · Bomb truck (industrial's biome unit) · Hedge gun (temperate's biome unit)

## [7. Enemies and AI: discoveries, the heavy weapons team, concealment, night and storms, lightning, cover, facing armor](features/07-conditions-and-cover.md)
Discoveries (first-sighting popups) · Heavy weapons team (lock-on, guided missile) · Missile launchers mark the hull · Concealment · Conditions: night and storm · What the dark hid fades in · Thunderstorms and lightning · Structures pay salvage · Cover and garrisons · Facing armor on enemy vehicles

## [8. Last stand](features/08-last-stand.md)
Immobilized last stand · Last stand from all sides · Last stand pace: waves sooner and bigger

## [9. Run loop and saves: the run loop, battle modes, Directives, the last battle's rewards, the run summary, the run save, scores](features/09-run.md)
Run loop · Battle modes: Breach and Chase · Directives and sector objectives · The last battle pays nothing · A missed objective pays less · Run summary · Run save · Score list

## [9. Run loop and saves: difficulty, run length and setup, the title attract mode](features/09-difficulty-and-setup.md)
Difficulty · Impossible · Run length and the run setup · The hull choice · Title attract mode

## [9. Run loop and saves: the service record](features/09-service-record.md)
The service record · The secret phrase

## [9. Run loop and saves: field trials](features/09-field-trials.md)
Field trials · A warning before a passed trial's weapon goes back

## [9. Run loop and saves: No extraction, the endless run](features/09-no-extraction.md)
No extraction · No extraction scores salvage · Survivors in No extraction · No extraction ramps five times faster

## [9. Run loop and saves: the armored train, its cars, the railway gun, the rework](features/09-train.md)
Armored train (the Intercept mode) · Armored train: armed cars and building a train · Armored train: the railway gun · Armored train rework: longer, faster, wrecks and pileups, more guns · Armored train: the laser car · The armored trains under the light

## [9. Run loop and saves: trains at close quarters, the blue flame, attack trains, the Gauntlet](features/09-train-attack.md)
Trains at close quarters: engine flamethrowers, troops on car roofs, ambush cars, plowing wrecks, an engine against the hull · Blue flame: the fire that burns the hull · Attack trains, the Gauntlet mode, bigger wrecks, a shield car · Attack trains: twice the hull's speed, then staying with it; mostly one at a time, now and then a pair

## [9. Run loop and saves: the Monolith and Pursuit, the Monolith on the map](features/09-pursuit-and-monolith.md)
The Monolith and Pursuit · The Monolith on the map: Decapitation's last objective

## [9. Run loop and saves: the Monolith's batteries and bays, its entrance and heavy rocket, its mobile command post](features/09-monolith-arms-and-post.md)
The Monolith's batteries and bays · The Monolith's entrance and its heavy rocket · The Monolith's command post is mobile

## [9. Run loop and saves: the Monolith on screen, the Monolith under the light](features/09-monolith-on-screen.md)
The Monolith on screen: the prow, the lead, the banners · The Monolith under the light

## [9. Run loop and saves: the sector map, events, callsigns](features/09-sector-map.md)
Sector map · Events · Events reworked: after battles only, nothing useless, upgrades past the limit, pay for driving on · Sector map art · Callsigns · River battles on the map

## [10. Depot](features/10-depot.md)
Depot · Trading actions in · Buying an action · Scrolling For sale list · Fitted weapons greyed out · Resale · Partial repair · Component upgrades (grades and mods) · A weapon of every size, and generations by sector · Outboard tread upgrades and the Auto link · Ram plow in the depot profile · The depot's profile: the exploded view · Depot actions by area, and Rearm all · The panel fits the smallest screen · Playtest bots at the map, the depot, and events · The armor's grade · Kinds of armor · Kinds of armor in the depot's profile

## [11. Add-ons, trailer, and drones](features/11-addons.md)
Add-ons: plow, outboard treads, sponsons · Ram plow · Plow upgrades: Harden and the Breaker · Blowout panels · Dorsal turret ring · Coaxial mount · Trailer · A looser tow: the bar pivots under the hull · Bigger trailers · Twin turret · Drone bay · Sentinel bay · Hunter bay · Hunters: no ammunition, and two to a bay again · The Drone rack · Combat drones: losses, blasts, and levers · ECM suite · Deck bays · Add-ons, the trailer, and drones under the light · Amphibious kit

## [12. Rendering, HUD, and effects: the placeholder art, text, tile sheets, juice, pickups, smooth rendering, status visuals, damage, flames and smoke, the EMP pulse, the cursor](features/12-art-and-effects.md)
Placeholder art and font · Text that can't leave its box · Biome tile sheets · Juice · Salvage pickups · Smooth rendering · Status visuals · Wrecked treads look broken · Damage particles pass · Flames and smoke (the flame layer) · EMP pulse on the ground · Mouse cursor outside battle

## [12. Rendering, HUD, and effects: off-screen indicators, the schematic HUD, the right panel, the damage display, the train strip, the progress bar](features/12-hud.md)
Off-screen threat indicators · Schematic HUD · The right panel: the machine over the tally · The damage display: a heads-up schematic · Train strip · The progress bar across the top of the battlefield

## [12. Rendering, HUD, and effects: lit pictures](features/12-lit-pictures.md)
Lit pictures (colour and height, no painted light) · One set of pictures (the old pictures and the switch deleted)

## [12. Rendering, HUD, and effects: the light pilot, a thing that rides](features/12-light-pilot.md)
The light pilot (a battle under the shared light, on by default) · A thing that rides

## [12. Rendering, HUD, and effects: the light chosen at the start, the light's rate](features/12-light-start-and-rate.md)
The light chosen at the start (a machine that can't run it starts without it, and says why) · The light a frame late, or every other frame (`?lightrate`)

## [12. Rendering, HUD, and effects: the pictures lit once](features/12-pictures-lit-once.md)
Pictures lit once (off, and the screens outside the battle)

## [12. Rendering, HUD, and effects: fire and plasma as lights](features/12-fire-and-plasma-lights.md)
Fire and plasma as lights

## [12. Rendering, HUD, and effects: the battle's own lights, and no light that pops](features/12-battle-lights.md)
The battle's own lights, and no light that pops

## [12. Rendering, HUD, and effects: night and smoke made of light](features/12-night-and-smoke.md)
Night and smoke made of light

## [12. Rendering, HUD, and effects: storms and lightning made of light](features/12-storms-and-lightning.md)
Storms and lightning made of light

## [12. Rendering, HUD, and effects: the lamps by kind](features/12-lamps.md)
The lamps by kind

## [12. Rendering, HUD, and effects: streetlights](features/12-streetlights.md)
Streetlights

## [12. Rendering, HUD, and effects: lit buildings](features/12-lit-buildings.md)
Lit buildings

## [12. Rendering, HUD, and effects: searchlights](features/12-searchlights.md)
Searchlights

## [13. Audio: sound effects and train sounds, and their second passes](features/13-sound-effects-and-trains.md)
Sound effects · Train sounds · Train sounds: second pass (whistle signals, the attack trains' whistle, couplings, steam, louder wheels) · Sound effects: second pass (body, stereo, echoes, the cab)

## [13. Audio: the BFR's, the heavy rocket's, and the Monolith's sounds, the infantry regiment's rifles](features/13-unit-sounds.md)
BFR launch and blast · The heavy rocket's sounds · The Monolith's sounds · The infantry regiment's rifles

## [13. Audio: audio fixes, the sound let go at a battle's end, a larger output buffer, the slow-machine tier, the music's own context](features/13-sound-engine-and-cost.md)
Audio fixes from the code review · The battle's sound let go whole when the battle ends · A larger output buffer · The slow-machine tier · The music on a context of its own

## [13. Audio: music in battle, its tempo, the last stand, each biome, the second pass](features/13-music-in-battle.md)
Music (proof of concept) · Music in battle · Music tempo follows the Behemoth's speed · Last stand music · Music for each biome · Music: second pass (instruments and form)

## [13. Audio: the orchestra as a band, out to a DAW and back, the sound desk, the Monolith's piece, the composer's first sessions](features/13-sound-desk-and-daw.md)
The battle orchestra as a band (the DAW plugin) · Out to a DAW and back (for a composer) · The sound desk · Juggernaut: the Monolith's piece · The Monolith on the sound desk · The composer's first sessions on the desk: new tracks, recordings, silences, the fade bar

## [13. Audio: the composer's first revisions](features/13-composer-revisions.md)
The composer's first revisions

## [13. Audio: the col legno and the struck voices, baked](features/13-baked-voices.md)
The col legno, baked · The struck voices, baked

## [14. Hulls: the hull model](features/14-hulls.md)
Hull model · Playtest notes of Dec 10: the Lance's shoulders, the cupola, a main gun a hull · The scale: two world units to a metre

## [14. Hulls: the art, by chassis](features/14-hull-art.md)
Hull art by chassis · The shared parts under the light · Kinds of armor on the plates

## [14. Hulls: the Lance](features/14-hull-lance.md)
The Lance · The Lance under the light

## [14. Hulls: the Skimmer](features/14-hull-skimmer.md)
The Skimmer · The Skimmer under the light

## [14. Hulls: the Dreadnought](features/14-hull-dreadnought.md)
The Dreadnought (with *Under the light*)

## [14. Hulls: the Carrier](features/14-hull-carrier.md)
The Carrier (with *Under the light*)

## [14. Hulls: the Strider](features/14-hull-strider.md)
The Strider · The Strider's legs line up · The Strider under the light
