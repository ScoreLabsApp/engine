import { FileOpen } from '@mui/icons-material';
import { Button, Checkbox, FormControlLabel, FormGroup, Stack, Typography } from '@mui/material';
import { MusicXMLImportOptions } from '@scorelabs/core';
import React, { useEffect, useState } from 'react';

import { Language, useTranslation } from '../contexts/LanguageContext';
import { getViewerTranslations, loadViewerLanguage } from '../i18n/languageLoader';
import { BaseDialog } from './BaseDialog';

export interface MusicXMLImportDialogProps {
  open: boolean;
  fileName?: string;
  language?: Language;
  onConfirm: (options: MusicXMLImportOptions) => void;
  onCancel: () => void;
}

export function MusicXMLImportDialog({
  open,
  fileName,
  language,
  onConfirm,
  onCancel,
}: MusicXMLImportDialogProps): React.JSX.Element {
  const context = useTranslation();
  const [overrideT, setOverrideT] = useState(() =>
    language ? getViewerTranslations(language) : null,
  );

  useEffect(() => {
    if (!language) {
      setOverrideT(null);
      return;
    }

    let cancelled = false;
    void loadViewerLanguage(language).then((loaded) => {
      if (!cancelled) setOverrideT(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, [language]);

  const t = overrideT || context.t;

  const [useOriginalTextPositions, setUseOriginalTextPositions] = useState(false);
  const [useOriginalSystemBreaksAndLayouts, setUseOriginalSystemBreaksAndLayouts] = useState(false);
  const [useOriginalStemDirections, setUseOriginalStemDirections] = useState(false);
  const [useOriginalSlurDirections, setUseOriginalSlurDirections] = useState(false);

  useEffect(() => {
    if (open) {
      setUseOriginalTextPositions(false);
      setUseOriginalSystemBreaksAndLayouts(false);
      setUseOriginalStemDirections(false);
      setUseOriginalSlurDirections(false);
    }
  }, [open]);

  const handleImport = () => {
    onConfirm({
      useOriginalTextPositions,
      useOriginalSystemBreaksAndLayouts,
      useOriginalStemDirections,
      useOriginalSlurDirections,
    });
  };

  return (
    <BaseDialog
      open={open}
      onClose={onCancel}
      title={t.importMusicXmlTitle}
      subtitle={fileName ? fileName : undefined}
      icon={<FileOpen color="primary" />}
      maxWidth="xs"
      actions={
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button onClick={onCancel} color="inherit">
            {t.cancel}
          </Button>
          <Button onClick={handleImport} variant="contained" color="primary">
            {t.importAction}
          </Button>
        </Stack>
      }
    >
      <FormGroup sx={{ py: 1 }}>
        <FormControlLabel
          control={
            <Checkbox
              checked={useOriginalTextPositions}
              onChange={(e) => setUseOriginalTextPositions(e.target.checked)}
            />
          }
          label={<Typography variant="body2">{t.useOriginalTextPositions}</Typography>}
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={useOriginalSystemBreaksAndLayouts}
              onChange={(e) => setUseOriginalSystemBreaksAndLayouts(e.target.checked)}
            />
          }
          label={<Typography variant="body2">{t.useOriginalSystemBreaksAndLayouts}</Typography>}
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={useOriginalStemDirections}
              onChange={(e) => setUseOriginalStemDirections(e.target.checked)}
            />
          }
          label={<Typography variant="body2">{t.useOriginalStemDirections}</Typography>}
        />
        <FormControlLabel
          control={
            <Checkbox
              checked={useOriginalSlurDirections}
              onChange={(e) => setUseOriginalSlurDirections(e.target.checked)}
            />
          }
          label={<Typography variant="body2">{t.useOriginalSlurDirections}</Typography>}
        />
      </FormGroup>
    </BaseDialog>
  );
}
