import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_PEDAL_CONFIG,
  PedalControllerService,
} from '../../src/services/PedalControllerService';

const store = new Map<string, string>();
const localStorageMock = {
  getItem: vi.fn((key: string) => store.get(key) ?? null),
  setItem: vi.fn((key: string, val: string) => store.set(key, val)),
  removeItem: vi.fn((key: string) => store.delete(key)),
  clear: vi.fn(() => store.clear()),
};
vi.stubGlobal('localStorage', localStorageMock);

describe('PedalControllerService', () => {
  let service: PedalControllerService;

  beforeEach(() => {
    store.clear();
    service = PedalControllerService.getInstance();
    (service as unknown as { lastActionTimes: Map<unknown, number> }).lastActionTimes.clear();
    (service as unknown as { midiAccess: unknown }).midiAccess = null;
    (service as unknown as { isRequestingMidi: boolean }).isRequestingMidi = false;
    service.updateConfig({
      enabled: true,
      preset: 'pageflip',
      keyboardBindings: DEFAULT_PEDAL_CONFIG.keyboardBindings,
      midiCCBindings: DEFAULT_PEDAL_CONFIG.midiCCBindings,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides default pedal configuration with PageFlip preset', () => {
    const config = service.getConfig();
    expect(config.enabled).toBe(true);
    expect(config.preset).toBe('pageflip');
    expect(config.keyboardBindings.nextPage).toContain('PageDown');
    expect(config.keyboardBindings.prevPage).toContain('PageUp');
    expect(config.keyboardBindings.playPause).toContain('Space');
  });

  it('dispatches nextPage action when PageDown key is pressed', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    const event = new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true });
    window.dispatchEvent(event);

    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'nextPage',
        source: 'key',
      }),
    );
    unsub();
  });

  it('dispatches prevPage action when PageUp key is pressed', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    const event = new KeyboardEvent('keydown', { key: 'PageUp', bubbles: true });
    window.dispatchEvent(event);

    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'prevPage',
        source: 'key',
      }),
    );
    unsub();
  });

  it('ignores keystrokes when typing inside an input element', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const event = new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true });
    Object.defineProperty(event, 'target', { value: input, writable: false });
    window.dispatchEvent(event);

    expect(actionSpy).not.toHaveBeenCalled();

    document.body.removeChild(input);
    unsub();
  });

  it('handles MIDI Control Change (CC 64) for Next Page out of the box', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    // CC 64 value 127 on channel 1 (status = 0xB0)
    service.processMidiData(0xb0, 64, 127);

    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'nextPage',
        source: 'midi',
      }),
    );
    unsub();
  });

  it('handles MIDI Control Change (CC 66) for Previous Page out of the box', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    // CC 66 value 127 on channel 1
    service.processMidiData(0xb0, 66, 127);

    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'prevPage',
        source: 'midi',
      }),
    );
    unsub();
  });

  it('handles MIDI CC 80 for Play/Pause and CC 83 for Rewind', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    service.processMidiData(0xb0, 80, 127);
    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'playPause',
        source: 'midi',
      }),
    );

    service.processMidiData(0xb0, 83, 127);
    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'rewind',
        source: 'midi',
      }),
    );
    unsub();
  });

  it('ignores MIDI CC messages when value is below threshold (< 64)', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    // Pedal release / value 0
    service.processMidiData(0xb0, 64, 0);

    expect(actionSpy).not.toHaveBeenCalled();
    unsub();
  });

  it('supports MIDI Learn mode to map any CC to an action', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    service.startMidiLearn('toggleMetronome');
    expect(service.getLearningAction()).toBe('toggleMetronome');

    // User presses pedal sending CC 22
    service.processMidiData(0xb0, 22, 127);

    // Learn mode should end
    expect(service.getLearningAction()).toBeNull();

    // The mapping should be saved
    const config = service.getConfig();
    const metronomeBinding = config.midiCCBindings.find((b) => b.action === 'toggleMetronome');
    expect(metronomeBinding).toBeDefined();
    expect(metronomeBinding?.ccNumber).toBe(22);

    // Subsequent presses of CC 22 should trigger toggleMetronome
    service.processMidiData(0xb0, 22, 127);
    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'toggleMetronome',
        source: 'midi',
      }),
    );

    unsub();
  });

  it('switches between presets (PageFlip, AirTurn, MIDI Standard)', () => {
    service.applyPreset('airturn');
    let config = service.getConfig();
    expect(config.preset).toBe('airturn');
    expect(config.keyboardBindings.nextPage).toContain('Enter');

    service.applyPreset('midi_standard');
    config = service.getConfig();
    expect(config.preset).toBe('midi_standard');
  });

  it('does not trigger actions when master enabled is false', () => {
    service.updateConfig({ enabled: false });
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    const event = new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true });
    window.dispatchEvent(event);

    service.processMidiData(0xb0, 64, 127);

    expect(actionSpy).not.toHaveBeenCalled();
    unsub();
  });

  it('ignores keydown event when e.defaultPrevented is true', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    event.preventDefault();
    window.dispatchEvent(event);

    expect(actionSpy).not.toHaveBeenCalled();
    unsub();
  });

  it('prevents default on ArrowDown and ArrowUp to avoid browser scrolling', () => {
    const actionSpy = vi.fn();
    const unsub = service.addActionListener(actionSpy);

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    const preventDefaultSpy = vi.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);

    expect(preventDefaultSpy).toHaveBeenCalled();
    expect(actionSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'nextPage',
        source: 'key',
      }),
    );
    unsub();
  });

  it('does not eagerly request MIDI access if permissions are not granted', () => {
    const requestMIDISpy = vi.fn();
    vi.stubGlobal('navigator', {
      requestMIDIAccess: requestMIDISpy,
    });

    // Resetting singleton by accessing private field for testing
    (PedalControllerService as unknown as { instance: PedalControllerService | null }).instance =
      null;
    const newService = PedalControllerService.getInstance();
    expect(newService).toBeDefined();
    expect(requestMIDISpy).not.toHaveBeenCalled();
  });

  it('requests MIDI access when midi_standard preset is selected', async () => {
    const requestMIDISpy = vi.fn().mockResolvedValue({
      inputs: new Map(),
      onstatechange: null,
    });
    vi.stubGlobal('navigator', {
      requestMIDIAccess: requestMIDISpy,
    });

    service.applyPreset('midi_standard');
    expect(requestMIDISpy).toHaveBeenCalled();
  });

  it('requests MIDI access when startMidiLearn is called', async () => {
    const requestMIDISpy = vi.fn().mockResolvedValue({
      inputs: new Map(),
      onstatechange: null,
    });
    vi.stubGlobal('navigator', {
      requestMIDIAccess: requestMIDISpy,
    });

    service.startMidiLearn('nextPage');
    expect(requestMIDISpy).toHaveBeenCalled();
  });
});
