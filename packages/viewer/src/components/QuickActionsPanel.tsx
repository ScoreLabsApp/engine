import {
  ArrowDownward,
  ArrowUpward,
  AutoAwesome,
  BorderColorOutlined,
  ChatBubbleOutline,
  ContentCopy,
  ContentPaste,
  DeleteOutline,
  DragIndicator,
  EditOutlined,
  MoreHoriz,
  Piano,
  PushPin,
  PushPinOutlined,
  Repeat,
  StrikethroughS,
  SwapHoriz,
  SwapVert,
  TextFields,
  Undo,
  VisibilityOffOutlined,
} from '@mui/icons-material';
import { Box, Divider, IconButton, Paper, Tooltip, Typography } from '@mui/material';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Accidental } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { type SpecialAction, findShortcutLabel, useShortcuts } from '../contexts/ShortcutsContext';
import { trackEditorAction } from '../services/analytics';
import { memoByContent } from '../utils/memoProps';
import {
  type PanelOffset,
  type PanelRect,
  type QuickActionAnchor,
  type QuickActionContext,
  type QuickActionId,
  clampAnchorX,
  clampPanelOffset,
  getQuickActionIds,
} from '../utils/quickActions';
import {
  MeasureAfterIcon,
  MeasureBeforeIcon,
  QuarterNoteDotIcon,
  RestIcon,
  SlurIcon,
  TieIcon,
  TripletIcon,
} from './Toolbar/ToolbarIcons';

/** Everything the panel can invoke. All optional — a missing one disables its button. */
export interface QuickActionCallbacks {
  onUndo?: () => void;
  canUndo?: boolean;
  onPitchUp?: () => void;
  onPitchDown?: () => void;
  onOctaveShift?: (semitones: number) => void;
  onEnharmonic?: () => void;
  onIncreaseDuration?: () => void;
  onDecreaseDuration?: () => void;
  onDottedChange?: (count: number) => void;
  onAccidentalChange?: (accidental: Accidental | null) => void;
  onTieChange?: (tied: boolean) => void;
  onRestModeChange?: (isRest: boolean) => void;
  onSlurChange?: (slurred: boolean) => void;
  onAddChordSymbol?: () => void;
  onAddLyrics?: () => void;
  onOpenTupletDialog?: () => void;
  onTranspose?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onRepeatSelection?: () => void;
  onAddMeasureBefore?: () => void;
  onAddMeasureAfter?: () => void;
  onRemoveMeasure?: () => void;
  onChordify?: () => void;
  onHarmonize?: () => void;
  /** Opens the editor of a selected mark that has one — staff text, a chord, a tempo. */
  onEdit?: () => void;
  /** Moves a selected dynamic to the other side of its staff. */
  onFlip?: () => void;
  onDelete?: () => void;
  /** Reviewing: comment on, highlight, cross out the selected notes, or clear their marks. */
  onReviewComment?: () => void;
  onReviewHighlight?: () => void;
  onReviewCrossOut?: () => void;
  onReviewClear?: () => void;
  /** Reviewing: type text onto the score, above the selected notes. */
  onReviewText?: () => void;
  /** Opens the full palette for this context in the main toolbar. */
  onMore?: () => void;
}

export interface QuickActionsPanelProps {
  context: QuickActionContext;
  anchor: QuickActionAnchor;
  /** Layout-space width of the page the anchor sits on, for edge clamping. */
  pageWidth: number;
  zoomLevel: number;
  /** Touch or stylus workflow active: expose touch-sized targets and tablet actions. */
  isTouchMode?: boolean;
  /** Clipboard holds notes or measures ready to paste. */
  hasClipboard?: boolean;
  dotCount?: number;
  isTied?: boolean;
  isSlurred?: boolean;
  isPremiumUser?: boolean;
  onUpgrade?: (options?: { feature: string; tier?: 'premium' }) => void;
  actions: QuickActionCallbacks;
  /** What is selected, when that is not obvious from the notes — the name of a mark. */
  title?: string;
  /** Replaces the delete button's tooltip, e.g. to say why it is disabled. */
  deleteLabel?: string;
  /** Says where the flip button moves a selected dynamic to. */
  flipLabel?: string;
  /**
   * For a selected dynamic: the marks it is most likely to become, offered as one click each,
   * with the one it is now shown as active.
   */
  dynamicChoices?: {
    current: string;
    options: string[];
    onPick: (value: string) => void;
  };
  /** Reviewing: the ink colours on offer, the one in use, and what picking one does. */
  colorChoices?: {
    current: string;
    options: readonly string[];
    onPick: (color: string) => void;
  };
  /** Reviewing: which marks the selected notes already carry, shown as pressed buttons. */
  reviewState?: { commented: boolean; highlighted: boolean; crossedOut: boolean };
  /** When true, the panel is docked in a fixed bar instead of floating over the score. */
  isPinned?: boolean;
  /** Toggles between docked (pinned) and floating modes. */
  onTogglePin?: () => void;
  /** Hides the quick actions panel (can be re-enabled from the palette). */
  onHide?: () => void;
}

/** Screen-pixel gap between the staff system's bottom and the panel. */
const ANCHOR_GAP = 10;

/** Screen pixels an arrow key nudges the panel; Shift takes the bigger step. */
const NUDGE_STEP = 8;
const NUDGE_STEP_LARGE = 24;

const OFFSET_STORAGE_KEY = 'scorelabs_quick_actions_offset';

const NO_OFFSET: PanelOffset = { x: 0, y: 0 };

/**
 * Where the user has dragged the panel to, kept outside React.
 *
 * The panel unmounts on every selection change, during playback and while a note
 * is being dragged, so component state would put it back over the music each
 * time. localStorage carries the same choice across reloads.
 */
let storedOffset: PanelOffset | null = null;

function loadOffset(): PanelOffset {
  if (storedOffset) return storedOffset;

  storedOffset = NO_OFFSET;

  try {
    const raw = window.localStorage.getItem(OFFSET_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;

    if (parsed && typeof parsed === 'object') {
      const { x, y } = parsed as Record<string, unknown>;

      if (typeof x === 'number' && typeof y === 'number' && isFinite(x) && isFinite(y)) {
        storedOffset = { x, y };
      }
    }
  } catch {
    // Unreadable or blocked storage (private mode) — the anchored position is
    // a perfectly good default.
  }

  return storedOffset;
}

function saveOffset(offset: PanelOffset): void {
  storedOffset = offset;

  try {
    window.localStorage.setItem(OFFSET_STORAGE_KEY, JSON.stringify(offset));
  } catch {
    // Storage is optional; the offset still holds for this session.
  }
}

/**
 * The rect the panel has to stay inside: the nearest ancestor that clips. The
 * page sheet sets `overflow: hidden`, so a panel dragged past its edge is cut
 * rather than merely overhanging.
 */
function clippingBounds(el: HTMLElement): PanelRect {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const style = window.getComputedStyle(node);
    const clips = [style.overflow, style.overflowX, style.overflowY].some((v) => v !== 'visible');
    if (clips) return node.getBoundingClientRect();
  }

  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
}

interface ButtonSpec {
  id: QuickActionId;
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  /** Optional hold action (e.g. long-pressing pitch nudge jumps by a full octave). */
  onLongPress?: () => void;
  /** Special action whose profile binding is shown in the tooltip. */
  shortcutFor?: SpecialAction;
  /** Whether this control represents an on/off toggle state (exposes aria-pressed). */
  isToggle?: boolean;
  active?: boolean;
  disabled?: boolean;
  /** Charged as a premium feature — routed through the upgrade prompt when locked. */
  premiumFeature?: string;
  /** Starts a new visual group, drawn with a divider before it. */
  startsGroup?: boolean;
}

/** Re-renders only the buttons whose state changed; see `memoByContent`. */
const QuickActionButton = memoByContent(QuickActionButtonImpl);

export function QuickActionsPanel({
  context,
  anchor,
  pageWidth,
  zoomLevel,
  isTouchMode = false,
  hasClipboard = false,
  dotCount = 0,
  isTied = false,
  isSlurred = false,
  isPremiumUser = false,
  onUpgrade,
  actions,
  title,
  deleteLabel,
  flipLabel,
  dynamicChoices,
  colorChoices,
  reviewState,
  isPinned = false,
  onTogglePin,
  onHide,
}: QuickActionsPanelProps): React.JSX.Element | null {
  const { t } = useTranslation();
  const { activeProfile } = useShortcuts();
  const paperRef = useRef<HTMLDivElement | null>(null);
  const [panelWidth, setPanelWidth] = useState(0);
  const [accidentalAnchor, setAccidentalAnchor] = useState<HTMLElement | null>(null);

  // ── Dragging ───────────────────────────────────────────────────────────────
  // The panel docks under the selection, which is exactly where the next system
  // of music is, so it has to be possible to push it out of the way.
  const [offset, setOffset] = useState<PanelOffset>(loadOffset);
  // The DOM reflects this ref at layout time, so measurements can subtract it to
  // recover where the panel sits unmoved.
  const offsetRef = useRef(offset);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    base: PanelOffset;
    /** Where the panel sits with no offset, measured once at drag start. */
    rest: PanelRect;
    bounds: PanelRect;
  } | null>(null);

  const applyOffset = useCallback((next: PanelOffset): void => {
    offsetRef.current = next;
    setOffset(next);
  }, []);

  /** Where the panel would sit with no offset applied, in screen pixels. */
  const measureRest = useCallback((el: HTMLElement): PanelRect => {
    const rect = el.getBoundingClientRect();
    const { x, y } = offsetRef.current;

    return {
      left: rect.left - x,
      top: rect.top - y,
      right: rect.right - x,
      bottom: rect.bottom - y,
    };
  }, []);

  const clampToBounds = useCallback(
    (next: PanelOffset): PanelOffset => {
      const el = paperRef.current;
      if (!el) return next;

      return clampPanelOffset(next, measureRest(el), clippingBounds(el));
    },
    [measureRest],
  );

  // The panel counter-scales to a net scale of 1, so its untransformed width is
  // already its screen width — no zoom correction needed on the measurement.
  useLayoutEffect(() => {
    const el = paperRef.current;
    if (!el) return;

    const measure = (): void => setPanelWidth(el.offsetWidth);
    measure();

    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(measure);
    observer.observe(el);

    return () => observer.disconnect();
  }, [context]);

  const handleDragStart = useCallback(
    (e: React.PointerEvent<HTMLElement>): void => {
      const el = paperRef.current;
      if (!el || e.button !== 0) return;

      // Keeps the canvas focused, so the shortcuts these buttons mirror still
      // work the moment the drag ends.
      e.preventDefault();
      e.stopPropagation();

      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        base: offsetRef.current,
        rest: measureRest(el),
        bounds: clippingBounds(el),
      };

      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [measureRest],
  );

  const handleDragMove = useCallback(
    (e: React.PointerEvent<HTMLElement>): void => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      applyOffset(
        clampPanelOffset(
          {
            x: drag.base.x + (e.clientX - drag.startX),
            y: drag.base.y + (e.clientY - drag.startY),
          },
          drag.rest,
          drag.bounds,
        ),
      );
    },
    [applyOffset],
  );

  const handleDragEnd = useCallback((e: React.PointerEvent<HTMLElement>): void => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;

    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    saveOffset(offsetRef.current);
  }, []);

  const resetOffset = useCallback((): void => {
    applyOffset(NO_OFFSET);
    saveOffset(NO_OFFSET);
  }, [applyOffset]);

  /** Arrow keys move the panel too, so the handle is not mouse-only. */
  const handleDragKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>): void => {
      const step = e.shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP;
      const delta: Record<string, PanelOffset> = {
        ArrowLeft: { x: -step, y: 0 },
        ArrowRight: { x: step, y: 0 },
        ArrowUp: { x: 0, y: -step },
        ArrowDown: { x: 0, y: step },
      };

      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        // Enter/Space have nothing else to do here, so they reset alongside
        // Escape — the keyboard equivalent of double-clicking the handle.
        e.preventDefault();
        e.stopPropagation();
        resetOffset();
        return;
      }

      const move = delta[e.key];
      if (!move) return;

      // Otherwise the arrow keys would also walk the selection along the staff.
      e.preventDefault();
      e.stopPropagation();

      applyOffset(
        clampToBounds({ x: offsetRef.current.x + move.x, y: offsetRef.current.y + move.y }),
      );
      saveOffset(offsetRef.current);
    },
    [applyOffset, clampToBounds, resetOffset],
  );

  // An offset that cleared the music beside one note can hang the panel off the
  // page beside another, and the page clips whatever leaves it — so re-check the
  // offset every time the panel re-anchors.
  useLayoutEffect(() => {
    if (dragRef.current) return;

    const next = clampToBounds(offsetRef.current);

    if (next.x !== offsetRef.current.x || next.y !== offsetRef.current.y) {
      applyOffset(next);
    }
  }, [
    anchor.x,
    anchor.y,
    anchor.pageIndex,
    context,
    panelWidth,
    zoomLevel,
    clampToBounds,
    applyOffset,
  ]);

  const closeAccidentalPicker = useCallback(() => setAccidentalAnchor(null), []);

  const run = useCallback(
    (spec: ButtonSpec): void => {
      trackEditorAction(spec.id, 'quick_actions');
      if (spec.premiumFeature && !isPremiumUser) {
        onUpgrade?.({ feature: spec.premiumFeature, tier: 'premium' });
        return;
      }

      spec.onClick?.();
    },
    [isPremiumUser, onUpgrade],
  );

  const specs: Record<QuickActionId, ButtonSpec> = {
    undo: {
      id: 'undo',
      label: t.undo,
      icon: <Undo sx={{ fontSize: 18 }} />,
      onClick: actions.onUndo,
      disabled: actions.canUndo === false || !actions.onUndo,
    },
    'pitch-down': {
      id: 'pitch-down',
      label: t.pitchDown,
      icon: <ArrowDownward sx={{ fontSize: 18 }} />,
      onClick: actions.onPitchDown,
      onLongPress: actions.onOctaveShift
        ? () => {
            trackEditorAction('octave_down', 'quick_actions');
            actions.onOctaveShift?.(-12);
          }
        : undefined,
      shortcutFor: 'pitch-down',
      startsGroup: true,
    },
    'pitch-up': {
      id: 'pitch-up',
      label: t.pitchUp,
      icon: <ArrowUpward sx={{ fontSize: 18 }} />,
      onClick: actions.onPitchUp,
      onLongPress: actions.onOctaveShift
        ? () => {
            trackEditorAction('octave_up', 'quick_actions');
            actions.onOctaveShift?.(12);
          }
        : undefined,
      shortcutFor: 'pitch-up',
    },
    'duration-down': {
      id: 'duration-down',
      label: t.decreaseDuration,
      icon: <Glyph>÷2</Glyph>,
      onClick: actions.onDecreaseDuration,
      shortcutFor: 'duration-down',
      startsGroup: true,
    },
    'duration-up': {
      id: 'duration-up',
      label: t.increaseDuration,
      icon: <Glyph>×2</Glyph>,
      onClick: actions.onIncreaseDuration,
      shortcutFor: 'duration-up',
    },
    dot: {
      id: 'dot',
      label: t.dot,
      icon: <QuarterNoteDotIcon />,
      onClick: () => actions.onDottedChange?.(dotCount ? 0 : 1),
      shortcutFor: 'toggle-dot',
      isToggle: true,
      active: dotCount > 0,
    },
    accidental: {
      id: 'accidental',
      label: t.accidentals,
      icon: <Glyph size={17}>♯</Glyph>,
      // Handled separately: this one opens the sharp/flat/natural picker rather
      // than firing an action, because cycling three states blind is worse.
      onClick: undefined,
      startsGroup: isTouchMode,
    },
    tie: {
      id: 'tie',
      label: t.tieTooltip,
      icon: <TieIcon />,
      onClick: () => actions.onTieChange?.(!isTied),
      isToggle: true,
      active: isTied,
    },
    'to-note': {
      id: 'to-note',
      label: t.quickActionsToNote,
      icon: <RestIcon />,
      onClick: () => actions.onRestModeChange?.(false),
      shortcutFor: 'rest-mode',
    },
    slur: {
      id: 'slur',
      label: t.slurTooltip,
      icon: <SlurIcon />,
      onClick: () => actions.onSlurChange?.(!isSlurred),
      isToggle: true,
      active: isSlurred,
      startsGroup: context === 'range' && isTouchMode,
    },
    'chord-symbol': {
      id: 'chord-symbol',
      label: t.markingChordSymbol,
      icon: <Glyph size={12}>Cm7</Glyph>,
      onClick: actions.onAddChordSymbol,
      startsGroup: true,
    },
    lyrics: {
      id: 'lyrics',
      label: t.lyrics,
      icon: <TextFields sx={{ fontSize: 17 }} />,
      onClick: actions.onAddLyrics,
    },
    tuplet: {
      id: 'tuplet',
      label: t.tuplet,
      icon: <TripletIcon />,
      onClick: actions.onOpenTupletDialog,
    },
    transpose: {
      id: 'transpose',
      label: t.transpose,
      icon: <SwapHoriz sx={{ fontSize: 18 }} />,
      onClick: actions.onTranspose,
    },
    copy: {
      id: 'copy',
      label: t.copy,
      icon: <ContentCopy sx={{ fontSize: 17 }} />,
      onClick: actions.onCopy,
      startsGroup: true,
    },
    paste: {
      id: 'paste',
      label: t.paste,
      icon: <ContentPaste sx={{ fontSize: 17 }} />,
      onClick: actions.onPaste,
      disabled: !hasClipboard || !actions.onPaste,
      startsGroup: context === 'rest',
    },
    repeat: {
      id: 'repeat',
      label: t.ctxDuplicate || t.repeatSelection,
      icon: <Repeat sx={{ fontSize: 18 }} />,
      onClick: actions.onRepeatSelection,
      shortcutFor: 'repeat-selection',
    },
    'measure-before': {
      id: 'measure-before',
      label: t.addMeasureBefore,
      icon: <MeasureBeforeIcon sx={{ fontSize: 20 }} />,
      onClick: actions.onAddMeasureBefore,
      startsGroup: true,
    },
    'measure-after': {
      id: 'measure-after',
      label: t.addMeasureAfter,
      icon: <MeasureAfterIcon sx={{ fontSize: 20 }} />,
      onClick: actions.onAddMeasureAfter,
    },
    'remove-measure': {
      id: 'remove-measure',
      label: t.removeMeasure,
      icon: <DeleteOutline sx={{ fontSize: 18 }} />,
      onClick: actions.onRemoveMeasure,
      startsGroup: true,
    },
    chordify: {
      id: 'chordify',
      label: t.chordify,
      icon: <Piano sx={{ fontSize: 18 }} />,
      onClick: actions.onChordify,
      premiumFeature: 'Chordify',
      startsGroup: true,
    },
    harmonize: {
      id: 'harmonize',
      label: t.aiHarmonizer,
      icon: <AutoAwesome sx={{ fontSize: 18 }} />,
      onClick: actions.onHarmonize,
      premiumFeature: 'AI Harmonizer',
      startsGroup: context === 'range',
    },
    edit: {
      id: 'edit',
      label: t.markingEdit,
      icon: <EditOutlined sx={{ fontSize: 18 }} />,
      onClick: actions.onEdit,
      startsGroup: true,
    },
    flip: {
      id: 'flip',
      label: flipLabel ?? '',
      icon: <SwapVert sx={{ fontSize: 18 }} />,
      onClick: actions.onFlip,
      startsGroup: true,
    },
    'review-comment': {
      id: 'review-comment',
      label: reviewState?.commented ? t.reviewEditComment : t.reviewComment,
      icon: <ChatBubbleOutline sx={{ fontSize: 18 }} />,
      onClick: actions.onReviewComment,
      isToggle: true,
      active: reviewState?.commented,
    },
    'review-add-text': {
      id: 'review-add-text',
      label: t.reviewText,
      icon: <TextFields sx={{ fontSize: 18 }} />,
      onClick: actions.onReviewText,
    },
    'review-highlight': {
      id: 'review-highlight',
      label: t.reviewHighlight,
      icon: <BorderColorOutlined sx={{ fontSize: 18 }} />,
      onClick: actions.onReviewHighlight,
      isToggle: true,
      active: reviewState?.highlighted,
    },
    'review-cross-out': {
      id: 'review-cross-out',
      label: t.reviewCrossOut,
      icon: <StrikethroughS sx={{ fontSize: 18 }} />,
      onClick: actions.onReviewCrossOut,
      isToggle: true,
      active: reviewState?.crossedOut,
    },
    'review-clear': {
      id: 'review-clear',
      label: t.reviewClearMarks,
      icon: <DeleteOutline sx={{ fontSize: 18 }} />,
      onClick: actions.onReviewClear,
      startsGroup: true,
    },
    delete: {
      id: 'delete',
      label: deleteLabel ?? t.delete,
      icon: <DeleteOutline sx={{ fontSize: 18 }} />,
      onClick: actions.onDelete,
      shortcutFor: 'delete',
      startsGroup: true,
    },
  };

  const buttons = getQuickActionIds(context, {
    touch: isTouchMode,
    hasClipboard,
    includeUndo: Boolean(actions.onUndo),
  })
    .map((id) => specs[id])
    // Most marks have no editor of their own, and only a keyboard's dynamics flip; a button
    // that never works is noise.
    .filter((spec) => (spec.id !== 'edit' && spec.id !== 'flip') || !!spec.onClick);

  const left = clampAnchorX(anchor.x, pageWidth, panelWidth, zoomLevel);
  const maxToolbarWidth =
    pageWidth > 0
      ? `min(calc(100vw - 24px), ${Math.max(180, Math.floor(pageWidth * (zoomLevel || 1) - 16))}px)`
      : 'calc(100vw - 24px)';

  const paperContent = (
    <Paper
      ref={paperRef}
      elevation={isPinned ? 1 : 4}
      role="toolbar"
      aria-label={t.quickActionsLabel}
      data-analytics-context="quick_actions"
      // Keeps canvas focus so the keyboard shortcuts these buttons mirror
      // keep working straight after a click.
      onMouseDown={(e) => e.preventDefault()}
      sx={{
        display: 'flex',
        alignItems: 'center',
        // Inside the 0px-wide centering flex parent, `overflow-x: auto` sets automatic
        // `min-width` to 0 per CSS Flexbox §4.5 — `width: max-content` + `flexShrink: 0`
        // prevent the toolbar from collapsing to 0px while still capping at `maxWidth`.
        width: 'max-content',
        flexShrink: 0,
        gap: isTouchMode ? 0.5 : 0.25,
        px: isTouchMode ? 1 : 0.75,
        py: isTouchMode ? 0.625 : 0.5,
        maxWidth: isPinned ? 'calc(100vw - 96px)' : maxToolbarWidth,
        overflowX: 'auto',
        touchAction: 'pan-x',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
        borderRadius: '10px',
        border: '1px solid',
        borderColor: 'divider',
        bgcolor: 'background.paper',
        backdropFilter: 'blur(10px)',
        boxShadow: isPinned
          ? '0 2px 8px -2px rgba(0, 0, 0, 0.16)'
          : '0 6px 20px -6px rgba(0, 0, 0, 0.25)',
        whiteSpace: 'nowrap',
      }}
    >
      {!isPinned && (
        <>
          <Tooltip title={t.quickActionsDrag} arrow>
            <Box
              component="button"
              type="button"
              aria-label={t.quickActionsDrag}
              data-analytics-label="quick_actions_drag"
              onPointerDown={handleDragStart}
              onPointerMove={handleDragMove}
              onPointerUp={handleDragEnd}
              onPointerCancel={handleDragEnd}
              onLostPointerCapture={handleDragEnd}
              onDoubleClick={resetOffset}
              onKeyDown={handleDragKeyDown}
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                alignSelf: 'stretch',
                minInlineSize: isTouchMode ? 32 : 24,
                minBlockSize: isTouchMode ? 38 : 30,
                p: 0,
                border: 'none',
                background: 'transparent',
                color: 'text.disabled',
                cursor: 'grab',
                // Without this a touch drag scrolls the score instead.
                touchAction: 'none',
                WebkitUserSelect: 'none',
                userSelect: 'none',
                '@media (hover: hover)': {
                  '&:hover': { color: 'text.secondary' },
                },
                '&:active': { cursor: 'grabbing' },
                '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' },
              }}
            >
              <DragIndicator sx={{ fontSize: 16 }} aria-hidden="true" />
            </Box>
          </Tooltip>
          <Divider
            role="separator"
            orientation="vertical"
            aria-orientation="vertical"
            flexItem
            sx={{ mx: 0.5, my: 0.25, opacity: 0.4 }}
          />
        </>
      )}

      {title && (
        <Typography
          variant="caption"
          sx={{
            px: 0.75,
            fontWeight: 600,
            color: 'text.secondary',
            maxWidth: 220,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </Typography>
      )}

      {dynamicChoices?.options.map((value) => {
        const active = value === dynamicChoices.current;

        return (
          <Tooltip key={value} title={value} arrow>
            <IconButton
              size="small"
              aria-label={value}
              aria-pressed={active}
              data-analytics-label={`dynamic:${value}`}
              onClick={() => {
                trackEditorAction(`dynamic:${value}`, 'quick_actions');
                if (!active) dynamicChoices.onPick(value);
              }}
              sx={{
                ...buttonSx(active, isTouchMode),
                width: 'auto',
                minInlineSize: isTouchMode ? 38 : 30,
                px: 0.5,
              }}
            >
              <DynamicGlyph value={value} />
            </IconButton>
          </Tooltip>
        );
      })}

      {colorChoices && (
        <>
          <Box
            role="radiogroup"
            aria-label={t.reviewColor}
            sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 0.5 }}
          >
            {colorChoices.options.map((color) => {
              const active = color === colorChoices.current;
              return (
                <Box
                  key={color}
                  component="button"
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`${t.reviewColor} ${color}`}
                  data-analytics-label="review_color"
                  onClick={() => {
                    trackEditorAction('review_color', 'quick_actions');
                    colorChoices.onPick(color);
                  }}
                  sx={{
                    width: isTouchMode ? 24 : 20,
                    height: isTouchMode ? 24 : 20,
                    p: 0,
                    borderRadius: '50%',
                    cursor: 'pointer',
                    bgcolor: color,
                    border: '2px solid',
                    borderColor: active ? 'text.primary' : 'background.paper',
                    boxShadow: active ? '0 0 0 1px rgba(0,0,0,0.25)' : '0 0 0 1px rgba(0,0,0,0.12)',
                  }}
                />
              );
            })}
          </Box>
          {buttons.length > 0 && (
            <Divider
              role="separator"
              orientation="vertical"
              aria-orientation="vertical"
              flexItem
              sx={{ mx: 0.5, my: 0.25, opacity: 0.4 }}
            />
          )}
        </>
      )}

      {buttons.map((spec, index) => (
        <React.Fragment key={spec.id}>
          {spec.startsGroup && index > 0 && (
            <Divider
              role="separator"
              orientation="vertical"
              aria-orientation="vertical"
              flexItem
              sx={{ mx: 0.5, my: 0.25, opacity: 0.4 }}
            />
          )}
          <QuickActionButton
            spec={spec}
            isTouchMode={isTouchMode}
            shortcut={spec.shortcutFor ? findShortcutLabel(activeProfile, spec.shortcutFor) : null}
            locked={!!spec.premiumFeature && !isPremiumUser}
            // The picker opens directly under this button, where the
            // tooltip would otherwise sit on top of it.
            suppressTooltip={spec.id === 'accidental' && !!accidentalAnchor}
            onClick={
              spec.id === 'accidental'
                ? (e) => setAccidentalAnchor(e.currentTarget)
                : () => run(spec)
            }
          />
        </React.Fragment>
      ))}

      {(actions.onMore || onTogglePin || onHide) && (
        <>
          <Divider
            role="separator"
            orientation="vertical"
            aria-orientation="vertical"
            flexItem
            sx={{ mx: 0.5, my: 0.25, opacity: 0.4 }}
          />
          {actions.onMore && (
            <Tooltip title={t.quickActionsMore} arrow>
              <IconButton
                size="small"
                aria-label={t.quickActionsMore}
                data-analytics-label="quick_actions_more"
                onClick={actions.onMore}
                sx={buttonSx(false, isTouchMode)}
              >
                <MoreHoriz sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          )}
          {onTogglePin && (
            <Tooltip title={isPinned ? t.quickActionsUnpin : t.quickActionsPin} arrow>
              <IconButton
                size="small"
                aria-label={isPinned ? t.quickActionsUnpin : t.quickActionsPin}
                aria-pressed={isPinned}
                data-analytics-label={isPinned ? 'quick_actions_unpin' : 'quick_actions_pin'}
                onClick={onTogglePin}
                sx={buttonSx(isPinned, isTouchMode)}
              >
                {isPinned ? (
                  <PushPin sx={{ fontSize: 16 }} />
                ) : (
                  <PushPinOutlined sx={{ fontSize: 16 }} />
                )}
              </IconButton>
            </Tooltip>
          )}
          {onHide && (
            <Tooltip title={t.quickActionsHide} arrow>
              <IconButton
                size="small"
                aria-label={t.quickActionsHide}
                data-analytics-label="quick_actions_hide"
                onClick={onHide}
                sx={buttonSx(false, isTouchMode)}
              >
                <VisibilityOffOutlined sx={{ fontSize: 16 }} />
              </IconButton>
            </Tooltip>
          )}
        </>
      )}
    </Paper>
  );

  const accidentalPicker = (
    <AccidentalPicker
      anchorEl={accidentalAnchor}
      isTouchMode={isTouchMode}
      onClose={closeAccidentalPicker}
      onPick={(accidental) => {
        trackEditorAction(`accidental:${accidental ?? 'none'}`, 'quick_actions');
        actions.onAccidentalChange?.(accidental);
        closeAccidentalPicker();
      }}
      onEnharmonic={
        actions.onEnharmonic
          ? () => {
              trackEditorAction('enharmonic', 'quick_actions');
              actions.onEnharmonic?.();
              closeAccidentalPicker();
            }
          : undefined
      }
      onOctaveShift={
        actions.onOctaveShift
          ? (semitones) => {
              trackEditorAction(semitones > 0 ? 'octave_up' : 'octave_down', 'quick_actions');
              actions.onOctaveShift?.(semitones);
              closeAccidentalPicker();
            }
          : undefined
      }
      enharmonicLabel={t.ctxEnharmonic}
      octaveDownLabel={t.ctxOctaveDown}
      octaveUpLabel={t.ctxOctaveUp}
    />
  );

  if (isPinned) {
    return (
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          py: 0.75,
          px: 1.5,
          borderBottom: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.default',
          flexShrink: 0,
          zIndex: 30,
        }}
      >
        {paperContent}
        {accidentalPicker}
      </Box>
    );
  }

  return (
    <Box
      sx={{
        position: 'absolute',
        left,
        top: anchor.y,
        width: 0,
        height: 0,
        zIndex: 30,
      }}
    >
      {/* Undoes the page's zoom transform so the panel keeps one screen size at
          every zoom level. The zero-width parent makes 'center' the anchor
          itself, and the flex row overflows it symmetrically.

          The drag offset rides inside that counter-scale, which is what makes it
          screen pixels: the page scales it up by exactly what this scales it
          down by, so a 40px drag moves the panel 40px at any zoom. */}
      <Box
        sx={{
          transform: `scale(${1 / (zoomLevel || 1)}) translate(${offset.x}px, ${offset.y}px)`,
          transformOrigin: 'top center',
          display: 'flex',
          justifyContent: 'center',
          pt: `${ANCHOR_GAP}px`,
        }}
      >
        {paperContent}
      </Box>
      {accidentalPicker}
    </Box>
  );
}

/** A dynamic as it is printed: bold italic serif letters. */
const DynamicGlyph: React.FC<{ value: string }> = ({ value }) => (
  <Box
    component="span"
    sx={{
      fontFamily: 'Georgia, "Times New Roman", serif',
      fontStyle: 'italic',
      fontWeight: 700,
      fontSize: 15,
      lineHeight: 1,
    }}
  >
    {value}
  </Box>
);

const Glyph: React.FC<{ children: React.ReactNode; size?: number }> = ({ children, size = 13 }) => (
  <Box sx={{ fontSize: size, fontWeight: 800, lineHeight: 1 }}>{children}</Box>
);

function buttonSx(active: boolean, isTouchMode = false): Record<string, unknown> {
  const size = isTouchMode ? 38 : 30;
  return {
    minInlineSize: size,
    minBlockSize: size,
    borderRadius: isTouchMode ? '8px' : '6px',
    flexShrink: 0,
    color: active ? 'primary.main' : 'text.secondary',
    bgcolor: active ? 'rgba(51, 168, 84, 0.12)' : 'transparent',
    '@media (pointer: coarse)': {
      minInlineSize: 40,
      minBlockSize: 40,
    },
    '@media (prefers-reduced-motion: no-preference)': {
      transition: 'background-color 0.15s ease, color 0.15s ease',
    },
    '@media (hover: hover)': {
      '&:hover': {
        bgcolor: active ? 'rgba(51, 168, 84, 0.18)' : 'action.hover',
        color: active ? 'primary.main' : 'text.primary',
      },
    },
    '&:focus-visible': {
      outline: '2px solid',
      outlineColor: 'primary.main',
      outlineOffset: '1px',
    },
    '&.Mui-disabled': { opacity: 0.35 },
  };
}

const BUTTON_LONG_PRESS_MS = 380;

function QuickActionButtonImpl({
  spec,
  isTouchMode = false,
  shortcut,
  locked,
  suppressTooltip = false,
  onClick,
}: {
  spec: ButtonSpec;
  isTouchMode?: boolean;
  shortcut: string | null;
  locked: boolean;
  suppressTooltip?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}): React.JSX.Element {
  // A locked premium action stays clickable — the click is what opens the
  // upgrade prompt, which is the only way the user learns why it is locked.
  const disabled = Boolean(spec.disabled) || (!locked && spec.id !== 'accidental' && !spec.onClick);
  const holdTimerRef = useRef<number | null>(null);
  const didLongPressRef = useRef(false);

  const clearHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHold, [clearHold]);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    didLongPressRef.current = false;
    if (!spec.onLongPress || disabled || locked || e.button !== 0) return;
    clearHold();
    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      didLongPressRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
      spec.onLongPress?.();
    }, BUTTON_LONG_PRESS_MS);
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    clearHold();
    if (didLongPressRef.current) {
      didLongPressRef.current = false;
      e.preventDefault();
      return;
    }
    onClick(e);
  };

  return (
    <Tooltip
      arrow
      disableHoverListener={isTouchMode}
      title={
        suppressTooltip ? (
          ''
        ) : (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
            <span>{spec.label}</span>
            {shortcut && !isTouchMode && (
              <Typography
                component="span"
                sx={{
                  fontFamily: 'monospace',
                  fontSize: '0.7rem',
                  px: 0.5,
                  borderRadius: '3px',
                  bgcolor: 'rgba(255, 255, 255, 0.18)',
                }}
              >
                {shortcut}
              </Typography>
            )}
          </Box>
        )
      }
    >
      {/* A disabled button swallows pointer events, so the tooltip needs a
          wrapper that still receives them. */}
      <Box component="span" sx={{ display: 'inline-flex', flexShrink: 0 }}>
        <IconButton
          size="small"
          onPointerDown={handlePointerDown}
          onPointerUp={clearHold}
          onPointerCancel={clearHold}
          onPointerLeave={clearHold}
          onClick={handleClick}
          disabled={disabled}
          aria-label={spec.label}
          aria-pressed={spec.isToggle ? !!spec.active : undefined}
          data-analytics-label={spec.id}
          data-analytics-repeatable="true"
          sx={{ ...buttonSx(!!spec.active, isTouchMode), ...(locked ? { opacity: 0.6 } : {}) }}
        >
          {spec.icon}
        </IconButton>
      </Box>
    </Tooltip>
  );
}

const ACCIDENTALS: {
  value: Accidental | null;
  glyph: string;
  labelKey: 'sharp' | 'flat' | 'natural' | 'double-sharp' | 'double-flat' | 'clearAccidental';
}[] = [
  { value: Accidental.Sharp, glyph: '♯', labelKey: 'sharp' },
  { value: Accidental.Flat, glyph: '♭', labelKey: 'flat' },
  { value: Accidental.Natural, glyph: '♮', labelKey: 'natural' },
  { value: Accidental.DoubleSharp, glyph: '𝄪', labelKey: 'double-sharp' },
  { value: Accidental.DoubleFlat, glyph: '𝄫', labelKey: 'double-flat' },
  { value: null, glyph: '✕', labelKey: 'clearAccidental' },
];

/**
 * Rendered into `document.body` rather than beside its button. The page wraps
 * the canvas in a `transform: scale()`, and a transformed ancestor becomes the
 * containing block for `position: fixed` — so laying this out against viewport
 * coordinates in place would put it somewhere off-screen.
 */
function AccidentalPicker({
  anchorEl,
  isTouchMode = false,
  onClose,
  onPick,
  onEnharmonic,
  onOctaveShift,
  enharmonicLabel,
  octaveDownLabel,
  octaveUpLabel,
}: {
  anchorEl: HTMLElement | null;
  isTouchMode?: boolean;
  onClose: () => void;
  onPick: (accidental: Accidental | null) => void;
  onEnharmonic?: () => void;
  onOctaveShift?: (semitones: number) => void;
  enharmonicLabel?: string;
  octaveDownLabel?: string;
  octaveUpLabel?: string;
}): React.JSX.Element | null {
  const { t } = useTranslation();
  // The anchor's position is read once, at open time, so any movement under it
  // closes the picker rather than leaving it stranded.
  useEffect(() => {
    if (!anchorEl) return;

    const close = (): void => onClose();

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      // Otherwise Escape would also clear the selection the picker acts on.
      e.stopPropagation();
      onClose();
    };

    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [anchorEl, onClose]);

  if (!anchorEl || typeof document === 'undefined') return null;

  const rect = anchorEl.getBoundingClientRect();
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1024;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 768;
  const centerX = Math.max(180, Math.min(rect.left + rect.width / 2, winW - 180));
  const placeAbove = rect.bottom + 56 > winH;

  return createPortal(
    <>
      {/* Click-away target. A Popover would pull focus off the canvas, which
          would stop the keyboard shortcuts these buttons mirror. */}
      <Box
        onPointerDown={(e) => {
          e.preventDefault();
          onClose();
        }}
        sx={{ position: 'fixed', inset: 0, zIndex: 1400 }}
      />
      <Paper
        elevation={6}
        data-analytics-context="quick_actions"
        onMouseDown={(e) => e.preventDefault()}
        sx={{
          position: 'fixed',
          top: placeAbove ? Math.max(8, rect.top - 52) : rect.bottom + 6,
          left: centerX,
          transform: 'translateX(-50%)',
          width: 'max-content',
          maxWidth: 'calc(100vw - 16px)',
          overflowX: 'auto',
          touchAction: 'pan-x',
          display: 'flex',
          alignItems: 'center',
          gap: 0.25,
          p: 0.5,
          borderRadius: '8px',
          zIndex: 1401,
        }}
      >
        {ACCIDENTALS.map(({ value, glyph, labelKey }) => (
          <IconButton
            key={glyph}
            size="small"
            aria-label={t[labelKey]}
            data-analytics-label={`accidental:${value ?? 'none'}`}
            onClick={() => onPick(value)}
            sx={buttonSx(false, isTouchMode)}
          >
            <Glyph size={16}>{glyph}</Glyph>
          </IconButton>
        ))}
        {(onEnharmonic || onOctaveShift) && (
          <Divider orientation="vertical" flexItem sx={{ mx: 0.35, my: 0.25, opacity: 0.4 }} />
        )}
        {onEnharmonic && (
          <IconButton
            size="small"
            aria-label={enharmonicLabel ?? 'Enharmonic'}
            data-analytics-label="enharmonic"
            onClick={onEnharmonic}
            sx={{ ...buttonSx(false, isTouchMode), px: 0.75 }}
          >
            <Glyph size={12}>♯/♭</Glyph>
          </IconButton>
        )}
        {onOctaveShift && (
          <>
            <IconButton
              size="small"
              aria-label={octaveDownLabel ?? 'Octave down'}
              data-analytics-label="octave_down"
              onClick={() => onOctaveShift(-12)}
              sx={{ ...buttonSx(false, isTouchMode), px: 0.6 }}
            >
              <Glyph size={11}>-8va</Glyph>
            </IconButton>
            <IconButton
              size="small"
              aria-label={octaveUpLabel ?? 'Octave up'}
              data-analytics-label="octave_up"
              onClick={() => onOctaveShift(12)}
              sx={{ ...buttonSx(false, isTouchMode), px: 0.6 }}
            >
              <Glyph size={11}>+8va</Glyph>
            </IconButton>
          </>
        )}
      </Paper>
    </>,
    document.body,
  );
}
