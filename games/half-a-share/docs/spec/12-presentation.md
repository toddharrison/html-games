# 12. Presentation

The view (Q19) and how light behaves on screen are the user's calls; the rest is *provisional*.

## 12.1 The look
- Top-down tiles, small pixel figures drawn in code, as Snowline is.
- **Light is the key idea, and how it behaves on screen matters** (the user's call). It is the main drawing, and gets the care of one:
  - each source in its own colour and strength (SPEC 9.1), flickering as a flame does, the torch smoking, sparks when it's knocked;
  - **a flame is seen from above like everything else, and points the way the air moves** (the user's call, 2026-12-17), never toward the top of the screen: in still air, held still, it is a round flame with no direction; in a draught it streams downwind, longer the stronger the air, its sparks and smoke with it; carried, it trails behind the step, since the air a flame feels is the draught and the wind of its own carrying together *(the trailing: provisional)*; a lantern's glass keeps its flame round;
  - **shadows** cast by walls, pillars, formations, bodies, and the hireling's own hand, sliding as the flame moves;
  - **glow round corners**, from light thrown back off pale and wet rock: the bend ahead brightens before the party with a light comes round it;
  - **reflections** in still water and on wet flowstone; water that bends what is under it and throws threads of light on its bed and the rock by it; **ripples round a body standing in shallow water**, so the player knows they are in it (the user's ask); crystals that split a flame's light into rays;
  - **the air:** dust, smoke, mist, and foul clouds that take the light's colour, show a beam, and throw its shadows (the user's ask, 2026-12-17);
  - a held-high flame's wide pool, a held-low flame's tight one, a hooded lantern's slit, a bullseye's beam;
  - the Deep's own glows (fungus, the old works' stones) faint enough that a torch drowns them, and plain once it's out.
- **Outside every light the screen is black**: not dimmed, not remembered. Far lights show as points and glows. What the hireling mapped is on the map (SPEC 12.3), not on the floor.
- **What looks lit is lit:** the drawing is finer than the sim's light (SPEC 13.7) but never shows something the sim says can't be seen, nor hides something it says can.
- **The Deep is detailed and sometimes beautiful** (the user's call): its formations, water, mine works, and old works drawn with care, each level its own palette (SPEC 8.7). The light is what reveals them, so a flame raised in a new chamber is the moment the art is made for.
- **What is overhead is drawn overhead** (the user's ask, 2026-12-17): the caps of the mine's timber sets, soda straws, and whatever else hangs from a roof are drawn over the figures who walk beneath them, lit from below by the same light; what lies on the floor (the fallen, things set down) is under whoever stands. An overhead thing is a little see-through where a figure is beneath it, so nobody is ever hidden *(provisional)*.
- Bodies readable at a glance: who is wounded, who is carrying what, who is holding a flame.
- **Nobody stands stock still** (the user's ask, 2026-12-17): a figure on its feet and not walking breathes, shifts its weight, and now and then looks about, each in its own time and its own way, so the living stand out from the rock as the moths' wings do. Breath is the sim's: quick and shallow when winded or afraid. The dead are still; less motion, for those who ask, stills it.

## 12.2 The screen
- The Deep fills the window, following the hireling.
- **The hands strip** along the bottom: left hand, right hand, belt, the flame's life as the stub of a torch or the oil in the glass, load, breath, wounds drawn on a small figure.
- **The party strip:** each adventurer's face, mood, and wounds as you'd read them, not as numbers.
- **Orders** appear over the speaker, with no key to answer them: the player acts (SPEC 7.4).
- **The clock:** turns or running, the switch, 1× and 2× (SPEC 5.2).
- How M0 builds these is [SPEC 12.7](12-screen-m0.md).

## 12.3 Things in the world
| Thing | Is |
|---|---|
| The board | Notice slips pinned up, each in its own hand and its own terms |
| The chit | The hiring paper: the share, the supplies, the kin payment, the clauses; signed with a click |
| The chandler's counter | Goods laid out with prices chalked by them |
| The Companion | A book opened on the screen, printed text and margins in different hands |
| The flyleaf | *Particulars of the Bearer*: the hireling's attributes, training, and trade skills as rows of boxes pencilled in (SPEC 6.5) |
| The house copy | The same, bigger and scruffier, chained to a table |
| The map | The hireling's own drawing on a sheet, made as they see: wobbly, with their notes |
| The payday table | The take counted out in piles of coin, pushed across one share at a time |
| The marks | Chalk on the walls, in the world |

## 12.4 Voice
- **The Companion's voice is the game's voice**: an authoritative guide, digressive, dry, fond of the reader, unreliable on facts, never winking at the player about being a game.
- Adventurers talk the way adventurers like to think they talk. Hirelings talk plainly.
- Grim things happen; no gore.

## 12.5 Sound
Footsteps by floor, dripping, the river, the flame (it crackles; it gutters audibly before it goes), what moves beyond the light, and the party's voices as short barks. On `@html-games/sound`, with its `dice()`.

## 12.6 Controls *(provisional)*
Arrows or WASD to step (or a click to walk); F follow; Space wait a turn (in turns) or pause (running), `.` wait a turn either way, both shown at the foot (the user's ask, 2026-12-17); Tab turns or running; H hood; R raise, V lower; L get the next light going (from the one in hand, or by flint); G set down or take up; T the lantern's wick; O put out; C chalk; B the Companion; M the map; E act on what's in front; no key answers an order (SPEC 7.4); a held wait key keeps waiting; 1 and 2 set running's pace (SPEC 12.7). Every key has a button.
