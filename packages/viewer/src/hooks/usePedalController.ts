import { useEffect, useRef, useState } from 'react';

import {
  PedalAction,
  PedalConfig,
  PedalControllerService,
  PedalPreset,
  PedalTriggerEvent,
} from '../services/PedalControllerService';

export interface UsePedalControllerOptions {
  onNextPage?: (event?: PedalTriggerEvent) => void;
  onPrevPage?: (event?: PedalTriggerEvent) => void;
  onPlayPause?: () => void;
  onRewind?: () => void;
  onNextMeasure?: () => void;
  onPrevMeasure?: () => void;
  onToggleMetronome?: () => void;
  enabled?: boolean;
}

export function usePedalController(options: UsePedalControllerOptions = {}) {
  const service = PedalControllerService.getInstance();

  const [config, setConfig] = useState<PedalConfig>(() => service.getConfig());
  const [bleSupported, setBleSupported] = useState<boolean>(() => service.isBluetoothSupported());
  const [bleConnected, setBleConnected] = useState<boolean>(() => service.isBluetoothConnected());
  const [bleDeviceName, setBleDeviceName] = useState<string | null>(() =>
    service.getBluetoothDeviceName(),
  );
  const [bleBatteryLevel, setBleBatteryLevel] = useState<number | null>(() =>
    service.getBluetoothBatteryLevel(),
  );
  const [midiConnected, setMidiConnected] = useState<boolean>(() => service.isMidiConnected());
  const [midiDeviceNames, setMidiDeviceNames] = useState<string[]>(() =>
    service.getMidiDeviceNames(),
  );
  const [learningAction, setLearningAction] = useState<PedalAction | null>(() =>
    service.getLearningAction(),
  );
  const [lastEvent, setLastEvent] = useState<PedalTriggerEvent | null>(null);

  const clearTimerRef = useRef<number | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    const unsubState = service.addStateListener(() => {
      setConfig(service.getConfig());
      setBleSupported(service.isBluetoothSupported());
      setBleConnected(service.isBluetoothConnected());
      setBleDeviceName(service.getBluetoothDeviceName());
      setBleBatteryLevel(service.getBluetoothBatteryLevel());
      setMidiConnected(service.isMidiConnected());
      setMidiDeviceNames(service.getMidiDeviceNames());
      setLearningAction(service.getLearningAction());
    });

    const unsubAction = service.addActionListener((event) => {
      setLastEvent(event);

      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
      clearTimerRef.current = window.setTimeout(() => {
        setLastEvent(null);
      }, 2500);

      const opts = optionsRef.current;
      if (opts.enabled === false) return;

      switch (event.action) {
        case 'nextPage':
          opts.onNextPage?.(event);
          break;
        case 'prevPage':
          opts.onPrevPage?.(event);
          break;
        case 'playPause':
          opts.onPlayPause?.();
          break;
        case 'rewind':
          opts.onRewind?.();
          break;
        case 'nextMeasure':
          opts.onNextMeasure?.();
          break;
        case 'prevMeasure':
          opts.onPrevMeasure?.();
          break;
        case 'toggleMetronome':
          opts.onToggleMetronome?.();
          break;
      }
    });

    return () => {
      unsubState();
      unsubAction();
      if (clearTimerRef.current !== null) {
        window.clearTimeout(clearTimerRef.current);
      }
    };
  }, [service]);

  return {
    config,
    bleSupported,
    bleConnected,
    bleDeviceName,
    bleBatteryLevel,
    midiConnected,
    midiDeviceNames,
    learningAction,
    lastEvent,
    connectBluetooth: () => service.connectBluetooth(),
    disconnectBluetooth: () => service.disconnectBluetooth(),
    connectMidi: () => service.setupMidi(),
    updateConfig: (patch: Partial<PedalConfig>) => service.updateConfig(patch),
    applyPreset: (preset: PedalPreset) => service.applyPreset(preset),
    startLearning: (action: PedalAction) => service.startMidiLearn(action),
    stopLearning: () => service.stopMidiLearn(),
  };
}
