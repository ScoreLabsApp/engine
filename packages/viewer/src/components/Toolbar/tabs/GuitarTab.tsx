import { Box, Divider, IconButton, Typography } from '@mui/material';
import React from 'react';

import { HarmonicType } from '../../../../models/types';
import type { ViewerTranslationKey } from '../../../i18n/translations/en';
import { NoteInputToolbarProps } from '../NoteInputToolbarProps';
import { PaletteToggleButton } from '../PaletteButtons';

const CELL = {
  width: '100%',
  height: 34,
  borderRadius: 0,
  bgcolor: 'background.paper',
  fontWeight: 800,
  '&:hover': { bgcolor: 'action.hover' },
  '&.Mui-selected': { bgcolor: '#f2fbf4', color: 'primary.main' },
} as const;

const GRID = (columns: number) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
  gap: '1px',
  bgcolor: '#e2e8ef',
  border: '1px solid #e2e8ef',
  borderRadius: 2,
  overflow: 'hidden',
});

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography
      variant="caption"
      color="text.secondary"
      fontWeight={700}
      sx={{ mb: 0.75, display: 'block' }}
    >
      {children}
    </Typography>
  );
}

/**
 * Stepper for the fret and string of the selected note. These were wired through the
 * toolbar for a long time without any control ever rendering them.
 */
function TabPositionControls({
  fret,
  onFretChange,
  string,
  onStringChange,
  stringCount,
  fretLabel,
  stringLabel,
}: {
  fret: number;
  onFretChange?: (fret: number) => void;
  string: number;
  onStringChange?: (string: number) => void;
  stringCount: number;
  fretLabel: string;
  stringLabel: string;
}) {
  const row = (
    label: string,
    value: number,
    min: number,
    max: number,
    onChange?: (next: number) => void,
  ) => (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      <Typography
        variant="caption"
        sx={{ width: 46, fontWeight: 700, color: 'text.secondary', flexShrink: 0 }}
      >
        {label}
      </Typography>
      <IconButton
        size="small"
        aria-label={`${label} −`}
        disabled={!onChange || value <= min}
        onClick={() => onChange?.(Math.max(min, value - 1))}
        sx={{ width: 26, height: 26, fontWeight: 800, border: '1px solid #e2e8ef' }}
      >
        −
      </IconButton>
      <Typography
        sx={{
          minWidth: 26,
          textAlign: 'center',
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {value}
      </Typography>
      <IconButton
        size="small"
        aria-label={`${label} +`}
        disabled={!onChange || value >= max}
        onClick={() => onChange?.(Math.min(max, value + 1))}
        sx={{ width: 26, height: 26, fontWeight: 800, border: '1px solid #e2e8ef' }}
      >
        +
      </IconButton>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
      {row(fretLabel, fret, 0, 24, onFretChange)}
      {row(stringLabel, string, 1, stringCount, onStringChange)}
    </Box>
  );
}

export interface GuitarTabProps extends NoteInputToolbarProps {
  orientation: 'horizontal' | 'vertical';
  onPremiumAction?: (action: () => void, feature: string) => void;
  t: ViewerTranslationKey;
}

export const GuitarTab: React.FC<GuitarTabProps> = (props) => {
  const {
    orientation,
    isPremium,
    onPremiumAction,
    isHammerOn,
    onHammerOnChange,
    isPullOff,
    onPullOffChange,
    isPalmMute,
    onPalmMuteChange,
    isStringCircled,
    onIsStringCircledChange,
    selectedHarmonic,
    onHarmonicChange,
    selectedBend,
    onBendChange,
    selectedVibrato,
    onVibratoChange,
    selectedFret = 0,
    onFretChange,
    selectedString = 1,
    onStringChange,
    stringCount = 6,
    selectedSlide,
    onSlideChange,
    isDeadNote,
    onDeadNoteChange,
    isLetRing,
    onLetRingChange,
    isTapping,
    onTappingChange,
    selectedTremoloPicking,
    onTremoloPickingChange,
    isRake,
    onRakeChange,
    selectedWhammyBar,
    onWhammyBarChange,
    hasFretboardDiagram,
    onFretboardDiagramToggle,
    t,
  } = props;

  const showPremiumBadge = !isPremium;

  const runPremium = (action: () => void, feature: string) => {
    if (!isPremium && onPremiumAction) {
      onPremiumAction(action, feature);
    } else {
      action();
    }
  };

  const slideButton = (
    type: 'legato' | 'shift' | 'out-down' | 'out-up' | 'in-below' | 'in-above',
    label: string,
    title: string,
  ) => {
    const isPremiumSlide = type !== 'legato' && type !== 'shift';
    const apply = () => onSlideChange?.(selectedSlide?.type === type ? null : { type });
    return (
      <PaletteToggleButton
        value={type}
        selected={selectedSlide?.type === type}
        onChange={() => (isPremiumSlide ? runPremium(apply, title) : apply())}
        title={title}
        label={label}
        isPremium={isPremiumSlide && showPremiumBadge}
        badgeInset
        variant="engraved"
        sx={{ ...CELL, fontSize: '0.72rem' }}
      />
    );
  };

  const extraTechniques = (
    <>
      <Box>
        <SectionLabel>{t.slideLegato}</SectionLabel>
        <Box sx={GRID(3)}>
          {slideButton('legato', 'sl.', t.slideLegato)}
          {slideButton('shift', '/', t.slideShift)}
          {slideButton('in-below', '⟋in', t.slideIn)}
          {slideButton('in-above', '⟍in', t.slideIn)}
          {slideButton('out-down', 'out⟍', t.slideOut)}
          {slideButton('out-up', 'out⟋', t.slideOut)}
        </Box>
      </Box>

      <Box>
        <SectionLabel>{t.techniquesMore}</SectionLabel>
        <Box sx={GRID(4)}>
          <PaletteToggleButton
            value="deadNote"
            selected={!!isDeadNote}
            onChange={() => runPremium(() => onDeadNoteChange?.(!isDeadNote), t.deadNote)}
            title={t.deadNote}
            label="✕"
            isPremium={showPremiumBadge}
            badgeInset
            variant="engraved"
            sx={{ ...CELL, fontSize: '0.85rem' }}
          />
          <PaletteToggleButton
            value="letRing"
            selected={!!isLetRing}
            onChange={() => runPremium(() => onLetRingChange?.(!isLetRing), t.letRing)}
            title={t.letRing}
            label="L.R."
            isPremium={showPremiumBadge}
            badgeInset
            variant="engraved"
            sx={{ ...CELL, fontSize: '0.65rem' }}
          />
          <PaletteToggleButton
            value="tapping"
            selected={!!isTapping}
            onChange={() => runPremium(() => onTappingChange?.(!isTapping), t.tapping)}
            title={t.tapping}
            label="T"
            isPremium={showPremiumBadge}
            badgeInset
            variant="engraved"
            sx={CELL}
          />
          <PaletteToggleButton
            value="rake"
            selected={!!isRake}
            onChange={() => runPremium(() => onRakeChange?.(!isRake), t.rake)}
            title={t.rake}
            label="↯"
            isPremium={showPremiumBadge}
            badgeInset
            variant="engraved"
            sx={CELL}
          />
          <PaletteToggleButton
            value="fretboardGrid"
            selected={!!hasFretboardDiagram}
            onChange={() => onFretboardDiagramToggle?.(!hasFretboardDiagram)}
            title={t.fretboardGrid}
            label="⊞"
            badgeInset
            variant="engraved"
            sx={CELL}
          />
        </Box>
      </Box>

      <Box>
        <SectionLabel>{t.whammyBar}</SectionLabel>
        <Box sx={GRID(3)}>
          <PaletteToggleButton
            value="dive"
            selected={selectedWhammyBar === 'dive'}
            onChange={() =>
              runPremium(
                () => onWhammyBarChange?.(selectedWhammyBar === 'dive' ? null : 'dive'),
                t.whammyDive,
              )
            }
            title={t.whammyDive}
            label="w/↘"
            isPremium={showPremiumBadge}
            badgeInset
            variant="engraved"
            sx={{ ...CELL, fontSize: '0.72rem' }}
          />
          <PaletteToggleButton
            value="scoop"
            selected={selectedWhammyBar === 'scoop'}
            onChange={() =>
              runPremium(
                () => onWhammyBarChange?.(selectedWhammyBar === 'scoop' ? null : 'scoop'),
                t.whammyScoop,
              )
            }
            title={t.whammyScoop}
            label="╰↗"
            isPremium={showPremiumBadge}
            badgeInset
            variant="engraved"
            sx={{ ...CELL, fontSize: '0.72rem' }}
          />
          <PaletteToggleButton
            value="dip"
            selected={selectedWhammyBar === 'dip'}
            onChange={() =>
              runPremium(
                () => onWhammyBarChange?.(selectedWhammyBar === 'dip' ? null : 'dip'),
                t.whammyDip,
              )
            }
            title={t.whammyDip}
            label="∨"
            isPremium={showPremiumBadge}
            badgeInset
            variant="engraved"
            sx={{ ...CELL, fontSize: '0.75rem' }}
          />
        </Box>
      </Box>

      <Box>
        <SectionLabel>{t.tremoloPicking}</SectionLabel>
        <Box sx={GRID(3)}>
          {[1, 2, 3].map((slashes) => (
            <PaletteToggleButton
              key={slashes}
              value={`tremolo${slashes}`}
              selected={selectedTremoloPicking === slashes}
              onChange={() =>
                runPremium(
                  () =>
                    onTremoloPickingChange?.(selectedTremoloPicking === slashes ? null : slashes),
                  `${t.tremoloPicking} ${slashes}`,
                )
              }
              title={`${t.tremoloPicking} ${slashes}`}
              label={'/'.repeat(slashes)}
              isPremium={showPremiumBadge}
              badgeInset
              variant="engraved"
              sx={{ ...CELL, fontSize: '0.75rem' }}
            />
          ))}
        </Box>
      </Box>
    </>
  );

  if (orientation === 'vertical') {
    return (
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Box>
          <SectionLabel>{t.fretLabel}</SectionLabel>
          <TabPositionControls
            fret={selectedFret}
            onFretChange={onFretChange}
            string={selectedString}
            onStringChange={onStringChange}
            stringCount={stringCount}
            fretLabel={t.fretLabel}
            stringLabel={t.stringLabel}
          />
        </Box>

        <Box>
          <Typography
            variant="caption"
            color="text.secondary"
            fontWeight={700}
            sx={{ mb: 0.75, display: 'block' }}
          >
            {t.techniques}
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              gap: '1px',
              bgcolor: '#e2e8ef',
              border: '1px solid #e2e8ef',
              borderRadius: 2,
              overflow: 'hidden',
            }}
          >
            <PaletteToggleButton
              value="hammerOn"
              selected={isHammerOn}
              onChange={() => onHammerOnChange?.(!isHammerOn)}
              title={t.hammerOnTooltip || 'Hammer-on'}
              label="H"
              variant="engraved"
              sx={{
                width: '100%',
                height: 34,
                borderRadius: 0,
                bgcolor: 'background.paper',
                fontWeight: 800,
                '&:hover': { bgcolor: 'action.hover' },
                '&.Mui-selected': { bgcolor: '#f2fbf4', color: 'primary.main' },
              }}
            />
            <PaletteToggleButton
              value="pullOff"
              selected={isPullOff}
              onChange={() => onPullOffChange?.(!isPullOff)}
              title={t.pullOffTooltip || 'Pull-off'}
              label="P"
              variant="engraved"
              sx={{
                width: '100%',
                height: 34,
                borderRadius: 0,
                bgcolor: 'background.paper',
                fontWeight: 800,
                '&:hover': { bgcolor: 'action.hover' },
                '&.Mui-selected': { bgcolor: '#f2fbf4', color: 'primary.main' },
              }}
            />
            <PaletteToggleButton
              value="palmMute"
              selected={isPalmMute}
              onChange={() => onPalmMuteChange?.(!isPalmMute)}
              title={t.palmMuteTooltip || 'Palm Muting'}
              label="PM"
              variant="engraved"
              sx={{
                width: '100%',
                height: 34,
                borderRadius: 0,
                bgcolor: 'background.paper',
                fontSize: '0.7rem',
                fontWeight: 800,
                '&:hover': { bgcolor: 'action.hover' },
                '&.Mui-selected': { bgcolor: '#f2fbf4', color: 'primary.main' },
              }}
            />
            <PaletteToggleButton
              value="stringCircled"
              selected={isStringCircled}
              onChange={() => onIsStringCircledChange?.(!isStringCircled)}
              title={t.circledStringTooltip || 'Circled String'}
              label="①"
              variant="engraved"
              sx={{
                width: '100%',
                height: 34,
                borderRadius: 0,
                bgcolor: 'background.paper',
                fontSize: '1rem',
                '&:hover': { bgcolor: 'action.hover' },
                '&.Mui-selected': { bgcolor: '#f2fbf4', color: 'primary.main' },
              }}
            />
          </Box>
        </Box>

        <Box>
          <Typography
            variant="caption"
            color="text.secondary"
            fontWeight={700}
            sx={{ mb: 0.75, display: 'block' }}
          >
            {t.bendsAndVibrato}
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '1px',
              bgcolor: '#e2e8ef',
              border: '1px solid #e2e8ef',
              borderRadius: 2,
              overflow: 'hidden',
            }}
          >
            <PaletteToggleButton
              value="bend05"
              selected={selectedBend?.alter === 0.5}
              onChange={() =>
                runPremium(
                  () =>
                    onBendChange?.(
                      selectedBend?.alter === 0.5 ? null : { ...selectedBend, alter: 0.5 },
                    ),
                  t.quarterBend,
                )
              }
              title={t.quarterBend}
              label="1/4"
              isPremium={showPremiumBadge}
              badgeInset
              variant="engraved"
              sx={{ ...CELL, fontSize: '0.7rem' }}
            />
            <PaletteToggleButton
              value="bend1"
              selected={selectedBend?.alter === 1}
              onChange={() =>
                onBendChange?.(selectedBend?.alter === 1 ? null : { ...selectedBend, alter: 1 })
              }
              title={t.halfBend}
              label="1/2"
              variant="engraved"
              sx={{ ...CELL, fontSize: '0.7rem' }}
            />
            <PaletteToggleButton
              value="bend2"
              selected={selectedBend?.alter === 2}
              onChange={() =>
                onBendChange?.(selectedBend?.alter === 2 ? null : { ...selectedBend, alter: 2 })
              }
              title={t.fullBend}
              label={t.bendFullShort}
              variant="engraved"
              sx={{ ...CELL, fontSize: '0.7rem' }}
            />
            <PaletteToggleButton
              value="preBend"
              selected={!!selectedBend?.preBend}
              onChange={() =>
                runPremium(
                  () =>
                    onBendChange?.(
                      selectedBend?.preBend
                        ? { ...selectedBend, preBend: false }
                        : { alter: selectedBend?.alter ?? 2, ...selectedBend, preBend: true },
                    ),
                  t.preBend,
                )
              }
              title={t.preBend}
              label="PB"
              isPremium={showPremiumBadge}
              badgeInset
              variant="engraved"
              sx={{ ...CELL, fontSize: '0.7rem' }}
            />
            <PaletteToggleButton
              value="bendRelease"
              selected={!!selectedBend?.release}
              onChange={() =>
                runPremium(
                  () =>
                    onBendChange?.(
                      selectedBend?.release
                        ? { ...selectedBend, release: false }
                        : { alter: selectedBend?.alter ?? 2, ...selectedBend, release: true },
                    ),
                  t.bendRelease,
                )
              }
              title={t.bendRelease}
              label="Rel"
              isPremium={showPremiumBadge}
              badgeInset
              variant="engraved"
              sx={{ ...CELL, fontSize: '0.7rem' }}
            />
            <PaletteToggleButton
              value="vibrato"
              selected={!!selectedVibrato}
              onChange={() => onVibratoChange?.(selectedVibrato ? null : 'single')}
              title={t.vibrato}
              label="~~~"
              variant="engraved"
              sx={CELL}
            />
          </Box>
        </Box>

        <Box>
          <Typography
            variant="caption"
            color="text.secondary"
            fontWeight={700}
            sx={{ mb: 0.75, display: 'block' }}
          >
            {t.harmonics}
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '1px',
              bgcolor: '#e2e8ef',
              border: '1px solid #e2e8ef',
              borderRadius: 2,
              overflow: 'hidden',
            }}
          >
            <PaletteToggleButton
              value="natural"
              selected={selectedHarmonic?.type === HarmonicType.Natural}
              onChange={() =>
                runPremium(
                  () =>
                    onHarmonicChange?.(
                      selectedHarmonic?.type === HarmonicType.Natural
                        ? null
                        : { type: HarmonicType.Natural },
                    ),
                  t.naturalHarmonic,
                )
              }
              title={t.naturalHarmonic}
              label={t.harmonicNaturalShort}
              isPremium={showPremiumBadge}
              badgeInset
              variant="engraved"
              sx={{
                width: '100%',
                height: 34,
                borderRadius: 0,
                bgcolor: 'background.paper',
                fontSize: '0.7rem',
                fontWeight: 800,
                '&:hover': { bgcolor: 'action.hover' },
                '&.Mui-selected': { bgcolor: '#f2fbf4', color: 'primary.main' },
              }}
            />
            <PaletteToggleButton
              value="artificial"
              selected={selectedHarmonic?.type === HarmonicType.Artificial}
              onChange={() =>
                runPremium(
                  () =>
                    onHarmonicChange?.(
                      selectedHarmonic?.type === HarmonicType.Artificial
                        ? null
                        : { type: HarmonicType.Artificial },
                    ),
                  t.artificialHarmonic,
                )
              }
              title={t.artificialHarmonic}
              label={t.harmonicArtificialShort}
              isPremium={showPremiumBadge}
              badgeInset
              variant="engraved"
              sx={{
                width: '100%',
                height: 34,
                borderRadius: 0,
                bgcolor: 'background.paper',
                fontSize: '0.7rem',
                fontWeight: 800,
                '&:hover': { bgcolor: 'action.hover' },
                '&.Mui-selected': { bgcolor: '#f2fbf4', color: 'primary.main' },
              }}
            />
          </Box>
        </Box>

        {extraTechniques}
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', minWidth: 'max-content' }}>
      <Box sx={{ display: 'flex', gap: 0.5 }}>
        <PaletteToggleButton
          value="hammerOn"
          selected={isHammerOn}
          onChange={() => onHammerOnChange?.(!isHammerOn)}
          title={t.hammerOnTooltip || 'Hammer-on'}
          label="H"
          variant="engraved"
          sx={{ width: 34, height: 34, fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="pullOff"
          selected={isPullOff}
          onChange={() => onPullOffChange?.(!isPullOff)}
          title={t.pullOffTooltip || 'Pull-off'}
          label="P"
          variant="engraved"
          sx={{ width: 34, height: 34, fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="palmMute"
          selected={isPalmMute}
          onChange={() => onPalmMuteChange?.(!isPalmMute)}
          title={t.palmMuteTooltip || 'Palm Muting'}
          label="PM"
          variant="engraved"
          sx={{ width: 34, height: 34, fontSize: '0.7rem', fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="stringCircled"
          selected={isStringCircled}
          onChange={() => onIsStringCircledChange?.(!isStringCircled)}
          title={t.circledStringTooltip || 'Circled String'}
          label="①"
          variant="engraved"
          sx={{ width: 34, height: 34, fontSize: '1rem' }}
        />
      </Box>

      <Divider orientation="vertical" flexItem sx={{ mx: 0 }} />

      <Box sx={{ display: 'flex', gap: 0.5 }}>
        <PaletteToggleButton
          value="bend1"
          selected={selectedBend?.alter === 1}
          onChange={() => onBendChange?.(selectedBend?.alter === 1 ? null : { alter: 1 })}
          title={t.halfBend}
          label="1/2"
          variant="engraved"
          sx={{ width: 34, height: 34, fontSize: '0.7rem', fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="bend2"
          selected={selectedBend?.alter === 2}
          onChange={() => onBendChange?.(selectedBend?.alter === 2 ? null : { alter: 2 })}
          title={t.fullBend}
          label={t.bendFullShort}
          variant="engraved"
          sx={{ width: 34, height: 34, fontSize: '0.7rem', fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="vibrato"
          selected={!!selectedVibrato}
          onChange={() => onVibratoChange?.(selectedVibrato ? null : 'single')}
          title={t.vibrato}
          label="~~~"
          variant="engraved"
          sx={{ width: 34, height: 34, fontWeight: 800 }}
        />
      </Box>

      <Divider orientation="vertical" flexItem sx={{ mx: 0 }} />

      <Box sx={{ display: 'flex', gap: 0.5 }}>
        <PaletteToggleButton
          value="natural"
          selected={selectedHarmonic?.type === HarmonicType.Natural}
          onChange={() =>
            runPremium(
              () =>
                onHarmonicChange?.(
                  selectedHarmonic?.type === HarmonicType.Natural
                    ? null
                    : { type: HarmonicType.Natural },
                ),
              t.naturalHarmonic,
            )
          }
          title={t.naturalHarmonic}
          label={t.harmonicNaturalShort}
          isPremium={showPremiumBadge}
          variant="engraved"
          sx={{ width: 44, height: 34, fontSize: '0.7rem', fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="artificial"
          selected={selectedHarmonic?.type === HarmonicType.Artificial}
          onChange={() =>
            runPremium(
              () =>
                onHarmonicChange?.(
                  selectedHarmonic?.type === HarmonicType.Artificial
                    ? null
                    : { type: HarmonicType.Artificial },
                ),
              t.artificialHarmonic,
            )
          }
          title={t.artificialHarmonic}
          label={t.harmonicArtificialShort}
          isPremium={showPremiumBadge}
          variant="engraved"
          sx={{ width: 44, height: 34, fontSize: '0.7rem', fontWeight: 800 }}
        />
      </Box>

      <Divider orientation="vertical" flexItem sx={{ mx: 0 }} />

      <Box sx={{ display: 'flex', gap: 0.5 }}>
        <PaletteToggleButton
          value="legato"
          selected={selectedSlide?.type === 'legato'}
          onChange={() =>
            onSlideChange?.(selectedSlide?.type === 'legato' ? null : { type: 'legato' })
          }
          title={t.slideLegato}
          label="sl."
          variant="engraved"
          sx={{ width: 34, height: 34, fontSize: '0.7rem', fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="shift"
          selected={selectedSlide?.type === 'shift'}
          onChange={() =>
            onSlideChange?.(selectedSlide?.type === 'shift' ? null : { type: 'shift' })
          }
          title={t.slideShift}
          label="/"
          variant="engraved"
          sx={{ width: 34, height: 34, fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="deadNote"
          selected={!!isDeadNote}
          onChange={() => runPremium(() => onDeadNoteChange?.(!isDeadNote), t.deadNote)}
          title={t.deadNote}
          label="✕"
          isPremium={showPremiumBadge}
          variant="engraved"
          sx={{ width: 34, height: 34, fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="letRing"
          selected={!!isLetRing}
          onChange={() => runPremium(() => onLetRingChange?.(!isLetRing), t.letRing)}
          title={t.letRing}
          label="L.R."
          isPremium={showPremiumBadge}
          variant="engraved"
          sx={{ width: 40, height: 34, fontSize: '0.65rem', fontWeight: 800 }}
        />
        <PaletteToggleButton
          value="tapping"
          selected={!!isTapping}
          onChange={() => runPremium(() => onTappingChange?.(!isTapping), t.tapping)}
          title={t.tapping}
          label="T"
          isPremium={showPremiumBadge}
          variant="engraved"
          sx={{ width: 34, height: 34, fontWeight: 800 }}
        />
      </Box>
    </Box>
  );
};
