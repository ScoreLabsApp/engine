import { Close as CloseIcon, ScreenRotation as ScreenRotationIcon } from '@mui/icons-material';
import { Box, IconButton, Typography, useMediaQuery } from '@mui/material';
import React, { useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';

const DISMISSED_KEY = 'scorelabs_small_screen_notice_dismissed';

const readDismissed = (): boolean => {
  try {
    return sessionStorage.getItem(DISMISSED_KEY) === 'true';
  } catch {
    return false;
  }
};

interface SmallScreenNoticeProps {
  /** The host would let this visitor edit, and made the viewer read-only only for the screen. */
  editableElsewhere: boolean;
  isEditMode: boolean;
}

/**
 * On a phone held upright the editor opens read-only. Without this the page still looked
 * editable, and taps on the score or on "Create mode" did nothing with no reason given.
 */
export const SmallScreenNotice = ({
  editableElsewhere,
  isEditMode,
}: SmallScreenNoticeProps): React.JSX.Element | null => {
  const { t } = useTranslation();
  const isPhone = useMediaQuery('(max-width:599px)');
  const [dismissed, setDismissed] = useState(readDismissed);

  if (!editableElsewhere || !isPhone || isEditMode || dismissed) return null;

  return (
    <Box
      role="status"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 1.5,
        py: 0.75,
        flexShrink: 0,
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(217, 119, 6, 0.16)' : 'rgba(217, 119, 6, 0.08)',
        borderBottom: '1px solid',
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(217, 119, 6, 0.35)' : 'rgba(217, 119, 6, 0.25)',
      }}
    >
      <ScreenRotationIcon sx={{ fontSize: 18, color: 'warning.main', flexShrink: 0 }} />
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0, lineHeight: 1.35 }}>
        {t.smallScreenReadOnly}
      </Typography>
      <IconButton
        size="small"
        aria-label={t.close}
        onClick={() => {
          setDismissed(true);
          try {
            sessionStorage.setItem(DISMISSED_KEY, 'true');
          } catch {
            // Private mode: the notice just stays dismissed for this page view.
          }
        }}
        sx={{ flexShrink: 0 }}
      >
        <CloseIcon sx={{ fontSize: 18 }} />
      </IconButton>
    </Box>
  );
};
