import { useEffect, useRef, useState } from 'react';

/**
 * Hook to handle MIDI input from external devices
 */
/**
 * `timeStamp` is the message's arrival time on the `performance.now()` clock
 * (`MIDIMessageEvent.timeStamp`) — more precise than reading the clock in the
 * handler, which can run late behind rendering.
 */
export function useMidiInput(
  onNoteOn: (midi: number, velocity: number, timeStamp: number) => void,
  onNoteOff: (midi: number, timeStamp: number) => void,
  active: boolean,
  onNoDevicesFound?: () => void,
): { midiDevicesConnected: boolean; deviceNames: string[] } {
  const [midiDevicesConnected, setMidiDevicesConnected] = useState(false);
  const [deviceNames, setDeviceNames] = useState<string[]>([]);

  const onNoteOnRef = useRef(onNoteOn);
  const onNoteOffRef = useRef(onNoteOff);
  const onNoDevicesFoundRef = useRef(onNoDevicesFound);

  useEffect(() => {
    onNoteOnRef.current = onNoteOn;
    onNoteOffRef.current = onNoteOff;
    onNoDevicesFoundRef.current = onNoDevicesFound;
  }, [onNoteOn, onNoteOff, onNoDevicesFound]);

  useEffect(() => {
    if (!active) {
      setMidiDevicesConnected(false);
      setDeviceNames([]);
      return;
    }

    // Check for Web MIDI support (unavailable on iOS/iPadOS Safari & WKWebView)
    if (!('requestMIDIAccess' in navigator)) {
      console.warn('Web MIDI API is not supported in this browser.');
      onNoDevicesFoundRef.current?.();
      return;
    }

    let midiAccess: MIDIAccess | null = null;

    const onMIDIMessage = (event: MIDIMessageEvent): void => {
      const { data } = event;
      if (!data) return;
      const status = data[0];
      const data1 = data[1];
      const data2 = data[2];

      const type = status & 0xf0;
      const midiNumber = data1;
      const velocity = data2;

      if (type === 0x90 && velocity > 0) {
        // Note On
        onNoteOnRef.current(midiNumber, velocity, event.timeStamp);
      } else if (type === 0x80 || (type === 0x90 && velocity === 0)) {
        // Note Off
        onNoteOffRef.current(midiNumber, event.timeStamp);
      }
    };

    const updateConnectedDevices = (access: MIDIAccess): void => {
      const names: string[] = [];

      for (const input of access.inputs.values()) {
        if (input.name) names.push(input.name);
      }
      setDeviceNames(names);
      setMidiDevicesConnected(names.length > 0);
    };

    const setupMIDI = (access: MIDIAccess): void => {
      midiAccess = access;
      updateConnectedDevices(access);

      for (const input of access.inputs.values()) {
        try {
          if (typeof input.open === 'function') {
            input
              .open()
              .catch((e: unknown) => console.warn('Could not open MIDI input explicitly:', e));
          }
        } catch (err) {}
        input.onmidimessage = onMIDIMessage as (event: Event) => void;
      }

      access.onstatechange = (e: Event) => {
        const midiEvent = e as MIDIConnectionEvent;
        if (!midiEvent.port) return;
        updateConnectedDevices(access);
        if (midiEvent.port.type === 'input' && midiEvent.port.state === 'connected') {
          try {
            if (typeof midiEvent.port.open === 'function') {
              midiEvent.port
                .open()
                .catch((err: unknown) =>
                  console.warn('Could not open MIDI input explicitly:', err),
                );
            }
          } catch (err) {}
          (midiEvent.port as MIDIInput).onmidimessage = onMIDIMessage as (event: Event) => void;
        }
      };
    };

    const requestAccess = async (): Promise<void> => {
      let access: MIDIAccess | null = null;

      try {
        // Many Bluetooth MIDI keyboards (like Rock JAM) require sysex permissions to be detected
        // and fully function via the Web MIDI API.
        if (navigator.requestMIDIAccess) {
          access = await navigator.requestMIDIAccess({ sysex: true });
          setupMIDI(access);
        } else {
          throw new Error('requestMIDIAccess not supported');
        }
      } catch (err) {
        console.warn(
          'Could not access MIDI devices with sysex, falling back to basic access.',
          err,
        );
        try {
          if (navigator.requestMIDIAccess) {
            access = await navigator.requestMIDIAccess();
            setupMIDI(access);
          }
        } catch (err2: unknown) {
          console.error('Could not access MIDI devices at all:', err2);
        }
      }

      if (access) {
        let inputsCount = 0;

        for (const _ of access.inputs.values()) {
          inputsCount++;
        }
        if (inputsCount === 0 && onNoDevicesFoundRef.current) {
          onNoDevicesFoundRef.current();
        }
      } else if (onNoDevicesFoundRef.current) {
        onNoDevicesFoundRef.current();
      }
    };

    requestAccess();

    return () => {
      if (midiAccess) {
        for (const input of midiAccess.inputs.values()) {
          input.onmidimessage = null;
        }
        midiAccess.onstatechange = null;
      }
    };
  }, [active]);

  return { midiDevicesConnected, deviceNames };
}
