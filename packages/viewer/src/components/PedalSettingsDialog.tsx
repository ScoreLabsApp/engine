import {
  Speed as ActivityIcon,
  BluetoothConnected as BluetoothConnectedIcon,
  Bluetooth as BluetoothIcon,
  Keyboard as KeyboardIcon,
  RadioButtonChecked as LearningIcon,
  GraphicEq as MidiIcon,
  Refresh as ResetIcon,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import React, { useState } from 'react';

import { useTranslation } from '../contexts/LanguageContext';
import { usePedalController } from '../hooks/usePedalController';
import { DEFAULT_PEDAL_CONFIG, PedalAction, PedalPreset } from '../services/PedalControllerService';
import { BaseDialog } from './BaseDialog';
import { PedalIcon } from './Toolbar/ToolbarIcons';

interface PedalSettingsDialogProps {
  open: boolean;
  onClose: () => void;
}

export function PedalSettingsDialog({ open, onClose }: PedalSettingsDialogProps) {
  const { t } = useTranslation();
  const {
    config,
    bleSupported,
    bleConnected,
    bleDeviceName,
    bleBatteryLevel,
    midiConnected,
    midiDeviceNames,
    learningAction,
    lastEvent,
    connectBluetooth,
    disconnectBluetooth,
    connectMidi,
    updateConfig,
    applyPreset,
    startLearning,
    stopLearning,
  } = usePedalController();

  const [bleError, setBleError] = useState<string | null>(null);
  const [isConnectingBle, setIsConnectingBle] = useState(false);

  const handleConnectBle = async () => {
    setBleError(null);
    setIsConnectingBle(true);
    try {
      const ok = await connectBluetooth();

      if (!ok) {
        setBleError(
          t.pedalBlePairCanceled ||
            'Bluetooth pairing was canceled or no compatible device was selected.',
        );
      }
    } catch (err: unknown) {
      setBleError(err instanceof Error ? err.message : 'Failed to connect to Bluetooth device.');
    } finally {
      setIsConnectingBle(false);
    }
  };

  const actionsList: Array<{ id: PedalAction; label: string; desc: string }> = [
    {
      id: 'nextPage',
      label: t.pedalActionNextPage || 'Next Page',
      desc: t.pedalActionNextPageDesc || 'Advance to next page or scroll down',
    },
    {
      id: 'prevPage',
      label: t.pedalActionPrevPage || 'Previous Page',
      desc: t.pedalActionPrevPageDesc || 'Return to previous page or scroll up',
    },
    {
      id: 'playPause',
      label: t.pedalActionPlayPause || 'Play / Pause',
      desc: t.pedalActionPlayPauseDesc || 'Toggle playback on or off',
    },
    {
      id: 'rewind',
      label: t.pedalActionRewind || 'Rewind to Start',
      desc: t.pedalActionRewindDesc || 'Stop playback and return to beginning',
    },
    {
      id: 'nextMeasure',
      label: t.pedalActionNextMeasure || 'Next Measure',
      desc: t.pedalActionNextMeasureDesc || 'Jump forward one measure',
    },
    {
      id: 'prevMeasure',
      label: t.pedalActionPrevMeasure || 'Previous Measure',
      desc: t.pedalActionPrevMeasureDesc || 'Jump back one measure',
    },
    {
      id: 'toggleMetronome',
      label: t.pedalActionMetronome || 'Toggle Metronome',
      desc: t.pedalActionMetronomeDesc || 'Turn metronome audio click on or off',
    },
  ];

  const handlePresetChange = (preset: PedalPreset) => {
    applyPreset(preset);
  };

  const handleResetDefaults = () => {
    updateConfig({
      enabled: true,
      preset: 'pageflip',
      keyboardBindings: DEFAULT_PEDAL_CONFIG.keyboardBindings,
      midiCCBindings: DEFAULT_PEDAL_CONFIG.midiCCBindings,
    });
  };

  return (
    <BaseDialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      title={
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <PedalIcon sx={{ fontSize: 28, color: 'primary.main' }} />
          <Typography variant="h6" fontWeight={700}>
            {t.pedalSettings || 'Page-Turner & Foot Pedals'}
          </Typography>
        </Box>
      }
      subtitle={
        t.pedalSettingsDesc ||
        'Native Bluetooth BLE support for PageFlip and AirTurn pedals, plus MIDI Control Change (CC) mapping out of the box.'
      }
      actions={
        <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', px: 1 }}>
          <Button
            startIcon={<ResetIcon />}
            variant="text"
            color="inherit"
            onClick={handleResetDefaults}
            sx={{ fontWeight: 600 }}
          >
            {t.resetDefaults || 'Reset Defaults'}
          </Button>
          <Button variant="contained" onClick={onClose} sx={{ fontWeight: 700, px: 3 }}>
            {t.done || 'Done'}
          </Button>
        </Box>
      }
    >
      <Stack spacing={3}>
        {/* Master Enable & Live Activity Strip */}
        <Box
          sx={{
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: { xs: 'flex-start', sm: 'center' },
            gap: 2,
            p: 2,
            bgcolor: 'action.hover',
            borderRadius: 2,
          }}
        >
          <FormControlLabel
            control={
              <Switch
                checked={config.enabled}
                onChange={(e) => updateConfig({ enabled: e.target.checked })}
                color="primary"
              />
            }
            label={
              <Box>
                <Typography variant="subtitle2" fontWeight={700}>
                  {t.pedalMasterEnable || 'Enable Pedal & Page-Turner Support'}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {config.enabled
                    ? t.pedalActiveListening || 'Listening for pedal triggers, MIDI CC, and keys'
                    : t.pedalDisabled || 'Pedal detection is turned off'}
                </Typography>
              </Box>
            }
          />

          {/* Real-time Event Indicator */}
          {lastEvent && (
            <Chip
              icon={<ActivityIcon sx={{ fontSize: '1rem !important' }} />}
              label={`${t.pedalTriggered || 'Triggered'}: ${lastEvent.action} (${lastEvent.detail})`}
              color="success"
              variant="filled"
              sx={{
                fontWeight: 700,
                fontSize: '0.75rem',
                animation: 'pulse 1s ease-in-out infinite',
              }}
            />
          )}
        </Box>

        {/* Bluetooth BLE Connection Card */}
        <Card variant="outlined" sx={{ borderRadius: 2 }}>
          <CardContent sx={{ pb: '16px !important' }}>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 1.5,
                mb: 1.5,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {bleConnected ? (
                  <BluetoothConnectedIcon sx={{ color: 'primary.main' }} />
                ) : (
                  <BluetoothIcon sx={{ color: 'text.secondary' }} />
                )}
                <Typography variant="subtitle1" fontWeight={700}>
                  {t.pedalBluetoothBLE || 'Bluetooth Low Energy (BLE)'}
                </Typography>
                {bleConnected && (
                  <Chip
                    size="small"
                    label={
                      bleBatteryLevel !== null
                        ? `${bleDeviceName || 'Pedal'} (${bleBatteryLevel}%)`
                        : bleDeviceName || 'Connected'
                    }
                    color="primary"
                    variant="outlined"
                    sx={{ fontWeight: 600 }}
                  />
                )}
              </Box>

              {bleSupported ? (
                bleConnected ? (
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    onClick={disconnectBluetooth}
                  >
                    {t.disconnect || 'Disconnect'}
                  </Button>
                ) : (
                  <Button
                    size="small"
                    variant="contained"
                    startIcon={<BluetoothIcon />}
                    onClick={handleConnectBle}
                    disabled={isConnectingBle}
                    sx={{ fontWeight: 600 }}
                  >
                    {isConnectingBle
                      ? t.connecting || 'Pairing...'
                      : t.pedalPairBle || 'Pair Bluetooth Pedal'}
                  </Button>
                )
              ) : (
                <Chip
                  size="small"
                  label={t.pedalBleNotSupported || 'Web Bluetooth unavailable in this browser'}
                  color="default"
                />
              )}
            </Box>

            {bleError && (
              <Alert severity="warning" sx={{ mb: 1.5, py: 0 }} onClose={() => setBleError(null)}>
                {bleError}
              </Alert>
            )}

            <Typography variant="body2" color="text.secondary">
              {t.pedalBleExplanation ||
                'Compatible with PageFlip (Butterfly, Firefly, Dragonfly) and AirTurn (DUO 200/500, PEDpro). Standard Bluetooth pedals paired with your OS turn pages automatically via keyboard emulation mode.'}
            </Typography>

            <Box sx={{ mt: 1.5, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Chip
                size="small"
                variant="outlined"
                label={t.pedalTipPageFlip || 'PageFlip: Use Mode 1 (PageUp/PageDown)'}
                sx={{ fontSize: '0.7rem' }}
              />
              <Chip
                size="small"
                variant="outlined"
                label={t.pedalTipAirTurn || 'AirTurn: Use Mode 2 (Arrows) or Mode 3 (PageUp/Down)'}
                sx={{ fontSize: '0.7rem' }}
              />
              <Chip
                size="small"
                variant="outlined"
                label={t.pedalTipMidi || 'AirTurn Mode 7: Bluetooth MIDI mode'}
                sx={{ fontSize: '0.7rem' }}
              />
            </Box>
          </CardContent>
        </Card>

        {/* Preset & Hardware Profiles */}
        <Box
          sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}
        >
          <Box>
            <Typography variant="subtitle2" fontWeight={700}>
              {t.pedalPresetProfile || 'Pedal Hardware Preset'}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t.pedalPresetProfileDesc ||
                'Choose a ready-to-go pedal profile or customize individual button bindings.'}
            </Typography>
          </Box>

          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="pedal-preset-label">{t.pedalPreset || 'Preset'}</InputLabel>
            <Select
              labelId="pedal-preset-label"
              value={config.preset}
              label={t.pedalPreset || 'Preset'}
              onChange={(e) => handlePresetChange(e.target.value as PedalPreset)}
            >
              <MenuItem value="pageflip">PageFlip (Butterfly / Firefly)</MenuItem>
              <MenuItem value="airturn">AirTurn (DUO / PEDpro / BT500)</MenuItem>
              <MenuItem value="midi_standard">MIDI Foot Pedal (CC 64 / CC 80-83)</MenuItem>
              <MenuItem value="custom">{t.pedalPresetCustom || 'Custom'}</MenuItem>
            </Select>
          </FormControl>
        </Box>

        {/* MIDI Connection Status & Devices */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 0.5 }}>
          <MidiIcon sx={{ color: midiConnected ? 'success.main' : 'text.disabled' }} />
          <Box sx={{ flex: 1 }}>
            <Typography variant="caption" fontWeight={700} color="text.secondary">
              {t.pedalMidiStatus || 'WEB MIDI STATUS'}
            </Typography>
            <Typography variant="body2" fontWeight={600}>
              {midiConnected
                ? `${t.pedalMidiConnected || 'Connected'}: ${midiDeviceNames.join(', ') || 'MIDI Interface'}`
                : t.pedalMidiNoDevices ||
                  'No MIDI controllers connected (plug in via USB or pair via BLE)'}
            </Typography>
          </Box>
          {!midiConnected && (
            <Button
              size="small"
              variant="outlined"
              onClick={() => void connectMidi()}
              sx={{ textTransform: 'none', minWidth: 'auto', whiteSpace: 'nowrap' }}
            >
              {t.pedalConnectMidi || 'Connect MIDI'}
            </Button>
          )}
        </Box>

        <Divider />

        {/* Actions & Mappings Table */}
        <Box>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              mb: 1.5,
            }}
          >
            <Typography variant="subtitle1" fontWeight={700}>
              {t.pedalMappings || 'Action & Control Change (CC) Mappings'}
            </Typography>
            {learningAction && (
              <Button
                size="small"
                variant="outlined"
                color="secondary"
                startIcon={<LearningIcon />}
                onClick={stopLearning}
                sx={{ fontWeight: 700 }}
              >
                {t.pedalCancelLearn || 'Cancel Learn'}
              </Button>
            )}
          </Box>

          {learningAction && (
            <Alert
              severity="info"
              icon={<LearningIcon sx={{ animation: 'spin 2s linear infinite' }} />}
              sx={{ mb: 2 }}
            >
              <Typography variant="body2" fontWeight={700}>
                {t.pedalListeningMessage ||
                  `Listening for pedal input for "${learningAction}"... Press any pedal, switch, or controller CC.`}
              </Typography>
            </Alert>
          )}

          <TableContainer component={Card} variant="outlined" sx={{ borderRadius: 2 }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: 'action.hover' }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 700 }}>{t.action || 'Action'}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <MidiIcon sx={{ fontSize: 16 }} />
                      <span>{t.pedalMidiCCMappings || 'MIDI CC'}</span>
                    </Box>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      <KeyboardIcon sx={{ fontSize: 16 }} />
                      <span>{t.pedalKeyBindings || 'Key / Pedal Keystroke'}</span>
                    </Box>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>
                    {t.pedalLearn || 'MIDI Learn'}
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {actionsList.map((item) => {
                  const boundCCs = config.midiCCBindings.filter((b) => b.action === item.id);
                  const boundKeys = config.keyboardBindings[item.id] || [];
                  const isLearningThis = learningAction === item.id;

                  return (
                    <TableRow key={item.id} hover selected={isLearningThis}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>
                          {item.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {item.desc}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        {boundCCs.length > 0 ? (
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ gap: 0.5 }}>
                            {boundCCs.map((cc) => (
                              <Chip
                                key={cc.id}
                                size="small"
                                label={`CC ${cc.ccNumber}${cc.ccNumber === 64 ? ' (Sustain)' : cc.ccNumber === 66 ? ' (Sostenuto)' : cc.ccNumber === 67 ? ' (Soft)' : ''}`}
                                color="primary"
                                variant="outlined"
                                sx={{ fontSize: '0.72rem', height: 22 }}
                              />
                            ))}
                          </Stack>
                        ) : (
                          <Typography variant="caption" color="text.disabled">
                            {t.pedalNone || 'None'}
                          </Typography>
                        )}
                      </TableCell>

                      <TableCell>
                        {boundKeys.length > 0 ? (
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ gap: 0.5 }}>
                            {boundKeys.map((k) => (
                              <Chip
                                key={k}
                                size="small"
                                label={k === ' ' ? t.keySpace : k}
                                variant="filled"
                                sx={{ fontSize: '0.72rem', height: 22 }}
                              />
                            ))}
                          </Stack>
                        ) : (
                          <Typography variant="caption" color="text.disabled">
                            {t.pedalNone || 'None'}
                          </Typography>
                        )}
                      </TableCell>

                      <TableCell align="right">
                        <Button
                          size="small"
                          variant={isLearningThis ? 'contained' : 'outlined'}
                          color={isLearningThis ? 'secondary' : 'inherit'}
                          startIcon={isLearningThis ? <LearningIcon /> : undefined}
                          onClick={() => {
                            if (isLearningThis) {
                              stopLearning();
                            } else {
                              startLearning(item.id);
                            }
                          }}
                          sx={{
                            fontWeight: 700,
                            minWidth: 80,
                            textTransform: 'none',
                            fontSize: '0.75rem',
                          }}
                        >
                          {isLearningThis
                            ? t.pedalListening || 'Listening...'
                            : t.pedalLearn || 'Learn'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      </Stack>
    </BaseDialog>
  );
}
