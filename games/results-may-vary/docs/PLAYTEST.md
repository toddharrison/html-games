# Playtest findings
Evaluate these, move into the spec and features after discussion. These may be covered by future features.

Each note below has where it went (2026-12-11). The decisions are in `spec/21-decisions.md`'s top block; the plan is `TODO.md`'s M0 items 13–16 and the later milestones.

* the scientist can't climb up a one block height
  * → built (uncommitted): SPEC 8.3 already gave it; SPEC 7.2 now says so. Every body steps up and down a ledge its height less one.
* a giant rat can be returned to the rat rack
  * → a bug against SPEC 8.2 (a rack holds what shares a cell). Rule written in SPEC 8.8: a body that outgrows where it is kept is out of it. TODO item 14.
* a giant rat on the rat rack has a invisible bounding box that prevents clicking
  * → a bug; goes with the note above. No body takes clicks beyond its drawn shape. TODO item 14.
* the scribble signature parts get drawn at the same time, instead of in order
  * a name is drawn immediately instead of being rendered like a signature
  * the signature is drawn slowly again after submitting the form
  * → SPEC 4.4 (the signature). TODO item 14.
* building devices should be a minigame for the player, not a progress bar. same with gene splicing
  * parts that you can work with
  * ways of attaching
  * rotating pieces around
  * should be fun for the player
  * duct tape
  * might sometimes explode if wired wrong
  * tools to scan different components
  * → the user's call, recorded in SPEC 10.1 and 9.6. Needs a design pass together (Q66) before it is built: TODO item 13 (the workbench, with the other forms); splicing's at M3.
* when the game starts, start zoomed out, pause, then zoom in to the base all the way to start the game
  * → SPEC 19.2 (the opening). TODO item 14.
* the application for research funding, starting page, should look like it has the mad scientist proposal (messy stapled set of papers with words and charts?) included with it
  * → SPEC 4.4 (the proposal). TODO item 16.
* sometimes the lab is two tall, and sometimes it's three, is this because of the materials above it?
  * → no: the base sits in a lava tube, and the flow that left the tube made it 2 or 3 cells tall (SPEC 5.2). Kept, since it comes from the island's making; M1's geology is to make the cause readable (a thicker flow, a taller tube). The lower level is always 3.
* it might be fun to have a bottom panel, kind of like in doom, where you can see the scientists facial expressions as he tries things, and see his health, what he's carrying etc.
  * → the user's call, SPEC 19.2 (the scientist's panel), Q67. TODO item 15; the hand's tag and the health line built this session move into it.
* i need a way to retart the game
  * → built (uncommitted): *Withdraw the application* on the notebook's inside cover (N, first tab) ends the run and offers *New application*. Not while paused. The dev panel (TODO item 12) gets a plain reset too.
* making himself a bit larger, the scientist breaks the game
  * → half built (uncommitted): a scientist a cell too tall now crawls. Still refused every station, which the bot shows ends 9 runs in 30. SPEC 7.1 now lets them stoop and work, slower. TODO item 14.
* storms, weather, rain, lighting, wind, etc.
  * → the user's ask, framed in SPEC 5.9 (Q68): the sky and rain at M1, what storms do to the world at M4.

## Second playtest: the bench (2026-12-12)
Where each went: SPEC 10.1 (the second playtest's calls), `spec/21-decisions.md`'s top block, Q72 and Q73; built as the second pass of TODO item 13.

* i created a device, tested it, and went back to charge it. I can't work on the same device, i should be able to
  * → a device in hand or lying on the bench is opened on the benchtop as built, changed, and closed again; it keeps its number, page, and flaws.
* flip a component vertically or horizontally, in addition to rotate
  * → F and V at the bench.
* the uses should depend on the power sources i give it, and they should empty (the battery, the glass flasks)
  * → sources hold measures; a use draws on the lines that feed it; no count of charges.
* i can refill or recharge used components at the desk using tools i have there
  * → a dynamo, a bellows, a burner, a cradle at the workbench ("the desk" read as the workbench).
* the sources should be components, like an empty vial. i have to fill it at one of the supplier tools to have a source in it. batteries are empty and need to be charged, never provide source fuel from the components
  * → glass vials and battery packs are components in the stores, each kept with what it holds, empty until filled at a tool; one vial takes pneuma, caloric, or od. Agreed by the user, who added that vials may come in different shapes with different properties: and that the glass could control the rate of flow (the volume put in the system): a phial, a vial, a bulb, a thistle tube, each with what it holds and what it lets through a use; and that flow should have real effects on the outcome: the volume an inlet is given is how far it raises its quality (SPEC 10.7).
* not all cases should be rectangles
  * → the pistol, bulbed, and yoke cases beside the three.
* copper connectors that can supply two types, like a cross over that keeps two lines separate
  * → copper: a crossover and a double bend.
* i would also like to be able to zoom in closer
  * → the cutaway zooms in to 64 px a cell. The benchtop is not zoomed and the wheel is left as it was (the user's, the same day).
* we need a wall rack to store the devices when not in use
  * → the device rack on the wall at the workbench: SPEC 6.3, 7.4, Q74.
