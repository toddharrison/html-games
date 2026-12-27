# Behemoth Protocol

A browser roguelike where you play the boss.

## Premise
You are the Behemoth: a giant cybernetic war machine bristling with weapons, with heavy armor and massive treads. Its objective is simple: carry out the directive it was given. A whole battalion stands in its way, with many kinds of units: infantry, tanks, missile launchers, hovercraft, artillery, and armored trains.

## Game
- **Vertically scrolling battles.** The battlefield scrolls as the Behemoth grinds up the screen. The scroll speed is its ground speed, and it never stops by choice. Nothing on the battlefield blocks it; obstacles are crushed, plowed through, or deflected.
- **Three triggers, many guns.** Bind each weapon to a mouse button (or a gamepad trigger), the missile key, or the fire-control computer; aim the main guns, secondaries, and missiles yourself, and let point defense and anti-personnel weapons fire automatically.
- **Six hulls.** Choose your machine at the start of a run: the balanced Class II, 32 metres long; the Lance, a turretless wedge whose guns all face forward, so steering is aiming; the Strider, which walks on four legs over what a tracked hull must plow through; the Skimmer, fast on its skirts over water, ice, and mines; the Dreadnought, slow and colossal with two main turrets; and the Carrier, a flat deck of module bays that fights with its drones.
- **Lit by the battle.** Nothing in the art is light painted by hand: every picture is a colour and a height, and the light does the rest. A sun that moves through the day and throws shadows from everything that stands; explosions, beams, fires, and lightning that light the ground; storms that dim the day; and a night of moonlight, your own spotlights, headlights, streetlights, lit windows, and the enemy's searchlights hunting you. On a machine that can't run the light well the game starts with it off and the title says why; add `?quality=full`, `low`, or `off` to the address to choose for yourself.
- **Component damage.** No health bar: treads, armor, weapons, sensors, and the reactor take damage separately. Lose the treads and you're stuck. Lose the reactor and you go out in a massive explosion.
- **Between battles.** Pick your route (some battles are fought at night or in a storm, and some nodes are events: an abandoned convoy, intercepted orders, a derelict war machine), then repair treads, refill missile launchers, add weapon systems, bolt on add-ons (a twin turret for a second main gun, even a towed trailer of up to four bays) to grow the machine, and upgrade its parts: swap in a Gen 3 reactor, speed up a turret ring, or fit the ram plow to break through rock. Depots further into a run stock better kit.
- **Roguelike.** Each run follows a Directive (destroy the enemy high command, with its Monolith, a land fortress wider than the battlefield, at your heels; cut its supply line; or smash through to the coast) across a procedurally generated, branching field map of one, three, or five sectors, at one of three difficulties; or, once earned, *No extraction*: one field without end, its defenders stronger the farther you go, supply lines to rearm at, and one best score for how far you got. A machine that comes through a run alive is kept, and can be taken into *No extraction* as it was fitted. Depots lend new weapons on trial: carry one, meet its goal, and it is for sale in every run after. Permadeath, persistent unlocks, and New Game Plus. Each run's machine takes a callsign from the old names of devils and demons.

The full design is in **[docs/SPEC.md](docs/SPEC.md)**.

## Tech
TypeScript, Vite, and Phaser; runs in the browser. Prototype (M3, the roguelike structure, in progress: the sector map, biomes, approaches, the Breach and Chase battle modes, Directives, the run summary, conditions, and events are in): **[Play it in your browser](https://toddharrison.github.io/html-games/behemoth-protocol/).** To run it locally: `npm install` at the repo root, then `npm run dev` in this folder to play, or `npm test` to run the sim tests.

---
*Inspired by Steve Jackson Games' Ogre.*
