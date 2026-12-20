# @html-games/faces

Faces for the games in this repository, put together from parts instead of drawn whole: a game cuts its pixel-art heads into builds, noses, brows, eyes, mouths, hair, dress, and marks, and a person is a short recipe naming one of each and their colours. From a recipe the package makes the picture, in every state the parts can show (a mood, a blink, a wound), with one dark line round the outside, and the face's shape for a light to fall on. It picks a person from a seed, the same on every machine, only from parts that fit their build, and says what is wrong with a face that isn't whole. Made for [Half a Share](../../games/half-a-share/), its first user.

- `@html-games/faces`: the parts' format, the putting together, the fit rule, the pick. Pure, safe in a game's simulation.
- `@html-games/faces/relief`: a face's shape for the light.
- `@html-games/faces/sheets`: contact sheets as PNG files, in Node.
- `@html-games/faces/desk`: the face desk, a page for working on a game's faces: every part, colour, and measure a control, the fit rule shown, the face in its states under a light that moves, people from seeds, colours tuned by eye, and a recipe out and in.

Rules are in [CLAUDE.md](CLAUDE.md); what is built is in [docs/FEATURES.md](docs/FEATURES.md).
