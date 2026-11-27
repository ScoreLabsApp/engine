import { TextFields } from '@mui/icons-material';
import { Button, TextField } from '@mui/material';
import { useEffect, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface TextDialogProps {
  open: boolean;
  onClose: () => void;
  onSave: (text: string) => void;
  title: string;
  label: string;
  defaultValue?: string;
  multiline?: boolean;
  subtitle?: string;
}

export function TextDialog({
  open,
  onClose,
  onSave,
  title,
  label,
  defaultValue = '',
  multiline = false,
  subtitle,
}: TextDialogProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(defaultValue);

  useEffect(() => {
    if (open) {
      setText(defaultValue);
    }
  }, [open, defaultValue]);

  const handleSave = () => {
    onSave(text);
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<TextFields sx={{ fontSize: 20 }} />}
      title={title}
      subtitle={subtitle ?? t.textDialogSubtitle}
      onEnter={handleSave}
      maxWidth={multiline ? 'sm' : 'xs'}
      actions={
        <>
          <Button onClick={onClose} color="inherit" sx={{ textTransform: 'none', fontWeight: 600 }}>
            {t.cancel}
          </Button>
          <Button
            onClick={handleSave}
            variant="contained"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 4 }}
          >
            {t.save}
          </Button>
        </>
      }
    >
      <TextField
        autoFocus
        margin="dense"
        label={label}
        type="text"
        fullWidth
        multiline={multiline}
        rows={multiline ? 5 : undefined}
        value={text}
        onChange={(e) => setText(e.target.value)}
        slotProps={{ htmlInput: { 'data-autofocus': true } }}
      />
    </BaseDialog>
  );
}
