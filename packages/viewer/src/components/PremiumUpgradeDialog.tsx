import { MusicNote } from '@mui/icons-material';
import { Box, Button, Typography } from '@mui/material';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface PremiumUpgradeDialogProps {
  open: boolean;
  onClose: () => void;
  feature: string;
}

export function PremiumUpgradeDialog({ open, onClose, feature }: PremiumUpgradeDialogProps) {
  const { t } = useTranslation();

  const handleUpgrade = () => {
    onClose();
    // Redirect to scorelabs.app pricing
    window.open('https://scorelabs.app/pricing', '_blank');
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<MusicNote sx={{ fontSize: 24 }} />}
      title={t.upgradeTitle}
      subtitle={t.upgradeUnlock.replace('{{feature}}', feature)}
      maxWidth="xs"
      actions={
        <Box sx={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
          <Button
            fullWidth
            variant="contained"
            size="large"
            onClick={handleUpgrade}
            sx={{
              borderRadius: '12px',
              py: 1.25,
              fontWeight: 800,
              textTransform: 'none',
              fontSize: '1rem',
              background: 'linear-gradient(135deg, #33a854 0%, #1e7e34 100%)',
              boxShadow: '0 8px 20px rgba(30, 126, 52, 0.2)',
            }}
          >
            {t.upgradeNow}
          </Button>
          <Button
            fullWidth
            variant="text"
            onClick={onClose}
            sx={{
              textTransform: 'none',
              color: 'text.secondary',
              fontWeight: 600,
            }}
          >
            {t.upgradeMaybeLater}
          </Button>
        </Box>
      }
    >
      <Typography variant="body2" sx={{ color: 'text.secondary', mb: 3, textAlign: 'center' }}>
        {t.upgradeDescription}
      </Typography>

      <Box
        sx={{
          bgcolor: 'rgba(51, 168, 84, 0.05)',
          p: 2,
          borderRadius: '16px',
          mb: 1,
          textAlign: 'center',
        }}
      >
        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mb: 0.5 }}>
          {t.upgradeStartingAt}
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 0.5 }}>
          <Typography variant="h4" sx={{ fontWeight: 900, color: '#33a854' }}>
            €4.99
          </Typography>
          <Typography variant="body2" sx={{ color: '#64748b', fontWeight: 600 }}>
            /{t.upgradePeriod}
          </Typography>
        </Box>
      </Box>
    </BaseDialog>
  );
}
