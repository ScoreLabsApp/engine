import { AssignmentTurnedIn } from '@mui/icons-material';
import { Button, Typography } from '@mui/material';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface TurnInConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  /** A writing task turned in untouched: almost always a mistake, so say so. */
  unchanged?: boolean;
}

/**
 * Turning in locks the score for good: only a teacher can send it back. Students used to
 * find that out after the click, so the button now asks first.
 */
export function TurnInConfirmDialog({
  open,
  onClose,
  onConfirm,
  unchanged = false,
}: TurnInConfirmDialogProps) {
  const { t } = useTranslation();

  const handleConfirm = () => {
    onClose();
    onConfirm();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<AssignmentTurnedIn sx={{ fontSize: 20 }} />}
      title={t.turnInConfirmTitle}
      maxWidth="xs"
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleConfirm}
            variant="contained"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.turnIn}
          </Button>
        </>
      }
    >
      {unchanged && (
        <Typography variant="body2" sx={{ fontWeight: 700, color: 'warning.dark', mb: 1.5 }}>
          {t.turnInNoChanges}
        </Typography>
      )}
      <Typography variant="body2">{t.turnInConfirmMessage}</Typography>
    </BaseDialog>
  );
}
