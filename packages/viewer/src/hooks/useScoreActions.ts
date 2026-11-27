import { useLayoutEffect, useRef } from 'react';

import { NoteSet } from '../../models/NoteSet';
import { Score } from '../../models/Score';
import {
  Accidental,
  Arpeggio,
  Articulation,
  Bend,
  Bowing,
  Clef,
  Dynamic,
  FermataShape,
  GlissandoType,
  HairpinType,
  Harmonic,
  NoteheadShape,
  Ornament,
  OttavaType,
  Slide,
  StemDirection,
} from '../../models/types';
import { findNextNoteInStaff, getNoteFromScore, updateNoteInScore } from '../utils/scoreUtils';
import { getTabContext } from '../utils/tabEntry';
import { NoteSelection, ToolState } from './types';

export function useScoreActions(
  score: Score,
  selection: NoteSelection[],
  onUpdateScore: ((newScore: Score) => void) | undefined,
  setToolState: React.Dispatch<React.SetStateAction<ToolState>>,
  toolState: ToolState,
  preserveMeasureGaps: boolean = false,
  _setSelection?: (selection: NoteSelection[]) => void,
  /**
   * When set, the notes an action applies to instead of the selection. Note entry uses it so
   * that arrows and accidentals reach the note just typed while the cursor has moved past it.
   */
  targetOverrideRef?: React.RefObject<NoteSelection[] | null>,
) {
  // Dialogs keep the save callback they were opened with, so a closure over
  // `score` would write the dialog's change onto the score as it was when the
  // dialog opened and silently drop anything that changed since. Reading the
  // latest committed score here keeps late callers honest.
  const latestScoreRef = useRef(score);
  useLayoutEffect(() => {
    latestScoreRef.current = score;
  }, [score]);

  const applyBulkUpdate = (
    updateFn: (currentScore: Score, sel: NoteSelection) => Score,
    uniqueMeasures = false,
    shouldUpdateScore = true,
  ) => {
    const targets = targetOverrideRef?.current ?? selection;
    if (targets.length === 0 || !onUpdateScore) return;

    let processedSelection = targets;

    if (uniqueMeasures) {
      const seen = new Set<string>();
      processedSelection = targets.filter((sel) => {
        const key = `${sel.partIndex}-${sel.staffIndex}-${sel.measureIndex}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    const sorted = [...processedSelection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return b.partIndex - a.partIndex;
      if (a.staffIndex !== b.staffIndex) return b.staffIndex - a.staffIndex;
      if (a.measureIndex !== b.measureIndex) return b.measureIndex - a.measureIndex;
      return b.noteIndex - a.noteIndex;
    });

    let newScore = latestScoreRef.current;

    for (const sel of sorted) {
      newScore = updateFn(newScore, sel);
    }
    if (shouldUpdateScore) {
      onUpdateScore(newScore);
    }
    return newScore;
  };

  const applyNoteChange = (modifyNote: (note: NoteSet, pitchIndex?: number) => NoteSet) => {
    applyBulkUpdate((currScore, sel) => {
      const part = currScore.parts[sel.partIndex];
      if (!part) return currScore;
      const staff = part.staves[sel.staffIndex];
      if (!staff) return currScore;
      const measure = staff.measures[sel.measureIndex];
      if (!measure) return currScore;
      const vIdx = sel.voiceIndex || 0;
      const voice = measure.voices[vIdx];
      if (!voice) return currScore;
      const note = voice[sel.noteIndex];
      if (!note) return currScore;

      const newNote = modifyNote(note, sel.pitchIndex);
      return currScore.replaceNote(
        sel.partIndex,
        sel.staffIndex,
        sel.measureIndex,
        sel.noteIndex,
        newNote,
        vIdx,
        preserveMeasureGaps,
      );
    });
  };

  const handleAccidentalChange = (val: Accidental | null) => {
    setToolState((prev) => ({ ...prev, accidental: val }));
    if (selection.length === 0) return;

    applyBulkUpdate((currScore, sel) => {
      const part = currScore.parts[sel.partIndex];
      if (!part) return currScore;
      const staff = part.staves[sel.staffIndex];
      if (!staff) return currScore;
      const measure = staff.measures[sel.measureIndex];
      if (!measure) return currScore;
      const vIdx = sel.voiceIndex || 0;
      const voice = measure.voices[vIdx];
      if (!voice) return currScore;
      const note = voice[sel.noteIndex];
      if (!note) return currScore;

      const display = val && toolState.isCautionaryAccidental ? { cautionary: true } : undefined;
      let newNote = note
        .applyAccidental(val || undefined, sel.pitchIndex)
        .withAccidentalDisplay(display, sel.pitchIndex);

      // The accidental moves the sounding pitch, so on a tablature staff the fret has to
      // follow it — otherwise the number under the player's eye stops matching the sound.
      const tab = getTabContext(currScore, sel);

      if (tab) {
        newNote = newNote.withTabFromPitch(tab.tuning, tab.capo);
      }

      return currScore.replaceNote(
        sel.partIndex,
        sel.staffIndex,
        sel.measureIndex,
        sel.noteIndex,
        newNote,
        vIdx,
        preserveMeasureGaps,
      );
    });
  };

  const handleAccidentalDisplayChange = (display: {
    cautionary?: boolean;
    parenthesized?: boolean;
    bracketed?: boolean;
  }) => {
    setToolState((prev) => ({
      ...prev,
      isCautionaryAccidental: !!display.cautionary || !!display.parenthesized,
      isBracketedAccidental: !!display.bracketed,
    }));
    if (selection.length > 0) {
      applyNoteChange((n, pitchIndex) => n.withAccidentalDisplay(display, pitchIndex));
    }
  };

  const handleArticulationChange = (val: Articulation | null) => {
    setToolState((prev) => ({ ...prev, articulation: val }));
    if (selection.length > 0) {
      applyNoteChange((n) => n.withArticulation(val || undefined));
    }
  };

  /**
   * A fermata of a stated length, written in one click.
   *
   * The shape is not a mode on a fermata already there — clicking "long" on a plain note
   * writes a long fermata, and clicking it again takes the fermata away. That is one action
   * per sign, which is how the rest of the articulation grid behaves, and it means the three
   * lengths read as three marks rather than as a setting hidden behind another button.
   */
  const handleFermataShapeChange = (shape: FermataShape | null) => {
    setToolState((prev) => ({
      ...prev,
      articulation: shape ? Articulation.Fermata : null,
      fermataShape: shape,
    }));

    if (selection.length > 0) {
      applyNoteChange((n) =>
        shape
          ? n.withArticulation(Articulation.Fermata).withFermataShape(shape)
          : n.withArticulation(undefined).withFermataShape(undefined),
      );
    }
  };

  const handleDynamicChange = (val: string | null) => {
    setToolState((prev) => ({ ...prev, dynamic: val }));
    if (selection.length > 0) {
      applyNoteChange((n) => n.withDynamic((val as Dynamic) || undefined));
    }
  };

  const handleTieChange = (val: boolean) => {
    setToolState((prev) => ({ ...prev, tie: val }));
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    let newScore = score;

    if (val) {
      if (sorted.length === 1) {
        const first = sorted[0];
        const nextLoc = findNextNoteInStaff(newScore, first);

        if (nextLoc) {
          const firstNotePart = newScore.parts[first.partIndex];
          const firstNoteStaff = firstNotePart!.staves[first.staffIndex];
          const firstNoteMeasure = firstNoteStaff!.measures[first.measureIndex];
          const firstNoteSet = firstNoteMeasure!.voices[first.voiceIndex || 0]![first.noteIndex];

          const nextNotePart = newScore.parts[nextLoc.partIndex];
          const nextNoteStaff = nextNotePart!.staves[nextLoc.staffIndex];
          const nextNoteMeasure = nextNoteStaff!.measures[nextLoc.measureIndex];
          const nextNoteSet = nextNoteMeasure!.voices[nextLoc.voiceIndex || 0]![nextLoc.noteIndex];

          if (
            firstNoteSet &&
            nextNoteSet &&
            firstNoteSet.pitch?.midiNumber === nextNoteSet.pitch?.midiNumber &&
            firstNoteSet.accidental === nextNoteSet.accidental
          ) {
            newScore = updateNoteInScore(newScore, first, (n) => n.withTie(true));
          }
        }
      } else {
        for (let i = 0; i < sorted.length - 1; i++) {
          const aLoc = sorted[i];
          const bLoc = sorted[i + 1]!;

          const aMeasure =
            newScore.parts[aLoc!.partIndex]!.staves[aLoc!.staffIndex]!.measures[
              aLoc!.measureIndex
            ]!;
          const aNoteSet = aMeasure.voices[aLoc!.voiceIndex || 0]![aLoc!.noteIndex];

          const bMeasure =
            newScore.parts[bLoc.partIndex]!.staves[bLoc.staffIndex]!.measures[bLoc.measureIndex]!;
          const bNoteSet = bMeasure.voices[bLoc.voiceIndex || 0]![bLoc.noteIndex];

          if (
            aNoteSet &&
            bNoteSet &&
            aNoteSet.pitch?.midiNumber === bNoteSet.pitch?.midiNumber &&
            aNoteSet.accidental === bNoteSet.accidental
          ) {
            newScore = updateNoteInScore(newScore, aLoc!, (n) => n.withTie(true));
          }
        }
      }
    } else {
      for (const sel of sorted) {
        newScore = updateNoteInScore(newScore, sel, (n) => n.withTie(false));
      }
    }
    onUpdateScore(newScore);
  };

  const handleSlurChange = (val: boolean) => {
    setToolState((prev) => ({ ...prev, isSlurred: val }));
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    let newScore = score;

    if (val) {
      const existingNumbers = new Set<number>();
      const firstLoc = sorted[0];

      if (firstLoc) {
        const part = score.parts[firstLoc.partIndex];

        if (part) {
          const staff = part.staves[firstLoc.staffIndex];

          if (staff) {
            staff.measures.forEach((m) => {
              m.voices.forEach((v) => {
                v.forEach((n) => {
                  const sls = n.slurs || [];
                  sls.forEach((s) => {
                    if (s.number) existingNumbers.add(s.number);
                  });
                  if (n.slur && n.slur.number) {
                    existingNumbers.add(n.slur.number);
                  }
                });
              });
            });
          }
        }
      }

      let slurNumber = 1;

      while (existingNumbers.has(slurNumber)) {
        slurNumber++;
      }

      if (sorted.length === 1) {
        const first = sorted[0];
        const nextLoc = findNextNoteInStaff(newScore, first);

        if (nextLoc) {
          newScore = updateNoteInScore(newScore, first, (n) => {
            const filtered = (n.slurs || []).filter((s) => s.number !== slurNumber);
            return n.withSlurs([...filtered, { placement: 'start', number: slurNumber }]);
          });
          newScore = updateNoteInScore(newScore, nextLoc, (n) => {
            const filtered = (n.slurs || []).filter((s) => s.number !== slurNumber);
            return n.withSlurs([...filtered, { placement: 'stop', number: slurNumber }]);
          });
        } else {
          newScore = updateNoteInScore(newScore, first, (n) => {
            const filtered = (n.slurs || []).filter((s) => s.number !== slurNumber);
            return n.withSlurs([...filtered, { placement: 'start', number: slurNumber }]);
          });
        }
      } else {
        const first = sorted[0];
        const last = sorted[sorted.length - 1]!;

        newScore = updateNoteInScore(newScore, first, (n) => {
          const filtered = (n.slurs || []).filter((s) => s.number !== slurNumber);
          return n.withSlurs([...filtered, { placement: 'start', number: slurNumber }]);
        });
        newScore = updateNoteInScore(newScore, last, (n) => {
          const filtered = (n.slurs || []).filter((s) => s.number !== slurNumber);
          return n.withSlurs([...filtered, { placement: 'stop', number: slurNumber }]);
        });
      }
    } else {
      const slurNumbersToRemove = new Set<number>();

      for (const sel of sorted) {
        const part = newScore.parts[sel.partIndex];
        if (!part) continue;
        const staff = part.staves[sel.staffIndex];
        if (!staff) continue;
        const measure = staff.measures[sel.measureIndex];
        if (!measure) continue;
        const vIdx = sel.voiceIndex || 0;
        const voice = measure.voices[vIdx];
        if (!voice) continue;
        const noteSet = voice[sel.noteIndex];
        if (!noteSet) continue;

        const sls = noteSet.slurs || [];
        sls.forEach((s) => {
          if (s.number !== undefined) {
            slurNumbersToRemove.add(s.number);
          }
        });
        if (noteSet.slur && noteSet.slur.number !== undefined) {
          slurNumbersToRemove.add(noteSet.slur.number);
        }
      }

      if (slurNumbersToRemove.size > 0) {
        const staffCoords = new Set<string>();
        const staffList: { partIndex: number; staffIndex: number }[] = [];

        for (const sel of sorted) {
          const key = `${sel.partIndex}-${sel.staffIndex}`;

          if (!staffCoords.has(key)) {
            staffCoords.add(key);
            staffList.push({ partIndex: sel.partIndex, staffIndex: sel.staffIndex });
          }
        }

        for (const { partIndex, staffIndex } of staffList) {
          const part = newScore.parts[partIndex];
          if (!part) continue;
          const staff = part.staves[staffIndex];
          if (!staff) continue;

          staff.measures.forEach((measure, mIdx) => {
            measure.voices.forEach((voice, vIdx) => {
              voice.forEach((noteSet, nIdx) => {
                const sls = noteSet.slurs || [];
                const hasSlurToRemove =
                  sls.some((s) => s.number !== undefined && slurNumbersToRemove.has(s.number)) ||
                  (noteSet.slur?.number !== undefined &&
                    slurNumbersToRemove.has(noteSet.slur.number));

                if (hasSlurToRemove) {
                  const filtered = sls.filter(
                    (s) => s.number === undefined || !slurNumbersToRemove.has(s.number),
                  );
                  newScore = updateNoteInScore(
                    newScore,
                    {
                      partIndex,
                      staffIndex,
                      measureIndex: mIdx,
                      voiceIndex: vIdx,
                      noteIndex: nIdx,
                    },
                    (n) => n.withSlurs(filtered),
                  );
                }
              });
            });
          });
        }
      }

      for (const sel of sorted) {
        newScore = updateNoteInScore(newScore, sel, (n) => {
          const sls = n.slurs || [];
          const filtered = sls.filter(
            (s) => s.number !== undefined && !slurNumbersToRemove.has(s.number),
          );
          return n.withSlurs(filtered);
        });
      }
    }

    onUpdateScore(newScore);
  };

  const handleTieDashedChange = () => {
    if (!onUpdateScore || selection.length === 0) return;

    const alreadyDashed = selection.some((sel) => {
      const ns = getNoteFromScore(score, sel);
      return ns?.notes.some((n) => (n.tieSpans ?? []).some((ts) => ts.lineType === 'dashed'));
    });

    if (alreadyDashed) {
      applyBulkUpdate((currScore, sel) =>
        updateNoteInScore(currScore, sel, (ns) =>
          ns.withNotes(
            ns.notes.map((n) => {
              if (!n.tie && !(n.tieSpans ?? []).length) return n;
              const nextSpans = (n.tieSpans ?? []).map((ts) => {
                const { lineType: _removed, ...rest } = ts;
                return rest;
              });
              return n.copyWith({
                tie: true,
                tieSpans: nextSpans.length > 0 ? nextSpans : [{ placement: 'start', number: 1 }],
              });
            }),
          ),
        ),
      );
      return;
    }

    const anyHasTie = selection.some((sel) => {
      const ns = getNoteFromScore(score, sel);
      return ns?.notes.some(
        (n) =>
          n.tie ||
          (n.tieSpans ?? []).some((ts) => ts.placement === 'start' || ts.placement === 'continue'),
      );
    });

    applyBulkUpdate((currScore, sel) =>
      updateNoteInScore(currScore, sel, (ns) => {
        if (
          anyHasTie &&
          !ns.notes.some(
            (n) =>
              n.tie ||
              (n.tieSpans ?? []).some(
                (ts) => ts.placement === 'start' || ts.placement === 'continue',
              ),
          )
        ) {
          return ns;
        }
        return ns.withNotes(
          ns.notes.map((n) =>
            n.copyWith({
              tie: true,
              tieSpans:
                n.tieSpans && n.tieSpans.length > 0
                  ? n.tieSpans.map((ts) =>
                      ts.placement === 'start' || ts.placement === 'continue'
                        ? { ...ts, lineType: 'dashed' as const }
                        : ts,
                    )
                  : [{ placement: 'start', number: 1, lineType: 'dashed' }],
            }),
          ),
        );
      }),
    );
  };

  const handleSlurDashedChange = () => {
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    const alreadyDashed = sorted.some((sel) => {
      const ns = getNoteFromScore(score, sel);
      return (ns?.slurs || []).some((s) => s.placement === 'start' && s.lineType === 'dashed');
    });

    if (alreadyDashed) {
      applyBulkUpdate((currScore, sel) =>
        updateNoteInScore(currScore, sel, (ns) => {
          if (!(ns.slurs || []).some((s) => s.placement === 'start')) return ns;
          return ns.withSlurs(
            (ns.slurs || []).map((s) => {
              if (s.placement !== 'start') return s;
              const { lineType: _removed, ...rest } = s;
              return rest;
            }),
          );
        }),
      );
      return;
    }

    const hasStart = sorted.some((sel) => {
      const ns = getNoteFromScore(score, sel);
      return (ns?.slurs || []).some((s) => s.placement === 'start');
    });

    if (hasStart) {
      applyBulkUpdate((currScore, sel) =>
        updateNoteInScore(currScore, sel, (ns) => {
          if (!(ns.slurs || []).some((s) => s.placement === 'start')) return ns;
          return ns.withSlurs(
            (ns.slurs || []).map((s) =>
              s.placement === 'start' ? { ...s, lineType: 'dashed' as const } : s,
            ),
          );
        }),
      );
      return;
    }

    const first = sorted[0];
    const nextLoc =
      sorted.length > 1 ? sorted[sorted.length - 1] : findNextNoteInStaff(score, first);
    let newScore = updateNoteInScore(score, first, (ns) =>
      ns.withSlurs([...(ns.slurs || []), { placement: 'start', number: 1, lineType: 'dashed' }]),
    );

    if (nextLoc) {
      newScore = updateNoteInScore(newScore, nextLoc, (ns) =>
        ns.withSlurs([...(ns.slurs || []), { placement: 'stop', number: 1 }]),
      );
    }
    onUpdateScore(newScore);
  };

  const handleSlurSCurveChange = () => {
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    const alreadySCurve = sorted.some((sel) => {
      const ns = getNoteFromScore(score, sel);
      return (ns?.slurs || []).some((s) => s.placement === 'start' && s.sCurve);
    });

    if (alreadySCurve) {
      applyBulkUpdate((currScore, sel) =>
        updateNoteInScore(currScore, sel, (ns) => {
          if (!(ns.slurs || []).some((s) => s.placement === 'start')) return ns;
          return ns.withSlurs(
            (ns.slurs || []).map((s) => {
              if (s.placement !== 'start') return s;
              const { sCurve: _removed, ...rest } = s;
              return rest;
            }),
          );
        }),
      );
      return;
    }

    const hasStart = sorted.some((sel) => {
      const ns = getNoteFromScore(score, sel);
      return (ns?.slurs || []).some((s) => s.placement === 'start');
    });

    if (hasStart) {
      applyBulkUpdate((currScore, sel) =>
        updateNoteInScore(currScore, sel, (ns) => {
          if (!(ns.slurs || []).some((s) => s.placement === 'start')) return ns;
          return ns.withSlurs(
            (ns.slurs || []).map((s) => (s.placement === 'start' ? { ...s, sCurve: true } : s)),
          );
        }),
      );
      return;
    }

    const first = sorted[0];
    const nextLoc =
      sorted.length > 1 ? sorted[sorted.length - 1] : findNextNoteInStaff(score, first);
    let newScore = updateNoteInScore(score, first, (ns) =>
      ns.withSlurs([...(ns.slurs || []), { placement: 'start', number: 1, sCurve: true }]),
    );

    if (nextLoc) {
      newScore = updateNoteInScore(newScore, nextLoc, (ns) =>
        ns.withSlurs([...(ns.slurs || []), { placement: 'stop', number: 1 }]),
      );
    }
    onUpdateScore(newScore);
  };

  const handleDottedChange = (val: number): Score | undefined => {
    setToolState((prev) => ({ ...prev, dotCount: val }));
    if (selection.length > 0) {
      return applyBulkUpdate((currScore, sel) => {
        const part = currScore.parts[sel.partIndex];
        if (!part) return currScore;
        const staff = part.staves[sel.staffIndex];
        if (!staff) return currScore;
        const measure = staff.measures[sel.measureIndex];
        if (!measure) return currScore;
        const vIdx = sel.voiceIndex || 0;
        const voice = measure.voices[vIdx];
        if (!voice) return currScore;
        const note = voice[sel.noteIndex];
        if (!note) return currScore;

        return currScore.changeNoteDuration(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          note.duration,
          val,
          vIdx,
          preserveMeasureGaps,
        );
      });
    }
  };

  const handleOrnamentChange = (val: Ornament | null) => {
    setToolState((prev) => ({ ...prev, ornament: val }));
    if (selection.length > 0) {
      applyNoteChange((n) => n.withOrnament(val || undefined));
    }
  };

  const handleHairpinChange = (val: HairpinType | null) => {
    setToolState((prev) => ({ ...prev, hairpin: val }));
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    let newScore = score;
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (val) {
      if (sorted.length === 1) {
        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withHairpin({ type: val, placement: 'start' }),
        );
        const nextLoc = findNextNoteInStaff(newScore, first);

        if (nextLoc) {
          newScore = updateNoteInScore(newScore, nextLoc, (n: NoteSet) =>
            n.withHairpin({ type: val, placement: 'stop' }),
          );
        }
      } else {
        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withHairpin({ type: val, placement: 'start' }),
        );
        newScore = updateNoteInScore(newScore, last, (n: NoteSet) =>
          n.withHairpin({ type: val, placement: 'stop' }),
        );
        for (let i = 1; i < sorted.length - 1; i++) {
          newScore = updateNoteInScore(newScore, sorted[i], (n: NoteSet) =>
            n.withHairpin(undefined),
          );
        }
      }
    } else {
      for (const sel of sorted) {
        newScore = updateNoteInScore(newScore, sel, (n: NoteSet) => n.withHairpin(undefined));
      }
    }
    onUpdateScore(newScore);
  };

  // Same as handleHairpinChange, but stamps style: 'text' so it renders as "cresc."/"dim."
  // followed by a dashed line instead of the < / > wedge shape.
  const handleTextHairpinChange = (val: HairpinType | null) => {
    setToolState((prev) => ({ ...prev, textHairpin: val }));
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    let newScore = score;
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (val) {
      if (sorted.length === 1) {
        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withHairpin({ type: val, placement: 'start', style: 'text' }),
        );
        const nextLoc = findNextNoteInStaff(newScore, first);

        if (nextLoc) {
          newScore = updateNoteInScore(newScore, nextLoc, (n: NoteSet) =>
            n.withHairpin({ type: val, placement: 'stop', style: 'text' }),
          );
        }
      } else {
        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withHairpin({ type: val, placement: 'start', style: 'text' }),
        );
        newScore = updateNoteInScore(newScore, last, (n: NoteSet) =>
          n.withHairpin({ type: val, placement: 'stop', style: 'text' }),
        );
        for (let i = 1; i < sorted.length - 1; i++) {
          newScore = updateNoteInScore(newScore, sorted[i], (n: NoteSet) =>
            n.withHairpin(undefined),
          );
        }
      }
    } else {
      for (const sel of sorted) {
        newScore = updateNoteInScore(newScore, sel, (n: NoteSet) => n.withHairpin(undefined));
      }
    }
    onUpdateScore(newScore);
  };

  /**
   * A glissando is a spanner between two notes, so it needs a `stop` as well as
   * a `start`. Writing only the start — which is what this did — leaves the
   * renderer with no end point, and it draws to the end of the system.
   *
   * Same shape as the hairpin and ottava handlers: one note slides into the
   * next, a range slides from its first note to its last.
   */
  const handleGlissandoChange = (val: GlissandoType | null) => {
    setToolState((prev) => ({ ...prev, glissando: val }));
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    let newScore = score;
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (val) {
      const text =
        val === GlissandoType.StraightGliss
          ? 'gliss.'
          : val === GlissandoType.StraightPort
            ? 'port.'
            : undefined;
      const arrow = val === GlissandoType.Arrow ? true : undefined;

      if (sorted.length === 1) {
        const nextLoc = findNextNoteInStaff(newScore, first);

        // A pitchless arrow glissando (Behind Bars p. 133) can stand on a single note
        // even without a target note; other glissandi slide into the next note.
        if (!nextLoc && !arrow) return;

        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withGlissando({ type: val, placement: 'start', text, arrow }),
        );
        if (nextLoc) {
          newScore = updateNoteInScore(newScore, nextLoc, (n: NoteSet) =>
            n.withGlissando({ type: val, placement: 'stop', text, arrow }),
          );
        }
      } else {
        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withGlissando({ type: val, placement: 'start', text, arrow }),
        );
        newScore = updateNoteInScore(newScore, last, (n: NoteSet) =>
          n.withGlissando({ type: val, placement: 'stop', text, arrow }),
        );
        for (let i = 1; i < sorted.length - 1; i++) {
          newScore = updateNoteInScore(newScore, sorted[i], (n: NoteSet) =>
            n.withGlissando(undefined),
          );
        }
      }
    } else {
      for (const sel of sorted) {
        newScore = updateNoteInScore(newScore, sel, (n: NoteSet) => n.withGlissando(undefined));
      }
    }
    onUpdateScore(newScore);
  };

  const handleArpeggioChange = (val: Arpeggio | null) => {
    setToolState((prev) => ({ ...prev, arpeggio: val }));
    if (selection.length > 0) {
      applyNoteChange((n) => n.withArpeggio(val || undefined));
    }
  };

  const handleOttavaChange = (val: OttavaType | null) => {
    setToolState((prev) => ({ ...prev, ottava: val }));
    if (!onUpdateScore || selection.length === 0) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    let newScore = score;
    const first = sorted[0];
    const last = sorted[sorted.length - 1];

    if (val) {
      if (sorted.length === 1) {
        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withOttava({ type: val, placement: 'start' }),
        );
        const nextLoc = findNextNoteInStaff(newScore, first);

        if (nextLoc) {
          newScore = updateNoteInScore(newScore, nextLoc, (n: NoteSet) =>
            n.withOttava({ type: val, placement: 'stop' }),
          );
        }
      } else {
        newScore = updateNoteInScore(newScore, first, (n: NoteSet) =>
          n.withOttava({ type: val, placement: 'start' }),
        );
        newScore = updateNoteInScore(newScore, last, (n: NoteSet) =>
          n.withOttava({ type: val, placement: 'stop' }),
        );
        for (let i = 1; i < sorted.length - 1; i++) {
          newScore = updateNoteInScore(newScore, sorted[i], (n: NoteSet) =>
            n.withOttava(undefined),
          );
        }
      }
    } else {
      for (const sel of sorted) {
        newScore = updateNoteInScore(newScore, sel, (n: NoteSet) => n.withOttava(undefined));
      }
    }
    onUpdateScore(newScore);
  };

  const handlePedalChange = (val: 'sustain' | 'una-corda' | 'sostenuto' | null) => {
    setToolState((prev) => ({ ...prev, pedal: val, pedalPlacement: val ? 'start' : null }));
    if (selection.length > 0) {
      applyNoteChange((n) =>
        n.withPedal(
          val
            ? {
                type: val,
                placement: 'start',
                style: toolState.pedalStyle,
              }
            : undefined,
        ),
      );
    }
  };

  const handlePedalStyleChange = (val: 'text' | 'bracket' | 'mixed') => {
    setToolState((prev) => ({ ...prev, pedalStyle: val }));
    if (selection.length > 0) {
      applyNoteChange((n) => (n.pedal ? n.withPedal({ ...n.pedal, style: val }) : n));
    }
  };

  const handlePedalEventChange = (placement: 'start' | 'stop' | 'change' | 'half') => {
    if (selection.length > 0) {
      applyNoteChange((n) => {
        if (n.pedal?.placement === placement) {
          setToolState((prev) => ({ ...prev, pedalPlacement: null }));
          return n.withPedal(undefined);
        }
        if (!n.pedal && !toolState.pedal && placement !== 'half') return n;
        const type = n.pedal?.type || toolState.pedal || 'sustain';
        const style = n.pedal?.style || toolState.pedalStyle;
        setToolState((prev) => ({ ...prev, pedalPlacement: placement }));
        return n.withPedal({ type, placement, style });
      });
    }
  };

  const handleColorChange = (val: string) => {
    setToolState((prev) => ({ ...prev, color: val }));
    const targets = targetOverrideRef?.current ?? selection;

    if (targets.length > 0) {
      applyNoteChange((n, pitchIndex) => n.withColor(val, pitchIndex));
    }
  };

  const handleNoteheadChange = (val: NoteheadShape) => {
    setToolState((prev) => ({ ...prev, notehead: val }));
    const targets = targetOverrideRef?.current ?? selection;

    if (targets.length > 0) {
      applyNoteChange((n, pitchIndex) => {
        const targetNote = n.notes[pitchIndex ?? 0] ?? n.notes[0];
        const nextShape =
          val === NoteheadShape.Normal && targetNote?.unpitched === undefined ? undefined : val;
        const clearedDead =
          targetNote?.deadNote && val !== NoteheadShape.Cross ? n.withDeadNote(false) : n;
        return clearedDead.withNotehead(nextShape, pitchIndex);
      });
    }
  };

  const handleBowingChange = (val: Bowing | null) => {
    setToolState((prev) => ({ ...prev, bowing: val }));
    if (selection.length > 0) {
      applyNoteChange((n, pitchIndex) => n.withBowing(val || undefined, pitchIndex));
    }
  };

  const handleFingeringChange = (val: number | null) => {
    setToolState((prev) => ({ ...prev, fingering: val }));
    if (selection.length > 0) {
      applyNoteChange((n, pitchIndex) => n.withFingering(val || undefined, pitchIndex));
    }
  };

  /** Tuning of the staff a selection sits on, so fret edits can update the pitch too. */
  const tabContextFor = (sel: NoteSelection) => {
    const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
    if (!staff || staff.clef !== Clef.Tab) return null;
    return { tuning: staff.getTuning(), capo: staff.capo ?? 0 };
  };

  const handleFretChange = (val: number) => {
    setToolState((prev) => ({ ...prev, fret: val }));
    if (selection.length === 0) return;

    applyBulkUpdate((currScore, sel) => {
      const note = getNoteFromScore(currScore, sel);
      if (!note) return currScore;
      const context = tabContextFor(sel);
      const index = sel.pitchIndex ?? 0;
      const string = note.notes[index]?.string ?? note.notes[0]?.string ?? 1;

      return currScore.replaceNote(
        sel.partIndex,
        sel.staffIndex,
        sel.measureIndex,
        sel.noteIndex,
        note.withTab(val, string, sel.pitchIndex, context?.tuning, context?.capo),
        sel.voiceIndex || 0,
      );
    });
  };

  const handleStringChange = (val: number) => {
    setToolState((prev) => ({ ...prev, string: val }));
    if (selection.length === 0) return;

    applyBulkUpdate((currScore, sel) => {
      const note = getNoteFromScore(currScore, sel);
      if (!note) return currScore;
      const context = tabContextFor(sel);
      const index = sel.pitchIndex ?? 0;
      const fret = note.notes[index]?.fret ?? 0;

      return currScore.replaceNote(
        sel.partIndex,
        sel.staffIndex,
        sel.measureIndex,
        sel.noteIndex,
        note.withTab(fret, val, sel.pitchIndex, context?.tuning, context?.capo),
        sel.voiceIndex || 0,
      );
    });
  };

  const handleSlideChange = (slide: Slide | null) => {
    if (selection.length > 0) applyNoteChange((n) => n.withSlide(slide || undefined));
  };

  /**
   * Toggle one notehead-display modifier on the selection.
   *
   * Parentheses and brackets are mutually exclusive — a head enclosed in both
   * is not a thing engraving does — so turning one on clears the other.
   * `hidden` is independent: an invisible head has no visible enclosure anyway,
   * but keeping the flag means unhiding restores what was there.
   */
  const handleNoteheadDisplayChange = (key: 'parenthesized' | 'bracketed' | 'hidden') => {
    const targets = targetOverrideRef?.current ?? selection;
    if (targets.length === 0) return;
    applyNoteChange((n) => {
      const current = n.noteheadDisplay ?? {};
      const next = { ...current, [key]: !current[key] };

      if (key === 'parenthesized' && next.parenthesized) next.bracketed = false;
      if (key === 'bracketed' && next.bracketed) next.parenthesized = false;

      const isDefault = !next.parenthesized && !next.bracketed && !next.hidden;
      return n.withNoteheadDisplay(isDefault ? undefined : next);
    });
  };

  /**
   * Move the selection up or down to the neighbouring staff of the same part.
   *
   * Only meaningful on a multi-staff part — a piano, an organ — so it is a no-op
   * elsewhere rather than an error. Notes are moved from the end backwards so
   * that removing one does not shift the index of another still to be moved.
   */
  const handleCrossStaffMove = (direction: 'up' | 'down') => {
    if (selection.length === 0 || !onUpdateScore) return;

    let newScore = score;
    let moved = false;

    for (const sel of selection) {
      const part = newScore.parts[sel.partIndex];
      if (!part || part.staves.length < 2) continue;

      const vIdx = sel.voiceIndex || 0;
      const next = newScore.setCrossStaff(
        sel.partIndex,
        sel.staffIndex,
        sel.measureIndex,
        sel.noteIndex,
        direction,
        vIdx,
      );

      if (next !== newScore) {
        newScore = next;
        moved = true;
      }
    }

    if (moved) {
      onUpdateScore(newScore);
    }
  };

  /**
   * Reset cross-staff notes in the selection back to their native home staff.
   */
  const handleCrossStaffReset = () => {
    if (selection.length === 0 || !onUpdateScore) return;

    let newScore = score;
    let moved = false;

    for (const sel of selection) {
      const part = newScore.parts[sel.partIndex];
      if (!part) continue;

      const vIdx = sel.voiceIndex || 0;
      const note =
        part.staves[sel.staffIndex]?.measures[sel.measureIndex]?.voices[vIdx]?.[sel.noteIndex];
      if (!note) continue;

      let next = newScore;

      if (note.crossStaff !== undefined) {
        next = newScore.setCrossStaff(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          undefined,
          vIdx,
        );
      } else if (note.homeStaffIndex !== undefined) {
        next = newScore.resetNoteToHomeStaff(
          sel.partIndex,
          sel.staffIndex,
          sel.measureIndex,
          sel.noteIndex,
          vIdx,
        );
      }

      if (next !== newScore) {
        newScore = next;
        moved = true;
      }
    }

    if (moved) {
      onUpdateScore(newScore);
    }
  };

  /**
   * Write a standard technique instruction ("pizz.", "con sord.") as staff text
   * on the selected measure. Clicking the same one again clears it, so a chart
   * does not accumulate contradictory instructions on one measure.
   */
  /**
   * "pizz.", "arco" and friends mark the note the player changes technique on,
   * so they attach to the selected note. This used to write the measure-level
   * staff text, which put the instruction at the barline no matter which note
   * you had picked.
   */
  const handleAddTechniqueText = (text: string) => {
    if (selection.length === 0 || !onUpdateScore) return;

    const current = getNoteFromScore(score, selection[0]);
    const next = current?.staffText === text ? undefined : text;

    applyNoteChange((n) => n.withStaffText(next));
  };

  /**
   * Apply a two-note (fingered) tremolo across exactly two selected notes.
   *
   * It is a span between a pair of stems, so two notes are required — with one
   * selected there is nothing to alternate with, and the single-stem tremolos in
   * the Ornaments palette are what that case wants instead.
   */
  const handleTremoloSpanChange = (beams: number) => {
    if (selection.length !== 2 || !onUpdateScore) return;

    const sorted = [...selection].sort((a, b) =>
      a.measureIndex !== b.measureIndex
        ? a.measureIndex - b.measureIndex
        : a.noteIndex - b.noteIndex,
    );

    const first = getNoteFromScore(score, sorted[0]);
    const alreadyOn = first?.tremoloSpan?.beams === beams;

    let newScore = score;
    sorted.forEach((sel, i) => {
      newScore = updateNoteInScore(newScore, sel, (n) =>
        n.withTremoloSpan(alreadyOn ? undefined : { beams, placement: i === 0 ? 'start' : 'stop' }),
      );
    });

    onUpdateScore(newScore);
  };

  const handleLaissezVibrerChange = () => {
    if (selection.length === 0) return;
    const current = getNoteFromScore(score, selection[0])?.laissezVibrer ?? false;
    applyNoteChange((n) => n.withLaissezVibrer(!current));
  };

  /** Cycles unset → L → R → unset, so one button covers both hands. */
  const handleStickingChange = () => {
    if (selection.length === 0) return;
    const current = getNoteFromScore(score, selection[0])?.sticking;
    const next = current === 'L' ? 'R' : current === 'R' ? undefined : 'L';
    applyNoteChange((n) => n.withSticking(next));
  };

  const handleDeadNoteChange = (dead: boolean) => {
    const targets = targetOverrideRef?.current ?? selection;
    if (targets.length > 0) applyNoteChange((n) => n.withDeadNote(dead));
  };

  /**
   * The wavy line that carries a trill across its duration.
   *
   * It is a spanner, so it needs two notes: the first selected note starts it
   * and the last stops it. With a single note selected there is nothing to span
   * to — a trill on one note is already fully expressed by the `tr` — so the
   * call is ignored rather than writing a start with no stop, which would leave
   * the renderer holding an unclosed span.
   */
  const handleTrillLineToggle = () => {
    if (selection.length < 2 || !onUpdateScore) return;

    const sorted = [...selection].sort((a, b) => {
      if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
      if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
      if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
      return a.noteIndex - b.noteIndex;
    });

    const first = sorted[0];
    const firstNote = getNoteFromScore(score, first);
    const alreadyOn = firstNote?.ornamentDetails?.wavyLine?.type === 'start';

    let newScore = score;

    sorted.forEach((sel, i) => {
      const isFirst = i === 0;
      const isLast = i === sorted.length - 1;
      if (!alreadyOn && !isFirst && !isLast) return;

      newScore = updateNoteInScore(newScore, sel, (n) => {
        const details = n.ornamentDetails;

        if (alreadyOn) {
          const rest = details?.accidentalMarks
            ? { accidentalMarks: details.accidentalMarks }
            : undefined;
          return n.withOrnamentDetails(rest);
        }
        return n.withOrnamentDetails({
          ...details,
          wavyLine: { type: isFirst ? 'start' : 'stop', number: 1 },
        });
      });
    });

    onUpdateScore(newScore);
  };

  /**
   * The accidental drawn above an ornament, naming the auxiliary note a trill or
   * turn should reach for. It only means anything alongside an ornament, so
   * clearing the ornament is not handled here — the mark simply stops being
   * drawn with nothing to sit above.
   */
  const handleOrnamentAccidentalChange = (accidental: Accidental | null) => {
    if (selection.length === 0) return;
    applyNoteChange((n) => {
      const details = n.ornamentDetails;

      if (!accidental) {
        // Drop the whole details object when nothing else is using it, rather
        // than leaving an empty accidentalMarks array behind.
        const rest = details?.wavyLine ? { wavyLine: details.wavyLine } : undefined;
        return n.withOrnamentDetails(rest);
      }
      return n.withOrnamentDetails({
        ...details,
        accidentalMarks: [{ accidental, placement: 'above' }],
      });
    });
  };

  const handleLetRingChange = (letRing: boolean) => {
    if (selection.length > 0) applyNoteChange((n) => n.withLetRing(letRing ? 'single' : undefined));
  };

  const handleTappingChange = (tapping: boolean) => {
    if (selection.length > 0) applyNoteChange((n) => n.withTapping(tapping));
  };

  const handleTremoloPickingChange = (slashes: number | null) => {
    if (selection.length > 0) applyNoteChange((n) => n.withTremoloPicking(slashes || undefined));
  };

  const handleRakeChange = (rake: boolean) => {
    if (selection.length > 0) applyNoteChange((n) => n.withRake(rake));
  };

  const handleHammerOnChange = (val: boolean) => {
    if (selection.length > 0) {
      applyNoteChange((n) => n.withHammerOn(val ? 'start' : undefined));
    }
  };

  const handlePullOffChange = (val: boolean) => {
    if (selection.length > 0) {
      applyNoteChange((n) => n.withPullOff(val ? 'start' : undefined));
    }
  };

  /**
   * Palm muting covers a stretch of notes, so it is written as a span across the selection:
   * the first note opens it, the last closes it, and the notes between carry nothing. One
   * note on its own is a span of one — marked `single` — rather than a stray stop with no
   * start, which used to leave a dotted line running off the end of the staff.
   */
  const handlePalmMuteChange = (val: boolean) => {
    if (selection.length === 0) return;

    // The selection can arrive in any order; the span follows musical position.
    const ordered = [...selection].sort(
      (a, b) =>
        a.measureIndex - b.measureIndex ||
        (a.voiceIndex || 0) - (b.voiceIndex || 0) ||
        a.noteIndex - b.noteIndex,
    );
    const firstKey = ordered[0];
    const lastKey = ordered[ordered.length - 1];

    applyBulkUpdate((currScore, sel) => {
      const isFirst = sel === firstKey;
      const isLast = sel === lastKey;
      const placement =
        isFirst && isLast ? 'single' : isFirst ? 'start' : isLast ? 'stop' : undefined;

      return updateNoteInScore(currScore, sel, (n) => n.withPalmMute(val ? placement : undefined));
    });
  };

  const handleIsStringCircledChange = (val: boolean) => {
    if (selection.length > 0) {
      applyNoteChange((n) => n.withStringCircled(val));
    }
  };

  const handleStemDirectionChange = (val: string | null) => {
    if (selection.length > 0) {
      applyNoteChange((n) => n.withStemDirection((val as StemDirection) || undefined));
    }
  };

  const handleHarmonicChange = (val: Harmonic | null) => {
    if (selection.length > 0) {
      applyNoteChange((n, pitchIndex) =>
        n.withHarmonic ? n.withHarmonic(val || undefined, pitchIndex) : n,
      );
    }
  };

  const handleBendChange = (val: Bend | null) => {
    if (selection.length > 0) {
      applyNoteChange((n, pitchIndex) =>
        n.withBend ? n.withBend(val || undefined, pitchIndex) : n,
      );
    }
  };

  const handleVibratoChange = (val: 'start' | 'stop' | 'single' | null) => {
    setToolState((prev) => ({ ...prev, vibrato: val }));
    if (selection.length === 0) return;

    if (selection.length >= 2 && (val === 'start' || val === 'single')) {
      const sorted = [...selection].sort((a, b) => {
        if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
        if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
        if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
        return a.noteIndex - b.noteIndex;
      });
      const first = getNoteFromScore(score, sorted[0]);
      const alreadyOn = first?.vibrato === 'start';
      let newScore = score;
      sorted.forEach((sel, i) => {
        const isFirst = i === 0;
        const isLast = i === sorted.length - 1;
        newScore = updateNoteInScore(newScore, sel, (n) =>
          n.withVibrato
            ? n.withVibrato(alreadyOn ? undefined : isFirst ? 'start' : isLast ? 'stop' : undefined)
            : n,
        );
      });
      if (onUpdateScore) onUpdateScore(newScore);
      return;
    }

    applyNoteChange((n, pitchIndex) =>
      n.withVibrato ? n.withVibrato(val || undefined, pitchIndex) : n,
    );
  };

  const handleIncreaseDuration = () => {
    if (selection.length > 0 && onUpdateScore) {
      const newScore = score.increaseSelectionNoteDurations(selection);
      onUpdateScore(newScore);
    }
  };

  const handleDecreaseDuration = () => {
    if (selection.length > 0 && onUpdateScore) {
      const newScore = score.decreaseSelectionNoteDurations(selection);
      onUpdateScore(newScore);
    }
  };

  return {
    applyBulkUpdate,
    applyNoteChange,
    handleAccidentalChange,
    handleAccidentalDisplayChange,
    handleArticulationChange,
    handleFermataShapeChange,
    handleDynamicChange,
    handleTieChange,
    handleSlurChange,
    handleTieDashedChange,
    handleSlurDashedChange,
    handleSlurSCurveChange,
    handleDottedChange,
    handleOrnamentChange,
    handleHairpinChange,
    handleTextHairpinChange,
    handleGlissandoChange,
    handleArpeggioChange,
    handleOttavaChange,
    handlePedalChange,
    handlePedalStyleChange,
    handlePedalEventChange,
    handleColorChange,
    handleNoteheadChange,
    handleBowingChange,
    handleFingeringChange,
    handleFretChange,
    handleSlideChange,
    handleDeadNoteChange,
    handleCrossStaffMove,
    handleCrossStaffReset,
    handleAddTechniqueText,
    handleTremoloSpanChange,
    handleLaissezVibrerChange,
    handleStickingChange,
    handleNoteheadDisplayChange,
    handleOrnamentAccidentalChange,
    handleTrillLineToggle,
    handleLetRingChange,
    handleTappingChange,
    handleTremoloPickingChange,
    handleRakeChange,
    handleStringChange,
    handleHammerOnChange,
    handlePullOffChange,
    handlePalmMuteChange,
    handleIsStringCircledChange,
    handleStemDirectionChange,
    handleHarmonicChange,
    handleBendChange,
    handleVibratoChange,
    handleIncreaseDuration,
    handleDecreaseDuration,
  };
}
