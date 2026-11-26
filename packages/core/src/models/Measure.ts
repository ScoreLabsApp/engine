import { generateUuid } from '../utils/string.js';
import { Note, NoteJSON, NoteOverrides } from './Note.js';
import { NoteSet, NoteSetJSON } from './NoteSet.js';
import {
  BarlineFermata,
  BarlineStyle,
  Clef,
  Duration,
  KeySignature,
  Repeat,
  Tempo,
  TieSpan,
  TimeSignature,
  Tuplet,
  Volta,
  decomposeDuration,
  transposeKeySignature,
} from './types.js';

/** Voice index offset used to address auxiliary ossia voices (`measure.ossiaVoices`). */
export const OSSIA_VOICE_OFFSET = 100;

/** Voice index offset used to address companion divisi voices (`measure.divisiVoices`). */
export const DIVISI_VOICE_OFFSET = 200;

/**
 * Represents a single measure containing note sets, potentially in multiple voices.
 */
/**
 * Cumulative beat-group boundaries of a bar, in quarter notes, or `null` when the meter has
 * no stated grouping and a uniform beat should be used instead.
 *
 * An irregular meter carries its grouping on the time signature — 7/8 as 2+2+3 — and that is
 * what its beams have to follow. Where none is stated, the two common irregular meters get a
 * conventional default rather than a uniform beat, which would beam 7/8 as 2+2+2+1.
 */
function beatGroupBoundaries(ts: TimeSignature): number[] | null {
  const unit = 4 / ts.beatType; // One beat, in quarter notes
  let groups = ts.beatGroups?.filter((n) => Number.isInteger(n) && n > 0) ?? [];

  if (groups.length > 1) {
    // Only trust a grouping that actually adds up to the bar.
    const stated = groups.reduce((a, b) => a + b, 0);
    if (stated !== ts.beats) groups = [];
  } else {
    groups = [];
  }

  if (groups.length === 0) {
    if (ts.beatType !== 8 || ts.beats % 3 === 0) return null;
    if (ts.beats === 5) groups = [3, 2];
    else if (ts.beats === 7) groups = [2, 2, 3];
    else return null;
  }

  const boundaries: number[] = [];
  let acc = 0;

  for (const g of groups) {
    acc += g * unit;
    boundaries.push(acc);
  }

  return boundaries;
}

/**
 * The beats of a bar, as cumulative offsets in quarter notes, ending with the bar's length.
 *
 * This is the pulse a reader counts, and the one *Behind Bars* asks notation to keep visible:
 * where a beam is carried across it the secondary beams break there (`RUL-B1`), and a note
 * that hides it is written as two tied notes instead (`RUL-N1`).
 *
 * - An additive or irregular meter counts its stated groups — 7/8 as 2+2+3.
 * - A compound meter counts dotted beats: 6/8 has two, and 3/8 one, the whole bar.
 * - Anything else counts the denominator: crotchets in 4/4, minims in 2/2.
 */
export function metricPulseBoundaries(ts: TimeSignature): number[] {
  const barLength = ts.beats * (4 / ts.beatType);
  const grouped = beatGroupBoundaries(ts);
  if (grouped) return grouped;

  const compound = ts.beatType >= 8 && ts.beats % 3 === 0;
  const pulse = compound ? 3 * (4 / ts.beatType) : 4 / ts.beatType;
  if (!(pulse > 0) || !(barLength > 0)) return [barLength];

  const boundaries: number[] = [];
  for (let b = pulse; b < barLength - 1e-6; b += pulse) boundaries.push(b);
  boundaries.push(barLength);
  return boundaries;
}

/**
 * A stable id for a beam group, derived from the measure it lives in.
 *
 * These used to be `Math.random()`, which made a score lay out with different ids on every
 * pass and — because ids are compared across staves when a system looks for cross-staff beams
 * — could silently merge two unrelated groups that happened to collide. Hashing the measure's
 * own uuid with the voice and group index gives an id that is stable across relayouts and
 * distinct across measures, voices and staves.
 *
 * Two 32-bit FNV-1a hashes are combined into one ~53-bit integer, which keeps the collision
 * probability negligible over a score of any realistic size.
 */
function beamGroupId(measureUuid: string, voiceIndex: number, groupIndex: number): number {
  const key = `${measureUuid}:${voiceIndex}:${groupIndex}`;

  let a = 0x811c9dc5;
  let b = 0x01000193;

  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
  }

  // 21 bits from `b` on top of 32 from `a`, staying inside the safe integer range. `+ 1`
  // keeps the id truthy, since 0 is used as "no group" in places.
  return a + (b % 0x200000) * 0x100000000 + 1;
}

/**
 * Finds the continuous group of notes in `voice` belonging to the same tuplet
 * group as `voice[index]`.
 */
export function findTupletGroup(
  voice: readonly NoteSet[],
  index: number,
): { start: number; end: number } | null {
  const targetTuplet = voice[index]?.tuplet;
  if (!targetTuplet) return null;

  let start = index;

  while (
    start > 0 &&
    voice[start]?.tuplet?.type !== 'start' &&
    voice[start - 1]?.tuplet &&
    voice[start - 1].tuplet?.actual === targetTuplet.actual &&
    voice[start - 1].tuplet?.normal === targetTuplet.normal
  ) {
    start--;
  }

  let end = index;

  while (
    end < voice.length - 1 &&
    voice[end]?.tuplet?.type !== 'stop' &&
    voice[end + 1]?.tuplet &&
    voice[end + 1].tuplet?.type !== 'start' &&
    voice[end + 1].tuplet?.actual === targetTuplet.actual &&
    voice[end + 1].tuplet?.normal === targetTuplet.normal
  ) {
    end++;
  }

  return { start, end };
}

/**
 * Normalizes the tuplet `type` property ('start', 'middle', 'stop')
 * for all notes in a tuplet group.
 */
export function normalizeTupletGroup(voice: NoteSet[], start: number, end: number): void {
  if (start < 0 || end >= voice.length || start > end) return;
  for (let j = start; j <= end; j++) {
    const currentT = voice[j]?.tuplet;
    if (!currentT) continue;
    let tType: 'start' | 'middle' | 'stop' = 'middle';
    if (j === start) tType = 'start';
    else if (j === end) tType = 'stop';
    if (currentT.type !== tType) {
      voice[j] = voice[j].withTuplet({ ...currentT, type: tType });
    }
  }
}

export class Measure {
  /** Stable identifier for this measure. Preserved across all immutable updates. */
  public readonly uuid: string;

  constructor(
    public readonly voices: NoteSet[][],
    public readonly keySignature?: KeySignature,
    public readonly clef?: Clef,
    public readonly staffText?: string,
    public readonly multiMeasureRestCount?: number,
    public readonly barlineStyle: BarlineStyle = BarlineStyle.Regular,
    uuid?: string,
    public readonly staffDistance?: number,
    public readonly isPickup?: boolean,
    /**
     * This measure begins a measure-repeat sign covering `measureRepeatCount`
     * bars — "play the previous N bars again". 1, 2 and 4 are the forms in
     * common use.
     *
     * Not to be confused with `multiMeasureRestCount`, which is N bars of
     * silence collapsed into one symbol. This is the opposite: the bars are not
     * silent, they are a copy of what came before.
     *
     * The repeated notes are stored for real in these measures rather than
     * being resolved at playback time. That keeps playback, MusicXML export and
     * part extraction working with no special cases, at the cost of the copy not
     * tracking later edits to the source bars — the same trade MusicXML itself
     * makes by writing the notes out alongside `<measure-repeat>`.
     */
    public readonly measureRepeatCount?: number,
    /**
     * Write this bar as rhythm slashes: the rhythm is kept and drawn as slashes
     * on the middle line, with the pitches hidden.
     *
     * This is how a chord chart tells a rhythm section *when* to play without
     * dictating *what* — the harmony comes from the chord symbols above. The
     * pitches stay in the model so the bar can be switched back, and so playback
     * still has something to sound.
     */
    public readonly slashNotation?: boolean,
    /**
     * A meter for this staff alone, overriding the score's at this bar.
     *
     * Almost every score has one meter at a time and carries it on `MeasureMetadata`, which is
     * indexed by bar and shared by every part. This is the exception: one part in 3/4 against
     * another in 6/8 — the same bar of time, grouped differently, and the grouping is what each
     * player reads. Absent for the ordinary case, where the score's own meter applies.
     *
     * The bar still holds what the score's meter says it holds. Independent barlines, where
     * parts have bars of genuinely different lengths, are a different and much rarer thing and
     * are not modelled.
     */
    public readonly timeSignature?: TimeSignature,
    /**
     * A bar that holds whatever is written in it, rather than what a meter says.
     *
     * Chant, a cadenza, a recitative and most music written after 1950 are barred by phrase
     * and not by beat: the barline is a breath, and how much time sits between two of them is
     * the composer's business. Every other bar in the score still answers to the meter, which
     * is why this belongs to the bar and not to the score.
     *
     * It prints no meter of its own and is never reported as over- or under-full, so nothing
     * pads it with rests to reach a length it was never meant to have.
     */
    public readonly unmetered?: boolean,
    /**
     * An auxiliary ossia staff printed in cue size (0.75x) above this bar, offering an
     * alternative reading or simplified passage (*Behind Bars* pp. 556–559).
     */
    public readonly ossiaVoices?: NoteSet[][],
    /**
     * A companion divisi staff printed below this bar when a single section divides onto
     * separate staves mid-piece (*Behind Bars* pp. 502–508).
     */
    public readonly divisiVoices?: NoteSet[][],
    /**
     * Staff-local internal barline beat offsets (in quarter notes from the start of the bar)
     * for polymeter with independent bar lengths (*Behind Bars* pp. 180–181).
     */
    public readonly polymeterBarlines?: number[],
    /**
     * 7-element harp pedal diagram positions in standard order `[D, C, B, E, F, G, A]`,
     * where `-1` = flat (top notch), `0` = natural (middle notch), and `1` = sharp (bottom notch)
     * (*Behind Bars* pp. 366–369, HRP-1).
     */
    public readonly harpPedals?: number[],
    /**
     * Per-onset horizontal spacing adjustments in staff spaces (`ENG-SPACE`),
     * keyed by onset beat string (e.g. `'0'`, `'1'`, `'1.5'`) or `'scale'` for measure-wide
     * spacing expansion/compression.
     */
    public readonly columnSpacingOverrides?: Record<string, number>,
    /**
     * Graphical `(dx, dy)` offsets in staff spaces for staff-local measure markings
     * (`staffText`, `harpPedals`, etc.) (`ENG-OFFSET`).
     */
    public readonly markingOffsets?: Record<string, { dx: number; dy: number }>,
  ) {
    this.uuid = uuid ?? generateUuid();
    if (this.voices.length === 0) {
      this.voices = [[]];
    }
  }

  public get notes(): NoteSet[] {
    return this.voices[0] || [];
  }

  /** Returns the expected total duration of this measure in quarter note beats based on its time signature. */

  public getExpectedDuration(timeSignature?: TimeSignature): number {
    if (timeSignature) {
      return (timeSignature.beats * 4) / timeSignature.beatType;
    }
    return 4.0;
  }

  public getNoteOffset(voiceIndex: number, noteIndex: number): number {
    const voice = this.getVoice(voiceIndex);
    if (!voice) return 0;
    let offset = 0;

    for (let i = 0; i < noteIndex && i < voice.length; i++) {
      offset += voice[i].getDurationValue();
    }
    return offset;
  }

  public moveNoteToVoice(
    fromVoiceIndex: number,
    noteIndex: number,
    toVoiceIndex: number,
    timeSignature?: TimeSignature,
  ): Measure {
    if (fromVoiceIndex === toVoiceIndex) return this;
    const fromVoice = this.getVoice(fromVoiceIndex);
    if (!fromVoice || noteIndex < 0 || noteIndex >= fromVoice.length) return this;

    const noteSetToMove = fromVoice[noteIndex];
    if (noteSetToMove.isRest) return this;

    const onset = this.getNoteOffset(fromVoiceIndex, noteIndex);

    // 1. Replace with rest in fromVoice first to get the source updated
    const updatedMeasure = this.deleteNote(noteIndex, fromVoiceIndex);

    return updatedMeasure.placeAtOnset(toVoiceIndex, onset, noteSetToMove, timeSignature);
  }

  /**
   * Put a note set at a rhythmic onset in a voice, whatever is there now.
   *
   * The voice is created and padded with rests if it does not reach that far,
   * and a rest straddling the onset is split so the note lands exactly on the
   * beat it belongs to. Shared by the two "move this note somewhere else"
   * operations — to another voice, and to another staff of the same part —
   * which differ only in where the note came from.
   */
  public placeAtOnset(
    voiceIndex: number,
    onset: number,
    noteSet: NoteSet,
    timeSignature?: TimeSignature,
  ): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).placeAtOnset(
        voiceIndex - DIVISI_VOICE_OFFSET,
        onset,
        noteSet,
        timeSignature,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).placeAtOnset(
        voiceIndex - OSSIA_VOICE_OFFSET,
        onset,
        noteSet,
        timeSignature,
      );
      return this.withOssia(aux.voices);
    }

    const targetDur = this.getExpectedDuration(timeSignature);
    let updatedMeasure = this.fillVoiceWithRests(voiceIndex, targetDur, timeSignature);

    let toVoice = updatedMeasure.voices[voiceIndex];
    let currentOffset = 0;
    let targetNoteIndex = -1;

    for (let i = 0; i < toVoice.length; i++) {
      const dur = toVoice[i].getDurationValue();

      if (Math.abs(currentOffset - onset) < 0.001) {
        targetNoteIndex = i;
        break;
      }
      if (onset > currentOffset + 0.001 && onset < currentOffset + dur - 0.001) {
        // The onset falls inside this note, so split it and re-scan for the
        // boundary the split just created.
        updatedMeasure = updatedMeasure.splitNote(voiceIndex, i, onset - currentOffset);
        toVoice = updatedMeasure.voices[voiceIndex];
        currentOffset = 0;
        for (let j = 0; j < toVoice.length; j++) {
          if (Math.abs(currentOffset - onset) < 0.001) {
            targetNoteIndex = j;
            break;
          }
          currentOffset += toVoice[j].getDurationValue();
        }
        break;
      }
      currentOffset += dur;
    }

    if (targetNoteIndex !== -1) {
      updatedMeasure = updatedMeasure.replaceNoteSet(targetNoteIndex, noteSet, voiceIndex);
    }

    return updatedMeasure;
  }

  public splitNote(voiceIndex: number, noteIndex: number, splitOffset: number): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).splitNote(
        voiceIndex - DIVISI_VOICE_OFFSET,
        noteIndex,
        splitOffset,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).splitNote(
        voiceIndex - OSSIA_VOICE_OFFSET,
        noteIndex,
        splitOffset,
      );
      return this.withOssia(aux.voices);
    }

    const voice = this.voices[voiceIndex];
    if (!voice || noteIndex < 0 || noteIndex >= voice.length) return this;

    const target = voice[noteIndex];
    const duration = target.getDurationValue();
    if (splitOffset <= 0 || splitOffset >= duration - 0.001) return this;

    const leftParts = decomposeDuration(splitOffset);
    const rightParts = decomposeDuration(duration - splitOffset);

    const leftNotes = leftParts.map((p) =>
      target.withDuration(p.duration, p.dotCount).withTie(target.isRest ? false : true),
    );
    const rightNotes = rightParts.map((p, idx) => {
      const isLast = idx === rightParts.length - 1;
      return target
        .withDuration(p.duration, p.dotCount)
        .withTie(isLast ? !!target.notes[0].tie : !target.isRest);
    });

    const newVoice = [...voice];
    newVoice.splice(noteIndex, 1, ...leftNotes, ...rightNotes);

    const newVoices = [...this.voices];
    newVoices[voiceIndex] = newVoice;
    return this.withVoices(newVoices);
  }

  /**
   * Rewrite the bar's notes so they show the beat (`RUL-N1`).
   *
   * *Behind Bars* asks that rhythm be written so the reader can see where the beats fall: a
   * note that starts off the beat and runs across the next one is written as two notes tied
   * at that beat, and in a bar of four beats the middle of the bar is never hidden. The
   * sounding music does not change — only how it is spelled.
   *
   * The two syncopations the book accepts as they stand are kept: a minim on the second beat
   * of a bar of four (♩ 𝅗𝅥 ♩), and a note one beat long starting half a beat in, inside half
   * a bar (♪ ♩ ♪). Tuplets, grace notes and unmetered bars are left alone, and the rests are
   * re-spelled by the same rule the rest of the editor uses.
   */
  regroupRhythm(timeSignature?: TimeSignature): Measure {
    if (this.unmetered) return this;
    const ts = this.timeSignature ?? timeSignature ?? { beats: 4, beatType: 4 };
    const barLength = ts.beats * (4 / ts.beatType);
    const voiceTotal = Math.max(
      barLength,
      ...this.voices.map((_, vIdx) => this.getTotalDuration(vIdx, ts)),
    );
    const internalBarlines = this.getInternalBarlineOffsets(voiceTotal);
    const pulses = metricPulseBoundaries(ts).filter((b) => b < barLength - 1e-6);
    const pulseLength = pulses.length > 0 ? pulses[0] : barLength;
    const compound = ts.beatType >= 8 && ts.beats % 3 === 0;
    const halfBar = !compound && ts.beats % 2 === 0 && ts.beats >= 4 ? barLength / 2 : undefined;
    const EPS = 1e-6;

    const onPulse = (t: number) =>
      Math.abs(t) < EPS ||
      pulses.some((b) => Math.abs(b - t) < EPS) ||
      internalBarlines.some((b) => Math.abs(b - t) < EPS);

    /** The first point inside (start, end) this note has to be split at, if any. */
    const splitPoint = (start: number, end: number): number | undefined => {
      // Split across any staff-local polymeter barline first (Behind Bars pp. 180–181).
      const crossedBarline = internalBarlines.find((b) => b > start + EPS && b < end - EPS);
      if (crossedBarline !== undefined) return crossedBarline;
      // The middle of a bar of four.
      if (halfBar !== undefined && start < halfBar - EPS && end > halfBar + EPS) {
        const fromDownbeat = Math.abs(start) < EPS;
        const minimOnTwo =
          ts.beats === 4 &&
          Math.abs(start - barLength / 4) < EPS &&
          Math.abs(end - start - barLength / 2) < EPS;
        if (!fromDownbeat && !minimOnTwo) return halfBar;
      }

      if (onPulse(start)) return undefined;

      const next = pulses.find((b) => b > start + EPS);
      if (next === undefined || end <= next + EPS) return undefined;

      // ♪ ♩ ♪: one beat long, from the half-beat, inside half a bar.
      const offBeatByHalf =
        Math.abs((((start % pulseLength) + pulseLength) % pulseLength) - pulseLength / 2) < EPS;
      const oneBeat = Math.abs(end - start - pulseLength) < EPS;
      const insideHalf = halfBar === undefined || !(start < halfBar - EPS && end > halfBar + EPS);
      if (!compound && offBeatByHalf && oneBeat && insideHalf) return undefined;

      return next;
    };

    /** Written values that add up to `length`, the longest on the beat side. */
    const valuesFor = (start: number, length: number) => {
      const parts = decomposeDuration(length);
      return onPulse(start) ? parts : [...parts].reverse();
    };

    const isStop = (p?: string) => p === 'stop';

    let changed = false;

    const newVoices = this.voices.map((voice) => {
      const out: NoteSet[] = [];
      let onset = 0;

      for (const ns of voice) {
        const length = ns.getDurationValue();

        if (ns.isRest || ns.isGrace || ns.tuplet || length <= EPS) {
          out.push(ns);
          onset += ns.isGrace ? 0 : length;
          continue;
        }

        // Cut points, left to right, until every piece shows its beat.
        const cuts: number[] = [];
        let from = onset;
        const end = onset + length;

        for (let guard = 0; guard < 64; guard++) {
          const at = splitPoint(from, end);
          if (at === undefined) break;
          cuts.push(at);
          from = at;
        }

        if (cuts.length === 0) {
          out.push(ns);
          onset += length;
          continue;
        }

        const pieces: { start: number; length: number }[] = [];
        let pos = onset;

        for (const c of [...cuts, end]) {
          for (const v of valuesFor(pos, c - pos)) {
            pieces.push({ start: pos, length: v.val });
            pos += v.val;
          }
        }

        const values = pieces.map((p) => decomposeDuration(p.length)[0]);

        if (values.some((v) => !v)) {
          out.push(ns);
          onset += length;
          continue;
        }

        changed = true;
        const last = values.length - 1;

        const rebuilt = values.map((v, i) => {
          const notes = ns.notes.map((n) => {
            const spans = n.tieSpans ?? [];
            const tiedIn = spans.some((t) => t.placement === 'stop' || t.placement === 'continue');
            const tiedOn =
              spans.some((t) => t.placement === 'start' || t.placement === 'continue') || !!n.tie;
            const inbound = i > 0 || tiedIn;
            const outbound = i < last || tiedOn;
            const placement: TieSpan['placement'] | undefined =
              inbound && outbound ? 'continue' : outbound ? 'start' : inbound ? 'stop' : undefined;
            const tieSpans: TieSpan[] = placement ? [{ placement, number: 1 }] : [];

            if (i === 0) {
              // The attack keeps everything that belongs to it, and hands its closing marks on.
              const clear: (keyof NoteOverrides)[] = [];
              if (n.hairpin && isStop(n.hairpin.placement)) clear.push('hairpin');
              if (n.glissando && isStop(n.glissando.placement)) clear.push('glissando');
              return n.copyWith(
                {
                  duration: v.duration,
                  dotCount: v.dotCount,
                  tie: outbound,
                  tieSpans,
                  slurs: n.slurs.filter((sl) => !isStop(sl.placement)),
                },
                clear,
              );
            }

            // A held continuation: the pitch and how it looks, and the marks that close here.
            const closing = i === last;
            return new Note(v.duration, n.pitch, false, v.dotCount).copyWith({
              color: n.color,
              notehead: n.notehead,
              noteheadDisplay: n.noteheadDisplay,
              stemDirection: n.stemDirection,
              crossStaff: n.crossStaff,
              homeStaffIndex: n.homeStaffIndex,
              isCue: n.isCue,
              tie: outbound,
              tieSpans,
              slurs: closing ? n.slurs.filter((sl) => isStop(sl.placement)) : [],
              hairpin: closing && n.hairpin && isStop(n.hairpin.placement) ? n.hairpin : undefined,
              glissando:
                closing && n.glissando && isStop(n.glissando.placement) ? n.glissando : undefined,
            });
          });
          return new NoteSet(notes);
        });

        out.push(...rebuilt);
        onset += length;
      }

      return out;
    });

    if (!changed) return this;

    let result = this.withVoices(newVoices);
    result.voices.forEach((_, v) => {
      result = result.simplifyRests(v, ts);
    });
    return result;
  }

  getVoice(voiceIndex: number = 0): NoteSet[] | undefined {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      return this.divisiVoices?.[voiceIndex - DIVISI_VOICE_OFFSET];
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      return this.ossiaVoices?.[voiceIndex - OSSIA_VOICE_OFFSET];
    }
    return this.voices[voiceIndex];
  }

  withVoice(voiceIndex: number, voice: NoteSet[]): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      const idx = voiceIndex - DIVISI_VOICE_OFFSET;
      const newDivisi = [...(this.divisiVoices ?? [])];
      while (newDivisi.length <= idx) newDivisi.push([]);
      newDivisi[idx] = voice;
      return this.withDivisi(newDivisi);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      const idx = voiceIndex - OSSIA_VOICE_OFFSET;
      const newOssia = [...(this.ossiaVoices ?? [])];
      while (newOssia.length <= idx) newOssia.push([]);
      newOssia[idx] = voice;
      return this.withOssia(newOssia);
    }

    const newVoices = [...this.voices];
    while (newVoices.length <= voiceIndex) newVoices.push([]);
    newVoices[voiceIndex] = voice;
    return this.withVoices(newVoices);
  }

  changeNoteDuration(
    noteIndex: number,
    newDuration: Duration,
    dotCount: number = 0,
    voiceIndex: number = 0,
    preserveMeasureGaps: boolean = false,
    timeSignature?: TimeSignature,
  ): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).changeNoteDuration(
        noteIndex,
        newDuration,
        dotCount,
        voiceIndex - DIVISI_VOICE_OFFSET,
        preserveMeasureGaps,
        timeSignature,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).changeNoteDuration(
        noteIndex,
        newDuration,
        dotCount,
        voiceIndex - OSSIA_VOICE_OFFSET,
        preserveMeasureGaps,
        timeSignature,
      );
      return this.withOssia(aux.voices);
    }

    const voice = this.voices[voiceIndex];
    if (!voice || noteIndex < 0 || noteIndex >= voice.length) return this;

    const targetNoteSet = voice[noteIndex];
    const newNoteSet = targetNoteSet.withDuration(newDuration, dotCount);
    return this.applyNoteDurationChange(
      voiceIndex,
      noteIndex,
      newNoteSet,
      preserveMeasureGaps,
      timeSignature,
      !targetNoteSet.isRest,
    );
  }

  private applyNoteDurationChange(
    voiceIndex: number,
    index: number,
    newNoteSet: NoteSet,
    preserveMeasureGaps: boolean = false,
    timeSignature?: TimeSignature,
    simplifyRests: boolean = true,
  ): Measure {
    if (index < 0 || voiceIndex < 0 || voiceIndex >= this.voices.length) return this;
    const voice = this.voices[voiceIndex];
    if (!voice || index >= voice.length) return this;

    const targetNoteSet = voice[index];
    const oldVal = targetNoteSet.getDurationValue();
    const newVal = newNoteSet.getDurationValue();

    const updatedVoice = [...voice];

    if (Math.abs(oldVal - newVal) < 0.001) {
      updatedVoice[index] = newNoteSet;
      const newVoices = [...this.voices];
      newVoices[voiceIndex] = updatedVoice;
      return this.withVoices(newVoices);
    } else if (newVal < oldVal) {
      const gap = oldVal - newVal;
      updatedVoice[index] = newNoteSet;
      if (!preserveMeasureGaps) {
        const onsetOfGap = this.getNoteOffset(voiceIndex, index) + newVal;
        const rests = this.restsForGap(gap, onsetOfGap, timeSignature, newNoteSet.tuplet);
        updatedVoice.splice(index + 1, 0, ...rests);
        if (newNoteSet.tuplet) {
          const tGroup = findTupletGroup(voice, index);

          if (tGroup) {
            normalizeTupletGroup(updatedVoice, tGroup.start, tGroup.end + rests.length);
          }
        }
      }
    } else if (preserveMeasureGaps) {
      updatedVoice[index] = newNoteSet;
    } else {
      const delta = newVal - oldVal;
      const tuplet = newNoteSet.tuplet ?? targetNoteSet.tuplet;

      if (tuplet && tuplet.actual > 0 && tuplet.normal > 0) {
        const tGroup = findTupletGroup(voice, index);
        if (!tGroup) return this;

        // Notes inside a tuplet can only consume within their own tuplet group.
        let available = 0;

        for (let i = index + 1; i <= tGroup.end; i++) {
          available += voice[i].getDurationValue();
        }

        if (available < delta - 0.001) {
          return this;
        }

        // A tuplet must contain at least 2 notes/rests. If the expansion would leave fewer than 2 elements, refuse.
        let checkConsumed = 0;
        let checkRemoveCount = 0;
        let checkRemainingAfterDelta = 0;

        for (let i = index + 1; i <= tGroup.end; i++) {
          const val = voice[i].getDurationValue();

          if (checkConsumed + val <= delta + 0.001) {
            checkConsumed += val;
            checkRemoveCount++;
            if (checkConsumed >= delta - 0.001) break;
          } else {
            checkRemainingAfterDelta = checkConsumed + val - delta;
            checkRemoveCount++;
            break;
          }
        }

        const unconsumedCount = tGroup.end - (index + checkRemoveCount);
        const replacementsCount =
          checkRemainingAfterDelta > 0.0001
            ? decomposeDuration(checkRemainingAfterDelta * (tuplet.actual / tuplet.normal)).length
            : 0;
        const notesBefore = index - tGroup.start;
        const elementsRemainingInGroup = notesBefore + 1 + unconsumedCount + replacementsCount;

        if (elementsRemainingInGroup < 2) {
          return this;
        }

        updatedVoice[index] = newNoteSet;
        let consumed = 0;
        let removeCount = 0;
        const replacements: NoteSet[] = [];

        for (let i = index + 1; i <= tGroup.end; i++) {
          const ns = voice[i];
          const val = ns.getDurationValue();

          if (consumed + val <= delta + 0.001) {
            consumed += val;
            removeCount++;
            if (consumed >= delta - 0.001) break;
          } else {
            const remaining = consumed + val - delta;
            const onsetOfReplacements = this.getNoteOffset(voiceIndex, index) + newVal;
            replacements.push(
              ...this.restsForGap(remaining, onsetOfReplacements, timeSignature, ns.tuplet),
            );
            removeCount++;
            break;
          }
        }
        updatedVoice.splice(index + 1, removeCount, ...replacements);
        const newGroupEnd = tGroup.end - removeCount + replacements.length;
        normalizeTupletGroup(updatedVoice, tGroup.start, newGroupEnd);
      } else {
        let available = 0;

        for (let i = index + 1; i < voice.length; i++) {
          available += voice[i].getDurationValue();
        }
        if (available < delta - 0.001) return this;

        // Check if delta would partially consume any tuplet group
        let checkConsumed = 0;
        let wouldPartiallyConsumeTuplet = false;

        for (let i = index + 1; i < voice.length; i++) {
          const tGroup = findTupletGroup(voice, i);

          if (tGroup && tGroup.start === i) {
            let tGroupDur = 0;

            for (let k = tGroup.start; k <= tGroup.end; k++) {
              tGroupDur += voice[k].getDurationValue();
            }
            if (checkConsumed + 0.001 < delta && checkConsumed + tGroupDur > delta + 0.001) {
              wouldPartiallyConsumeTuplet = true;
              break;
            }
            checkConsumed += tGroupDur;
            i = tGroup.end;
            if (checkConsumed >= delta - 0.001) break;
          } else if (!tGroup) {
            checkConsumed += voice[i].getDurationValue();
            if (checkConsumed >= delta - 0.001) break;
          }
        }

        if (wouldPartiallyConsumeTuplet) return this;

        updatedVoice[index] = newNoteSet;
        let consumed = 0;
        let removeCount = 0;
        const replacements: NoteSet[] = [];

        for (let i = index + 1; i < voice.length; i++) {
          const ns = voice[i];
          const val = ns.getDurationValue();

          if (consumed + val <= delta + 0.001) {
            consumed += val;
            removeCount++;
            if (consumed >= delta - 0.001) break;
          } else {
            const remaining = consumed + val - delta;
            const onsetOfReplacements = this.getNoteOffset(voiceIndex, index) + newVal;
            replacements.push(
              ...this.restsForGap(remaining, onsetOfReplacements, timeSignature, ns.tuplet),
            );
            removeCount++;
            break;
          }
        }
        updatedVoice.splice(index + 1, removeCount, ...replacements);
      }
    }

    const newVoices = [...this.voices];
    newVoices[voiceIndex] = updatedVoice;
    let result = this.withVoices(newVoices);

    if (simplifyRests) {
      result = result.simplifyRests(voiceIndex, timeSignature);
    }

    const ts = timeSignature ?? this.timeSignature;

    if (!preserveMeasureGaps && !this.unmetered && ts) {
      const expected = (ts.beats * 4) / ts.beatType;
      const initialTotal = this.getTotalDuration(voiceIndex, ts);

      if (Math.abs(initialTotal - expected) <= 0.001) {
        const actual = result.getTotalDuration(voiceIndex, ts);

        if (Math.abs(actual - expected) > 0.001) {
          return this;
        }
      }
    }

    return result;
  }

  getTotalDuration(voiceIndex: number = 0, timeSignature?: TimeSignature): number {
    const voice = this.getVoice(voiceIndex);
    if (!voice || voice.length === 0) return 0;

    if (
      voice.length === 1 &&
      voice[0].isRest &&
      (voice[0].duration === Duration.Whole ||
        voice[0].duration === Duration.Breve ||
        voice[0].duration === Duration.Longa) &&
      timeSignature
    ) {
      return (timeSignature.beats * 4) / timeSignature.beatType;
    }

    return voice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);
  }

  static fromJSON(data: MeasureJSON): Measure {
    let voices: NoteSet[][];

    if (data.voices && Array.isArray(data.voices)) {
      voices = data.voices.map((v) => {
        if (!Array.isArray(v)) {
          return [NoteSet.fromJSON(v as unknown as NoteSetJSON)];
        }
        return v.map((n: NoteSetJSON) => NoteSet.fromJSON(n));
      });
    } else if (data.notes) {
      voices = [data.notes.map((n) => new NoteSet([Note.fromJSON(n)]))];
    } else {
      voices = [[]];
    }

    let ossiaVoices: NoteSet[][] | undefined;

    if (data.ossiaVoices && Array.isArray(data.ossiaVoices)) {
      ossiaVoices = data.ossiaVoices.map((v) =>
        Array.isArray(v)
          ? v.map((n: NoteSetJSON) => NoteSet.fromJSON(n))
          : [NoteSet.fromJSON(v as unknown as NoteSetJSON)],
      );
    }

    let divisiVoices: NoteSet[][] | undefined;

    if (data.divisiVoices && Array.isArray(data.divisiVoices)) {
      divisiVoices = data.divisiVoices.map((v) =>
        Array.isArray(v)
          ? v.map((n: NoteSetJSON) => NoteSet.fromJSON(n))
          : [NoteSet.fromJSON(v as unknown as NoteSetJSON)],
      );
    }

    const polymeterBarlines =
      Array.isArray(data.polymeterBarlines) && data.polymeterBarlines.length > 0
        ? data.polymeterBarlines.filter((b) => typeof b === 'number' && Number.isFinite(b) && b > 0)
        : undefined;

    const harpPedals =
      Array.isArray(data.harpPedals) && data.harpPedals.length === 7
        ? data.harpPedals.map((p) => (p < 0 ? -1 : p > 0 ? 1 : 0))
        : undefined;

    return new Measure(
      voices,
      data.keySignature,
      data.clef as Clef,
      data.staffText,
      data.multiMeasureRestCount,
      data.barlineStyle ?? BarlineStyle.Regular,
      data.uuid,
      data.staffDistance,
      data.isPickup,
      data.measureRepeatCount,
      data.slashNotation,
      data.staffTimeSignature,
      data.unmetered,
      ossiaVoices,
      divisiVoices,
      polymeterBarlines,
      harpPedals,
      data.columnSpacingOverrides,
      data.markingOffsets,
    );
  }

  transpose(semitones: number, diatonicSteps?: number): Measure {
    let newKeySignature: KeySignature | undefined;

    if (this.keySignature) {
      let fifths = this.keySignature.fifths + semitones * 7;

      // Normalize to [-7, 7] range (prefer fewer accidentals)
      while (fifths > 7) fifths -= 12;
      while (fifths < -7) fifths += 12;

      newKeySignature = transposeKeySignature(this.keySignature, semitones, fifths, diatonicSteps);
    }

    return this.withVoices(
      this.voices.map((v) => v.map((ns) => ns.transpose(semitones, undefined, diatonicSteps))),
    ).withKeySignature(newKeySignature);
  }

  insertNoteSet(index: number, newNoteSet: NoteSet, voiceIndex: number = 0): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).insertNoteSet(
        index,
        newNoteSet,
        voiceIndex - DIVISI_VOICE_OFFSET,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).insertNoteSet(
        index,
        newNoteSet,
        voiceIndex - OSSIA_VOICE_OFFSET,
      );
      return this.withOssia(aux.voices);
    }

    if (index < 0 || voiceIndex < 0 || voiceIndex >= this.voices.length) return this;
    const voice = [...this.voices[voiceIndex]];

    // Splice the new note into the array
    voice.splice(index, 0, newNoteSet);

    const newVoices = [...this.voices];
    newVoices[voiceIndex] = voice;
    return this.withVoices(newVoices);
  }

  replaceNoteSet(
    index: number,
    newNoteSet: NoteSet,
    voiceIndex: number = 0,
    preserveMeasureGaps: boolean = false,
    timeSignature?: TimeSignature,
  ): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).replaceNoteSet(
        index,
        newNoteSet,
        voiceIndex - DIVISI_VOICE_OFFSET,
        preserveMeasureGaps,
        timeSignature,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).replaceNoteSet(
        index,
        newNoteSet,
        voiceIndex - OSSIA_VOICE_OFFSET,
        preserveMeasureGaps,
        timeSignature,
      );
      return this.withOssia(aux.voices);
    }

    const voice = this.voices[voiceIndex];
    if (!voice || index < 0 || index >= voice.length) return this;

    const oldVal = voice[index].getDurationValue();
    const newVal = newNoteSet.getDurationValue();
    const shouldSimplify = Math.abs(oldVal - newVal) >= 0.001;

    return this.applyNoteDurationChange(
      voiceIndex,
      index,
      newNoteSet,
      preserveMeasureGaps,
      timeSignature,
      shouldSimplify,
    );
  }

  replaceNote(
    noteIndex: number,
    newNote: Note,
    voiceIndex: number = 0,
    preserveMeasureGaps: boolean = false,
    timeSignature?: TimeSignature,
  ): Measure {
    return this.replaceNoteSet(
      noteIndex,
      new NoteSet([newNote]),
      voiceIndex,
      preserveMeasureGaps,
      timeSignature,
    );
  }

  deleteNote(
    noteIndex: number,
    voiceIndex: number = 0,
    pitchIndex?: number,
    timeSignature?: TimeSignature,
  ): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).deleteNote(
        noteIndex,
        voiceIndex - DIVISI_VOICE_OFFSET,
        pitchIndex,
        timeSignature,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).deleteNote(
        noteIndex,
        voiceIndex - OSSIA_VOICE_OFFSET,
        pitchIndex,
        timeSignature,
      );
      return this.withOssia(aux.voices);
    }

    if (voiceIndex < 0 || voiceIndex >= this.voices.length) return this;
    const voice = [...this.voices[voiceIndex]];
    if (noteIndex < 0 || noteIndex >= voice.length) return this;

    // Instead of splicing, replace with a rest of the same duration or delete the specific pitch
    const target = voice[noteIndex];

    if (pitchIndex !== undefined && target.notes.length > 1) {
      const newNotes = target.notes.filter((_, idx) => idx !== pitchIndex);
      voice[noteIndex] = new NoteSet(newNotes);
    } else {
      voice[noteIndex] = target.withRest(true);
    }

    const newVoices = [...this.voices];
    newVoices[voiceIndex] = voice;
    return this.withVoices(newVoices).ensureIsValid(voiceIndex, timeSignature);
  }

  autoBeam(timeSign?: TimeSignature): Measure {
    const ts = this.timeSignature ?? timeSign;
    if (!ts) return this;

    const voiceTotal = Math.max(
      (ts.beats * 4) / ts.beatType,
      ...this.voices.map((_, vIdx) => this.getTotalDuration(vIdx, ts)),
    );
    const internalBarlines = this.getInternalBarlineOffsets(voiceTotal);

    const localBarSegment = (offset: number): { segIdx: number; localOffset: number } => {
      if (internalBarlines.length === 0) return { segIdx: 0, localOffset: offset };
      let segIdx = 0;
      let barStart = 0;

      for (const b of internalBarlines) {
        if (offset >= b - 0.001) {
          segIdx++;
          barStart = b;
        } else {
          break;
        }
      }
      return { segIdx, localOffset: offset - barStart };
    };

    const newVoices = this.voices.map((voice, voiceIndex) => {
      if (voice.length === 0) return [];
      let currentOffset = 0;
      let lastGroupId: number | undefined = undefined;
      let groupIndex = 0;
      let lastGroupStartTime = 0;
      let lastGroupHasSixteenths = false;
      let tempNoteSets: NoteSet[] = [];
      /**
       * Grace notes are beamed among themselves, on a track of their own.
       *
       * They take no time, so they cannot be grouped by the beat arithmetic the principal
       * notes use — every one of them starts and ends on the same offset. A run of them is
       * one group and it ends the moment a principal note interrupts it; the principal's own
       * group, meanwhile, must survive a grace note dropped into the middle of a beat, which
       * is why the two are tracked separately rather than sharing `lastGroupId`.
       */
      let graceGroupId: number | undefined = undefined;
      let prevWasGrace = false;
      /** The last principal note seen, ignoring any grace notes since. */
      let lastPrincipal: NoteSet | undefined = undefined;

      for (const ns of voice) {
        const noteDuration = ns.getDurationValue();
        let groupToAssign: number | undefined = undefined;

        // The beat arithmetic is shared: a rest has to know which beat group it falls in
        // just as a note does, to decide whether the beam carries through it.
        const isSixteenth = noteDuration < 0.5 - 0.001;
        const isGrace = ns.isGrace;

        // Determine the logical "beat length" for beaming purposes
        let beamBeatLength = 4 / ts.beatType; // Default is one beat

        if (ts.beatType === 4) {
          if (ts.beats === 4 || ts.beats === 2) {
            // In 4/4 or 2/4, eighth notes are often beamed in groups of 2 beats (length 2.0)
            // unless there are sixteenth notes which force 1-beat groupings.
            beamBeatLength = lastGroupHasSixteenths || isSixteenth ? 1.0 : 2.0;
          }
        } else if (ts.beatType === 2) {
          // Cut time and its relatives beam by the half note, but sixteenths subdivide it
          // the same way they do in 4/4 — eight of them under one beam is unreadable.
          beamBeatLength = lastGroupHasSixteenths || isSixteenth ? 1.0 : 2.0;
        } else if (ts.beatType === 8) {
          if (ts.beats % 3 === 0) {
            // Compound meter (6/8, 9/8, 12/8), or 3/8's one compound group spanning the whole
            // bar: beam by 3 eighth notes (1.5 length). For 3/8 this is a continuous run of
            // notes beamed straight through the bar, per convention — see `restPulseLength`
            // below for why that collapse must not also widen the rest-bridging window.
            beamBeatLength = 1.5;
          } else {
            // Simple meter in 8 (e.g. 2/8, 4/8): Beam by quarter note (1.0 length)
            beamBeatLength = 1.0;
          }
        }

        // The true metrical pulse, used to gate how much silence a beam may carry through
        // (see `restJoinsBeam` below). This is deliberately not `beamBeatLength`: that length
        // can be widened to span an entire bar (3/8) or several beats (4/4, 2/4 without
        // sixteenths) purely to decide how far a run of *notes* groups together, but a rest
        // still has to stay inside one genuine beat to be "short" — otherwise a rest that
        // separates two unrelated rhythmic figures gets bridged along with them.
        const restPulseLength =
          ts.beatType === 8 && ts.beats % 3 === 0 && ts.beats > 3 ? 1.5 : 4 / ts.beatType;

        // An irregular meter's grouping is not a single repeating length, so where the
        // signature states one — 7/8 as 2+2+3 — the boundaries come from it directly. Falling
        // back to a uniform beat, as this used to, beams 7/8 as 2+2+2+1, which is almost
        // never the intended rhythm.
        const boundaries = beatGroupBoundaries(ts);

        const beatIdAt = (offset: number, isEnd = false): number => {
          const { segIdx, localOffset } = localBarSegment(isEnd ? offset - 0.002 : offset);
          const localBeat = !boundaries
            ? Math.floor(localOffset / beamBeatLength + (isEnd ? -0.001 : 0.001))
            : (() => {
                const i = boundaries.findIndex((b) => localOffset < b - 0.001);
                return i === -1 ? boundaries.length : i;
              })();
          return segIdx * 1000 + localBeat;
        };

        const currentBeatId = beatIdAt(currentOffset);
        const endOffset = currentOffset + noteDuration;
        const crossesBeat = beatIdAt(endOffset, true) !== currentBeatId;

        const restPulseIdAt = (offset: number, isEnd = false): number => {
          const { segIdx, localOffset } = localBarSegment(isEnd ? offset - 0.002 : offset);
          const localPulse = !boundaries
            ? Math.floor(localOffset / restPulseLength + (isEnd ? -0.001 : 0.001))
            : (() => {
                const i = boundaries.findIndex((b) => localOffset < b - 0.001);
                return i === -1 ? boundaries.length : i;
              })();
          return segIdx * 1000 + localPulse;
        };

        const restCrossesPulse = restPulseIdAt(endOffset, true) !== restPulseIdAt(currentOffset);

        if (isGrace) {
          // Two or more grace notes are beamed together (Gould p. 126), and never beamed to
          // the principal note they decorate. A run continues only while grace notes follow
          // one another directly.
          if (ns.isBeamable() && ns.beamGroup !== -1) {
            if (!prevWasGrace || graceGroupId === undefined) {
              graceGroupId = beamGroupId(this.uuid, voiceIndex, groupIndex++);
            }
            groupToAssign = graceGroupId;
          } else {
            graceGroupId = undefined;
          }
        } else if (
          (ns.isBeamable() || (ns.isRest && ns.stemlet && noteDuration <= 0.5 + 0.001)) &&
          ns.beamGroup !== -1
        ) {
          const sameBeatAsLast =
            lastGroupId !== undefined && beatIdAt(lastGroupStartTime) === currentBeatId;

          const isTupletTransition =
            lastGroupId !== undefined &&
            (Boolean(lastPrincipal?.tuplet) !== Boolean(ns.tuplet) || ns.tuplet?.type === 'start');

          const isTupletContinue =
            lastGroupId !== undefined &&
            Boolean(ns.tuplet) &&
            Boolean(lastPrincipal?.tuplet) &&
            ns.tuplet?.type !== 'start';

          if (isTupletContinue || (sameBeatAsLast && !crossesBeat && !isTupletTransition)) {
            groupToAssign = lastGroupId;
            if (isSixteenth) lastGroupHasSixteenths = true;
          } else {
            // Start a new group
            lastGroupId = beamGroupId(this.uuid, voiceIndex, groupIndex++);
            lastGroupStartTime = currentOffset;
            lastGroupHasSixteenths = isSixteenth;
            groupToAssign = lastGroupId;
          }
        } else {
          // A short rest inside a beat is carried *through* the beam rather than breaking it
          // (Behind Bars): fragmenting a beat at every rest is what makes syncopation hard to
          // read. It only joins a group that is already open and that it does not outlast;
          // anything else — a quarter or longer, a manual break, a rest that leaves the beat —
          // ends the group as before. Rests left stranded at the end of a group are trimmed
          // below, so a beam never runs out into silence.
          const restJoinsBeam =
            ns.isRest &&
            ns.beamGroup !== -1 &&
            lastGroupId !== undefined &&
            noteDuration < restPulseLength - 0.001 &&
            restPulseIdAt(currentOffset) === restPulseIdAt(lastGroupStartTime) &&
            !restCrossesPulse;

          if (restJoinsBeam) {
            groupToAssign = lastGroupId;
          } else {
            // Non-beamable note (Quarter, Half, etc.), long rest, or Manual Break (-1)
            lastGroupId = undefined;
            lastGroupHasSixteenths = false;
            groupToAssign = undefined;
          }
        }

        tempNoteSets.push(ns.withBeamGroup(groupToAssign));
        if (!isGrace) {
          lastPrincipal = ns;
          graceGroupId = undefined;
        }
        prevWasGrace = isGrace;
        currentOffset += noteDuration;
      }

      // A beam has to begin and end on a note (or a rest carrying an explicit stemlet).
      // Drop ordinary rests that ended up at either edge of a group — a beam hanging over
      // silence without a stemlet reads as a mistake.
      const lastNoteOfGroup = new Map<number, number>();
      const firstNoteOfGroup = new Map<number, number>();

      tempNoteSets.forEach((ns, i) => {
        if (ns.beamGroup === undefined || (ns.isRest && !ns.stemlet)) return;
        if (!firstNoteOfGroup.has(ns.beamGroup)) firstNoteOfGroup.set(ns.beamGroup, i);
        lastNoteOfGroup.set(ns.beamGroup, i);
      });

      tempNoteSets = tempNoteSets.map((ns, i) => {
        if (ns.beamGroup === undefined || (ns.isRest && ns.stemlet) || !ns.isRest) return ns;
        const first = firstNoteOfGroup.get(ns.beamGroup);
        const last = lastNoteOfGroup.get(ns.beamGroup);
        if (first === undefined || last === undefined) return ns.withBeamGroup(undefined);
        return i > first && i < last ? ns : ns.withBeamGroup(undefined);
      });

      // Cleanup: groups of fewer than two beamed members (or zero sounding notes) are not beamed.
      const groupCounts = new Map<number, number>();
      const groupSoundingCounts = new Map<number, number>();

      for (const ns of tempNoteSets) {
        if (ns.beamGroup !== undefined && (!ns.isRest || ns.stemlet)) {
          groupCounts.set(ns.beamGroup, (groupCounts.get(ns.beamGroup) || 0) + 1);
          if (!ns.isRest) {
            groupSoundingCounts.set(ns.beamGroup, (groupSoundingCounts.get(ns.beamGroup) || 0) + 1);
          }
        }
      }

      return tempNoteSets.map((ns) => {
        if (
          ns.beamGroup !== undefined &&
          ((groupCounts.get(ns.beamGroup) || 0) < 2 ||
            (groupSoundingCounts.get(ns.beamGroup) || 0) < 1)
        ) {
          return ns.withBeamGroup(undefined);
        }
        return ns;
      });
    });

    let result = this.withVoices(newVoices);

    if (this.ossiaVoices && this.ossiaVoices.length > 0) {
      const beamedOssia = new Measure(this.ossiaVoices, this.keySignature, this.clef).autoBeam(ts);
      result = result.withOssia(beamedOssia.voices);
    }
    if (this.divisiVoices && this.divisiVoices.length > 0) {
      const beamedDivisi = new Measure(this.divisiVoices, this.keySignature, this.clef).autoBeam(
        ts,
      );
      result = result.withDivisi(beamedDivisi.voices);
    }
    return result;
  }

  /**
   * This measure with some fields replaced.
   *
   * The constructor is positional with twelve parameters and every `withX` re-listed all of
   * them — a shape that loses fields the moment one is added, and that has already done so
   * elsewhere in the model. One place to add a field, and no way to forget one.
   */
  withUnmetered(unmetered?: boolean): Measure {
    return this.copyWith({ unmetered });
  }

  withOssia(ossiaVoices?: NoteSet[][]): Measure {
    return this.copyWith({ ossiaVoices });
  }

  withDivisi(divisiVoices?: NoteSet[][]): Measure {
    return this.copyWith({ divisiVoices });
  }

  withPolymeterBarlines(polymeterBarlines?: number[]): Measure {
    return this.copyWith({
      polymeterBarlines:
        polymeterBarlines && polymeterBarlines.length > 0 ? polymeterBarlines : undefined,
    });
  }

  withHarpPedals(harpPedals?: number[]): Measure {
    return this.copyWith({
      harpPedals:
        harpPedals && harpPedals.length === 7
          ? harpPedals.map((p) => (p < 0 ? -1 : p > 0 ? 1 : 0))
          : undefined,
    });
  }

  withColumnSpacingOverride(onsetKey: string, deltaStaffSpaces?: number): Measure {
    const next: Record<string, number> = { ...(this.columnSpacingOverrides ?? {}) };

    if (deltaStaffSpaces === undefined || Math.abs(deltaStaffSpaces) < 1e-4) {
      delete next[onsetKey];
    } else {
      next[onsetKey] = Math.round(deltaStaffSpaces * 100) / 100;
    }
    return this.copyWith({
      columnSpacingOverrides: Object.keys(next).length > 0 ? next : undefined,
    });
  }

  withColumnSpacingOverrides(overrides?: Record<string, number>): Measure {
    return this.copyWith({
      columnSpacingOverrides:
        overrides && Object.keys(overrides).length > 0 ? overrides : undefined,
    });
  }

  withMarkingOffset(key: string, offset?: { dx: number; dy: number }): Measure {
    const next: Record<string, { dx: number; dy: number }> = { ...(this.markingOffsets ?? {}) };

    if (!offset || (Math.abs(offset.dx) < 1e-4 && Math.abs(offset.dy) < 1e-4)) {
      delete next[key];
    } else {
      next[key] = { dx: Math.round(offset.dx * 100) / 100, dy: Math.round(offset.dy * 100) / 100 };
    }
    return this.copyWith({
      markingOffsets: Object.keys(next).length > 0 ? next : undefined,
    });
  }

  /**
   * Returns the beat offsets (in quarter notes from the start of the bar) where staff-local
   * polymeter barlines fall inside this measure (*Behind Bars* pp. 180–181).
   *
   * When `polymeterBarlines` is explicitly populated on the measure, those offsets are used;
   * otherwise, when `staffTimeSignature` has a shorter bar length than `systemBarQuarters`,
   * local barlines are placed at each multiple of the staff's local bar duration inside the
   * system measure.
   */
  getInternalBarlineOffsets(
    systemBarQuarters: number,
    staffTimeSignature?: TimeSignature,
  ): number[] {
    if (this.polymeterBarlines && this.polymeterBarlines.length > 0) {
      return this.polymeterBarlines.filter((b) => b > 1e-4 && b < systemBarQuarters - 1e-4);
    }

    const localTS = staffTimeSignature ?? this.timeSignature;
    if (!localTS) return [];
    const localQuarters = (localTS.beats * 4) / localTS.beatType;
    if (!(localQuarters > 0) || localQuarters >= systemBarQuarters - 1e-4) return [];
    const offsets: number[] = [];

    for (let pos = localQuarters; pos < systemBarQuarters - 1e-4; pos += localQuarters) {
      offsets.push(pos);
    }
    return offsets;
  }

  withPickup(isPickup?: boolean): Measure {
    return this.copyWith({ isPickup: isPickup || undefined });
  }

  private copyWith(overrides: Partial<MeasureFields>): Measure {
    return new Measure(
      overrides.voices ?? this.voices,
      'keySignature' in overrides ? overrides.keySignature : this.keySignature,
      'clef' in overrides ? overrides.clef : this.clef,
      'staffText' in overrides ? overrides.staffText : this.staffText,
      'multiMeasureRestCount' in overrides
        ? overrides.multiMeasureRestCount
        : this.multiMeasureRestCount,
      overrides.barlineStyle ?? this.barlineStyle,
      this.uuid,
      'staffDistance' in overrides ? overrides.staffDistance : this.staffDistance,
      'isPickup' in overrides ? overrides.isPickup : this.isPickup,
      'measureRepeatCount' in overrides ? overrides.measureRepeatCount : this.measureRepeatCount,
      'slashNotation' in overrides ? overrides.slashNotation : this.slashNotation,
      'timeSignature' in overrides ? overrides.timeSignature : this.timeSignature,
      'unmetered' in overrides ? overrides.unmetered : this.unmetered,
      'ossiaVoices' in overrides ? overrides.ossiaVoices : this.ossiaVoices,
      'divisiVoices' in overrides ? overrides.divisiVoices : this.divisiVoices,
      'polymeterBarlines' in overrides ? overrides.polymeterBarlines : this.polymeterBarlines,
      'harpPedals' in overrides ? overrides.harpPedals : this.harpPedals,
      'columnSpacingOverrides' in overrides
        ? overrides.columnSpacingOverrides
        : this.columnSpacingOverrides,
      'markingOffsets' in overrides ? overrides.markingOffsets : this.markingOffsets,
    );
  }

  /**
   * This staff's own meter for this bar, or `undefined` to follow the score's.
   *
   * See the constructor: this is how one part is written in 6/8 while another is in 3/4.
   */
  withTimeSignature(timeSignature?: TimeSignature): Measure {
    return this.copyWith({ timeSignature });
  }

  withKeySignature(keySignature?: KeySignature): Measure {
    return this.copyWith({ keySignature });
  }

  private _clefChanges?: { onset: number; clef: Clef }[];

  /**
   * The clef changes written between this bar's notes, in time order, each at the onset of the
   * note it is printed before (quarter notes from the barline).
   *
   * A clef at the barline is `clef`; these are the ones after it — `Note.clefBefore`. A change
   * belongs to the staff, not the voice it was written in, so every voice's notes from that
   * onset on are read in it.
   */
  get clefChanges(): { onset: number; clef: Clef }[] {
    if (this._clefChanges !== undefined) return this._clefChanges;

    const changes: { onset: number; clef: Clef }[] = [];

    for (const voice of this.voices) {
      let onset = 0;

      for (const noteSet of voice) {
        const clef = noteSet.notes[0]?.clefBefore;
        if (clef) changes.push({ onset, clef });
        onset += noteSet.getDurationValue();
      }
    }

    if (changes.length > 1) changes.sort((a, b) => a.onset - b.onset);
    this._clefChanges = changes;
    return changes;
  }

  /** The clef in force at an onset: the latest change at or before it, else the bar's own. */
  clefAt(onset: number, fallback?: Clef): Clef | undefined {
    const changes = this.clefChanges;
    let clef = this.clef ?? fallback;
    if (changes.length === 0) return clef;

    for (let i = 0; i < changes.length; i++) {
      if (changes[i].onset <= onset + 1e-6) clef = changes[i].clef;
    }
    return clef;
  }

  /** The clef this bar ends in — the one the next bar starts in unless it states its own. */
  get closingClef(): Clef | undefined {
    const changes = this.clefChanges;
    return changes.length > 0 ? changes[changes.length - 1].clef : this.clef;
  }

  withClef(clef?: Clef): Measure {
    return this.copyWith({ clef });
  }

  withVoices(voices: NoteSet[][]): Measure {
    return this.copyWith({ voices });
  }

  withVoiceNotes(notes: Note[], voiceIndex: number = 0): Measure {
    const newVoices = [...this.voices];
    while (newVoices.length <= voiceIndex) newVoices.push([]);
    newVoices[voiceIndex] = notes.map((n) => new NoteSet([n]));
    return this.withVoices(newVoices);
  }

  withStaffText(text?: string): Measure {
    return this.copyWith({ staffText: text });
  }

  withBarlineStyle(style: BarlineStyle): Measure {
    return this.copyWith({ barlineStyle: style });
  }

  withStaffDistance(staffDistance?: number): Measure {
    return this.copyWith({ staffDistance });
  }

  withSlashNotation(slashNotation?: boolean): Measure {
    return this.copyWith({ slashNotation: slashNotation || undefined });
  }

  withMeasureRepeatCount(measureRepeatCount?: number): Measure {
    return this.copyWith({ measureRepeatCount });
  }

  withMultiMeasureRestCount(multiMeasureRestCount?: number): Measure {
    return this.copyWith({ multiMeasureRestCount });
  }

  ensureIsValid(voiceIndex: number = 0, timeSignature?: TimeSignature): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).ensureIsValid(
        voiceIndex - DIVISI_VOICE_OFFSET,
        timeSignature,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).ensureIsValid(
        voiceIndex - OSSIA_VOICE_OFFSET,
        timeSignature,
      );
      return this.withOssia(aux.voices);
    }

    const voice = this.voices[voiceIndex];
    if (!voice) return this;

    // Ensure the voice duration matches the time signature
    const ts = timeSignature || undefined;
    const expectedDur = ts ? (ts.beats * 4) / ts.beatType : 4.0;

    let currentDur = 0;
    const validVoice: NoteSet[] = [];

    for (const ns of voice) {
      const d = ns.getDurationValue();

      if (currentDur + d <= expectedDur + 0.001) {
        validVoice.push(ns);
        currentDur += d;
      } else if (currentDur < expectedDur - 0.001) {
        const remaining = expectedDur - currentDur;
        decomposeDuration(remaining).forEach((part) => {
          validVoice.push(ns.withDuration(part.duration, part.dotCount));
        });
        currentDur = expectedDur;
        break;
      } else {
        break;
      }
    }

    if (currentDur < expectedDur - 0.001) {
      const gap = expectedDur - currentDur;
      validVoice.push(...this.decomposeToRests(gap, currentDur, ts));
    }

    const newVoices = [...this.voices];
    newVoices[voiceIndex] = validVoice;
    return this.withVoices(newVoices).simplifyRests(voiceIndex, ts);
  }

  fillVoiceWithRests(
    voiceIndex: number,
    targetDuration: number,
    timeSignature?: TimeSignature,
  ): Measure {
    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).fillVoiceWithRests(
        voiceIndex - DIVISI_VOICE_OFFSET,
        targetDuration,
        timeSignature,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).fillVoiceWithRests(
        voiceIndex - OSSIA_VOICE_OFFSET,
        targetDuration,
        timeSignature,
      );
      return this.withOssia(aux.voices);
    }

    const newVoices = [...this.voices];

    while (newVoices.length <= voiceIndex) {
      newVoices.push([]);
    }

    const currentVoice = newVoices[voiceIndex];
    const currentDuration = currentVoice.reduce((sum, ns) => sum + ns.getDurationValue(), 0);

    if (currentDuration < targetDuration - 0.001) {
      const gap = targetDuration - currentDuration;
      const rests = this.decomposeToRests(gap, currentDuration, timeSignature);
      newVoices[voiceIndex] = [...currentVoice, ...rests];
    }
    return this.withVoices(newVoices);
  }

  simplifyRests(voiceIndex: number = 0, timeSignature?: TimeSignature): Measure {
    // Re-spelling rests means writing the bar out to the length a meter says it should be,
    // and an unmetered bar has no such length — it would be padded to one it never had.
    if (this.unmetered) return this;

    if (voiceIndex >= DIVISI_VOICE_OFFSET) {
      if (!this.divisiVoices) return this;
      const aux = new Measure(this.divisiVoices, this.keySignature, this.clef).simplifyRests(
        voiceIndex - DIVISI_VOICE_OFFSET,
        timeSignature,
      );
      return this.withDivisi(aux.voices);
    }
    if (voiceIndex >= OSSIA_VOICE_OFFSET) {
      if (!this.ossiaVoices) return this;
      const aux = new Measure(this.ossiaVoices, this.keySignature, this.clef).simplifyRests(
        voiceIndex - OSSIA_VOICE_OFFSET,
        timeSignature,
      );
      return this.withOssia(aux.voices);
    }

    const voice = this.voices[voiceIndex];
    if (!voice || voice.length === 0) return this;

    const totalDur = this.getTotalDuration(voiceIndex);
    const ts = timeSignature || undefined;
    const expectedDur = ts ? (ts.beats * 4) / ts.beatType : 4.0;

    // Special Case: If the whole measure is rests, just return a single whole rest
    // In standard musical engraving (Behind Bars p. 160), a whole rest (semibreve rest)
    // represents a full measure of silence for ANY time signature.
    // A rest carrying a tuplet is part of a group and is not the measure's to re-spell: its
    // length only means anything multiplied by the group's ratio, and its onset sits at a
    // fraction of a beat that the measure's binary rest grid cannot express. Merging one into
    // a run and asking `decomposeToRests` to write it out again drops the tuplet and then
    // fails to place anything at that offset, falling back to its smallest rest over and over
    // — a halved triplet quaver produced ten demisemihemidemisemiquaver rests.
    const isFreeRest = (ns: NoteSet) => ns.isRest && !ns.tuplet;
    const allRests = voice.every((ns) => isFreeRest(ns));

    if (allRests) {
      if (totalDur <= expectedDur + 0.05) {
        let newVoice: NoteSet[];

        if (Math.abs(expectedDur - 16.0) < 0.001) {
          newVoice = [new NoteSet([new Note(Duration.Longa, undefined, true)])];
        } else if (Math.abs(expectedDur - 8.0) < 0.001) {
          newVoice = [new NoteSet([new Note(Duration.Breve, undefined, true)])];
        } else if (Math.abs(expectedDur - 4.0) < 0.001) {
          newVoice = [new NoteSet([new Note(Duration.Whole, undefined, true)])];
        } else {
          newVoice = this.decomposeToRests(expectedDur, 0, ts);
        }

        const newVoices = [...this.voices];
        newVoices[voiceIndex] = newVoice;
        return this.withVoices(newVoices);
      }
    }

    const newVoice: NoteSet[] = [];
    let currentRestSum = 0;
    let currentOffset = 0;

    for (const ns of voice) {
      if (isFreeRest(ns)) {
        currentRestSum += ns.getDurationValue();
      } else {
        if (currentRestSum > 0.001) {
          newVoice.push(
            ...this.decomposeToRests(currentRestSum, currentOffset - currentRestSum, ts),
          );
          currentRestSum = 0;
        }
        newVoice.push(ns);
      }
      currentOffset += ns.getDurationValue();
    }

    if (currentRestSum > 0.001) {
      newVoice.push(...this.decomposeToRests(currentRestSum, currentOffset - currentRestSum, ts));
    }

    const newVoices = [...this.voices];
    newVoices[voiceIndex] = newVoice;
    return this.withVoices(newVoices);
  }

  /**
   * The rests that fill a gap left in a voice, spelled where the gap actually is.
   *
   * Inside a tuplet the measure's own rest grid is the wrong ruler. `decomposeToRests` places
   * rests against the beat, in binary divisions of it, and a gap that opens inside a triplet
   * starts a third of a beat in — a position no binary division lands on, not even the
   * smallest, so every attempt falls through to the shortest rest available and emits another
   * one. A gap inside a group is spelled in the group's own written values instead, which fit
   * by construction, and the rests carry the tuplet so they stay part of it.
   */
  restsForGap(
    gap: number,
    onset: number,
    timeSignature?: TimeSignature,
    tuplet?: Tuplet,
  ): NoteSet[] {
    if (tuplet && tuplet.actual > 0 && tuplet.normal > 0) {
      // The gap sounds `gap`; written inside this group that is `gap * actual / normal`.
      const written = gap * (tuplet.actual / tuplet.normal);
      return decomposeDuration(written).map((d) =>
        new NoteSet([new Note(d.duration, undefined, true, d.dotCount)]).withTuplet({
          ...tuplet,
          type: 'middle',
        }),
      );
    }
    return this.decomposeToRests(gap, onset, timeSignature);
  }

  decomposeToRests(value: number, onset: number, timeSignature?: TimeSignature): NoteSet[] {
    const ts = timeSignature || { beats: 4, beatType: 4 };
    const isCompound = ts.beats >= 6 && ts.beats % 3 === 0;

    const isGridAligned = (pos: number, step: number): boolean => {
      const rem = Math.abs(pos % step);
      return rem < 0.001 || Math.abs(rem - step) < 0.001;
    };

    interface RestOption {
      val: number;
      dur: Duration;
      dotCount: number;
      alignCheck: (pos: number) => boolean;
    }

    const getRestDur = (val: number): { dur: Duration; dotCount: number } => {
      const dec = decomposeDuration(val);

      if (dec.length > 0) {
        return { dur: dec[0].duration, dotCount: dec[0].dotCount };
      }
      return { dur: Duration.Quarter, dotCount: 0 };
    };

    let options: RestOption[] = [];

    if (isCompound) {
      // Compound meters (6/8, 9/8, 12/8, 12/4, 6/4, etc.)
      const beatUnit = 3 * (4 / ts.beatType);
      const rawValues = [
        beatUnit * 2,
        beatUnit,
        (beatUnit / 3) * 2,
        beatUnit / 3,
        beatUnit / 3 / 2,
        beatUnit / 3 / 4,
        beatUnit / 3 / 8,
        beatUnit / 3 / 16,
        beatUnit / 3 / 32,
      ];

      options = rawValues.map((val) => {
        const { dur, dotCount } = getRestDur(val);
        const step =
          val === beatUnit * 2 ? beatUnit * 2 : val === beatUnit ? beatUnit : beatUnit / 3;
        return {
          val,
          dur,
          dotCount,
          alignCheck: (pos) => isGridAligned(pos, step),
        };
      });
    } else {
      // Simple meters (4/4, 3/4, 2/4, 5/4, 2/2, etc.)
      const beatUnit = 4 / ts.beatType;
      const measureDuration = (ts.beats * 4) / ts.beatType;

      const rawOptions: { val: number; alignStep: number; isOnly3Beats?: boolean }[] = [
        { val: measureDuration, alignStep: measureDuration },
        { val: beatUnit * 3, alignStep: beatUnit * 3, isOnly3Beats: true },
        { val: beatUnit * 2, alignStep: beatUnit * 2 },
        { val: beatUnit, alignStep: beatUnit },
        { val: beatUnit / 2, alignStep: beatUnit / 2 },
        { val: beatUnit / 4, alignStep: beatUnit / 4 },
        { val: beatUnit / 8, alignStep: beatUnit / 8 },
        { val: beatUnit / 16, alignStep: beatUnit / 16 },
        { val: beatUnit / 32, alignStep: beatUnit / 32 },
        { val: beatUnit / 64, alignStep: beatUnit / 64 },
      ];

      options = rawOptions
        .filter((opt) => !opt.isOnly3Beats || ts.beats === 3)
        .map((opt) => {
          const { dur, dotCount } = getRestDur(opt.val);
          return {
            val: opt.val,
            dur,
            dotCount,
            alignCheck: (pos) => isGridAligned(pos, opt.alignStep),
          };
        });
    }

    // A length no single rest can be written as (a whole bar of 13/8) would be drawn as the
    // nearest shorter rest while counting for the full length.
    options = options.filter((opt) => decomposeDuration(opt.val).length === 1);

    const result: NoteSet[] = [];
    let remaining = value;
    let currentPos = onset;

    const mainBeatDur = isCompound ? 3 * (4 / ts.beatType) : 4 / ts.beatType;

    while (remaining > 0.0001) {
      // Calculate max allowed rest duration to prevent crossing beat boundaries
      let maxAllowedVal = remaining;

      const remInBeat = currentPos % mainBeatDur;

      if (remInBeat > 0.001 && Math.abs(remInBeat - mainBeatDur) > 0.001) {
        maxAllowedVal = Math.min(remaining, mainBeatDur - remInBeat);
      }

      const match = options.find((opt) => {
        if (opt.val > maxAllowedVal + 0.0001) return false;
        return opt.alignCheck(currentPos);
      });

      if (match) {
        result.push(new NoteSet([new Note(match.dur, undefined, true, match.dotCount)]));
        remaining -= match.val;
        currentPos += match.val;
      } else {
        const smallest = options[options.length - 1];

        if (remaining < smallest.val - 0.0001) {
          break;
        }
        result.push(new NoteSet([new Note(smallest.dur, undefined, true, smallest.dotCount)]));
        remaining -= smallest.val;
        currentPos += smallest.val;
      }
    }

    return result;
  }

  toJSON(): MeasureJSON {
    return {
      uuid: this.uuid,
      voices: this.voices.map((v) => v.map((ns) => ns.toJSON())),
      timeSignature: undefined,
      keySignature: this.keySignature,
      systemBreak: undefined,
      pageBreak: undefined,
      repeats: [],
      volta: undefined,
      isPickup: this.isPickup || undefined,
      clef: this.clef,
      tempo: undefined,
      rehearsalMark: undefined,
      systemText: undefined,
      staffText: this.staffText,
      multiMeasureRestCount: this.multiMeasureRestCount,
      measureRepeatCount: this.measureRepeatCount,
      slashNotation: this.slashNotation,
      staffTimeSignature: this.timeSignature,
      unmetered: this.unmetered,
      ossiaVoices: this.ossiaVoices
        ? this.ossiaVoices.map((v) => v.map((ns) => ns.toJSON()))
        : undefined,
      divisiVoices: this.divisiVoices
        ? this.divisiVoices.map((v) => v.map((ns) => ns.toJSON()))
        : undefined,
      polymeterBarlines:
        this.polymeterBarlines && this.polymeterBarlines.length > 0
          ? this.polymeterBarlines
          : undefined,
      harpPedals: this.harpPedals && this.harpPedals.length === 7 ? this.harpPedals : undefined,
      columnSpacingOverrides:
        this.columnSpacingOverrides && Object.keys(this.columnSpacingOverrides).length > 0
          ? this.columnSpacingOverrides
          : undefined,
      markingOffsets:
        this.markingOffsets && Object.keys(this.markingOffsets).length > 0
          ? this.markingOffsets
          : undefined,
      roadmapDirections: [],
      barlineStyle: this.barlineStyle,
      systemDistance: undefined,
      staffDistance: this.staffDistance,
      topSystemDistance: undefined,
    };
  }
}

/** The constructor's parameters, by name, for {@link Measure.copyWith}. */
interface MeasureFields {
  voices: NoteSet[][];
  keySignature?: KeySignature;
  clef?: Clef;
  staffText?: string;
  multiMeasureRestCount?: number;
  barlineStyle: BarlineStyle;
  staffDistance?: number;
  isPickup?: boolean;
  measureRepeatCount?: number;
  slashNotation?: boolean;
  timeSignature?: TimeSignature;
  unmetered?: boolean;
  ossiaVoices?: NoteSet[][];
  divisiVoices?: NoteSet[][];
  polymeterBarlines?: number[];
  harpPedals?: number[];
  columnSpacingOverrides?: Record<string, number>;
  markingOffsets?: Record<string, { dx: number; dy: number }>;
}

export interface MeasureJSON {
  voices?: NoteSetJSON[][];
  ossiaVoices?: NoteSetJSON[][];
  divisiVoices?: NoteSetJSON[][];
  polymeterBarlines?: number[];
  harpPedals?: number[];
  columnSpacingOverrides?: Record<string, number>;
  markingOffsets?: Record<string, { dx: number; dy: number }>;
  notes?: NoteJSON[];
  keySignature?: KeySignature;
  clef?: string;
  staffText?: string;
  multiMeasureRestCount?: number;
  measureRepeatCount?: number;
  slashNotation?: boolean;
  barlineStyle?: BarlineStyle;
  uuid?: string;
  staffDistance?: number;
  timeSignature?: TimeSignature;
  systemBreak?: boolean;
  pageBreak?: boolean;
  repeats?: Repeat[];
  repeat?: Repeat;
  volta?: Volta;
  barlineFermata?: BarlineFermata;
  /**
   * This staff's own meter for the bar — polymeter. Named apart from `timeSignature`, which on
   * `MeasureJSON` is the score-wide one the legacy format carried here.
   */
  staffTimeSignature?: TimeSignature;
  unmetered?: boolean;
  isPickup?: boolean;
  tempo?: Tempo;
  rehearsalMark?: string;
  systemText?: string;
  systemBlock?: string;
  roadmapDirections?: string[];
  systemDistance?: number;
  topSystemDistance?: number;
  movementNumber?: string;
  movementTitle?: string;
}
