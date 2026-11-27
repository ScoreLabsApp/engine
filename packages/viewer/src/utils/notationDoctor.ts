import { Clef, Measure, Note, Score, TieSpan, resolveMeasureAccidentals } from '@scorelabs/core';

export interface NotationDoctorResult {
  score: Score;
  fixes: number;
}

/**
 * Runs an automated *Behind Bars* engraving cleanup pass across the entire score:
 * 1. Regroups rhythms across beats so metric pulses remain visible (*Behind Bars* pp. 153–168)
 *    and re-runs automatic beaming (`autoBeam`).
 * 2. Strips redundant explicit accidentals that duplicate the active key signature or an earlier
 *    accidental in the same measure and octave (*Behind Bars* pp. 78–83), while preserving
 *    parenthesized/bracketed cautionary accidentals.
 * 3. Removes orphaned outbound ties whose following note in the voice is a rest, missing, or
 *    at a different pitch (*Behind Bars* p. 64).
 */
export function runNotationDoctor(score: Score): NotationDoctorResult {
  let fixes = 0;

  const newParts = score.parts.map((part) => {
    const newStaves = part.staves.map((staff) => {
      // Pass 1: Rhythm regrouping, beam normalization, and redundant accidental cleanup
      const pass1Measures: Measure[] = staff.measures.map((measure, mIdx) => {
        const ts = measure.timeSignature ?? score.getTimeSignatureAt(mIdx);
        const ks = measure.keySignature ?? score.getKeySignatureAt(mIdx);
        const clef = measure.clef ?? staff.clef ?? Clef.Treble;

        const regrouped = measure.regroupRhythm(ts).autoBeam(ts);

        if (regrouped !== measure) {
          const oldNotesCount = measure.voices.reduce((s, v) => s + v.length, 0);
          const newNotesCount = regrouped.voices.reduce((s, v) => s + v.length, 0);
          const beamsChanged = regrouped.voices.some((v, vIdx) =>
            v.some((ns, nIdx) => ns.beamGroup !== measure.voices[vIdx]?.[nIdx]?.beamGroup),
          );

          if (oldNotesCount !== newNotesCount || beamsChanged) {
            fixes++;
          }
        }

        const resolvedAcc = resolveMeasureAccidentals(regrouped, ks, clef);
        let accChanged = false;
        const cleanedVoices = regrouped.voices.map((voice) =>
          voice.map((ns) => {
            if (ns.isRest) return ns;
            let noteChanged = false;
            const newNotes = ns.notes.map((n) => {
              if (!n.pitch) return n;
              const needed = resolvedAcc.get(n);
              const isEditorial =
                n.accidentalDisplay?.parenthesized ||
                n.accidentalDisplay?.bracketed ||
                n.accidentalDisplay?.cautionary;

              if (
                needed === null &&
                !isEditorial &&
                (n.accidental !== undefined || n.accidentalDisplay)
              ) {
                accChanged = true;
                noteChanged = true;
                fixes++;
                return n.withAccidental(undefined).withAccidentalDisplay(undefined);
              }
              return n;
            });
            return noteChanged ? ns.withNotes(newNotes) : ns;
          }),
        );

        return accChanged ? regrouped.withVoices(cleanedVoices) : regrouped;
      });

      // Pass 2: Orphaned tie cleanup across measures in the same voice
      const pass2Measures: Measure[] = pass1Measures.map((measure, mIdx) => {
        let tieChanged = false;
        const nextMeasure = pass1Measures[mIdx + 1];

        const cleanedVoices = measure.voices.map((voice, vIdx) =>
          voice.map((ns, nIdx) => {
            if (ns.isRest) return ns;
            const nextNs =
              nIdx + 1 < voice.length ? voice[nIdx + 1] : nextMeasure?.voices[vIdx]?.[0];

            let nsChanged = false;
            const updatedNotes: Note[] = ns.notes.map((n) => {
              const hasOutboundTie =
                Boolean(n.tie) ||
                n.tieSpans.some((s) => s.placement === 'start' || s.placement === 'continue');
              if (!hasOutboundTie || !n.pitch) return n;

              const targetMatchesPitch =
                Boolean(nextNs) &&
                !nextNs!.isRest &&
                nextNs!.notes.some((nn) => nn.pitch?.midiNumber === n.pitch?.midiNumber);

              if (!targetMatchesPitch) {
                tieChanged = true;
                nsChanged = true;
                fixes++;
                const remainingSpans: TieSpan[] = n.tieSpans
                  .filter((s) => s.placement === 'stop' || s.placement === 'continue')
                  .map((s) => ({ ...s, placement: 'stop' as const }));
                return n.copyWith({ tie: false, tieSpans: remainingSpans });
              }
              return n;
            });

            return nsChanged ? ns.withNotes(updatedNotes) : ns;
          }),
        );

        return tieChanged ? measure.withVoices(cleanedVoices) : measure;
      });

      return staff.withMeasures(pass2Measures);
    });

    return part.withStaves(newStaves);
  });

  return {
    score: score.withParts(newParts),
    fixes,
  };
}
