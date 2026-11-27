/**
 * Visual harness for the *vertical order* of everything that attaches to a note or a staff.
 *
 * The engraving harness next door looks at how single symbols are drawn; this one looks at
 * where they end up once several of them want the same strip of paper. Each case loads one
 * short passage carrying a deliberate pile-up — articulation under ornament under slur under
 * text, dynamics against lyrics against pedal — so the resulting order can be read off and
 * compared with Behind Bars (Gould, ch. on the vertical order of signs).
 *
 * `?case=N` renders one case on its own; `&boxes=1` overlays the rectangles each element
 * registered with the `VerticalStackEngine`, which is the only way to see *why* something
 * was pushed where it was.
 *
 * Served by the viewer's own dev server at `/harness/stacking.html`.
 */
import { DEFAULT_LAYOUT_CONFIG, LayoutConfig, calculateScoreLayout } from '../layouts';
import { Measure, Note, NoteSet, Part, Pitch, Score, Staff } from '../models';
import {
  Arpeggio,
  Articulation,
  Bowing,
  Clef,
  Duration,
  Dynamic,
  HairpinType,
  HarmonicType,
  NoteheadShape,
  Ornament,
  OttavaPlacement,
  OttavaType,
  Syllabic,
} from '../models/types';
import { ScoreRenderer } from '../rendering';
import { STACK_PRIORITY, StackCategory } from '../rendering/StackPriority';
import { VerticalStackEngine } from '../rendering/VerticalStackEngine';

const params = new URLSearchParams(location.search);
const SHOW_BOXES = params.get('boxes') === '1';

/* ------------------------------------------------------------------ *
 * Occupancy tap
 *
 * The renderer builds its own stack engine per staff, so there is no seam to pass a
 * recorder through. Patching the prototype from the harness records every rectangle
 * without the production code knowing anything about it.
 * ------------------------------------------------------------------ */
interface Box {
  x1: number;
  x2: number;
  y1: number;
  y2: number;
  seq: number;
  /** The stack category that claimed the space. */
  owner: StackCategory;
  /** How far from the staff that category belongs — see `STACK_PRIORITY`. */
  rank: number;
}
let recorded: Box[] = [];
let seq = 0;

const originalRegister = VerticalStackEngine.prototype.registerOccupancy;

VerticalStackEngine.prototype.registerOccupancy = function (
  x1: number,
  x2: number,
  y1: number,
  y2: number,
  category: StackCategory,
) {
  recorded.push({
    x1,
    x2,
    y1: Math.min(y1, y2),
    y2: Math.max(y1, y2),
    seq: seq++,
    owner: category,
    rank: STACK_PRIORITY[category],
  });
  return originalRegister.call(this, x1, x2, y1, y2, category);
};

/**
 * Colour by how far out the category belongs, so the picture reads as a gradient from the staff
 * outward and a box in the wrong band shows up as a colour out of sequence.
 */
const hueFor = (owner: StackCategory) => (STACK_PRIORITY[owner] / 130) * 280;

/* ------------------------------------------------------------------ *
 * Score-building shorthand
 * ------------------------------------------------------------------ */
type Overrides = Parameters<Note['copyWith']>[0];

const p = (midi: number) => new Pitch(midi);

/** One note, optionally carrying any of the fifty-odd attachable fields. */
const n = (d: Duration, midi: number, o: Overrides = {}) =>
  new NoteSet([new Note(d, p(midi)).copyWith(o)]);

/** A chord: several noteheads sharing one stem, attachments on the first note. */
const chord = (d: Duration, midis: number[], o: Overrides = {}) =>
  new NoteSet(midis.map((m, i) => (i === 0 ? new Note(d, p(m)).copyWith(o) : new Note(d, p(m)))));

const lyric = (text: string) => ({ text, syllabic: Syllabic.Single });

const bar = (sets: NoteSet[]) => new Measure([sets]);

const treble = (measures: Measure[]) => new Staff(Clef.Treble, measures);

/**
 * The title is passed for readability at the call site and then dropped: the crop is framed
 * from the ink on the page, and a title at the top of the sheet would drag every case's
 * frame up to it.
 */
const oneStaff = (_title: string, measures: Measure[], part = 'Violin') =>
  new Score('', '', { fifths: 0 }, [new Part(part, [treble(measures)])]);

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */

/**
 * Crop to the band around the first system rather than to hand-measured page coordinates.
 *
 * Every case here is one or two systems of one or two staves, and what matters is the
 * clearance above and below them — a fixed crop would clip exactly the marks under test as
 * soon as a case stacked one element more than the last.
 */
function systemCrop(
  layout: ReturnType<typeof calculateScoreLayout>,
  config: LayoutConfig,
  boxes: Box[],
  inkTop: number,
  inkBottom: number,
) {
  const page = layout.pages[0];
  const staves = page.systemLayouts.flatMap((s) => s.staffLayouts);
  const ls = config.staffLineSpacing;

  // A band around the staves, widened to hold both everything that claimed space in the
  // engine *and* everything that was merely drawn. The second half matters more than the
  // first: the marks that never register — ottava lines, tuplet brackets, voltas, rehearsal
  // marks — are exactly the ones this harness exists to catch, and a crop taken from the
  // registered boxes alone would quietly leave them off the picture.
  let top = Math.min(...staves.map((s) => s.y)) - ls * 6;
  let bottom = Math.max(...staves.map((s) => s.y)) + ls * 8;

  for (const box of boxes) {
    top = Math.min(top, box.y1 - ls * 1.5);
    bottom = Math.max(bottom, box.y2 + ls * 1.5);
  }
  top = Math.min(top, inkTop - ls);
  bottom = Math.max(bottom, inkBottom + ls);

  const left = Math.min(...staves.map((s) => s.x - s.preMeasureLayout.width)) - ls;
  const right = Math.max(...staves.map((s) => s.x + s.width)) + ls;
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  return {
    x,
    y,
    w: Math.min(page.width, right) - x,
    h: Math.min(page.height, bottom) - y,
  };
}

/** The first and last page rows carrying any ink, within the horizontal band given. */
function inkBounds(
  ctx: CanvasRenderingContext2D,
  oversample: number,
  x: number,
  w: number,
  pageHeight: number,
): { top: number; bottom: number } {
  const px = Math.max(0, Math.floor(x * oversample));
  const pw = Math.max(1, Math.floor(w * oversample));
  const ph = Math.floor(pageHeight * oversample);
  const { data } = ctx.getImageData(px, 0, pw, ph);

  let first = -1;
  let last = -1;

  for (let row = 0; row < ph; row++) {
    let inked = false;

    for (let col = 0; col < pw; col++) {
      // The page is painted white first, so anything appreciably darker is a mark.
      if (data[(row * pw + col) * 4] < 200) {
        inked = true;
        break;
      }
    }
    if (!inked) continue;
    if (first === -1) first = row;
    last = row;
  }

  if (first === -1) return { top: 0, bottom: pageHeight };
  return { top: first / oversample, bottom: last / oversample };
}

function render(container: HTMLElement, config: LayoutConfig, score: Score): Box[] {
  recorded = [];
  seq = 0;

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

  const page1 = layout.pages[0];
  const staves1 = page1.systemLayouts.flatMap((sl) => sl.staffLayouts);
  const bandX = Math.max(
    0,
    Math.min(...staves1.map((sl) => sl.x - sl.preMeasureLayout.width)) - config.staffLineSpacing,
  );
  const bandW = Math.min(page.width, Math.max(...staves1.map((sl) => sl.x + sl.width))) - bandX;
  const ink = inkBounds(fctx, oversample, bandX, bandW, page.height);

  if (SHOW_BOXES) {
    fctx.save();
    fctx.lineWidth = 0.5;
    fctx.font = '5px ui-sans-serif, system-ui, sans-serif';
    fctx.textBaseline = 'bottom';
    for (const box of recorded) {
      fctx.strokeStyle = `hsl(${hueFor(box.owner)}deg 80% 45% / 0.8)`;
      fctx.fillStyle = `hsl(${hueFor(box.owner)}deg 80% 35% / 0.9)`;
      fctx.strokeRect(box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1);
      fctx.fillText(String(box.seq), box.x1 + 0.5, box.y1 - 0.5);
    }
    fctx.restore();
  }

  const crop = systemCrop(layout, config, recorded, ink.top, ink.bottom);
  const out = document.createElement('canvas');
  out.width = crop.w * oversample;
  out.height = crop.h * oversample;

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

  // Each full-page buffer is multi-megabyte; holding them all live is enough to make the
  // browser drop canvases from later cases and paint them blank.
  full.width = 0;
  full.height = 0;

  container.appendChild(out);
  return recorded;
}

/**
 * The registrations as a table, sorted the way the page reads them: outermost above the
 * staff first, outermost below last. Judging an order from overlapping rectangles alone is
 * guesswork; this is the same information as a list.
 */
function boxTable(boxes: Box[], staffY: number, ls: number): HTMLElement {
  const table = document.createElement('table');
  table.className = 'boxes';
  const rows = [...boxes].sort((a, b) => a.y1 - b.y1);
  table.innerHTML =
    '<thead><tr><th>#</th><th>category</th><th>rank</th><th>x</th>' +
    '<th>top (staff spaces)</th><th>bottom</th><th>height</th></tr></thead>';
  const body = document.createElement('tbody');

  for (const box of rows) {
    const sp = (y: number) => (((y - staffY) / ls) * 2).toFixed(1);
    const tr = document.createElement('tr');
    tr.innerHTML =
      `<td>${box.seq}</td>` +
      `<td style="color:hsl(${hueFor(box.owner)}deg 80% 35%)">${box.owner}</td>` +
      `<td>${box.rank}</td>` +
      `<td>${box.x1.toFixed(0)}–${box.x2.toFixed(0)}</td>` +
      `<td>${sp(box.y1)}</td><td>${sp(box.y2)}</td>` +
      `<td>${((box.y2 - box.y1) / ls).toFixed(2)} sp</td>`;
    body.appendChild(tr);
  }
  table.appendChild(body);
  return table;
}

interface Case {
  title: string;
  /** What the passage contains. */
  note: string;
  /** What Behind Bars says the order should be. */
  expect: string;
  build: () => Score;
  config?: Partial<LayoutConfig>;
}

const CASES: Case[] = [
  {
    title: 'ST-1 — above the staff: articulation → ornament → slur → text',
    note: 'Stem-down notes, so the articulations go above. Each note carries staccato + accent, a trill, and the passage carries a slur and the instruction "sul pont.".',
    expect:
      'Behind Bars: articulations sit closest to the notehead, ornaments just outside them, the slur outside both, and words outside everything. Nothing may overlap.',
    build: () =>
      oneStaff('Above stack', [
        bar([
          n(Duration.Quarter, 79, {
            articulations: [Articulation.Staccato, Articulation.Accent],
            ornament: Ornament.Trill,
            slurs: [{ placement: 'start', number: 1 }],
            staffText: 'sul pont.',
          }),
          n(Duration.Quarter, 81, {
            articulations: [Articulation.Staccato, Articulation.Accent],
            ornament: Ornament.Mordent,
          }),
          n(Duration.Quarter, 79, { articulations: [Articulation.Tenuto] }),
          n(Duration.Quarter, 77, {
            articulations: [Articulation.Staccato],
            slurs: [{ placement: 'stop', number: 1 }],
          }),
        ]),
      ]),
  },
  {
    title: 'ST-2 — below the staff: articulation → slur → dynamic → hairpin → lyric → pedal',
    note: 'Stem-up notes, so the articulations go below, and the bar also carries a dynamic, a hairpin to a second dynamic, one line of lyrics and a sustain pedal.',
    expect:
      'Behind Bars: articulations then the slur nearest the staff; dynamics and their hairpins share one level below those; lyrics below that; the pedal outermost of all.',
    build: () =>
      oneStaff('Below stack', [
        bar([
          n(Duration.Quarter, 60, {
            articulations: [Articulation.Staccato],
            slurs: [{ placement: 'start', number: 1 }],
            dynamic: Dynamic.P,
            hairpin: { type: HairpinType.Crescendo, placement: 'start' },
            lyric: lyric('Kyri-'),
            pedal: { type: 'sustain', placement: 'start' },
          }),
          n(Duration.Quarter, 62, { articulations: [Articulation.Staccato], lyric: lyric('e') }),
          n(Duration.Quarter, 64, { articulations: [Articulation.Tenuto], lyric: lyric('e-') }),
          n(Duration.Quarter, 65, {
            articulations: [Articulation.Accent],
            slurs: [{ placement: 'stop', number: 1 }],
            dynamic: Dynamic.F,
            hairpin: { type: HairpinType.Crescendo, placement: 'stop' },
            lyric: lyric('lei-'),
            pedal: { type: 'sustain', placement: 'stop' },
          }),
        ]),
      ]),
  },
  {
    title: 'ST-3 — the dynamic level must not step with the melody',
    note: 'Four dynamics in one system under a line that dives two ledger lines below the staff and climbs back. Bar 3 is the low one.',
    expect:
      'Behind Bars: dynamics in a passage line up on one horizontal level, taken from the lowest note in the passage — not one level per bar and not one per note.',
    build: () =>
      oneStaff('Dynamic level', [
        bar([
          n(Duration.Half, 76, { dynamic: Dynamic.P }),
          n(Duration.Half, 74, { dynamic: Dynamic.MF }),
        ]),
        bar([n(Duration.Whole, 72)]),
        bar([n(Duration.Half, 48, { dynamic: Dynamic.FF }), n(Duration.Half, 50)]),
        bar([n(Duration.Whole, 71, { dynamic: Dynamic.PP })]),
      ]),
    // All four bars on one system: the level is only comparable within a system, since a
    // system break is where a printed score is free to start again.
    config: { measuresPerLine: 4, staffLineSpacing: 11 },
  },
  {
    title: 'ST-4 — hairpin between two dynamics',
    note: 'p — cresc. wedge — f, all in one bar, over notes that stay inside the staff.',
    expect:
      'Behind Bars: the wedge is centred on the same level as the dynamics either side of it, and starts and stops clear of their letters. A wedge sitting below the letters it joins is wrong.',
    build: () =>
      oneStaff('Hairpin level', [
        bar([
          n(Duration.Quarter, 67, {
            dynamic: Dynamic.P,
            hairpin: { type: HairpinType.Crescendo, placement: 'start' },
          }),
          n(Duration.Quarter, 69),
          n(Duration.Quarter, 71),
          n(Duration.Quarter, 72, {
            dynamic: Dynamic.F,
            hairpin: { type: HairpinType.Crescendo, placement: 'stop' },
          }),
        ]),
        bar([
          n(Duration.Quarter, 72, {
            dynamic: Dynamic.F,
            hairpin: { type: HairpinType.Decrescendo, placement: 'start' },
          }),
          n(Duration.Quarter, 71),
          n(Duration.Quarter, 69),
          n(Duration.Quarter, 67, {
            dynamic: Dynamic.PP,
            hairpin: { type: HairpinType.Decrescendo, placement: 'stop' },
          }),
        ]),
      ]),
  },
  {
    title: 'ST-5 — the lyric baseline must not follow the tune',
    note: 'One line of text under a melody that drops well below the staff in the middle of the bar.',
    expect:
      'Behind Bars: lyrics sit on one baseline for the whole system, low enough to clear the lowest note. A syllable that rides up under a high note breaks the line of the text.',
    build: () =>
      oneStaff(
        'Lyric baseline',
        [
          bar([
            n(Duration.Quarter, 72, { lyric: lyric('A') }),
            n(Duration.Quarter, 74, { lyric: lyric('men') }),
            n(Duration.Quarter, 52, { lyric: lyric('for') }),
            n(Duration.Quarter, 76, { lyric: lyric('aye') }),
          ]),
          bar([
            n(Duration.Quarter, 77, { lyric: lyric('and') }),
            n(Duration.Quarter, 50, { lyric: lyric('ev') }),
            n(Duration.Half, 72, { lyric: lyric('er') }),
          ]),
        ],
        'Soprano',
      ),
  },
  {
    title: 'ST-6 — two verses, dynamics and a pedal all below',
    note: 'Two lyric lines, a dynamic, a hairpin and a pedal line under the same bar.',
    expect:
      'Behind Bars: verse 1 then verse 2, evenly spaced and each on its own baseline; the pedal below the words; dynamics for a vocal line move above the staff rather than fighting the text.',
    build: () =>
      oneStaff(
        'Two verses',
        [
          bar([
            n(Duration.Quarter, 67, {
              lyrics: [lyric('Glo-'), lyric('Sanc-')],
              dynamic: Dynamic.MP,
              hairpin: { type: HairpinType.Crescendo, placement: 'start' },
              pedal: { type: 'sustain', placement: 'start' },
            }),
            n(Duration.Quarter, 69, { lyrics: [lyric('ri-'), lyric('tus')] }),
            n(Duration.Quarter, 71, { lyrics: [lyric('a'), lyric('De-')] }),
            n(Duration.Quarter, 72, {
              lyrics: [lyric('in'), lyric('us')],
              dynamic: Dynamic.F,
              hairpin: { type: HairpinType.Crescendo, placement: 'stop' },
              pedal: { type: 'sustain', placement: 'stop' },
            }),
          ]),
        ],
        'Soprano',
      ),
  },
  {
    title: 'ST-7 — slur over articulations',
    note: 'A slurred phrase where every note also carries a staccato dot — the standard portato/staccato-under-slur figure.',
    expect:
      'Behind Bars: the dots stay next to the noteheads and the slur arches outside them, clearing every dot. A slur drawn through the dots, or dots pushed out past the slur, are both wrong.',
    build: () =>
      oneStaff('Slur over dots', [
        bar([
          n(Duration.Eighth, 72, {
            articulations: [Articulation.Staccato],
            slurs: [{ placement: 'start', number: 1 }],
          }),
          n(Duration.Eighth, 74, { articulations: [Articulation.Staccato] }),
          n(Duration.Eighth, 76, { articulations: [Articulation.Staccato] }),
          n(Duration.Eighth, 77, { articulations: [Articulation.Staccato] }),
          n(Duration.Eighth, 79, { articulations: [Articulation.Staccato] }),
          n(Duration.Eighth, 77, { articulations: [Articulation.Staccato] }),
          n(Duration.Eighth, 76, { articulations: [Articulation.Staccato] }),
          n(Duration.Eighth, 74, {
            articulations: [Articulation.Staccato],
            slurs: [{ placement: 'stop', number: 1 }],
          }),
        ]),
      ]),
  },
  {
    title: 'ST-8 — tuplet bracket against slur and articulation',
    note: 'Two triplets: the first unbeamed so it keeps its bracket, both slurred, both with accents.',
    expect:
      'Behind Bars (p. 210): the bracket sits just outside the stems, the slur outside the bracket, and a fully beamed tuplet drops the bracket and keeps only the number.',
    build: () =>
      oneStaff('Tuplet stack', [
        bar([
          n(Duration.Quarter, 72, {
            tuplet: { actual: 3, normal: 2, type: 'start' },
            articulations: [Articulation.Accent],
            slurs: [{ placement: 'start', number: 1 }],
          }),
          n(Duration.Quarter, 74, {
            tuplet: { actual: 3, normal: 2, type: 'middle' },
            articulations: [Articulation.Accent],
          }),
          n(Duration.Quarter, 76, {
            tuplet: { actual: 3, normal: 2, type: 'stop' },
            articulations: [Articulation.Accent],
            slurs: [{ placement: 'stop', number: 1 }],
          }),
          n(Duration.Quarter, 77),
        ]),
      ]),
  },
  {
    title: 'ST-9 — ottava over ledger lines, with text and a trill under it',
    note: 'An 8va passage three ledger lines up, carrying a trill and the instruction "dolciss." on the same notes.',
    expect:
      'Behind Bars: the 8va line runs above everything it covers — ledger lines, ornaments and any words. Words and ornaments belong between the notes and the line, not through it.',
    build: () =>
      oneStaff('Ottava stack', [
        bar([
          n(Duration.Quarter, 91, {
            ottava: { type: OttavaType.OttavaAlta, placement: OttavaPlacement.Start },
            ornament: Ornament.Trill,
            staffText: 'dolciss.',
          }),
          n(Duration.Quarter, 93),
          n(Duration.Quarter, 95, { ornament: Ornament.Turn }),
          n(Duration.Quarter, 96, {
            ottava: { type: OttavaType.OttavaAlta, placement: OttavaPlacement.Stop },
          }),
        ]),
      ]),
  },
  {
    title: 'ST-10 — fermata, marcato and breath mark over a chord',
    note: 'A chord under a fermata that also carries marcato, staccato and a trill, with a breath mark on the following note.',
    expect:
      'Behind Bars: the fermata is the outermost of the note-attached signs — above the trill as well as above the marcato, which is above the staccato. All of them sit above the staff whichever way the stem points.',
    build: () =>
      oneStaff('Fermata stack', [
        bar([
          chord(Duration.Half, [60, 64, 67], {
            articulations: [Articulation.Staccato, Articulation.Marcato, Articulation.Fermata],
            ornament: Ornament.Trill,
          }),
          n(Duration.Half, 72, { articulations: [Articulation.BreathMark] }),
        ]),
      ]),
  },
  {
    title: 'ST-11 — bowing, harmonic and fingering with articulations',
    note: 'String writing: down-bow, a natural harmonic, a fingering number and an accent on the same notes.',
    expect:
      'Behind Bars: the bowing sign is the outermost of these, above the articulation; fingering sits closest to the notehead of all, inside any slur.',
    build: () =>
      oneStaff('String marks', [
        bar([
          n(Duration.Quarter, 76, {
            bowing: Bowing.DownBow,
            articulations: [Articulation.Accent],
            fingering: 2,
          }),
          n(Duration.Quarter, 77, { bowing: Bowing.UpBow, fingering: 3 }),
          n(Duration.Quarter, 79, {
            harmonic: { type: HarmonicType.Natural },
            articulations: [Articulation.Staccato],
          }),
          n(Duration.Quarter, 81, { bowing: Bowing.DownBow, articulations: [Articulation.Tenuto] }),
        ]),
      ]),
  },
  {
    title: 'ST-12 — chord symbols above a written-out part',
    note: 'Chord symbols on a lead-sheet-style bar whose melody reaches above the staff, with a staff instruction on the same beat.',
    expect:
      'Behind Bars / lead-sheet practice: chord symbols run on one level above the staff, clear of the notes and of any words, and the words go above them.',
    build: () =>
      oneStaff('Chord symbols', [
        bar([
          n(Duration.Quarter, 84, { chord: 'Cmaj7', staffText: 'swing' }),
          n(Duration.Quarter, 79, { chord: 'A7' }),
          n(Duration.Quarter, 88, { chord: 'Dm7' }),
          n(Duration.Quarter, 76, { chord: 'G13' }),
        ]),
      ]),
  },
  {
    title: 'ST-13 — figured bass, roman numerals and a below-staff dynamic',
    note: 'A bass line carrying stacked figures, a harmonic analysis under those, and a dynamic.',
    expect:
      'The figures sit immediately under the staff, the analysis below them, and the dynamic clear of both. Nothing here may share a line.',
    build: () =>
      new Score('', '', { fifths: 0 }, [
        new Part('Continuo', [
          new Staff(Clef.Bass, [
            bar([
              n(Duration.Quarter, 48, {
                figuredBass: ['6', '4'],
                romanNumeral: 'I⁶₄',
                dynamic: Dynamic.MF,
              }),
              n(Duration.Quarter, 50, { figuredBass: ['5', '3'], romanNumeral: 'V' }),
              n(Duration.Quarter, 52, { figuredBass: ['6'], romanNumeral: 'vi⁶' }),
              n(Duration.Quarter, 53, { figuredBass: ['7'], romanNumeral: 'V⁷' }),
            ]),
          ]),
        ]),
      ]),
  },
  {
    title: 'ST-14 — rehearsal mark, tempo and volta over a busy first bar',
    note: 'A first system carrying a tempo mark, a rehearsal letter, a first-time bar, and notes that already reach above the staff with their own text.',
    expect:
      'Behind Bars: the volta bracket is the outermost sign of all, above the rehearsal mark and tempo; those in turn sit above any words, which sit above the notes.',
    build: () => {
      const score = oneStaff('Roadmap', [
        bar([
          n(Duration.Quarter, 84, { staffText: 'con fuoco', ornament: Ornament.Trill }),
          n(Duration.Quarter, 86),
          n(Duration.Quarter, 88),
          n(Duration.Quarter, 86),
        ]),
        bar([n(Duration.Quarter, 84), n(Duration.Quarter, 83), n(Duration.Half, 81)]),
      ]);
      return score
        .withMeasureMetadata(0, {
          rehearsalMark: 'A',
          tempo: { bpm: 132, duration: Duration.Quarter, text: 'Allegro con brio' },
          volta: { type: 'start', numbers: [1] },
        })
        .withMeasureMetadata(1, { volta: { type: 'stop', numbers: [1] } });
    },
  },
  {
    title: 'ST-15 — grand staff: dynamics between the hands',
    note: 'A piano bar with a dynamic and a hairpin on the right hand, a pedal under the left, and a low left-hand line.',
    expect:
      'Behind Bars: piano dynamics go between the staves, on one level, and the pedal below the lower staff. Neither may run into the notes of either hand.',
    build: () =>
      new Score('', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            bar([
              n(Duration.Quarter, 79, {
                dynamic: Dynamic.P,
                hairpin: { type: HairpinType.Crescendo, placement: 'start' },
              }),
              n(Duration.Quarter, 81),
              n(Duration.Quarter, 83),
              n(Duration.Quarter, 84, {
                dynamic: Dynamic.F,
                hairpin: { type: HairpinType.Crescendo, placement: 'stop' },
              }),
            ]),
          ]),
          new Staff(Clef.Bass, [
            bar([
              n(Duration.Half, 41, { pedal: { type: 'sustain', placement: 'start' } }),
              n(Duration.Half, 43, { pedal: { type: 'sustain', placement: 'stop' } }),
            ]),
          ]),
        ]),
      ]),
  },
  {
    title: 'ST-16 — everything at once',
    note: 'One bar carrying as many attached signs as the model allows: articulations, ornament, bowing, fingering, arpeggio, slur, tuplet, dynamic, hairpin, two lyric lines, pedal, chord symbol and staff text.',
    expect:
      'Nothing may overlap anything else, and each family should stay in its own band: this is the case that shows whether the order holds under load or is decided by draw order.',
    build: () =>
      oneStaff('Kitchen sink', [
        bar([
          chord(Duration.Quarter, [60, 64, 67], {
            articulations: [Articulation.Staccato, Articulation.Accent],
            ornament: Ornament.Trill,
            bowing: Bowing.DownBow,
            fingering: 1,
            arpeggio: Arpeggio.Up,
            slurs: [{ placement: 'start', number: 1 }],
            dynamic: Dynamic.PP,
            hairpin: { type: HairpinType.Crescendo, placement: 'start' },
            lyrics: [lyric('Al-'), lyric('Glo-')],
            pedal: { type: 'sustain', placement: 'start' },
            chord: 'Cmaj7',
            staffText: 'espressivo',
          }),
          n(Duration.Quarter, 69, {
            articulations: [Articulation.Tenuto],
            lyrics: [lyric('le-'), lyric('ri-')],
            fingering: 3,
          }),
          n(Duration.Quarter, 71, {
            articulations: [Articulation.Staccato],
            ornament: Ornament.Mordent,
            lyrics: [lyric('lu-'), lyric('a')],
          }),
          n(Duration.Quarter, 72, {
            articulations: [Articulation.Marcato, Articulation.Fermata],
            slurs: [{ placement: 'stop', number: 1 }],
            dynamic: Dynamic.F,
            hairpin: { type: HairpinType.Crescendo, placement: 'stop' },
            lyrics: [lyric('ia'), lyric('!')],
            pedal: { type: 'sustain', placement: 'stop' },
            chord: 'G7',
          }),
        ]),
      ]),
  },
  {
    title: 'ST-17 — the same signs on stem-up and stem-down notes',
    note: 'The identical set of marks — staccato, accent, trill, slur, dynamic — on a high line (stems down) and then a low one (stems up).',
    expect:
      'The stack should read the same either way round: the mark order is a property of the notation, not of which side the stem happens to be on.',
    build: () =>
      oneStaff('Stem side', [
        bar([
          n(Duration.Quarter, 81, {
            articulations: [Articulation.Staccato, Articulation.Accent],
            ornament: Ornament.Trill,
            slurs: [{ placement: 'start', number: 1 }],
            dynamic: Dynamic.P,
          }),
          n(Duration.Quarter, 83),
          n(Duration.Quarter, 81),
          n(Duration.Quarter, 79, { slurs: [{ placement: 'stop', number: 1 }] }),
        ]),
        bar([
          n(Duration.Quarter, 57, {
            articulations: [Articulation.Staccato, Articulation.Accent],
            ornament: Ornament.Trill,
            slurs: [{ placement: 'start', number: 1 }],
            dynamic: Dynamic.F,
          }),
          n(Duration.Quarter, 59),
          n(Duration.Quarter, 57),
          n(Duration.Quarter, 55, { slurs: [{ placement: 'stop', number: 1 }] }),
        ]),
      ]),
  },
  {
    title: 'ST-18 — a rest carrying a fermata, and a whole-bar rest under text',
    note: 'A fermata over a rest, and a whole-bar rest under a dynamic and an instruction.',
    expect:
      'A rest takes the same signs a note does and must clear them the same way. Its occupancy is what the marks above it stack on.',
    build: () =>
      oneStaff('Rests', [
        bar([
          n(Duration.Half, 71, { dynamic: Dynamic.MF }),
          new NoteSet([
            new Note(Duration.Half, undefined, true).copyWith({
              articulations: [Articulation.Fermata],
              staffText: 'lunga',
            }),
          ]),
        ]),
        bar([
          new NoteSet([
            new Note(Duration.Whole, undefined, true).copyWith({
              dynamic: Dynamic.PP,
              staffText: 'attacca',
            }),
          ]),
        ]),
      ]),
  },
  {
    title: 'ST-19 — text that is wider than the note it belongs to',
    note: 'Two long instructions on adjacent beats, over notes that already reach above the staff.',
    expect:
      'A word wider than its note still has to clear the notes it spans, and two words on neighbouring beats must not print over one another.',
    build: () =>
      oneStaff('Wide text', [
        bar([
          n(Duration.Half, 84, { staffText: 'senza sordino, molto espressivo' }),
          n(Duration.Half, 86, { staffText: 'poco a poco accelerando' }),
        ]),
      ]),
  },
  {
    title: 'ST-20 — slash noteheads and cue-size notes under the same marks',
    note: 'Slash-head rhythm notation and a cue passage carrying dynamics, articulations and text.',
    expect:
      'Notehead shape and note size change the occupancy the stack is built on, so the marks should follow them rather than sitting where a normal note would have put them.',
    build: () =>
      oneStaff('Heads and sizes', [
        bar([
          n(Duration.Quarter, 71, {
            notehead: NoteheadShape.Slash,
            articulations: [Articulation.Accent],
            dynamic: Dynamic.F,
          }),
          n(Duration.Quarter, 71, { notehead: NoteheadShape.Slash }),
          n(Duration.Quarter, 71, { notehead: NoteheadShape.Slash }),
          n(Duration.Quarter, 71, { notehead: NoteheadShape.Slash, staffText: 'fill' }),
        ]),
        bar([
          n(Duration.Quarter, 79, { isCue: true, articulations: [Articulation.Staccato] }),
          n(Duration.Quarter, 81, { isCue: true }),
          n(Duration.Half, 83, { isCue: true, staffText: '(vln. I)' }),
        ]),
      ]),
  },
  {
    title: 'ST-21 — two instruments, one system',
    note: 'The flute part carries two verses and a pedal below it; the violin underneath carries chord symbols and an instruction above it. Each staff gets its own stack engine.',
    expect:
      'Whatever one staff hangs below itself and the next hangs above itself have to share the gap between them. Two engines that cannot see each other can only avoid this by luck.',
    build: () =>
      new Score('', '', { fifths: 0 }, [
        new Part('Flute', [
          treble([
            bar([
              n(Duration.Quarter, 72, {
                lyrics: [lyric('Do-'), lyric('Se-')],
                pedal: { type: 'sustain', placement: 'start' },
              }),
              n(Duration.Quarter, 74, { lyrics: [lyric('mi-'), lyric('cond')] }),
              n(Duration.Quarter, 76, { lyrics: [lyric('ne'), lyric('verse')] }),
              n(Duration.Quarter, 77, {
                lyrics: [lyric('us'), lyric('here')],
                pedal: { type: 'sustain', placement: 'stop' },
              }),
            ]),
          ]),
        ]),
        new Part('Violin', [
          treble([
            bar([
              n(Duration.Quarter, 88, { chord: 'Cmaj7', staffText: 'con sord.' }),
              n(Duration.Quarter, 86, { chord: 'A7' }),
              n(Duration.Quarter, 88, { chord: 'Dm7' }),
              n(Duration.Quarter, 89, { chord: 'G13' }),
            ]),
          ]),
        ]),
      ]),
  },
  {
    title: 'ST-22 — two voices on one staff',
    note: 'An upper voice with accents and an inner-voice line under it, both in the same bar.',
    expect:
      'Behind Bars: in two-voice writing the upper voice takes its marks above and the lower voice below, and neither may print into the other.',
    build: () =>
      new Score('', '', { fifths: 0 }, [
        new Part('Piano', [
          new Staff(Clef.Treble, [
            new Measure([
              [
                n(Duration.Quarter, 79, {
                  articulations: [Articulation.Accent, Articulation.Staccato],
                }),
                n(Duration.Quarter, 81, { articulations: [Articulation.Tenuto] }),
                n(Duration.Quarter, 79, { articulations: [Articulation.Accent] }),
                n(Duration.Quarter, 77, { articulations: [Articulation.Staccato] }),
              ],
              [
                n(Duration.Quarter, 64, {
                  articulations: [Articulation.Staccato, Articulation.Accent],
                }),
                n(Duration.Quarter, 62, { articulations: [Articulation.Tenuto] }),
                n(Duration.Quarter, 64, { articulations: [Articulation.Staccato] }),
                n(Duration.Quarter, 65, { articulations: [Articulation.Accent] }),
              ],
            ]),
          ]),
        ]),
      ]),
  },
  {
    title: 'ST-23 — a trill with its wavy line under an 8va',
    note: 'A long trill whose wavy line runs the length of the bar, inside an 8va, with a dynamic above the staff as well.',
    expect:
      'The wavy line stays at the trill sign\u2019s own height for its whole length, the 8va runs above it, and neither crosses the other.',
    build: () =>
      oneStaff('', [
        bar([
          n(Duration.Half, 84, {
            ottava: { type: OttavaType.OttavaAlta, placement: OttavaPlacement.Start },
            ornament: Ornament.Trill,
            ornamentDetails: { wavyLine: { type: 'start', number: 1 } },
            dynamic: Dynamic.FF,
          }),
          n(Duration.Half, 86, {
            ornamentDetails: { wavyLine: { type: 'stop', number: 1 } },
            ottava: { type: OttavaType.OttavaAlta, placement: OttavaPlacement.Stop },
          }),
        ]),
      ]),
  },
];

/* ------------------------------------------------------------------ *
 * Page
 * ------------------------------------------------------------------ */
const root = document.getElementById('cases')!;
const only = params.get('case');
const selected = only === null ? CASES : [CASES[Number(only)]].filter(Boolean);
// Two bars to a system at a large staff size. The point of this harness is the half-space
// gaps between one mark and the next, and at page scale they are simply not visible.
const baseConfig: LayoutConfig = {
  ...DEFAULT_LAYOUT_CONFIG,
  staffLineSpacing: 14,
  measuresPerLine: 2,
};

selected.forEach((c, i) => {
  const index = only === null ? i : Number(only);
  const section = document.createElement('section');
  section.className = 'case';
  section.innerHTML =
    `<h3><a href="?case=${index}${SHOW_BOXES ? '&boxes=1' : ''}">${c.title}</a></h3>` +
    `<p class="note">${c.note}</p>` +
    `<p class="expect">${c.expect}</p>`;

  const wrap = document.createElement('div');
  const config = { ...baseConfig, ...c.config };
  const score = c.build();
  const boxes = render(wrap, config, score);
  section.appendChild(wrap);

  if (SHOW_BOXES) {
    const layout = calculateScoreLayout(score, config);
    const staffY = layout.pages[0].systemLayouts[0].staffLayouts[0].y;
    section.appendChild(boxTable(boxes, staffY, config.staffLineSpacing));
  }
  root.appendChild(section);
});
