import { InstrumentFamily, PRESET_INSTRUMENTS } from '../../models/Instrument';
import { Note } from '../../models/Note';
import { Score } from '../../models/Score';
import { Arpeggio, Articulation, Bowing, Dynamic, HairpinType, TieSpan } from '../../models/types';
import { UNMEASURED_STROKE_SEC, effectiveMidiNumber, expandNote } from './expressive';
import { getInstrumentProfile } from './instrumentProfiles';
import { FLAM_LEAD_SEC, FLAM_VELOCITY } from './percussion';
import {
  HairpinSpanValue,
  Span,
  StaffCursor,
  getHairpinSpans,
  getOttavaSpans,
  getSostenutoPedalSpans,
  getSustainPedalSpans,
  getUnaCordaPedalSpans,
  spanAt,
  walkStaff,
} from './spans';
import { buildTimeline, msIntoMeasure } from './timeline';
import { ownBeams, tremoloStrokeCount } from './tremolo';
import { Excitation, Performance, PerformanceNote } from './types';

/**
 * Written dynamics as a fraction of full loudness.
 *
 * These are deliberately not linear: loudness is perceived roughly
 * logarithmically, so evenly-spaced marks need unevenly-spaced amplitudes or
 * the quiet end of the range all sounds the same.
 */
const DYNAMIC_VELOCITY: Partial<Record<Dynamic, number>> = {
  [Dynamic.PPPPPP]: 0.04,
  [Dynamic.PPPPP]: 0.06,
  [Dynamic.PPPP]: 0.09,
  [Dynamic.PPP]: 0.14,
  [Dynamic.PP]: 0.24,
  [Dynamic.P]: 0.38,
  [Dynamic.MP]: 0.5,
  [Dynamic.MF]: 0.64,
  [Dynamic.F]: 0.8,
  [Dynamic.FF]: 0.96,
  [Dynamic.FFF]: 1.1,
  [Dynamic.FFFF]: 1.18,
  [Dynamic.FFFFF]: 1.24,
  [Dynamic.FFFFFF]: 1.28,
  [Dynamic.N]: 0.02,
};

const DEFAULT_VELOCITY = 0.64;
/**
 * How far before the start of playback a note may lean and still be heard, rather
 * than being treated as part of the music that was skipped.
 */
const GRACE_LEAD_TOLERANCE_SEC = 0.5;
/** Quarters occupied by a slashed grace note, which is crushed before the beat. */
const ACCIACCATURA_QUARTERS = 0.05;

function tieStartNumbers(note: Note): number[] {
  const spans: TieSpan[] = note.tieSpans || [];

  if (spans.length > 0) {
    const nums = spans
      .filter((s) => s.placement === 'start' || s.placement === 'continue')
      .map((s) => s.number || 1);
    return nums.length > 0 ? Array.from(new Set(nums)) : [];
  }
  return note.tie ? [1] : [];
}

function tieStopsHere(note: Note, tieNumbers: number[]): boolean {
  const spans: TieSpan[] = note.tieSpans || [];
  // Legacy scores and editor `withTie(true)` chains carry no explicit 'stop' span;
  // a matching pitch is enough.
  if (spans.length === 0) return true;
  if (note.tie && spans.every((s) => s.placement === 'start')) return true;
  return spans.some(
    (s) =>
      (s.placement === 'stop' || s.placement === 'continue') && tieNumbers.includes(s.number || 1),
  );
}

/**
 * How much of its written length a note actually sounds for.
 *
 * A fermata no longer stretches the note here — the timeline holds the whole
 * ensemble instead, so the note grows because the beat does and everything
 * after it moves, which is what a fermata means.
 */
function durationMultiplier(articulations: Articulation[], slurred: boolean): number {
  if (articulations.includes(Articulation.Staccatissimo)) return 0.25;
  // Off the string: the bow bounces away, a little shorter than a staccato.
  if (articulations.includes(Articulation.Spiccato)) return 0.45;
  if (articulations.includes(Articulation.SnapPizzicato)) return 0.5;
  if (articulations.includes(Articulation.Portato)) return 0.75;
  if (articulations.includes(Articulation.Staccato)) {
    return articulations.includes(Articulation.Tenuto) ? 0.75 : 0.5;
  }
  if (
    articulations.includes(Articulation.Tenuto) ||
    articulations.includes(Articulation.Legato) ||
    slurred
  ) {
    return 1.0;
  }
  return 0.92;
}

interface ResolvedHairpin {
  startRawSec: number;
  endRawSec: number;
  type: HairpinType;
  niente?: boolean;
  startVelocity: number;
  targetVelocity: number;
}

function resolveHairpins(
  hairpins: Span<HairpinSpanValue>[],
  staffCursors: StaffCursor[],
  defaultVelocity: number,
): ResolvedHairpin[] {
  const resolved: ResolvedHairpin[] = [];

  for (const hp of hairpins) {
    const prevResolved = resolved[resolved.length - 1];
    let startVelocity =
      prevResolved && prevResolved.endRawSec <= hp.startRawSec + 1e-4
        ? prevResolved.targetVelocity
        : defaultVelocity;

    for (let i = staffCursors.length - 1; i >= 0; i--) {
      const c = staffCursors[i];

      if (c.rawStartSec <= hp.startRawSec + 1e-4) {
        if (prevResolved && c.rawStartSec < prevResolved.endRawSec - 1e-4) {
          break;
        }

        const dyn = c.noteSet.dynamic;

        if (dyn && DYNAMIC_VELOCITY[dyn] !== undefined) {
          startVelocity = DYNAMIC_VELOCITY[dyn]!;
          break;
        }
      }
    }

    if (hp.value.niente && hp.value.type === HairpinType.Crescendo) {
      startVelocity = 0.02;
    }

    let targetVelocity: number | undefined;

    for (let i = 0; i < staffCursors.length; i++) {
      const c = staffCursors[i];
      if (c.rawStartSec <= hp.startRawSec + 1e-4) continue;

      if (
        Math.abs(c.rawStartSec + c.rawDurSec - hp.endRawSec) < 1e-4 ||
        Math.abs(c.rawStartSec - hp.endRawSec) < 1e-4 ||
        (c.rawStartSec >= hp.startRawSec &&
          c.rawStartSec < hp.endRawSec &&
          c.rawStartSec + c.rawDurSec >= hp.endRawSec - 1e-4)
      ) {
        const dyn = c.noteSet.dynamic;

        if (dyn && DYNAMIC_VELOCITY[dyn] !== undefined) {
          targetVelocity = DYNAMIC_VELOCITY[dyn]!;
          break;
        }
      }
    }

    if (hp.value.niente && hp.value.type === HairpinType.Decrescendo) {
      targetVelocity = 0.02;
    } else if (targetVelocity === undefined) {
      if (hp.value.type === HairpinType.Crescendo) {
        targetVelocity = Math.min(1.15, Math.max(startVelocity + 0.22, startVelocity * 1.55));
      } else {
        targetVelocity = Math.max(0.12, Math.min(startVelocity - 0.2, startVelocity * 0.55));
      }
    }

    resolved.push({
      startRawSec: hp.startRawSec,
      endRawSec: hp.endRawSec,
      type: hp.value.type,
      niente: hp.value.niente,
      startVelocity,
      targetVelocity,
    });
  }

  return resolved;
}

function accentFactor(articulations: Articulation[]): number {
  let factor = 1.0;
  if (articulations.includes(Articulation.Marcato)) factor *= 1.45;
  else if (articulations.includes(Articulation.Accent)) factor *= 1.25;
  // A snap pizzicato is never quiet: the crack is the point of it.
  if (articulations.includes(Articulation.SnapPizzicato)) factor *= 1.3;
  if (articulations.includes(Articulation.Stress)) factor *= 1.15;
  if (articulations.includes(Articulation.Unstress)) factor *= 0.85;
  return factor;
}

interface TechniqueState {
  pizz: boolean;
  conSord: boolean;
  bowContact: 'ord' | 'pont' | 'tasto';
}

function applyTechniqueText(state: TechniqueState, text?: string): void {
  if (!text) return;
  if (/\bpizz(?:\.|icato)?\b/i.test(text)) state.pizz = true;
  if (/\barco\b/i.test(text)) state.pizz = false;
  if (/\b(?:con\s*sord(?:\.|ino|ini)?|muted|sordino)\b/i.test(text)) state.conSord = true;
  if (/\b(?:senza\s*sord(?:\.|ino|ini)?|open|aperto)\b/i.test(text)) state.conSord = false;
  if (/\b(?:sul\s*pont(?:\.|icello)?|ponticello)\b/i.test(text)) state.bowContact = 'pont';
  if (/\b(?:sul\s*tasto|flautando)\b/i.test(text)) state.bowContact = 'tasto';
  if (/\b(?:ord(?:\.|inario)?|normale)\b/i.test(text)) state.bowContact = 'ord';
}

interface TremoloPair {
  startRawSec: number;
  durRawSec: number;
  /** Strokes across the whole pair, always even so it ends on the second note. */
  count: number;
  phase: 0 | 1;
}

/**
 * Finds every two-note (fingered) tremolo in a voice.
 *
 * The pair sounds as one gesture across both notes' time, alternating between
 * them; the strokes are counted from the pair's real span, which is right both
 * for an imported pair (each note written at the full value but scaled 2:1) and
 * for two notes the editor joined without changing their values.
 */
function findTremoloPairs(cursors: StaffCursor[]): Map<number, TremoloPair> {
  const pairs = new Map<number, TremoloPair>();

  for (let i = 0; i < cursors.length - 1; i++) {
    const first = cursors[i].noteSet;
    const second = cursors[i + 1].noteSet;
    const span = first.tremoloSpan;
    if (span?.placement !== 'start' || second.tremoloSpan?.placement !== 'stop') continue;
    if (first.isRest || second.isRest) continue;

    const startRawSec = cursors[i].rawStartSec;
    const durRawSec = cursors[i + 1].rawStartSec + cursors[i + 1].rawDurSec - startRawSec;
    const quarters = first.getDurationValue() + second.getDurationValue();
    let count = tremoloStrokeCount(
      quarters,
      span.beams + ownBeams(first.notes[0].duration),
      'conventional',
      durRawSec,
      UNMEASURED_STROKE_SEC,
    );
    count = Math.max(2, count + (count % 2));

    pairs.set(i, { startRawSec, durRawSec, count, phase: 0 });
    pairs.set(i + 1, { startRawSec, durRawSec, count, phase: 1 });
  }
  return pairs;
}

/**
 * Builds the complete plan for one playback pass.
 *
 * This is the single traversal of the score. The renderer reads its notes for
 * the cursor and the waterfall, and the scheduler reads the same notes to make
 * sound, so the highlighted note and the heard note cannot disagree.
 */
export function buildPerformance(
  score: Score,
  startMeasure: number = 0,
  metronomeEnabled: boolean = false,
  playbackSpeed: number = 100,
): Performance {
  const timeline = buildTimeline(score, startMeasure, metronomeEnabled, playbackSpeed);
  const notes: PerformanceNote[] = [];
  const clicks: { timeSec: number; accent: boolean }[] = [];

  if (metronomeEnabled) {
    timeline.playbackSequence.forEach((mIdx, mSeqIdx) => {
      const ts = score.getTimeSignatureAt(mIdx);
      const beatLenQuarters = 4 / ts.beatType;

      for (let b = 0; b < ts.beats; b++) {
        const raw =
          timeline.measureStartRaw[mSeqIdx] +
          msIntoMeasure(
            timeline.msPerQuarterList[mSeqIdx],
            timeline.msPerQuarterEndList[mSeqIdx],
            timeline.measureQuarters[mSeqIdx],
            b * beatLenQuarters,
          ) /
            1000;
        const t = timeline.warp(raw);
        if (t >= -0.001) clicks.push({ timeSec: Math.max(0, t), accent: b === 0 });
      }
    });

    // Count-in beats sit in the gap the timeline reserved ahead of the music.
    const firstTs = score.getTimeSignatureAt(startMeasure);
    const perBeat = timeline.countInSec / firstTs.beats;

    for (let b = 0; b < firstTs.beats; b++) {
      clicks.push({ timeSec: b * perBeat, accent: b === 0 });
    }
  }

  const isOrchestralEnsemble = score.parts.length >= 8;

  score.parts.forEach((part, partIndex) => {
    const instrument = part.instrument || PRESET_INSTRUMENTS['piano'];
    const profile = getInstrumentProfile(instrument);
    const transposition = instrument.transposition || 0;

    part.staves.forEach((staff, staffIndex) => {
      // A mirror staff is a second view of music that is already scheduled from
      // its source — playing it too would double every note.
      if (staff.mirror) return;

      const hairpins = getHairpinSpans(staff, score, timeline);
      const ottavas = getOttavaSpans(staff, score, timeline);
      const pedals = profile.pedalable ? getSustainPedalSpans(staff, score, timeline) : [];
      const unaCordas = profile.pedalable ? getUnaCordaPedalSpans(staff, score, timeline) : [];
      const sostenutos = profile.pedalable ? getSostenutoPedalSpans(staff, score, timeline) : [];
      const staffCursors = Array.from(walkStaff(staff, score, timeline));

      // Earliest written dynamic sets the initial staff-level baseline
      let defaultStaffVelocity = DEFAULT_VELOCITY;

      for (const c of staffCursors) {
        if (c.noteSet.dynamic && DYNAMIC_VELOCITY[c.noteSet.dynamic] !== undefined) {
          defaultStaffVelocity = DYNAMIC_VELOCITY[c.noteSet.dynamic]!;
          break;
        }
      }

      const resolvedHairpins = resolveHairpins(hairpins, staffCursors, defaultStaffVelocity);

      // Group the walk by voice so ties, slides and breath marks can look at the
      // note that actually follows in the same line.
      const byVoice = new Map<number, StaffCursor[]>();

      for (const c of staffCursors) {
        const list = byVoice.get(c.voiceIndex);
        if (list) list.push(c);
        else byVoice.set(c.voiceIndex, [c]);
      }

      byVoice.forEach((cursors, voiceIndex) => {
        let currentVelocity = defaultStaffVelocity;
        let slurDepth = 0;
        let prevMidi: number | undefined;
        let prevEndSec: number | undefined;
        let repetitionCount = 0;
        let bowDirection: 'down' | 'up' = 'down';
        let lastSeenMeasureIdx = -1;
        const techniqueState: TechniqueState = { pizz: false, conSord: false, bowContact: 'ord' };
        const consumedTies = new Set<string>();
        const tremoloPairs = findTremoloPairs(cursors);

        cursors.forEach((cursor, i) => {
          const { noteSet, rawStartSec, rawDurSec, mIdx, msPerQuarter } = cursor;
          const articulations = noteSet.articulations || [];

          if (mIdx !== lastSeenMeasureIdx) {
            lastSeenMeasureIdx = mIdx;
            applyTechniqueText(techniqueState, staff.measures[mIdx]?.staffText);
          }
          applyTechniqueText(techniqueState, noteSet.staffText);

          const dynamic = noteSet.dynamic;

          if (dynamic && DYNAMIC_VELOCITY[dynamic] !== undefined) {
            currentVelocity = DYNAMIC_VELOCITY[dynamic]!;
          } else if (
            dynamic === Dynamic.FP ||
            dynamic === Dynamic.SFP ||
            dynamic === Dynamic.MFP ||
            dynamic === Dynamic.FZP
          ) {
            currentVelocity = DYNAMIC_VELOCITY[Dynamic.P]!;
          } else if (dynamic === Dynamic.PF) {
            currentVelocity = DYNAMIC_VELOCITY[Dynamic.F]!;
          } else if (dynamic === Dynamic.SFPP) {
            currentVelocity = DYNAMIC_VELOCITY[Dynamic.PP]!;
          } else if (dynamic === Dynamic.RF || dynamic === Dynamic.RFZ) {
            currentVelocity = Math.min(1.1, currentVelocity + 0.14);
          }

          if (noteSet.slurs?.some((s) => s.placement === 'start')) slurDepth++;
          const slurred = slurDepth > 0;

          if (noteSet.slurs?.some((s) => s.placement === 'stop')) {
            slurDepth = Math.max(0, slurDepth - 1);
          }

          if (noteSet.isRest) {
            prevMidi = undefined;
            prevEndSec = undefined;
            repetitionCount = 0;
            bowDirection = 'down';
            return;
          }

          if (prevEndSec !== undefined && rawStartSec - prevEndSec > 0.35) {
            bowDirection = 'down';
          }

          // ---- Timing --------------------------------------------------
          let startRaw = rawStartSec;
          let lengthRaw = rawDurSec;

          if (noteSet.isGrace) {
            const slashed = noteSet.grace?.slash !== false;
            let groupSize = 0;
            let posInGroup = 0;

            for (let j = i - 1; j >= 0 && cursors[j].noteSet.isGrace; j--) {
              groupSize++;
              posInGroup++;
            }
            for (let j = i; j < cursors.length && cursors[j].noteSet.isGrace; j++) groupSize++;

            const mainDurRaw = cursors[i + (groupSize - posInGroup)]?.rawDurSec ?? rawDurSec;

            if (profile.excitation === Excitation.Percussive) {
              // A flam or drag is two hands landing almost together: a fixed span
              // of a few tens of milliseconds, which does not widen because the
              // music is slow.
              startRaw = rawStartSec - (groupSize - posInGroup) * FLAM_LEAD_SEC;
              lengthRaw = FLAM_LEAD_SEC;
            } else if (slashed) {
              // An acciaccatura is crushed in just before the beat.
              const eachSec = (ACCIACCATURA_QUARTERS * msPerQuarter) / 1000;
              startRaw = rawStartSec - (groupSize - posInGroup) * eachSec;
              lengthRaw = eachSec;
            } else {
              // An appoggiatura is played on the beat and takes its time from
              // the note it leans on, which starts correspondingly later.
              const eachSec = Math.min(mainDurRaw / (groupSize + 1), mainDurRaw * 0.5);
              startRaw = rawStartSec + posInGroup * eachSec;
              lengthRaw = eachSec;
            }
          } else {
            // Unslashed graces immediately before this note push it later.
            let stolen = 0;

            for (let j = i - 1; j >= 0 && cursors[j].noteSet.isGrace; j--) {
              if (cursors[j].noteSet.grace?.slash === false) {
                stolen += Math.min(rawDurSec / 2, rawDurSec / 2);
              }
            }
            if (stolen > 0) {
              const take = Math.min(stolen, rawDurSec * 0.5);
              startRaw += take;
              lengthRaw -= take;
            }
          }

          // A breath mark is taken out of the end of the note carrying it so the
          // player has time to breathe without delaying the next beat's onset.
          const hasBreathMark = articulations.includes(Articulation.BreathMark);

          // ---- Loudness ------------------------------------------------
          let velocity = currentVelocity;
          const hairpin = resolvedHairpins.find(
            (hp) => rawStartSec >= hp.startRawSec - 1e-4 && rawStartSec < hp.endRawSec - 1e-4,
          );

          if (hairpin) {
            const span = hairpin.endRawSec - hairpin.startRawSec;
            const isStopNote = Math.abs(rawStartSec + rawDurSec - hairpin.endRawSec) < 1e-4;
            const isStartNote = Math.abs(rawStartSec - hairpin.startRawSec) < 1e-4;

            if (hairpin.niente && hairpin.type === HairpinType.Crescendo && isStartNote) {
              velocity = hairpin.startVelocity;
              currentVelocity = velocity;
            } else if (hairpin.niente && hairpin.type === HairpinType.Decrescendo && isStopNote) {
              velocity = hairpin.targetVelocity;
              currentVelocity = velocity;
            } else if (dynamic && DYNAMIC_VELOCITY[dynamic] !== undefined) {
              velocity = DYNAMIC_VELOCITY[dynamic]!;
              currentVelocity = velocity;
            } else {
              const progress = isStopNote
                ? 1.0
                : span > 0
                  ? Math.max(0, Math.min(1, (rawStartSec - hairpin.startRawSec) / span))
                  : 1.0;
              velocity =
                hairpin.startVelocity + progress * (hairpin.targetVelocity - hairpin.startVelocity);
              currentVelocity = velocity;
            }
          }

          velocity *= accentFactor(articulations);

          if (dynamic === Dynamic.SFZ || dynamic === Dynamic.SF) {
            velocity = Math.min(1.25, Math.max(0.85, velocity * 1.6));
          } else if (dynamic === Dynamic.SFFZ) {
            velocity = Math.min(1.28, Math.max(1.0, velocity * 1.75));
          } else if (dynamic === Dynamic.FZ) {
            velocity = Math.min(1.25, Math.max(0.8, velocity * 1.5));
          } else if (dynamic === Dynamic.FP || dynamic === Dynamic.FZP) {
            velocity = Math.min(1.25, Math.max(0.85, velocity * 1.5));
          } else if (dynamic === Dynamic.MFP) {
            velocity = Math.min(1.1, Math.max(0.68, velocity * 1.3));
          } else if (dynamic === Dynamic.PF) {
            velocity = Math.min(1.15, Math.max(0.75, velocity * 1.35));
          } else if (dynamic === Dynamic.SFP) {
            velocity = Math.min(1.25, Math.max(0.9, velocity * 1.6));
          } else if (dynamic === Dynamic.SFPP) {
            velocity = Math.min(1.25, Math.max(0.9, velocity * 1.65));
          } else if (dynamic === Dynamic.RF || dynamic === Dynamic.RFZ) {
            velocity = Math.min(1.22, velocity * 1.25);
          }

          if (noteSet.isGrace) {
            velocity *= profile.excitation === Excitation.Percussive ? FLAM_VELOCITY : 0.8;
          }

          // An instrument that barely responds to touch keeps most of its own level.
          velocity = DEFAULT_VELOCITY + (velocity - DEFAULT_VELOCITY) * profile.velocitySensitivity;
          velocity = Math.max(0.04, Math.min(1.25, velocity));

          // Bow direction alternation for bowed strings (corda fregada):
          // In real string playing, unslurred detached notes alternate down-bow (frog, heavier)
          // and up-bow (tip, lighter). Explicit bowing markings override and synchronize direction.
          if (profile.bowedString) {
            const explicitBowing = noteSet.bowing;

            if (explicitBowing === Bowing.DownBow) {
              bowDirection = 'down';
            } else if (explicitBowing === Bowing.UpBow) {
              bowDirection = 'up';
            }

            if (!slurred) {
              if (bowDirection === 'down') {
                velocity *= 1.03;
                bowDirection = 'up';
              } else {
                velocity *= 0.97;
                bowDirection = 'down';
              }
            }
          } else if (profile.plucked && !slurred) {
            // Alternate picking dynamics for plucked strings (guitar, bass, banjo, ukulele)
            if (bowDirection === 'down') {
              velocity *= 1.02;
              bowDirection = 'up';
            } else {
              velocity *= 0.98;
              bowDirection = 'down';
            }
          }

          // A fingered tremolo sounds across the whole pair, both notes at once
          // taking turns, so its strokes are laid over the pair's span; the
          // note itself keeps its written place for the cursor.
          const tremoloPair = tremoloPairs.get(i);
          const writtenStartRaw = startRaw;
          const writtenLengthRaw = lengthRaw;

          if (tremoloPair) {
            startRaw = tremoloPair.startRawSec;
            lengthRaw = tremoloPair.durRawSec;
          }

          const durMult = tremoloPair ? 1 : durationMultiplier(articulations, slurred);
          const ottava = spanAt(ottavas, rawStartSec);
          const ottavaShift = ottava?.value ?? 0;
          const pedal = spanAt(pedals, rawStartSec);
          const unaCorda = spanAt(unaCordas, rawStartSec);
          const fifths = score.getKeySignatureAt(mIdx).fifths;

          // ---- Chord ordering ------------------------------------------
          const ordered = noteSet.notes
            .map((note, idx) => ({ note, idx, pitch: note.pitch?.midiNumber ?? 0 }))
            .filter((n) => n.note.pitch);

          if (noteSet.arpeggio === Arpeggio.Up || noteSet.arpeggio === Arpeggio.Normal) {
            ordered.sort((a, b) => a.pitch - b.pitch);
          } else if (noteSet.arpeggio === Arpeggio.Down) {
            ordered.sort((a, b) => b.pitch - a.pitch);
          } else if (!profile.monophonic && noteSet.arpeggio !== Arpeggio.NonArpeggiate) {
            // Even an unmarked chord is not perfectly simultaneous: the roll is
            // what makes a piano sound played by hands and a harp sound plucked.
            ordered.sort((a, b) => a.pitch - b.pitch);
          }

          const explicitArpeggio =
            noteSet.arpeggio === Arpeggio.Up ||
            noteSet.arpeggio === Arpeggio.Normal ||
            noteSet.arpeggio === Arpeggio.Down;
          // A non-arpeggio bracket asks for exactly the opposite: no roll at all.
          const rollSec = explicitArpeggio
            ? Math.max(0.035, profile.chordRollSec * 3)
            : profile.monophonic || noteSet.arpeggio === Arpeggio.NonArpeggiate
              ? 0
              : profile.chordRollSec;

          ordered.forEach(({ note, idx: noteIdx }, sortedIdx) => {
            const key = `${cursor.mSeqIdx}-${cursor.nsIdx}-${noteIdx}`;
            if (consumedTies.has(key)) return;
            if (!note.pitch) return;

            // ---- Ties: absorb every continuation into this one sounding note.
            let totalRawDur = lengthRaw;
            let tieNumbers = tieStartNumbers(note);
            let searchFrom = i;
            let guard = 0;

            while (tieNumbers.length > 0 && guard++ < 512) {
              let found: { cIdx: number; noteIdx: number; note: Note } | null = null;

              for (let j = searchFrom + 1; j < cursors.length; j++) {
                const cand = cursors[j];
                if (cand.noteSet.isRest) break;
                if (cand.noteSet.isGrace && !noteSet.isGrace) continue;
                const hit = cand.noteSet.notes.findIndex(
                  (n) =>
                    n.pitch && Math.abs(effectiveMidiNumber(n) - effectiveMidiNumber(note)) < 1e-4,
                );
                if (hit === -1) break;
                found = { cIdx: j, noteIdx: hit, note: cand.noteSet.notes[hit] };
                break;
              }

              if (!found || !tieStopsHere(found.note, tieNumbers)) break;
              totalRawDur += cursors[found.cIdx].rawDurSec;
              consumedTies.add(
                `${cursors[found.cIdx].mSeqIdx}-${cursors[found.cIdx].nsIdx}-${found.noteIdx}`,
              );
              searchFrom = found.cIdx;
              tieNumbers = tieStartNumbers(found.note);
            }

            // ---- Where a slide or glissando lands.
            let glissTargetMidi: number | undefined;
            const spans =
              note.glissando?.placement === 'start' || note.slide?.placement === 'start';

            if (spans) {
              let nextCursor: StaffCursor | undefined;

              for (let j = i + 1; j < cursors.length; j++) {
                if (cursors[j].noteSet.isGrace && !noteSet.isGrace) continue;
                nextCursor = cursors[j];
                break;
              }

              if (nextCursor) {
                const nextNotes = nextCursor.noteSet.notes;
                const target =
                  nextNotes.find(
                    (n) =>
                      n.pitch &&
                      (n.glissando?.placement === 'stop' || n.slide?.placement === 'stop'),
                  ) ??
                  (nextNotes[noteIdx]?.pitch ? nextNotes[noteIdx] : undefined) ??
                  nextNotes.find((n) => n.pitch);

                if (target?.pitch) {
                  const nextOttava = spanAt(ottavas, nextCursor.rawStartSec)?.value ?? 0;
                  glissTargetMidi = effectiveMidiNumber(target) + transposition + nextOttava;
                }
              }
            }

            const rollOffset = sortedIdx * rollSec;
            const breathSec = hasBreathMark ? profile.breathGapSec || 0.06 : 0;
            const rawStart = timeline.warp(startRaw + rollOffset);
            const endWarped = timeline.warp(startRaw + rollOffset + totalRawDur * durMult);

            // A grace note or flam leans in from *before* its beat, so the first
            // note of a piece — or of the measure playback starts on — can land
            // marginally before zero. Dropping it there loses the ornament
            // entirely, so a short lead-in is pulled onto the downbeat instead;
            // anything further back genuinely belongs to skipped music.
            if (rawStart < -GRACE_LEAD_TOLERANCE_SEC) return;
            const startWarped = Math.max(0, rawStart);
            const rawSoundingSec = Math.max(0.02, endWarped - startWarped);
            const soundingSec = Math.max(
              0.02,
              rawSoundingSec - Math.min(breathSec, rawSoundingSec * 0.5),
            );

            const midi = effectiveMidiNumber(note) + transposition + ottavaShift;
            const isVoice = instrument.family === InstrumentFamily.Voice;
            const legatoTransition = slurred && prevMidi != null;

            const events = expandNote({
              note,
              noteSet,
              midi,
              startSec: Math.max(0, startWarped),
              durationSec: soundingSec,
              velocity,
              profile,
              fifths,
              glissTargetMidi,
              slurred,
              isVoice,
              prevMidi,
              legatoTransition,
              tremoloPair: tremoloPair && { count: tremoloPair.count, phase: tremoloPair.phase },
              instrumentSound: instrument.sound,
              msPerQuarter,
            });

            // Anti-machine-gun round-robin:
            // Fast repetitions of the same pitch on the same voice (< 0.45s gap) introduce
            // deterministic micro-variation in harmonic brightness and pitch detune,
            // breaking the artificial, mechanical "machine-gun" effect of identical samples.
            if (
              prevMidi === midi &&
              prevEndSec !== undefined &&
              rawStart - prevEndSec < 0.45 &&
              rawStart - prevEndSec >= -0.05
            ) {
              repetitionCount++;
              const rrCycle = repetitionCount % 4;
              const brightnessFactors = [1.0, 0.965, 1.03, 0.975];
              const detuneCents = [0, 1.2, -0.9, -1.4];

              const bFactor = brightnessFactors[rrCycle];
              const dCents = detuneCents[rrCycle];

              events.forEach((ev) => {
                ev.brightness = (ev.brightness ?? 1) * bFactor;
                if (Math.abs(dCents) > 0.01) {
                  if (!ev.pitchCurve || ev.pitchCurve.length === 0) {
                    ev.pitchCurve = [{ offsetSec: 0, cents: dCents }];
                  } else {
                    ev.pitchCurve = ev.pitchCurve.map((p) => ({
                      offsetSec: p.offsetSec,
                      cents: p.cents + dCents,
                    }));
                  }
                }
              });
            } else {
              repetitionCount = 0;
            }

            prevMidi = midi;
            prevEndSec = rawStart + totalRawDur * durMult;

            // A bowed, blown or sung note keeps receiving energy while it sounds,
            // so one or more hairpins (including a < > messa di voce across tied notes)
            // move *through* it. A struck note cannot do this — a piano string only
            // decays once it has been hit — which is why this is gated on the instrument.
            if (profile.canSwellMidNote && soundingSec > 0.25) {
              const noteStartRaw = startRaw + rollOffset;
              const noteEndRaw = noteStartRaw + totalRawDur * durMult;
              const overlappingHairpins = resolvedHairpins.filter(
                (hp) => hp.endRawSec > noteStartRaw + 1e-4 && hp.startRawSec < noteEndRaw - 1e-4,
              );

              if (overlappingHairpins.length > 0) {
                const last = events[events.length - 1];

                if (last) {
                  const firstHp = overlappingHairpins[0];
                  const firstSpan = Math.max(1e-4, firstHp.endRawSec - firstHp.startRawSec);
                  const firstP1 = Math.max(
                    0,
                    Math.min(1, (noteStartRaw - firstHp.startRawSec) / firstSpan),
                  );
                  const vBase =
                    noteStartRaw >= firstHp.startRawSec - 1e-4
                      ? firstHp.startVelocity +
                        firstP1 * (firstHp.targetVelocity - firstHp.startVelocity)
                      : firstHp.startVelocity;

                  if (vBase > 0.01) {
                    const curvePoints: { offsetSec: number; gain: number }[] = [
                      { offsetSec: 0, gain: 1 },
                    ];

                    for (const hp of overlappingHairpins) {
                      const span = hp.endRawSec - hp.startRawSec;
                      if (span <= 0) continue;

                      const segStartRaw = Math.max(noteStartRaw, hp.startRawSec);
                      const segEndRaw = Math.min(noteEndRaw, hp.endRawSec);
                      const pStart = Math.max(
                        0,
                        Math.min(1, (segStartRaw - hp.startRawSec) / span),
                      );
                      const pEnd = Math.max(0, Math.min(1, (segEndRaw - hp.startRawSec) / span));
                      const vStart =
                        hp.startVelocity + pStart * (hp.targetVelocity - hp.startVelocity);
                      const vEnd = hp.startVelocity + pEnd * (hp.targetVelocity - hp.startVelocity);

                      const offsetStart = Math.max(
                        0,
                        Math.min(last.durationSec, timeline.warp(segStartRaw) - startWarped),
                      );
                      const offsetEnd = Math.max(
                        0,
                        Math.min(last.durationSec, timeline.warp(segEndRaw) - startWarped),
                      );

                      const prevPt = curvePoints[curvePoints.length - 1];

                      if (offsetStart > prevPt.offsetSec + 1e-3) {
                        curvePoints.push({
                          offsetSec: offsetStart,
                          gain: Math.max(0.001, vStart / vBase),
                        });
                      }
                      if (offsetEnd > curvePoints[curvePoints.length - 1].offsetSec + 1e-3) {
                        curvePoints.push({
                          offsetSec: offsetEnd,
                          gain: Math.max(0.001, vEnd / vBase),
                        });
                      }
                    }

                    if (
                      curvePoints.length >= 2 &&
                      curvePoints.some((pt) => Math.abs(pt.gain - 1) > 0.01)
                    ) {
                      last.gainCurve = curvePoints;
                    }
                  }
                }
              }
            } else if (
              profile.excitation === Excitation.Percussive &&
              events.length > 1 &&
              soundingSec > 0.2
            ) {
              // A percussion roll (snare roll, suspended cymbal roll, tambourine roll) keeps
              // receiving strokes across its duration, so hairpins (< or >) shape each stroke.
              const noteStartRaw = startRaw + rollOffset;
              const noteEndRaw = noteStartRaw + totalRawDur * durMult;
              const overlappingHairpins = resolvedHairpins.filter(
                (hp) => hp.endRawSec > noteStartRaw + 1e-4 && hp.startRawSec < noteEndRaw - 1e-4,
              );

              if (overlappingHairpins.length > 0) {
                const firstHp = overlappingHairpins[0];
                const firstSpan = Math.max(1e-4, firstHp.endRawSec - firstHp.startRawSec);
                const firstP1 = Math.max(
                  0,
                  Math.min(1, (noteStartRaw - firstHp.startRawSec) / firstSpan),
                );
                const vBase = Math.max(
                  0.02,
                  noteStartRaw >= firstHp.startRawSec - 1e-4
                    ? firstHp.startVelocity +
                        firstP1 * (firstHp.targetVelocity - firstHp.startVelocity)
                    : firstHp.startVelocity,
                );

                events.forEach((ev, idx) => {
                  const progress = events.length > 1 ? idx / (events.length - 1) : 0;
                  const strokeRawSec = noteStartRaw + progress * (noteEndRaw - noteStartRaw);
                  const activeHp =
                    overlappingHairpins.find(
                      (hp) =>
                        strokeRawSec >= hp.startRawSec - 1e-4 &&
                        strokeRawSec <= hp.endRawSec + 1e-4,
                    ) ?? overlappingHairpins[overlappingHairpins.length - 1];
                  const hpSpan = Math.max(1e-4, activeHp.endRawSec - activeHp.startRawSec);
                  const p = Math.max(
                    0,
                    Math.min(1, (strokeRawSec - activeHp.startRawSec) / hpSpan),
                  );
                  const vTarget =
                    activeHp.startVelocity + p * (activeHp.targetVelocity - activeHp.startVelocity);
                  ev.velocity = Math.max(0.02, Math.min(1.25, ev.velocity * (vTarget / vBase)));
                });
              }
            }

            // Attack-drop dynamics: fp, sfp, sfpp
            if ((dynamic === Dynamic.FP || dynamic === Dynamic.SFP) && events[0]) {
              events[0].gainCurve = [
                { offsetSec: 0, gain: 1 },
                { offsetSec: Math.min(0.09, events[0].durationSec * 0.25), gain: 0.35 },
              ];
            } else if (dynamic === Dynamic.SFPP && events[0]) {
              events[0].gainCurve = [
                { offsetSec: 0, gain: 1 },
                { offsetSec: Math.min(0.09, events[0].durationSec * 0.25), gain: 0.22 },
              ];
            } else if (
              articulations.includes(Articulation.SoftAccent) &&
              profile.canSwellMidNote &&
              events[0] &&
              !events[0].gainCurve &&
              soundingSec > 0.25
            ) {
              events[0].gainCurve = [
                { offsetSec: 0, gain: 0.8 },
                { offsetSec: events[0].durationSec * 0.45, gain: 1.25 },
                { offsetSec: events[0].durationSec, gain: 0.85 },
              ];
            }

            // A sustain pedal lets a struck note ring past its written end.
            if (pedal && profile.excitation === Excitation.Struck) {
              const ringUntil = timeline.warp(pedal.endRawSec);
              events.forEach((ev) => {
                if (ringUntil > ev.startSec + ev.durationSec) ev.ringUntilSec = ringUntil;
              });
            }

            // On an acoustic grand piano, strings above F#6 (MIDI >= 90) have no physical
            // dampers and always ring out to natural decay even without the sustain pedal.
            if (profile.acousticRelease === 'piano') {
              events.forEach((ev) => {
                if (!ev.choke && ev.midi >= 90) {
                  const undampedRingUntil = ev.startSec + Math.max(ev.durationSec, 1.35);
                  ev.ringUntilSec = Math.max(ev.ringUntilSec ?? 0, undampedRingUntil);
                }
              });
            }

            // A sostenuto pedal holds only notes that were already depressed at the moment
            // the middle pedal went down, leaving notes struck afterwards unaffected.
            if (sostenutos.length > 0 && profile.excitation === Excitation.Struck) {
              const noteStartRaw = startRaw + rollOffset;
              const noteEndRaw = noteStartRaw + totalRawDur;

              for (const sost of sostenutos) {
                if (
                  noteStartRaw <= sost.startRawSec + 1e-4 &&
                  noteEndRaw > sost.startRawSec - 1e-4
                ) {
                  const ringUntil = timeline.warp(sost.endRawSec);
                  events.forEach((ev) => {
                    if (ringUntil > ev.startSec + ev.durationSec) {
                      ev.ringUntilSec = Math.max(ev.ringUntilSec ?? 0, ringUntil);
                    }
                  });
                }
              }
            }

            // An una-corda (soft) pedal shifts the action to fewer strings and softer felt.
            let noteVelocity = velocity;

            if (unaCorda && profile.pedalable) {
              noteVelocity *= 0.82;
              events.forEach((ev) => {
                ev.velocity *= 0.82;
                ev.brightness = (ev.brightness ?? 1) * 0.72;
                ev.attackSoftness = (ev.attackSoftness ?? 1) * 1.25;
              });
            }

            // Laissez vibrer (l.v.) lets a struck or plucked note ring freely past its written end.
            if (note.laissezVibrer || noteSet.laissezVibrer) {
              const lvRingUntil = startWarped + Math.max(soundingSec * 2.5, 1.8);
              events.forEach((ev) => {
                ev.choke = false;
                ev.ringUntilSec = Math.max(ev.ringUntilSec ?? 0, lvRingUntil);
              });
            }

            // Playing-technique text directives (pizz./arco, con sord./senza sord., sul pont./sul tasto/ord.)
            if (techniqueState.pizz && profile.bowedString) {
              events.forEach((ev) => {
                ev.attackSoftness = 0.22;
                ev.brightness = (ev.brightness ?? 1) * 1.15;
                ev.durationSec = Math.min(ev.durationSec, 0.25);
                ev.vibrato = undefined;
                ev.gainCurve = undefined;
                ev.choke = false;
                ev.ringUntilSec = Math.max(
                  ev.ringUntilSec ?? 0,
                  ev.startSec + Math.min(soundingSec, 0.38),
                );
              });
            } else if (profile.bowedString) {
              if (techniqueState.bowContact === 'pont') {
                events.forEach((ev) => {
                  ev.brightness = (ev.brightness ?? 1) * 1.45;
                  ev.attackSoftness = (ev.attackSoftness ?? 1) * 0.8;
                });
              } else if (techniqueState.bowContact === 'tasto') {
                noteVelocity *= 0.88;
                events.forEach((ev) => {
                  ev.velocity *= 0.88;
                  ev.brightness = (ev.brightness ?? 1) * 0.68;
                  ev.attackSoftness = (ev.attackSoftness ?? 1) * 1.35;
                });
              }
            }

            if (techniqueState.conSord) {
              if (profile.bowedString) {
                noteVelocity *= 0.84;
                events.forEach((ev) => {
                  ev.velocity *= 0.84;
                  ev.brightness = (ev.brightness ?? 1) * 0.65;
                  ev.attackSoftness = (ev.attackSoftness ?? 1) * 1.2;
                });
              } else if (profile.brass) {
                noteVelocity *= 0.82;
                events.forEach((ev) => {
                  ev.velocity *= 0.82;
                  ev.brightness = (ev.brightness ?? 1) * 1.32;
                });
              }
            }

            // Orchestral section strings vs solo/chamber strings, plus nonlinear brass bell bloom
            if (isOrchestralEnsemble && profile.bowedString && !techniqueState.pizz) {
              const sectionDetune = (partIndex % 2 === 0 ? 1 : -1) * 1.4;
              events.forEach((ev) => {
                ev.attackSoftness = (ev.attackSoftness ?? 1) * 1.14;
                if (!ev.pitchCurve || ev.pitchCurve.length === 0) {
                  ev.pitchCurve = [{ offsetSec: 0, cents: sectionDetune }];
                } else {
                  ev.pitchCurve = ev.pitchCurve.map((pt) => ({
                    offsetSec: pt.offsetSec,
                    cents: pt.cents + sectionDetune,
                  }));
                }
              });
            } else if (profile.brass && !techniqueState.conSord) {
              if (noteVelocity >= 0.78) {
                const brassBloom = 1 + (noteVelocity - 0.75) * 0.85;
                events.forEach((ev) => {
                  ev.brightness = (ev.brightness ?? 1) * brassBloom;
                });
              } else if (noteVelocity <= 0.45) {
                const warmBrass = 0.74 + noteVelocity * 0.4;
                events.forEach((ev) => {
                  ev.brightness = (ev.brightness ?? 1) * warmBrass;
                });
              }
            }

            // Parenthesized ghost notes and cue-sized notes/staves on melodic instruments sit below solo level.
            if (profile.excitation !== Excitation.Percussive) {
              if (note.noteheadDisplay?.parenthesized) {
                noteVelocity *= 0.65;
                events.forEach((ev) => {
                  ev.velocity *= 0.65;
                });
              } else if (noteSet.isCue || (staff.sizeScale !== undefined && staff.sizeScale < 1)) {
                noteVelocity *= 0.75;
                events.forEach((ev) => {
                  ev.velocity *= 0.75;
                });
              }
            }

            // Legato: a slurred note is not re-attacked, so it runs into the next.
            if (slurred && profile.legatoOverlapSec > 0 && !techniqueState.pizz) {
              const last = events[events.length - 1];
              if (last) last.durationSec += profile.legatoOverlapSec;
            }

            let displayStart = startWarped;
            let displaySec = soundingSec;

            if (tremoloPair) {
              displayStart = Math.max(0, timeline.warp(writtenStartRaw + rollOffset));
              displaySec = Math.max(
                0.02,
                timeline.warp(writtenStartRaw + rollOffset + writtenLengthRaw) - displayStart,
              );
            }

            notes.push({
              noteSet,
              note,
              partIndex,
              staffIndex,
              measureIndex: mIdx,
              voiceIndex,
              noteIndex: cursor.nsIdx,
              startSec: displayStart,
              durationSec: displaySec,
              velocity: noteVelocity,
              soundingMidi: midi,
              events,
            });
          });
        });
      });
    });
  });

  notes.sort((a, b) => a.startSec - b.startSec);

  return {
    notes,
    parts: score.parts.map((part, partIndex) => ({
      partIndex,
      instrument: part.instrument || PRESET_INSTRUMENTS['piano'],
    })),
    measureTimings: timeline.measureTimings,
    clicks,
    totalDurationSec: timeline.totalSec,
    skipSec: timeline.skipSec,
    countInSec: timeline.countInSec,
  };
}
