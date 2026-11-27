import {
  BluetoothDevice,
  BluetoothRemoteGATTCharacteristic,
  BluetoothRemoteGATTServer,
  NavigatorBluetooth,
} from '../types/bluetooth';

export type PedalAction =
  | 'nextPage'
  | 'prevPage'
  | 'playPause'
  | 'rewind'
  | 'nextMeasure'
  | 'prevMeasure'
  | 'toggleMetronome';

export interface MidiCCBinding {
  id: string;
  ccNumber: number; // 0-127
  channel: number; // 0 = all/omni, 1-16
  action: PedalAction;
  threshold: number; // 0-127, triggers on value >= threshold
}

export type PedalPreset = 'pageflip' | 'airturn' | 'midi_standard' | 'custom';

export interface PedalConfig {
  enabled: boolean;
  preset: PedalPreset;
  keyboardBindings: Record<PedalAction, string[]>;
  midiCCBindings: MidiCCBinding[];
}

export interface PedalTriggerEvent {
  action: PedalAction;
  source: 'key' | 'midi' | 'ble';
  detail: string;
  timestamp: number;
}

const STORAGE_KEY = 'scorelabs_pedal_config_v1';

export const BLE_MIDI_SERVICE_UUID = '03b80e5a-ede8-4b33-a028-09ae94c8ecba';
export const BLE_MIDI_CHARACTERISTIC_UUID = '7772e5db-3868-4112-a1a9-f2669d106bf3';
export const BATTERY_SERVICE_UUID = 'battery_service';
export const BATTERY_LEVEL_CHARACTERISTIC_UUID = 'battery_level';

export const DEFAULT_KEYBOARD_BINDINGS: Record<PedalAction, string[]> = {
  nextPage: ['PageDown', 'ArrowDown', 'ArrowRight'],
  prevPage: ['PageUp', 'ArrowUp', 'ArrowLeft'],
  playPause: ['Space'],
  rewind: ['Home'],
  nextMeasure: [']'],
  prevMeasure: ['['],
  toggleMetronome: ['m_Alt'],
};

export const DEFAULT_MIDI_CC_BINDINGS: MidiCCBinding[] = [
  { id: 'cc-sustain-next', ccNumber: 64, channel: 0, action: 'nextPage', threshold: 64 },
  { id: 'cc-sostenuto-prev', ccNumber: 66, channel: 0, action: 'prevPage', threshold: 64 },
  { id: 'cc-soft-prev', ccNumber: 67, channel: 0, action: 'prevPage', threshold: 64 },
  { id: 'cc-80-playpause', ccNumber: 80, channel: 0, action: 'playPause', threshold: 64 },
  { id: 'cc-81-next', ccNumber: 81, channel: 0, action: 'nextPage', threshold: 64 },
  { id: 'cc-82-prev', ccNumber: 82, channel: 0, action: 'prevPage', threshold: 64 },
  { id: 'cc-83-rewind', ccNumber: 83, channel: 0, action: 'rewind', threshold: 64 },
];

export const DEFAULT_PEDAL_CONFIG: PedalConfig = {
  enabled: true,
  preset: 'pageflip',
  keyboardBindings: DEFAULT_KEYBOARD_BINDINGS,
  midiCCBindings: DEFAULT_MIDI_CC_BINDINGS,
};

export class PedalControllerService {
  private static instance: PedalControllerService | null = null;

  private config: PedalConfig = DEFAULT_PEDAL_CONFIG;
  private actionListeners = new Set<(event: PedalTriggerEvent) => void>();
  private stateListeners = new Set<() => void>();

  // Web Bluetooth state
  private bleDevice: BluetoothDevice | null = null;
  private bleServer: BluetoothRemoteGATTServer | null = null;
  private bleMidiChar: BluetoothRemoteGATTCharacteristic | null = null;
  private bleBatteryLevel: number | null = null;

  // Web MIDI state
  private midiAccess: MIDIAccess | null = null;
  private isMidiListening = false;
  private isRequestingMidi = false;

  // MIDI Learn state
  private learningAction: PedalAction | null = null;

  // Debounce tracking
  private lastActionTimes: Map<PedalAction, number> = new Map();
  private debounceMs = 250;

  // Key listener active flag
  private isKeyListening = false;

  private constructor() {
    this.loadConfig();
    this.setupKeyboardListener();
    this.setupMidiIfGranted();
  }

  public static getInstance(): PedalControllerService {
    if (!PedalControllerService.instance) {
      PedalControllerService.instance = new PedalControllerService();
    }
    return PedalControllerService.instance;
  }

  public getConfig(): PedalConfig {
    return { ...this.config };
  }

  public updateConfig(patch: Partial<PedalConfig>): void {
    this.config = {
      ...this.config,
      ...patch,
      keyboardBindings: {
        ...this.config.keyboardBindings,
        ...(patch.keyboardBindings ?? {}),
      },
    };
    this.saveConfig();
    this.notifyState();
  }

  public applyPreset(preset: PedalPreset): void {
    if (preset === 'pageflip') {
      this.updateConfig({
        preset: 'pageflip',
        keyboardBindings: {
          ...DEFAULT_KEYBOARD_BINDINGS,
          nextPage: ['PageDown', 'ArrowDown', 'ArrowRight'],
          prevPage: ['PageUp', 'ArrowUp', 'ArrowLeft'],
        },
        midiCCBindings: DEFAULT_MIDI_CC_BINDINGS,
      });
    } else if (preset === 'airturn') {
      this.updateConfig({
        preset: 'airturn',
        keyboardBindings: {
          ...DEFAULT_KEYBOARD_BINDINGS,
          nextPage: ['PageDown', 'ArrowDown', 'ArrowRight', 'Enter'],
          prevPage: ['PageUp', 'ArrowUp', 'ArrowLeft'],
        },
        midiCCBindings: DEFAULT_MIDI_CC_BINDINGS,
      });
    } else if (preset === 'midi_standard') {
      this.updateConfig({
        preset: 'midi_standard',
        keyboardBindings: DEFAULT_KEYBOARD_BINDINGS,
        midiCCBindings: DEFAULT_MIDI_CC_BINDINGS,
      });
      void this.setupMidi();
    } else {
      this.updateConfig({ preset: 'custom' });
    }
  }

  public addActionListener(listener: (event: PedalTriggerEvent) => void): () => void {
    this.actionListeners.add(listener);
    return () => this.actionListeners.delete(listener);
  }

  public addStateListener(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  }

  private notifyState(): void {
    for (const listener of this.stateListeners) {
      listener();
    }
  }

  private triggerAction(action: PedalAction, source: 'key' | 'midi' | 'ble', detail: string): void {
    if (!this.config.enabled) return;

    const now = Date.now();
    const lastTime = this.lastActionTimes.get(action) ?? 0;

    if (now - lastTime < this.debounceMs) {
      return;
    }
    this.lastActionTimes.set(action, now);

    const event: PedalTriggerEvent = {
      action,
      source,
      detail,
      timestamp: now,
    };

    for (const listener of this.actionListeners) {
      listener(event);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Keyboard Support
  // ─────────────────────────────────────────────────────────────────────────────

  private setupKeyboardListener(): void {
    if (this.isKeyListening || typeof window === 'undefined') return;

    const onKeyDown = (e: KeyboardEvent): void => {
      if (!this.config.enabled) return;
      if (e.defaultPrevented) return;

      // Do not intercept if typing in input / textarea or editable element
      const target = e.target;

      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      // Check if dialog or modal is open and owns the keyboard
      if (target instanceof Element && target.closest('.MuiModal-root')) {
        return;
      }
      if (document.querySelector('.MuiModal-root:not(.MuiModal-hidden)')) {
        return;
      }

      // Match key against bindings
      for (const [actionStr, keys] of Object.entries(this.config.keyboardBindings)) {
        const action = actionStr as PedalAction;

        if (keys.includes(e.key) || (e.code && keys.includes(e.code))) {
          // If Space, Page, or Arrow keys are pressed, prevent default scroll
          if (
            e.key === ' ' ||
            e.key === 'PageDown' ||
            e.key === 'PageUp' ||
            e.key === 'ArrowDown' ||
            e.key === 'ArrowUp'
          ) {
            e.preventDefault();
          }
          this.triggerAction(action, 'key', `Key: ${e.key}`);
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    this.isKeyListening = true;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Web MIDI & Control Change (CC) Support
  // ─────────────────────────────────────────────────────────────────────────────

  private setupMidiIfGranted(): void {
    if (
      typeof navigator === 'undefined' ||
      !('permissions' in navigator) ||
      typeof navigator.permissions?.query !== 'function'
    ) {
      return;
    }

    try {
      const queryPermission = (descriptor: PermissionDescriptor): Promise<PermissionStatus> =>
        navigator.permissions.query(descriptor);

      queryPermission({
        name: 'midi' as PermissionName,
        sysex: true,
      } as unknown as PermissionDescriptor)
        .catch(() => queryPermission({ name: 'midi' as PermissionName }))
        .then((permissionStatus) => {
          if (permissionStatus.state === 'granted') {
            void this.setupMidi();
          }
          permissionStatus.onchange = () => {
            if (permissionStatus.state === 'granted') {
              void this.setupMidi();
            }
          };
        })
        .catch(() => {
          // Permissions descriptor for midi query not supported in this browser
        });
    } catch {
      // Permissions API unavailable or throws
    }
  }

  public async setupMidi(): Promise<void> {
    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      return;
    }

    if (this.midiAccess || this.isRequestingMidi) {
      return;
    }

    this.isRequestingMidi = true;
    try {
      let access: MIDIAccess;

      try {
        access = await navigator.requestMIDIAccess({ sysex: true });
      } catch {
        access = await navigator.requestMIDIAccess();
      }

      this.midiAccess = access;
      this.attachMidiInputs(access);

      access.onstatechange = (e: Event) => {
        const connEvent = e as MIDIConnectionEvent;

        if (connEvent.port && connEvent.port.type === 'input') {
          this.attachMidiInputs(access);
          this.notifyState();
        }
      };
      this.isMidiListening = true;
      this.notifyState();
    } catch (err: unknown) {
      console.warn('PedalController: Web MIDI access request failed', err);
    } finally {
      this.isRequestingMidi = false;
    }
  }

  private attachMidiInputs(access: MIDIAccess): void {
    for (const input of access.inputs.values()) {
      try {
        if (typeof input.open === 'function') {
          input.open().catch(() => {});
        }
      } catch {}

      input.onmidimessage = (event: Event) => {
        const midiEvent = event as MIDIMessageEvent;
        if (!midiEvent.data) return;
        const [status, data1, data2] = midiEvent.data;
        this.processMidiData(status, data1, data2);
      };
    }
  }

  public processMidiData(status: number, data1: number, data2: number): void {
    const type = status & 0xf0;
    const channel = (status & 0x0f) + 1;

    // Check for Control Change (0xB0)
    if (type === 0xb0) {
      const ccNumber = data1;
      const value = data2;

      // MIDI Learn Mode
      if (this.learningAction) {
        const actionToLearn = this.learningAction;
        this.learningAction = null;

        // Add or update binding
        const existingIdx = this.config.midiCCBindings.findIndex(
          (b) => b.action === actionToLearn && b.ccNumber === ccNumber,
        );

        const newBindings = [...this.config.midiCCBindings];

        if (existingIdx >= 0) {
          newBindings[existingIdx] = {
            ...newBindings[existingIdx],
            ccNumber,
            channel: 0, // omni by default
            threshold: 64,
          };
        } else {
          newBindings.push({
            id: `cc-${ccNumber}-${actionToLearn}-${Date.now()}`,
            ccNumber,
            channel: 0,
            action: actionToLearn,
            threshold: 64,
          });
        }

        this.updateConfig({ midiCCBindings: newBindings, preset: 'custom' });
        return;
      }

      // Match against configured CC bindings
      for (const binding of this.config.midiCCBindings) {
        if (binding.ccNumber === ccNumber) {
          if (binding.channel === 0 || binding.channel === channel) {
            if (value >= binding.threshold) {
              this.triggerAction(
                binding.action,
                'midi',
                `MIDI CC ${ccNumber} (${value}) on Ch ${channel}`,
              );
            }
          }
        }
      }
    }
  }

  public startMidiLearn(action: PedalAction): void {
    this.learningAction = action;
    if (!this.midiAccess) {
      void this.setupMidi();
    }
    this.notifyState();
  }

  public stopMidiLearn(): void {
    this.learningAction = null;
    this.notifyState();
  }

  public getLearningAction(): PedalAction | null {
    return this.learningAction;
  }

  public isMidiConnected(): boolean {
    if (!this.midiAccess) return false;
    let count = 0;

    for (const _ of this.midiAccess.inputs.values()) {
      count++;
    }
    return count > 0;
  }

  public getMidiDeviceNames(): string[] {
    if (!this.midiAccess) return [];
    const names: string[] = [];

    for (const input of this.midiAccess.inputs.values()) {
      if (input.name) names.push(input.name);
    }
    return names;
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Web Bluetooth (BLE) Page-Turner Support
  // ─────────────────────────────────────────────────────────────────────────────

  public isBluetoothSupported(): boolean {
    if (typeof navigator === 'undefined') return false;
    const nav = navigator as unknown as { bluetooth?: NavigatorBluetooth };
    return !!nav.bluetooth;
  }

  public isBluetoothConnected(): boolean {
    return !!this.bleServer && this.bleServer.connected;
  }

  public getBluetoothDeviceName(): string | null {
    return this.bleDevice?.name ?? null;
  }

  public getBluetoothBatteryLevel(): number | null {
    return this.bleBatteryLevel;
  }

  public async connectBluetooth(): Promise<boolean> {
    if (!this.isBluetoothSupported()) {
      throw new Error('Web Bluetooth is not supported in this browser.');
    }

    const nav = navigator as unknown as { bluetooth: NavigatorBluetooth };

    try {
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          BLE_MIDI_SERVICE_UUID,
          BATTERY_SERVICE_UUID,
          'device_information',
          0x180f,
          0x180a,
        ],
      });

      this.bleDevice = device;

      device.addEventListener('gattserverdisconnected', () => {
        this.bleServer = null;
        this.bleMidiChar = null;
        this.bleBatteryLevel = null;
        this.notifyState();
      });

      if (!device.gatt) {
        throw new Error('Device does not have a GATT server.');
      }

      const server = await device.gatt.connect();
      this.bleServer = server;

      // Try discovering BLE MIDI service
      try {
        const midiService = await server.getPrimaryService(BLE_MIDI_SERVICE_UUID);
        const midiChar = await midiService.getCharacteristic(BLE_MIDI_CHARACTERISTIC_UUID);
        await midiChar.startNotifications();
        midiChar.addEventListener('characteristicvaluechanged', (e: Event) => {
          const char = e.target as BluetoothRemoteGATTCharacteristic;

          if (char.value) {
            this.handleBleMidiPacket(char.value);
          }
        });
        this.bleMidiChar = midiChar;
      } catch (e) {
        // Not all pedals expose BLE MIDI service (some use standard HID or custom GATT)
        console.info('BLE MIDI service not present or not accessible:', e);
      }

      // Try discovering Battery service
      try {
        const batteryService = await server.getPrimaryService(BATTERY_SERVICE_UUID);
        const batteryChar = await batteryService.getCharacteristic(
          BATTERY_LEVEL_CHARACTERISTIC_UUID,
        );
        const val = await batteryChar.readValue();
        this.bleBatteryLevel = val.getUint8(0);
        await batteryChar.startNotifications();
        batteryChar.addEventListener('characteristicvaluechanged', (e: Event) => {
          const char = e.target as BluetoothRemoteGATTCharacteristic;

          if (char.value) {
            this.bleBatteryLevel = char.value.getUint8(0);
            this.notifyState();
          }
        });
      } catch {
        // Battery service is optional
      }

      this.notifyState();
      return true;
    } catch (err) {
      console.warn('Could not connect to Bluetooth device:', err);
      return false;
    }
  }

  public disconnectBluetooth(): void {
    if (this.bleServer && this.bleServer.connected) {
      this.bleServer.disconnect();
    }
    this.bleDevice = null;
    this.bleServer = null;
    this.bleMidiChar = null;
    this.bleBatteryLevel = null;
    this.notifyState();
  }

  private handleBleMidiPacket(dataView: DataView): void {
    // BLE MIDI packet format:
    // Header byte (0x80 | timestamp_high)
    // Timestamp low (0x80 | timestamp_low)
    // Status byte & data bytes
    const len = dataView.byteLength;
    if (len < 3) return;

    let index = 2;

    while (index < len) {
      const status = dataView.getUint8(index);

      if (status >= 0x80) {
        // Standard MIDI message
        if (index + 2 < len) {
          const data1 = dataView.getUint8(index + 1);
          const data2 = dataView.getUint8(index + 2);
          this.processMidiData(status, data1, data2);
          index += 3;
        } else {
          break;
        }
      } else {
        index++;
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Persistence
  // ─────────────────────────────────────────────────────────────────────────────

  private loadConfig(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);

      if (stored) {
        const parsed = JSON.parse(stored) as Partial<PedalConfig>;
        this.config = {
          ...DEFAULT_PEDAL_CONFIG,
          ...parsed,
          keyboardBindings: {
            ...DEFAULT_KEYBOARD_BINDINGS,
            ...(parsed.keyboardBindings ?? {}),
          },
          midiCCBindings: parsed.midiCCBindings ?? DEFAULT_MIDI_CC_BINDINGS,
        };
      }
    } catch (e) {
      console.warn('Could not load pedal config from localStorage:', e);
    }
  }

  private saveConfig(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
    } catch (e) {
      console.warn('Could not save pedal config to localStorage:', e);
    }
  }
}
