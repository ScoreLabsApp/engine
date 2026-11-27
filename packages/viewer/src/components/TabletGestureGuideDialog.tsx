import { Close } from '@mui/icons-material';
import { Box, GlobalStyles, IconButton, Typography, useTheme } from '@mui/material';
import { Hand, PenLine } from 'lucide-react';
import React, { useEffect, useId, useRef } from 'react';

import { useTranslation } from '../contexts/LanguageContext';

interface TabletGestureGuideDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Native `<dialog closedby="any">` modal explaining Finger & Stylus/Apple Pencil gestures.
 *
 * Uses `showModal()` for top-layer focus containment and Escape/back-gesture dismissal, with a
 * pointer-coordinate outside-click fallback for Safari where `HTMLDialogElement.closedBy` is absent.
 */
export function TabletGestureGuideDialog({
  open,
  onClose,
}: TabletGestureGuideDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const theme = useTheme();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else if (!dialog.open) {
        dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  // Safari fallback where `<dialog closedby="any">` is not yet implemented natively.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) {
        onClose();
      }
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, [onClose]);

  const isDark = theme.palette.mode === 'dark';

  const touchItems = [
    t.gestureTapSelect,
    t.gestureHoldScrub,
    t.gestureDragHandles,
    t.gestureMultiFingerUndo,
  ];
  const stylusItems = [t.gestureStylusWrite, t.gestureStylusHoldNote, t.gestureStylusScratch];

  return (
    <>
      <GlobalStyles
        styles={{
          'dialog[data-gesture-guide]:modal': {
            overscrollBehavior: 'contain',
          },
          'dialog[data-gesture-guide]::backdrop': {
            overflow: 'hidden',
            overscrollBehavior: 'contain',
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            backdropFilter: 'blur(3px)',
          },
        }}
      />
      <dialog
        ref={dialogRef}
        data-gesture-guide=""
        closedby="any"
        aria-labelledby={titleId}
        onClose={() => {
          if (dialogRef.current) dialogRef.current.returnValue = '';
          onClose();
        }}
        style={{
          padding: 0,
          border: isDark ? '1px solid rgba(255,255,255,0.14)' : '1px solid rgba(15,23,42,0.1)',
          borderRadius: 18,
          maxWidth: 'min(640px, calc(100vw - 32px))',
          width: '100%',
          background: isDark ? '#0f172a' : '#ffffff',
          color: isDark ? '#f8fafc' : '#0f172a',
          boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.35)',
        }}
      >
        <Box sx={{ p: { xs: 2.25, sm: 3 } }}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
              mb: 2,
            }}
          >
            <Typography id={titleId} component="h2" sx={{ fontSize: '1.15rem', fontWeight: 800 }}>
              {t.gestureGuideTitle}
            </Typography>
            <form method="dialog">
              <IconButton
                type="submit"
                aria-label={t.close}
                autoFocus
                sx={{ minInlineSize: 40, minBlockSize: 40 }}
              >
                <Close sx={{ fontSize: 20 }} />
              </IconButton>
            </form>
          </Box>

          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
              gap: 2,
            }}
          >
            <Box
              sx={{
                p: 2,
                borderRadius: '14px',
                bgcolor: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)',
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.25 }}>
                <Hand size={18} aria-hidden="true" />
                <Typography component="h3" sx={{ fontSize: '0.92rem', fontWeight: 700 }}>
                  {t.gestureTouchSection}
                </Typography>
              </Box>
              <Box component="ul" sx={{ m: 0, pl: 2.25, display: 'grid', gap: 1 }}>
                {touchItems.map((text) => (
                  <Typography
                    key={text}
                    component="li"
                    sx={{ fontSize: '0.84rem', lineHeight: 1.45, color: 'text.secondary' }}
                  >
                    {text}
                  </Typography>
                ))}
              </Box>
            </Box>

            <Box
              sx={{
                p: 2,
                borderRadius: '14px',
                bgcolor: isDark ? 'rgba(51,168,84,0.08)' : 'rgba(51,168,84,0.06)',
                border: '1px solid',
                borderColor: 'rgba(51,168,84,0.28)',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.25 }}>
                <PenLine size={18} aria-hidden="true" />
                <Typography component="h3" sx={{ fontSize: '0.92rem', fontWeight: 700 }}>
                  {t.gestureStylusSection}
                </Typography>
              </Box>
              <Box component="ul" sx={{ m: 0, pl: 2.25, display: 'grid', gap: 1 }}>
                {stylusItems.map((text) => (
                  <Typography
                    key={text}
                    component="li"
                    sx={{ fontSize: '0.84rem', lineHeight: 1.45, color: 'text.secondary' }}
                  >
                    {text}
                  </Typography>
                ))}
              </Box>
            </Box>
          </Box>
        </Box>
      </dialog>
    </>
  );
}
