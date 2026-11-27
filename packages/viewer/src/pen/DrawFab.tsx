import { DragIndicator, HelpOutline, Redo, Undo } from '@mui/icons-material';
import { Box, Divider, IconButton, Paper, Tooltip } from '@mui/material';
import { Eraser, MousePointer2, PenLine } from 'lucide-react';
import React, { useRef, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';

export type PenInputMode = 'write' | 'erase' | 'select';
export type DockPosition = 'left' | 'center' | 'right';

const DOCK_STORAGE_KEY = 'scorelabs.stylusDockPosition';

function loadDockPosition(): DockPosition {
  try {
    const saved = window.localStorage.getItem(DOCK_STORAGE_KEY);
    if (saved === 'left' || saved === 'center' || saved === 'right') return saved;
  } catch {
    // ignore blocked storage
  }
  return 'right';
}

function saveDockPosition(pos: DockPosition): void {
  try {
    window.localStorage.setItem(DOCK_STORAGE_KEY, pos);
  } catch {
    // ignore blocked storage
  }
}

interface DrawFabProps {
  /** Finger draw toggle state when no stylus has been used yet. */
  active: boolean;
  onToggle: () => void;
  /** True once a hardware stylus (`pointerType === 'pen'`) has touched the score. */
  stylusMode?: boolean;
  penInputMode?: PenInputMode;
  onPenInputModeChange?: (mode: PenInputMode) => void;
  activeVoice?: number;
  onVoiceChange?: (voice: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onOpenGestureGuide?: () => void;
  /** Extra bottom clearance (px) when a bottom panel like the virtual keyboard is open. */
  bottomOffset?: number;
}

/**
 * Floating corner input dock for tablets:
 * - Finger mode (`!stylusMode`): toggles finger handwriting on/off alongside quick Undo/Redo.
 * - Stylus mode (`stylusMode`): switches the stylus between Ink (`Write`) and Pointer (`Select`),
 *   toggles Voice 1 / Voice 2, and keeps Undo / Redo under the writing hand.
 */
export function DrawFab({
  active,
  onToggle,
  stylusMode = false,
  penInputMode = 'write',
  onPenInputModeChange,
  activeVoice = 0,
  onVoiceChange,
  onUndo,
  onRedo,
  canUndo = true,
  canRedo = true,
  onOpenGestureGuide,
  bottomOffset = 0,
}: DrawFabProps): React.JSX.Element {
  const { t } = useTranslation();
  const [dockPos, setDockPos] = useState<DockPosition>(loadDockPosition);
  const dragSessionRef = useRef<{ id: number; startX: number; moved: boolean } | null>(null);

  const applyDockPosition = (next: DockPosition) => {
    setDockPos(next);
    saveDockPosition(next);
  };

  const cycleDockPosition = () => {
    const order: DockPosition[] = ['right', 'left', 'center'];
    const next = order[(order.indexOf(dockPos) + 1) % order.length];
    applyDockPosition(next);
  };

  const dockAnchorSx =
    dockPos === 'left'
      ? {
          left: 'max(16px, calc(16px + env(safe-area-inset-left, 0px)))',
          right: 'auto',
          transform: 'none',
        }
      : dockPos === 'center'
        ? {
            left: '50%',
            right: 'auto',
            transform: 'translateX(-50%)',
          }
        : {
            right: 'max(16px, calc(16px + env(safe-area-inset-right, 0px)))',
            left: 'auto',
            transform: 'none',
          };

  const nextDockLabel =
    dockPos === 'right'
      ? t.dockPositionLeft
      : dockPos === 'left'
        ? t.dockPositionCenter
        : t.dockPositionRight;

  const segButtonSx = (selected: boolean) => ({
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    whiteSpace: 'nowrap',
    gap: 0.75,
    minBlockSize: 38,
    minInlineSize: 40,
    px: 1.5,
    py: 0.5,
    borderRadius: '999px',
    border: 'none',
    cursor: 'pointer',
    fontFamily: 'inherit',
    fontSize: '0.8125rem',
    fontWeight: 600,
    lineHeight: 1,
    bgcolor: selected ? 'primary.main' : 'transparent',
    color: selected ? '#ffffff' : 'text.primary',
    '@media (pointer: coarse)': {
      minBlockSize: 42,
      minInlineSize: 44,
    },
    '@media (prefers-reduced-motion: no-preference)': {
      transition: 'background-color 0.15s ease, color 0.15s ease',
    },
    '@media (hover: hover)': {
      '&:hover': {
        bgcolor: selected ? 'primary.dark' : 'action.hover',
      },
    },
    '&:focus-visible': {
      outline: '2px solid',
      outlineColor: 'primary.main',
      outlineOffset: '2px',
    },
  });

  const iconBtnSx = {
    minBlockSize: 38,
    minInlineSize: 38,
    flexShrink: 0,
    borderRadius: '999px',
    color: 'text.primary',
    '@media (pointer: coarse)': {
      minBlockSize: 42,
      minInlineSize: 42,
    },
    '&.Mui-disabled': { opacity: 0.35 },
  };

  return (
    <Paper
      elevation={5}
      role="toolbar"
      data-dock-position={dockPos}
      aria-label={stylusMode ? t.stylusToolsLabel : t.drawNotes}
      onMouseDown={(e) => e.preventDefault()}
      sx={{
        position: 'fixed',
        ...dockAnchorSx,
        bottom: `calc(${20 + bottomOffset}px + env(safe-area-inset-bottom, 0px))`,
        zIndex: 1040,
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        p: 0.5,
        borderRadius: '999px',
        bgcolor: 'background.paper',
        border: '1px solid',
        borderColor: 'divider',
        boxShadow: '0 8px 24px -4px rgba(0, 0, 0, 0.22)',
        width: 'max-content',
        maxWidth: 'calc(100vw - 32px)',
        overflowX: 'auto',
        touchAction: 'pan-x',
        scrollbarWidth: 'none',
        '&::-webkit-scrollbar': { display: 'none' },
      }}
    >
      <Tooltip title={nextDockLabel} arrow>
        <Box
          component="button"
          type="button"
          aria-label={nextDockLabel}
          data-testid="dock-position-handle"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            dragSessionRef.current = { id: e.pointerId, startX: e.clientX, moved: false };
            if (typeof e.currentTarget.setPointerCapture === 'function') {
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }
          }}
          onPointerMove={(e) => {
            const drag = dragSessionRef.current;
            if (!drag || drag.id !== e.pointerId) return;
            if (Math.abs(e.clientX - drag.startX) > 16) {
              drag.moved = true;
              const winW = typeof window !== 'undefined' ? window.innerWidth || 1024 : 1024;
              const ratio = e.clientX / winW;
              applyDockPosition(ratio < 0.34 ? 'left' : ratio > 0.66 ? 'right' : 'center');
            }
          }}
          onPointerUp={(e) => {
            const drag = dragSessionRef.current;
            dragSessionRef.current = null;
            if (
              typeof e.currentTarget.hasPointerCapture === 'function' &&
              e.currentTarget.hasPointerCapture(e.pointerId)
            ) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            if (drag && !drag.moved) {
              cycleDockPosition();
            }
          }}
          onPointerCancel={() => {
            dragSessionRef.current = null;
          }}
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            minInlineSize: 28,
            minBlockSize: 36,
            p: 0,
            border: 'none',
            borderRadius: '999px',
            background: 'transparent',
            color: 'text.disabled',
            cursor: 'grab',
            flexShrink: 0,
            touchAction: 'none',
            '@media (hover: hover)': {
              '&:hover': { color: 'text.secondary' },
            },
          }}
        >
          <DragIndicator sx={{ fontSize: 16 }} aria-hidden="true" />
        </Box>
      </Tooltip>
      {stylusMode ? (
        <>
          <Box role="group" aria-label={t.stylusToolsLabel} sx={{ display: 'flex', gap: 0.25 }}>
            <Box
              component="button"
              type="button"
              data-draw-fab
              data-analytics-label="stylus_mode_write"
              aria-pressed={penInputMode === 'write'}
              onClick={() => onPenInputModeChange?.('write')}
              sx={segButtonSx(penInputMode === 'write')}
            >
              <PenLine size={16} aria-hidden="true" />
              {t.penWriteMode}
            </Box>
            <Box
              component="button"
              type="button"
              data-analytics-label="stylus_mode_erase"
              aria-pressed={penInputMode === 'erase'}
              onClick={() => onPenInputModeChange?.('erase')}
              sx={segButtonSx(penInputMode === 'erase')}
            >
              <Eraser size={16} aria-hidden="true" />
              {t.penEraseMode}
            </Box>
            <Box
              component="button"
              type="button"
              data-analytics-label="stylus_mode_select"
              aria-pressed={penInputMode === 'select'}
              onClick={() => onPenInputModeChange?.('select')}
              sx={segButtonSx(penInputMode === 'select')}
            >
              <MousePointer2 size={16} aria-hidden="true" />
              {t.penSelectMode}
            </Box>
          </Box>

          {onVoiceChange && (
            <>
              <Divider
                role="separator"
                orientation="vertical"
                aria-orientation="vertical"
                flexItem
                sx={{ mx: 0.25, my: 0.5, opacity: 0.45 }}
              />
              <Box
                role="group"
                aria-label={t.ctxVoiceAndLayout}
                sx={{ display: 'flex', gap: 0.25 }}
              >
                {([0, 1] as const).map((voice) => {
                  const isCurrent = activeVoice === voice;
                  const voiceColor = voice === 0 ? '#2563eb' : '#16a34a';
                  return (
                    <Box
                      key={voice}
                      component="button"
                      type="button"
                      aria-label={voice === 0 ? t.ctxVoice1 : t.ctxVoice2}
                      aria-pressed={isCurrent}
                      data-analytics-label={`stylus_voice_${voice + 1}`}
                      onClick={() => onVoiceChange(voice)}
                      sx={{
                        ...segButtonSx(false),
                        px: 1,
                        minInlineSize: 36,
                        bgcolor: isCurrent ? voiceColor : 'transparent',
                        color: isCurrent ? '#ffffff' : 'text.secondary',
                        fontWeight: 700,
                        '@media (hover: hover)': {
                          '&:hover': {
                            bgcolor: isCurrent ? voiceColor : 'action.hover',
                          },
                        },
                      }}
                    >
                      V{voice + 1}
                    </Box>
                  );
                })}
              </Box>
            </>
          )}
        </>
      ) : (
        <Box
          component="button"
          type="button"
          onClick={onToggle}
          aria-pressed={active}
          data-analytics-label="toggle_finger_draw"
          data-draw-fab
          sx={segButtonSx(active)}
        >
          <PenLine size={18} aria-hidden="true" />
          {active ? t.stopDrawingNotes : t.drawNotes}
        </Box>
      )}

      {(onUndo || onRedo) && (
        <>
          <Divider
            role="separator"
            orientation="vertical"
            aria-orientation="vertical"
            flexItem
            sx={{ mx: 0.25, my: 0.5, opacity: 0.45 }}
          />
          {onUndo && (
            <IconButton
              size="small"
              aria-label={t.undo}
              data-analytics-label="dock_undo"
              disabled={!canUndo}
              onClick={onUndo}
              sx={iconBtnSx}
            >
              <Undo sx={{ fontSize: 19 }} />
            </IconButton>
          )}
          {onRedo && (
            <IconButton
              size="small"
              aria-label={t.redo}
              data-analytics-label="dock_redo"
              disabled={!canRedo}
              onClick={onRedo}
              sx={iconBtnSx}
            >
              <Redo sx={{ fontSize: 19 }} />
            </IconButton>
          )}
        </>
      )}

      {onOpenGestureGuide && (
        <>
          <Divider
            role="separator"
            orientation="vertical"
            aria-orientation="vertical"
            flexItem
            sx={{ mx: 0.25, my: 0.5, opacity: 0.45 }}
          />
          <Tooltip title={t.gestureGuideButton} arrow>
            <IconButton
              size="small"
              aria-label={t.gestureGuideButton}
              data-analytics-label="dock_gesture_guide"
              onClick={onOpenGestureGuide}
              sx={iconBtnSx}
            >
              <HelpOutline sx={{ fontSize: 19 }} />
            </IconButton>
          </Tooltip>
        </>
      )}
    </Paper>
  );
}
