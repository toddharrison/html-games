# 12.7 M0's screen

What SPEC 12.2 asks for, as M0 builds it (TODO item 12). All of it *provisional*: the director's working calls, 2026-12-17, for the user to judge in play. It replaces the lines of words at the page's foot (the hands readout, the party's line, the list of keys) with pictures that carry a few of the same words.

## The rule for all of it
- **The Deep keeps the window.** Nothing has a panel, a frame, or a bar behind it: the strips are laid on the dark at the window's edges, over a darkening only, and are quiet beside the light. The hireling is never under one.
- **Pictures first, a few words under them.** Each thing is drawn in code, in the game's pixel art (whole art pixels, the palette of the figures in the Deep), and has a short dim caption in the words the foot already used. Never a number, never a bar with a scale.
- **The screen tells nothing new about the Deep.** Of the Deep it shows what the hireling knows: what the view and the log already told, and no more. Their own body and hands they know in the dark, by feel. **The party's faces are the exception (the user's call, 2026-12-18): each shows that person as they are this moment, seen or not.**
- **Every key has a button** (SPEC 12.6), beside the thing it acts on, shown only while the sim would take it (as the keys were listed), and saying its key. The game can be played through with a pointer alone.
- Less motion, for those who ask, stills every drawing here.

## The bearer (the hands strip), bottom left
One picture of the hireling, read left to right as they would stand with their back to the player, so their left is the screen's left.
- **The figure**, seen from behind, pack on: wounds marked at their places (head, each arm, body, each leg), bigger by grade, a bound one pale; breath seen in the shoulders, quick when winded; shaking when afraid; paler as blood is lost, if the sim keeps it; the pack fuller and the figure stooped when the load is heavy. Down, it lies; dead, it is still.
- **The left hand** to its left and **the right hand** to its right, each thing held drawn large beside its arm: a torch whose length is its life (whole down to a stub), a candle by its height, a lantern with its oil in the glass, its shutters open, at a slit, or shut, its flame by the wick. A burning one burns here as it does in the Deep (guttering, shrunk when drawn on); held high it is drawn raised, held low lowered. An empty hand is an open hand.
- **The hook** at the right hip, with the lantern on it.
- **The belt**: what it holds, small, in a row.
- **The pack's spare light**: each spare torch, candle, lantern, and flask drawn once.
- Captions: under each hand, what it is and how it is held, and what is left of it, in the old readout's words; under the figure, only when there is something to say, the old line of how they are and their wounds.
- Buttons: the flame keys and X (change hands) with the hands; J and I with the figure; the wait and the way up as they were listed.

## The party, bottom right
- **A face each**, drawn so each is plainly the same person as their figure in the Deep, looking out at the hireling.
- **The faces are pixels, as the game is** (the user's call, 2026-12-17): each one pixel art placed a pixel at a time, with the figures' own palette, outline, and shading, its features (eyes, brow, mouth, hair, what they wear) made of pixels. Not shapes: no circles, curves, or flat fills standing in for a face, and none scaled or smoothed. The same holds for the bearer.
- **Mood** is the face: thinks well of you, has no opinion, has had enough.
- **Each is a portrait of someone who has lived** (the user's call, 2026-12-17: more artistic, with scars, moles, brow ridges, medieval): weathered and asymmetric, each told apart by the face itself: a scar across a brow or down a cheek, a nose once broken, a mole, pocks, stubble, lines at the eyes, a heavy brow ridge, strong cheekbones, each person their own; framed as their world would frame it (a coif, an arming cap, a hood, a steel cap, a braid, a mail or quilted collar), agreeing with their figure. The marks are in the face's relief too, so a torch at one side rakes across brow, nose, and scar. **Each is drawn near to life, not a caricature** (the user's call, 2026-12-18, on seeing the faces drawn as caricatures, which was the call of the day before: "too much a caricature"): a head in a real person's proportions, nothing pushed past what a face could be; no jaw, nose, brow, or skull swollen or stretched to make the point. The three are told apart as people are: by build (lean, heavy, fine-boned) within life's range, by age and weather, by hair and what they wear, and by their marks. Mood is plain on the face without being pulled into a mask. Grim, worn people, painted soberly. The user, on seeing them drawn so (2026-12-18): good; a feature may be pushed a little past life to make a person theirs, never as far as the caricatures were, and when in doubt the face stays as it is. Who has which is in FEATURES 09.
- **In the manner of the face in an old shooter's status bar** (the user's call, 2026-12-17; its manner, not its likeness: SPEC 3): painted in many steps of each colour with the form in the paint, not outlined; filling its frame, hairline to chin; and alive: the eyes glance left and right in their own time, the face flinches when struck, sets its jaw in a fight, grows bloodier by its worst wound, and looks straight out, speaking, when their order stands. 32 art pixels square.
- **The light on the face is the light on them, cast by the light library** (the user's ask, 2026-12-17): each face is lit by `@html-games/light` with the lights falling on that person in the Deep this turn: their colour (a torch's warm, a pale's cold, the crystal's cool), their strength (the sim's light on the tile they stand on), the side they come from (a flame to their left lights that side of the face), and their flicker, shaping the face's pixels as the ground's relief is shaped. In the dark the face is dark and only the eyes catch anything. Mood is in the brow, eyes, and mouth, so it reads lit dimly from one side. It is the thing the hireling is there to mend.
- **Steel keeps its colour, and eyes catch the light** (the user's ask and call, 2026-12-18, on seeing a steel cap read as cloth by torchlight): what is metal on a face (a cap, mail) takes a light's brightness but little of its tint, so it stays cool grey beside warm skin under a torch, and keeps the shine that moves with the light. Each open eye carries one catchlight pixel on the side the strongest light on them is, in that light's colour (warm for a torch, cold for a pale); the faint glint in the dark stays. Both are the simple way, chosen over mirroring the Deep's lights in the metal (considered and put by as too much for the size; it could come later behind the same marking of what is metal). How little tint metal takes is the light library's rule (a general marking of the picture it lights), the faces its first user.
- **A face is as that person is now, in the hireling's sight or out of it** (the user's call, 2026-12-18, overturning the first rule, which kept a face as it was last seen): the light on the face is the light falling on them this moment, round a corner or across the chamber alike; their wounds, bindings, being down, out cold, struck, or in a fight are shown as they happen. Nothing about a face waits to be seen. A face's brightness is the light where they stand: someone who sees poorly because the way ahead is dark may still be well lit *(provisional)*. In the dark the face is dark, with the eyes' glint.
- **The bearer is not lit by the Deep:** the hireling knows their own body and hands in the dark.
- **Hurt** is on the face too (pained, by their worst wound; eyes shut when out cold; a binding when bound), as it is now, whether or not the hireling saw it given. Dead, the face is still and grey; gone up, the place is empty with the name.
- Captions: the name, and the old foot line's words for them.
- **Whoever's order stands** has their face marked out and the order's words under their name, so a voice from the dark has a face.
- F (follow them) is here.

## The log
The lines told stay as they are, above the bearer.

## The clock, top right
- The turn; turns or running, with the switch (Tab); 1× and 2× (keys 1 and 2), dim while in turns; hold and go on (Space) while running. Each a button.
- **Settings**, a button beside it (no key; Escape shuts it): each of running's drops to turns (something new seen, an order, being hurt: SPEC 5.2) on or off; how solid what is overhead is over a figure (SPEC 12.1; the `?overhead=` value); less motion (as the system asks, on, off). Kept for the next visit.

## Sizes
It holds together, nothing overlapping and nothing cut off, from 800 × 600 to 1920 × 1080; in a narrow window the party goes above the bearer. A phone held upright is not promised in M0.

## Not in M0
The map, the Companion, chalk, and acting on what is in front (M, B, C, E: SPEC 12.6); taking a thing from the belt or pack by picking it on the strip; sound.
