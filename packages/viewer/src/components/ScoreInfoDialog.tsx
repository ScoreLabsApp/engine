import {
  CalendarMonth,
  Copyright as CopyrightIcon,
  FavoriteBorder,
  Info,
  LibraryMusic,
  Lyrics,
  Person,
  ShortText,
  Title as TitleIcon,
  Tune,
} from '@mui/icons-material';
import { Box, Button, Chip, Stack, TextField, Typography, alpha } from '@mui/material';
import React, { useState } from 'react';

import { Genre } from '../../models/types';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface ScoreInfoDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  composer: string;
  arranger?: string;
  dedication?: string;
  lyricist: string;
  date?: string;
  copyright: string;
  genre: string;
  onSave: (info: {
    title: string;
    subtitle: string;
    composer: string;
    arranger: string;
    dedication: string;
    lyricist: string;
    date: string;
    copyright: string;
    genre: string;
  }) => void;
}

// ─── Reusable subcomponents ──────────────────────────────────────────────────

const clampOneLine = {
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap' as const,
};

const clampTwoLines = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical' as const,
  overflow: 'hidden',
  wordBreak: 'break-word' as const,
};

interface SectionProps {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}

/** A titled group of related fields, matching the card look used by the layout dialog. */
function Section({ title, icon, children }: SectionProps) {
  return (
    <Box
      sx={{
        borderRadius: '12px',
        border: '1px solid',
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)',
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.015)',
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          px: 2,
          py: 1.25,
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          borderBottom: '1px solid',
          borderColor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
          bgcolor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.025)',
        }}
      >
        <Box sx={{ color: 'primary.main', display: 'flex', alignItems: 'center' }}>{icon}</Box>
        <Typography
          variant="caption"
          sx={{
            fontWeight: 700,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            color: 'text.secondary',
          }}
        >
          {title}
        </Typography>
      </Box>
      <Stack spacing={2} sx={{ p: 2 }}>
        {children}
      </Stack>
    </Box>
  );
}

interface InfoFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  icon: React.ReactNode;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  emphasized?: boolean;
  autoFocus?: boolean;
}

function InfoField({
  label,
  value,
  onChange,
  icon,
  placeholder,
  multiline,
  rows,
  emphasized,
  autoFocus,
}: InfoFieldProps) {
  return (
    <TextField
      fullWidth
      size="small"
      autoFocus={autoFocus}
      label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      multiline={multiline}
      rows={rows}
      variant="outlined"
      InputProps={{
        startAdornment: (
          <Box
            sx={{
              display: 'flex',
              alignItems: multiline ? 'flex-start' : 'center',
              alignSelf: multiline ? 'flex-start' : undefined,
              mt: multiline ? 0.25 : 0,
              mr: 1,
              color: 'text.disabled',
              '& svg': { fontSize: 18 },
            }}
          >
            {icon}
          </Box>
        ),
        sx: {
          borderRadius: '10px',
          bgcolor: 'background.paper',
          ...(emphasized ? { fontSize: '1rem', fontWeight: 600 } : {}),
        },
      }}
    />
  );
}

/**
 * A miniature of the printed title page. These fields only exist because they end up
 * engraved at the top of the score, so the dialog shows where each one lands rather
 * than leaving the user to guess from a label.
 */
function TitlePagePreview({
  title,
  subtitle,
  composer,
  arranger,
  dedication,
  lyricist,
  date,
  copyright,
  placeholderTitle,
}: {
  title: string;
  subtitle: string;
  composer: string;
  arranger: string;
  dedication: string;
  lyricist: string;
  date: string;
  copyright: string;
  placeholderTitle: string;
}) {
  // Matches ScoreRenderer: an arranger already spelled "Arr. …" is not prefixed twice.
  const arrangerText = arranger.trim()
    ? arranger.toLowerCase().startsWith('arr')
      ? arranger
      : `Arr. ${arranger}`
    : '';

  const ink = '#23201c';
  const staffLine = 'rgba(35,32,28,0.35)';

  return (
    <Box
      sx={{
        position: 'relative',
        width: '100%',
        aspectRatio: '1 / 1.32',
        borderRadius: '8px',
        bgcolor: '#fffefb',
        color: ink,
        fontFamily: 'Georgia, serif',
        border: '1px solid rgba(0,0,0,0.12)',
        boxShadow: '0 10px 24px -12px rgba(0,0,0,0.45), 0 2px 6px -3px rgba(0,0,0,0.25)',
        px: 2,
        pt: 2,
        pb: 2.5,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {dedication.trim() && (
        <Box
          sx={{
            fontSize: 8,
            fontStyle: 'italic',
            textAlign: 'center',
            opacity: 0.75,
            mb: 0.5,
            flexShrink: 0,
            ...clampOneLine,
          }}
        >
          {dedication}
        </Box>
      )}

      <Box
        sx={{
          fontSize: 15,
          fontWeight: 700,
          textAlign: 'center',
          lineHeight: 1.2,
          flexShrink: 0,
          opacity: title.trim() ? 1 : 0.28,
          fontStyle: title.trim() ? 'normal' : 'italic',
          ...clampTwoLines,
        }}
      >
        {title.trim() || placeholderTitle}
      </Box>

      {subtitle.trim() && (
        <Box sx={{ fontSize: 10, textAlign: 'center', mt: 0.5, flexShrink: 0, ...clampOneLine }}>
          {subtitle}
        </Box>
      )}

      {date.trim() && (
        <Box
          sx={{
            fontSize: 8,
            textAlign: 'center',
            mt: 0.5,
            opacity: 0.7,
            flexShrink: 0,
            ...clampOneLine,
          }}
        >
          {date}
        </Box>
      )}

      <Box
        sx={{
          mt: 1.25,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 1,
          minHeight: 18,
          flexShrink: 0,
        }}
      >
        <Box sx={{ fontSize: 8.5, fontStyle: 'italic', flex: 1, ...clampOneLine }}>{lyricist}</Box>
        <Box sx={{ flex: 1, textAlign: 'right' }}>
          <Box sx={{ fontSize: 9, fontStyle: 'italic', ...clampOneLine }}>{composer}</Box>
          {arrangerText && (
            <Box sx={{ fontSize: 8, fontStyle: 'italic', opacity: 0.85, ...clampOneLine }}>
              {arrangerText}
            </Box>
          )}
        </Box>
      </Box>

      {/* Suggestion of the music itself, so the header reads as a page and not a card. */}
      <Stack spacing={1.5} sx={{ mt: 1.5, flex: '1 1 0', minHeight: 0, overflow: 'hidden' }}>
        {[0, 1, 2, 3].map((i) => (
          <Box
            key={i}
            sx={{
              height: 21,
              flexShrink: 0,
              backgroundImage: `repeating-linear-gradient(to bottom, ${staffLine} 0 1px, transparent 1px 5px)`,
              borderLeft: `1px solid ${staffLine}`,
              borderRight: `1px solid ${staffLine}`,
              opacity: 1 - i * 0.15,
            }}
          />
        ))}
      </Stack>

      {copyright.trim() && (
        <Box
          sx={{
            fontSize: 7,
            fontStyle: 'italic',
            textAlign: 'center',
            opacity: 0.6,
            mt: 1,
            flexShrink: 0,
            ...clampTwoLines,
          }}
        >
          {copyright}
        </Box>
      )}
    </Box>
  );
}

// ─── Dialog ──────────────────────────────────────────────────────────────────

export const ScoreInfoDialog: React.FC<ScoreInfoDialogProps> = ({
  open,
  onClose,
  title: initialTitle,
  subtitle: initialSubtitle,
  composer: initialComposer,
  arranger: initialArranger = '',
  dedication: initialDedication = '',
  lyricist: initialLyricist,
  date: initialDate = '',
  copyright: initialCopyright,
  genre: initialGenre,
  onSave,
}) => {
  const { t } = useTranslation();
  const [title, setTitle] = useState(initialTitle);
  const [subtitle, setSubtitle] = useState(initialSubtitle);
  const [composer, setComposer] = useState(initialComposer);
  const [arranger, setArranger] = useState(initialArranger);
  const [dedication, setDedication] = useState(initialDedication);
  const [lyricist, setLyricist] = useState(initialLyricist);
  const [date, setDate] = useState(initialDate);
  const [copyright, setCopyright] = useState(initialCopyright);
  const [genre, setGenre] = useState(initialGenre || Genre.Unknown);

  const handleSave = () => {
    onSave({
      title,
      subtitle,
      composer,
      arranger,
      dedication,
      lyricist,
      date,
      copyright,
      genre,
    });
    onClose();
  };

  // Genres are a long flat list; putting Unknown first keeps "not set" one click away.
  const genres = [
    Genre.Unknown,
    ...Object.values(Genre).filter((g) => g !== Genre.Unknown),
  ] as string[];

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<Info sx={{ fontSize: 20 }} />}
      title={t.editScoreInfo}
      subtitle={t.editScoreInfoSubtitle}
      maxWidth="md"
      contentSx={{ p: 0 }}
      onEnter={handleSave}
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
            {t.saveChanges}
          </Button>
        </>
      }
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 260px' },
        }}
      >
        <Stack spacing={2} sx={{ px: 3, py: 2.5, minWidth: 0, order: { xs: 2, md: 1 } }}>
          <Section title={t.infoSectionTitles} icon={<TitleIcon sx={{ fontSize: 16 }} />}>
            <InfoField
              label={t.scoreTitle}
              value={title}
              onChange={setTitle}
              icon={<TitleIcon />}
              emphasized
              autoFocus
            />
            <InfoField
              label={t.subtitle}
              value={subtitle}
              onChange={setSubtitle}
              icon={<ShortText />}
            />
            <InfoField
              label={t.dedication}
              value={dedication}
              onChange={setDedication}
              icon={<FavoriteBorder />}
            />
          </Section>

          <Section title={t.infoSectionCredits} icon={<Person sx={{ fontSize: 16 }} />}>
            <InfoField
              label={t.composer}
              value={composer}
              onChange={setComposer}
              icon={<Person />}
            />
            <InfoField label={t.arranger} value={arranger} onChange={setArranger} icon={<Tune />} />
            <InfoField
              label={t.lyricist}
              value={lyricist}
              onChange={setLyricist}
              icon={<Lyrics />}
            />
          </Section>

          <Section title={t.infoSectionPublication} icon={<LibraryMusic sx={{ fontSize: 16 }} />}>
            <InfoField
              label={t.date}
              value={date}
              onChange={setDate}
              icon={<CalendarMonth />}
              placeholder="2026"
            />
            <InfoField
              label={t.copyright}
              value={copyright}
              onChange={setCopyright}
              icon={<CopyrightIcon />}
              placeholder="© 2026"
              multiline
              rows={2}
            />

            <Box>
              <Typography
                variant="caption"
                sx={{ fontWeight: 600, color: 'text.secondary', display: 'block', mb: 1 }}
              >
                {t.genre}
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                {genres.map((g) => {
                  const selected = genre === g;

                  return (
                    <Chip
                      key={g}
                      label={g === Genre.Unknown ? t.unknown : g}
                      size="small"
                      onClick={() => setGenre(g)}
                      sx={{
                        borderRadius: '8px',
                        fontWeight: selected ? 700 : 500,
                        border: '1px solid',
                        borderColor: selected ? 'primary.main' : 'divider',
                        color: selected ? 'primary.main' : 'text.secondary',
                        bgcolor: (theme) =>
                          selected ? alpha(theme.palette.primary.main, 0.12) : 'transparent',
                        '&:hover': {
                          bgcolor: (theme) =>
                            alpha(theme.palette.primary.main, selected ? 0.2 : 0.08),
                        },
                      }}
                    />
                  );
                })}
              </Box>
            </Box>
          </Section>
        </Stack>

        <Box
          sx={{
            order: { xs: 1, md: 2 },
            borderLeft: { md: '1px solid' },
            borderBottom: { xs: '1px solid', md: 'none' },
            borderColor: (theme) =>
              theme.palette.mode === 'dark'
                ? 'rgba(255,255,255,0.08) !important'
                : 'rgba(0,0,0,0.08) !important',
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.02)',
          }}
        >
          {/* Sticky so the page stays in view while the fields below scroll past it. */}
          <Box sx={{ px: 3, py: 2.5, position: { md: 'sticky' }, top: 0 }}>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: 'text.secondary',
                display: 'block',
                mb: 1.25,
              }}
            >
              {t.titlePagePreview}
            </Typography>
            <Box sx={{ maxWidth: { xs: 150, md: '100%' }, mx: 'auto' }}>
              <TitlePagePreview
                title={title}
                subtitle={subtitle}
                composer={composer}
                arranger={arranger}
                dedication={dedication}
                lyricist={lyricist}
                date={date}
                copyright={copyright}
                placeholderTitle={t.untitledScore}
              />
            </Box>
          </Box>
        </Box>
      </Box>
    </BaseDialog>
  );
};
