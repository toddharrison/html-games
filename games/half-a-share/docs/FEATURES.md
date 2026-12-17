# Features

What has been built, filed by system, one file each in [features/](features/). Each entry: a tag line (milestone · commit or `uncommitted` · `playtest:` pending, approved, or n/a · SPEC sections), what it does, the key files and symbols, tuning values, and **Gotcha:** lines. Where the files are: [MAP.md](MAP.md). What the shared packages built for the game is in their own docs: [`@html-games/light`](../../../packages/light/docs/FEATURES.md), [`@html-games/core`](../../../packages/core/docs/FEATURES.md) (9, the turn clock).

| File | Covers |
|---|---|
| [01-core.md](features/01-core.md) | The workspace, the packages' use, the state, streams, commands, the turn, run and replay, the guards, the deny list, the text table, the page shell |
| [02-deep.md](features/02-deep.md) | The placeholder level: its rule, tiles, the light's view of it, and its drawing |
| [03-hireling.md](features/03-hireling.md) | The hireling: who they are, the body (wounds by place, blood, breath, fear), hands and load, actions and their turns, walking and orders, the light they hold |
| [04-look.md](features/04-look.md) | The view and its camera, the baked ground, the glows, the air, how bodies are drawn, the shots |
| [05-flames.md](features/05-flames.md) | Flames in the sim: lives, heights, hood, wick, hook, lighting, striking, putting out, filling, the draught, water, the crystal that holds light, the dark's fear, the light order (L), refusals with reasons, the kit; the seam the screen reads. On the page: how each flame is drawn, the keys, the readout, what is told |
| [06-party.md](features/06-party.md) | The party of three in the sim: who they are, the seeing measure, walking by the light (pace, the light's edge, coming back), squeezing past, the route and its halts, giving up and feeling out by the wall, the four orders and how each goes, opinion and its tones, no nagging, following them (F), standing for a Wait, the commands, the scripted hireling (`npm run bot`); the seam the screen reads. Drawn: the three figures and who is drawn. On the page: what they say over the speaker (or from the dark) and in the log, an order's answers, the keys F, Enter, N, the foot line of what each thinks of you, the shots |
