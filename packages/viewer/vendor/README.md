# Vendored font metadata

## `bravura_metadata.json`

The SMuFL metadata for Bravura — the font `@fontsource/bravura` ships and every glyph in
`rendering/glyphs/` is drawn with.

| | |
|---|---|
| Source | <https://github.com/steinbergmedia/bravura> |
| Tag | `bravura-1.380` (`redist/bravura_metadata.json`) |
| Font version | 1.38 — **the same version `@fontsource/bravura` bundles** |
| Licence | SIL Open Font License 1.1, as the font itself |
| SHA-256 | `0cda1d44a785ad88b9e31ef4628d73e9eea3d95a9e3056251d1c1d1c62ea4191` |

### Why it is here at all

Two things in it cannot be recovered from the font file by measuring glyphs, which is how
`smuflAdvanceSpaces` and `smuflInkBox` answer everything else:

- **`engravingDefaults`** — the weights of the things that are *not* glyphs. Beam thickness,
  stem thickness, staff-line thickness, barline thicknesses and separations, leger-line
  extension, slur and tie thicknesses. A renderer draws these as rectangles and curves, so no
  amount of glyph measurement reaches them, and ScoreLabs' own values were tuned by eye
  (`ENG-W1`).
- **`glyphsWithAnchors`** — where a stem meets a notehead, where a flag attaches, and so on.

Everything else in the file — 3,262 glyph bounding boxes above all — duplicates what the
renderer already measures from the font at runtime, and measuring is better: it cannot
disagree with what is actually drawn.

### Why the renderer does not import it

It is a megabyte. `packages/viewer` publishes `dist`, and importing this would inline the whole
file into the bundle every consumer downloads — to use 27 numbers.

So this file is the **source of truth**, and `rendering/glyphs/engravingDefaults.ts` is
generated from it:

```bash
npx tsx scripts/generate-engraving-defaults.ts
```

`test/rendering/EngravingDefaults.test.ts` reads both and fails if they disagree, so the
generated copy cannot drift from the vendored one without someone being told.

### Updating

Bump `@fontsource/bravura` and this file together, at matching versions — metadata describes a
specific cut of the font, and the two drifting apart is worse than having neither. Re-run the
generator afterwards.
