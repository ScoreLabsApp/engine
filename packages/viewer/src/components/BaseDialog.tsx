import { Close as CloseIcon } from '@mui/icons-material';
import {
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogProps,
  DialogTitle,
  IconButton,
  PaperProps,
  SxProps,
  Theme,
  Typography,
} from '@mui/material';
import React, { memo } from 'react';

export interface BaseDialogProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  maxWidth?: DialogProps['maxWidth'];
  fullWidth?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
  dividers?: boolean;
  PaperProps?: PaperProps;
  sx?: SxProps<Theme>;
  contentSx?: SxProps<Theme>;
  actionsSx?: SxProps<Theme>;
  hideCloseButton?: boolean;
  disableEscapeKeyDown?: boolean;
  /**
   * Fired for Enter anywhere in the dialog. A dialog's primary action should
   * answer to Enter wherever focus happens to be — relying on the text field
   * alone means that if focus lands on a button instead, Enter triggers that
   * button rather than saving.
   */
  onEnter?: () => void;
}

function BaseDialogImpl({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidth = 'sm',
  fullWidth = true,
  actions,
  children,
  dividers = true,
  PaperProps,
  sx,
  contentSx,
  actionsSx,
  hideCloseButton = false,
  disableEscapeKeyDown = false,
  onEnter,
}: BaseDialogProps): React.JSX.Element {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth={maxWidth}
      fullWidth={fullWidth}
      disableEscapeKeyDown={disableEscapeKeyDown}
      onKeyDown={(e) => {
        if (!onEnter || e.key !== 'Enter' || e.defaultPrevented) return;
        // A multiline field owns plain Enter for newlines; it opts in with
        // Cmd/Ctrl+Enter by marking the event handled.
        const target = e.target as HTMLElement;

        if (target instanceof HTMLTextAreaElement && !(e.metaKey || e.ctrlKey)) return;
        e.preventDefault();
        onEnter();
      }}
      sx={sx}
      slotProps={{
        transition: {
          // `autoFocus` alone is not enough: the focus trap mounts after the field has
          // taken focus and can pull it back onto the dialog container, leaving the
          // user typing into nothing. A field marked `data-autofocus` is focused
          // again once the dialog has finished opening, unless focus already sits
          // on a field the user chose.
          onEntered: (node: HTMLElement) => {
            const active = document.activeElement;

            if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
              if (node.contains(active)) return;
            }
            node.querySelector<HTMLElement>('[data-autofocus]')?.focus();
          },
        },
      }}
      PaperProps={{
        ...PaperProps,
        sx: {
          borderRadius: '16px',
          backgroundImage: 'none',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
          overflow: 'hidden',
          ...PaperProps?.sx,
        },
      }}
    >
      {(title || !hideCloseButton) && (
        <DialogTitle
          component="div"
          sx={{
            px: 3,
            pt: 2.5,
            pb: subtitle ? 1 : 2,
            position: 'relative',
            m: 0,
          }}
        >
          <Box
            sx={{ display: 'flex', alignItems: 'center', gap: 1.5, pr: hideCloseButton ? 0 : 4 }}
          >
            {icon && (
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(255,255,255,0.08)'
                      : 'rgba(46, 147, 74, 0.08)',
                  color: 'primary.main',
                }}
              >
                {icon}
              </Box>
            )}
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              {typeof title === 'string' ? (
                <Typography
                  variant="h6"
                  component="h2"
                  sx={{ fontWeight: 700, lineHeight: 1.3, letterSpacing: '-0.01em' }}
                >
                  {title}
                </Typography>
              ) : (
                title
              )}
              {subtitle && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{ mt: 0.25, fontWeight: 500 }}
                >
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Box>
          {!hideCloseButton && (
            <IconButton
              aria-label="close"
              onClick={onClose}
              size="small"
              sx={{
                position: 'absolute',
                right: 16,
                top: 16,
                color: 'text.secondary',
                borderRadius: '50%',
                p: 0.75,
                '&:hover': {
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)',
                },
              }}
            >
              <CloseIcon sx={{ fontSize: 20 }} />
            </IconButton>
          )}
        </DialogTitle>
      )}

      <DialogContent
        dividers={dividers}
        sx={{
          px: 3,
          py: 2.5,
          borderColor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
          ...contentSx,
        }}
      >
        {children}
      </DialogContent>

      {actions && (
        <DialogActions
          sx={{
            px: 3,
            py: 2,
            gap: 1.5,
            justifyContent: 'flex-end',
            borderTop: dividers ? '1px solid' : 'none',
            borderColor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
            ...actionsSx,
          }}
        >
          {actions}
        </DialogActions>
      )}
    </Dialog>
  );
}

/**
 * A closed dialog shows nothing, so while it stays closed its parent's re-renders are skipped:
 * the editor keeps a score of dialogs mounted, and each one re-rendered (fresh `icon`,
 * `actions` and `onClose` every time) on every keystroke. Open, or closing (`open` was true
 * last render, so the fade-out shows current content), it compares props as `memo` does.
 */
export const BaseDialog = memo(BaseDialogImpl, (prev, next) => {
  if (!prev.open && !next.open) return true;
  const keys = Object.keys(next) as (keyof BaseDialogProps)[];
  return keys.length === Object.keys(prev).length && keys.every((k) => Object.is(prev[k], next[k]));
});
