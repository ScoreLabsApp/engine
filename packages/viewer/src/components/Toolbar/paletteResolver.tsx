import {
  ChevronDownIcon as KeyboardArrowDown,
  ChevronUpIcon as KeyboardArrowUp,
} from '@heroicons/react/24/outline';
import {
  AdjustmentsHorizontalIcon,
  ArrowDownRightIcon,
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowRightCircleIcon,
  ArrowUpLeftIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ArrowsPointingInIcon,
  ArrowsPointingOutIcon,
  ArrowsRightLeftIcon,
  ArrowsUpDownIcon,
  BackspaceIcon,
  Bars3BottomLeftIcon,
  BookOpenIcon,
  ChatBubbleBottomCenterTextIcon,
  ClipboardDocumentIcon,
  CloudArrowUpIcon,
  CursorArrowRaysIcon,
  DocumentDuplicateIcon,
  DocumentPlusIcon,
  DocumentTextIcon,
  EyeSlashIcon,
  FlagIcon,
  FunnelIcon,
  HandRaisedIcon,
  InformationCircleIcon,
  LockOpenIcon,
  MagnifyingGlassMinusIcon,
  MagnifyingGlassPlusIcon,
  MusicalNoteIcon,
  PencilSquareIcon,
  QueueListIcon,
  RectangleGroupIcon,
  ScissorsIcon,
  SparklesIcon,
  Square2StackIcon,
  Squares2X2Icon,
  TrashIcon,
  ViewColumnsIcon,
} from '@heroicons/react/24/outline';
import { SwapVert } from '@mui/icons-material';
import { Box } from '@mui/material';
import { AlignCenterHorizontal, Piano as PianoIcon } from 'lucide-react';
import React from 'react';

import {
  Accidental,
  Arpeggio,
  Articulation,
  BeamFan,
  Bowing,
  FermataShape,
  GlissandoType,
  HairpinType,
  HarmonicType,
  NoteheadShape,
  OttavaType,
} from '../../../models/types';
import { type ShortcutProfile, getShortcutForPaletteItem } from '../../contexts/ShortcutsContext';
import {
  AccidentalDisplayGlyphIcon,
  ArpeggioGlyphIcon,
  BuzzRollGlyphIcon,
  CueNoteGlyphIcon,
  DottedNoteGlyphIcon,
  GraceNoteGlyphIcon,
  NonArpeggiateGlyphIcon,
  RestGlyphIcon,
  TremoloGlyphIcon,
  TremoloSpanGlyphIcon,
  accidentalGlyphIcon,
  durationGlyphIcon,
} from './MusicGlyphIcons';
import { NoteInputToolbarProps } from './NoteInputToolbarProps';
import { PaletteItemConfig, getPaletteItemConfig } from './PaletteConfig';
import {
  ArpeggioIcon,
  BarlineFermataIcon,
  BeamBreakSecondaryIcon,
  BracketLineIcon,
  CodaIcon,
  CourtesyNextBarIcon,
  CourtesyOctavesIcon,
  CrossStaffDownIcon,
  CrossStaffResetIcon,
  CrossStaffUpIcon,
  CustomTupletIcon,
  DashedBarlineIcon,
  DashedLineIcon,
  DottedBarlineIcon,
  DoubleBarlineIcon,
  DownBowIcon,
  FeatheredBeamAccelIcon,
  FeatheredBeamRitIcon,
  FinalBarlineIcon,
  FlattenBeamIcon,
  GlissandoIcon,
  HeavyBarlineIcon,
  HeroIcon,
  HiddenBarlineIcon,
  KeySignatureIcon,
  LaissezVibrerIcon,
  LockPageIcon,
  LockSystemIcon,
  LucideIcon,
  MeasureAfterIcon,
  MeasureBeforeIcon,
  MeasureRepeatIcon,
  MultiMeasureRestIcon,
  MultiRestAutoIcon,
  NienteIcon,
  QuarterNoteDotIcon,
  QuarterNoteDoubleDotIcon,
  QuintupletIcon,
  RegroupRhythmIcon,
  RestIcon,
  SegnoIcon,
  SeptupletIcon,
  ShortBarlineIcon,
  SingleBarlineIcon,
  SlurIcon,
  SystemDividerIcon,
  TickBarlineIcon,
  TieIcon,
  TrebleClefIcon,
  TripletIcon,
  type TupletStyle,
  TupletStyleIcon,
  UnmeteredIcon,
  UpBowIcon,
  getArticulationIcon,
  getNoteIcon,
  getOrnamentIcon,
} from './ToolbarIcons';

/**
 * One resolver for every palette button.
 *
 * Before this, each tab carried its own copy of "what icon does this id get,
 * is it selected, what does clicking it do" — which is how the desktop and
 * phone palettes ended up holding different buttons. Config names an item once
 * and this turns it into something renderable, so both orientations and the
 * search index are fed from the same place.
 */
export interface ResolvedPaletteItem extends Omit<PaletteItemConfig<unknown>, 'label'> {
  label?: React.ReactNode;
  icon?: React.ReactNode;
  title: string;
  selected: boolean;
  disabled?: boolean;
  /**
   * Why the button is disabled, shown as its tooltip in place of the name. A
   * greyed button with no explanation just looks broken.
   */
  disabledReason?: string;
  /** Whether "selected" means anything — a plain command never looks active. */
  isStateful: boolean;
  /**
   * The click event is passed through for the few actions that anchor a menu to
   * the button that opened them — Export being the one in the palette.
   */
  action: (event?: React.MouseEvent<HTMLElement>) => void;
}

/** A word set in the score as text, so the button shows that same text. */
const WordIcon: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Box sx={{ fontSize: '0.6rem', fontWeight: 800, letterSpacing: '0.02em', lineHeight: 1 }}>
    {children}
  </Box>
);

/**
 * The conventional voice colours — blue, green, orange, purple, the order MuseScore and
 * Sibelius both use — so a voice button is recognisable before its number is read.
 */
export const VOICE_COLORS = ['#2563eb', '#16a34a', '#ea580c', '#9333ea'];

const VoiceLabel: React.FC<{ voice: number; name: string }> = ({ voice, name }) => (
  <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
    <Box
      component="span"
      sx={{
        width: 8,
        height: 8,
        borderRadius: '50%',
        flexShrink: 0,
        bgcolor: VOICE_COLORS[(voice - 1) % VOICE_COLORS.length],
      }}
    />
    {`${name} ${voice}`}
  </Box>
);

const Glyph: React.FC<{ children: React.ReactNode; size?: number; weight?: number }> = ({
  children,
  size = 16,
  weight = 700,
}) => <Box sx={{ fontSize: size, fontWeight: weight, lineHeight: 1 }}>{children}</Box>;

type Props = NoteInputToolbarProps & Record<string, unknown>;

const NOTEHEAD_LABELS: Record<string, string> = {
  [NoteheadShape.Normal]: '●',
  [NoteheadShape.Cross]: 'X',
  [NoteheadShape.Diamond]: '◇',
  [NoteheadShape.Triangle]: '△',
  [NoteheadShape.Slash]: '/',
  [NoteheadShape.Square]: '□',
  [NoteheadShape.CircleX]: '⊗',
  [NoteheadShape.Slashed]: '⊘',
  [NoteheadShape.Cluster]: '▮',
};

/**
 * How the selected tuplet is currently shown.
 *
 * `bracket` covers both an explicit `bracket="yes"` and the `auto` a file leaves unset, since
 * what `auto` resolves to depends on whether the group is beamed and the button should read as
 * "has a bracket" either way.
 */
function tupletStyleOf(tuplet?: { bracket?: string; showNumber?: string }): TupletStyle {
  if (!tuplet) return 'bracket';
  const hasNumber = (tuplet.showNumber ?? 'actual') !== 'none';
  const hasBracket = (tuplet.bracket ?? 'auto') !== 'no';
  if (hasBracket) return 'bracket';
  return hasNumber ? 'number' : 'none';
}

/** Icons that don't follow from the config's `label`. */
function iconFor(
  cfg: PaletteItemConfig<unknown>,
  t: Record<string, string>,
  props?: Props,
): React.ReactNode {
  const id = cfg.id;

  // Drawn in the score's music font, each with the old icon or text as its fallback.
  const glyphIcon = musicGlyphIconFor(cfg);
  if (glyphIcon) return glyphIcon;

  // Note entry
  if (id === 'rest') return <RestIcon />;
  if (id === 'triplet') return <TripletIcon />;
  if (id === 'quintuplet') return <QuintupletIcon />;
  if (id === 'septuplet') return <SeptupletIcon />;
  if (id === 'tupletCustom') return <CustomTupletIcon />;
  if (id === 'tupletStyle') return <TupletStyleIcon style={tupletStyleOf(props?.currentTuplet)} />;
  if (id === 'lineBracket') return <BracketLineIcon />;
  if (id === 'lineDashes') return <DashedLineIcon />;
  if (id === 'beamFanAccel') return <FeatheredBeamAccelIcon />;
  if (id === 'beamFanRit') return <FeatheredBeamRitIcon />;
  if (id === 'beamBreakSecondary') return <BeamBreakSecondaryIcon />;
  if (id === 'courtesyNextBar') return <CourtesyNextBarIcon />;
  if (id === 'courtesyOctaves') return <CourtesyOctavesIcon />;
  if (id === 'multiRestsAuto') return <MultiRestAutoIcon />;
  if (id === 'regroupRhythm') return <RegroupRhythmIcon />;
  if (id === 'hairpinNiente') return <NienteIcon />;
  if (id === 'tie') return <TieIcon />;
  if (id === 'slur') return <SlurIcon />;
  if (id === 'tieDashed') return <DashedLineIcon />;
  if (id === 'slurDashed') return <DashedLineIcon />;
  if (id === 'slurSCurve') return <SlurIcon />;
  if (id === 'laissezVibrer') return <LaissezVibrerIcon />;
  if (id === 'upbow') return <UpBowIcon />;
  if (id === 'downbow') return <DownBowIcon />;
  if (id === 'stemUp') return <HeroIcon icon={KeyboardArrowUp} sx={{ fontSize: 18 }} />;
  if (id === 'stemDown') return <HeroIcon icon={KeyboardArrowDown} sx={{ fontSize: 18 }} />;

  // Spanners
  if (id === 'arpeggioNormal') return <ArpeggioIcon />;
  if (id === 'glissandoStraight') return <GlissandoIcon />;

  // Measures
  if (id === 'measureBefore') return <MeasureBeforeIcon sx={{ fontSize: 20 }} />;
  if (id === 'measureAfter') return <MeasureAfterIcon sx={{ fontSize: 20 }} />;
  if (id === 'measureRemove') return <HeroIcon icon={TrashIcon} sx={{ fontSize: 16 }} />;
  if (id === 'clef') return <TrebleClefIcon />;
  if (id === 'multiMeasureRest') return <MultiMeasureRestIcon />;
  if (id === 'segno') return <SegnoIcon sx={{ fontSize: 20 }} />;
  if (id === 'coda') return <CodaIcon sx={{ fontSize: 20 }} />;
  if (id === 'systemBlock') return <HeroIcon icon={RectangleGroupIcon} sx={{ fontSize: 16 }} />;
  if (id.startsWith('measureRepeat')) {
    return <MeasureRepeatIcon bars={cfg.actionValue as number} />;
  }

  // Barlines are hairline-thin by nature, so they get a larger box.
  const barlines: Record<string, React.ReactNode> = {
    barlineSingle: <SingleBarlineIcon sx={{ fontSize: 28 }} />,
    barlineDouble: <DoubleBarlineIcon sx={{ fontSize: 28 }} />,
    barlineFinal: <FinalBarlineIcon sx={{ fontSize: 28 }} />,
    barlineHidden: <HiddenBarlineIcon sx={{ fontSize: 28 }} />,
    barlineDotted: <DottedBarlineIcon sx={{ fontSize: 28 }} />,
    barlineDashed: <DashedBarlineIcon sx={{ fontSize: 28 }} />,
    barlineHeavy: <HeavyBarlineIcon sx={{ fontSize: 28 }} />,
    barlineTick: <TickBarlineIcon sx={{ fontSize: 28 }} />,
    barlineShort: <ShortBarlineIcon sx={{ fontSize: 28 }} />,
    barlineFermata: <BarlineFermataIcon sx={{ fontSize: 28 }} />,
  };
  if (barlines[id]) return barlines[id];

  // Editing session: clipboard, history, zoom
  const editIcons: Record<string, React.ReactNode> = {
    undo: <HeroIcon icon={ArrowUturnLeftIcon} sx={{ fontSize: 17 }} />,
    redo: <HeroIcon icon={ArrowUturnRightIcon} sx={{ fontSize: 17 }} />,
    zoomOut: <HeroIcon icon={MagnifyingGlassMinusIcon} sx={{ fontSize: 17 }} />,
    zoomIn: <HeroIcon icon={MagnifyingGlassPlusIcon} sx={{ fontSize: 17 }} />,
    copy: <HeroIcon icon={DocumentDuplicateIcon} sx={{ fontSize: 17 }} />,
    cut: <HeroIcon icon={ScissorsIcon} sx={{ fontSize: 17 }} />,
    paste: <HeroIcon icon={ClipboardDocumentIcon} sx={{ fontSize: 17 }} />,
    repeatSelection: <HeroIcon icon={ArrowPathIcon} sx={{ fontSize: 17 }} />,
    delete: <HeroIcon icon={TrashIcon} sx={{ fontSize: 17 }} />,
    selectAll: <HeroIcon icon={Square2StackIcon} sx={{ fontSize: 17 }} />,
    selectSimilar: <HeroIcon icon={Squares2X2Icon} sx={{ fontSize: 17 }} />,
    removeRange: <HeroIcon icon={BackspaceIcon} sx={{ fontSize: 17 }} />,
    goToBar: <HeroIcon icon={ArrowRightCircleIcon} sx={{ fontSize: 17 }} />,
    filterVoice1: <HeroIcon icon={FunnelIcon} sx={{ fontSize: 17 }} />,
    filterVoice2: <HeroIcon icon={FunnelIcon} sx={{ fontSize: 17 }} />,
    filterVoice3: <HeroIcon icon={FunnelIcon} sx={{ fontSize: 17 }} />,
    filterVoice4: <HeroIcon icon={FunnelIcon} sx={{ fontSize: 17 }} />,
    filterNotes: <HeroIcon icon={FunnelIcon} sx={{ fontSize: 17 }} />,
    pasteHalf: <HeroIcon icon={ArrowsPointingInIcon} sx={{ fontSize: 17 }} />,
    pasteDouble: <HeroIcon icon={ArrowsPointingOutIcon} sx={{ fontSize: 17 }} />,
    swapClipboard: <HeroIcon icon={ArrowsRightLeftIcon} sx={{ fontSize: 17 }} />,
    showEditingPanel: <HeroIcon icon={CursorArrowRaysIcon} sx={{ fontSize: 17 }} />,
    showMovementsPanel: <HeroIcon icon={QueueListIcon} sx={{ fontSize: 17 }} />,
    insertMode: <HeroIcon icon={DocumentPlusIcon} sx={{ fontSize: 17 }} />,
    repitchMode: <HeroIcon icon={ArrowPathIcon} sx={{ fontSize: 16 }} />,
    flipDirection: <SwapVert sx={{ fontSize: 18 }} />,
    lockSystem: <LockSystemIcon sx={{ fontSize: 18 }} />,
    lockPage: <LockPageIcon sx={{ fontSize: 18 }} />,
    unlockFormat: <HeroIcon icon={LockOpenIcon} sx={{ fontSize: 17 }} />,
    makeIntoSystem: <HeroIcon icon={ViewColumnsIcon} sx={{ fontSize: 17 }} />,
    moveBarPrev: <HeroIcon icon={ArrowUpLeftIcon} sx={{ fontSize: 17 }} />,
    moveBarNext: <HeroIcon icon={ArrowDownRightIcon} sx={{ fontSize: 17 }} />,
    tightenSpacing: <HeroIcon icon={ArrowsPointingInIcon} sx={{ fontSize: 17 }} />,
    loosenSpacing: <HeroIcon icon={ArrowsPointingOutIcon} sx={{ fontSize: 17 }} />,
    resetNoteSpacing: <HeroIcon icon={ArrowUturnLeftIcon} sx={{ fontSize: 17 }} />,
    resetStaffSpacing: <HeroIcon icon={ArrowsUpDownIcon} sx={{ fontSize: 17 }} />,
    staffSizeSmaller: <HeroIcon icon={MagnifyingGlassMinusIcon} sx={{ fontSize: 17 }} />,
    staffSizeLarger: <HeroIcon icon={MagnifyingGlassPlusIcon} sx={{ fontSize: 17 }} />,
    staffSizeAuto: <HeroIcon icon={SparklesIcon} sx={{ fontSize: 17 }} />,
    hideEmptyStaves: <HeroIcon icon={EyeSlashIcon} sx={{ fontSize: 17 }} />,
    systemDividers: <SystemDividerIcon sx={{ fontSize: 18 }} />,
    flattenBeam: <FlattenBeamIcon sx={{ fontSize: 18 }} />,
    resetBeamSlope: <HeroIcon icon={ArrowUturnLeftIcon} sx={{ fontSize: 17 }} />,
    resetStemLength: <HeroIcon icon={ArrowUturnLeftIcon} sx={{ fontSize: 17 }} />,
    flipCurve: <HeroIcon icon={ArrowsUpDownIcon} sx={{ fontSize: 17 }} />,
    resetCurveShape: <HeroIcon icon={ArrowUturnLeftIcon} sx={{ fontSize: 17 }} />,
    alignMarkingsRow: <LucideIcon icon={AlignCenterHorizontal} sx={{ fontSize: 17 }} />,
    resetMarkingPosition: <HeroIcon icon={ArrowUturnLeftIcon} sx={{ fontSize: 17 }} />,
    resetAllEngraveOverrides: <HeroIcon icon={ArrowPathIcon} sx={{ fontSize: 17 }} />,
  };
  if (editIcons[id]) return editIcons[id];

  // Score menu
  const scoreIcons: Record<string, React.ReactNode> = {
    manageInstruments: <HeroIcon icon={PianoIcon} sx={{ fontSize: 17 }} />,
    transposeScore: <SwapVert sx={{ fontSize: 17 }} />,
    concertPitch: <HeroIcon icon={MusicalNoteIcon} sx={{ fontSize: 17 }} />,
    chordChartMode: <HeroIcon icon={QueueListIcon} sx={{ fontSize: 17 }} />,
    scoreLayout: <HeroIcon icon={AdjustmentsHorizontalIcon} sx={{ fontSize: 17 }} />,
    pageSetup: <HeroIcon icon={DocumentTextIcon} sx={{ fontSize: 17 }} />,
    coverPage: <HeroIcon icon={DocumentTextIcon} sx={{ fontSize: 17 }} />,
    scoreInfo: <HeroIcon icon={InformationCircleIcon} sx={{ fontSize: 17 }} />,
    userGuide: <HeroIcon icon={BookOpenIcon} sx={{ fontSize: 17 }} />,
    viewFlow: <HeroIcon icon={Bars3BottomLeftIcon} sx={{ fontSize: 17 }} />,
    viewPage: <HeroIcon icon={DocumentTextIcon} sx={{ fontSize: 17 }} />,
    viewPerformance: <HeroIcon icon={BookOpenIcon} sx={{ fontSize: 17 }} />,
    showOriginalPdf: <HeroIcon icon={DocumentTextIcon} sx={{ fontSize: 17 }} />,
    saveScore: <HeroIcon icon={CloudArrowUpIcon} sx={{ fontSize: 17 }} />,
    duplicateScore: <HeroIcon icon={DocumentDuplicateIcon} sx={{ fontSize: 17 }} />,
    exportScore: <HeroIcon icon={ArrowDownTrayIcon} sx={{ fontSize: 17 }} />,
  };
  if (scoreIcons[id]) return scoreIcons[id];

  // Text tools
  const textIcons: Record<string, React.ReactNode> = {
    textSystem: <HeroIcon icon={ChatBubbleBottomCenterTextIcon} sx={{ fontSize: 16 }} />,
    textStaff: <HeroIcon icon={PencilSquareIcon} sx={{ fontSize: 16 }} />,
    unmetered: <UnmeteredIcon />,
    lyrics: <HeroIcon icon={MusicalNoteIcon} sx={{ fontSize: 16 }} />,
    rehearsalMark: <HeroIcon icon={FlagIcon} sx={{ fontSize: 16 }} />,
    fingering: <HeroIcon icon={HandRaisedIcon} sx={{ fontSize: 16 }} />,
  };
  if (textIcons[id]) return textIcons[id];

  if (getPaletteItemConfig(id) && ORNAMENT_IDS.has(id)) {
    return getOrnamentIcon(id, cfg.label);
  }
  if (ARTICULATION_ICON_IDS.has(id)) return getArticulationIcon(id, cfg.label);
  if (DURATION_IDS.has(id)) return getNoteIcon(id);

  void t;
  return undefined;
}

const ACCIDENTAL_IDS = new Set([
  'sharp',
  'natural',
  'flat',
  'doublesharp',
  'doubleflat',
  'triplesharp',
  'tripleflat',
  'quartersharp',
  'quarterflat',
  'threequarterssharp',
  'threequartersflat',
]);

/**
 * Icons set in Bravura: durations, accidentals, grace and cue notes, dots, tremolos and
 * arpeggios. Each carries what it replaces as the fallback for before the font arrives.
 */
function musicGlyphIconFor(cfg: PaletteItemConfig<unknown>): React.ReactNode | undefined {
  const id = cfg.id;
  const text = (label: React.ReactNode) => <Glyph size={15}>{label}</Glyph>;

  if (DURATION_IDS.has(id)) return durationGlyphIcon(id, getNoteIcon(id));
  if (ACCIDENTAL_IDS.has(id)) return accidentalGlyphIcon(String(cfg.value), text(cfg.label));
  if (id.startsWith('ornamentAccidental')) {
    return accidentalGlyphIcon(String(cfg.actionValue), text(cfg.label));
  }

  switch (id) {
    case 'rest':
      return <RestGlyphIcon fallback={<RestIcon />} />;
    case 'dot1':
      return <DottedNoteGlyphIcon dots={1} fallback={<QuarterNoteDotIcon />} />;
    case 'dot2':
      return <DottedNoteGlyphIcon dots={2} fallback={<QuarterNoteDoubleDotIcon />} />;
    case 'dot3':
      return <DottedNoteGlyphIcon dots={3} fallback={text('···')} />;
    case 'dot4':
      return <DottedNoteGlyphIcon dots={4} fallback={text('····')} />;
    case 'grace':
      return <GraceNoteGlyphIcon fallback={text('g')} />;
    case 'graceSlash':
      return <GraceNoteGlyphIcon slashed fallback={text('g̸')} />;
    case 'cue':
      return <CueNoteGlyphIcon fallback={text('c')} />;
    case 'enharmonic':
      return <AccidentalDisplayGlyphIcon kind="enharmonic" fallback={text('♯/♭')} />;
    case 'cautionary':
      return <AccidentalDisplayGlyphIcon kind="cautionary" fallback={text('(♮)')} />;
    case 'bracketed':
      return <AccidentalDisplayGlyphIcon kind="bracketed" fallback={text('[♮]')} />;
    case 'arpeggioNormal':
      return <ArpeggioGlyphIcon fallback={<ArpeggioIcon />} />;
    case 'arpeggioUp':
      return <ArpeggioGlyphIcon direction="up" fallback={text(cfg.label)} />;
    case 'arpeggioDown':
      return <ArpeggioGlyphIcon direction="down" fallback={text(cfg.label)} />;
    case 'nonArpeggiate':
      return <NonArpeggiateGlyphIcon fallback={text(cfg.label)} />;
    default:
      break;
  }

  if (id === 'buzzRoll') return <BuzzRollGlyphIcon fallback={text('Z')} />;

  const tremolo = id.match(/^tremolo(measured)?(\d)$/);

  if (tremolo) {
    return (
      <TremoloGlyphIcon
        strokes={Number(tremolo[2])}
        measured={!!tremolo[1]}
        fallback={getOrnamentIcon(id, cfg.label)}
      />
    );
  }

  const span = id.match(/^tremoloSpan(\d)$/);

  if (span) {
    return <TremoloSpanGlyphIcon strokes={Number(span[1])} fallback={text(cfg.label)} />;
  }

  return undefined;
}

const ORNAMENT_IDS = new Set([
  'trill',
  'mordent',
  'invertedmordent',
  'schleifer',
  'haydn',
  'tremblement',
  'turn',
  'delayedturn',
  'invertedturn',
  'tremolo1',
  'tremolo2',
  'tremolo3',
  'tremolo4',
  'tremolomeasured1',
  'tremolomeasured2',
  'tremolomeasured3',
  'tremolomeasured4',
  'buzzRoll',
]);

const ARTICULATION_ICON_IDS = new Set([
  'staccato',
  'fermataShort',
  'fermataLong',
  'fermataVeryLong',
  'softAccent',
  'stress',
  'unstress',
  'staccatissimo',
  'accent',
  'tenuto',
  'marcato',
  'portato',
  'legato',
  'spiccato',
  'fermata',
  'caesura',
  'breathmark',
  'stopped',
  'openNote',
  'snapPizzicato',
  'harmonicNatural',
  'doit',
  'fall',
  'scoop',
  'plop',
]);

const DURATION_IDS = new Set([
  'longa',
  'breve',
  'whole',
  'half',
  'quarter',
  'eighth',
  'sixteenth',
  'thirtysecond',
  'sixtyfourth',
  '128th',
  '256th',
]);

/** Labels that need building rather than reading straight off the config. */
function labelFor(
  cfg: PaletteItemConfig<unknown>,
  t: Record<string, string>,
): React.ReactNode | undefined {
  const id = cfg.id;

  switch (id) {
    case 'dot1':
      return '·';
    case 'dot2':
      return '··';
    case 'dot3':
      return '···';
    case 'dot4':
      return '····';
    case 'grace':
      return <Box sx={{ fontStyle: 'italic', fontWeight: 700 }}>g</Box>;
    case 'cue':
      return <Box sx={{ fontWeight: 700 }}>c</Box>;
    case 'graceSlash':
      return (
        <Box sx={{ fontStyle: 'italic', fontWeight: 700, textDecoration: 'line-through' }}>g</Box>
      );
    case 'voice1':
      return <VoiceLabel voice={1} name={t.voice || 'Voice'} />;
    case 'voice2':
      return <VoiceLabel voice={2} name={t.voice || 'Voice'} />;
    case 'voice3':
      return <VoiceLabel voice={3} name={t.voice || 'Voice'} />;
    case 'voice4':
      return <VoiceLabel voice={4} name={t.voice || 'Voice'} />;
    case 'enharmonic':
      return '♯/♭';
    case 'cautionary':
      return '(♮)';
    case 'bracketed':
      return '[♮]';
    case 'beamJoin':
      return t.join || 'JOIN';
    case 'beamBreak':
      return t.break || 'BREAK';
    case 'crossStaffUp':
      return <CrossStaffUpIcon fontSize="small" />;
    case 'crossStaffDown':
      return <CrossStaffDownIcon fontSize="small" />;
    case 'crossStaffReset':
      return <CrossStaffResetIcon fontSize="small" />;
    case 'deadNote':
      return <Glyph weight={800}>✕</Glyph>;
    case 'noteheadParenthesized':
      return <Glyph>(●)</Glyph>;
    case 'noteheadBracketed':
      return <Glyph>[●]</Glyph>;
    case 'noteheadHidden':
      return <Box sx={{ fontWeight: 700, opacity: 0.45 }}>○̸</Box>;
    case 'timeSignature':
      return <Glyph>4/4</Glyph>;
    case 'keySignature':
      return <KeySignatureIcon />;
    case 'pickup':
      return <Glyph>P</Glyph>;
    case 'tempo':
      return <Glyph>bpm</Glyph>;
    case 'slashNotation':
      return <Box sx={{ fontSize: 17, fontWeight: 800, fontStyle: 'italic' }}>///</Box>;
    case 'increaseDuration':
      return <Glyph size={13}>×2</Glyph>;
    case 'decreaseDuration':
      return <Glyph size={13}>÷2</Glyph>;
    case 'repeatStart':
      return <Glyph>||:</Glyph>;
    case 'repeatEnd':
      return <Glyph>:||</Glyph>;
    case 'repeatCount':
      return <Box sx={{ fontSize: 14, fontWeight: 800, fontStyle: 'italic' }}>×n</Box>;
    case 'systemBreak':
      return <Glyph>↵</Glyph>;
    case 'pageBreak':
      return <Glyph size={13}>Pg</Glyph>;
    case 'movementBreak':
      return <Glyph size={12}>Mvt</Glyph>;
    case 'smartPageTurns':
      return <WordIcon>V.S.</WordIcon>;
    case 'cueStaffSize':
      return <WordIcon>75%</WordIcon>;
    case 'ossia':
      return <WordIcon>ossia</WordIcon>;
    case 'divisi':
      return <WordIcon>div.</WordIcon>;
    case 'polymeter':
      return <Glyph size={12}>3|4</Glyph>;
    case 'cueNotesGen':
      return <WordIcon>cue</WordIcon>;
    case 'condenseParts':
      return <WordIcon>a 2</WordIcon>;
    case 'harpPedals':
      return <Glyph size={11}>┼┼│┼┼</Glyph>;
    // Roadmap words are set in the score as text, so the button shows that same
    // text rather than a glyph — what you click is what lands on the page.
    case 'dalCapo':
      return <WordIcon>D.C.</WordIcon>;
    case 'dalSegno':
      return <WordIcon>D.S.</WordIcon>;
    case 'toCoda':
      return <WordIcon>To Coda</WordIcon>;
    case 'fine':
      return <WordIcon>Fine</WordIcon>;
    case 'chordSymbol':
      return <Glyph size={14}>C7</Glyph>;
    case 'romanNumeral':
      return (
        <Box sx={{ fontFamily: 'serif', fontStyle: 'italic', fontSize: 14, fontWeight: 700 }}>
          V7
        </Box>
      );
    case 'sticking':
      return <Box sx={{ fontSize: 13, fontWeight: 800, letterSpacing: '0.5px' }}>L R</Box>;
    case 'figuredBass':
      return (
        <Box
          sx={{
            fontFamily: 'serif',
            fontSize: 10,
            fontWeight: 700,
            lineHeight: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <span>6</span>
          <span>4</span>
        </Box>
      );
    case 'pedalStyleText':
      return t.pedalStyleText || 'Text';
    case 'pedalStyleBracket':
      return t.pedalStyleBracket || 'Line';
    case 'pedalStyleMixed':
      return t.pedalStyleMixed || 'Mix';
    default:
      break;
  }

  if (id.startsWith('volta')) return <Glyph>{`${cfg.actionValue}.`}</Glyph>;

  // Technique text: the button shows exactly what lands on the page.
  if (id.startsWith('tech') && typeof cfg.actionValue === 'string') {
    return (
      <Box sx={{ fontFamily: 'serif', fontStyle: 'italic', fontSize: 12, fontWeight: 600 }}>
        {cfg.actionValue}
      </Box>
    );
  }

  // Dynamics are set in the score's music font, so the button shows the same.
  if (DYNAMIC_IDS.has(id)) {
    return (
      <Box sx={{ fontFamily: 'serif', fontStyle: 'italic', fontWeight: 900 }}>
        {cfg.label || String(cfg.value)}
      </Box>
    );
  }
  if (id.startsWith('textCrescendo') || id.startsWith('textDecrescendo')) {
    return (
      <Box sx={{ fontFamily: 'serif', fontStyle: 'italic', fontWeight: 700, fontSize: '0.9rem' }}>
        {cfg.label}
      </Box>
    );
  }
  if (NOTEHEAD_LABELS[String(cfg.value)]) return NOTEHEAD_LABELS[String(cfg.value)];

  return cfg.label;
}

const DYNAMIC_IDS = new Set([
  'pppppp',
  'ppppp',
  'pppp',
  'ppp',
  'pp',
  'p',
  'mp',
  'mf',
  'f',
  'ff',
  'fff',
  'ffff',
  'fffff',
  'ffffff',
  'sf',
  'sfz',
  'sffz',
  'fz',
  'rf',
  'rfz',
  'fp',
  'pf',
  'mfp',
  'fzp',
  'sfp',
  'sfpp',
  'n',
]);

/** Human title, preferring a translated string over a de-camel-cased id. */
export function titleFor(
  cfg: PaletteItemConfig<unknown>,
  translations: Record<string, string>,
): string {
  const t = translations ?? {};
  const byLabelKey = cfg.labelKey ? t[cfg.labelKey] : undefined;
  if (typeof byLabelKey === 'string' && byLabelKey) return byLabelKey;
  if (typeof t[cfg.id] === 'string' && t[cfg.id]) return t[cfg.id];

  const added = t[`add${cfg.id.charAt(0).toUpperCase()}${cfg.id.slice(1)}`];
  if (typeof added === 'string' && added) return added;
  const tooltip = t[`${cfg.id}Tooltip`];
  if (typeof tooltip === 'string' && tooltip) return tooltip;

  if (cfg.value && typeof t[String(cfg.value)] === 'string') return t[String(cfg.value)];

  return cfg.id
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])(\d+)/g, '$1 $2')
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Selection state and click behaviour. Items carrying an `actionKey` are driven
 * straight from config; the rest are the handful whose state is derived from
 * something more than a single prop.
 */
function stateFor(
  cfg: PaletteItemConfig<unknown>,
  props: Props,
): {
  selected: boolean;
  disabled?: boolean;
  disabledReasonKey?: string;
  isStateful: boolean;
  action: (event?: React.MouseEvent<HTMLElement>) => void;
} {
  const p = props;
  const id = cfg.id;
  const val = cfg.value;
  const av = cfg.actionValue;
  const noop = { selected: false, isStateful: false, action: () => {} };

  const call = (key: string, arg?: unknown) => {
    const fn = p[key] as ((a?: unknown) => void) | undefined;
    fn?.(arg);
  };

  switch (id) {
    case 'rest':
      return {
        selected: !!p.isRestMode,
        isStateful: true,
        action: () => p.onRestModeChange?.(!p.isRestMode),
      };
    case 'dot1':
    case 'dot2':
    case 'dot3':
    case 'dot4': {
      const n = av as number;
      return {
        selected: p.dotCount === n,
        isStateful: true,
        action: () => p.onDottedChange?.(p.dotCount === n ? 0 : n),
      };
    }
    case 'triplet':
    case 'quintuplet':
    case 'septuplet': {
      const actual = { triplet: 3, quintuplet: 5, septuplet: 7 }[id] as number;
      const normal = actual === 3 ? 2 : 4;
      return {
        selected: p.currentTuplet?.actual === actual && p.currentTuplet?.normal === normal,
        isStateful: true,
        action: () => p.onTupletChange?.(actual, normal),
      };
    }
    case 'tupletStyle': {
      // Cycles the three styles worth one click: bracket and figure, figure alone (which is
      // what a beamed group wants, the beam already doing the bracket's work), then neither.
      // Disabled with nothing selected, because there is no group to restyle.
      const style = tupletStyleOf(p.currentTuplet);
      const next: TupletStyle =
        style === 'bracket' ? 'number' : style === 'number' ? 'none' : 'bracket';
      return {
        selected: false,
        isStateful: false,
        disabled: !p.currentTuplet,
        action: () => p.onTupletStyleChange?.(next),
      };
    }
    case 'tupletCustom': {
      const ct = p.currentTuplet;
      const isPreset =
        !ct ||
        (ct.actual === 3 && ct.normal === 2) ||
        (ct.actual === 5 && ct.normal === 4) ||
        (ct.actual === 7 && ct.normal === 4);
      return {
        selected: !isPreset,
        isStateful: true,
        action: () => p.onOpenTupletDialog?.(),
      };
    }
    case 'tupletNested':
      return {
        selected: !!p.isNestedTuplet,
        isStateful: true,
        action: () => p.onNestedTupletChange?.(!p.isNestedTuplet),
      };
    case 'grace':
      return {
        selected: !!p.isGrace,
        isStateful: true,
        action: () => p.onGraceChange?.(!p.isGrace),
      };
    case 'cue':
      return { selected: !!p.isCue, isStateful: true, action: () => p.onCueChange?.(!p.isCue) };
    case 'graceSlash':
      return {
        selected: !!p.graceSlash,
        isStateful: true,
        action: () => p.onGraceSlashChange?.(!p.graceSlash),
      };
    case 'graceAfter':
      return {
        selected: !!p.isGraceAfter,
        isStateful: true,
        action: () => p.onGraceAfterChange?.(!p.isGraceAfter),
      };
    case 'voice1':
    case 'voice2':
    case 'voice3':
    case 'voice4': {
      const v = av as number;
      return {
        selected: p.activeVoice === v,
        isStateful: true,
        action: () => p.onVoiceChange?.(v),
      };
    }
    case 'enharmonic':
      return { selected: false, isStateful: false, action: () => p.onToggleEnharmonic?.() };
    case 'cautionary': {
      const d = p.accidentalDisplay ?? {};
      return {
        selected: !!d.cautionary,
        isStateful: true,
        action: () => {
          const next = !d.cautionary;
          p.onAccidentalDisplayChange?.({
            ...d,
            cautionary: next,
            parenthesized: next ? (d.parenthesized ?? true) : false,
            bracketed: next ? false : d.bracketed,
          });
        },
      };
    }
    case 'bracketed': {
      const d = p.accidentalDisplay ?? {};
      return {
        selected: !!d.bracketed,
        isStateful: true,
        action: () => {
          const next = !d.bracketed;
          p.onAccidentalDisplayChange?.({
            ...d,
            bracketed: next,
            cautionary: next ? false : d.cautionary,
            parenthesized: next ? false : d.parenthesized,
          });
        },
      };
    }
    case 'tie':
      return { selected: !!p.isTied, isStateful: true, action: () => p.onTieChange?.(!p.isTied) };
    case 'slur':
      return {
        selected: !!p.isSlurred,
        isStateful: true,
        action: () => p.onSlurChange?.(!p.isSlurred),
      };
    case 'tieDashed':
      return {
        selected: !!p.isTieDashed,
        isStateful: true,
        action: () => p.onTieDashedChange?.(),
      };
    case 'slurDashed':
      return {
        selected: !!p.isSlurDashed,
        isStateful: true,
        action: () => p.onSlurDashedChange?.(),
      };
    case 'slurSCurve':
      return {
        selected: !!p.isSlurSCurve,
        isStateful: true,
        action: () => p.onSlurSCurveChange?.(),
      };
    case 'laissezVibrer':
      return {
        selected: !!p.isLaissezVibrer,
        isStateful: true,
        action: () => p.onLaissezVibrerChange?.(),
      };
    case 'harmonicNatural':
      return {
        selected: p.selectedHarmonic?.type === HarmonicType.Natural,
        isStateful: true,
        action: () => p.onNaturalHarmonicToggle?.(),
      };
    case 'upbow':
    case 'downbow':
      return {
        selected: p.selectedBowing === av,
        isStateful: true,
        action: () => p.onBowingChange?.((p.selectedBowing === av ? null : av) as Bowing | null),
      };
    case 'beamJoin':
    case 'beamBreak':
      return {
        selected: false,
        isStateful: false,
        action: () => p.onBeamingChange?.(av as 'join' | 'break'),
      };
    case 'lineBracket':
    case 'lineDashes':
      return {
        selected: false,
        // The line runs between two notes, so it needs two of them.
        disabled: !p.onAddBracketLine || p.canAddBracketLine === false,
        disabledReasonKey: 'needsTwoNotes',
        isStateful: false,
        action: () => p.onAddBracketLine?.(av as 'bracket' | 'dashes'),
      };
    // ── Second Behind Bars pass (`RUL-*`) ──────────────────────────────────
    case 'courtesyNextBar': {
      const mode = p.courtesyAccidentalMode ?? 'none';
      return {
        selected: mode !== 'none',
        isStateful: true,
        // Off clears the octave reminders too: they are an extension of this one.
        action: () => p.onCourtesyAccidentalModeChange?.(mode === 'none' ? 'nextBar' : 'none'),
      };
    }
    case 'courtesyOctaves': {
      const mode = p.courtesyAccidentalMode ?? 'none';
      return {
        selected: mode === 'nextBarAndOctaves',
        isStateful: true,
        action: () =>
          p.onCourtesyAccidentalModeChange?.(
            mode === 'nextBarAndOctaves' ? 'nextBar' : 'nextBarAndOctaves',
          ),
      };
    }
    case 'multiRestsAuto':
      return {
        selected: !!p.isGroupingMultiRests,
        isStateful: true,
        action: () => p.onGroupMultiRestsChange?.(!p.isGroupingMultiRests),
      };
    case 'regroupRhythm':
      return { selected: false, isStateful: false, action: () => p.onRegroupRhythm?.() };
    case 'beamBreakSecondary':
      return {
        selected: !!p.isSecondaryBeamBreak,
        disabled: !p.canBreakSecondaryBeam,
        disabledReasonKey: 'needsBeamableNote',
        isStateful: true,
        action: () => p.onSecondaryBeamBreakChange?.(!p.isSecondaryBeamBreak),
      };
    case 'beamStemlet':
      return {
        selected: !!p.isStemlet,
        isStateful: true,
        action: () => p.onStemletChange?.(!p.isStemlet),
      };
    case 'beamFrench':
      return {
        selected: !!p.isFrenchBeam,
        disabled: !p.canBeamFan,
        disabledReasonKey: 'needsBeamedNotes',
        isStateful: true,
        action: () => p.onFrenchBeamChange?.(!p.isFrenchBeam),
      };
    case 'beamCrossBarline':
      return {
        selected: !!p.isCrossBarlineBeam,
        isStateful: true,
        action: () => p.onCrossBarlineBeamChange?.(!p.isCrossBarlineBeam),
      };
    case 'hairpinNiente':
      return {
        selected: !!p.isHairpinNiente,
        disabled: !p.canHairpinNiente,
        disabledReasonKey: 'needsHairpin',
        isStateful: true,
        action: () => p.onHairpinNienteChange?.(!p.isHairpinNiente),
      };
    case 'beamFanAccel':
    case 'beamFanRit':
      return {
        selected: p.selectedBeamFan === av,
        // The fan belongs to a beam group, so there has to be one under the selection.
        disabled: !p.canBeamFan,
        disabledReasonKey: 'needsBeamedNotes',
        isStateful: true,
        action: () => p.onBeamFanChange?.((p.selectedBeamFan === av ? null : av) as BeamFan | null),
      };
    case 'crossStaffUp': {
      const isSelected = !!p.isCrossStaffedUp;
      const isDisabled = !p.canCrossStaff || p.canCrossStaffUp === false;
      const disabledReasonKey = !p.canCrossStaff
        ? 'needsSecondStaff'
        : p.canCrossStaffUp === false
          ? 'cannotMoveStaffAbove'
          : undefined;
      return {
        selected: isSelected,
        disabled: isDisabled,
        disabledReasonKey,
        isStateful: true,
        action: () => {
          if (isSelected) {
            if (p.onCrossStaffReset) p.onCrossStaffReset();
            else p.onCrossStaffMove?.('down');
          } else {
            p.onCrossStaffMove?.('up');
          }
        },
      };
    }
    case 'crossStaffDown': {
      const isSelected = !!p.isCrossStaffedDown;
      const isDisabled = !p.canCrossStaff || p.canCrossStaffDown === false;
      const disabledReasonKey = !p.canCrossStaff
        ? 'needsSecondStaff'
        : p.canCrossStaffDown === false
          ? 'cannotMoveStaffBelow'
          : undefined;
      return {
        selected: isSelected,
        disabled: isDisabled,
        disabledReasonKey,
        isStateful: true,
        action: () => {
          if (isSelected) {
            if (p.onCrossStaffReset) p.onCrossStaffReset();
            else p.onCrossStaffMove?.('up');
          } else {
            p.onCrossStaffMove?.('down');
          }
        },
      };
    }
    case 'crossStaffReset': {
      const isDisabled = !p.canCrossStaff || !p.hasCrossStaff;
      const disabledReasonKey = !p.canCrossStaff
        ? 'needsSecondStaff'
        : !p.hasCrossStaff
          ? 'noCrossStaffActive'
          : undefined;
      return {
        selected: false,
        disabled: isDisabled,
        disabledReasonKey,
        isStateful: false,
        action: () => p.onCrossStaffReset?.(),
      };
    }
    case 'stemUp':
    case 'stemDown':
      return {
        selected: p.selectedStemDirection === av,
        isStateful: true,
        action: () =>
          p.onStemDirectionChange?.(p.selectedStemDirection === av ? null : (av as 'up' | 'down')),
      };
    case 'deadNote':
      return {
        selected: !!p.isDeadNote,
        isStateful: true,
        action: () => p.onDeadNoteChange?.(!p.isDeadNote),
      };
    case 'noteheadParenthesized':
    case 'noteheadBracketed':
    case 'noteheadHidden': {
      const key = av as 'parenthesized' | 'bracketed' | 'hidden';
      return {
        selected: !!p.noteheadDisplay?.[key],
        isStateful: true,
        action: () => p.onNoteheadDisplayChange?.(key),
      };
    }
    // ── Expression ─────────────────────────────────────────────────────────
    case 'hairpinCrescendo':
    case 'hairpinDecrescendo':
      return {
        selected: p.selectedHairpin === av,
        isStateful: true,
        action: () =>
          p.onHairpinChange?.((p.selectedHairpin === av ? null : av) as HairpinType | null),
      };
    case 'textCrescendo':
    case 'textDecrescendo':
      return {
        selected: p.selectedTextHairpin === av,
        isStateful: true,
        action: () =>
          p.onTextHairpinChange?.((p.selectedTextHairpin === av ? null : av) as HairpinType | null),
      };
    // ── Ornament detail ────────────────────────────────────────────────────
    case 'ornamentAccidentalSharp':
    case 'ornamentAccidentalNatural':
    case 'ornamentAccidentalFlat':
      return {
        selected: p.ornamentAccidental === av,
        // The accidental names an ornament's auxiliary note, so it only means
        // anything with an ornament under it.
        disabled: !p.selectedOrnament,
        disabledReasonKey: 'needsOrnament',
        isStateful: true,
        action: () =>
          p.onOrnamentAccidentalChange?.(
            (p.ornamentAccidental === av ? null : av) as Accidental | null,
          ),
      };
    case 'fermataShort':
    case 'fermataLong':
    case 'fermataVeryLong':
      return {
        selected: p.selectedFermataShape === av,
        isStateful: true,
        action: () =>
          p.onFermataShapeChange?.(
            (p.selectedFermataShape === av ? null : av) as FermataShape | null,
          ),
      };
    case 'trillLine':
      return {
        selected: !!p.hasTrillLine,
        // The wavy line runs between notes, so it needs two of them. The
        // handler bails below that, which used to look like a dead button.
        disabled: !p.onTrillLineToggle || p.canApplyTrillLine === false,
        disabledReasonKey: 'needsTwoNotes',
        isStateful: true,
        action: () => p.onTrillLineToggle?.(),
      };
    case 'vibrato':
      return {
        selected: !!p.selectedVibrato,
        isStateful: true,
        action: () => p.onVibratoChange?.(p.selectedVibrato ? null : 'single'),
      };
    case 'tremoloSpan1':
    case 'tremoloSpan2':
    case 'tremoloSpan3':
      return {
        selected: p.tremoloSpanBeams === av,
        // The beams go *between* two stems, so this needs exactly two notes.
        disabled: !p.canApplyTremoloSpan,
        disabledReasonKey: 'needsExactlyTwoNotes',
        isStateful: true,
        action: () => p.onTremoloSpanChange?.(av as number),
      };
    // ── Spanners ───────────────────────────────────────────────────────────
    case 'arpeggioNormal':
    case 'arpeggioUp':
    case 'arpeggioDown':
    case 'nonArpeggiate':
    case 'arpeggioCrossStaff':
      return {
        selected: p.selectedArpeggio === av,
        isStateful: true,
        action: () =>
          p.onArpeggioChange?.((p.selectedArpeggio === av ? null : av) as Arpeggio | null),
      };
    case 'glissandoStraight':
    case 'glissandoWavy':
    case 'glissandoGliss':
    case 'glissandoPort':
    case 'glissandoArrow':
      return {
        selected: p.selectedGlissando === av,
        isStateful: true,
        action: () =>
          p.onGlissandoChange?.((p.selectedGlissando === av ? null : av) as GlissandoType | null),
      };
    case 'pedalSustain':
    case 'pedalSostenuto':
    case 'pedalUnaCorda':
      return {
        selected: p.selectedPedal === av,
        isStateful: true,
        action: () =>
          p.onPedalChange?.(
            (p.selectedPedal === av ? null : av) as 'sustain' | 'una-corda' | 'sostenuto' | null,
          ),
      };
    case 'pedalChange':
      return {
        selected: p.selectedPedalPlacement === 'change',
        disabled: !p.selectedPedal && !p.selectedPedalPlacement,
        disabledReasonKey: 'needsPedal',
        isStateful: true,
        action: () =>
          p.selectedPedalPlacement === 'change'
            ? p.onPedalChange?.(null)
            : p.onPedalEventChange?.('change'),
      };
    case 'pedalHalf':
      return {
        selected: p.selectedPedalPlacement === 'half',
        isStateful: true,
        action: () =>
          p.selectedPedalPlacement === 'half'
            ? p.onPedalChange?.(null)
            : p.onPedalEventChange?.('half'),
      };
    case 'handBracketLH':
    case 'handBracketRH':
      return {
        selected: false,
        isStateful: false,
        action: () => p.onAddHandBracket?.(av as 'LH' | 'RH'),
      };
    case 'harmonicArtificial4th':
    case 'harmonicArtificial5th':
      return {
        selected: false,
        isStateful: false,
        action: () => p.onAddArtificialHarmonic?.(av as '4th' | '5th'),
      };
    case 'sulStringI':
    case 'sulStringII':
    case 'sulStringIII':
    case 'sulStringIV':
      return {
        selected: false,
        isStateful: false,
        action: () => p.onAddSulString?.(av as 'I' | 'II' | 'III' | 'IV'),
      };
    case 'pedalStop':
      return {
        selected: p.selectedPedalPlacement === 'stop',
        disabled: !p.selectedPedal && !p.selectedPedalPlacement,
        disabledReasonKey: 'needsPedal',
        isStateful: true,
        action: () =>
          p.selectedPedalPlacement === 'stop'
            ? p.onPedalChange?.(null)
            : p.onPedalEventChange?.('stop'),
      };
    case 'pedalStyleText':
    case 'pedalStyleBracket':
    case 'pedalStyleMixed':
      return {
        selected: p.selectedPedalStyle === av,
        isStateful: true,
        action: () => p.onPedalStyleChange?.(av as 'text' | 'bracket' | 'mixed'),
      };
    case 'ottava8va':
    case 'ottava8vb':
    case 'ottava15ma':
    case 'ottava15mb':
    case 'ottava22ma':
    case 'ottava22mb':
      return {
        selected: p.selectedOttava === av,
        isStateful: true,
        action: () =>
          p.onOttavaChange?.((p.selectedOttava === av ? null : av) as OttavaType | null),
      };
    // ── Measures ───────────────────────────────────────────────────────────
    // Opens the export menu, which anchors itself to the button clicked.
    case 'exportScore':
      return {
        selected: false,
        isStateful: false,
        action: (event) =>
          (p.handleExportClick as ((e?: React.MouseEvent<HTMLElement>) => void) | undefined)?.(
            event,
          ),
      };
    case 'fingering':
      return {
        selected: !!p.selectedFingering,
        isStateful: true,
        action: () =>
          p.onFingeringChange?.(p.selectedFingering === 5 ? null : (p.selectedFingering || 0) + 1),
      };
    default:
      break;
  }

  // Measure items resolve their selected-ness from the selected measure, so the
  // palette shows what the score actually holds.
  if (cfg.actionKey === 'onAddRoadmapDirection') {
    return {
      selected: (p.roadmapDirections ?? []).includes(av as string),
      isStateful: true,
      action: () => call(cfg.actionKey!, av),
    };
  }
  if (cfg.actionKey === 'onSetBarlineStyle') {
    return {
      selected: p.currentBarlineStyle === av,
      isStateful: true,
      action: () => call(cfg.actionKey!, av),
    };
  }
  if (cfg.actionKey === 'onAddVolta') {
    return {
      selected: (p.currentVoltaNumbers ?? []).includes(av as number),
      isStateful: true,
      action: () => call(cfg.actionKey!, av),
    };
  }
  if (cfg.actionKey === 'onAddRepeat') {
    return {
      selected: (p.currentRepeatTypes ?? []).includes(av as 'start' | 'end'),
      isStateful: true,
      action: () => call(cfg.actionKey!, av),
    };
  }
  if (cfg.actionKey === 'onMeasureRepeatChange') {
    return {
      selected: p.currentMeasureRepeat === av,
      isStateful: true,
      action: () => call(cfg.actionKey!, av),
    };
  }
  if (cfg.actionKey === 'onUnmeteredChange') {
    return {
      selected: !!p.isUnmetered,
      isStateful: true,
      action: () => call(cfg.actionKey!, !p.isUnmetered),
    };
  }
  if (cfg.actionKey === 'onSlashNotationChange') {
    return {
      selected: !!p.isSlashNotation,
      isStateful: true,
      action: () => call(cfg.actionKey!, !p.isSlashNotation),
    };
  }
  if (cfg.actionKey === 'onAddTechniqueText') {
    return {
      selected: p.selectedStaffText === av,
      isStateful: true,
      action: () => call(cfg.actionKey!, av),
    };
  }
  if (cfg.actionKey === 'onMetricModulationChange') {
    return {
      selected: p.activeMetricModulation === av,
      isStateful: true,
      action: () => call(cfg.actionKey!, av),
    };
  }

  if (cfg.id === 'movementBreak') {
    return {
      selected: !!p.hasMovement,
      isStateful: true,
      action: () => call(cfg.actionKey!),
    };
  }

  // Plain toggles and commands, driven entirely from config.
  if (cfg.isToggle && cfg.toggleKey) {
    const on = !!p[cfg.toggleKey];
    return { selected: on, isStateful: true, action: () => call(cfg.actionKey!, !on) };
  }
  if (cfg.actionKey) {
    return {
      selected: false,
      isStateful: false,
      action: () => call(cfg.actionKey!, av !== undefined ? av : undefined),
    };
  }

  // Value-driven groups: duration, accidental, articulation, dynamic, notehead,
  // ornament, colour. Each has one "currently selected" prop.
  const valueGroups: [
    Set<string> | ((c: PaletteItemConfig<unknown>) => boolean),
    unknown,
    string,
  ][] = [
    [DURATION_IDS, p.selectedDuration, 'onDurationChange'],
    [DYNAMIC_IDS, p.selectedDynamic, 'onDynamicChange'],
    [ORNAMENT_IDS, p.selectedOrnament, 'onOrnamentChange'],
  ];

  for (const [ids, current, handler] of valueGroups) {
    const match = ids instanceof Set ? ids.has(id) : ids(cfg);

    if (match) {
      return {
        selected: current === val,
        isStateful: true,
        action: () => call(handler, current === val ? null : val),
      };
    }
  }

  if (ACCIDENTAL_IDS.has(id)) {
    return {
      selected: p.selectedAccidental === val,
      isStateful: true,
      action: () =>
        p.onAccidentalChange?.((p.selectedAccidental === val ? null : val) as Accidental | null),
    };
  }
  if (NOTEHEAD_LABELS[String(val)] !== undefined) {
    return {
      selected: p.selectedNotehead === val,
      isStateful: true,
      action: () =>
        p.onNoteheadChange?.(
          p.selectedNotehead === val ? NoteheadShape.Normal : (val as NoteheadShape),
        ),
    };
  }
  if (typeof val === 'string' && val.startsWith('#')) {
    return {
      selected: p.selectedColor === val,
      isStateful: true,
      action: () => p.onColorChange?.(val as string),
    };
  }
  // Remaining value items are articulations.
  if (val !== undefined) {
    return {
      selected: p.selectedArticulation === val,
      isStateful: true,
      action: () =>
        p.onArticulationChange?.(p.selectedArticulation === val ? null : (val as Articulation)),
    };
  }

  return noop;
}

/**
 * Score-wide controls with no place in assignment work: the instruments, key and layout of
 * an assignment are the teacher's, its title is set by the school, and a copy of a student's
 * work in someone's own library is not theirs to make. A reviewer does not save the score.
 */
export const ASSIGNMENT_HIDDEN_ITEMS: Record<'student' | 'review', ReadonlySet<string>> = {
  student: new Set([
    'manageInstruments',
    'transposeScore',
    'concertPitch',
    'chordChartMode',
    'scoreInfo',
    'duplicateScore',
  ]),
  review: new Set([
    'manageInstruments',
    'transposeScore',
    'concertPitch',
    'chordChartMode',
    'scoreInfo',
    'duplicateScore',
    'saveScore',
  ]),
};

/**
 * Turn one submenu's item ids into renderable buttons, dropping anything the
 * current palette tier or context hides.
 */
export function resolveSubmenuItems(
  itemIds: string[],
  props: Props,
  opts: { advancedPalette?: boolean; t: Record<string, string>; activeProfile?: ShortcutProfile },
): ResolvedPaletteItem[] {
  const { advancedPalette, activeProfile } = opts;
  const t = opts.t ?? {};

  return itemIds
    .map((id) => {
      const cfg = getPaletteItemConfig(id);
      if (!cfg) return null;
      if (!advancedPalette && cfg.isAdvanced) return null;
      // The grace-note slash only means anything on a grace note.
      if (id === 'graceSlash' && !props.isGrace) return null;
      if (id === 'showOriginalPdf' && !props.hasSourcePdf) return null;
      // No save handler (e.g. a read-only embed): saving would go nowhere.
      if (id === 'saveScore' && !props.onSave) return null;
      // Duplicating goes through the host page, so it only exists where that page is listening.
      if (id === 'duplicateScore' && !props.onDuplicateScore) return null;
      if (props.assignmentWork && ASSIGNMENT_HIDDEN_ITEMS[props.assignmentWork].has(id)) {
        return null;
      }

      const { selected, disabled, disabledReasonKey, isStateful, action } = stateFor(cfg, props);
      const title = titleFor(cfg, t);

      // Reset-zoom shows the live percentage, so it reads as the current value
      // rather than an unlabelled command.
      const label =
        id === 'zoomReset' ? (
          <Box sx={{ fontSize: 11, fontWeight: 800, lineHeight: 1 }}>
            {`${Math.round((props.zoomLevel ?? 1) * 100)}%`}
          </Box>
        ) : (
          labelFor(cfg, t)
        );

      return {
        ...cfg,
        shortcut: getShortcutForPaletteItem(activeProfile, cfg),
        label,
        icon: iconFor(cfg, t, props),
        title,
        selected,
        disabled,
        disabledReason:
          disabled && disabledReasonKey ? t[disabledReasonKey] || undefined : undefined,
        isStateful,
        action,
      } as ResolvedPaletteItem;
    })
    .filter((x): x is ResolvedPaletteItem => x !== null);
}
