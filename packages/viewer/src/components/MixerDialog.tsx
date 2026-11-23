import { Headphones, RestartAlt, VolumeOff, VolumeUp } from '@mui/icons-material';
import {
  Box,
  Button,
  Slider,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  DEFAULT_MIXER_CHANNEL,
  MIXER_VOLUME_MAX,
  MixerChannel,
  MixerJSON,
  MixerMaster,
  ReverbLevel,
  isSoloed,
  mixerChannel,
  mixerMaster,
} from '@scorelabs/core';

import { Score } from '../../models/Score';
import { useTranslation } from '../contexts/LanguageContext';
import { BaseDialog } from './BaseDialog';

interface MixerDialogProps {
  open: boolean;
  onClose: () => void;
  score: Score;
  onChannelChange: (partId: string, patch: Partial<MixerChannel>) => void;
  /** Leaves this part alone and mutes the rest — or brings everything back if it already is. */
  onSolo: (partId: string) => void;
  onMasterChange: (patch: Partial<MixerMaster>) => void;
  onReset: () => void;
}

/**
 * A fader percentage as the decibels it actually is.
 *
 * The fader is a percentage of the instrument's natural level because that is what the
 * rest of the app stores, but a mix is read in dB — "-6" says something about the
 * balance that "50 %" does not.
 */
function volumeLabel(percent: number): string {
  if (percent <= 0) return '-∞';
  const db = 20 * Math.log10(percent / 100);
  return `${db > 0 ? '+' : ''}${db.toFixed(1)}`;
}

/** Pan as a desk writes it: centre, or how far and which way. */
function panLabel(pan: number): string {
  if (Math.round(pan) === 0) return 'C';
  return `${pan < 0 ? 'L' : 'R'}${Math.abs(Math.round(pan))}`;
}

const sliderSx = {
  py: 1,
  '& .MuiSlider-thumb': {
    width: 12,
    height: 12,
    border: '2px solid currentColor',
    bgcolor: 'background.paper',
    '&:hover, &.Mui-focusVisible': { boxShadow: '0 0 0 6px rgba(51, 168, 84, 0.16)' },
  },
  '& .MuiSlider-track': { height: 4 },
  '& .MuiSlider-rail': { height: 4, opacity: 0.15 },
};

/** One labelled fader, with its value read out in a fixed-width column so rows line up. */
function MixerSlider({
  label,
  value,
  readout,
  min,
  max,
  marks,
  color,
  onChange,
}: {
  label: string;
  value: number;
  readout: string;
  min: number;
  max: number;
  marks?: { value: number }[];
  color?: 'primary' | 'secondary';
  onChange: (value: number) => void;
}) {
  return (
    <Box sx={{ flex: '1 1 150px', minWidth: 130 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="baseline">
        <Typography
          variant="caption"
          sx={{ color: 'text.secondary', fontWeight: 700, letterSpacing: '0.04em' }}
        >
          {label}
        </Typography>
        <Typography
          variant="caption"
          sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
        >
          {readout}
        </Typography>
      </Stack>
      <Slider
        size="small"
        value={value}
        min={min}
        max={max}
        marks={marks}
        color={color}
        aria-label={label}
        onChange={(_, next) => onChange(next as number)}
        sx={{ ...sliderSx, mt: -0.5 }}
      />
    </Box>
  );
}

/**
 * The mixing desk for a score: one strip per instrument, plus the master.
 *
 * Every control here writes straight through to the score, and the change is heard
 * immediately — including mid-playback, which is the only way to judge a balance. There
 * is deliberately no Apply button: a mixer you cannot hear while you move it is useless.
 */
export function MixerDialog({
  open,
  onClose,
  score,
  onChannelChange,
  onSolo,
  onMasterChange,
  onReset,
}: MixerDialogProps): React.JSX.Element {
  const { t } = useTranslation();
  const mixer: MixerJSON = score.mixer;
  const master = mixerMaster(mixer);
  const partIds = score.parts.map((p) => p.id);

  const rooms: { level: ReverbLevel; label: string }[] = [
    { level: ReverbLevel.Low, label: t.reverbRoomSmall || 'Small' },
    { level: ReverbLevel.Medium, label: t.reverbRoomMedium || 'Medium' },
    { level: ReverbLevel.High, label: t.reverbRoomLarge || 'Large' },
  ];

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      icon={<Headphones />}
      title={t.mixer || 'Mixer'}
      subtitle={t.mixerSubtitle || 'Balance the instruments: level, stereo position and reverb'}
      maxWidth="md"
      actions={
        <>
          <Button
            onClick={onReset}
            startIcon={<RestartAlt sx={{ fontSize: 16 }} />}
            size="small"
            sx={{ textTransform: 'none', fontWeight: 600, mr: 'auto', color: 'text.secondary' }}
          >
            {t.resetMix || 'Reset mix'}
          </Button>
          <Button
            onClick={onClose}
            variant="contained"
            size="small"
            sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', px: 3 }}
          >
            {t.done || 'Done'}
          </Button>
        </>
      }
    >
      <Stack spacing={1}>
        {score.parts.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
            {t.noInstruments || 'No instruments'}
          </Typography>
        )}

        {score.parts.map((part, index) => {
          const channel = mixerChannel(mixer, part.id);
          const soloed = isSoloed(mixer, part.id, partIds);

          return (
            <Box
              key={part.id}
              sx={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 1.5,
                p: 1.25,
                borderRadius: '10px',
                border: '1px solid',
                borderColor: 'divider',
                // Dimmed rather than disabled: a muted part is still yours to adjust,
                // you just cannot hear it yet.
                opacity: channel.muted ? 0.55 : 1,
                transition: 'opacity 0.15s',
              }}
            >
              <Box sx={{ flex: '1 1 150px', minWidth: 120 }}>
                <Typography variant="body2" fontWeight={700} noWrap title={part.name}>
                  {part.name || `${t.part || 'Part'} ${index + 1}`}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {part.instrument?.name}
                </Typography>
              </Box>

              <Stack direction="row" spacing={0.5}>
                <Tooltip title={channel.muted ? t.unmute || 'Unmute' : t.mute || 'Mute'}>
                  <ToggleButton
                    value="mute"
                    size="small"
                    selected={channel.muted}
                    onChange={() => onChannelChange(part.id, { muted: !channel.muted })}
                    aria-label={channel.muted ? t.unmute || 'Unmute' : t.mute || 'Mute'}
                    sx={{
                      width: 32,
                      height: 30,
                      borderRadius: '8px',
                      '&.Mui-selected': {
                        bgcolor: 'error.main',
                        color: '#fff',
                        '&:hover': { bgcolor: 'error.dark' },
                      },
                    }}
                  >
                    {channel.muted ? (
                      <VolumeOff sx={{ fontSize: 17 }} />
                    ) : (
                      <VolumeUp sx={{ fontSize: 17 }} />
                    )}
                  </ToggleButton>
                </Tooltip>
                <Tooltip title={t.soloHint || 'Play this instrument on its own'}>
                  <ToggleButton
                    value="solo"
                    size="small"
                    selected={soloed}
                    onChange={() => onSolo(part.id)}
                    aria-label={t.solo || 'Solo'}
                    sx={{
                      height: 30,
                      px: 1,
                      fontWeight: 800,
                      fontSize: '0.68rem',
                      borderRadius: '8px',
                      '&.Mui-selected': {
                        bgcolor: 'warning.main',
                        color: '#fff',
                        '&:hover': { bgcolor: 'warning.dark' },
                      },
                    }}
                  >
                    {t.solo || 'Solo'}
                  </ToggleButton>
                </Tooltip>
              </Stack>

              <MixerSlider
                label={t.gain || 'GAIN'}
                value={channel.volume}
                readout={`${volumeLabel(channel.volume)} dB`}
                min={0}
                max={MIXER_VOLUME_MAX}
                marks={[{ value: DEFAULT_MIXER_CHANNEL.volume }]}
                onChange={(volume) => onChannelChange(part.id, { volume })}
              />
              <MixerSlider
                label={t.pan || 'PAN'}
                value={channel.pan}
                readout={panLabel(channel.pan)}
                min={-100}
                max={100}
                marks={[{ value: 0 }]}
                color="secondary"
                onChange={(pan) => onChannelChange(part.id, { pan })}
              />
              <MixerSlider
                label={t.reverb || 'Reverb'}
                value={channel.reverb}
                readout={`${Math.round(channel.reverb)}%`}
                min={0}
                max={100}
                onChange={(reverb) => onChannelChange(part.id, { reverb })}
              />
            </Box>
          );
        })}

        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 2,
            mt: 1,
            p: 1.25,
            borderRadius: '10px',
            border: '1px solid',
            borderColor: 'primary.main',
            bgcolor: 'rgba(51, 168, 84, 0.04)',
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flex: '1 1 150px' }}>
            <VolumeUp sx={{ fontSize: 18, color: 'primary.main' }} />
            <Typography variant="body2" fontWeight={700}>
              {t.master || 'Master'}
            </Typography>
          </Stack>

          <MixerSlider
            label={t.gain || 'GAIN'}
            value={master.volume}
            readout={`${volumeLabel(master.volume)} dB`}
            min={0}
            max={MIXER_VOLUME_MAX}
            marks={[{ value: 100 }]}
            onChange={(volume) => onMasterChange({ volume })}
          />

          <Box sx={{ flex: '1 1 220px' }}>
            <Typography
              variant="caption"
              sx={{ color: 'text.secondary', fontWeight: 700, letterSpacing: '0.04em' }}
            >
              {t.reverbRoom || 'REVERB ROOM'}
            </Typography>
            <ToggleButtonGroup
              exclusive
              size="small"
              fullWidth
              value={master.reverb}
              onChange={(_, level) => level && onMasterChange({ reverb: level as ReverbLevel })}
              sx={{ mt: 0.5, '& .MuiToggleButton-root': { py: 0.3, textTransform: 'none' } }}
            >
              {rooms.map((room) => (
                <ToggleButton key={room.level} value={room.level}>
                  {room.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          </Box>
        </Box>
      </Stack>
    </BaseDialog>
  );
}
