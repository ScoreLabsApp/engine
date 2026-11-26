import { SxProps, Theme } from '@mui/material';
import type { MusicBlock } from '@scorelabs/core/types/MusicBlock';

import { AudioPlayer, TrackedNote } from '../../../audio/AudioPlayer';
import type { LayoutConfig } from '../../../layouts/LayoutConfig';
import { Score } from '../../../models/Score';
import type { ScoreView } from '../../../models/Score';
import {
  Accidental,
  Arpeggio,
  Articulation,
  BarlineStyle,
  BeamFan,
  Bend,
  Bowing,
  CourtesyAccidentalMode,
  FermataShape,
  GlissandoType,
  HairpinType,
  Harmonic,
  KitPiece,
  Language,
  Duration as NoteDuration,
  NoteheadDisplay,
  NoteheadShape,
  Ornament,
  OttavaType,
  ReverbLevel,
  Slide,
  ViewMode,
} from '../../../models/types';
import type { ViewerTranslationKey } from '../../i18n/translations/en';
import type { PaletteItemConfig } from './PaletteConfig';

export type SelectedHarmonic = { type: unknown } | null;
export type SelectedBend = { alter: number } | null;

export interface NoteInputToolbarProps {
  selectedDuration: NoteDuration;
  onDurationChange: (duration: NoteDuration) => void;
  isRestMode: boolean;
  onRestModeChange: (isRest: boolean) => void;
  selectedAccidental: Accidental | null;
  onAccidentalChange: (accidental: Accidental | null) => void;
  isCautionaryAccidental?: boolean;
  onCautionaryAccidentalChange?: (enabled: boolean) => void;
  selectedArticulation: Articulation | null;
  onArticulationChange: (articulation: Articulation | null) => void;
  /**
   * Writes a fermata of a given shape, or clears it when the selection already has that one.
   * The plain round fermata stays on `onArticulationChange`; this is only for the three that
   * say how long the hold is.
   */
  onFermataShapeChange?: (shape: FermataShape | null) => void;
  /** Draws the selected beam group as a fan, or takes the fan off it. */
  /** Asks for the line's words, then writes it across the selection. */
  /** Which courtesy accidentals the score prints (`RUL-A1`). */
  courtesyAccidentalMode?: CourtesyAccidentalMode;
  onCourtesyAccidentalModeChange?: (mode: CourtesyAccidentalMode) => void;
  /** Whether empty bars are shown as multi-bar rests (`RUL-M1`). */
  isGroupingMultiRests?: boolean;
  onGroupMultiRestsChange?: (on: boolean) => void;
  /** Break every beam but the first before the selected note (`RUL-B1`). */
  canBreakSecondaryBeam?: boolean;
  isSecondaryBeamBreak?: boolean;
  onSecondaryBeamBreakChange?: (on: boolean) => void;
  /** Rewrite the selected bars so each note shows the beat (`RUL-N1`). */
  onRegroupRhythm?: () => void;
  /** Draw the selected hairpin to or from silence (`RUL-H1`). */
  canHairpinNiente?: boolean;
  isHairpinNiente?: boolean;
  onHairpinNienteChange?: (on: boolean) => void;
  /** Frees the selected bar from the meter, or puts it back under it. */
  onUnmeteredChange?: (unmetered: boolean) => void;
  isUnmetered?: boolean;
  onAddBracketLine?: (kind: 'bracket' | 'dashes') => void;
  /** Whether the selection spans the two notes a line needs to run between. */
  canAddBracketLine?: boolean;
  onBeamFanChange?: (fan: BeamFan | null) => void;
  /** The fan already on the selected group, if it has one. */
  selectedBeamFan?: BeamFan | null;
  /** Whether the selection sits in a beam group at all — a fan has nothing to describe if not. */
  canBeamFan?: boolean;
  /** Whether the selected rest carries a stemlet (*Behind Bars* pp. 160–161). */
  isStemlet?: boolean;
  onStemletChange?: (stemlet: boolean) => void;
  /** Whether the selected beam group uses French beaming (*Behind Bars* p. 19). */
  isFrenchBeam?: boolean;
  onFrenchBeamChange?: (frenchBeam: boolean) => void;
  /** Whether the selected note/group carries a nested outer tuplet (*Behind Bars* pp. 203–208). */
  isNestedTuplet?: boolean;
  onNestedTupletChange?: (enabled: boolean) => void;
  /** Whether the selected beamed group crosses the barline (*Behind Bars* pp. 161–163). */
  isCrossBarlineBeam?: boolean;
  onCrossBarlineBeamChange?: (enabled: boolean) => void;
  /** The shape of the fermata on the current selection, if it carries one. */
  selectedFermataShape?: FermataShape | null;
  selectedDynamic: string | null;
  onDynamicChange: (dynamic: string | null) => void;
  hidePlayback?: boolean;
  onlyPlayback?: boolean;
  isMultiMeasureRest?: boolean;
  onMultiMeasureRestChange?: (active: boolean) => void;
  roadmapDirections?: string[];
  onAddRoadmapDirection?: (direction: string) => void;
  /** Whether the selected measure is displayed as rhythm slashes. */
  isSlashNotation?: boolean;
  onSlashNotationChange?: () => void;
  /** Measure-repeat count on the selected measure, for the repeat-bar toggles. */
  currentMeasureRepeat?: number;
  /** Applies or clears a measure-repeat sign covering N bars. */
  onMeasureRepeatChange?: (bars: number) => void;
  /** Barline style of the selected measure, so the Barlines palette can show which is active. */
  currentBarlineStyle?: BarlineStyle;
  /** Whether the selected measure's right barline carries a fermata (`RUL-BL-FERM`). */
  hasBarlineFermata?: boolean;
  onBarlineFermataChange?: (enabled: boolean) => void;
  /** Whether repeat barlines carry angled wings (*Behind Bars* p. 232). */
  hasWingedRepeats?: boolean;
  onWingedRepeatsChange?: (enabled: boolean) => void;
  /** Whether barlines run only between staves (*Mensurstrich*, *Behind Bars* p. 221). */
  hasMensurstrich?: boolean;
  onMensurstrichChange?: (enabled: boolean) => void;
  /** Whether the active measure carries an alternating / dual time signature (*Behind Bars* pp. 172–174). */
  hasAlternatingTimeSignature?: boolean;
  onAlternatingTimeSignatureToggle?: (enabled: boolean) => void;
  /** Whether an Ambitus pitch-range indicator is displayed before the first system (*Behind Bars* p. 574). */
  hasAmbitus?: boolean;
  onAmbitusToggle?: (enabled: boolean) => void;
  /** Volta endings on the selected measure, for the volta toggles. */
  currentVoltaNumbers?: number[];
  /** Repeat types on the selected measure, for the repeat start/end toggles. */
  currentRepeatTypes?: ('start' | 'end')[];
  /** Opens the custom tuplet-ratio dialog. */
  onOpenTupletDialog?: () => void;
  /** Accidental drawn above the selected note's ornament, if any. */
  ornamentAccidental?: Accidental | null;
  onOrnamentAccidentalChange?: (accidental: Accidental | null) => void;
  /** True when the selection already carries a trill extension line. */
  hasTrillLine?: boolean;
  /** Starts/clears a trill extension line across the selection (needs 2+ notes). */
  onTrillLineToggle?: () => void;
  /** Toggles a natural harmonic on the selection (Articulations palette). */
  onNaturalHarmonicToggle?: () => void;
  /** Builds a compound 4th or 5th artificial harmonic on the selected note (*Behind Bars* pp. 416–422). */
  onAddArtificialHarmonic?: (interval: '4th' | '5th') => void;
  /** Adds a `sul I`–`sul IV` string spanner across the selection (*Behind Bars* p. 407). */
  onAddSulString?: (stringRoman: 'I' | 'II' | 'III' | 'IV') => void;
  /** Inserts or toggles a vocal elision undertie (`‿`) on the selected note's lyric (*Behind Bars* p. 441). */
  onAddLyricElision?: () => void;
  /** How the selected notehead is presented — parenthesized, bracketed or hidden. */
  noteheadDisplay?: NoteheadDisplay;
  onNoteheadDisplayChange?: (key: 'parenthesized' | 'bracketed' | 'hidden') => void;
  /** Moves the selection to the staff above or below, within the same part. */
  onCrossStaffMove?: (direction: 'up' | 'down') => void;
  /** Resets cross-staff notes in the selection back to their native home staff. */
  onCrossStaffReset?: () => void;
  /** True when the selected note sits on a part that has another staff to move to. */
  canCrossStaff?: boolean;
  /** True when the selection can move to the staff above. */
  canCrossStaffUp?: boolean;
  /** True when the selection can move to the staff below. */
  canCrossStaffDown?: boolean;
  /** True when the selection is currently cross-staffed to the staff above. */
  isCrossStaffedUp?: boolean;
  /** True when the selection is currently cross-staffed to the staff below. */
  isCrossStaffedDown?: boolean;
  /** True when any selected note is currently cross-staffed. */
  hasCrossStaff?: boolean;
  /** Laissez vibrer — a tie that rings on with no stop. */
  isLaissezVibrer?: boolean;
  onLaissezVibrerChange?: () => void;
  /** Percussion sticking on the selection; the button cycles L → R → off. */
  selectedSticking?: 'L' | 'R' | null;
  onStickingChange?: () => void;
  /** Opens the roman-numeral entry dialog. */
  onAddRomanNumeral?: () => void;
  /** Cycles the play count on the selected measure's end repeat. */
  onRepeatCountChange?: () => void;
  /** Writes a standard technique instruction ("pizz.", "arco") as staff text. */
  onAddTechniqueText?: (text: string) => void;
  /** Beams of the two-note tremolo on the selection, if any. */
  tremoloSpanBeams?: number | null;
  /** A two-note tremolo needs exactly two notes selected. */
  canApplyTremoloSpan?: boolean;
  /** Whether the current selection can carry a trill line (two notes or more). */
  canApplyTrillLine?: boolean;
  onTremoloSpanChange?: (beams: number) => void;
  isTied: boolean;
  onTieChange: (isTied: boolean) => void;
  isSlurred: boolean;
  onSlurChange: (isSlurred: boolean) => void;
  isTieDashed?: boolean;
  onTieDashedChange?: () => void;
  isSlurDashed?: boolean;
  onSlurDashedChange?: () => void;
  isSlurSCurve?: boolean;
  onSlurSCurveChange?: () => void;
  dotCount: number;
  onDottedChange: (dotCount: number) => void;
  selectedOrnament: Ornament | null;
  onOrnamentChange: (ornament: Ornament | null) => void;
  selectedHairpin: HairpinType | null;
  onHairpinChange: (type: HairpinType | null) => void;
  selectedTextHairpin?: HairpinType | null;
  onTextHairpinChange?: (type: HairpinType | null) => void;
  selectedGlissando: GlissandoType | null;
  onGlissandoChange: (type: GlissandoType | null) => void;
  selectedArpeggio: Arpeggio | null;
  onArpeggioChange: (type: Arpeggio | null) => void;
  selectedOttava: OttavaType | null;
  onOttavaChange: (type: OttavaType | null) => void;
  selectedPedal: 'sustain' | 'una-corda' | 'sostenuto' | null;
  selectedPedalPlacement?: 'start' | 'stop' | 'change' | 'continue' | 'half' | null;
  onPedalChange: (type: 'sustain' | 'una-corda' | 'sostenuto' | null) => void;
  selectedPedalStyle: 'text' | 'bracket' | 'mixed';
  onPedalStyleChange: (style: 'text' | 'bracket' | 'mixed') => void;
  onPedalEventChange: (placement: 'start' | 'stop' | 'change' | 'half') => void;
  onAddHandBracket?: (hand: 'LH' | 'RH') => void;
  isPickup?: boolean;
  onPickupChange?: (isPickup: boolean) => void;
  /** Whether the floating Quick Actions toolbar is hidden by the user. */
  quickActionsHidden?: boolean;
  onToggleQuickActionsHidden?: () => void;
  selectedFret?: number;
  onFretChange?: (fret: number) => void;
  selectedString?: number;
  onStringChange?: (string: number) => void;
  /** Number of strings on the active tablature staff, for clamping the string stepper. */
  stringCount?: number;
  selectedSlide?: Slide | null;
  onSlideChange?: (slide: Slide | null) => void;
  isDeadNote?: boolean;
  onDeadNoteChange?: (dead: boolean) => void;
  isLetRing?: boolean;
  onLetRingChange?: (letRing: boolean) => void;
  isTapping?: boolean;
  onTappingChange?: (tapping: boolean) => void;
  selectedTremoloPicking?: number | null;
  onTremoloPickingChange?: (slashes: number | null) => void;
  isRake?: boolean;
  onRakeChange?: (rake: boolean) => void;
  selectedWhammyBar?: 'dive' | 'scoop' | 'dip' | null;
  onWhammyBarChange?: (whammy: 'dive' | 'scoop' | 'dip' | null) => void;
  activeVoice?: number;
  onVoiceChange?: (voice: number) => void;
  isGrace?: boolean;
  onGraceChange?: (isGrace: boolean) => void;
  graceSlash?: boolean;
  onGraceSlashChange?: (active: boolean) => void;
  isGraceAfter?: boolean;
  onGraceAfterChange?: (active: boolean) => void;
  isCue?: boolean;
  onCueChange?: (isCue: boolean) => void;
  onAddKeySignature?: () => void;
  onAddTimeSignature?: () => void;
  onAddClef?: () => void;
  onAddTempo?: () => void;
  activeMetricModulation?: 'q=qd' | 'qd=q' | 'e=e' | 'h=q' | null;
  onMetricModulationChange?: (preset: 'q=qd' | 'qd=q' | 'e=e' | 'h=q') => void;
  onAddVolta?: (ending: number) => void;
  onAddChordSymbol?: () => void;
  hasFretboardDiagram?: boolean;
  onFretboardDiagramToggle?: (enabled: boolean) => void;
  isSystemBreak?: boolean;
  onSystemBreakChange?: (isBreak: boolean) => void;
  isPageBreak?: boolean;
  onPageBreakChange?: (isBreak: boolean) => void;
  hasMovement?: boolean;
  onAddMovement?: () => void;
  onAddRehearsalMark?: () => void;
  onAddSystemText?: () => void;
  onAddSystemBlock?: () => void;
  hasOssia?: boolean;
  onOssiaToggle?: (enabled: boolean) => void;
  hasDivisi?: boolean;
  onDivisiToggle?: (enabled: boolean) => void;
  hasPolymeter?: boolean;
  onPolymeterToggle?: (enabled: boolean) => void;
  hasCueNotes?: boolean;
  onCueNotesToggle?: (enabled: boolean) => void;
  isCondensed?: boolean;
  onCondenseToggle?: (enabled: boolean) => void;
  hasHarpPedals?: boolean;
  onHarpPedalsToggle?: (enabled: boolean) => void;
  hasSmartPageTurns?: boolean;
  onSmartPageTurnsToggle?: (enabled: boolean) => void;
  hasRangeWarnings?: boolean;
  onRangeWarningsToggle?: (enabled: boolean) => void;
  onRunNotationDoctor?: () => void;
  onOpenQuickEntry?: () => void;
  selectedStaffText?: string | null;
  onAddStaffText?: () => void;
  onAddLyrics?: () => void;
  /** Opens the figured-bass entry dialog for the selection. */
  onAddFiguredBass?: () => void;
  onAddMeasureBefore?: () => void;
  onAddMeasureAfter?: () => void;
  onRemoveMeasure?: () => void;
  onIncreaseDuration?: () => void;
  onDecreaseDuration?: () => void;
  onAddRepeat?: (type: 'start' | 'end') => void;
  onSetBarlineStyle?: (style: BarlineStyle) => void;
  /** Active tuplet ratio on the selection, for highlighting the tuplet palette buttons. */
  /**
   * The tuplet on the first selected note, if it has one.
   *
   * Carries how it is *shown* as well as its ratio, so the style button can draw the state it
   * is about to change rather than a generic badge.
   */
  currentTuplet?: {
    actual: number;
    normal: number;
    bracket?: 'yes' | 'no' | 'auto';
    showNumber?: 'none' | 'actual' | 'both';
  };
  onTupletChange?: (actual: number, normal: number) => void;
  /**
   * Restyle the selected tuplet: bracket and figure, figure alone, or neither.
   *
   * MusicXML states both independently — `bracket` and `show-number` — and a file may ask for
   * no figure at all. These three are the combinations worth one click.
   */
  onTupletStyleChange?: (style: 'bracket' | 'number' | 'none') => void;
  onToggleEnharmonic?: () => void;
  onBeamingChange?: (action: 'join' | 'break') => void;
  selectedColor?: string;
  onColorChange?: (color: string) => void;
  selectedNotehead?: NoteheadShape;
  onNoteheadChange?: (shape: NoteheadShape) => void;
  selectedBowing?: Bowing | null;
  onBowingChange?: (bowing: Bowing | null) => void;
  selectedFingering?: number | null;
  onFingeringChange?: (fingering: number | null) => void;
  onChordify?: () => void;
  onApplyInfill?: () => void;
  onPageSetup?: () => void;
  onScoreLayout?: () => void;
  onToggleCoverPage?: () => void;
  hasCoverPage?: boolean;
  hasSourcePdf?: boolean;
  showSourcePdf?: boolean;
  onToggleShowSourcePdf?: () => void;
  onDownloadMusicXML?: () => void;
  onDownloadPDF?: () => void;
  onDownloadMIDI?: () => void;
  onDownloadMP3?: () => void;
  onSave?: () => void;
  onDuplicateScore?: () => void;
  onTurnIn?: () => Promise<void>;
  isLocked?: boolean;
  assignment?: {
    submission_uuid: string;
    submission_status: string;
    assignment_uuid: string;
    assignment_title: string;
  } | null;
  canSave?: boolean;
  onScoreInfo?: () => void;
  onTranspose?: () => void;
  onInstruments?: () => void;
  /** Opens the mixing desk — see `MixerDialog`. */
  onOpenMixer?: () => void;
  onWaterfallInstruments?: () => void;
  onPlay?: (startMeasure?: number) => void;
  onPause?: () => void;
  onStop?: () => void;
  isPlaying?: boolean;
  isPaused?: boolean;
  isMetronome?: boolean;
  onToggleMetronome?: () => void;
  isSwing?: boolean;
  onToggleSwing?: () => void;
  /** Whether unnotated human variation is added to playback. */
  isExpressive?: boolean;
  onToggleExpressive?: () => void;
  showKeyboard?: boolean;
  onToggleKeyboard?: () => void;
  /** Draw mode: a finger or a mouse writes notes like a pen. */
  isFingerDraw?: boolean;
  onToggleFingerDraw?: () => void;
  playbackSpeed?: number;
  onPlaybackSpeedChange?: (speed: number) => void;
  conductorEnabled?: boolean;
  onToggleConductor?: () => void;
  reverbLevel?: ReverbLevel;
  onReverbLevelChange?: (level: ReverbLevel) => void;
  playbackEngine?: 'synth' | 'samples';
  onPlaybackEngineChange?: (engine: 'synth' | 'samples') => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  zoomLevel?: number;
  onZoomChange?: (level: number) => void;
  onResetZoom?: () => void;
  isEditMode?: boolean;
  isMidiActive?: boolean;
  onMidiToggle?: () => void;
  isHammerOn?: boolean;
  onHammerOnChange?: (active: boolean) => void;
  isPullOff?: boolean;
  onPullOffChange?: (active: boolean) => void;
  isPalmMute?: boolean;
  onPalmMuteChange?: (active: boolean) => void;
  isStringCircled?: boolean;
  onIsStringCircledChange?: (active: boolean) => void;
  selectedHarmonic?: Harmonic | null;
  onHarmonicChange?: (harmonic: Harmonic | null) => void;
  selectedBend?: Bend | null;
  onBendChange?: (bend: Bend | null) => void;
  selectedVibrato?: 'start' | 'stop' | 'single' | null;
  onVibratoChange?: (vibrato: 'start' | 'stop' | 'single' | null) => void;
  accidentalDisplay?: {
    cautionary?: boolean;
    editorial?: boolean;
    parenthesized?: boolean;
    bracketed?: boolean;
  };
  onAccidentalDisplayChange?: (display: {
    cautionary?: boolean;
    editorial?: boolean;
    parenthesized?: boolean;
    bracketed?: boolean;
  }) => void;
  selectedStemDirection?: string | null;
  onStemDirectionChange?: (dir: string | null) => void;
  isHumming?: boolean;
  onToggleHumming?: () => void;
  onTranscribe?: () => void;
  isTranscribing?: boolean;
  showPlayButton?: boolean;
  showMidiButton?: boolean;
  sx?: SxProps<Theme>;
  userTier?: string;
  onGenerateVocalGuide?: () => void;
  onOpenPedalSettings?: () => void;
  onOpenPageTurner?: () => void;
  isPageTurnerActive?: boolean;
  onUpgrade?: (options?: { feature: string; tier?: 'premium' }) => void;
  onToggleEditMode?: () => void;
  onCopy?: () => void;
  onCut?: () => void;
  onPaste?: () => void;
  onDelete?: () => void;
  onRepeatSelection?: () => void;
  onSelectAll?: () => void;
  onSelectSimilar?: () => void;
  /** Narrows the selection to a voice (0-based) or to its notes. */
  onFilterSelection?: (filter: number | 'notes') => void;
  onRemoveRange?: () => void;
  onGoToBar?: () => void;
  onPasteHalfDuration?: () => void;
  onPasteDoubleDuration?: () => void;
  onSwapWithClipboard?: () => void;
  onOpenUserGuide?: () => void;
  /** The floating toolbar that follows the selection. */
  isEditingPanelVisible?: boolean;
  onToggleEditingPanel?: (visible: boolean) => void;
  /** The movement list at the side of a multi-movement score. */
  isMovementsPanelVisible?: boolean;
  onToggleMovementsPanel?: (visible: boolean) => void;
  isInsertMode?: boolean;
  onShortcuts?: () => void;
  onToggleInsertMode?: (isInsert: boolean) => void;
  isRepitchMode?: boolean;
  onToggleRepitchMode?: (isRepitch: boolean) => void;
  onFlipDirection?: () => void;
  isEngraveMode?: boolean;
  onToggleEngraveMode?: (isEngrave: boolean) => void;
  isSystemLocked?: boolean;
  onLockSystem?: () => void;
  onLockPage?: () => void;
  onUnlockFormat?: () => void;
  onMakeIntoSystem?: () => void;
  onMoveBarToPrevSystem?: () => void;
  onMoveBarToNextSystem?: () => void;
  onTightenSpacing?: () => void;
  onLoosenSpacing?: () => void;
  onResetNoteSpacing?: () => void;
  onResetStaffSpacing?: () => void;
  onStaffSizeDelta?: (delta: number) => void;
  onAutoFitStaffSize?: () => void;
  isCueStaff?: boolean;
  onCueStaffToggle?: (enabled?: boolean) => void;
  hideEmptyStaves?: boolean;
  onToggleHideEmptyStaves?: (hide: boolean) => void;
  showSystemDividers?: boolean;
  onToggleSystemDividers?: (show: boolean) => void;
  onFlattenBeam?: () => void;
  onResetBeamSlope?: () => void;
  onResetStemLength?: () => void;
  onFlipCurve?: () => void;
  onResetCurveShape?: () => void;
  onAlignMarkingsInRow?: () => void;
  onResetMarkingPosition?: () => void;
  onResetAllEngraveOverrides?: () => void;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  isConductorStage?: boolean;
  onToggleConductorStage?: () => void;
  isConcertPitch?: boolean;
  onToggleConcertPitch?: () => void;
  isChordChart?: boolean;
  onToggleChordChart?: () => void;
  isLearningMode?: boolean;
  onLearningModeToggle?: (val: boolean) => void;
  waitMode?: boolean;
  onWaitModeToggle?: (val: boolean) => void;
  ignoreOctaves?: boolean;
  onIgnoreOctavesToggle?: (val: boolean) => void;
  playbackTime?: number;
  subscribePlaybackTime?: (listener: (time: number) => void) => () => void;
  totalDuration?: number;
  onSeek?: (time: number) => void;
  trackedNotes?: TrackedNote[];
  hideToolbars?: boolean;
  /**
   * The score is a student's copy of an assignment ('student'), or a teacher is reviewing
   * one ('review'). Score-wide controls that would change what was handed out, or copy it
   * elsewhere, are left out; see ASSIGNMENT_HIDDEN_ITEMS.
   */
  assignmentWork?: 'student' | 'review';
  onLanguageChange?: (lang: Language) => void;
  orientation?: 'horizontal' | 'vertical';
  audioPlayer?: AudioPlayer;
  score?: Score | null;
  isPremium?: boolean;
  isAdmin?: boolean;
  instrumentSettings?: { partIndex: number; visible: boolean; volume: number }[];
  onTogglePartVisibility?: (partIndex: number) => void;
  onSelectOnlyPart?: (partIndex: number) => void;
  /** The config the score is currently drawn with, view overrides already applied. */
  layoutConfig?: LayoutConfig;
  /** Saved ways of looking at the score: full score, instrument groups, single parts. */
  views?: ScoreView[];
  activeViewId?: string;
  onSelectView?: (viewId: string) => void;
  onEditViews?: () => void;

  // Refactoring - Common Config Props
  DURATIONS_CONFIG?: PaletteItemConfig<NoteDuration>[];
  ACCIDENTALS_CONFIG?: PaletteItemConfig<Accidental>[];
  NOTEHEADS_CONFIG?: PaletteItemConfig<NoteheadShape>[];
  COLORS_CONFIG?: PaletteItemConfig<string>[];
  DYNAMICS_CONFIG?: PaletteItemConfig<string>[];
  ORNAMENTS_CONFIG?: PaletteItemConfig<Ornament>[];
  ARTICULATIONS_CONFIG?: PaletteItemConfig<Articulation>[];
  handlePremiumAction?: (action: () => void, featureId?: string) => void;
  isFeaturePremium?: (featureId?: string) => boolean;
  engravedButtonStyle?: SxProps<Theme>;
  getItemTooltip?: (item: PaletteItemConfig<unknown>) => string;
  advancedPalette?: boolean;
  collapsePalette?: boolean;
  t?: ViewerTranslationKey;

  /** True when the score is in "kids" mode — shows only the Blocks palette. */
  isKidsMode?: boolean;
  /** Called when a local Kids-mode block is selected for insertion into the score. */
  onInsertBlock?: (block: MusicBlock) => void;

  /** The drums of the part under the cursor; undefined when it is not a drum staff. */
  drumPieces?: KitPiece[];
  /** Enters a drum at the cursor; `addToChord` adds it to the beat just entered instead. */
  onEnterDrum?: (piece: KitPiece, addToChord: boolean) => void;
  /** Whether the score prints a drum key under its title. */
  drumKeyOn?: boolean;
  onToggleDrumKey?: () => void;
}
