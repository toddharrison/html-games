# 13. Milestones

Part of the design spec; the index is [SPEC.md](../SPEC.md).

| # | Milestone | Done when |
|---|---|---|
| M0 | **Feel prototype** | A modular placeholder Behemoth drives with momentum and camera-follow scrolling; turret traverse; main gun; one enemy type; a few destructible tiles (forest, building). **Is it fun to drive and shoot?** |
| M1 | **Combat core** | Component damage + schematic HUD; power system; all three manual triggers plus autos (cannon, autocannon, missiles, AP, PD); 4 enemies; destructible terrain with concealment; collisions (crush, plow through, deflect); speed scaling with tread integrity; Immobilized state; reactor detonation + self-destruct; status visuals (plate shake, heat glow, smoke, recoil). |
| M2 | **The loop** | Battle → depot → battle with persistent damage and ammo, salvage, depot actions, add-ons including the trailer. Side-on depot cutaway. Run save/load. |
| M3 | **Roguelike structure** | Seeded sector map with intel and approaches; procedural battles; alert clock; Assault + Breach + Chase modes; Directives; win/lose; permadeath; run summary; a first handful of events to playtest. |
| M4 | **Bosses & content** | The Monolith and the Pursuit mode (§4.4; enemy Behemoths and the Duel were cut, Dec 13, 2026); armored trains (rail lines, cars, derailing, Intercept); the rest of the energy weapons (railgun, coilgun, tesla coil; lasers and plasma arrived in M2); chassis classes; full roster; weapon upgrade tiers (component upgrades arrived in M2, §5.6); 3 sectors; balance pass. *Stretch:* one playable side-on set-piece battle. |
| M5 | **Progression & polish** | Milestone unlocks, profile save, Protocol levels (NG+); real pixel-art pass; audio polish (a first pass came in M2) and music; juice; key rebinding; settings. (Gamepad support came early, in M3.) |

## 13.1 Content targets
Variety comes from **breadth multiplied by combination**. Everything is a data entry, so adding content means adding data, not code (except for new behaviors).

| Content | M1 | M3 | v1 (M5) |
|---|---|---|---|
| Biomes | 1 | 3 | 8 |
| Terrain types (incl. features) | 6 | 12 | 20+ |
| Conditions | — | 2 | 5 |
| Weapons | 5 | 12 | 30+ |
| Weapon modifiers | — | 5 | 12+ |
| Enemy units | 4 | 12 | 25+ |
| Doctrines / elite variants | — | 3 / 2 | 6 / 6 |
| The Monolith (Pursuit; enemy Behemoth archetypes were cut) | — | — | 1 |
| Armored train car types | — | — | 9 |
| Add-ons + trailer modules | — | 4 | 12+ |
| Battle modes | 1 | 3 | 5 + variants |
| Directives | — | 3 | 10 |

**Implication for implementation:** enemy AI is built from **reusable behavior pieces** (keep at range, flank, hide in cover, strafe run, follow rails, spot for artillery, …). Weapons are built from reusable **projectile and targeting types** (direct, lobbed, beam, chaining, homing, area, tether). A new unit or weapon is usually a new combination of existing pieces plus stats and a sprite.

# 14. Out of scope for v1
Multiplayer, mobile/touch controls, online leaderboards, a story campaign, a level editor.
