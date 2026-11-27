import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material';
import React, { useEffect, useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';

interface ReviewCommentDialogProps {
  open: boolean;
  /** The comment being edited, or '' for a new one. */
  initialText: string;
  /** Who wrote it, shown to a reader who cannot edit it. */
  authorName?: string;
  canEdit: boolean;
  /** Offered when there is a comment to remove. */
  canDelete: boolean;
  onClose: () => void;
  onSave: (text: string) => void;
  onDelete: () => void;
}

/** Writes, edits or — for the student — shows a comment pinned to some notes. */
export function ReviewCommentDialog({
  open,
  initialText,
  authorName,
  canEdit,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: ReviewCommentDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const [text, setText] = useState(initialText);

  useEffect(() => {
    if (open) setText(initialText);
  }, [open, initialText]);

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 800 }}>
        {canEdit ? t.reviewCommentTitle : t.reviewCommentFrom.replace('{{name}}', authorName || '')}
      </DialogTitle>
      <DialogContent>
        {canEdit ? (
          <TextField
            autoFocus
            multiline
            minRows={3}
            fullWidth
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.reviewCommentPlaceholder}
            onKeyDown={(e) => {
              // Cmd/Ctrl+Enter saves, as in most comment boxes.
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) onSave(text.trim());
              // The score behind listens for keys too; this box owns them while it is open.
              e.stopPropagation();
            }}
            slotProps={{ htmlInput: { maxLength: 5000 } }}
            sx={{ mt: 0.5 }}
          />
        ) : (
          <Typography sx={{ whiteSpace: 'pre-wrap' }}>{initialText}</Typography>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        {canEdit && canDelete && (
          <Button color="error" onClick={onDelete} sx={{ mr: 'auto', textTransform: 'none' }}>
            {t.reviewDeleteComment}
          </Button>
        )}
        <Button onClick={onClose} sx={{ textTransform: 'none' }}>
          {canEdit ? t.cancel : t.close}
        </Button>
        {canEdit && (
          <Button
            variant="contained"
            disabled={!text.trim()}
            onClick={() => onSave(text.trim())}
            sx={{ textTransform: 'none', fontWeight: 700 }}
          >
            {t.save}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
