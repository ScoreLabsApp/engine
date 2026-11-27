import React from 'react';

import { BarlineStyle } from '../../../models/types';
import { Accidental, Articulation, Duration, Dynamic } from '../../../models/types';
import { MarkingSelection } from '../../../rendering/Markings';
import { NoteSelection } from '../../hooks/types';

export interface ContextMenuPosition {
  x: number;
  y: number;
}

export type ContextMenuTarget =
  | { type: 'note'; note: NoteSelection }
  | { type: 'rest'; note: NoteSelection }
  | { type: 'range'; selection: NoteSelection[] }
  | { type: 'measures'; measureIndex: number }
  | { type: 'marking'; marking: MarkingSelection; title?: string }
  | { type: 'score' };

export interface ContextMenuState {
  position: ContextMenuPosition;
  target: ContextMenuTarget;
}

export interface ContextMenuItemSpec {
  id: string;
  label: string;
  icon?: React.ReactNode;
  shortcut?: string;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  dividerAfter?: boolean;
  subItems?: ContextMenuItemSpec[];
}

export interface ScoreContextMenuActions {
  // Playback
  onPlay?: (startMeasure?: number) => void;
  onPause?: () => void;
  isPlaying?: boolean;

  // Edit mode
  isEditMode?: boolean;
  onToggleEditMode?: () => void;

  // Duration
  onDurationChange?: (duration: Duration) => void;
  onDottedChange?: (dots: number) => void;
  dotCount?: number;
  onRestModeChange?: (isRest: boolean) => void;
  onOpenTupletDialog?: () => void;

  // Pitch & Accidentals
  onAccidentalChange?: (accidental: Accidental | null) => void;
  onEnharmonic?: () => void;
  onOctaveShift?: (semitones: number) => void;
  onTranspose?: () => void;

  // Articulations & Dynamics
  onArticulationChange?: (art: Articulation | null) => void;
  onFermataChange?: () => void;
  onDynamicChange?: (dyn: Dynamic | null) => void;

  // Voice & Stem & Lines
  onVoiceChange?: (voice: number) => void;
  activeVoice?: number;
  onStemDirectionChange?: (dir: 'up' | 'down' | null) => void;
  selectedStemDirection?: string | null;
  onTieChange?: (tied: boolean) => void;
  isTied?: boolean;
  onSlurChange?: (slurred: boolean) => void;
  isSlurred?: boolean;
  onAddChordSymbol?: () => void;
  onAddLyrics?: () => void;

  // Clipboard
  onCut?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onPasteHalf?: () => void;
  onPasteDouble?: () => void;
  onSwapClipboard?: () => void;
  hasClipboardContent?: boolean;
  onDelete?: () => void;
  onRepeatSelection?: () => void;
  onSelectAll?: () => void;

  // Measure operations
  onAddMeasureBefore?: () => void;
  onAddMeasureAfter?: () => void;
  onRemoveMeasure?: () => void;
  onAddTimeSignature?: () => void;
  onAddKeySignature?: () => void;
  onAddClef?: () => void;
  onAddTempo?: () => void;
  onSetBarlineStyle?: (style: BarlineStyle) => void;
  onSelectMeasure?: (measureIndex: number) => void;

  // AI & Analysis
  onHarmonize?: () => void;
  onChordify?: () => void;

  // Marking
  onEditMarking?: () => void;
  canEditMarking?: boolean;
  onDeleteMarking?: () => void;

  // Score dialogs & view
  onScoreInfo?: () => void;
  onInstruments?: () => void;
  onPageSetup?: () => void;
  onScoreLayout?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onResetZoom?: () => void;
}

export interface ScoreContextMenuProps {
  contextMenu: ContextMenuState | null;
  onClose: () => void;
  actions: ScoreContextMenuActions;
}
