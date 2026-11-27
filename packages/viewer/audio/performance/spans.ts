import { DIVISI_VOICE_OFFSET } from '../../models/Measure';
import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import { Staff } from '../../models/Staff';
import { HairpinType, OttavaPlacement, OttavaType } from '../../models/types';
import { Timeline, computeVoicePlaybackDurations, msIntoMeasure } from './timeline';

export { computeVoicePlaybackDurations };

/** One note set, located in both score coordinates and timeline seconds. */
export interface StaffCursor {
  mIdx: number;
  mSeqIdx: number;
  voiceIndex: number;
  nsIdx: number;
  noteSet: NoteSet;
  msPerQuarter: number;
  onsetQuarters: number;
  /** Raw timeline seconds, before holds are warped in. */
  rawStartSec: number;
  rawDurSec: number;
}

/**
 * Walks every sounding position of a staff once, in playback order.
 *
 * Both engines and every span collector run off this, so swing, repeats and
 * pickup handling are decided in exactly one place. The old engine open-coded
 * this traversal five times and the copies drifted.
 */
export function* walkStaff(staff: Staff, score: Score, timeline: Timeline): Generator<StaffCursor> {
  const {
    playbackSequence,
    msPerQuarterList,
    msPerQuarterEndList,
    measureQuarters,
    measureStartRaw,
  } = timeline;

  for (let mSeqIdx = 0; mSeqIdx < playbackSequence.length; mSeqIdx++) {
    const mIdx = playbackSequence[mSeqIdx];
    const measure = staff.measures[mIdx];
    if (!measure) continue;
    const msPerQuarter = msPerQuarterList[mSeqIdx];
    const msEnd = msPerQuarterEndList[mSeqIdx];
    const lengthQuarters = measureQuarters[mSeqIdx];
    const msAt = (quarters: number) => msIntoMeasure(msPerQuarter, msEnd, lengthQuarters, quarters);
    const beatType = score.getTimeSignatureAt(mIdx).beatType;

    const voiceEntries: { voice: NoteSet[]; voiceIndex: number }[] = measure.voices.map(
      (voice, voiceIndex) => ({ voice, voiceIndex }),
    );

    if (measure.divisiVoices) {
      measure.divisiVoices.forEach((voice, dvIdx) => {
        voiceEntries.push({ voice, voiceIndex: DIVISI_VOICE_OFFSET + dvIdx });
      });
    }

    for (const { voice, voiceIndex } of voiceEntries) {
      let onset = 0;
      const effectiveDurations = computeVoicePlaybackDurations(voice);

      for (let nsIdx = 0; nsIdx < voice.length; nsIdx++) {
        const noteSet = voice[nsIdx];
        const durQuarters = effectiveDurations[nsIdx];
        const swungOn = timeline.swingQuarters(onset, beatType);
        const swungOff = timeline.swingQuarters(onset + durQuarters, beatType);

        yield {
          mIdx,
          mSeqIdx,
          voiceIndex,
          nsIdx,
          noteSet,
          msPerQuarter,
          onsetQuarters: onset,
          rawStartSec: measureStartRaw[mSeqIdx] + msAt(swungOn) / 1000,
          rawDurSec: (msAt(swungOff) - msAt(swungOn)) / 1000,
        };
        onset += durQuarters;
      }
    }
  }
}

export interface Span<T> {
  startRawSec: number;
  endRawSec: number;
  value: T;
}

/**
 * Generic start/stop span collector.
 *
 * Spans are per voice, because two voices on one staff can carry independent
 * hairpins. An unterminated span runs to the end of the staff rather than being
 * dropped, so a crescendo with a missing stop still crescendos.
 */
function collectSpans<T>(
  staff: Staff,
  score: Score,
  timeline: Timeline,
  read: (ns: NoteSet) => { placement: string; value: T } | undefined,
): Span<T>[] {
  const spans: Span<T>[] = [];
  const open = new Map<number, { startRawSec: number; value: T }>();
  let lastEnd = 0;

  for (const c of walkStaff(staff, score, timeline)) {
    lastEnd = Math.max(lastEnd, c.rawStartSec + c.rawDurSec);
    const marking = read(c.noteSet);
    if (!marking) continue;

    if (marking.placement === 'start') {
      open.set(c.voiceIndex, { startRawSec: c.rawStartSec, value: marking.value });
    } else if (marking.placement === 'change') {
      const s = open.get(c.voiceIndex);

      if (s && c.rawStartSec > s.startRawSec + 1e-6) {
        spans.push({
          startRawSec: s.startRawSec,
          endRawSec: c.rawStartSec,
          value: s.value,
        });
      }
      open.set(c.voiceIndex, { startRawSec: c.rawStartSec, value: marking.value });
    } else if (marking.placement === 'stop') {
      const s = open.get(c.voiceIndex);

      if (s) {
        spans.push({
          startRawSec: s.startRawSec,
          endRawSec: c.rawStartSec + c.rawDurSec,
          value: s.value,
        });
        open.delete(c.voiceIndex);
      }
    } else if (marking.placement === 'startStop' || marking.placement === 'single') {
      spans.push({
        startRawSec: c.rawStartSec,
        endRawSec: c.rawStartSec + c.rawDurSec,
        value: marking.value,
      });
    }
  }

  open.forEach((s) =>
    spans.push({ startRawSec: s.startRawSec, endRawSec: lastEnd, value: s.value }),
  );
  return spans;
}

export interface HairpinSpanValue {
  type: HairpinType;
  niente?: boolean;
}

export function getHairpinSpans(
  staff: Staff,
  score: Score,
  timeline: Timeline,
): Span<HairpinSpanValue>[] {
  const spans: Span<HairpinSpanValue>[] = [];
  const open = new Map<number, { startRawSec: number; value: HairpinSpanValue }>();
  let lastEnd = 0;

  for (const c of walkStaff(staff, score, timeline)) {
    lastEnd = Math.max(lastEnd, c.rawStartSec + c.rawDurSec);
    const hp = c.noteSet.hairpin;
    if (!hp) continue;

    if (hp.placement === 'start') {
      const prev = open.get(c.voiceIndex);

      if (prev && c.rawStartSec > prev.startRawSec + 1e-4) {
        spans.push({
          startRawSec: prev.startRawSec,
          endRawSec: c.rawStartSec,
          value: prev.value,
        });
      }
      open.set(c.voiceIndex, {
        startRawSec: c.rawStartSec,
        value: { type: hp.type, niente: hp.niente },
      });
    } else if (hp.placement === 'stop') {
      const s = open.get(c.voiceIndex);

      if (s) {
        spans.push({
          startRawSec: s.startRawSec,
          endRawSec: c.rawStartSec + c.rawDurSec,
          value: {
            type: s.value.type,
            niente: s.value.niente || hp.niente,
          },
        });
        open.delete(c.voiceIndex);
      }
    } else if (hp.placement === 'startStop') {
      const prev = open.get(c.voiceIndex);

      if (prev && c.rawStartSec > prev.startRawSec + 1e-4) {
        spans.push({
          startRawSec: prev.startRawSec,
          endRawSec: c.rawStartSec,
          value: prev.value,
        });
        open.delete(c.voiceIndex);
      }
      spans.push({
        startRawSec: c.rawStartSec,
        endRawSec: c.rawStartSec + c.rawDurSec,
        value: { type: hp.type, niente: hp.niente },
      });
    }
  }

  open.forEach((s) =>
    spans.push({ startRawSec: s.startRawSec, endRawSec: lastEnd, value: s.value }),
  );
  return spans;
}

export function getOttavaSpans(staff: Staff, score: Score, timeline: Timeline): Span<number>[] {
  const shift: Record<OttavaType, number> = {
    [OttavaType.OttavaAlta]: 12,
    [OttavaType.OttavaBassa]: -12,
    [OttavaType.QuindicesimaAlta]: 24,
    [OttavaType.QuindicesimaBassa]: -24,
    [OttavaType.VigesimaSecondaAlta]: 36,
    [OttavaType.VigesimaSecondaBassa]: -36,
  };

  return collectSpans(staff, score, timeline, (ns) => {
    const ottava = ns.notes[0]?.ottava || ns.ottava;
    if (!ottava) return undefined;
    const placement =
      ottava.placement === OttavaPlacement.Start
        ? 'start'
        : ottava.placement === OttavaPlacement.StartStop
          ? 'startStop'
          : 'stop';
    return { placement, value: shift[ottava.type] ?? 0 };
  });
}

/**
 * Sustain-pedal spans. Notes struck inside one keep ringing until the pedal
 * lifts, which is the single biggest difference between a piano that sounds
 * played and one that sounds typed in.
 */
export function getSustainPedalSpans(staff: Staff, score: Score, timeline: Timeline): Span<true>[] {
  return collectSpans(staff, score, timeline, (ns) => {
    const pedal = ns.notes[0]?.pedal || ns.pedal;
    if (!pedal || pedal.type !== 'sustain') return undefined;
    if (pedal.placement === 'continue') return undefined;
    return { placement: pedal.placement, value: true as const };
  });
}

/**
 * Una-corda (soft pedal) spans. Shifts the piano action so hammers strike fewer
 * strings on the softer part of the felt, darkening timbre and softening attacks.
 */
export function getUnaCordaPedalSpans(
  staff: Staff,
  score: Score,
  timeline: Timeline,
): Span<true>[] {
  return collectSpans(staff, score, timeline, (ns) => {
    const pedal = ns.notes[0]?.pedal || ns.pedal;
    if (!pedal || pedal.type !== 'una-corda') return undefined;
    if (pedal.placement === 'continue') return undefined;
    return { placement: pedal.placement, value: true as const };
  });
}

/**
 * Sostenuto-pedal spans. Catches only the dampers that are already raised at
 * the moment the middle pedal is depressed, holding those notes until release
 * while leaving subsequent notes un-pedaled.
 */
export function getSostenutoPedalSpans(
  staff: Staff,
  score: Score,
  timeline: Timeline,
): Span<true>[] {
  return collectSpans(staff, score, timeline, (ns) => {
    const pedal = ns.notes[0]?.pedal || ns.pedal;
    if (!pedal || pedal.type !== 'sostenuto') return undefined;
    if (pedal.placement === 'continue') return undefined;
    return { placement: pedal.placement, value: true as const };
  });
}

export function spanAt<T>(spans: Span<T>[], rawSec: number): Span<T> | undefined {
  return spans.find((s) => rawSec >= s.startRawSec - 1e-6 && rawSec < s.endRawSec - 1e-6);
}

export { HairpinType };
