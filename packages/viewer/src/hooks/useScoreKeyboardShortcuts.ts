import { DIVISI_VOICE_OFFSET, OSSIA_VOICE_OFFSET, alterForAccidental } from '@scorelabs/core';
import { type Dispatch, type RefObject, type SetStateAction, useEffect } from 'react';

import { AudioPlayer } from '../../audio/AudioPlayer';
import { LayoutConfig, ScoreLayout } from '../../layouts';
import { getAllMeasureNoteLayouts } from '../../layouts/MeasureLayout';
import { Note } from '../../models/Note';
import { NoteSet } from '../../models/NoteSet';
import { Pitch } from '../../models/Pitch';
import { Score } from '../../models/Score';
import {
  Accidental,
  Articulation,
  Bowing,
  Clef,
  DEFAULT_MAX_FRET,
  Duration,
  KitPiece,
  Ornament,
  StemDirection,
  ViewMode,
  calculateDurationValue,
  decomposeDuration,
  kitPieceForKey,
  openStringMidi,
} from '../../models/types';
import { BAR_KINDS, MarkingSelection } from '../../rendering/Markings';
import { NoteDuration } from '../components/NoteInputToolbar';
import {
  RESERVED_KEY_STRINGS,
  type ShortcutProfile,
  buildKeyString,
  resolveKeyEvent,
} from '../contexts/ShortcutsContext';
import { trackEditorAction, trackNoteEntry } from '../services/analytics';
import { trackDownload } from '../services/downloadTracking';
import { type PasteSpeed } from '../utils/clipboardVariants';
import { kitPiecesForPart, stepDrum } from '../utils/drumEntry';
import {
  addIntervalAbove,
  extendSelectionByBar,
  nextBar,
  previousBar,
  scoreEnd,
  scoreStart,
} from '../utils/editingCommands';
import { extendSelection } from '../utils/extendSelection';
import {
  chordEntryTarget,
  letterEntryReference,
  pitchForLetter,
  topPitch,
} from '../utils/letterEntry';
import { CopiedMeasureColumn, sortSelection } from '../utils/measureClipboard';
import { enterNote, nextEntrySlot } from '../utils/noteEntry';
import { QuickEntryMode } from '../utils/quickEntryParser';
import {
  getNoteAt,
  getNoteFromScore,
  playSelectedNote,
  removeSlursForNote,
  updateNoteInScore,
} from '../utils/scoreUtils';
import { sameNotePosition } from '../utils/selectRange';
import {
  FretDigitBuffer,
  accumulateFretDigit,
  clampString,
  currentString,
  getTabContext,
  isTabSelection,
} from '../utils/tabEntry';
import { NoteSelection, SelectedRoadmap, ToolState } from './types';

export type ClipboardContent =
  | { type: 'notes'; notes: NoteSet[] }
  | { type: 'measures'; measures: CopiedMeasureColumn[] };

export interface UseScoreKeyboardShortcutsOptions {
  activeProfile: ShortcutProfile;
  advancedPalette: boolean;
  applyBulkUpdate: (
    updateFn: (currentScore: Score, sel: NoteSelection) => Score,
    uniqueMeasures?: boolean,
    shouldUpdateScore?: boolean,
  ) => Score | undefined;
  audioPlayer: AudioPlayer | undefined;
  clipboardRef: RefObject<ClipboardContent | null>;
  currentPage: number;
  currentVisibleMeasure: number;
  deleteSelectedMarking: () => boolean;
  enterDrumPiece: (piece: KitPiece, addToChord: boolean) => boolean;
  entryTargetOverrideRef: RefObject<NoteSelection[] | null>;
  fretDigitRef: RefObject<FretDigitBuffer | null>;
  handleAccidentalChange: (val: Accidental | null) => void;
  handleAddLyrics: () => void;
  handleArticulationChange: (val: Articulation | null) => void;
  handleBowingChange: (val: Bowing | null) => void;
  handleCopy: () => void;
  handleCrossStaffMove: (direction: 'up' | 'down') => void;
  handleCrossStaffReset: () => void;
  handleCut: () => void;
  handleDeleteSelection: () => void;
  handleDottedChangeWithFeedback: (val: number) => void;
  handleFilterSelection: (filter: number | 'notes') => void;
  handleOpenQuickEntry: (mode?: QuickEntryMode) => void;
  handleOrnamentChange: (val: Ornament | null) => void;
  handlePaste: () => void;
  handlePasteAtSpeed: (speed: PasteSpeed) => void;
  handlePlayInternal: (startMeasure?: number) => void;
  handleRemoveRange: () => void;
  handleRepeatSelection: () => void;
  handleSelectAll: () => void;
  handleSelectSimilar: () => void;
  handleSlurChange: (val: boolean) => void;
  handleStartChordEntry: () => void;
  handleSwapClipboard: () => void;
  handleTieChange: (val: boolean) => void;
  handleTupletShortcut: (actual: number) => void;
  hasNotationSelection: boolean;
  isConductorStage: boolean;
  isEditMode: boolean;
  isEngraveMode: boolean;
  isFullMeasureSelection: boolean;
  isPlaying: boolean | undefined;
  lastEnteredRef: RefObject<{ entered: NoteSelection; cursor: NoteSelection } | null>;
  layout: ScoreLayout;
  layoutConfig: LayoutConfig;
  moveCursorTo: (target: NoteSelection, fromMeasureIndex?: number) => void;
  onDownloadPDF: (() => void) | undefined;
  onPlay: ((startMeasure?: number) => void) | undefined;
  onResetZoom: () => void;
  onStop: (() => void) | undefined;
  onUpdateScore: ((newScore: Score) => void) | undefined;
  onZoomIn: () => void;
  onZoomOut: () => void;
  reportIfDurationRefused: (
    updated: Score | undefined,
    expected: { duration?: Duration; dotCount?: number },
  ) => void;
  requirePremium: (feature: string, action?: () => void) => void;
  score: Score;
  scrollToMeasure: (measureIndex: number, hiddenMovementIndex?: number) => void;
  selectedMarking: MarkingSelection | null;
  selection: NoteSelection[];
  selectionAnchorRef: RefObject<NoteSelection | null>;
  setActiveVoice: Dispatch<SetStateAction<number>>;
  setGhostNote: Dispatch<
    SetStateAction<{
      partIndex: number;
      staffIndex: number;
      measureIndex: number;
      noteIndex: number;
      voiceIndex: number;
      pitch: Pitch;
    } | null>
  >;
  setIsFullMeasureSelection: Dispatch<SetStateAction<boolean>>;
  setIsGoToBarOpen: Dispatch<SetStateAction<boolean>>;
  setIsKeyDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsShortcutsDialogOpen: Dispatch<SetStateAction<boolean>>;
  setIsTimeDialogOpen: Dispatch<SetStateAction<boolean>>;
  setSelectedMarking: Dispatch<SetStateAction<MarkingSelection | null>>;
  setSelectedRoadmap: Dispatch<SetStateAction<SelectedRoadmap | null>>;
  setSelection: Dispatch<SetStateAction<NoteSelection[]>>;
  setToolState: Dispatch<SetStateAction<ToolState>>;
  singlePartIndex: number | undefined;
  toggleEngraveMode: (next?: boolean) => void;
  toolState: ToolState;
  viewMode: ViewMode;
}

export function useScoreKeyboardShortcuts({
  activeProfile,
  advancedPalette,
  applyBulkUpdate,
  audioPlayer,
  clipboardRef,
  currentPage,
  currentVisibleMeasure,
  deleteSelectedMarking,
  enterDrumPiece,
  entryTargetOverrideRef,
  fretDigitRef,
  handleAccidentalChange,
  handleAddLyrics,
  handleArticulationChange,
  handleBowingChange,
  handleCopy,
  handleCrossStaffMove,
  handleCrossStaffReset,
  handleCut,
  handleDeleteSelection,
  handleDottedChangeWithFeedback,
  handleFilterSelection,
  handleOpenQuickEntry,
  handleOrnamentChange,
  handlePaste,
  handlePasteAtSpeed,
  handlePlayInternal,
  handleRemoveRange,
  handleRepeatSelection,
  handleSelectAll,
  handleSelectSimilar,
  handleSlurChange,
  handleStartChordEntry,
  handleSwapClipboard,
  handleTieChange,
  handleTupletShortcut,
  hasNotationSelection,
  isConductorStage,
  isEditMode,
  isEngraveMode,
  isFullMeasureSelection,
  isPlaying,
  lastEnteredRef,
  layout,
  layoutConfig,
  moveCursorTo,
  onDownloadPDF,
  onPlay,
  onResetZoom,
  onStop,
  onUpdateScore,
  onZoomIn,
  onZoomOut,
  reportIfDurationRefused,
  requirePremium,
  score,
  scrollToMeasure,
  selectedMarking,
  selection,
  selectionAnchorRef,
  setActiveVoice,
  setGhostNote,
  setIsFullMeasureSelection,
  setIsGoToBarOpen,
  setIsKeyDialogOpen,
  setIsShortcutsDialogOpen,
  setIsTimeDialogOpen,
  setSelectedMarking,
  setSelectedRoadmap,
  setSelection,
  setToolState,
  singlePartIndex,
  toggleEngraveMode,
  toolState,
  viewMode,
}: UseScoreKeyboardShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if typing in input (except special cases handled by input itself)
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.target instanceof HTMLElement && e.target.isContentEditable) return;

      // A dialog or menu owns the keyboard while it is open. Its focus trap can leave
      // focus on the dialog's own container rather than a field, and letters typed
      // there used to fall through and re-pitch the selected note behind it.
      if (e.target instanceof Element && e.target.closest('.MuiModal-root')) return;
      if (document.querySelector('.MuiModal-root:not(.MuiModal-hidden)')) return;

      // In Conductor Stage / Maestro view mode, keyboard input belongs exclusively to conductor downbeats/gestures
      if (isConductorStage) return;

      const isCmd = e.metaKey || e.ctrlKey;

      if (isCmd && !e.shiftKey && !e.altKey && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        trackEditorAction('engrave_mode_toggle', 'keyboard_shortcut');
        toggleEngraveMode();
        return;
      }

      if (
        isEngraveMode &&
        !isCmd &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight') &&
        selectedMarking &&
        onUpdateScore
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.25;
        const dxSp = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dySp = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const anchor = selectedMarking.start;

        if (selectedMarking.kind === 'beam') {
          const ns = getNoteFromScore(score, anchor);
          const prev = ns?.beamOverride ?? {};
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withBeamOverride({
                ...prev,
                leftDy: Number(((prev.leftDy ?? 0) + dySp).toFixed(3)),
                rightDy: Number(((prev.rightDy ?? 0) + dySp).toFixed(3)),
                flat: false,
              }),
            ),
          );
        } else if (selectedMarking.kind === 'stem') {
          const ns = getNoteFromScore(score, anchor);
          const prev = ns?.stemLengthDelta ?? 0;
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withStemLengthDelta(Number((prev - dySp).toFixed(3))),
            ),
          );
        } else if (selectedMarking.kind === 'slur') {
          const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
          const ns = getNoteFromScore(score, anchor);
          const activeSlur =
            ns?.slurs?.find((s) => (s.number ?? 1) === slurNum && s.placement === 'start') ??
            ns?.slur;
          const prev = activeSlur?.bezierOffsets ?? {};
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withSlurBezierOffsets(slurNum, {
                ...prev,
                cp1Dx: Number(((prev.cp1Dx ?? 0) + dxSp).toFixed(3)),
                cp1Dy: Number(((prev.cp1Dy ?? 0) + dySp).toFixed(3)),
                cp2Dx: Number(((prev.cp2Dx ?? 0) + dxSp).toFixed(3)),
                cp2Dy: Number(((prev.cp2Dy ?? 0) + dySp).toFixed(3)),
              }),
            ),
          );
        } else if (selectedMarking.kind === 'tie') {
          const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
          const ns = getNoteFromScore(score, anchor);
          const targetNote = ns?.notes[tieIdx] ?? ns?.notes[0];
          const activeTie = targetNote?.tieSpans?.find((t) => t.placement === 'start');
          const prev = activeTie?.bezierOffsets ?? {};
          onUpdateScore(
            updateNoteInScore(score, { ...anchor, pitchIndex: tieIdx }, (n) =>
              n.withTieBezierOffsets(
                {
                  ...prev,
                  cp1Dx: Number(((prev.cp1Dx ?? 0) + dxSp).toFixed(3)),
                  cp1Dy: Number(((prev.cp1Dy ?? 0) + dySp).toFixed(3)),
                  cp2Dx: Number(((prev.cp2Dx ?? 0) + dxSp).toFixed(3)),
                  cp2Dy: Number(((prev.cp2Dy ?? 0) + dySp).toFixed(3)),
                },
                tieIdx,
              ),
            ),
          );
        } else if (BAR_KINDS.has(selectedMarking.kind) || anchor.noteIndex < 0) {
          const prev = score.measureMetadata[anchor.measureIndex]?.markingOffsets?.[
            selectedMarking.kind
          ] ?? {
            dx: 0,
            dy: 0,
          };
          onUpdateScore(
            score.withMeasureMarkingOffset(anchor.measureIndex, selectedMarking.kind, {
              dx: Number((prev.dx + dxSp).toFixed(3)),
              dy: Number((prev.dy + dySp).toFixed(3)),
            }),
          );
        } else {
          const ns = getNoteFromScore(score, anchor);
          const key =
            selectedMarking.detail !== undefined
              ? `${selectedMarking.kind}:${selectedMarking.detail}`
              : selectedMarking.kind;
          const prev = ns?.markingOffsets?.[key] ??
            ns?.markingOffsets?.[selectedMarking.kind] ?? { dx: 0, dy: 0 };
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) =>
              n.withMarkingOffset(key, {
                dx: Number((prev.dx + dxSp).toFixed(3)),
                dy: Number((prev.dy + dySp).toFixed(3)),
              }),
            ),
          );
        }
        return;
      }

      if (
        isEngraveMode &&
        e.altKey &&
        !isCmd &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        !selectedMarking &&
        selection.length > 0 &&
        onUpdateScore
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.25;
        const dxSp = e.key === 'ArrowLeft' ? -step : step;
        let nextScore = score;
        const seenCols = new Set<string>();

        for (const sel of selection) {
          const onsetKey = String(sel.noteIndex);
          const colId = `${sel.measureIndex}:${onsetKey}`;
          if (seenCols.has(colId)) continue;
          seenCols.add(colId);
          nextScore.parts.forEach((part, pIdx) => {
            part.staves.forEach((staff, sIdx) => {
              const m = staff.measures[sel.measureIndex];
              if (!m) return;
              const prevVal = m.columnSpacingOverrides?.[onsetKey] ?? 0;
              nextScore = nextScore.replaceMeasure(
                pIdx,
                sIdx,
                sel.measureIndex,
                m.withColumnSpacingOverride(onsetKey, Number((prevVal + dxSp).toFixed(3))),
              );
            });
          });
        }
        onUpdateScore(nextScore);
        return;
      }

      // Alt+Up / Alt+Down outside Engrave Mode jumps between staves (e.g. Treble ↔ Bass)
      // at the same measure and beat onset, matching Dorico's grand-staff navigation.
      if (
        !isEngraveMode &&
        e.altKey &&
        !isCmd &&
        !e.shiftKey &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !selectedMarking
      ) {
        const allStaves: { partIndex: number; staffIndex: number }[] = [];
        score.parts.forEach((part, partIndex) => {
          part.staves.forEach((staff, staffIndex) => {
            if (!staff.isMirror) allStaves.push({ partIndex, staffIndex });
          });
        });
        if (allStaves.length > 1) {
          e.preventDefault();
          const from = selection[0] ?? {
            partIndex: allStaves[0].partIndex,
            staffIndex: allStaves[0].staffIndex,
            measureIndex: currentVisibleMeasure,
            noteIndex: 0,
            voiceIndex: 0,
          };
          const curIdx = allStaves.findIndex(
            (st) => st.partIndex === from.partIndex && st.staffIndex === from.staffIndex,
          );
          const safeCur = curIdx >= 0 ? curIdx : 0;
          const dir = e.key === 'ArrowUp' ? -1 : 1;
          const nextIdx = Math.max(0, Math.min(allStaves.length - 1, safeCur + dir));

          if (nextIdx !== safeCur) {
            const target = allStaves[nextIdx];
            const fromMeasure =
              score.parts[from.partIndex]?.staves[from.staffIndex]?.measures[from.measureIndex];
            const onset = fromMeasure
              ? fromMeasure.getNoteOffset(from.voiceIndex ?? 0, from.noteIndex)
              : 0;
            const targetMeasure =
              score.parts[target.partIndex]?.staves[target.staffIndex]?.measures[from.measureIndex];
            const targetVoice = targetMeasure?.getVoice(0) ?? [];
            let bestNoteIdx = 0;
            let bestDiff = Infinity;
            let acc = 0;

            for (let i = 0; i < targetVoice.length; i++) {
              const diff = Math.abs(acc - onset);

              if (diff < bestDiff) {
                bestDiff = diff;
                bestNoteIdx = i;
              }
              acc += targetVoice[i].getDurationValue();
            }
            setIsFullMeasureSelection(false);
            setSelection([
              {
                partIndex: target.partIndex,
                staffIndex: target.staffIndex,
                measureIndex: from.measureIndex,
                noteIndex: bestNoteIdx,
                voiceIndex: 0,
              },
            ]);
          }
          return;
        }
      }

      if (
        isEngraveMode &&
        e.altKey &&
        !isCmd &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !selectedMarking &&
        selection.length > 0 &&
        onUpdateScore
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.25;
        const dyScreenSp = e.key === 'ArrowUp' ? -step : step;
        let nextScore = score;

        for (const sel of selection) {
          const ns = getNoteFromScore(nextScore, sel);
          if (!ns || ns.isRest) continue;
          const page = layout?.pages[currentPage];
          const staffLayout = page?.systemLayouts
            .flatMap((s) => s.staffLayouts)
            .find(
              (st) =>
                st.partIndex === sel.partIndex &&
                st.staffIndex === sel.staffIndex &&
                st.measureLayouts.some((m) => m.measureIndex === sel.measureIndex),
            );
          const measureLayout = staffLayout?.measureLayouts.find(
            (m) => m.measureIndex === sel.measureIndex,
          );
          const noteLayout = measureLayout
            ? getAllMeasureNoteLayouts(measureLayout).find(
                (nl) =>
                  nl.noteIndex === sel.noteIndex && (nl.voiceIndex || 0) === (sel.voiceIndex || 0),
              )
            : undefined;
          const stemUp = noteLayout ? noteLayout.stemDirection === 'up' : true;
          const deltaLen = stemUp ? -dyScreenSp : dyScreenSp;
          const prevDelta = ns.stemLengthDelta ?? 0;
          nextScore = updateNoteInScore(nextScore, sel, (n) =>
            n.withStemLengthDelta(Number((prevDelta + deltaLen).toFixed(3))),
          );
        }
        onUpdateScore(nextScore);
        return;
      }

      if (
        isEngraveMode &&
        !isCmd &&
        !e.altKey &&
        (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'r' || e.key === 'R') &&
        !selectedMarking &&
        selection.length > 0 &&
        onUpdateScore
      ) {
        e.preventDefault();
        let nextScore = score;

        for (const sel of selection) {
          const onsetKey = String(sel.noteIndex);
          nextScore = updateNoteInScore(nextScore, sel, (n) => n.resetEngraveOverrides());
          nextScore.parts.forEach((part, pIdx) => {
            part.staves.forEach((staff, sIdx) => {
              const m = staff.measures[sel.measureIndex];
              if (!m) return;
              nextScore = nextScore.replaceMeasure(
                pIdx,
                sIdx,
                sel.measureIndex,
                isFullMeasureSelection
                  ? m.withColumnSpacingOverrides(undefined)
                  : m.withColumnSpacingOverride(onsetKey, undefined),
              );
            });
          });
        }
        onUpdateScore(nextScore);
        return;
      }

      if (
        isEngraveMode &&
        !isCmd &&
        !e.altKey &&
        (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'r' || e.key === 'R') &&
        selectedMarking &&
        onUpdateScore
      ) {
        e.preventDefault();
        const anchor = selectedMarking.start;

        if (selectedMarking.kind === 'beam') {
          onUpdateScore(updateNoteInScore(score, anchor, (n) => n.withBeamOverride(undefined)));
          return;
        }
        if (selectedMarking.kind === 'stem') {
          onUpdateScore(updateNoteInScore(score, anchor, (n) => n.withStemLengthDelta(undefined)));
          return;
        }
        if (selectedMarking.kind === 'slur') {
          const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
          onUpdateScore(
            updateNoteInScore(score, anchor, (n) => n.withSlurBezierOffsets(slurNum, undefined)),
          );
          return;
        }
        if (selectedMarking.kind === 'tie') {
          const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
          onUpdateScore(
            updateNoteInScore(score, { ...anchor, pitchIndex: tieIdx }, (n) =>
              n.withTieBezierOffsets(undefined, tieIdx),
            ),
          );
          return;
        }
        if (BAR_KINDS.has(selectedMarking.kind) || anchor.noteIndex < 0) {
          onUpdateScore(
            score.withMeasureMarkingOffset(anchor.measureIndex, selectedMarking.kind, undefined),
          );
          return;
        }

        const key =
          selectedMarking.detail !== undefined
            ? `${selectedMarking.kind}:${selectedMarking.detail}`
            : selectedMarking.kind;
        onUpdateScore(
          updateNoteInScore(score, anchor, (n) =>
            n.withMarkingOffset(key, undefined).withMarkingOffset(selectedMarking.kind, undefined),
          ),
        );
        return;
      }

      // Undo, redo and save belong to the application shell so that they keep
      // working in the piano-roll and kids views. Handling them here as well is
      // what used to make one Cmd+Z pop two entries off the history.
      if ((RESERVED_KEY_STRINGS as readonly string[]).includes(buildKeyString(e))) return;

      // When a notation element is selected, pressing up or down arrow should never scroll the page
      if (hasNotationSelection && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
      }

      const action = resolveKeyEvent(e, activeProfile, { advancedPalette });
      const special = action?.type === 'special' ? action.value : null;

      // Straight after a note is typed the cursor has moved past it, but these keys still
      // mean that note: point the edit at it for the length of this key press.
      const editsTypedNote =
        special === 'pitch-up' ||
        special === 'pitch-down' ||
        special === 'enharmonic' ||
        !!special?.startsWith('interval-') ||
        action?.type === 'accidental' ||
        action?.type === 'articulation' ||
        action?.type === 'ornament' ||
        action?.type === 'bowing';
      const typedNote = isEditMode && editsTypedNote ? lastEnteredRef.current : null;

      if (
        typedNote &&
        selection.length === 1 &&
        sameNotePosition(selection[0], typedNote.cursor) &&
        getNoteFromScore(score, typedNote.entered)?.isRest === false
      ) {
        entryTargetOverrideRef.current = [typedNote.entered];
        queueMicrotask(() => {
          entryTargetOverrideRef.current = null;
        });
      }

      // "?" opens the shortcut list — the usual key for it, and the only way in
      // for the standalone viewer and embeds, where the host has no settings
      // dialog to offer the button from.
      if (special === 'shortcuts-dialog') {
        e.preventDefault();
        trackEditorAction('shortcuts_dialog', 'keyboard_shortcut');
        setIsShortcutsDialogOpen(true);
      } else if (
        special === 'previous-bar' ||
        special === 'next-bar' ||
        special === 'score-start' ||
        special === 'score-end'
      ) {
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        // With nothing selected, start from the bar in view on the top staff.
        const sorted =
          selection.length > 0
            ? sortSelection(selection)
            : [
                {
                  partIndex: 0,
                  staffIndex: 0,
                  measureIndex: currentVisibleMeasure,
                  noteIndex: 0,
                  voiceIndex: 0,
                },
              ];
        const backwards = special === 'previous-bar' || special === 'score-start';
        const from = backwards ? sorted[0] : sorted[sorted.length - 1];
        const target =
          special === 'previous-bar'
            ? previousBar(score, from)
            : special === 'next-bar'
              ? nextBar(score, from)
              : special === 'score-start'
                ? scoreStart(score, from)
                : scoreEnd(score, from);
        moveCursorTo(target, from.measureIndex);
      } else if (special === 'extend-bar-left' || special === 'extend-bar-right') {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        const extended = extendSelectionByBar(
          score,
          sortSelection(selection),
          selectionAnchorRef.current,
          special === 'extend-bar-right',
        );
        if (!extended) return;
        selectionAnchorRef.current = extended.anchor;
        setIsFullMeasureSelection(false);
        setSelection(extended.selection);
      } else if (special === 'go-to-bar') {
        e.preventDefault();
        trackEditorAction('go_to_bar', 'keyboard_shortcut');
        setIsGoToBarOpen(true);
      } else if (special === 'paste-half' || special === 'paste-double') {
        if (!isEditMode || !clipboardRef.current) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        handlePasteAtSpeed(special === 'paste-half' ? 'half' : 'double');
      } else if (
        special === 'filter-voice-1' ||
        special === 'filter-voice-2' ||
        special === 'filter-voice-3' ||
        special === 'filter-voice-4'
      ) {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        const filterIdx =
          special === 'filter-voice-1'
            ? 0
            : special === 'filter-voice-2'
              ? 1
              : special === 'filter-voice-3'
                ? 2
                : 3;
        handleFilterSelection(filterIdx);
      } else if (special === 'remove-range' && !isFullMeasureSelection) {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('remove_range', 'keyboard_shortcut');
        handleRemoveRange();
      } else if (special?.startsWith('tuplet-')) {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        handleTupletShortcut(Number(special.slice('tuplet-'.length)));
      } else if (special?.startsWith('interval-')) {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(special, 'keyboard_shortcut');
        trackNoteEntry('keyboard_shortcut', 'chord');
        const interval = Number(special.slice('interval-'.length));
        const targets = entryTargetOverrideRef.current ?? selection;
        const updated = applyBulkUpdate((currScore, sel) =>
          updateNoteInScore(currScore, sel, (n) =>
            addIntervalAbove(n, interval, currScore.getKeySignatureAt(sel.measureIndex)),
          ),
        );
        const added = updated && getNoteFromScore(updated, targets[0]);
        const top = added && topPitch(added);
        if (top) audioPlayer?.playPitch(top, 500, updated.parts[targets[0].partIndex]?.instrument);
      } else if (
        isEditMode &&
        !isCmd &&
        e.shiftKey &&
        (e.key === 'T' ||
          e.key === 'K' ||
          e.key === 'M' ||
          ((e.key === 'D' || e.key === 'C') &&
            (e.altKey || isFullMeasureSelection || selection.length !== 1)))
      ) {
        e.preventDefault();
        const k = e.key.toUpperCase();
        const mode: QuickEntryMode =
          k === 'T'
            ? 'time'
            : k === 'K'
              ? 'key'
              : k === 'M'
                ? 'tempo'
                : k === 'D'
                  ? 'dynamic'
                  : 'clef';
        handleOpenQuickEntry(mode);
        return;
      } else if (isCmd && e.shiftKey && (e.key === 'k' || e.key === 'K')) {
        if (!isEditMode) return;
        e.preventDefault();
        trackEditorAction('chordSymbol', 'keyboard_shortcut');
        handleStartChordEntry();
      } else if (isCmd && e.shiftKey && !e.altKey && (e.key === 'x' || e.key === 'X')) {
        // MuseScore's Swap with clipboard.
        if (!isEditMode || !clipboardRef.current || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('swap_clipboard', 'keyboard_shortcut');
        handleSwapClipboard();
      } else if (isCmd && e.shiftKey && (e.key === 'a' || e.key === 'A')) {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('select_similar', 'keyboard_shortcut');
        handleSelectSimilar();
      } else if (isCmd && e.key === 'k') {
        e.preventDefault();
        trackEditorAction('keySignature', 'keyboard_shortcut');
        setIsKeyDialogOpen(true);
      } else if (isCmd && e.key === 'm') {
        e.preventDefault();
        trackEditorAction('timeSignature', 'keyboard_shortcut');
        setIsTimeDialogOpen(true);
      } else if (isCmd && e.key === 'l') {
        e.preventDefault();
        trackEditorAction('lyrics', 'keyboard_shortcut');
        handleAddLyrics();
      } else if (isCmd && e.key === 'o') {
        e.preventDefault();
        trackEditorAction('open_file', 'keyboard_shortcut');
        // Opens the file picker the toolbar keeps hidden in the DOM.
        document.querySelector<HTMLInputElement>('input[type="file"]')?.click();
      } else if (isCmd && e.key === 'p') {
        e.preventDefault();
        trackEditorAction('export_pdf', 'keyboard_shortcut');
        trackDownload('pdf');
        onDownloadPDF?.();
      } else if (isCmd && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        trackEditorAction('zoomIn', 'keyboard_shortcut');
        onZoomIn();
      } else if (isCmd && e.key === '-') {
        e.preventDefault();
        trackEditorAction('zoomOut', 'keyboard_shortcut');
        onZoomOut();
      } else if (isCmd && e.key === '0') {
        e.preventDefault();
        trackEditorAction('zoomReset', 'keyboard_shortcut');
        onResetZoom();
      } else if (isCmd && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        trackEditorAction('select_all', 'keyboard_shortcut');
        handleSelectAll();
        return;
      } else if (isCmd && e.key === 'c') {
        if (selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('copy', 'keyboard_shortcut');
        handleCopy();
      } else if (isCmd && e.key === 'x') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('cut', 'keyboard_shortcut');
        handleCut();
      } else if (isCmd && e.key === 'v') {
        if (!isEditMode || !clipboardRef.current) return;
        e.preventDefault();
        trackEditorAction('paste', 'keyboard_shortcut');
        handlePaste();
      } else if (special === 'repeat-selection' && isEditMode && selection.length > 0) {
        e.preventDefault();
        trackEditorAction('repeat', 'keyboard_shortcut');
        handleRepeatSelection();
        return;
      } else if (
        layoutConfig.scoreType === 'chordChart' &&
        isFullMeasureSelection &&
        selection.length === 1 &&
        !isCmd &&
        !e.altKey
      ) {
        // Chord Chart mode: typing builds up the chord symbol on the selected measure
        // directly (instead of triggering note-entry shortcuts like durations/articulations),
        // and Enter advances to the next measure so users can type a whole chart in one pass.
        const sel = selection[0];

        if (e.key === 'Enter') {
          e.preventDefault();
          const staff = score.parts[sel.partIndex]?.staves[sel.staffIndex];
          const nextMeasureIndex = sel.measureIndex + 1;

          if (staff && nextMeasureIndex < staff.measures.length) {
            setSelection([{ ...sel, measureIndex: nextMeasureIndex, noteIndex: 0, voiceIndex: 0 }]);
            setIsFullMeasureSelection(true);
          }
          return;
        }

        if (e.key === 'Escape') {
          e.preventDefault();
          setSelection([]);
          setIsFullMeasureSelection(false);
          return;
        }

        if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault();
          const current = getNoteAt(score, sel)?.chord || '';
          const updated = current.slice(0, -1);
          applyBulkUpdate((currScore, s) =>
            updateNoteInScore(currScore, s, (n) => n.withChord(updated || undefined)),
          );
          return;
        }

        if (e.key.length === 1 && e.key !== ' ') {
          e.preventDefault();
          const current = getNoteAt(score, sel)?.chord || '';
          applyBulkUpdate((currScore, s) =>
            updateNoteInScore(currScore, s, (n) => n.withChord(current + e.key)),
          );
          return;
        }
      } else if (special === 'clear-selection') {
        e.preventDefault();
        setSelection([]);
        setIsFullMeasureSelection(false);
        setSelectedMarking(null);
        setSelectedRoadmap(null);
        setGhostNote(null);
        if (toolState.isRepitchMode) {
          setToolState((prev) => ({ ...prev, isRepitchMode: false }));
        }
        return;
      } else if (special === 'system-break' || special === 'page-break') {
        if (!isEditMode || !onUpdateScore || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction(
          special === 'page-break' ? 'pageBreak' : 'systemBreak',
          'keyboard_shortcut',
        );

        const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex)));
        let newScore = score;

        for (const mIdx of measureIndices) {
          const firstSel = selection.find((s) => s.measureIndex === mIdx);
          if (!firstSel) continue;

          if (singlePartIndex !== undefined) {
            const existingOverride = newScore.parts[singlePartIndex]?.layoutOverrides?.[mIdx];
            const currentSys =
              existingOverride?.systemBreak ?? Boolean(newScore.measureMetadata[mIdx]?.systemBreak);
            const currentPage =
              existingOverride?.pageBreak ?? Boolean(newScore.measureMetadata[mIdx]?.pageBreak);
            newScore = newScore.withPartLayoutOverride(
              singlePartIndex,
              mIdx,
              special === 'page-break' ? { pageBreak: !currentPage } : { systemBreak: !currentSys },
            );
          } else {
            const toggleSys = !newScore.measureMetadata[mIdx]?.systemBreak;
            const togglePage = !newScore.measureMetadata[mIdx]?.pageBreak;

            newScore = newScore.withMeasureMetadata(
              mIdx,
              special === 'page-break' ? { pageBreak: togglePage } : { systemBreak: toggleSys },
            );
          }
        }
        onUpdateScore(newScore);
      } else if (special === 'delete' || special === 'remove-range') {
        // On whole bars, removing the range and deleting are the same: the bars go.
        // In Engrave Mode, Delete/Backspace resets engraving overrides (handled above), never deletes notes/bars.
        if (!isEditMode || isEngraveMode || !onUpdateScore) return;

        if (deleteSelectedMarking()) {
          e.preventDefault();
          trackEditorAction('delete_marking', 'keyboard_shortcut');
          return;
        }

        if (isFullMeasureSelection && selection.length > 0) {
          e.preventDefault();
          trackEditorAction('removeMeasure', 'keyboard_shortcut');
          // Double-click / Vertical measure selection: remove whole measure from score across staves
          const measureIndices = Array.from(new Set(selection.map((s) => s.measureIndex))).sort(
            (a, b) => b - a,
          );

          let newScore = score;

          for (const mIdx of measureIndices) {
            newScore = newScore.deleteMeasure(mIdx);
          }

          onUpdateScore(newScore);
          // Land on the bar that moved up into the gap, or the new last bar.
          const base = sortSelection(selection)[0];
          const measureCount =
            newScore.parts[base.partIndex]?.staves[base.staffIndex]?.measures.length ?? 0;
          setSelection(
            measureCount > 0
              ? [
                  {
                    ...base,
                    measureIndex: Math.min(
                      measureIndices[measureIndices.length - 1],
                      measureCount - 1,
                    ),
                    noteIndex: 0,
                    voiceIndex: 0,
                    pitchIndex: undefined,
                  },
                ]
              : [],
          );
          setIsFullMeasureSelection(false);
          return;
        }

        if (selection.length > 0) {
          e.preventDefault();
          trackEditorAction('delete', 'keyboard_shortcut');
          handleDeleteSelection();
        }
      } else if (
        isEditMode &&
        e.shiftKey &&
        /^Digit[1-9]$/.test(e.code) &&
        isTabSelection(score, selection)
      ) {
        // Durations keep working on tablature, one modifier away — Shift is read from the
        // physical key because Shift+1 arrives as "!" on most layouts.
        e.preventDefault();
        const durationsMap: Record<string, Duration> = {
          Digit1: Duration.Whole,
          Digit2: Duration.Half,
          Digit3: Duration.Quarter,
          Digit4: Duration.Eighth,
          Digit5: Duration.Sixteenth,
          Digit6: Duration.ThirtySecond,
          Digit7: Duration.SixtyFourth,
          Digit8: Duration.OneHundredTwentyEighth,
          Digit9: Duration.TwoHundredFiftySixth,
        };
        const dur = durationsMap[e.code];
        trackEditorAction(`duration:${dur}`, 'keyboard_shortcut');
        setToolState((prev) => ({ ...prev, duration: dur as unknown as NoteDuration }));

        if (selection.length > 0) {
          const updated = applyBulkUpdate((currScore, sel) => {
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              dur,
              note.dotCount,
              sel.voiceIndex || 0,
              !!layoutConfig.isFreeStyle,
            );
          });
          reportIfDurationRefused(updated, { duration: dur });
        }
      } else if (isEditMode && e.key === ';' && isTabSelection(score, selection)) {
        // Tablature gives 0 to the open string, so rests move to ";" as in MuseScore.
        e.preventDefault();
        trackEditorAction('rest', 'keyboard_shortcut');
        trackNoteEntry('keyboard_shortcut', 'rest');
        applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const cleanScore = removeSlursForNote(currScore, sel);
          return cleanScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            note.withRest(!note.notes[0]?.isRest).withoutTab(),
            sel.voiceIndex || 0,
          );
        });
      } else if (
        isEditMode &&
        /^[0-9]$/.test(e.key) &&
        !e.shiftKey &&
        isTabSelection(score, selection)
      ) {
        // On tablature a bare digit is a fret number, the way every tab editor works.
        // Durations move to Shift+digit, and 0 stops meaning "toggle rest" here because an
        // open string is far and away the more common thing to type.
        e.preventDefault();
        trackNoteEntry('keyboard_shortcut', 'note');
        const digit = parseInt(e.key, 10);

        applyBulkUpdate((currScore, sel) => {
          const context = getTabContext(currScore, sel);
          if (!context) return currScore;
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;

          const { fret, buffer } = accumulateFretDigit(digit, sel, fretDigitRef.current);
          fretDigitRef.current = buffer;

          const string = clampString(currentString(note, sel), context.stringCount);
          const voiced = note.notes[0]?.isRest ? note.withRest(false) : note;

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            voiced.withTab(fret, string, sel.pitchIndex, context.tuning, context.capo),
            sel.voiceIndex || 0,
          );
        });
      } else if (isEditMode && action?.type === 'duration') {
        e.preventDefault();
        const dur = action.value;
        trackEditorAction(`duration:${dur}`, 'keyboard_shortcut');
        setToolState((prev) => ({ ...prev, duration: dur as unknown as NoteDuration }));

        if (selection.length > 0) {
          const updated = applyBulkUpdate((currScore, sel) => {
            const part = currScore.parts[sel.partIndex];
            if (!part) return currScore;
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              dur,
              note.dotCount,
              sel.voiceIndex || 0,
              !!layoutConfig.isFreeStyle,
            );
          });
          reportIfDurationRefused(updated, { duration: dur });
        }
      } else if (isEditMode && special === 'rest-mode') {
        e.preventDefault();
        trackEditorAction('rest', 'keyboard_shortcut');
        const newVal = !toolState.isRest;
        if (newVal) trackNoteEntry('keyboard_shortcut', 'rest');
        setToolState((prev) => ({ ...prev, isRest: newVal }));
        if (selection.length > 0) {
          applyBulkUpdate((currScore, sel) => {
            const part = currScore.parts[sel.partIndex];
            if (!part) return currScore;
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;

            const cleanScore = newVal ? removeSlursForNote(currScore, sel) : currScore;
            const newNote = note.withRest(newVal);
            return cleanScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              newNote,
              sel.voiceIndex || 0,
            );
          });
        }
      } else if (isEditMode && special === 'toggle-dot') {
        e.preventDefault();
        trackEditorAction('dot', 'keyboard_shortcut');
        handleDottedChangeWithFeedback(toolState.dotCount ? 0 : 1);
      } else if (isEditMode && special === 'enharmonic') {
        e.preventDefault();
        trackEditorAction('enharmonic', 'keyboard_shortcut');
        if (selection.length > 0) {
          applyBulkUpdate((currScore, sel) => {
            return updateNoteInScore(currScore, sel, (n, pitchIndex) =>
              n.toggleEnharmonic(pitchIndex),
            );
          });
        }
      } else if (special === 'pitch-up') {
        if (!isEditMode || isEngraveMode) return;
        e.preventDefault();
        trackNoteEntry('keyboard_shortcut', 'pitch_change');

        // On a drum staff a semitone means nothing: the arrow steps the hit to the next drum
        // up the kit instead — snare to cross-stick, ride to its bell, hi-hat to open hi-hat.
        const drumTargets = entryTargetOverrideRef.current ?? selection;
        const drumPart =
          drumTargets.length > 0 ? kitPiecesForPart(score, drumTargets[0].partIndex) : undefined;

        if (drumPart) {
          let stepped = score;
          let heard: number | undefined;

          for (const sel of drumTargets) {
            const pieces = kitPiecesForPart(stepped, sel.partIndex);
            const note = getNoteFromScore(stepped, sel);
            const moved = pieces && note && stepDrum(note, pieces, 'up', sel.pitchIndex);
            if (!moved) continue;
            stepped = stepped.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              moved,
              sel.voiceIndex || 0,
            );
            heard = moved.notes[sel.pitchIndex ?? 0]?.unpitched;
          }
          if (stepped !== score) {
            onUpdateScore?.(stepped);
            if (heard !== undefined) audioPlayer?.playDrum(heard);
          }
          return;
        }

        // Transpose Up
        const isShift = e.shiftKey;
        const isCtrlOrCmd = e.ctrlKey || e.metaKey;

        applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const staff = currScore.parts[sel.partIndex]?.staves[sel.staffIndex];
          if (!staff) return currScore;

          if (staff.clef === Clef.Tab) {
            const context = getTabContext(currScore, sel);
            if (!context) return currScore;
            const targetIndex =
              sel.pitchIndex !== undefined &&
              sel.pitchIndex >= 0 &&
              sel.pitchIndex < note.notes.length
                ? sel.pitchIndex
                : 0;
            const targetNote = note.notes[targetIndex];

            if (e.altKey && isShift) {
              // Alt+Shift nudges the fret itself, and the pitch follows it.
              const newFret = Math.max(0, (targetNote.fret ?? 0) + 1);
              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(
                  newFret,
                  targetNote.string ?? 1,
                  targetIndex,
                  context.tuning,
                  context.capo,
                ),
                sel.voiceIndex || 0,
              );
            }

            if (isCtrlOrCmd) {
              // Move the note to the neighbouring string without changing what it sounds.
              // Strings are numbered from the top down, so going up the staff means a
              // lower string number.
              const nextString = clampString((targetNote.string ?? 1) + -1, context.stringCount);
              if (nextString === targetNote.string) return currScore;
              const midi = targetNote.pitch?.midiNumber;
              if (midi === undefined) return currScore;
              const open = openStringMidi(context.tuning, nextString, context.capo);
              const newFret = open === null ? -1 : midi - open;
              // Refuse rather than invent: the pitch simply is not on that string.
              if (newFret < 0 || newFret > DEFAULT_MAX_FRET) return currScore;

              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(newFret, nextString, targetIndex, context.tuning, context.capo),
                sel.voiceIndex || 0,
              );
            }

            // Plain arrows change the pitch, exactly as on a pitched staff, and the fret
            // is re-derived so the number under the player's eye matches the sound.
            const moved = isShift
              ? note.transpose(1, sel.pitchIndex)
              : note.transposeDiatonic(1, sel.pitchIndex);

            return currScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              moved.withTabFromPitch(context.tuning, context.capo, targetNote.fret),
              sel.voiceIndex || 0,
            );
          }

          let transposed: NoteSet;

          if (isCtrlOrCmd) {
            transposed = note.transposeOctave(1, sel.pitchIndex);
          } else if (isShift) {
            transposed = note.transpose(1, sel.pitchIndex);
          } else {
            transposed = note.transposeDiatonic(1, sel.pitchIndex);
          }

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            transposed,
            sel.voiceIndex || 0,
          );
        });

        // Play feedback (only for one)
        const heard = entryTargetOverrideRef.current ?? selection;

        if (audioPlayer && heard.length > 0) {
          const last = heard[heard.length - 1];
          const note = getNoteFromScore(score, last);

          if (note) {
            const targetNote =
              last.pitchIndex !== undefined &&
              last.pitchIndex >= 0 &&
              last.pitchIndex < note.notes.length
                ? note.notes[last.pitchIndex]
                : note.notes[0];
            let playPitch: Pitch | undefined;
            if (isCtrlOrCmd) playPitch = targetNote.transposeOctave(1).pitch;
            else if (isShift) playPitch = targetNote.transpose(1).pitch;
            else playPitch = targetNote.transposeDiatonic(1).pitch;

            if (playPitch)
              audioPlayer.playPitch(playPitch, undefined, score.parts[last.partIndex]?.instrument);
          }
        }
      } else if (special === 'pitch-down') {
        if (!isEditMode || isEngraveMode) return;
        e.preventDefault();
        trackNoteEntry('keyboard_shortcut', 'pitch_change');

        // On a drum staff a semitone means nothing: the arrow steps the hit to the next drum
        // down the kit instead — snare to cross-stick, ride to its bell, hi-hat to open hi-hat.
        const drumTargets = entryTargetOverrideRef.current ?? selection;
        const drumPart =
          drumTargets.length > 0 ? kitPiecesForPart(score, drumTargets[0].partIndex) : undefined;

        if (drumPart) {
          let stepped = score;
          let heard: number | undefined;

          for (const sel of drumTargets) {
            const pieces = kitPiecesForPart(stepped, sel.partIndex);
            const note = getNoteFromScore(stepped, sel);
            const moved = pieces && note && stepDrum(note, pieces, 'down', sel.pitchIndex);
            if (!moved) continue;
            stepped = stepped.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              moved,
              sel.voiceIndex || 0,
            );
            heard = moved.notes[sel.pitchIndex ?? 0]?.unpitched;
          }
          if (stepped !== score) {
            onUpdateScore?.(stepped);
            if (heard !== undefined) audioPlayer?.playDrum(heard);
          }
          return;
        }

        // Transpose Down
        const isShift = e.shiftKey;
        const isCtrlOrCmd = e.ctrlKey || e.metaKey;

        applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const staff = currScore.parts[sel.partIndex]?.staves[sel.staffIndex];
          if (!staff) return currScore;

          if (staff.clef === Clef.Tab) {
            const context = getTabContext(currScore, sel);
            if (!context) return currScore;
            const targetIndex =
              sel.pitchIndex !== undefined &&
              sel.pitchIndex >= 0 &&
              sel.pitchIndex < note.notes.length
                ? sel.pitchIndex
                : 0;
            const targetNote = note.notes[targetIndex];

            if (e.altKey && isShift) {
              // Alt+Shift nudges the fret itself, and the pitch follows it.
              const newFret = Math.max(0, (targetNote.fret ?? 0) - 1);
              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(
                  newFret,
                  targetNote.string ?? 1,
                  targetIndex,
                  context.tuning,
                  context.capo,
                ),
                sel.voiceIndex || 0,
              );
            }

            if (isCtrlOrCmd) {
              // Move the note to the neighbouring string without changing what it sounds.
              // Strings are numbered from the top down, so going down the staff means a
              // higher string number.
              const nextString = clampString((targetNote.string ?? 1) + 1, context.stringCount);
              if (nextString === targetNote.string) return currScore;
              const midi = targetNote.pitch?.midiNumber;
              if (midi === undefined) return currScore;
              const open = openStringMidi(context.tuning, nextString, context.capo);
              const newFret = open === null ? -1 : midi - open;
              // Refuse rather than invent: the pitch simply is not on that string.
              if (newFret < 0 || newFret > DEFAULT_MAX_FRET) return currScore;

              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withTab(newFret, nextString, targetIndex, context.tuning, context.capo),
                sel.voiceIndex || 0,
              );
            }

            // Plain arrows change the pitch, exactly as on a pitched staff, and the fret
            // is re-derived so the number under the player's eye matches the sound.
            const moved = isShift
              ? note.transpose(-1, sel.pitchIndex)
              : note.transposeDiatonic(-1, sel.pitchIndex);

            return currScore.replaceNote(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              moved.withTabFromPitch(context.tuning, context.capo, targetNote.fret),
              sel.voiceIndex || 0,
            );
          }

          let transposed: NoteSet;

          if (isCtrlOrCmd) {
            transposed = note.transposeOctave(-1, sel.pitchIndex);
          } else if (isShift) {
            transposed = note.transpose(-1, sel.pitchIndex);
          } else {
            transposed = note.transposeDiatonic(-1, sel.pitchIndex);
          }

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            transposed,
            sel.voiceIndex || 0,
          );
        });

        const heard = entryTargetOverrideRef.current ?? selection;

        if (audioPlayer && heard.length > 0) {
          const last = heard[heard.length - 1];
          const note = getNoteFromScore(score, last);

          if (note) {
            const targetNote =
              last.pitchIndex !== undefined &&
              last.pitchIndex >= 0 &&
              last.pitchIndex < note.notes.length
                ? note.notes[last.pitchIndex]
                : note.notes[0];
            let playPitch: Pitch | undefined;
            if (isCtrlOrCmd) playPitch = targetNote.transposeOctave(-1).pitch;
            else if (isShift) playPitch = targetNote.transpose(-1).pitch;
            else playPitch = targetNote.transposeDiatonic(-1).pitch;

            if (playPitch)
              audioPlayer.playPitch(playPitch, undefined, score.parts[last.partIndex]?.instrument);
          }
        }
      } else if (special === 'move-right') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();

        // From a range, step on from its far end rather than from inside it.
        const baseSel = isFullMeasureSelection
          ? selection[0]
          : sortSelection(selection)[selection.length - 1];

        if (isFullMeasureSelection) {
          setIsFullMeasureSelection(false);
        }

        const part = score.parts[baseSel.partIndex];
        const staff = part?.staves[baseSel.staffIndex];
        if (!staff) return;

        const measure = staff.measures[baseSel.measureIndex];
        const vIdx = baseSel.voiceIndex || 0;
        const voice = measure?.getVoice(vIdx) || [];

        let nextSel: NoteSelection;

        if (baseSel.noteIndex < voice.length - 1) {
          nextSel = { ...baseSel, noteIndex: baseSel.noteIndex + 1 };
        } else if (baseSel.measureIndex < staff.measures.length - 1) {
          const nextMeasure = staff.measures[baseSel.measureIndex + 1];
          const nextVIdx = nextMeasure?.getVoice(vIdx)?.length ? vIdx : 0;
          nextSel = {
            ...baseSel,
            measureIndex: baseSel.measureIndex + 1,
            noteIndex: 0,
            voiceIndex: nextVIdx,
          };
        } else {
          nextSel = { ...baseSel };
        }
        setSelection([nextSel]);
        playSelectedNote(score, nextSel, audioPlayer);
      } else if (special === 'move-left') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();

        const baseSel = isFullMeasureSelection ? selection[0] : sortSelection(selection)[0];

        if (isFullMeasureSelection) {
          setIsFullMeasureSelection(false);
        }

        const part = score.parts[baseSel.partIndex];
        const staff = part?.staves[baseSel.staffIndex];
        if (!staff) return;

        let prevSel: NoteSelection;

        if (baseSel.noteIndex > 0) {
          prevSel = { ...baseSel, noteIndex: baseSel.noteIndex - 1 };
        } else if (baseSel.measureIndex > 0) {
          const prevMeasure = staff.measures[baseSel.measureIndex - 1];
          const vIdx = baseSel.voiceIndex || 0;
          const prevVIdx = prevMeasure?.getVoice(vIdx)?.length ? vIdx : 0;
          const prevVoice = prevMeasure?.getVoice(prevVIdx) || [];
          prevSel = {
            ...baseSel,
            measureIndex: baseSel.measureIndex - 1,
            noteIndex: Math.max(0, prevVoice.length - 1),
            voiceIndex: prevVIdx,
          };
        } else {
          prevSel = { ...baseSel };
        }
        setSelection([prevSel]);
        playSelectedNote(score, prevSel, audioPlayer);
      } else if (!isCmd && !e.altKey && /^[a-gA-G]$/.test(e.key)) {
        if (!isEditMode || !onUpdateScore) return;
        e.preventDefault();

        // On a drum staff the letters name drums, not pitches: A hi-hat, B bass drum, C crash,
        // D snare, E ride, F floor tom, G high tom — and on a single-instrument line, any letter
        // is that instrument.
        const drumPieces =
          selection.length === 1 ? kitPiecesForPart(score, selection[0].partIndex) : undefined;

        if (drumPieces) {
          const piece = kitPieceForKey(drumPieces, e.key);

          if (piece && enterDrumPiece(piece, e.shiftKey)) {
            trackNoteEntry('keyboard_shortcut', e.shiftKey ? 'chord' : 'note');
          }
          return;
        }

        const noteName = e.key.toUpperCase();
        // Shift+letter stacks a pitch onto the note under the cursor instead of
        // replacing it, which is how chords are typed in MuseScore and Dorico.
        const addToChord = e.shiftKey;

        if (addToChord && selection.length === 1) {
          const target = chordEntryTarget(score, selection[0]);
          const chord = target && getNoteFromScore(score, target);
          const top = chord && topPitch(chord);

          // With nothing to stack onto — a rest at the start of the voice — the letter is
          // entered as a plain note below.
          if (target && top) {
            const newPitch = pitchForLetter(
              noteName,
              top,
              'above',
              score.getKeySignatureAt(target.measureIndex),
            );
            audioPlayer?.playPitch(newPitch, 500, score.parts[target.partIndex]?.instrument);
            const stacked = updateNoteInScore(score, target, (n) =>
              n.withNotes([...n.notes, new Note(n.duration, newPitch, false, n.dotCount)]),
            );
            const pitchIndex = getNoteFromScore(stacked, target)?.notes.findIndex(
              (n) => n.pitch?.midiNumber === newPitch.midiNumber,
            );
            onUpdateScore(stacked);
            trackNoteEntry('keyboard_shortcut', 'chord');
            lastEnteredRef.current = {
              entered: { ...target, pitchIndex: pitchIndex !== -1 ? pitchIndex : undefined },
              cursor: selection[0],
            };
            return;
          }
        }

        // The common case — typing onto the cursor rest — goes in at the chosen duration and,
        // when it outlasts the bar, is tied over the barline instead of being cut short.
        const cursorSel = selection.length === 1 ? selection[0] : null;
        const cursorNote = cursorSel && getNoteFromScore(score, cursorSel);

        // Re-pitch mode (MuseScore-style): overwrite the selected note's pitch while
        // preserving its exact duration, dots, ties, and markings, then jump to the
        // next pitched note in the same voice.
        if (toolState.isRepitchMode && !addToChord && cursorSel && cursorNote && !cursorNote.isRest) {
          const rawPitch = pitchForLetter(
            noteName,
            letterEntryReference(score, cursorSel),
            'nearest',
            score.getKeySignatureAt(cursorSel.measureIndex),
          );
          const repitched = toolState.accidental
            ? cursorNote.withPitch(rawPitch).applyAccidental(toolState.accidental)
            : cursorNote.withPitch(rawPitch);
          const soundPitch = repitched.notes[0]?.pitch ?? rawPitch;
          audioPlayer?.playPitch(soundPitch, 500, score.parts[cursorSel.partIndex]?.instrument);

          const nextScore = updateNoteInScore(score, cursorSel, () => repitched);
          onUpdateScore(nextScore);
          trackNoteEntry('keyboard_shortcut', 'pitch_change');

          // Advance to the next non-rest note in the same part/staff/voice.
          const staff = nextScore.parts[cursorSel.partIndex]?.staves[cursorSel.staffIndex];
          const vIdx = cursorSel.voiceIndex || 0;
          let nextSel: NoteSelection | null = null;

          if (staff) {
            outer: for (let mIdx = cursorSel.measureIndex; mIdx < staff.measures.length; mIdx++) {
              const voiceNotes = staff.measures[mIdx].getVoice(vIdx) ?? [];
              const startIdx = mIdx === cursorSel.measureIndex ? cursorSel.noteIndex + 1 : 0;

              for (let nIdx = startIdx; nIdx < voiceNotes.length; nIdx++) {
                if (!voiceNotes[nIdx].isRest) {
                  nextSel = {
                    partIndex: cursorSel.partIndex,
                    staffIndex: cursorSel.staffIndex,
                    measureIndex: mIdx,
                    noteIndex: nIdx,
                    voiceIndex: vIdx,
                  };
                  break outer;
                }
              }
            }
          }
          if (nextSel) {
            setSelection([nextSel]);
          }
          return;
        }

        if (cursorSel && cursorNote?.isRest && !toolState.isInsertMode) {
          const rawPitch = pitchForLetter(
            noteName,
            letterEntryReference(score, cursorSel),
            'nearest',
            score.getKeySignatureAt(cursorSel.measureIndex),
          );
          // Only a chosen accidental replaces the key's: applying "none" would turn the F♯ that
          // D major gives an F into F♮.
          const pitchedNote = toolState.accidental
            ? cursorNote.withPitch(rawPitch).applyAccidental(toolState.accidental)
            : cursorNote.withPitch(rawPitch);
          const soundPitch = pitchedNote.notes[0]?.pitch ?? rawPitch;
          audioPlayer?.playPitch(soundPitch, 500, score.parts[cursorSel.partIndex]?.instrument);

          const result = enterNote(
            score,
            cursorSel,
            pitchedNote,
            toolState.duration as Duration,
            toolState.dotCount,
            { tieOverBarline: !layoutConfig.isFreeStyle },
          );
          onUpdateScore(result.score);
          trackNoteEntry('keyboard_shortcut', 'note');
          setSelection([result.cursor]);
          lastEnteredRef.current = { entered: result.entered, cursor: result.cursor };
          return;
        }

        const updatedScore = applyBulkUpdate(
          (currScore, sel) => {
            const note = getNoteFromScore(currScore, sel);
            if (!note) return currScore;
            const vIdx = sel.voiceIndex || 0;

            // A stacked letter goes above the chord's top note; otherwise the octave is
            // the one nearest the previous note, so typing up a scale keeps going up.
            const chordTop = addToChord && !note.isRest ? topPitch(note) : undefined;
            const keySignature = currScore.getKeySignatureAt(sel.measureIndex);
            const rawPitch = chordTop
              ? pitchForLetter(noteName, chordTop, 'above', keySignature)
              : pitchForLetter(
                  noteName,
                  letterEntryReference(currScore, sel),
                  'nearest',
                  keySignature,
                );

            const accidental = toolState.accidental || undefined;
            const soundPitch = accidental
              ? rawPitch.withAlter(alterForAccidental(accidental))
              : rawPitch;

            // Play the new pitch
            audioPlayer?.playPitch(soundPitch, 500, currScore.parts[sel.partIndex]?.instrument);

            if (addToChord && !note.isRest) {
              const plainChordNote = new Note(note.duration, rawPitch, false, note.dotCount);
              const chordNote = accidental
                ? plainChordNote.applyAccidental(accidental)
                : plainChordNote;
              const soundMidi = chordNote.pitch?.midiNumber ?? soundPitch.midiNumber;
              const alreadyPresent = note.notes.some(
                (n) => n.pitch && n.pitch.midiNumber === soundMidi,
              );
              if (alreadyPresent) return currScore;

              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                note.withNotes([...note.notes, chordNote]),
                vIdx,
              );
            }

            // withPitch handles setting isRest=false
            let newNote = accidental
              ? note.withPitch(rawPitch).applyAccidental(accidental)
              : note.withPitch(rawPitch);

            // A rest takes the chosen duration, cut to what is left of the bar.
            if (note.isRest) {
              const measure =
                currScore.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
              const ts = currScore.getTimeSignatureAt(sel.measureIndex);
              const toolDuration = toolState.duration as Duration;

              if (measure) {
                const remaining =
                  (ts.beats * 4) / ts.beatType - measure.getNoteOffset(vIdx, sel.noteIndex);
                const requestedVal = calculateDurationValue(toolDuration, toolState.dotCount);

                if (requestedVal > remaining + 0.001) {
                  const parts = decomposeDuration(remaining);

                  if (parts.length > 0) {
                    newNote = newNote.withDuration(parts[0].duration, parts[0].dotCount);
                  }
                } else {
                  newNote = newNote.withDuration(toolDuration, toolState.dotCount);
                }
              }
            }

            if (toolState.isInsertMode) {
              return currScore.insertNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                newNote,
                vIdx,
                !layoutConfig.isFreeStyle,
              );
            } else {
              return currScore.replaceNote(
                sel.partIndex,
                sel.staffIndex,
                sel.measureIndex,
                sel.noteIndex,
                newNote,
                vIdx,
              );
            }
          },
          false,
          false,
        );

        if (!updatedScore) return;
        let finalScore = updatedScore;

        // Move the cursor on, keeping the note just typed as the target of arrows.
        if (!addToChord && selection.length === 1) {
          const next = nextEntrySlot(updatedScore, selection[0]);
          finalScore = next.score;
          setSelection([next.sel]);
          lastEnteredRef.current = { entered: selection[0], cursor: next.sel };
        }
        onUpdateScore(finalScore);
        trackNoteEntry('keyboard_shortcut', addToChord ? 'chord' : 'note');
      } else if (special === 'duration-up') {
        if (!isEditMode) return;
        e.preventDefault();
        trackEditorAction('duration-up', 'keyboard_shortcut');
        // Duration up
        let requestedDuration: Duration | undefined;
        const updated = applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const vIdx = sel.voiceIndex || 0;

          const order = [
            ...(advancedPalette
              ? [
                  Duration.TwoHundredFiftySixth,
                  Duration.OneHundredTwentyEighth,
                  Duration.SixtyFourth,
                  Duration.ThirtySecond,
                ]
              : []),
            Duration.Sixteenth,
            Duration.Eighth,
            Duration.Quarter,
            Duration.Half,
            Duration.Whole,
            Duration.Breve,
            ...(advancedPalette ? [Duration.Longa] : []),
          ];
          const idx = order.indexOf(note.duration);

          if (idx < order.length - 1) {
            const newDur = order[idx + 1];

            if (sel === selection[0]) {
              requestedDuration = newDur;
              setToolState((prev) => ({ ...prev, duration: newDur as NoteDuration }));
            }
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              newDur,
              note.dotCount,
              vIdx,
              !!layoutConfig.isFreeStyle,
            );
          }
          return currScore;
        });
        if (requestedDuration) reportIfDurationRefused(updated, { duration: requestedDuration });
      } else if (special === 'duration-down') {
        if (!isEditMode) return;
        e.preventDefault();
        trackEditorAction('duration-down', 'keyboard_shortcut');
        // Duration down
        let requestedDuration: Duration | undefined;
        const updated = applyBulkUpdate((currScore, sel) => {
          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const vIdx = sel.voiceIndex || 0;

          const order = [
            ...(advancedPalette
              ? [
                  Duration.TwoHundredFiftySixth,
                  Duration.OneHundredTwentyEighth,
                  Duration.SixtyFourth,
                  Duration.ThirtySecond,
                ]
              : []),
            Duration.Sixteenth,
            Duration.Eighth,
            Duration.Quarter,
            Duration.Half,
            Duration.Whole,
            Duration.Breve,
            ...(advancedPalette ? [Duration.Longa] : []),
          ];
          const idx = order.indexOf(note.duration);

          if (idx > 0) {
            const newDur = order[idx - 1];

            if (sel === selection[0]) {
              requestedDuration = newDur;
              setToolState((prev) => ({ ...prev, duration: newDur as NoteDuration }));
            }
            return currScore.changeNoteDuration(
              sel.partIndex,
              sel.staffIndex,
              sel.measureIndex,
              sel.noteIndex,
              newDur,
              note.dotCount,
              vIdx,
              !!layoutConfig.isFreeStyle,
            );
          }
          return currScore;
        });
        if (requestedDuration) reportIfDurationRefused(updated, { duration: requestedDuration });
      } else if (isEditMode && action?.type === 'accidental') {
        e.preventDefault();
        trackEditorAction(`accidental:${action.value ?? 'none'}`, 'keyboard_shortcut');
        handleAccidentalChange(action.value);
      } else if (isEditMode && action?.type === 'articulation') {
        e.preventDefault();
        trackEditorAction(`articulation:${action.value}`, 'keyboard_shortcut');
        handleArticulationChange(toolState.articulation === action.value ? null : action.value);
      } else if (isEditMode && action?.type === 'ornament') {
        e.preventDefault();
        trackEditorAction(`ornament:${action.value}`, 'keyboard_shortcut');
        handleOrnamentChange(toolState.ornament === action.value ? null : action.value);
      } else if (isEditMode && action?.type === 'bowing') {
        e.preventDefault();
        trackEditorAction(`bowing:${action.value}`, 'keyboard_shortcut');
        handleBowingChange(toolState.bowing === action.value ? null : action.value);
      } else if (isEditMode && special === 'slur') {
        e.preventDefault();
        trackEditorAction('slur', 'keyboard_shortcut');
        handleSlurChange(!toolState.isSlurred);
      } else if (isEditMode && special === 'tie') {
        e.preventDefault();
        trackEditorAction('tie', 'keyboard_shortcut');
        handleTieChange(!toolState.tie);
      } else if (isEditMode && special === 'flip') {
        e.preventDefault();
        trackEditorAction('flipDirection', 'keyboard_shortcut');
        if (selectedMarking?.kind === 'slur' && onUpdateScore) {
          const slurNum = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 1;
          onUpdateScore(
            updateNoteInScore(score, selectedMarking.start, (n) => {
              const slurs = n.slurs?.length ? n.slurs : n.slur ? [n.slur] : [];
              return n.withSlurs(
                slurs.map((s) =>
                  (s.number ?? 1) === slurNum && s.placement === 'start'
                    ? { ...s, direction: s.direction === 'down' ? 'up' : 'down' }
                    : s,
                ),
              );
            }),
          );
        } else if (selectedMarking?.kind === 'tie' && onUpdateScore) {
          const tieIdx = typeof selectedMarking.detail === 'number' ? selectedMarking.detail : 0;
          onUpdateScore(
            updateNoteInScore(score, { ...selectedMarking.start, pitchIndex: tieIdx }, (n) => {
              const target = n.notes[tieIdx] ?? n.notes[0];
              if (!target) return n;
              const currentDir = target.tieSpans?.find((t) => t.placement === 'start')?.direction;
              const nextDir: 'up' | 'down' = currentDir === 'down' ? 'up' : 'down';
              return new NoteSet(
                n.notes.map((note, idx) => (idx === tieIdx ? note.withTieDirection(nextDir) : note)),
              );
            }),
          );
        } else if (selection.length > 0 && onUpdateScore) {
          applyBulkUpdate((currScore, sel) =>
            updateNoteInScore(currScore, sel, (n) => {
              if (n.isRest) return n;
              const current = n.stemDirection;
              let next: StemDirection;

              if (current === StemDirection.Up) next = StemDirection.Down;
              else if (current === StemDirection.Down) next = StemDirection.Up;
              else {
                const midi = n.notes[0]?.pitch?.midiNumber ?? 71;
                next = midi >= 71 ? StemDirection.Up : StemDirection.Down;
              }
              return n.withStemDirection(next);
            }),
          );
        }
      } else if (isEditMode && special === 'toggle-repitch') {
        e.preventDefault();
        trackEditorAction('repitchMode', 'keyboard_shortcut');
        setToolState((prev) => ({
          ...prev,
          isRepitchMode: !prev.isRepitchMode,
          isInsertMode: !prev.isRepitchMode ? false : prev.isInsertMode,
        }));
      } else if (isEditMode && special === 'cross-staff-up') {
        e.preventDefault();
        trackEditorAction('cross_staff_up', 'keyboard_shortcut');
        requirePremium('Cross-staff notation', () => handleCrossStaffMove('up'));
      } else if (isEditMode && special === 'cross-staff-down') {
        e.preventDefault();
        trackEditorAction('cross_staff_down', 'keyboard_shortcut');
        requirePremium('Cross-staff notation', () => handleCrossStaffMove('down'));
      } else if (isEditMode && special === 'cross-staff-reset') {
        e.preventDefault();
        trackEditorAction('cross_staff_reset', 'keyboard_shortcut');
        handleCrossStaffReset();
      } else if (special === 'select-extend-left' || special === 'select-extend-right') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();

        const extended = extendSelection(
          score,
          selection,
          selectionAnchorRef.current,
          special === 'select-extend-right',
        );
        if (!extended) return;
        selectionAnchorRef.current = extended.anchor;
        setIsFullMeasureSelection(false);
        setSelection(extended.selection);
        const edge =
          extended.selection.length > 0 && sameNotePosition(extended.anchor, extended.selection[0])
            ? extended.selection[extended.selection.length - 1]
            : extended.selection[0];
        if (edge) playSelectedNote(score, edge, audioPlayer);
      } else if (special === 'navigate-up' || special === 'navigate-down') {
        // Step between the voices of a measure and then between staves, so a
        // grand staff or a divisi part is reachable without the mouse.
        if (!isEditMode || selection.length !== 1) return;
        e.preventDefault();

        const sel = selection[0];
        const delta = special === 'navigate-up' ? -1 : 1;
        const measure =
          score.parts[sel.partIndex]?.staves[sel.staffIndex]?.measures[sel.measureIndex];
        if (!measure) return;

        const vIdx = sel.voiceIndex || 0;
        const orderedVoices: { voiceIndex: number; voice: NoteSet[] }[] = [
          ...(measure.ossiaVoices ?? []).map((voice, idx) => ({
            voiceIndex: OSSIA_VOICE_OFFSET + idx,
            voice,
          })),
          ...measure.voices.map((voice, idx) => ({
            voiceIndex: idx,
            voice,
          })),
          ...(measure.divisiVoices ?? []).map((voice, idx) => ({
            voiceIndex: DIVISI_VOICE_OFFSET + idx,
            voice,
          })),
        ].filter((entry) => entry.voice && entry.voice.length > 0);

        const currentOrderIdx = orderedVoices.findIndex((entry) => entry.voiceIndex === vIdx);
        const siblingEntry =
          currentOrderIdx !== -1 ? orderedVoices[currentOrderIdx + delta] : undefined;

        if (siblingEntry) {
          const nextSel: NoteSelection = {
            ...sel,
            voiceIndex: siblingEntry.voiceIndex,
            noteIndex: Math.min(sel.noteIndex, siblingEntry.voice.length - 1),
            pitchIndex: undefined,
          };
          setSelection([nextSel]);
          playSelectedNote(score, nextSel, audioPlayer);
          if (siblingEntry.voiceIndex < OSSIA_VOICE_OFFSET) {
            setActiveVoice(siblingEntry.voiceIndex);
          }
          return;
        }

        // No neighbouring voice, so cross to the next staff of this part and, past
        // its edge, to the adjacent part.
        let partIndex = sel.partIndex;
        let staffIndex = sel.staffIndex + delta;

        while (partIndex >= 0 && partIndex < score.parts.length) {
          const staves = score.parts[partIndex].staves;

          if (staffIndex >= 0 && staffIndex < staves.length) {
            const target = staves[staffIndex].measures[sel.measureIndex];
            const targetVoiceIndex =
              delta < 0 && target?.divisiVoices && target.divisiVoices.length > 0
                ? DIVISI_VOICE_OFFSET + target.divisiVoices.length - 1
                : 0;
            const targetVoice = target?.getVoice(targetVoiceIndex) || [];

            if (targetVoice.length > 0) {
              const nextSel: NoteSelection = {
                ...sel,
                partIndex,
                staffIndex,
                voiceIndex: targetVoiceIndex,
                noteIndex: Math.min(sel.noteIndex, targetVoice.length - 1),
                pitchIndex: undefined,
              };
              setSelection([nextSel]);
              playSelectedNote(score, nextSel, audioPlayer);
              setActiveVoice(0);
            }
            return;
          }

          partIndex += delta;
          if (partIndex < 0 || partIndex >= score.parts.length) return;
          const nextStaves = score.parts[partIndex].staves;
          staffIndex = delta > 0 ? 0 : nextStaves.length - 1;
        }
      } else if (e.shiftKey && e.code === 'Digit3') {
        if (!isEditMode || selection.length === 0) return;
        e.preventDefault();
        trackEditorAction('tuplet-3', 'keyboard_shortcut');

        // Sort selection to determine order
        const sortedSel = [...selection].sort((a, b) => {
          if (a.partIndex !== b.partIndex) return a.partIndex - b.partIndex;
          if (a.staffIndex !== b.staffIndex) return a.staffIndex - b.staffIndex;
          if (a.measureIndex !== b.measureIndex) return a.measureIndex - b.measureIndex;
          return a.noteIndex - b.noteIndex;
        });

        // Determine add/remove based on first note
        const firstSel = sortedSel[0];
        const firstNote = getNoteFromScore(score, firstSel);
        const shouldRemove = !!firstNote?.tuplet;

        applyBulkUpdate((currScore, sel) => {
          // Find position in sorted selection
          const idx = sortedSel.findIndex(
            (s) =>
              s.partIndex === sel.partIndex &&
              s.staffIndex === sel.staffIndex &&
              s.measureIndex === sel.measureIndex &&
              s.noteIndex === sel.noteIndex &&
              s.voiceIndex === sel.voiceIndex,
          );

          let type: 'start' | 'middle' | 'stop' = 'middle';
          if (idx === 0) type = 'start';
          if (idx === sortedSel.length - 1) type = 'stop';
          if (sortedSel.length === 1) type = 'start';

          const note = getNoteFromScore(currScore, sel);
          if (!note) return currScore;
          const vIdx = sel.voiceIndex || 0;

          const newNote = shouldRemove
            ? note.withTuplet(undefined)
            : note.withTuplet({ actual: 3, normal: 2, type });

          return currScore.replaceNote(
            sel.partIndex,
            sel.staffIndex,
            sel.measureIndex,
            sel.noteIndex,
            newNote,
            vIdx,
            !layoutConfig.isFreeStyle,
          );
        });
      } else if (special === 'play-pause') {
        e.preventDefault();
        trackEditorAction('play_pause', 'keyboard_shortcut');
        if (isPlaying) {
          onStop?.();
        } else {
          handlePlayInternal();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selection,
    score,
    onUpdateScore,
    isEditMode,
    isPlaying,
    onPlay,
    onStop,
    audioPlayer,
    isFullMeasureSelection,
    hasNotationSelection,
    advancedPalette,
    activeProfile,
    toolState,
    deleteSelectedMarking,
    isConductorStage,
    viewMode,
    scrollToMeasure,
    currentVisibleMeasure,
    enterDrumPiece,
  ]);
}
