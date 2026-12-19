# The contact sheets: `@html-games/faces/sheets`

Pictures laid out to be looked over, written as PNG files. Node-only (`src/sheets/`, typechecked by
`tsconfig.node.json`; it uses `node:zlib` and `Buffer`). It knows nothing of any game and works for pictures of any
size. Half a Share's `npm run faces` is its first user (`games/half-a-share/scripts/faces.ts`): which faces, states,
seeds, and lights go on a sheet are the game's.

## What it offers
- **`Picture`**: `{ w, h, rgba }`, RGBA row by row from the top left (a `Uint8Array` or `Uint8ClampedArray`).
- **`pngOf(picture)`**: the bytes of a PNG file of it: 8-bit RGBA, rows unfiltered, deflated at level 9. The same
  pixels give the same bytes. Write them with `writeFileSync`.
- **`layOut(rows)`**: a sheet from rows of `Cell`s, top to bottom, each row left to right, the pictures' tops level.
  A `Cell` is `{ picture, scale?, mark?, label?, note? }`:
  - `scale`: screen pixels an art pixel, a whole number (default 1; anything else throws). Each art pixel is a
    `scale` × `scale` block of its colour: hard pixels, never smoothed. Cells on one sheet may differ in size and
    scale.
  - A clear pixel shows the cell's ground (a little lighter than the sheet's), so a picture's bounds show; a
    part-clear one is mixed with it in whole numbers.
  - `mark`: a frame two pixels wide, two pixels clear of the picture, in that colour. The caller says what each
    colour means.
  - `label`: digits only (anything else throws), drawn small over the cell's top left.
  - `note`: what the cell is, for the list.

  It returns `{ picture, cells }`: the sheet, and each cell where it landed (`Placed`: `n`, its number in reading
  order from 1; `row` and `col`, from 1; `x`, `y`, `w`, `h`, its picture's box on the sheet in screen pixels;
  `label`; `note`).
- **`listing(sheet)`**: a line a cell for a list file: `3. row 1, column 3: <note>`, with `, labelled <label>` where
  the label is not the cell's number.
- **`INKS`**: the sheet's ground, a cell's ground, and the labels' colour.

Nothing reads a clock or rolls a die: the same cells give the same bytes on the same Node.

## Tests
`tests/sheets.test.ts`, with small made-up pictures (sizes from 2 × 1 to 32 × 32): a PNG read back has the size and the
very pixels put in; each art pixel is a hard block where its cell says; cells don't overlap; three marks show their
own colours and an unmarked cell has none; clear and part-clear pixels over the cell's ground; labels and the list; the
same bytes twice; a scale that isn't whole and a label that isn't digits are refused.
