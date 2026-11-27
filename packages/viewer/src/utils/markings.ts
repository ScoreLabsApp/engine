import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { Articulation, Dynamic, HairpinType, OttavaPlacement, Pedal } from '../../models/types';
import {
  BAR_KINDS,
  MarkingAnchor,
  MarkingBox,
  MarkingKind,
  MarkingSelection,
  SPANNER_KINDS,
  sameAnchor,
} from '../../rendering/Markings';
import { getNoteFromScore, updateNoteInScore } from './scoreUtils';

/**
 * The model side of selecting a mark: finding the whole of the mark a click landed on, and
 * taking it out of the score.
 *
 * The renderer knows where a mark was drawn (`Markings.ts`); only the score knows what it is
 * attached to. A hairpin is a `start` on one note and a `stop` on a later one, and the piece a
 * click lands on only knows its own end — so a selection is resolved to both before anything
 * is highlighted or deleted.
 */

/** One note of a staff, in the order the staff plays them. */
interface StaffEvent {
  anchor: MarkingAnchor;
  noteSet: NoteSet;
  /** Quarter notes from the start of its bar. */
  onset: number;
}

/**
 * Every note of a staff in time order, all voices together.
 *
 * The renderer pairs a spanner's ends by walking the staff left to right across voices, so
 * the partner of a `start` is looked for the same way here — anything else would delete a
 * different `stop` from the one that was drawn.
 */
function staffEvents(score: Score, partIndex: number, staffIndex: number): StaffEvent[] {
  const staff = score.parts[partIndex]?.staves[staffIndex];
  if (!staff) return [];

  const events: StaffEvent[] = [];

  staff.measures.forEach((measure, measureIndex) => {
    measure.voices.forEach((voice, voiceIndex) => {
      voice.forEach((noteSet, noteIndex) => {
        events.push({
          anchor: { partIndex, staffIndex, measureIndex, voiceIndex, noteIndex },
          noteSet,
          onset: measure.getNoteOffset(voiceIndex, noteIndex),
        });
      });
    });
  });

  return events.sort(
    (a, b) =>
      a.anchor.measureIndex - b.anchor.measureIndex ||
      a.onset - b.onset ||
      a.anchor.voiceIndex - b.anchor.voiceIndex,
  );
}

/** Where a spanner's placement leaves it: opening, closing, or both on one note. */
type SpanEnd = 'start' | 'stop' | 'both' | null;

/**
 * How each spanner reads one note: which end of it the note carries, and — where the kind has
 * one — the number that tells concurrent spans apart.
 */
function spanEndOf(kind: MarkingKind, ns: NoteSet, detail?: string | number): SpanEnd {
  const first = ns.notes[0];
  if (!first) return null;

  switch (kind) {
    case 'hairpin': {
      const p = ns.hairpin?.placement;
      return p === 'startStop' ? 'both' : p === 'start' ? 'start' : p === 'stop' ? 'stop' : null;
    }
    case 'slur': {
      const slurs = ns.slurs?.length ? ns.slurs : ns.slur ? [ns.slur] : [];
      const mine = slurs.filter((s) => (s.number ?? 1) === (detail ?? 1));
      const starts = mine.some((s) => s.placement === 'start');
      const stops = mine.some((s) => s.placement === 'stop');
      return starts && stops ? 'both' : starts ? 'start' : stops ? 'stop' : null;
    }
    case 'tie': {
      const note = ns.notes.find((n) => n.pitch?.midiNumber === detail);
      if (!note) return null;
      const spans = note.tieSpans ?? [];
      const starts =
        spans.length > 0
          ? spans.some((s) => s.placement === 'start' || s.placement === 'continue')
          : !!note.tie;
      const stops = spans.some((s) => s.placement === 'stop' || s.placement === 'continue');
      return starts && stops ? 'both' : starts ? 'start' : stops ? 'stop' : null;
    }
    case 'glissando':
      return ns.glissando?.placement === 'start'
        ? 'start'
        : ns.glissando?.placement === 'stop'
          ? 'stop'
          : null;
    case 'ottava':
      return ns.ottava?.placement === OttavaPlacement.Start ||
        ns.ottava?.placement === OttavaPlacement.StartStop
        ? 'start'
        : ns.ottava?.placement === OttavaPlacement.Stop
          ? 'stop'
          : null;
    case 'pedal': {
      const p = ns.pedal?.placement;
      // A change releases one depression and begins the next.
      return p === 'start' ? 'start' : p === 'stop' ? 'stop' : p === 'change' ? 'both' : null;
    }
    case 'bracketLine': {
      const line = ns.bracketLine;
      if (!line || (line.number ?? 1) !== (detail ?? 1)) return null;
      return line.placement === 'start' ? 'start' : line.placement === 'stop' ? 'stop' : null;
    }
    case 'vibrato':
      return first.vibrato === 'start' ? 'start' : first.vibrato === 'stop' ? 'stop' : null;
    case 'palmMute':
      return first.palmMute === 'start' ? 'start' : first.palmMute === 'stop' ? 'stop' : null;
    default:
      return null;
  }
}

/** Whether two notes carry ends of the same spanner — a hairpin only pairs with its own type. */
function sameSpanner(kind: MarkingKind, a: NoteSet, b: NoteSet): boolean {
  if (kind === 'hairpin') return a.hairpin?.type === b.hairpin?.type;
  return true;
}

/**
 * The note at the other end of the spanner that `anchor` carries an end of, or null when it
 * is open-ended (drawn to the edge of the system, as a spanner with no partner is).
 */
function findPartner(
  score: Score,
  kind: MarkingKind,
  anchor: MarkingAnchor,
  detail: string | number | undefined,
  towards: 'forward' | 'backward',
): MarkingAnchor | null {
  const events = staffEvents(score, anchor.partIndex, anchor.staffIndex);
  const here = events.findIndex((e) => sameAnchor(e.anchor, anchor));
  if (here < 0) return null;

  const self = events[here];
  // A tie joins two notes of one voice; everything else is paired across the staff.
  const sameVoiceOnly = kind === 'tie';
  const step = towards === 'forward' ? 1 : -1;
  const wanted = towards === 'forward' ? 'stop' : 'start';

  for (let i = here + step; i >= 0 && i < events.length; i += step) {
    const candidate = events[i];
    if (sameVoiceOnly && candidate.anchor.voiceIndex !== anchor.voiceIndex) continue;

    const end = spanEndOf(kind, candidate.noteSet, detail);
    if (!end || !sameSpanner(kind, self.noteSet, candidate.noteSet)) continue;
    if (end === wanted || end === 'both') return candidate.anchor;
    // Another span of the same kind opening (or closing) first: this end has no partner.
    return null;
  }

  return null;
}

/**
 * The whole mark a drawn piece belongs to.
 *
 * A spanner's piece is resolved to both ends, so that either half of a hairpin broken across
 * a system selects — and deletes — the whole of it.
 */
export function resolveMarking(score: Score, box: MarkingBox): MarkingSelection {
  const anchor: MarkingAnchor = {
    partIndex: box.partIndex,
    staffIndex: box.staffIndex,
    measureIndex: box.measureIndex,
    voiceIndex: box.voiceIndex,
    noteIndex: box.noteIndex,
  };
  const base: MarkingSelection = {
    kind: box.kind,
    ...(box.detail !== undefined ? { detail: box.detail } : {}),
    start: anchor,
  };

  if (BAR_KINDS.has(box.kind)) return base;

  const ns = getNoteFromScore(score, anchor);
  if (!ns) return base;

  const end = spanEndOf(box.kind, ns, box.detail);

  // The half of a broken span that arrives on this system belongs to one that began earlier,
  // even on a note that also begins the next one.
  if (box.arriving || end === 'stop') {
    const partner = findPartner(score, box.kind, anchor, box.detail, 'backward');
    return partner ? { ...base, start: partner, end: anchor } : base;
  }

  if (end === 'start' || (end === 'both' && box.kind !== 'hairpin')) {
    const partner = findPartner(score, box.kind, anchor, box.detail, 'forward');
    return partner ? { ...base, end: partner } : base;
  }

  // A hairpin written on one note begins and ends there, and has both handles to stretch by.
  if (end === 'both') return { ...base, end: anchor };

  return base;
}

/**
 * The same instruction written again on other voices or staves of the part at the same beat.
 *
 * Exporters routinely write one direction per voice, so a grand staff's single `mf` arrives as
 * several — and the renderer prints it once (`dynamicsOnSystem`). Deleting only the copy that
 * happened to be drawn would just uncover the next one, so every copy goes together.
 */
function copiesAtSameBeat(
  score: Score,
  anchor: MarkingAnchor,
  matches: (ns: NoteSet) => boolean,
): MarkingAnchor[] {
  const part = score.parts[anchor.partIndex];
  const measure = part?.staves[anchor.staffIndex]?.measures[anchor.measureIndex];
  if (!part || !measure) return [anchor];

  const onset = measure.getNoteOffset(anchor.voiceIndex ?? 0, anchor.noteIndex);
  const copies: MarkingAnchor[] = [];

  part.staves.forEach((staff, staffIndex) => {
    staff.measures[anchor.measureIndex]?.voices.forEach((voice, voiceIndex) => {
      voice.forEach((ns, noteIndex) => {
        const here = staff.measures[anchor.measureIndex].getNoteOffset(voiceIndex, noteIndex);
        if (Math.abs(here - onset) > 1e-6 || !matches(ns)) return;
        copies.push({
          partIndex: anchor.partIndex,
          staffIndex,
          measureIndex: anchor.measureIndex,
          voiceIndex,
          noteIndex,
        });
      });
    });
  });

  return copies.some((c) => sameAnchor(c, anchor)) ? copies : [anchor, ...copies];
}

/** Apply `modify` to every note of a set, or only to the one at `pitchIndex`. */
function mapNotes(ns: NoteSet, modify: (n: Note) => Note, pitchIndex?: number): NoteSet {
  return ns.withNotes(
    ns.notes.map((n, i) => (pitchIndex === undefined || i === pitchIndex ? modify(n) : n)),
  );
}

/** A note's ties, with the ends belonging to one tie removed. */
function withoutTieEnd(note: Note, end: 'start' | 'stop'): Note {
  const spans = note.tieSpans ?? [];

  if (spans.length === 0) {
    // Old scores carry only the flag, on the note the tie leaves from.
    return end === 'start' ? note.withTie(false) : note;
  }

  const kept = spans.flatMap((span) => {
    if (span.placement === 'continue') {
      // A note tied on both sides keeps the half that is not being removed.
      return [{ ...span, placement: end === 'start' ? ('stop' as const) : ('start' as const) }];
    }
    return span.placement === end ? [] : [span];
  });
  const stillStarts = kept.some((s) => s.placement === 'start');

  return note.copyWith(
    { tieSpans: kept, ...(stillStarts ? { tie: true } : {}) },
    stillStarts ? [] : ['tie'],
  );
}

/** Takes one end of a spanner off a note. */
function clearSpanEnd(
  kind: MarkingKind,
  ns: NoteSet,
  detail: string | number | undefined,
  end: 'start' | 'stop',
): NoteSet {
  switch (kind) {
    case 'hairpin':
      return ns.withHairpin(undefined);
    case 'slur': {
      const slurs = ns.slurs?.length ? ns.slurs : ns.slur ? [ns.slur] : [];
      return ns.withSlurs(slurs.filter((s) => (s.number ?? 1) !== (detail ?? 1)));
    }
    case 'tie':
      return mapNotes(ns, (n) => (n.pitch?.midiNumber === detail ? withoutTieEnd(n, end) : n));
    case 'glissando':
      return ns.withGlissando(undefined);
    case 'ottava':
      return ns.withOttava(undefined);
    case 'pedal':
      // Taking the release off a change leaves the depression the change opens.
      if (ns.pedal?.placement === 'change' && end === 'stop') {
        return ns.withPedal({ ...ns.pedal, placement: 'start' });
      }
      return ns.withPedal(undefined);
    case 'bracketLine':
      return ns.withBracketLine(undefined);
    case 'vibrato':
      return ns.withVibrato(undefined);
    case 'palmMute':
      return ns.withPalmMute(undefined);
    default:
      return ns;
  }
}

/** A note's lyric verses with one taken out. */
function withoutVerse(ns: NoteSet, verse: number): NoteSet {
  const lyrics = ns.allLyrics;
  if (verse < 0 || verse >= lyrics.length) return ns;

  // A lower verse keeps its line: an emptied verse stays as a blank syllable unless it is last.
  const next =
    verse === lyrics.length - 1
      ? lyrics.slice(0, -1)
      : lyrics.map((l, i) => (i === verse ? { text: '' } : l));

  return ns.withNotes(
    ns.notes.map((n, i) => {
      if (i !== 0) return n;
      const updated = n.withLyrics(next);
      return next.length === 0 ? updated.withLyric(undefined) : updated;
    }),
  );
}

/** Takes a mark that belongs to a single note off it. */
function clearPointMark(kind: MarkingKind, ns: NoteSet, detail?: string | number): NoteSet {
  switch (kind) {
    case 'dynamic':
      return ns.withDynamic(undefined);
    case 'articulation': {
      const updated = mapNotes(ns, (n) =>
        n.withArticulations((n.articulations ?? []).filter((a) => a !== detail)),
      );
      return detail === Articulation.Fermata ? updated.withFermataShape(undefined) : updated;
    }
    case 'ornament':
      // The trill's wavy line lives in its details, and goes with it.
      return ns.withOrnament(undefined).withOrnamentDetails(undefined);
    case 'bowing':
      return ns.withBowing(undefined);
    case 'harmonic':
      return ns.withHarmonic(undefined);
    case 'bend':
      return ns.withBend(undefined);
    case 'vibrato':
      return ns.withVibrato(undefined);
    case 'palmMute':
      return ns.withPalmMute(undefined);
    case 'fingering':
      return ns.withFingering(undefined, typeof detail === 'number' ? detail : undefined);
    case 'lyric':
      return withoutVerse(ns, typeof detail === 'number' ? detail : 0);
    case 'chordSymbol':
      return ns.withChord(undefined);
    case 'staffText':
      return ns.withStaffText(undefined);
    case 'sticking':
      return ns.withSticking(undefined);
    case 'figuredBass':
      return ns.withFiguredBass(undefined);
    case 'romanNumeral':
      return ns.withRomanNumeral(undefined);
    case 'fretboard':
      return ns.withFretboardDiagram(undefined);
    case 'arpeggio':
      return ns.withArpeggio(undefined);
    case 'laissezVibrer':
      return mapNotes(ns, (n) =>
        n.pitch?.midiNumber === detail ? n.withLaissezVibrer(undefined) : n,
      );
    default:
      return ns;
  }
}

/** Whether the score still carries the mark — it may have been undone, or gone with its note. */
export function markingExists(score: Score, selection: MarkingSelection): boolean {
  const { kind, detail, start } = selection;
  const metadata = score.measureMetadata[start.measureIndex];

  switch (kind) {
    case 'tempo':
      return detail === 'score' || !!metadata?.tempo;
    case 'rehearsalMark':
      return !!metadata?.rehearsalMark;
    case 'systemText':
      return !!metadata?.systemText;
    case 'barText':
      return !!score.parts[start.partIndex]?.staves[start.staffIndex]?.measures[start.measureIndex]
        ?.staffText;
  }

  const ns = getNoteFromScore(score, start);
  const first = ns?.notes[0];
  if (!ns || !first) return false;
  if (SPANNER_KINDS.has(kind) && spanEndOf(kind, ns, detail) !== null) return true;

  switch (kind) {
    case 'dynamic':
      return !!first.dynamic;
    case 'articulation':
      return ns.notes.some((n) => (n.articulations ?? []).includes(detail as Articulation));
    case 'ornament':
      return !!first.ornament || !!first.ornamentDetails?.wavyLine;
    case 'bowing':
      return ns.notes.some((n) => !!n.bowing);
    case 'harmonic':
      return ns.notes.some((n) => !!n.harmonic);
    case 'bend':
      return ns.notes.some((n) => !!n.bend);
    case 'vibrato':
      return ns.notes.some((n) => !!n.vibrato);
    case 'palmMute':
      return !!first.palmMute;
    case 'fingering':
      return typeof detail === 'number' && ns.notes[detail]?.fingering !== undefined;
    case 'lyric':
      return typeof detail === 'number' && !!ns.allLyrics[detail]?.text;
    case 'chordSymbol':
      return !!first.chord;
    case 'staffText':
      return !!first.staffText;
    case 'sticking':
      return !!first.sticking;
    case 'figuredBass':
      return !!first.figuredBass?.length;
    case 'romanNumeral':
      return !!first.romanNumeral;
    case 'fretboard':
      return !!first.fretboardDiagram;
    case 'arpeggio':
      return !!first.arpeggio;
    case 'laissezVibrer':
      return ns.notes.some((n) => n.pitch?.midiNumber === detail && !!n.laissezVibrer);
    case 'beam':
      return !ns.isRest && ns.isBeamable();
    case 'stem':
      return !ns.isRest;
    default:
      return false;
  }
}

/** Whether a selected mark can be removed. The score's own tempo, beams and stems cannot. */
export function canDeleteMarking(selection: MarkingSelection): boolean {
  if (selection.kind === 'beam' || selection.kind === 'stem') return false;
  return !(selection.kind === 'tempo' && selection.detail === 'score');
}

/**
 * The score with a selected dynamic changed to `value` — picking `mf` with a `p` selected
 * rewrites the `p` rather than leaving it in place. Every copy at the same beat changes with
 * it, as `deleteMarking` removes them together, so a hidden copy cannot resurface.
 */
export function replaceDynamic(
  score: Score,
  selection: MarkingSelection,
  value: Dynamic,
): Score | null {
  if (selection.kind !== 'dynamic') return null;

  const ns = getNoteFromScore(score, selection.start);
  const current = ns?.notes[0]?.dynamic;
  if (!current) return null;
  if (current === value) return score;

  let next = score;

  for (const copy of copiesAtSameBeat(
    score,
    selection.start,
    (c) => c.notes[0]?.dynamic === current,
  )) {
    next = updateNoteInScore(next, copy, (c) => c.withDynamic(value));
  }
  return next;
}

/**
 * Where flipping a selected dynamic would put it, on an instrument of two staves — a
 * keyboard's — or null where there is no flip to offer. A dynamic there sits on the shared
 * line between the hands unless its note says otherwise; the flip moves it outside its own
 * staff (under the left hand, over the right) and back. `label` names where it goes.
 */
export function dynamicFlip(
  score: Score,
  selection: MarkingSelection,
): { to: 'above' | 'below' | undefined; label: 'above' | 'below' | 'between' } | null {
  if (selection.kind !== 'dynamic') return null;
  const { partIndex, staffIndex } = selection.start;
  if (score.parts[partIndex]?.staves.length !== 2) return null;

  const ns = getNoteFromScore(score, selection.start);
  if (!ns?.notes[0]?.dynamic) return null;

  const between = staffIndex === 0 ? 'below' : 'above';
  const outside = staffIndex === 0 ? 'above' : 'below';
  const current = ns.notes[0].dynamicPlacement ?? between;

  return current === between
    ? { to: outside, label: outside }
    : { to: undefined, label: 'between' };
}

/**
 * The score with a selected dynamic flipped (see `dynamicFlip`). The copies written in the
 * staff's other voices go with it; a copy in the other hand stays, as the other hand's own.
 */
export function flipDynamic(score: Score, selection: MarkingSelection): Score | null {
  const flip = dynamicFlip(score, selection);
  if (!flip) return null;

  const value = getNoteFromScore(score, selection.start)?.notes[0]?.dynamic;
  let next = score;

  for (const copy of copiesAtSameBeat(
    score,
    selection.start,
    (c) => c.notes[0]?.dynamic === value,
  )) {
    if (copy.staffIndex !== selection.start.staffIndex) continue;
    next = updateNoteInScore(next, copy, (c) => c.withDynamicPlacement(flip.to));
  }
  return next;
}

/** The score with the selected mark taken out, or null when there was nothing to take. */
export function deleteMarking(score: Score, selection: MarkingSelection): Score | null {
  if (!canDeleteMarking(selection)) return null;

  const { kind, detail, start, end } = selection;

  switch (kind) {
    case 'tempo':
      return score.withMeasureMetadata(start.measureIndex, { tempo: undefined });
    case 'rehearsalMark':
      return score.withMeasureMetadata(start.measureIndex, { rehearsalMark: undefined });
    case 'systemText':
      return score.withMeasureMetadata(start.measureIndex, { systemText: undefined });
    case 'barText': {
      const measure =
        score.parts[start.partIndex]?.staves[start.staffIndex]?.measures[start.measureIndex];
      if (!measure) return null;
      return score.replaceMeasure(
        start.partIndex,
        start.staffIndex,
        start.measureIndex,
        measure.withStaffText(undefined),
      );
    }
  }

  const ns = getNoteFromScore(score, start);
  if (!ns) return null;

  if (kind === 'dynamic') {
    const value = ns.notes[0]?.dynamic;
    let next = score;

    for (const copy of copiesAtSameBeat(score, start, (c) => c.notes[0]?.dynamic === value)) {
      next = updateNoteInScore(next, copy, (c) => c.withDynamic(undefined));
    }
    return next;
  }

  if (spanEndOf(kind, ns, detail) === null) {
    // A mark on one note — including a vibrato or palm mute written over a single note.
    return updateNoteInScore(score, start, (n) => clearPointMark(kind, n, detail));
  }

  // Hairpins and pedalling are printed once for the part like dynamics are, so their copies
  // go with them. Each copy is resolved to its own far end.
  const copies =
    kind === 'hairpin' || kind === 'pedal'
      ? copiesAtSameBeat(score, start, (c) => {
          if (kind === 'hairpin') {
            return (
              c.hairpin?.type === ns.hairpin?.type && c.hairpin?.placement === ns.hairpin?.placement
            );
          }
          return c.pedal?.placement === ns.pedal?.placement;
        })
      : [start];

  let next = score;

  for (const copy of copies) {
    const copyEnd = sameAnchor(copy, start)
      ? end
      : resolveMarking(score, { ...copy, kind, detail, left: 0, right: 0, top: 0, bottom: 0 }).end;

    next = updateNoteInScore(next, copy, (n) => clearSpanEnd(kind, n, detail, 'start'));
    if (copyEnd && !sameAnchor(copyEnd, copy)) {
      next = updateNoteInScore(next, copyEnd, (n) => clearSpanEnd(kind, n, detail, 'stop'));
    }
  }

  return next;
}

/** A translation key naming the kind of mark, and — for some — the mark's own text. */
export function describeMarking(
  score: Score,
  selection: MarkingSelection,
): { key: string; value?: string } {
  const { kind, detail, start } = selection;
  const ns = BAR_KINDS.has(kind) ? null : getNoteFromScore(score, start);
  const first = ns?.notes[0];

  switch (kind) {
    case 'dynamic':
      return { key: 'markingDynamic', value: first?.dynamic };
    case 'articulation':
      return detail === Articulation.Fermata
        ? { key: 'markingFermata' }
        : { key: 'markingArticulation', value: typeof detail === 'string' ? detail : undefined };
    case 'ornament':
      return { key: 'markingOrnament', value: first?.ornament };
    case 'bowing':
      return { key: 'markingBowing', value: ns?.notes.find((n) => n.bowing)?.bowing };
    case 'hairpin':
      return {
        key: ns?.hairpin?.type === HairpinType.Crescendo ? 'markingCrescendo' : 'markingDiminuendo',
      };
    case 'ottava':
      return { key: 'markingOttava', value: ns?.ottava?.type };
    case 'lyric': {
      const lyric = typeof detail === 'number' ? ns?.allLyrics[detail] : undefined;
      return { key: 'markingLyric', value: lyric?.text };
    }
    case 'chordSymbol':
      return { key: 'markingChordSymbol', value: first?.chord };
    case 'staffText':
      return { key: 'markingStaffText', value: first?.staffText };
    case 'fingering': {
      const note = typeof detail === 'number' ? ns?.notes[detail] : first;
      return { key: 'markingFingering', value: note?.fingering?.toString() };
    }
    case 'rehearsalMark':
      return {
        key: 'markingRehearsalMark',
        value: score.measureMetadata[start.measureIndex]?.rehearsalMark,
      };
    case 'tempo': {
      const tempo =
        detail === 'score' ? undefined : score.measureMetadata[start.measureIndex]?.tempo;
      return { key: 'markingTempo', value: `♩ = ${tempo?.bpm ?? score.bpm}` };
    }
    default:
      return { key: `marking${kind[0].toUpperCase()}${kind.slice(1)}` };
  }
}

// ─── Moving and stretching ────────────────────────────────────────────────────

/** The spanners whose ends can be dragged onto other notes. */
export const EXTENDABLE_KINDS: ReadonlySet<MarkingKind> = new Set<MarkingKind>([
  'hairpin',
  'slur',
  'glissando',
  'ottava',
  'pedal',
  'bracketLine',
  'vibrato',
  'palmMute',
]);

/**
 * Marks that only mean something on a sounding pitch. A dynamic or a word can sit over a
 * rest; a staccato, a fingering or a slur cannot.
 */
const NEEDS_PITCH: ReadonlySet<MarkingKind> = new Set<MarkingKind>([
  'articulation',
  'ornament',
  'bowing',
  'harmonic',
  'bend',
  'fingering',
  'arpeggio',
  'slur',
  'glissando',
  'vibrato',
  'palmMute',
]);

/** Whether a mark of this kind may be dropped on a rest. */
export function markingNeedsPitch(kind: MarkingKind): boolean {
  return NEEDS_PITCH.has(kind);
}

/**
 * Whether a selected mark can be dragged to another note or bar.
 *
 * A tie and a laissez-vibrer belong to one pitch of their chord and mean nothing on any other,
 * and the score's own tempo is not written on a bar at all.
 */
export function canMoveMarking(selection: MarkingSelection): boolean {
  if (selection.kind === 'tie' || selection.kind === 'laissezVibrer') return false;
  return !(selection.kind === 'tempo' && selection.detail === 'score');
}

/** Whether the selected mark has two ends that can be dragged apart or together. */
export function canExtendMarking(selection: MarkingSelection): boolean {
  return EXTENDABLE_KINDS.has(selection.kind) && !!selection.end;
}

export interface MarkingEdit {
  score: Score;
  /** The mark where it now is, so it stays selected. */
  selection: MarkingSelection;
}

/** Where a bar begins, in quarter notes from the start of the score. */
function measureStarts(score: Score): number[] {
  const count = score.getMeasureCount();
  const starts: number[] = [];
  let t = 0;

  for (let m = 0; m < count; m++) {
    starts.push(t);
    const ts = score.getTimeSignatureAt(m);
    t += (ts.beats * 4) / ts.beatType;
  }

  return starts;
}

/** When a note sounds, in quarter notes from the start of the score. */
function timeOf(score: Score, anchor: MarkingAnchor, starts: number[]): number {
  const measure =
    score.parts[anchor.partIndex]?.staves[anchor.staffIndex]?.measures[anchor.measureIndex];
  const onset = measure ? measure.getNoteOffset(anchor.voiceIndex ?? 0, anchor.noteIndex) : 0;
  return (starts[anchor.measureIndex] ?? 0) + onset;
}

/**
 * Carry a mark that sits on one note from `source` onto `target`.
 *
 * Returns null when the target already carries one — dropping a lyric onto a syllable, or a
 * dynamic onto another dynamic, would silently lose what was there.
 */
function carryPointMark(
  kind: MarkingKind,
  source: NoteSet,
  detail: string | number | undefined,
  target: NoteSet,
): { noteSet: NoteSet; detail?: string | number } | null {
  const from = source.notes[0];
  const to = target.notes[0];
  if (!from || !to) return null;

  switch (kind) {
    case 'dynamic':
      return from.dynamic && !to.dynamic ? { noteSet: target.withDynamic(from.dynamic) } : null;
    case 'articulation': {
      const art = detail as Articulation;
      if ((to.articulations ?? []).includes(art)) return null;
      let noteSet = mapNotes(target, (n) => n.withArticulations([...(n.articulations ?? []), art]));

      if (art === Articulation.Fermata && source.notes[0].fermataShape) {
        noteSet = noteSet.withFermataShape(source.notes[0].fermataShape);
      }
      return { noteSet, detail };
    }
    case 'ornament':
      return from.ornament && !to.ornament
        ? { noteSet: target.withOrnament(from.ornament).withOrnamentDetails(from.ornamentDetails) }
        : null;
    case 'bowing': {
      const bowing = source.notes.find((n) => n.bowing)?.bowing;
      return bowing && !target.notes.some((n) => n.bowing)
        ? { noteSet: target.withBowing(bowing) }
        : null;
    }
    case 'harmonic': {
      const harmonic = source.notes.find((n) => n.harmonic)?.harmonic;
      return harmonic && !target.notes.some((n) => n.harmonic)
        ? { noteSet: target.withHarmonic(harmonic) }
        : null;
    }
    case 'bend': {
      const bend = source.notes.find((n) => n.bend)?.bend;
      return bend && !target.notes.some((n) => n.bend) ? { noteSet: target.withBend(bend) } : null;
    }
    case 'vibrato':
      return to.vibrato ? null : { noteSet: target.withVibrato('single') };
    case 'palmMute':
      return to.palmMute ? null : { noteSet: target.withPalmMute('single') };
    case 'fingering': {
      const index = typeof detail === 'number' ? detail : 0;
      const value = source.notes[index]?.fingering;
      // Onto the same place in the new chord, or its top note when it has fewer.
      const at = Math.min(index, target.notes.length - 1);
      return value !== undefined && target.notes[at].fingering === undefined
        ? { noteSet: target.withFingering(value, at), detail: at }
        : null;
    }
    case 'lyric': {
      const verse = typeof detail === 'number' ? detail : 0;
      const lyric = source.allLyrics[verse];
      const existing = target.allLyrics;
      if (!lyric || existing[verse]?.text) return null;

      const next = [...existing];
      while (next.length < verse) next.push({ text: '' });
      next[verse] = lyric;
      return {
        noteSet: target.withNotes(target.notes.map((n, i) => (i === 0 ? n.withLyrics(next) : n))),
        detail,
      };
    }
    case 'chordSymbol':
      return from.chord && !to.chord ? { noteSet: target.withChord(from.chord) } : null;
    case 'staffText':
      return from.staffText && !to.staffText
        ? {
            noteSet: mapNotes(target, (n) =>
              n.copyWith({
                staffText: from.staffText,
                staffTextPlacement: from.staffTextPlacement,
              }),
            ),
          }
        : null;
    case 'sticking':
      return from.sticking && !to.sticking ? { noteSet: target.withSticking(from.sticking) } : null;
    case 'figuredBass':
      return from.figuredBass?.length && !to.figuredBass?.length
        ? { noteSet: target.withFiguredBass(from.figuredBass) }
        : null;
    case 'romanNumeral':
      return from.romanNumeral && !to.romanNumeral
        ? { noteSet: target.withRomanNumeral(from.romanNumeral) }
        : null;
    case 'fretboard':
      return from.fretboardDiagram && !to.fretboardDiagram
        ? { noteSet: target.withFretboardDiagram(from.fretboardDiagram) }
        : null;
    case 'arpeggio':
      return from.arpeggio && !to.arpeggio ? { noteSet: target.withArpeggio(from.arpeggio) } : null;
    default:
      return null;
  }
}

/**
 * Write one end of a spanner onto a note, taking the rest of what it was — its type, style,
 * direction, number — from the notes it used to span.
 */
function writeSpanEnd(
  kind: MarkingKind,
  ns: NoteSet,
  detail: string | number | undefined,
  role: 'start' | 'stop' | 'both',
  was: { start: NoteSet; end?: NoteSet },
): NoteSet | null {
  const from = role === 'stop' ? (was.end ?? was.start) : was.start;

  switch (kind) {
    case 'hairpin': {
      const hairpin = from.hairpin ?? was.start.hairpin;
      if (!hairpin) return null;
      const placement = role === 'both' ? 'startStop' : role;
      return ns.withHairpin({ ...hairpin, placement });
    }
    case 'slur': {
      if (role === 'both') return null;
      const number = typeof detail === 'number' ? detail : 1;
      const slurs = ns.slurs?.length ? ns.slurs : ns.slur ? [ns.slur] : [];
      const direction = (was.start.slurs ?? []).find(
        (s) => (s.number ?? 1) === number && s.placement === 'start',
      )?.direction;
      return ns.withSlurs([
        ...slurs.filter((s) => (s.number ?? 1) !== number),
        { placement: role, number, ...(role === 'start' && direction ? { direction } : {}) },
      ]);
    }
    case 'glissando':
      return role === 'both' || !was.start.glissando
        ? null
        : ns.withGlissando({ type: was.start.glissando.type, placement: role });
    case 'ottava':
      return role === 'both' || !was.start.ottava
        ? null
        : ns.withOttava({
            type: was.start.ottava.type,
            placement: role === 'start' ? OttavaPlacement.Start : OttavaPlacement.Stop,
          });
    case 'pedal': {
      const pedal = from.pedal ?? was.start.pedal;
      return role === 'both' || !pedal ? null : ns.withPedal({ ...pedal, placement: role });
    }
    case 'bracketLine': {
      const line = from.bracketLine ?? was.start.bracketLine;
      return role === 'both' || !line ? null : ns.withBracketLine({ ...line, placement: role });
    }
    case 'vibrato':
      return ns.withVibrato(role === 'both' ? 'single' : role);
    case 'palmMute':
      return ns.withPalmMute(role === 'both' ? 'single' : role);
    default:
      return null;
  }
}

/**
 * Re-anchor a spanner so it runs from `newStart` to `newEnd`.
 *
 * The ends are put in time order, so dragging the start past the end simply swaps them. A span
 * collapsed onto one note survives only where the notation has a one-note form — a hairpin,
 * a vibrato, a palm mute. Anything that would land on a note already carrying an end of the
 * same kind, or would pair up differently once drawn, is refused rather than written: the
 * renderer pairs ends by walking the staff, and an interleaved pair would redraw some other
 * span instead.
 */
export function retargetSpan(
  score: Score,
  selection: MarkingSelection,
  newStart: MarkingAnchor,
  newEnd: MarkingAnchor | undefined,
): MarkingEdit | null {
  const { kind, detail } = selection;
  if (!EXTENDABLE_KINDS.has(kind)) return null;

  const startNs = getNoteFromScore(score, selection.start);
  const endNs = selection.end ? getNoteFromScore(score, selection.end) : undefined;
  if (!startNs) return null;

  const starts = measureStarts(score);
  let first = newStart;
  let last = newEnd;

  if (last && timeOf(score, last, starts) < timeOf(score, first, starts)) {
    [first, last] = [last, first];
  }

  if (kind === 'pedal') return retargetPedal(score, selection, first, last, first !== newStart);

  const single = !!last && sameAnchor(first, last);
  const unchanged =
    sameAnchor(first, selection.start) &&
    (last && selection.end ? sameAnchor(last, selection.end) : !last && !selection.end);
  if (unchanged) return null;

  const cleared = deleteMarking(score, selection);
  if (!cleared) return null;

  const targets = single || !last ? [first] : [first, last];

  for (const anchor of targets) {
    const ns = getNoteFromScore(cleared, anchor);
    if (!ns || (ns.isRest && NEEDS_PITCH.has(kind))) return null;
    if (spanEndOf(kind, ns, detail) !== null) return null;
  }

  const was = { start: startNs, end: endNs ?? undefined };
  let next = cleared;
  let failed = false;

  const write = (anchor: MarkingAnchor, role: 'start' | 'stop' | 'both') => {
    next = updateNoteInScore(next, anchor, (ns) => {
      const written = writeSpanEnd(kind, ns, detail, role, was);
      if (!written) failed = true;
      return written ?? ns;
    });
  };

  if (single) {
    write(first, 'both');
  } else {
    write(first, 'start');
    if (last) write(last, 'stop');
  }
  if (failed) return null;

  const moved: MarkingSelection = {
    kind,
    ...(detail !== undefined ? { detail } : {}),
    start: first,
    ...(last ? { end: last } : {}),
  };

  // The span has to read back as the one that was written, from where it now starts.
  if (last && !single) {
    const reread = resolveMarking(next, {
      ...first,
      kind,
      detail,
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
    });
    if (!reread.end || !sameAnchor(reread.end, last)) return null;
  }

  return { score: next, selection: moved };
}

/**
 * The note of `voice` on the staff sounding nearest `time`, skipping rests when the mark needs
 * a pitch. Used to carry a span's far end along when the whole span is dragged.
 */
function noteNearTime(
  score: Score,
  like: MarkingAnchor,
  time: number,
  needsPitch: boolean,
  starts: number[],
): MarkingAnchor | null {
  let best: MarkingAnchor | null = null;
  let bestGap = Infinity;

  for (const e of staffEvents(score, like.partIndex, like.staffIndex)) {
    if (e.anchor.voiceIndex !== (like.voiceIndex ?? 0)) continue;
    if (needsPitch && e.noteSet.isRest) continue;
    const gap = Math.abs(starts[e.anchor.measureIndex] + e.onset - time);

    if (gap < bestGap) {
      best = e.anchor;
      bestGap = gap;
    }
  }

  return best;
}

/** Move a mark that belongs to a bar onto another bar of the score. */
function moveBarMark(
  score: Score,
  selection: MarkingSelection,
  measureIndex: number,
): MarkingEdit | null {
  const from = selection.start.measureIndex;

  if (from === measureIndex || measureIndex < 0 || measureIndex >= score.getMeasureCount()) {
    return null;
  }

  const moved: MarkingSelection = { ...selection, start: { ...selection.start, measureIndex } };
  const metadata = score.measureMetadata;

  switch (selection.kind) {
    case 'tempo':
    case 'rehearsalMark':
    case 'systemText': {
      const field = selection.kind;
      const value = metadata[from]?.[field];
      if (!value || metadata[measureIndex]?.[field]) return null;
      return {
        score: score
          .withMeasureMetadata(from, { [field]: undefined })
          .withMeasureMetadata(measureIndex, { [field]: value }),
        selection: moved,
      };
    }
    case 'barText': {
      const { partIndex, staffIndex } = selection.start;
      const measures = score.parts[partIndex]?.staves[staffIndex]?.measures;
      const text = measures?.[from]?.staffText;
      const target = measures?.[measureIndex];
      if (!text || !target || target.staffText) return null;
      const cleared = score.replaceMeasure(
        partIndex,
        staffIndex,
        from,
        measures[from].withStaffText(undefined),
      );
      return {
        score: cleared.replaceMeasure(
          partIndex,
          staffIndex,
          measureIndex,
          target.withStaffText(text),
        ),
        selection: moved,
      };
    }
    default:
      return null;
  }
}

/**
 * Drag a whole mark so it hangs from `target` instead.
 *
 * A mark on one note moves to the target note. A spanner moves bodily: it starts at the target
 * and its far end keeps the same distance in time, landing on the nearest note of its voice.
 * A bar's mark moves to the target's bar. Returns null when the move is not possible — the
 * target already carries such a mark, or it is a rest and the mark needs a pitch.
 */
export function moveMarking(
  score: Score,
  selection: MarkingSelection,
  target: MarkingAnchor,
): MarkingEdit | null {
  if (!canMoveMarking(selection)) return null;

  if (BAR_KINDS.has(selection.kind)) return moveBarMark(score, selection, target.measureIndex);

  if (sameAnchor(selection.start, target)) return null;

  const source = getNoteFromScore(score, selection.start);
  if (!source) return null;

  if (EXTENDABLE_KINDS.has(selection.kind) && spanEndOf(selection.kind, source, selection.detail)) {
    const { end } = selection;

    if (!end || sameAnchor(end, selection.start)) {
      return retargetSpan(score, selection, target, end ? target : undefined);
    }

    const starts = measureStarts(score);
    const shift = timeOf(score, target, starts) - timeOf(score, selection.start, starts);
    const newEnd = noteNearTime(
      score,
      end,
      timeOf(score, end, starts) + shift,
      NEEDS_PITCH.has(selection.kind),
      starts,
    );
    if (!newEnd || sameAnchor(newEnd, target)) return null;
    return retargetSpan(score, selection, target, newEnd);
  }

  const cleared = deleteMarking(score, selection);
  const destination = cleared ? getNoteFromScore(cleared, target) : null;
  if (!cleared || !destination) return null;
  if (destination.isRest && NEEDS_PITCH.has(selection.kind)) return null;

  const carried = carryPointMark(selection.kind, source, selection.detail, destination);
  if (!carried) return null;

  return {
    score: updateNoteInScore(cleared, target, () => carried.noteSet),
    selection: {
      kind: selection.kind,
      ...(carried.detail !== undefined
        ? { detail: carried.detail }
        : selection.detail !== undefined
          ? { detail: selection.detail }
          : {}),
      start: target,
    },
  };
}

// ─── Pedalling ────────────────────────────────────────────────────────────────

/**
 * What a note's pedal mark does: lets the pedal up, puts it down, or both — a change, which
 * ends one pedal and begins the next on the same note.
 */
interface PedalRoles {
  press: boolean;
  release: boolean;
}

function pedalRoles(pedal: Pedal | undefined): PedalRoles {
  const p = pedal?.placement;
  return { press: p === 'start' || p === 'change', release: p === 'stop' || p === 'change' };
}

/** A note's pedal mark rewritten to do exactly `roles`, keeping the kind and style of `like`. */
function withPedalRoles(ns: NoteSet, roles: PedalRoles, like: Pedal): NoteSet {
  const placement =
    roles.press && roles.release ? 'change' : roles.press ? 'start' : roles.release ? 'stop' : null;
  if (!placement) return ns.withPedal(undefined);

  // A release written at the barline belongs to the note it was written on; once the release
  // is somewhere else, or the note becomes a change, it is at the note again.
  const { atMeasureEnd, ...rest } = like;
  const keepsBarline = placement === 'stop' && like.placement === 'stop' && atMeasureEnd;
  return ns.withPedal({ ...rest, placement, ...(keepsBarline ? { atMeasureEnd } : {}) });
}

/**
 * Re-anchor a pedal so it goes down at `first` and comes up at `last`.
 *
 * Each end is a role on a note rather than a whole mark, so moving it takes that role with it
 * — and a release dropped on the note where the next pedal goes down becomes a change, which is
 * how that is written. An end that *is* a change is one sign, a `Ped.` that lets the previous
 * pedal up and puts this one down, and it moves as one: dragging it moves where the pedalling
 * changes, and the neighbouring pedal follows.
 *
 * The per-staff copies a keyboard part's pedalling is usually exported with move too, or the
 * copy left behind would go on being printed where the pedal used to be.
 */
function retargetPedal(
  score: Score,
  selection: MarkingSelection,
  first: MarkingAnchor,
  last: MarkingAnchor | undefined,
  swapped: boolean,
): MarkingEdit | null {
  const startNs = getNoteFromScore(score, selection.start);
  const like = startNs?.pedal;
  if (!startNs || !like) return null;
  if (last && sameAnchor(first, last)) return null;

  const endNs = selection.end ? getNoteFromScore(score, selection.end) : null;
  const startMoves = !sameAnchor(first, selection.start);
  const endMoves = !!last && !!selection.end && !sameAnchor(last, selection.end);
  const startIsChange = like.placement === 'change';
  const endIsChange = endNs?.pedal?.placement === 'change';

  // Turning a pedal inside out through a change has no reading worth guessing at.
  if (swapped && (startIsChange || endIsChange)) return null;

  /** The roles an end takes with it: a change carries both. */
  const carried = (isChange: boolean, role: keyof PedalRoles): (keyof PedalRoles)[] =>
    isChange ? ['press', 'release'] : [role];

  let next = score;

  const drop = (anchor: MarkingAnchor, roles: (keyof PedalRoles)[]) => {
    next = updateNoteInScore(next, anchor, (ns) => {
      if (!ns.pedal) return ns;
      const current = pedalRoles(ns.pedal);
      for (const role of roles) current[role] = false;
      return withPedalRoles(ns, current, ns.pedal);
    });
  };

  const add = (anchor: MarkingAnchor, roles: (keyof PedalRoles)[]): boolean => {
    const ns = getNoteFromScore(next, anchor);
    if (!ns || ns.pedal?.placement === 'continue') return false;
    const current = pedalRoles(ns.pedal);
    if (roles.some((role) => current[role])) return false;
    for (const role of roles) current[role] = true;
    next = updateNoteInScore(next, anchor, (n) => withPedalRoles(n, current, n.pedal ?? like));
    return true;
  };

  const startRoles = carried(startIsChange && startMoves, 'press');
  const endRoles = carried(endIsChange && endMoves, 'release');

  // Everything leaves before anything lands, so an end can move onto the note the other left.
  const leaving: [MarkingAnchor, (keyof PedalRoles)[]][] = [];
  if (startMoves || swapped) leaving.push([selection.start, startRoles]);
  if (selection.end && (endMoves || swapped || !last)) leaving.push([selection.end, endRoles]);

  for (const [anchor, roles] of leaving) {
    const has = (c: NoteSet) => roles.every((role) => pedalRoles(c.pedal)[role]);
    for (const copy of copiesAtSameBeat(score, anchor, has)) drop(copy, roles);
  }

  // An end that stays keeps its own note; its copies on the other staves go with the pedal
  // they were a copy of, or they would be left behind as half a pedal.
  const staying: [MarkingAnchor | undefined, keyof PedalRoles][] = [
    [startMoves || swapped ? undefined : selection.start, 'press'],
    [endMoves || swapped ? undefined : selection.end, 'release'],
  ];

  for (const [anchor, role] of staying) {
    if (!anchor) continue;
    const has = (c: NoteSet) => pedalRoles(c.pedal)[role];

    for (const copy of copiesAtSameBeat(score, anchor, has)) {
      if (!sameAnchor(copy, anchor)) drop(copy, [role]);
    }
  }

  if ((startMoves || swapped) && !add(first, startRoles)) return null;
  if (last && (endMoves || swapped) && !add(last, endRoles)) return null;

  const moved: MarkingSelection = { kind: 'pedal', start: first, ...(last ? { end: last } : {}) };
  const reread = (anchor: MarkingAnchor, arriving: boolean) =>
    resolveMarking(next, {
      ...anchor,
      kind: 'pedal',
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      arriving,
    });

  // It has to read back as this pedal — not run into, or swallow, the one after it — and a
  // change that moved has to leave the pedal on its other side whole as well.
  if (last) {
    const self = reread(first, false);
    if (!self.end || !sameAnchor(self.end, last)) return null;
  }
  if (startIsChange && startMoves && sameAnchor(reread(first, true).start, first)) return null;
  if (last && endIsChange && endMoves) {
    const after = reread(last, false);
    if (!after.end || sameAnchor(after.end, last)) return null;
  }

  return { score: next, selection: moved };
}
