# HTML Games

Browser games you can play in a web page. **Play them at https://toddharrison.github.io/html-games/**

| Game | Play | About |
| --- | --- | --- |
| Behemoth Protocol | [Play](https://toddharrison.github.io/html-games/behemoth-protocol/) | A roguelike where you play the boss: drive a giant cybernetic war machine up a battlefield against a combined-arms force. [More](games/behemoth-protocol/README.md) |
| Snowline | [Play](https://toddharrison.github.io/html-games/snowline/) | A top-down survival game about a teenager alone in a mountain valley whose rules change with every seed. [More](games/snowline/README.md) |
| Don't Be a Deadhead | [Play](https://toddharrison.github.io/html-games/deadhead/) | In development: a roguelike about the captain of a worn, mortgaged freighter. Walk the deck, keep her flying, and make the payment. [More](games/deadhead/README.md) |
| Results May Vary | [Play](https://toddharrison.github.io/html-games/results-may-vary/) | In development: a roguelike about a scientist the academy threw out. Build a device you can't explain, try it on a subject, and write down what happened. [More](games/results-may-vary/README.md) |
| Half a Share | [Play](https://toddharrison.github.io/html-games/half-a-share/) | In development: a roguelike about the hireling a party of adventurers takes into the Deep for half a share. Carry their things, hold the light their magic is drawn from, and come back up to be paid. [More](games/half-a-share/README.md) |

## Development
Requires Node 22 or newer.

```sh
npm install                          # installs every game (npm workspaces)
npm run dev -w behemoth-protocol     # play a game locally
npm test                             # test every game
npm run build                        # build the whole site into dist/
```

Each game lives in `games/<name>/`; code the games share lives in `packages/<name>/` (so far [packages/sound](packages/sound/), their sound engine, and [packages/core](packages/core/), what every game's core needs: seeded random streams, integer maths, the state hash, the frame loop, input, and the determinism checks). Every push to `main` deploys the site to GitHub Pages through [.github/workflows/deploy.yml](.github/workflows/deploy.yml).

## License

All rights reserved. The source is public to read, not to reuse: see [LICENSE](LICENSE). Third-party material keeps its own terms.
