import { Videocam } from '@mui/icons-material';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import React from 'react';

import { useTranslation } from '../../contexts/LanguageContext';
import { rememberCameraIntro } from './conductorPrefs';

export interface ConductorCameraIntroProps {
  open: boolean;
  onEnable: () => void;
  onCancel: () => void;
}

/** Says what the camera is for, and that the video stays on the device, before the browser asks. */
export function ConductorCameraIntro({
  open,
  onEnable,
  onCancel,
}: ConductorCameraIntroProps): React.JSX.Element {
  const { t } = useTranslation();

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      sx={{ zIndex: 1600 }}
      PaperProps={{
        sx: {
          bgcolor: '#0f172a',
          color: '#fff',
          borderRadius: 3,
          border: '1px solid rgba(255,255,255,0.15)',
          maxWidth: 420,
        },
      }}
    >
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, fontWeight: 800 }}>
        <Videocam sx={{ color: '#38bdf8' }} />
        {t.maestroCameraIntroTitle}
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ color: '#cbd5e1', lineHeight: 1.6 }}>
          {t.maestroCameraIntroBody}
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onCancel} sx={{ color: '#94a3b8', textTransform: 'none' }}>
          {t.cancel}
        </Button>
        <Button
          variant="contained"
          onClick={() => {
            rememberCameraIntro();
            onEnable();
          }}
          sx={{ textTransform: 'none', fontWeight: 700 }}
        >
          {t.conductorEnableCamera}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
