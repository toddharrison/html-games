# 2. Pillars

When two ideas conflict, the one that serves these wins. Each pillar says what it rules out. The eight and their order are the design core's *(provisional)*; the wording is sharpened here.

## 2.1 You find out by trying
Nothing unknown is ever explained. What a device, a component, or a gene block does is learned by using it on something and watching what happens. The notebook writes down only what was seen, as finely as the instruments allow (SPEC 11.3), and a thing's name for what it does ("growth") appears only when the scientist has established it or the player has pencilled it as a guess.
**Rules out:** a tooltip, label, colour, or icon that tells what an unknown thing does; a component named by its effect; a "scan" or "analyse" that reveals a law without a trial; a wiki the game itself provides.

## 2.2 Results may vary
Effects have spread, and devices have flaws that show only on some uses (SPEC 10.8, 10.9). The notebook records what happened as a tally, never a probability. How many trials are enough is the player's judgement, and that judgement is the game's central risk: the device that worked three times on rats is the one carried into a fight.
**Rules out:** a percentage, a confidence bar, or a "success chance" anywhere; a flaw that shows on every use (that is a property, not a flaw); a device that does exactly the same thing every time to every body; a trial count after which the game declares a thing safe.

## 2.3 The scientist is one body
Only the scientist splices, invents, and runs tests, and only standing at the bench, the workbench, or the console. Changing the plan by day, raising an alarm, calling a specimen, or using a device means walking there and doing it. The scientist's place in the base, and the time it takes to cross it, is part of every decision.
**Rules out:** acting on a station, a lever, or the chalkboard from a menu while standing elsewhere; a hand from the sky that picks up creatures; the scientist in two rooms at once; science that runs while the scientist is somewhere else.

## 2.4 Plan, then watch, then meddle
The creatures do what the plan says, without being steered. The morning sets the plan; the day shows how it holds; the player's hands are the scientist's hands, and meddling is done by the scientist's means (SPEC 7.5): the chalkboard, the levers, the intercom, the device in hand. This is the user's pace (SPEC 1.1).
**Rules out:** selecting a specimen and clicking where it should go; a creature that obeys an order nobody gave in the world; a plan that cannot fail; a day in which the player has nothing to watch for.

## 2.5 Everything has a cause
The island, its animals, the specimens' bodies, the world's alarm, and each hero who comes are the results of simulated processes, never dealt from a table without a reason that can be traced. A flood comes from a dig below the sea line; a hero comes because of something the player did; a cave-in comes from a span the rock could not hold. (The user's standing preference: worlds come from simulation and have no artificial tells.)
**Rules out:** random events with no cause in the state; a single "heat" meter that summons trouble; a hero who has no reason; hazards placed to look interesting; a body whose abilities are not worked out from what it expresses.

## 2.6 Failure is the show
A test gone wrong should be the best thing that happens that day: seen, loud, with consequences that can be played through (SPEC 11.8). The clock drops to 1× so the player sees it. Losing a run is funny and fast: the ending comes in seconds, on a front page, and a new application is one click away.
**Rules out:** failure told only in a line of text; a disaster that ends the run with nothing to do in between; a long screen of losses; a failure that cannot be survived by quick thinking; save states to take a bad result back.

## 2.7 The interface is things in the lab
Every screen is an object in the world first: a form, a chalkboard, a notebook, a newspaper, a cage tag (SPEC 19.5). Each is as quick to use as the menu it replaces, and the best of them change what the player decides. Deadpan throughout: the objects never joke about being a game.
**Rules out:** a screen that could be an object but is a plain menu; text that winks at the player; a window of numbers no one in the lab would write down.

## 2.8 Every subject is also a worker
The creature on the test table is one that could have been sent to dig, guard, or go out tonight. A test takes a worker off its job (the roster's `test`, SPEC 12.2), may hurt or kill it, and teaches the others what the test chamber is (SPEC 8.6). Science costs the workforce.
**Rules out:** free or endless test subjects; subjects that are a different kind of thing from workers; a test with no cost to the day's plan. Lab rats are the cheap subject, and a result on a rat may not hold for a 300 kg body.

Not a pillar, but never broken: the same seed and the same inputs give the same run on any machine (SPEC 18.3).
