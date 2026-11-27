/**
 * Side-by-side visual harness for the engraving pass tracked in
 * `documents/NOTATION.md` → "Engraving Quality".
 *
 * The left column renders with the constants and rules as they stood before the pass, the
 * right with the current ones, so a change can be judged rather than guessed at. It is a
 * looking tool, not a test — the assertions live in `test/layouts` and `test/rendering`.
 *
 * Served by the viewer's own dev server at `/harness/engraving.html`.
 */
import { DEFAULT_LAYOUT_CONFIG, LayoutConfig, calculateScoreLayout } from '../layouts';
import { Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '../models';
import { Clef, Duration } from '../models/types';
import { ScoreRenderer } from '../rendering';

/** The engine as it behaved before this pass: one hairline weight, linear spacing. */
const BEFORE: LayoutConfig = {
  ...DEFAULT_LAYOUT_CONFIG,
  thinLineWidth: 0.08,
  thickLineWidth: 0.4,
  staffLineWidth: 0.08,
  barlineWidth: 0.08,
  ledgerLineWidth: 0.08,
  stemWidth: 0.08,
  beamThickness: 0.4,
  beamSpacing: 0.33,
  spacingExponent: 1,
};

const AFTER: LayoutConfig = { ...DEFAULT_LAYOUT_CONFIG };

const pitch = (midi: number) => new Pitch(midi);
const note = (d: Duration, midi: number) => new NoteSet([new Note(d, pitch(midi))]);
const rest = (d: Duration) => new NoteSet([new Note(d, undefined, true)]);

/** The page region each case wants to look at, in page coordinates. */
interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Render the page at high resolution and blit one region of it, magnified.
 *
 * Fitting a whole A4 page into half a browser column makes every difference this harness
 * exists to show invisible — a third of a staff space is a third of a staff space. So the
 * page is drawn oversampled and the interesting rectangle is enlarged from it.
 */
function render(container: HTMLElement, config: LayoutConfig, score: Score, crop: Crop): void {
  const layout = calculateScoreLayout(score, config);
  const page = layout.pages[0];
  const oversample = 2;

  const full = document.createElement('canvas');
  full.width = page.width * oversample;
  full.height = page.height * oversample;

  const fctx = full.getContext('2d')!;
  fctx.scale(oversample, oversample);
  fctx.fillStyle = '#fff';
  fctx.fillRect(0, 0, page.width, page.height);
  new ScoreRenderer(fctx, config).render(score, layout, 0);

  const out = document.createElement('canvas');
  out.width = crop.w * oversample;
  out.height = crop.h * oversample;
  out.style.aspectRatio = `${crop.w} / ${crop.h}`;

  const octx = out.getContext('2d')!;
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, out.width, out.height);
  octx.drawImage(
    full,
    crop.x * oversample,
    crop.y * oversample,
    crop.w * oversample,
    crop.h * oversample,
    0,
    0,
    out.width,
    out.height,
  );

  // Release the full-page buffer straight away. Each one is a multi-megabyte allocation and
  // there are two per case; holding them all live is enough to make the browser drop
  // canvases from later cases and paint them blank.
  full.width = 0;
  full.height = 0;

  container.appendChild(out);
}

interface Case {
  title: string;
  note: string;
  build: () => Score;
  /** The page region worth looking at, in page coordinates. */
  crop: Crop;
  /**
   * Set for a rule that lives in code rather than in a constant. `BEFORE` cannot switch it
   * off, so there is nothing to compare against and the case renders one column. The
   * regression cover for these is the unit tests, not the eye.
   */
  currentOnly?: boolean;
}

const CASES: Case[] = [
  {
    title: 'ENG-R1 — whole-bar rests',
    note: 'Bars 2 and 4 are silent. A whole-bar rest belongs in the middle of its bar, whatever the metre.',
    build: () =>
      new Score('Whole-bar rests', '', { fifths: 0 }, [
        new Part('Violin', [
          new Staff(Clef.Treble, [
            new Measure([
              [note(Duration.Quarter, 67), note(Duration.Quarter, 69), note(Duration.Half, 71)],
            ]),
            new Measure([[rest(Duration.Whole)]]),
            new Measure([[note(Duration.Half, 72), note(Duration.Half, 71)]]),
            new Measure([[rest(Duration.Whole)]]),
          ]),
        ]),
      ]),
    crop: { x: 15, y: 128, w: 770, h: 78 },
    currentOnly: true,
  },
  {
    title: 'ENG-A1 — key signatures in C clefs',
    note: 'Four sharps in treble, alto, tenor and bass. Alto and tenor used to borrow the bass table, putting every accidental on the wrong line.',
    build: () =>
      new Score('C clefs', '', { fifths: 4 }, [
        new Part('Violin', [new Staff(Clef.Treble, [new Measure([[note(Duration.Whole, 69)]])])]),
        new Part('Viola', [new Staff(Clef.Alto, [new Measure([[note(Duration.Whole, 60)]])])]),
        new Part('Cello', [new Staff(Clef.Tenor, [new Measure([[note(Duration.Whole, 57)]])])]),
        new Part('Bass', [new Staff(Clef.Bass, [new Measure([[note(Duration.Whole, 50)]])])]),
      ]),
    crop: { x: 15, y: 120, w: 330, h: 350 },
  },
  {
    title: 'ENG-A2 — key-change cancellation naturals',
    note: 'Four sharps, then two sharps, then C major. Without cancellation the change to C printed nothing at all and the sharps silently stayed in force.',
    build: () =>
      new Score('Key changes', '', { fifths: 4 }, [
        new Part('Flute', [
          new Staff(Clef.Treble, [
            new Measure([[note(Duration.Whole, 69)]]),
            new Measure([[note(Duration.Whole, 71)]]).withKeySignature({ fifths: 2 }),
            new Measure([[note(Duration.Whole, 72)]]),
            new Measure([[note(Duration.Whole, 74)]]).withKeySignature({ fifths: 0 }),
          ]),
        ]),
      ]),
    crop: { x: 15, y: 128, w: 770, h: 78 },
    currentOnly: true,
  },
  {
    title: 'ENG-W2 — minim and semibreve glyphs',
    note: 'Whole, half and quarter noteheads. The first two used to be the quarter’s outline; they are now their own shapes, the semibreve half again as wide with its counter across the tilt.',
    build: () =>
      new Score('Noteheads', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([[note(Duration.Whole, 71)]]),
            new Measure([[note(Duration.Half, 71), note(Duration.Half, 67)]]),
            new Measure([
              [note(Duration.Quarter, 71), note(Duration.Quarter, 67), note(Duration.Half, 64)],
            ]),
          ]),
        ]),
      ]),
    crop: { x: 15, y: 128, w: 500, h: 78 },
    currentOnly: true,
  },
  {
    title: 'Wide-range beam groups — every notehead on the stem side',
    note: 'Each bar beams an outlying note to three close ones. The beam has to move clear of the outlier rather than passing between the noteheads, which made the group read as half up-stemmed and half down-stemmed.',
    build: () =>
      new Score('Wide beams', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([[91, 57, 59, 55].map((m) => note(Duration.Eighth, m))]),
            new Measure([[45, 86, 88, 84].map((m) => note(Duration.Eighth, m))]),
            // Six sixteenths with an outlier: two beams, so the inner one is the crowding risk.
            new Measure([[72, 74, 76, 55, 77, 79].map((m) => note(Duration.Sixteenth, m))]),
          ]),
        ]),
      ]),
    crop: { x: 15, y: 100, w: 770, h: 210 },
    currentOnly: true,
  },
  {
    title: 'Clef size — treble and bass at their conventional heights',
    note: 'A G clef spans about seven staff spaces, an F clef about three and a half. Ours were drawn at 79% and 86% of that.',
    build: () =>
      new Score('Clefs', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [new Measure([[note(Duration.Whole, 71)]])]),
          new Staff(Clef.Bass, [new Measure([[note(Duration.Whole, 50)]])]),
        ]),
      ]),
    crop: { x: 15, y: 120, w: 300, h: 200 },
    currentOnly: true,
  },
  {
    title: 'ENG-S1 — the spacing curve',
    note: 'A bar of four quarters, then whole / half / quarters / eighths. Linear spacing leaves holes round the long notes and crushes the short ones.',
    build: () =>
      new Score('Spacing', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                note(Duration.Quarter, 60),
                note(Duration.Quarter, 62),
                note(Duration.Quarter, 64),
                note(Duration.Quarter, 65),
              ],
            ]),
            new Measure([[note(Duration.Whole, 67)]]),
            new Measure([[note(Duration.Half, 67), note(Duration.Half, 65)]]),
            new Measure([
              [
                note(Duration.Half, 64),
                note(Duration.Eighth, 62),
                note(Duration.Eighth, 64),
                note(Duration.Eighth, 65),
                note(Duration.Eighth, 67),
              ],
            ]),
          ]),
        ]),
      ]),
    crop: { x: 15, y: 128, w: 770, h: 78 },
  },
  {
    title: 'ENG-W1 — stroke weights',
    note: 'Staff lines, barlines, ledger lines, stems and beams each read at their own weight now, instead of sharing one hairline.',
    build: () =>
      new Score('Weights', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                note(Duration.Eighth, 67),
                note(Duration.Eighth, 69),
                note(Duration.Sixteenth, 71),
                note(Duration.Sixteenth, 69),
                note(Duration.Eighth, 67),
                note(Duration.Quarter, 84),
              ],
            ]),
            new Measure([
              [
                note(Duration.Sixteenth, 55),
                note(Duration.Sixteenth, 57),
                note(Duration.Sixteenth, 59),
                note(Duration.Sixteenth, 60),
                note(Duration.Half, 64),
              ],
            ]),
          ]),
        ]),
      ]),
    crop: { x: 15, y: 108, w: 480, h: 120 },
  },
  {
    title: 'ENG-S2 — the last system is not stretched',
    note: 'Thirteen bars over a four-bar system leaves one bar at the end. It keeps the density of the rest of the piece rather than spreading across the page.',
    build: () =>
      new Score('Last system', '', { fifths: 0 }, [
        new Part('Flute', [
          new Staff(
            Clef.Treble,
            Array.from(
              { length: 13 },
              (_, i) =>
                new Measure([
                  [
                    note(Duration.Quarter, 65 + (i % 5)),
                    note(Duration.Quarter, 67 + (i % 3)),
                    note(Duration.Half, 64 + (i % 4)),
                  ],
                ]),
            ),
          ),
        ]),
      ]),
    crop: { x: 12, y: 120, w: 772, h: 350 },
    currentOnly: true,
  },
];

const root = document.getElementById('cases')!;

// `?case=N` renders one case on its own. Ten oversampled page buffers on one screen is
// enough to make the browser drop the later canvases, and a short page is easier to look at.
const only = new URLSearchParams(location.search).get('case');
const selected = only === null ? CASES : [CASES[Number(only)]].filter(Boolean);

for (const c of selected) {
  const section = document.createElement('section');
  section.className = 'case';
  section.innerHTML = `<h3>${c.title}</h3><p class="note">${c.note}</p>`;

  const cols = document.createElement('div');
  cols.className = 'cols';

  const columns = c.currentOnly
    ? ([['Current', AFTER, 'after']] as const)
    : ([
        ['Before', BEFORE, 'before'],
        ['After', AFTER, 'after'],
      ] as const);

  if (c.currentOnly) cols.style.gridTemplateColumns = '1fr';

  for (const [label, config, cls] of columns) {
    const col = document.createElement('div');
    col.className = `col ${cls}`;
    col.innerHTML = `<h2>${label}</h2>`;
    const wrap = document.createElement('div');
    render(wrap, config, c.build(), c.crop);
    col.appendChild(wrap);
    cols.appendChild(col);
  }

  section.appendChild(cols);
  root.appendChild(section);
}
