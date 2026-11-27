import { Check } from '@mui/icons-material';
import { Button, List, ListItem, ListItemIcon, ListItemText, Typography } from '@mui/material';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';
import { Logo } from './Logo';

interface AboutDialogProps {
  open: boolean;
  onClose: () => void;
}

export function AboutDialog({ open, onClose }: AboutDialogProps) {
  const { t } = useTranslation();
  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<Logo size={24} />}
      title="ScoreLabs"
      subtitle={t.aboutSubtitle}
      maxWidth="xs"
      actions={
        <Button
          onClick={onClose}
          variant="contained"
          sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 3 }}
        >
          {t.close}
        </Button>
      }
    >
      <Typography align="center" sx={{ mb: 2 }}>
        <strong>{t.version} 1.0</strong>
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t.aboutDescription}
      </Typography>
      <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 700 }}>
        {t.aboutFeatures}
      </Typography>
      <List dense>
        <ListItem>
          <ListItemIcon sx={{ minWidth: 32, color: 'primary.main' }}>
            <Check fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={t.featureMusicXML} />
        </ListItem>
        <ListItem>
          <ListItemIcon sx={{ minWidth: 32, color: 'primary.main' }}>
            <Check fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={t.featureZoom} />
        </ListItem>
        <ListItem>
          <ListItemIcon sx={{ minWidth: 32, color: 'primary.main' }}>
            <Check fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={t.featureRendering} />
        </ListItem>
        <ListItem>
          <ListItemIcon sx={{ minWidth: 32, color: 'primary.main' }}>
            <Check fontSize="small" />
          </ListItemIcon>
          <ListItemText primary={t.featureTranspose} />
        </ListItem>
      </List>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
        SoundFont samples: FluidR3_GM (CC BY 3.0).
      </Typography>
    </BaseDialog>
  );
}
